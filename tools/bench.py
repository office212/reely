"""
reely bench — per-style render speed, measured, published and enforced.

One fixed, dense benchmark video (tests/bench.scene.js: six scenes, titles, captions, camera moves, cuts, an actor, a
track and the blocks a real video uses) is drawn in every style at 1080×1920, and each frame's cost is split where it is
spent:

    draw      the page's own render(t) — window.seek(t), the record's own call — and a 1-pixel flush: inside the browser
    capture   the frame's pixels out of the browser: the full getImageData (readback) and the POST to the recorder (post)
    encode    libx264 with the record's own settings (record.x264_args, crf 18, medium) on the same frames, wall and CPU
    total     a real record (record.py, its default browsers, no audio) of the whole benchmark video: steady-state wall
              per frame, with the one-time costs apart (build, browser start, the page's boot, the first frame — where
              sprites are baked and caches filled — and the record's own start and assembly)

The sample is fixed: per scene a run of consecutive frames in the cut into it and at 35, 55 and 80 % (30 fps), a warm-up kept
out, the median and the 95th percentile reported. A calibration loop (a fixed Canvas 2D + JS workload, CALIBRATE_JS) is
timed in the same run, between the styles, so a slower machine is normalised: a style's draw time × (the budget file's
calibration / this run's) is what is compared with its budget.

    reely bench                         every style, full: split + layers + profile + record → out/bench/bench.latest.json
    reely bench --styles flat,neon      some
    reely bench --quick                 draw only, few frames (CI): the budget check in about a minute
    reely bench --check                 exit 1 when a style is over its budget (styles/budgets.json) or has none
    reely bench --publish               also docs/perf/bench.latest.json + docs/perf/README.md
    reely bench --write-budgets         set styles/budgets.json from this run (1.5× the median, rounded up)

Run it alone on the machine (`flock /tmp/reely-heavy.lock ./reely bench`): the load average before and after is in the
report. The 3D styles (three3d, space: WebGL on the CPU rasteriser here) are measured and budgeted in their own class.
"""
import argparse
import json
import math
import os
import platform
import resource
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

HELP = "per-style render speed: draw · capture · encode · total ms per frame of tests/bench.scene.js in every style, against styles/budgets.json (--quick, --check, --publish, --write-budgets)"

SCENE = ROOT / "tests" / "bench.scene.js"
BUDGETS = ROOT / "styles" / "budgets.json"
OUT = ROOT / "out" / "bench"
PERF = ROOT / "docs" / "perf"
FORMAT = "reely-bench/1"
BUDGET_FORMAT = "reely-budgets/1"
FPS = 30  # the frames of the sample, and the projection: a 70 s video at 30 fps
PROJECT_SECONDS = 70
HEADROOM = 1.5  # a budget is this × the measured median, rounded up
DRAW_STEP, WALL_STEP = 5, 10  # ms, s: what budgets round up to
MIN_DRAW = 15  # ms: no draw budget under this — below it a shared machine's noise is as large as the style
FAST_DRAW = 25.0  # ms of draw at 1080×1920 on the reference machine: the "fast" class
EXCLUDED = ("realistic",)  # photoreal: frozen, budgeted by its own program (PROGRAM.md), not here
THREE_D = ("three3d", "space")  # WebGL styles: drawn by SwiftShader on a CPU, their own budget class

# A fixed Canvas 2D + JS workload: what a style's frame is made of (gradients, filled curves with alpha, blurred shadows,
# text, sprites scaled, a little arithmetic), on a 1080×1920 canvas of its own. Deterministic (an LCG), never on screen.
# → the fastest of `reps` runs (the least disturbed by anything else on the machine). Its ratio between two runs is how much
# faster one machine draws than another.
CALIBRATE_JS = """reps => {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
  const x = c.getContext('2d'), sp = document.createElement('canvas'); sp.width = sp.height = 256;
  const s = sp.getContext('2d'); s.fillStyle = '#e94'; s.beginPath(); s.arc(128, 128, 110, 0, 6.283); s.fill();
  s.fillStyle = '#4ae'; s.fillRect(60, 60, 80, 80);
  const one = () => {
    let r = 12345; const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
    const g = x.createLinearGradient(0, 0, 0, 1920); g.addColorStop(0, '#123'); g.addColorStop(1, '#a64');
    x.globalAlpha = 1; x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
    for (let i = 0; i < 260; i++) {
      x.globalAlpha = 0.3 + rnd() * 0.6; x.fillStyle = 'hsl(' + Math.floor(rnd() * 360) + ',70%,55%)';
      x.beginPath(); const px = rnd() * 1080, py = rnd() * 1920; x.moveTo(px, py);
      for (let k = 0; k < 4; k++) x.bezierCurveTo(px + rnd() * 300 - 150, py + rnd() * 300 - 150, px + rnd() * 300 - 150, py + rnd() * 300 - 150, px + rnd() * 300 - 150, py + rnd() * 300 - 150);
      x.closePath(); x.fill();
    }
    x.globalAlpha = 1; x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = 18;
    for (let i = 0; i < 24; i++) { x.fillStyle = '#fff'; x.beginPath(); x.arc(rnd() * 1080, rnd() * 1920, 30 + rnd() * 90, 0, 6.283); x.fill(); }
    x.shadowBlur = 0; x.font = '700 64px sans-serif'; x.fillStyle = '#fff';
    for (let i = 0; i < 40; i++) x.fillText('Render speed ' + i, rnd() * 700, rnd() * 1900);
    for (let i = 0; i < 30; i++) x.drawImage(sp, rnd() * 900, rnd() * 1700, 100 + rnd() * 300, 100 + rnd() * 300);
    let acc = 0; for (let i = 0; i < 200000; i++) acc += Math.sin(i * 0.001) * Math.sqrt(i);
    return x.getImageData(0, 0, 1, 1).data[0] + (acc > 0 ? 0 : 1);
  };
  one(); const ms = [];
  for (let i = 0; i < reps; i++) { const a = performance.now(); one(); ms.push(performance.now() - a); }
  return Math.min(...ms);
}"""

# The frames of the sample, the record's own way (record.CAPTURE_JS): seek(t) draws, then the full readback, the rows that
# changed since the frame before (record.CAPTURE_DELTA) and the POST of them to the recorder — each timed. A record draws its
# frames in order, so each run of the sample is entered from the frame before it: that frame is drawn and sent whole,
# untimed (the bench's sink leaves it out of the frames it keeps), and a style's per-scene caches are warm, as in a record.
# One frame a POST: the record's batching overlaps the upload with drawing, so the post time here is an upper bound.
# → [[draw, readback, post] ms, …] (post includes finding the changed rows); with url null nothing is read back or posted (--quick).
SPLIT_JS = """async ([times, url, fps, delta, merge]) => {
  const c = document.getElementById('rl-stage'), ctx = c.getContext('2d'), out = [], w = c.width, h = c.height, row = w * 4;
  let n = 0, prev = null;
  const runsOf = (a, b) => {                              // record.CAPTURE_JS's own: the rows where two frames differ
    const runs = [];
    let open = -1, last = -1;
    for (let y = 0; y < h; y++) {
      let x = y * w, end = x + w;
      while (x < end && a[x] === b[x]) x++;
      if (x === end) continue;
      if (open >= 0 && y - last - 1 <= merge) last = y;
      else { if (open >= 0) runs.push(open, last + 1); open = last = y; }
    }
    if (open >= 0) runs.push(open, last + 1);
    return runs;
  };
  const post = async (px, now) => {
    const runs = delta && prev ? runsOf(prev, now) : [0, h], parts = [new Int32Array([h, runs.length / 2, ...runs])];
    if (runs.length === 2 && runs[0] === 0 && runs[1] === h) parts.push(px);
    else for (let i = 0; i < runs.length; i += 2) parts.push(px.subarray(runs[i] * row, runs[i + 1] * row));
    const r = await fetch(url + '/' + n + '?n=1', { method: 'POST', body: new Blob(parts) });
    if (!r.ok) throw new Error('the bench sink refused frame ' + n + ': ' + (await r.text()));
    n++; prev = now;
  };
  const read = () => { const px = ctx.getImageData(0, 0, w, h).data; return [px, new Uint32Array(px.buffer, px.byteOffset, w * h)]; };
  for (let k = 0; k < times.length; k++) {
    if (k === 0 || times[k] - times[k - 1] > 1.5 / fps) {  // a run's first frame follows its own previous frame, untimed
      window.seek(Math.max(0, times[k] - 1 / fps)); player.flush();
      if (url) { prev = null; const [px, now] = read(); await post(px, now); }
    }
    const a = performance.now();
    window.seek(times[k]); player.flush();
    const b = performance.now();
    if (!url) { out.push([b - a, 0, 0]); continue; }
    const [px, now] = read();
    const d = performance.now();
    await post(px, now);
    out.push([b - a, d - b, performance.now() - d]);
  }
  return out;
}"""


def preroll_flags(times, fps):
    """Which frames the bench's sink receives are the untimed lead-ins SPLIT_JS sends before each run (True) — the sink
    leaves those out of the frames it keeps for the encode measurement."""
    flags = []
    for k, t in enumerate(times):
        if k == 0 or t - times[k - 1] > 1.5 / fps:
            flags.append(True)
        flags.append(False)
    return flags


class _Keep:
    """A file-like pipe for record.FrameSink that writes only the frames flagged False (the sample, not its lead-ins)."""

    def __init__(self, fh, flags):
        self.fh, self.flags, self.i = fh, flags, 0

    def write(self, data):
        keep = self.i < len(self.flags) and not self.flags[self.i]
        self.i += 1
        if keep:
            self.fh.write(data)


# Where a frame's draw time goes: the style's layers and the engine's, timed by wrapping them (exclusive time — a wrapped
# call inside another counts for itself only). Canvas 2D records draw calls and rasterises them at the next readback, so
# each wrapped layer flushes its canvas before and after itself (a 1-pixel read): its pixels are paid inside it. Timing
# only: what is drawn is untouched (the flushes make the total a little higher than the plain draw). → { layer: ms per frame }.
LAYERS_JS = """times => {
  const st = Reel.styles[(window.__VIDEO_META__ || {}).style] || {}, acc = {}, stack = [];
  const wrap = (obj, key, name) => {
    if (!obj || typeof obj[key] !== 'function') return null;
    const f = obj[key];
    obj[key] = function () {
      const c = arguments[0] && typeof arguments[0].getImageData === 'function' ? arguments[0] : null;
      if (c) c.getImageData(0, 0, 1, 1);  // what was drawn before this layer is rasterised first: not charged to it
      const a = performance.now(); stack.push(0);
      try { return f.apply(this, arguments); } finally {
        if (c) c.getImageData(0, 0, 1, 1);  // Canvas 2D records and rasterises later: the flush puts the pixels' cost here
        const all = performance.now() - a, kids = stack.pop();
        acc[name] = (acc[name] || 0) + all - kids;
        if (stack.length) stack[stack.length - 1] += all;
      }
    };
    return () => { obj[key] = f; };
  };
  const undo = [wrap(st, 'background', 'background'), wrap(st, 'texture', 'texture'), wrap(st, 'decorate', 'decorations'),
    wrap(st.character, 'draw', 'actor'), wrap(Reel.blocks, 'render', 'blocks'), wrap(Reel.tracks, 'draw', 'tracks')].filter(Boolean);
  let total = 0;
  try {
    for (const t of times) { const a = performance.now(); window.seek(t); player.flush(); total += performance.now() - a; }
  } finally { for (const u of undo) u(); }
  const n = times.length, out = { total: total / n };
  let named = 0;
  for (const k in acc) { out[k] = acc[k] / n; named += acc[k]; }
  out['engine (title, captions, cuts, camera)'] = Math.max(0, total - named) / n;
  return out;
}"""

STYLE_JS = "(() => { const s = Reel.styles[(window.__VIDEO_META__ || {}).style] || {}; return { id: s.id || '', gpu: !!s.gpu, tier: s.tier || null }; })()"


# ══════════════════════════ pure helpers (unit-tested) ══════════════════════
def styles_on_disk(root=ROOT):
    """Every style the bench measures: styles/<id>.js (helpers start with an underscore), the photoreal style left out."""
    return sorted(p.stem for p in (Path(root) / "styles").glob("*.js") if not p.stem.startswith("_") and p.stem not in EXCLUDED)


def style_class(style):
    """'3d' for a WebGL style drawn on the CPU here, else '2d' (a budget may promote a 2D style to 'fast')."""
    return "3d" if style in THREE_D else "2d"


def pct(values, q):
    """The q-th percentile (0…100) of values, linear between the nearest ranks; None for no values."""
    xs = sorted(float(v) for v in values)
    if not xs:
        return None
    k = (len(xs) - 1) * q / 100.0
    lo, hi = math.floor(k), math.ceil(k)
    return xs[lo] + (xs[hi] - xs[lo]) * (k - lo)


def stats(values):
    """{median, p95, n} of a list of ms, rounded to 0.1."""
    if not values:
        return {"median": None, "p95": None, "n": 0}
    return {"median": round(statistics.median(values), 1), "p95": round(pct(values, 95), 1), "n": len(values)}


def sample_times(starts, fps=FPS, run=4, warmup=2):
    """
    The fixed sample over scenes starting at `starts` (+ the end): per scene a run of `run` consecutive frames in the cut
    into it (0.15 s in) and one at 35, 55 and 80 % of it, on the fps grid — a quarter of the sample in a cut, about what a
    video of short scenes spends in them. → (warm-up times, measured times), the warm-up being the
    first frames of the first run again (drawn, never counted). Deterministic: the same video, the same frames.
    """
    times = []
    for i in range(len(starts) - 1):
        a, b = starts[i], starts[i + 1]
        for at in (a + 0.15, a + (b - a) * 0.35, a + (b - a) * 0.55, a + (b - a) * 0.8):
            f0 = int(round(at * fps))
            last = int(math.floor((b - 1e-6) * fps))
            for k in range(run):
                f = min(f0 + k, last)
                times.append(round(f / fps, 6))
    warm = times[:warmup]
    return warm, times


def normalise(ms, calibration, reference):
    """A time measured on a machine whose calibration loop took `calibration` ms, as the reference machine (`reference` ms) would take it."""
    if ms is None or not calibration or not reference:
        return ms
    return ms * reference / calibration


def round_up(x, step):
    return int(math.ceil(x / step) * step)


def budget_for(draw_ms, wall70_s=None, headroom=HEADROOM, cls="2d"):
    """A style's budget from its measured median draw (and projected 70 s wall): headroom × it, rounded up, at least MIN_DRAW; a 2D style inside FAST_DRAW is 'fast'."""
    b = {"class": "fast" if cls == "2d" and draw_ms <= FAST_DRAW else cls, "draw": max(MIN_DRAW, round_up(draw_ms * headroom, DRAW_STEP))}
    if wall70_s is not None:
        b["wall70"] = round_up(wall70_s * headroom, WALL_STEP)
    return b


def judge(results, budgets, calibration, tolerance=1.0, styles=None):
    """
    Every measured style against styles/budgets.json → (rows, problems). A row: style, class, the draw median measured and
    normalised to the reference machine, its budget, the projected 70 s wall and its budget, ok. A problem (one line):
    a style without a budget, a draw (or wall) over budget × tolerance, a 'fast' style over the fast class's ceiling, and
    a style on disk the run did not measure while it has no budget (a new style must add its own).
    """
    ref = (budgets.get("reference") or {}).get("calibration")
    table = budgets.get("styles") or {}
    fast = ((budgets.get("classes") or {}).get("fast") or {}).get("draw")
    fast = round_up(fast * float(budgets.get("headroom") or HEADROOM), DRAW_STEP) if fast else None  # the target, with the budgets' headroom
    rows, problems = [], []
    for st, r in sorted(results.items()):
        draw = (r.get("draw") or {}).get("median")
        norm = normalise(draw, calibration, ref)
        b = table.get(st)
        row = {"style": st, "class": (b or {}).get("class") or style_class(st), "draw": draw, "normalised": None if norm is None else round(norm, 1),
               "budget": (b or {}).get("draw"), "wall70": r.get("wall70"), "wall70Budget": (b or {}).get("wall70"), "ok": True}
        if b is None:
            row["ok"] = False
            problems.append(f"{st}: no budget in styles/budgets.json — measure it (`reely bench --styles {st}`) and add one (`--write-budgets`)")
        elif norm is not None:
            if norm > b["draw"] * tolerance:
                row["ok"] = False
                problems.append(f"{st}: draws in {norm:.1f} ms a frame (normalised; {draw:.1f} ms measured) — over its budget of {b['draw']} ms"
                                + (f" × {tolerance:g}" if tolerance != 1 else ""))
            if row["class"] == "fast" and fast and norm > fast * tolerance:
                row["ok"] = False
                problems.append(f"{st}: a 'fast' style over the fast class's {fast} ms ({norm:.1f} ms)")
            wall = r.get("wall70")
            if wall is not None and b.get("wall70") and normalise(wall, calibration, ref) > b["wall70"] * tolerance:
                row["ok"] = False
                problems.append(f"{st}: a 70 s video would take {wall:.0f} s here — over its budget of {b['wall70']} s")
        rows.append(row)
    for st in styles or []:
        if st not in results and st not in table:
            problems.append(f"{st}: a style without a budget in styles/budgets.json — measure it (`reely bench --styles {st}`) and add one (`--write-budgets`)")
    return rows, problems


def missing_budgets(budgets, root=ROOT):
    """The styles on disk that styles/budgets.json has no entry for (a new style must add its own)."""
    have = budgets.get("styles") or {}
    return [s for s in styles_on_disk(root) if s not in have]


def check_line(style, avg_ms, calibration, budgets=None, size=(1080, 1920)):
    """
    `reely check`'s line on a style's draw time against its budget: (level, text) — level 'ok', 'warn' (over the budget
    after normalising by the calibration loop) or None when there is nothing to say (another frame size, no style).
    The budget was measured on tests/bench.scene.js, so a video's own average is a guide, not the benchmark: never an error.
    """
    if not style or tuple(size) != (1080, 1920) or avg_ms is None or style not in styles_on_disk():
        return None, ""  # a genome, the photoreal style or another frame: not budgeted here
    budgets = load_budgets() if budgets is None else budgets
    b = (budgets.get("styles") or {}).get(style)
    if not b:
        return "warn", f"{style} has no render budget in styles/budgets.json — `reely bench --styles {style} --write-budgets`"
    ref = (budgets.get("reference") or {}).get("calibration")
    norm = normalise(avg_ms, calibration, ref)
    how = f"{norm:.1f} ms normalised by the calibration loop ({calibration:.1f} ms here, {ref:g} on the reference)" if ref and calibration else f"{avg_ms:.1f} ms"
    text = f"{style} ({b.get('class', '2d')}) draws a frame in {how} · budget {b['draw']} ms (measured on tests/bench.scene.js; `reely bench`)"
    return ("warn" if norm > b["draw"] else "ok"), text


def load_budgets(path=BUDGETS):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"format": BUDGET_FORMAT, "styles": {}}


def project(total_ms, one_time_s, seconds=PROJECT_SECONDS, fps=FPS):
    """Wall seconds for a `seconds` video at `fps`: the one-time costs plus every frame at the steady-state total."""
    if total_ms is None:
        return None
    return round(one_time_s + seconds * fps * total_ms / 1000.0, 1)


# ══════════════════════════ the machine ═════════════════════════════════════
def machine():
    """Cores (what the recorder may use, and the logical CPUs), the CPU model, the memory, the load average."""
    import record
    model = platform.processor() or ""
    try:
        for line in Path("/proc/cpuinfo").read_text().splitlines():
            if line.lower().startswith("model name"):
                model = line.split(":", 1)[1].strip()
                break
    except OSError:
        pass
    mem = None
    try:
        for line in Path("/proc/meminfo").read_text().splitlines():
            if line.startswith("MemTotal:"):
                mem = round(int(line.split()[1]) / 1048576, 1)
    except (OSError, ValueError):
        pass
    return {"cpu": model or "unknown", "cores": record.cpu_budget(), "logical": os.cpu_count(), "memGB": mem,
            "system": f"{platform.system()} {platform.release()}", "python": platform.python_version()}


def loadavg():
    try:
        return [float(x) for x in Path("/proc/loadavg").read_text().split()[:3]]
    except (OSError, ValueError):
        return None


# ══════════════════════════ measuring ═══════════════════════════════════════
def build_page(style, out_root):
    """tests/bench.scene.js built in `style` → (index.html, seconds)."""
    t0 = time.time()
    r = subprocess.run([sys.executable, str(ROOT / "build.py"), str(SCENE), "--style", style, "--name", f"bench-{style}", "--out", str(out_root)],
                       capture_output=True, text=True, cwd=str(ROOT))
    if r.returncode != 0:
        raise RuntimeError(f"the benchmark does not build in {style}:\n{(r.stdout + r.stderr).strip()[-1500:]}")
    return Path(out_root) / f"bench-{style}" / "index.html", time.time() - t0


def cpu_profile(page, times, html):
    """
    A CPU profile (the DevTools protocol, 0.2 ms sampling) over `times`, by function and the script it is in (build.py's
    inlined `<script>/* name */`) → {self: top 10 by self time (the native canvas calls: where the pixels are paid),
    inclusive: top 10 page functions by time with everything they call (where in the engine or the style it comes from)}, ms a frame.
    """
    import re
    lines = Path(html).read_text(encoding="utf-8", errors="replace").split("\n")
    marks = [(i, m.group(1)) for i, line in enumerate(lines) for m in [re.match(r"<script>/\* (.*?) \*/", line)] if m]

    def script_of(ln):
        name = "page"
        for i, n in marks:
            if i <= ln:
                name = n
            else:
                break
        return name
    cdp = page.context.new_cdp_session(page)
    cdp.send("Profiler.enable")
    cdp.send("Profiler.setSamplingInterval", {"interval": 200})
    cdp.send("Profiler.start")
    page.evaluate("ts => { for (const t of ts) { window.seek(t); player.flush(); } }", times)
    prof = cdp.send("Profiler.stop")["profile"]
    cdp.detach()
    nodes = {n["id"]: n for n in prof["nodes"]}
    parent = {c: n["id"] for n in prof["nodes"] for c in n.get("children", [])}
    dt = {}
    samples, deltas = prof.get("samples") or [], prof.get("timeDeltas") or []
    for k, sid in enumerate(samples):
        if k + 1 < len(deltas):
            dt[sid] = dt.get(sid, 0) + deltas[k + 1] / 1000.0

    def key(nid):
        cf = nodes[nid]["callFrame"]
        name = cf.get("functionName") or "(anonymous)"
        if name.startswith("(") and name != "(anonymous)":
            return f"{name} · browser"
        return f"{name} · {script_of(cf.get('lineNumber', -1)) if cf.get('url') else 'native'}"
    own, incl = {}, {}
    for nid, ms in dt.items():
        k = key(nid)
        own[k] = own.get(k, 0) + ms
        seen, x = set(), nid
        while x is not None:  # inclusive: every function on the stack once
            kx = key(x)
            if kx not in seen:
                incl[kx] = incl.get(kx, 0) + ms
                seen.add(kx)
            x = parent.get(x)
    n = max(1, len(times))
    wrappers = {"(root) · browser", "(anonymous) · native", "evaluate · native", "seek · engine.js", "render · engine.js", "paintFrameBody · engine.js",
                "paintFrameIn · engine.js", "flush · engine.js", "(program) · browser", "(idle) · browser"}
    top_self = sorted(own.items(), key=lambda kv: -kv[1])[:10]
    top_incl = [kv for kv in sorted(incl.items(), key=lambda kv: -kv[1]) if kv[0] not in wrappers and not kv[0].endswith("· native")][:10]
    return {"self": [{"function": k, "ms": round(v / n, 2)} for k, v in top_self],
            "inclusive": [{"function": k, "ms": round(v / n, 2)} for k, v in top_incl]}


def encode_cost(raw, frames, size, crf=18, preset="medium"):
    """The record's own x264 on `frames` raw RGBA frames of `size` in the file `raw` → (wall ms, CPU ms) per frame."""
    import record
    before = resource.getrusage(resource.RUSAGE_CHILDREN)
    t0 = time.time()
    out = Path(raw).with_suffix(".mp4")
    record.ffmpeg(["-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{size[0]}x{size[1]}", "-framerate", str(FPS), "-i", str(raw),
                   *record.x264_args(FPS, crf, preset), str(out)], "encoding the bench frames")
    wall = time.time() - t0
    after = resource.getrusage(resource.RUSAGE_CHILDREN)
    cpu = (after.ru_utime - before.ru_utime) + (after.ru_stime - before.ru_stime)
    out.unlink(missing_ok=True)
    return round(wall * 1000 / frames, 1), round(cpu * 1000 / frames, 1)


def record_cost(html, style, out_root, fps):
    """A real record of the whole benchmark (record.py, its default browsers, no audio) → total ms per frame in steady state, one-time s, workers."""
    out = Path(out_root) / f"bench-{style}" / "bench.mp4"
    t0 = time.time()
    r = subprocess.run([sys.executable, str(ROOT / "record.py"), str(html), "--fps", str(fps), "--no-audio", "--no-script", "--no-cache", "--out", str(out)],
                       capture_output=True, text=True, cwd=str(ROOT))
    wall = time.time() - t0
    if r.returncode != 0:
        raise RuntimeError(f"the record of the benchmark failed in {style}:\n{(r.stdout + r.stderr).strip()[-1500:]}")
    rep = json.loads((Path(html).parent / "render.latest.json").read_text(encoding="utf-8"))
    frames = sum(s["frames"] for s in rep["scenes"])
    secs = [s["seconds"] or 0 for s in rep["scenes"]]
    workers = rep.get("workers") or 1
    steady = max(sum(secs) / workers, max(secs))  # the browsers share the scenes; none finishes before its longest scene
    out.unlink(missing_ok=True)
    return {"total": round(steady * 1000 / frames, 1), "recordOneTime": round(max(0.0, wall - steady), 1), "workers": workers,
            "frames": frames, "fps": fps, "wall": round(wall, 1)}


def measure(styles, quick=False, run=None, profile=True, record_it=True, out_root=OUT, log=print):
    """Every style in `styles` → (results {style: …}, calibration ms (median over the run), machine, loads)."""
    import record
    from playwright.sync_api import sync_playwright
    run = run or (2 if quick else 3)
    results, cals = {}, []
    load0 = loadavg()
    t_launch = time.time()
    with sync_playwright() as p:
        browser = record.launch(p)
        launch_s = time.time() - t_launch
        blank = browser.new_page()
        cals.append(blank.evaluate(CALIBRATE_JS, 5 if quick else 9))
        blank.close()
        for st in styles:
            log(f"  {st:<13}", end="")
            html, build_s = build_page(st, out_root)
            t0 = time.time()
            page, errors = record.open_player(browser, html)
            boot_s = time.time() - t0
            info = page.evaluate(STYLE_JS)
            size = record.frame_of(html)
            _, starts = record.read_format(html)
            gpu = bool(info.get("gpu"))
            warm, times = sample_times(starts, FPS, run, 2)
            t0 = time.time()
            page.evaluate("t => { window.seek(t); player.flush(); }", times[0])
            first_ms = (time.time() - t0) * 1000  # the style's first frame: sprites baked, caches filled
            page.evaluate(SPLIT_JS, [warm, None, FPS, False, 0])
            row = {"style": st, "class": style_class(st), "gpu": gpu, "tier": info.get("tier"), "frames": len(times),
                   "oneTime": {"build": round(build_s, 2), "browser": round(launch_s, 2), "boot": round(boot_s, 2), "firstFrame": round(first_ms / 1000, 2)}}
            if quick:
                split = page.evaluate(SPLIT_JS, [times, None, FPS, False, 0])
                row["draw"] = stats([s[0] for s in split])
            else:
                with tempfile.TemporaryDirectory(dir=str(out_root)) as tmp:
                    raw = Path(tmp) / "frames.rgba"
                    with open(raw, "wb") as fh:
                        sink = record.FrameSink(lambda n: None, size)
                        sink.begin(_Keep(fh, preroll_flags(times, FPS)))
                        split = page.evaluate(SPLIT_JS, [times, sink.url, FPS, bool(getattr(record, "CAPTURE_DELTA", False)), getattr(record, "CAPTURE_MERGE", 6)])
                        sink.server.shutdown()
                        if sink.error:
                            raise RuntimeError(sink.error)
                    row["draw"] = stats([s[0] for s in split])
                    row["readback"] = stats([s[1] for s in split])
                    row["post"] = stats([s[2] for s in split])
                    row["capture"] = stats([s[1] + s[2] for s in split])
                    enc_wall, enc_cpu = encode_cost(raw, len(times), size)
                    row["encode"] = {"wall": enc_wall, "cpu": enc_cpu}
                row["layers"] = {k: round(v, 2) for k, v in page.evaluate(LAYERS_JS, times[::2] or times).items()}
                if profile:
                    row["profile"] = cpu_profile(page, times[::2] or times, html)
            if errors:
                row["errors"] = errors[:3]
            page.close()
            cals.append(_calibrate(browser, 3 if quick else 5))
            if record_it and not quick:
                rec = record_cost(html, st, out_root, FPS)
                row["record"] = rec
                row["total"] = rec["total"]
                one = row["oneTime"]
                one["record"] = rec["recordOneTime"]
                row["wall70"] = project(rec["total"], one["build"] + one["browser"] + one["boot"] + one["firstFrame"] + one["record"])
            results[st] = row
            log(f" draw {row['draw']['median']:8.1f} ms" + (f" · capture {row['capture']['median']:6.1f} · encode {row['encode']['wall']:6.1f}" if "capture" in row else "")
                + (f" · total {row['total']:7.1f} ms/frame · 70 s → {row['wall70']:.0f} s" if row.get("total") is not None else ""))
        browser.close()
    return results, round(statistics.median(cals), 2), {"before": load0, "after": loadavg(), "calibrations": [round(c, 2) for c in cals]}


def _calibrate(browser, reps):
    page = browser.new_page()
    try:
        return page.evaluate(CALIBRATE_JS, reps)
    finally:
        page.close()


# ══════════════════════════ publishing ══════════════════════════════════════
def _f(v, d=1):
    return "—" if v is None else f"{v:.{d}f}"


def markdown(report, budgets):
    """docs/perf/README.md from a bench report."""
    m = report["machine"]
    rows, problems = judge(report["styles"], budgets, report["calibration"])
    by = {r["style"]: r for r in rows}
    out = ["# Render speed per style", "",
           "Measured by `reely bench` (tools/bench.py) on `tests/bench.scene.js` — six dense scenes (titles, captions, camera",
           "moves, cuts, an actor, a track, figure / comparison / flow + graph / zoom / timeline / counter blocks) — drawn in every",
           f"style at 1080×1920. This file and `bench.latest.json` beside it are written by `reely bench --publish`.", "",
           f"**Machine**: {m['cpu']} · {m['cores']:g} cores for the recorder ({m['logical']} logical) · {m['memGB']} GB · {m['system']} · "
           f"load {report['load']['before']} before, {report['load']['after']} after · calibration loop {report['calibration']} ms "
           f"(styles/budgets.json's reference: {(budgets.get('reference') or {}).get('calibration', '—')} ms) · {report['date']}", "",
           "ms per frame, median (p95) over the fixed sample. **draw**: the page's render(t) (seek + flush, in the browser) · "
           "**capture**: the full readback and the POST to the recorder · **encode**: the record's libx264 (crf 18, medium) alone, "
           "wall (CPU) · **total**: a real `record.py` of the whole benchmark with its default browsers, steady state, per frame · "
           f"**70 s**: the projected wall for a {PROJECT_SECONDS} s video at {FPS} fps, one-time costs included · "
           "**budget**: styles/budgets.json (draw ms · 70 s wall), checked by `reely bench --check`.", "",
           "| style | class | draw | capture | encode | total | 70 s | one-time | budget |",
           "|---|---|---|---|---|---|---|---|---|"]
    order = sorted(report["styles"].values(), key=lambda r: (r["class"] == "3d", -(r.get("total") or r["draw"]["median"] or 0)))
    for r in order:
        b = by.get(r["style"]) or {}
        one = r.get("oneTime") or {}
        one_s = sum(v for k, v in one.items() if k != "browser")
        cap = r.get("capture") or {}
        enc = r.get("encode") or {}
        out.append(f"| `{r['style']}` | {b.get('class') or r['class']} | {_f(r['draw']['median'])} ({_f(r['draw']['p95'])}) | "
                   f"{_f(cap.get('median'))} ({_f(cap.get('p95'))}) | {_f(enc.get('wall'))} ({_f(enc.get('cpu'))}) | {_f(r.get('total'))} | "
                   f"{_f(r.get('wall70'), 0)} s | {_f(one_s)} s | {b.get('budget', '—')} ms · {b.get('wall70Budget', '—')} s{'' if b.get('ok', True) else ' ✗'} |")
    twod = [r for r in report["styles"].values() if r["class"] != "3d" and r.get("capture") and r.get("encode")]
    if twod:
        med = lambda xs: statistics.median(xs)  # noqa: E731
        cap = med([r["capture"]["median"] for r in twod])
        post = med([r["post"]["median"] for r in twod if r.get("post")] or [0])
        enc, cpu = med([r["encode"]["wall"] for r in twod]), med([r["encode"]["cpu"] for r in twod])
        draw = med([r["draw"]["median"] for r in twod])
        under = sum(1 for r in twod if r["draw"]["median"] < r["capture"]["median"])
        out += ["", "## What a frame costs, in short", "",
                f"- Over the {len(twod)} 2D styles the median frame draws in **{draw:.1f} ms**, but its capture takes **{cap:.1f} ms** "
                f"({post:.1f} ms of it finding the rows that changed and POSTing them to the recorder, one frame a request — the record "
                "batches four and overlaps the upload with drawing, so this is an upper bound; the readback itself is a few ms) and its encode "
                f"**{enc:.1f} ms** of wall on all cores (**{cpu:.1f} ms of CPU**). {under} of {len(twod)} styles draw faster than "
                "their frame is captured: for most styles the recorder's pipeline, not the style, sets the speed.",
                "- Inside the draw, Canvas 2D records and rasterises at the next readback, so the CPU profile's self time sits in "
                "`getImageData` (the rasterisation) and `drawImage` (compositing buffers: the camera's world layer, the cut's two pictures); "
                "the layer split below flushes around each layer to put the pixels where they are drawn.",
                "- Measured on a machine shared with other jobs (the load average is above): single runs move by ±30 %, "
                "the capture and encode columns most. The budgets carry 1.5× headroom (at least 15 ms) for that."]
    out += ["", "## Where the draw time goes", "",
            "Exclusive ms per frame in the style's layers (the wrapped `background`, `texture`, `decorate`, the actor, the blocks, the",
            "tracks) and the rest of the engine (title, captions, cuts, camera), then the top functions of a CPU profile (self time).", ""]
    for r in order:
        lay = r.get("layers")
        if not lay:
            continue
        parts = sorted(((k, v) for k, v in lay.items() if k != "total"), key=lambda kv: -kv[1])
        out.append(f"- **{r['style']}** ({_f(lay.get('total'))} ms): " + ", ".join(f"{k} {v:.1f}" for k, v in parts if v >= 0.05))
        prof = r.get("profile") or {}
        if prof.get("inclusive"):
            out.append("  — inclusive: " + ", ".join(f"`{p['function']}` {p['ms']:.1f}" for p in prof["inclusive"][:6]))
        if prof.get("self"):
            out.append("  — self: " + ", ".join(f"`{p['function']}` {p['ms']:.1f}" for p in prof["self"][:4]))
    if problems:
        out += ["", "## Over budget", ""] + [f"- {p}" for p in problems]
    out += ["", "Re-measure: `flock /tmp/reely-heavy.lock ./reely bench --publish` (≈ 20 min; `--styles a,b` for some). "
            "Budgets: `./reely bench --write-budgets` after a deliberate change. CI: `./reely bench --quick --check`.", ""]
    return "\n".join(out)


def write_budgets(report, old, path=BUDGETS):
    """styles/budgets.json from a full report: every measured style's budget, the classes; unmeasured styles kept. The
    reference calibration stays the one the file has (every budget is on one scale): this run's times are normalised
    onto it first. A file without one takes this run's."""
    table = dict(old.get("styles") or {})
    ref = dict(old.get("reference") or {})
    if not ref.get("calibration"):
        ref = {"machine": report["machine"], "calibration": report["calibration"], "date": report["date"]}
    cal = report["calibration"]
    for st, r in report["styles"].items():
        wall = r.get("wall70")
        table[st] = budget_for(normalise(r["draw"]["median"], cal, ref["calibration"]),
                               None if wall is None else normalise(wall, cal, ref["calibration"]), cls=r["class"])
    data = {"format": BUDGET_FORMAT,
            "about": "per-style render budgets at 1080×1920, measured on tests/bench.scene.js by `reely bench` (tools/bench.py): "
                     f"draw = ms per frame of render(t), wall70 = s for a {PROJECT_SECONDS} s video at {FPS} fps on the reference machine; "
                     f"{HEADROOM:g}× the measured median, rounded up. Times measured elsewhere are normalised by the calibration loop first. "
                     "A new style adds its own entry (`reely bench --styles <id> --write-budgets`); `reely bench --check` fails without one.",
            "reference": ref,
            "headroom": HEADROOM,
            "classes": {"fast": {"draw": int(FAST_DRAW), "about": "a 2D style that draws a frame in 25 ms or less: the target for premium stylized videos"},
                        "2d": {"about": "Canvas 2D, drawn by Skia on the CPU"},
                        "3d": {"about": "WebGL on the CPU rasteriser (SwiftShader) here; a real GPU draws it many times faster"}},
            "styles": dict(sorted(table.items()))}
    Path(path).write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    return data


# ══════════════════════════ main ════════════════════════════════════════════
def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely bench", description=HELP)
    ap.add_argument("--styles", help="only these styles (comma-separated; default: every styles/*.js but realistic)")
    ap.add_argument("--quick", action="store_true", help="draw only, a few frames a style, no record (CI: the budget check in about a minute)")
    ap.add_argument("--check", action="store_true", help="exit 1 when a style is over its budget (normalised by the calibration loop) or has none")
    ap.add_argument("--tolerance", type=float, default=1.0, help="× the budgets before a style fails --check (CI machines: 1.3)")
    ap.add_argument("--frames", type=int, help="consecutive frames per run of the sample (default 3; --quick 2)")
    ap.add_argument("--no-record", action="store_true", help="skip the real record (no total, no 70 s projection)")
    ap.add_argument("--no-profile", action="store_true", help="skip the CPU profile of each style")
    ap.add_argument("--publish", action="store_true", help="also write docs/perf/bench.latest.json and docs/perf/README.md")
    ap.add_argument("--write-budgets", action="store_true", help="set styles/budgets.json from this run (1.5× the median, rounded up)")
    ap.add_argument("--json", action="store_true", help="print the report as JSON")
    a = ap.parse_args(argv)
    every = styles_on_disk()
    styles = [s.strip() for s in a.styles.split(",") if s.strip()] if a.styles else every
    unknown = [s for s in styles if s not in every]
    if unknown:
        print(f"reely bench: no style {', '.join(unknown)} (have: {', '.join(every)})", file=sys.stderr)
        return 2
    budgets = load_budgets()
    OUT.mkdir(parents=True, exist_ok=True)
    m = machine()
    print(f"reely bench · {len(styles)} style(s) · {'quick: draw only' if a.quick else 'draw · capture · encode · record'} · 1080×1920\n"
          f"  machine  {m['cpu']} · {m['cores']:g} cores · {m['memGB']} GB · load {loadavg()}")
    t0 = time.time()
    try:
        results, cal, load = measure(styles, a.quick, a.frames, not a.no_profile, not a.no_record, OUT, log=lambda s, end="\n": print(s, end=end, flush=True))
    except Exception as e:  # noqa: BLE001 - a browser or build failure: one line, exit 2
        print(f"\nreely bench: {type(e).__name__}: {e}", file=sys.stderr)
        return 2
    report = {"format": FORMAT, "date": time.strftime("%Y-%m-%d"), "machine": m, "calibration": cal, "load": load, "quick": a.quick,
              "seconds": round(time.time() - t0, 1), "scene": "tests/bench.scene.js", "fps": FPS, "styles": results}
    if a.write_budgets:
        if a.quick:
            print("reely bench: --write-budgets needs a full run (draw and the 70 s projection), not --quick", file=sys.stderr)
            return 2
        budgets = write_budgets(report, budgets)
    rows, problems = judge(results, budgets, cal, a.tolerance, every if a.check and not a.styles else None)
    report["check"] = {"tolerance": a.tolerance, "rows": rows, "problems": problems}
    ref = (budgets.get("reference") or {}).get("calibration")
    print(f"\n  calibration {cal} ms (reference {ref or '—'} ms: × {(ref / cal if ref and cal else 1):.2f} to normalise) · {report['seconds']:.0f} s")
    print(f"  {'style':<13} {'class':<5} {'draw':>7} {'norm':>7} {'budget':>7}  {'70 s':>7} {'budget':>7}")
    for r in rows:
        print(f"  {r['style']:<13} {r['class']:<5} {_f(r['draw']):>7} {_f(r['normalised']):>7} {str(r['budget'] or '—'):>7}  "
              f"{_f(r['wall70'], 0):>7} {str(r['wall70Budget'] or '—'):>7}  {'✓' if r['ok'] else '✗'}")
    name = "bench.quick.json" if a.quick else "bench.latest.json"
    (OUT / name).write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"  report  {OUT / name}")
    if a.write_budgets:
        print(f"  budgets {BUDGETS}")
    if a.publish:
        PERF.mkdir(parents=True, exist_ok=True)
        old = {}
        try:
            old = json.loads((PERF / "bench.latest.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            pass
        merged = dict(report, styles=dict((old.get("styles") or {}) if a.styles else {}, **results))
        merged.pop("check", None)
        (PERF / "bench.latest.json").write_text(json.dumps(merged, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        (PERF / "README.md").write_text(markdown(merged, budgets), encoding="utf-8")
        print(f"  published {PERF / 'README.md'}")
    for p in problems:
        print(f"  ✗ budget: {p}")
    if a.check:
        if problems:
            return 1
        print(f"  ✓ every style inside its budget{f' × {a.tolerance:g}' if a.tolerance != 1 else ''}")
    if a.json:
        print(json.dumps(report, indent=1, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
