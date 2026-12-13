#!/usr/bin/env python3
"""
record.py — one command in, finished mp4 out.

    python record.py videos/seed.scene.js                # build, capture, encode, mux
    python record.py out/seed/index.html                 # record an existing build
    python record.py videos/seed.scene.js --scenes 4,7   # re-render two scenes, reuse the rest
    python record.py videos/seed.scene.js --scenes 1-5   # …or record a long video in chunks
    python record.py videos/seed.scene.js --resume       # carry on after an interrupted run
    python record.py videos/seed.scene.js --proxy        # 540×960, fast encode → out/seed/seed.proxy.mp4 (for reely judge)

Pipeline
  1. (scene file given) build.py bundles it into out/<name>/index.html
  2. the format comes from the page: N scenes of S seconds (//@scenes, //@sceneDuration;
     default 10 × 8 s). Frame k of the video is the picture at exactly k / fps seconds.
  3. headless Chromium opens the page in capture mode. For every frame it calls
     window.seek(k / fps) and hands the finished 1080×1920 pixels of the stage canvas
     straight to ffmpeg — lossless, no image file in between (--capture raw, the
     default). --capture png or jpeg screenshots every frame to disk instead. The
     player is a pure function of time, so scenes are captured in parallel by several
     browsers and still match a single-pass render bit for bit.
  4. each scene becomes its own H.264 segment (libx264, High profile, yuv420p, BT.709),
     written to a temporary name and renamed only when ffmpeg exits 0, so a stopped
     run never leaves a bad file
  5. the soundtrack is rendered by the page itself through an OfflineAudioContext
     (same timeline as playback), normalised to −16 LUFS (or //@loudness) with a −1 dBTP true-peak
     limit, and pulled out as WAV
  6. segments are joined with the concat demuxer (-c copy) and the audio is muxed as
     AAC (-c:v copy). The result is verified with ffprobe.
  7. the director's script (the scene file, its narration manifest, the hashes of the audio and manifests
     they name) goes into one metadata tag of the mp4 by a -c copy remux whose streams are proven
     unchanged; `reely reverse x.mp4` restores the files (tools/reverse.py). --no-script leaves it out.
Segments are kept and every scene has a fingerprint (its own definition, its timing and
words, the scene before it, the engine, the style, the encode settings), so a second run
renders only the scenes that changed and reuses the rest (--no-cache renders them all;
--scenes and --resume still pick scenes by hand). Scenes are handed to one browser per
CPU, longest first, and the run ends with the render time of every scene
(out/<name>/render.latest.json has it as data). A long record should run detached — see
"Long records" in the README.
"""
import argparse
import base64
import hashlib
import http.server
import json
import multiprocessing as mp
import os
import shutil
import struct
import subprocess
import sys
import threading
import time
from pathlib import Path

W, H = 1080, 1920  # the 9:16 frame; a page built with //@aspect 16:9 or 1:1 draws another (tools/aspect.py: frame_of) — scene count and length come from the page too (see read_format)
# GPU off: Canvas 2D is rasterised by Skia on the CPU and WebGL by the SwiftShader that ships inside Chromium, with fixed
# colour and font settings. No GPU, driver or system GL is in the loop, so the same browser draws the same frame every run.
CHROME_ARGS = ["--disable-gpu", "--enable-unsafe-swiftshader", "--force-color-profile=srgb", "--font-render-hinting=none", "--disable-lcd-text",
               "--hide-scrollbars", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling",
               "--disable-renderer-backgrounding", "--allow-file-access-from-files"]
GPU_ARGS = [a for a in CHROME_ARGS if a != "--disable-gpu"] + ["--ignore-gpu-blocklist", "--enable-gpu-rasterization"]  # --gpu: use the real one
LONG_RECORD_MIN = 20  # above this estimate the run prints how to keep it alive
SOFT3D_WORKERS = 2  # browsers for a WebGL style on a software renderer at most: its rasteriser is multi-threaded already (measured, see README)
SOFT3D_BROWSER_GB = 1.5  # memory one realistic browser takes (measured: about 1.1 GB at its peak), with room to spare
TICK_EVERY = 1  # a worker reports every frame, so slow 3D frames still show steady progress
STEM_HEADROOM_DB = -1.0  # --stems: the loudest stem peaks here at most (one trim for all four: they still sum to the mix)
PROGRESS_EVERY = 30  # seconds between progress lines
GPU_STYLES = ("realistic", "three3d", "space")  # drawn by WebGL: the frame guard also counts NaN marks
STALL_AFTER = 300  # seconds without a single new frame before the run says so
# --proxy: the same video at half size and a fast encode, for looking and judging (tools/judge.py), never for delivery.
# The stage is drawn at half scale through the engine's own path — the backing store of the stage canvas is 540×960 and
# render(t) sets its transform to 0.5 (what the live player does on a small screen) — so a proxy frame is the picture
# render(t) draws, at half the pixels; nothing is drawn at full size and shrunk. Its segments, cache and report live
# apart from the full record's (.proxy/ beside .record/): the two never mix.
PROXY_SCALE = 0.5
PROXY_CRF, PROXY_PRESET = 26, "veryfast"
# The stage at another size, the way sheet.py's live-floor timing does it: the backing store, and every loaded style's own
# buffers (a living-styles video has one style per world, as the engine's own resize tells them all).
SCALE_JS = """s => { const c = document.getElementById('rl-stage');
  c.width = Math.round(player.width * s); c.height = Math.round(player.height * s);
  for (const st of Object.values(Reel.styles || {})) if (st && st.resize) st.resize(c.width, c.height); return [c.width, c.height]; }"""


def console():
    """UTF-8 output on every platform — a Windows pipe or log file defaults to a legacy code page."""
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)  # line by line, so a detached log is live


def tint(code, text):
    """ANSI colour on terminals that understand it; plain text in logs, pipes and the legacy Windows console."""
    ok = sys.stdout.isatty() and not os.environ.get("NO_COLOR") and (os.name != "nt" or os.environ.get("WT_SESSION") or os.environ.get("TERM"))
    return f"\033[{code}m{text}\033[0m" if ok else text


RENDERER_JS = """() => { try { const gl = document.createElement('canvas').getContext('webgl'), e = gl.getExtension('WEBGL_debug_renderer_info');
  return String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch (err) { return 'unknown'; } }"""
# One scene's frames: seek, read the stage canvas, hand the pixels to the recorder. The page drives the loop itself, so
# there is no round trip to Python per frame. A Blob body is the fast upload path in Chromium.
# The frame guard: what every captured frame is measured by, in the page, on the pixels that go to the encoder —
# [mean luma, lowest, highest (0…255, on every 4th pixel each way), NaN marks]. A NaN mark is a pixel of exact magenta
# (255, 0, 255), which the realistic style's final pass paints where the light is not a number (a shader's 0 / 0: WebGL
# would write it as black, or a clamp would hide it as a sparkle) and which its gamut never lets a real colour reach.
# Counted in the GPU styles (`gpu`) only. frame_problems() below decides what is broken; record.py fails a run with any.
GUARD_FN = """(px, w, h, gpu) => {
  let sum = 0, n = 0, lo = 255, hi = 0, nan = 0;
  for (let y = 0; y < h; y += 4) for (let x = 0, i = y * w * 4; x < w; x += 4, i += 16) {
    const l = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    sum += l; n++; if (l < lo) lo = l; if (l > hi) hi = l;
  }
  if (gpu) for (let i = 0; i < px.length; i += 4) if (px[i] === 255 && px[i + 1] === 0 && px[i + 2] === 255) nan++;
  return [Math.round(sum / n * 100) / 100, Math.round(lo * 100) / 100, Math.round(hi * 100) / 100, nan];
}"""
GUARD_NANS = 1  # this many NaN marks in one frame of a GPU style: broken
GUARD_EDGE = 0.6  # seconds at both ends of the video where black or one flat colour is expected (qa.py's EDGE)
GUARD_BLACK = 6  # mean luma under this: a black frame (qa.py's YAVG rule)
GUARD_FLAT = 6  # highest − lowest sampled luma under this: one flat colour, nothing was drawn
# One frame now, measured by the guard (the --capture png / jpeg path, and tests).
GUARD_JS = "gpu => { const c = document.getElementById('rl-stage'); return (" + GUARD_FN + ")(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height, gpu); }"
# One scene's frames: seek, read the stage canvas, hand the pixels to the recorder. The page drives the loop itself, so
# there is no round trip to Python per frame. A Blob body is the fast upload path in Chromium. Every frame is measured by
# the guard on its way out; the measurements come back for frame_problems().
# Speed (measured on 4 CPUs, README "Recording"): moving 8 MB of pixels out of Chromium costs more CPU than drawing a 2D
# frame (the renderer, the blob registry and the network service each copy it), so the page sends less and less often:
#  · only the rows that changed since the frame before (`delta`): every frame goes as a header — Int32 [rows, runs, then
#    each run's first row and end] — and the bytes of those rows; the first frame of a capture is whole (one run of all
#    rows), a frame equal to the one before is a header of no runs. The recorder keeps the previous frame, writes the runs into it and hands the encoder the whole frame, so the
#    encoder gets exactly the canvas's pixels (tests/browser/capture.py proves it byte for byte);
#  · `batch` frames in one POST, with one POST in flight while the page draws the next batch (the upload and the encoder
#    overlap the drawing; one request at a time keeps the order).
CAPTURE_BATCH = 4  # whole frames' bytes per POST (and 4× as many frames at most)
CAPTURE_DELTA = True  # send the changed rows only
CAPTURE_MERGE = 6  # unchanged rows between two changed runs that are sent anyway, to keep the runs few
CAPTURE_JS = """async ([first, count, fps, url, w, h, gpu, batch, delta]) => {
  const c = document.getElementById('rl-stage'), ctx = c.getContext('2d'), guard = """ + GUARD_FN + """, seen = [];
  if (c.width !== w || c.height !== h) throw new Error(`stage canvas is ${c.width}×${c.height}, expected ${w}×${h}`);
  batch = Math.max(1, batch || 1);
  const MERGE = """ + str(CAPTURE_MERGE) + """, row = w * 4;
  let parts = [], frames = 0, bytes = 0, from = 0, flight = null, failed = null, prev = null;
  const send = async () => {                              // the frames so far → one POST, sent while the next ones are drawn
    const blob = new Blob(parts), at = from, n = frames;
    parts = []; frames = bytes = 0; from += n;
    if (flight) await flight;                             // one request in flight: the frames arrive in order
    if (failed) throw failed;
    flight = fetch(url + '/' + at + '?n=' + n, { method: 'POST', body: blob })
      .then(async r => { if (!r.ok) failed = new Error('the recorder refused frame ' + (first + at) + ': ' + (await r.text())); })
      .catch(e => { failed = failed || e; });
  };
  const runsOf = (a, b) => {                              // the rows where two frames differ, as [first, end) runs
    const runs = [];
    let open = -1, last = -1;
    for (let y = 0; y < h; y++) {
      let x = y * w, end = x + w;
      while (x < end && a[x] === b[x]) x++;
      if (x === end) continue;
      if (open >= 0 && y - last - 1 <= MERGE) last = y;
      else { if (open >= 0) runs.push(open, last + 1); open = last = y; }
    }
    if (open >= 0) runs.push(open, last + 1);
    return runs;
  };
  for (let k = 0; k < count; k++) {
    window.seek((first + k) / fps);                       // frame-exact: time is the only input
    const px = ctx.getImageData(0, 0, c.width, c.height).data, now = new Uint32Array(px.buffer, px.byteOffset, w * h);
    seen.push(guard(px, c.width, c.height, gpu));
    const runs = delta && prev ? runsOf(prev, now) : [0, h];
    parts.push(new Int32Array([h, runs.length / 2, ...runs]));
    if (runs.length === 2 && runs[0] === 0 && runs[1] === h) parts.push(px);
    else for (let i = 0; i < runs.length; i += 2) parts.push(px.subarray(runs[i] * row, runs[i + 1] * row));
    for (let i = 0; i < runs.length; i += 2) bytes += (runs[i + 1] - runs[i]) * row;
    prev = now; frames++;
    if (bytes >= batch * row * h || frames >= 4 * batch) await send();   // a body of `batch` whole frames' bytes at most
  }
  if (frames) await send();
  if (flight) await flight;
  if (failed) throw failed;
  return seen;
}"""


def frame_problems(seen, first, fps, duration, gpu):
    """
    The broken frames among one scene's guard measurements (GUARD_FN, frame `first` onward) → [(frame, kind, detail)]:
    'nan' (a GPU style's frame with GUARD_NANS or more NaN marks, anywhere), 'black' and 'flat' (outside GUARD_EDGE of
    either end of the video). Pure.
    """
    out = []
    for k, (luma, lo, hi, nan) in enumerate(seen):
        f = first + k
        t = f / fps
        edge = t < GUARD_EDGE or t > duration - GUARD_EDGE
        if gpu and nan >= GUARD_NANS:
            out.append((f, "nan", f"{nan} pixel(s) whose light is not a number (a NaN out of a shader, marked magenta)"))
        elif not edge and luma < GUARD_BLACK:
            out.append((f, "black", f"the frame is black (mean luma {luma:.1f})"))
        elif not edge and hi - lo < GUARD_FLAT:
            out.append((f, "flat", f"the frame is one flat colour (luma {lo:.0f}…{hi:.0f}): nothing was drawn"))
    return out


def duration_problems(total, fps, frames, file_s, audio_s, bounce_s):
    """
    The recorded file against the build's length → one line per mismatch (none: the lengths agree). `total` frames at
    `fps` is the build; `frames` and `file_s` the file's frames and container length; `audio_s` its audio stream's length
    (None: no audio); `bounce_s` the soundtrack the page bounced (None: not bounced in this run). Pure.
    """
    want, out = total / fps, []
    if frames != total:
        out.append(f"the file has {frames} frames, the build {total} ({want:.3f} s at {fps} fps)")
    if abs(file_s - want) > 1.5 / fps:
        out.append(f"the file lasts {file_s:.3f} s, the build {want:.3f} s")
    if audio_s is not None and abs(audio_s - want) > max(0.1, 1.5 / fps):
        out.append(f"the sound lasts {audio_s:.3f} s, the picture {want:.3f} s")
    if bounce_s is not None and abs(bounce_s - want) > 0.1:
        out.append(f"the bounced soundtrack is {bounce_s:.3f} s long, the picture {want:.3f} s")
    return out


def guard_report(problems, fps, bounds):
    """frame_problems() of every scene → one line per run of frames of the same kind, scene and time on it."""
    runs = []
    for f, kind, detail in sorted(problems):
        if runs and runs[-1][1] == kind and runs[-1][3] == f - 1:
            runs[-1][3] = f
        else:
            runs.append([f, kind, detail, f])
    lines = []
    for a, kind, detail, b in runs:
        sc = max(k for k in range(len(bounds) - 1) if a >= bounds[k])
        span = f"frame {a}" if a == b else f"frames {a}–{b}"
        lines.append(f"scene {sc + 1} · t={a / fps:.2f}s · {span}: {detail}")
    return lines


# What a scene's pixels depend on, as text (functions by their source): the scene itself, its title, its length, where it
# starts, its words, its beat — and the same of the scene before it, which is still on screen during the transition.
FINGERPRINT_JS = """() => {
  const v = Reel._video, n = Reel.SCENES, code = [];
  // a function an engine module installed (it carries .engine) is engine code, not the scene file's: its source is in the
  // shared scripts and what it reads is in that module's fingerprint(), so it does not tie the scene to the whole file
  const ser = (x, i) => JSON.stringify(x === undefined ? null : x, (k, val) => { if (typeof val === 'function') { if (val.engine) return 'engine:' + val.engine; code[i] = true; return 'fn:' + val.toString(); } return val; });
  // keys an engine module marks as sound only (Reel.extend keys.audio: a scene's `form`, `mic`, `voiceColor`) never change a
  // pixel: left out of the scene's definition, so a sound edit draws no frame again (a scene without one is serialised as before)
  const mods0 = Reel.ext && Reel.ext.all ? Reel.ext.all() : [], AUDIO = new Set(mods0.flatMap(d => (d.keys && d.keys.audio) || []));
  const pic = x => { if (!x || typeof x !== 'object' || Array.isArray(x) || !Object.keys(x).some(k => AUDIO.has(k))) return x;
    const o = {}; for (const k of Object.keys(x)) if (!AUDIO.has(k)) o[k] = x[k]; return o; };
  const one = i => [ser(pic(v.scenes[i]), i), ser(v.titles[i], i), Reel.SCENE_DURS[i], ser(Reel.sceneWords(i).map(w => [w.w, w.t0, w.t1]), i), ser(Reel.beats[i], i)]
    .concat(Reel.scenePhones && Reel.scenePhones(i).length ? [ser(Reel.scenePhones(i).map(x => [x.p, x.t0, x.t1]), i)] : []);  // the phonemes move the lips
  // what an engine module says scene i also depends on (the camera: every camera of the video and the cuts) — appended
  // only when a module says something, so the fingerprints of a video that uses no such module stay as they were
  const more = i => (Reel.ext && Reel.ext.all ? Reel.ext.all().map(d => (typeof d.fingerprint === 'function' && d.fingerprint(i)) || '').join('') : '');
  const scenes = [];
  for (let i = 0; i < n; i++)
    scenes.push(JSON.stringify([one(i), Reel.SCENE_STARTS[i], i ? one(i - 1) : null, i === n - 1 ? Reel.DURATION : null,
      ser(v.captions || null, i), ser(v.captionStyle || null, i), v.captions === false, v.layout || null]) + more(i));
  // a video-level key an engine module reads (its Reel.extend keys.video: `tracks` live on the whole timeline, a video-level
  // `camera`) may change any scene — appended only when set, so the caches of videos without one stay valid
  const mods = Reel.ext && Reel.ext.all ? Reel.ext.all() : [],
    wide = [...new Set(mods.flatMap(d => (d.keys && d.keys.video) || []))].filter(k => v[k] != null && !AUDIO.has(k)).sort();
  if (wide.length) {
    const all = ser(wide.map(k => [k, v[k]]), n);
    for (let i = 0; i < n; i++) scenes[i] += '|' + all;
  }
  // an extension the scene file registers (Reel.extend above Reel.video) may change any scene: all of them depend on the
  // whole file then. The engine modules (modules/*.js) are in the shared scripts already.
  const own = !!(Reel.ext && Reel.ext.all && Reel.ext.all().some(d => !/^modules\\//.test(Reel.ext.source(d.id) || '')));
  return { scenes, code: scenes.map((_, i) => !!(own || code[n] || code[i] || code[i - 1])) };
}"""


def fail(msg):
    print(f"\n{tint(31, 'RECORD FAILED')}  {msg}", file=sys.stderr)
    sys.exit(2)


def page_scripts(html):
    """(everything every scene shares, the scene file) as text, from the scripts build.py inlined into the page."""
    import re
    text = Path(html).read_text(encoding="utf-8", errors="replace")
    scripts = re.findall(r"<script>/\* (.*?) \*/\n(.*?)\n</script>", text, flags=re.S)
    meta = read_meta(html)
    shared = json.dumps({k: meta.get(k) for k in ("title", "bg", "ui", "style", "fonts", "palette", "seed", "outro")}, sort_keys=True)
    # meta keys that change pixels are appended only when set, so the caches of videos without them stay valid:
    # `loop` (in a //@loop on video blocks, titles and actors are present from their first frame), `texture` (every frame),
    # `likeness` (the digest of //@likeness: a person's tone, hair, eyes and shape)
    shared += "".join(f"|{k}={meta[k]}" for k in ("loop", "texture", "motion", "likeness") if meta.get(k))
    if not scripts:
        return shared + hashlib.sha1(text.encode("utf-8")).hexdigest(), ""
    return shared + "".join(hashlib.sha1(src.encode("utf-8")).hexdigest() for _, src in scripts[:-1]), scripts[-1][1]


def scene_keys(html, settings, frames, chrome, gpu, stage3d, size=None, browser=None):
    """
    One fingerprint per scene: equal fingerprints mean equal frames. A scene written as data (title, say, block, shot)
    depends on its own definition only; a scene with code in it (draw, setup) also depends on the whole scene file,
    because its functions may call helpers defined anywhere in it. `browser`: an open one to use (a test's), else one is
    launched for this.
    """
    shared, scene_src = page_scripts(html)

    def read(br):
        page = br.new_page(viewport={"width": 320, "height": 568}, device_scale_factor=1)
        try:
            page.goto(Path(html).resolve().as_uri() + "?capture=1&stage3d=preview&frame=0")
            page.wait_for_function("window.__ready === true || !!window.__error", timeout=180_000)
            err = page.evaluate("window.__error || null")
            if err:
                raise RuntimeError(f"player failed to boot: {err}")
            return page.evaluate(FINGERPRINT_JS)
        finally:
            page.close()
    if browser is not None:
        fp = read(browser)
    else:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            br = launch(p, chrome, gpu)
            try:
                fp = read(br)
            finally:
                br.close()
    size = size or frame_of(html)
    base = shared + json.dumps(settings, sort_keys=True) + f"{size[0]}x{size[1]}|{stage3d}|{int(bool(gpu))}"
    return [hashlib.sha1((base + f"|{n}|" + sc + (scene_src if code else "")).encode("utf-8")).hexdigest() for sc, code, n in zip(fp["scenes"], fp["code"], frames)]


def cpu_budget():
    """CPUs this process may really use: the affinity mask, capped by a container's CPU quota (cgroup v2 or v1)."""
    try:
        n = float(len(os.sched_getaffinity(0)))
    except AttributeError:  # macOS, Windows
        n = float(os.cpu_count() or 2)
    try:
        quota, period = Path("/sys/fs/cgroup/cpu.max").read_text().split()[:2]
        if quota != "max":
            n = min(n, int(quota) / int(period))
    except (OSError, ValueError):
        try:
            quota = int(Path("/sys/fs/cgroup/cpu/cpu.cfs_quota_us").read_text())
            if quota > 0:
                n = min(n, quota / int(Path("/sys/fs/cgroup/cpu/cpu.cfs_period_us").read_text()))
        except (OSError, ValueError):
            pass
    return max(1.0, n)


def mem_available_gb():
    """Memory the system can still hand out (Linux); None where it cannot be read."""
    try:
        for line in Path("/proc/meminfo").read_text().splitlines():
            if line.startswith("MemAvailable:"):
                return int(line.split()[1]) / 1048576
    except (OSError, ValueError):
        pass
    return None


def soft3d_workers(budget):
    """
    Browsers for a 3D style drawn on the CPU. One browser already keeps every core busy, so a second one adds little
    (measured on 2 CPUs: 592 s with two, 659 s with one) — and on a machine with a single CPU (or a container quota of
    one) two browsers only share it, each at half speed. So: two only when there are at least two CPUs and the memory
    for both, otherwise one.
    """
    n = SOFT3D_WORKERS if budget >= 2 else 1
    mem = mem_available_gb()
    if mem is not None:
        n = max(1, min(n, int(mem / SOFT3D_BROWSER_GB)))
    return n


def frame_of(html):
    """(width, height) of the frame a built page draws: 1080×1920, or what its //@aspect makes it."""
    from tools import aspect
    return aspect.frame_of(html)


def read_meta(html):
    """The meta build.py wrote into the page (title, style, format, …); {} when there is none."""
    text = Path(html).read_text(encoding="utf-8", errors="replace")
    at = text.find("window.__VIDEO_META__=")
    if at >= 0:
        try:
            return json.JSONDecoder().raw_decode(text, at + len("window.__VIDEO_META__="))[0]
        except ValueError:
            pass
    return {}


def read_format(html):
    """(scene count, start time of every scene plus the end) from the meta build.py wrote into the page; 10 × 8 s when it says nothing."""
    meta = read_meta(html)
    n, dur = int(meta.get("scenes") or 10), float(meta.get("sceneDuration") or 8)
    durs = meta.get("sceneDurations")
    if isinstance(durs, list) and len(durs) == n:  # narration-timed: every scene has its own length
        starts = [0.0]
        for d in durs:
            starts.append(round(starts[-1] + float(d), 6))
        return n, starts
    return n, [k * dur for k in range(n + 1)]


def launch(p, chrome=None, gpu=False):
    """Playwright's Chromium if installed, else a system Chrome/Chromium. gpu=True lets Chrome use the real GPU."""
    args = GPU_ARGS if gpu else CHROME_ARGS
    if chrome:
        return p.chromium.launch(executable_path=chrome, headless=True, args=args)
    tried = []
    found = [os.environ.get("REELY_CHROME")] + [shutil.which(x) for x in ("google-chrome", "chromium", "chromium-browser", "chrome")] + ["/opt/pw-browsers/chromium" if Path("/opt/pw-browsers/chromium").exists() else None]
    for kw in ({}, {"channel": "chrome"}, *({"executable_path": x} for x in found if x)):
        try:
            return p.chromium.launch(headless=True, args=args, **kw)
        except Exception as e:  # noqa: BLE001 - try the next candidate
            tried.append(str(e).splitlines()[0])
    raise RuntimeError("no usable Chromium — run `playwright install chromium` or pass --chrome /path/to/chrome\n  " + "\n  ".join(tried))


def open_player(browser, html, stage3d="auto", size=None):
    """The page in capture mode, booted → (page, errors). `size` other than the page's own frame (--proxy): the stage is drawn at that size."""
    full = frame_of(html)
    size = tuple(size or full)
    page = browser.new_page(viewport={"width": size[0], "height": size[1]}, device_scale_factor=1)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(Path(html).resolve().as_uri() + "?capture=1" + ("" if stage3d == "auto" else f"&stage3d={stage3d}"))
    page.wait_for_function("window.__ready === true || !!window.__error", timeout=180_000)
    err = page.evaluate("window.__error || null")
    if err:
        raise RuntimeError(f"player failed to boot: {err}")
    if tuple(size) != tuple(full):
        got = page.evaluate(SCALE_JS, size[0] / full[0])
        if tuple(got) != tuple(size):
            raise RuntimeError(f"the stage could not be drawn at {size[0]}×{size[1]} (it is {got[0]}×{got[1]})")
    return page, errors


def ffmpeg(args, what):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise RuntimeError(f"ffmpeg failed while {what}:\n{r.stderr.strip()[-1500:]}")


# A style whose look is a still grain over the whole frame pays for that grain again at every key frame (woodcut: ≈ 0.85 MB
# a key frame at 1080×1920 against ≈ 0.1 MB without its grain — 69 % of its bits are the grain), and nothing inside a scene
# needs a key frame: every scene is its own segment and starts on one. These styles' segments carry one key frame, the
# scene's first (x264 still adds one on a cut it detects inside a scene). The frames are the same pixels; only the
# bitstream differs (tides: −20 % on a 9 s scene). Other styles keep the 4 s GOP, so their files are byte for byte as before.
SCENE_GOP_STYLES = frozenset({"woodcut"})
GOP_SECONDS, SCENE_GOP_SECONDS = 4, 60  # 60: the longest a scene may last


def gop_frames(fps, style=None):
    """The x264 GOP (-g) for a video in this style: 4 s, or the whole scene for SCENE_GOP_STYLES."""
    return fps * (SCENE_GOP_SECONDS if style in SCENE_GOP_STYLES else GOP_SECONDS)


def x264_args(fps, crf, preset, gop=None):
    """The encode every segment shares, whatever the frames arrive as: full-range RGB in, BT.709 limited-range 4:2:0 out."""
    return ["-vf", "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p",
            "-c:v", "libx264", "-profile:v", "high", "-pix_fmt", "yuv420p", "-crf", str(crf), "-preset", preset,
            "-g", str(gop or fps * GOP_SECONDS), "-bf", "2", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
            "-video_track_timescale", "24000", "-an"]


def encode_files(frames_dir, ext, seg, fps, crf, preset, gop=None):
    """PNG or JPEG frames of one scene -> one H.264 segment. Temp name first, rename on success."""
    tmp = seg.with_name(seg.stem + ".tmp.mp4")
    ffmpeg(["-framerate", str(fps), "-start_number", "0", "-i", str(frames_dir / f"f_%05d.{ext}"), *x264_args(fps, crf, preset, gop), str(tmp)], f"encoding {seg.name}")
    os.replace(tmp, seg)


class FrameSink:
    """A loopback endpoint the page POSTs raw RGBA frames to (CAPTURE_JS: whole, or the rows changed since the frame before,
    a batch to a body). Each frame, made whole, goes into the encoder's stdin, in order."""

    def __init__(self, on_frame, size=(W, H)):
        sink, row = self, size[0] * 4
        self.pipe, self.next, self.error, self.on_frame, self.hashes, self.bytes = None, 0, None, on_frame, None, 0  # bytes: what the page sent
        self.frame = bytearray(row * size[1])  # the frame as the encoder last got it: a delta frame is written into it

        class Handler(http.server.BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"  # keep-alive: one connection carries the whole scene

            def reply(self, code, text=""):
                body = text.encode("utf-8")
                self.send_response(code)
                for k, v in (("Access-Control-Allow-Origin", "*"), ("Access-Control-Allow-Methods", "POST, OPTIONS"), ("Access-Control-Allow-Headers", "*"),
                             ("Access-Control-Allow-Private-Network", "true"), ("Content-Type", "text/plain; charset=utf-8"), ("Content-Length", str(len(body)))):
                    self.send_header(k, v)
                self.end_headers()
                self.wfile.write(body)

            def do_OPTIONS(self):
                self.reply(204)

            def do_POST(self):
                left = int(self.headers.get("Content-Length") or 0)
                path, _, query = self.path.partition("?")
                tail = path.rsplit("/", 1)[-1]
                if not tail.isdigit():  # the reachability check before the first scene
                    self.rfile.read(left)
                    return self.reply(200, "ok")
                n = int(query[2:]) if query.startswith("n=") and query[2:].isdigit() else 1  # frames in this body (CAPTURE_JS batches them)
                problem = sink.error
                if not problem and (int(tail) != sink.next or n < 1):
                    problem = sink.error = f"expected frame {sink.next}, got frame {tail} ×{n}"
                frame = memoryview(sink.frame)

                def read(view):  # exactly len(view) bytes of the body into view → False when the body ends first
                    nonlocal left
                    got = 0
                    while got < len(view):
                        r = self.rfile.readinto(view[got:])
                        if not r:
                            return False
                        got += r
                    left -= got
                    return True

                for _ in range(n if not problem else 0):  # each frame: its header, then the bytes of the rows it changes
                    head = bytearray(8)
                    if left < 8 or not read(memoryview(head)):
                        problem = sink.error = "the browser closed the connection in the middle of a frame"
                        break
                    rows, nruns = struct.unpack("<ii", head)
                    spans = bytearray(8 * nruns) if 0 <= nruns <= rows else None  # 0 runs: the frame before, again (a held picture)
                    if rows != size[1] or spans is None or left < len(spans) or (spans and not read(memoryview(spans))):
                        problem = sink.error = f"frame {sink.next}: a header the recorder cannot read ({rows} rows, {nruns} runs)"
                        break
                    runs = struct.unpack(f"<{2 * nruns}i", spans)
                    whole = nruns == 1 and runs == (0, rows)
                    if not whole and (sink.next == 0 or any(not (0 <= a < b <= rows) for a, b in zip(runs[::2], runs[1::2]))
                                      or any(runs[i] < runs[i - 1] for i in range(2, len(runs), 2))):
                        problem = sink.error = f"frame {sink.next}: changed rows {list(runs)[:6]} without a whole frame before them" if sink.next == 0 else f"frame {sink.next}: rows out of the frame or out of order {list(runs)[:6]}"
                        break
                    ok = True
                    sink.bytes += 8 + len(spans) + sum(b - a for a, b in zip(runs[::2], runs[1::2])) * row
                    for a, b in zip(runs[::2], runs[1::2]):
                        ok = ok and left >= (b - a) * row and read(frame[a * row:b * row])
                    if not ok:
                        problem = sink.error = "the browser closed the connection in the middle of a frame"
                        break
                    try:
                        if sink.hashes is not None:
                            sink.hashes.append(hashlib.sha1(frame).hexdigest())
                        sink.pipe.write(frame)
                    except (OSError, ValueError) as e:
                        problem = sink.error = f"the encoder stopped taking frames ({e})"
                        break
                    sink.next += 1
                    sink.on_frame(sink.next)
                if not problem and left:
                    problem = sink.error = f"more bytes than the {n} frame(s) the body announced"
                while left > 0:  # what is left of a body the recorder could not take
                    chunk = self.rfile.read(min(left, 1 << 20))
                    if not chunk:
                        break
                    left -= len(chunk)
                if problem:
                    return self.reply(500, problem)
                self.reply(204)

            def log_message(self, *_):
                pass

        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}/frame"

    def begin(self, pipe, hashes=False):
        """A new scene: frames from 0 into `pipe`. hashes=True keeps the sha1 of every frame handed over (tests, --frame-hashes)."""
        self.pipe, self.next, self.error, self.hashes, self.bytes = pipe, 0, None, [] if hashes else None, 0


def capture_raw(page, sink, first, count, seg, fps, crf, preset, size=(W, H), gpu=False, hashes=False, gop=None):
    """One scene, lossless and file-less: canvas pixels -> loopback -> ffmpeg stdin -> H.264 segment. → the guard's measurements."""
    tmp, log = seg.with_name(seg.stem + ".tmp.mp4"), seg.with_suffix(".log")
    with open(log, "wb") as err:
        enc = subprocess.Popen(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{size[0]}x{size[1]}", "-framerate", str(fps), "-i", "-",
                                *x264_args(fps, crf, preset, gop), str(tmp)], stdin=subprocess.PIPE, stderr=err)
        sink.begin(enc.stdin, hashes)
        problem, seen = None, []
        try:
            seen = page.evaluate(CAPTURE_JS, [first, count, fps, sink.url, size[0], size[1], gpu, CAPTURE_BATCH, CAPTURE_DELTA])
        except Exception as e:  # noqa: BLE001 - a page error or a refused frame; reported below with ffmpeg's own words
            problem = str(e).splitlines()[0]
        finally:
            try:
                enc.stdin.close()
            except OSError:
                pass
            code = enc.wait()
    detail = log.read_text(encoding="utf-8", errors="replace").strip()[-1500:]
    log.unlink(missing_ok=True)
    if problem or sink.error or code != 0 or sink.next != count:
        tmp.unlink(missing_ok=True)
        raise RuntimeError(f"{sink.error or problem or 'ffmpeg failed'} — {seg.name} stopped at frame {sink.next} of {count}" + (f"\n{detail}" if detail else ""))
    os.replace(tmp, seg)
    return seen


def capture_files(page, work, s, first, count, seg, ext, fps, crf, preset, keep, tick, size=(W, H), gpu=False, gop=None):
    """One scene the classic way: a screenshot per frame on disk, then one encode. → the guard's measurements."""
    fdir = work / f"frames_{s:02d}"
    shutil.rmtree(fdir, ignore_errors=True)
    fdir.mkdir(parents=True)
    seen = []
    for k in range(count):
        page.evaluate("t => window.seek(t)", (first + k) / fps)  # frame-exact: time is the only input
        seen.append(page.evaluate(GUARD_JS, gpu))
        page.screenshot(path=str(fdir / f"f_{k:05d}.{ext}"), type="png" if ext == "png" else "jpeg",
                        clip={"x": 0, "y": 0, "width": size[0], "height": size[1]}, **({} if ext == "png" else {"quality": 92}))
        tick(k + 1)
    encode_files(fdir, ext, seg, fps, crf, preset, gop)
    if not keep:
        shutil.rmtree(fdir, ignore_errors=True)
    return seen


def worker(job):
    """One process = one browser. Takes scenes off the shared list until it is empty (and optionally bounces the audio first)."""
    from playwright.sync_api import sync_playwright
    html, work, jobs, fps, mode, crf, preset, chrome, audio, keep, gpu, stage3d, lead, q, size, hashes = job
    work = Path(work)
    try:
        with sync_playwright() as p:
            browser = launch(p, chrome, gpu)
            page, errors = open_player(browser, html, stage3d, size)
            guard3d = read_meta(html).get("style") in GPU_STYLES  # the NaN marks are counted in the WebGL styles only
            gop = gop_frames(fps, read_meta(html).get("style"))
            if lead:  # what the style says about itself, before the first frame
                q.put(("style", page.evaluate("(() => { const s = Reel.styles[(window.__VIDEO_META__ || {}).style] || {}; return { id: s.id, gpu: !!s.gpu, tier: s.tier || null }; })()")))
            if audio:  # the page renders its own soundtrack offline, exactly as scheduled for playback
                def bounce(options, target):
                    stats = page.evaluate("o => Reel.audio.bounce(o)", options)
                    size, data = 1 << 20, bytearray()
                    for i in range((stats["bytes"] + size - 1) // size):
                        data += base64.b64decode(page.evaluate("([i, s]) => Reel.audio.wavChunk(i, s)", [i, size]))
                    tmp = target.with_name(target.stem + ".tmp.wav")
                    tmp.write_bytes(data)
                    os.replace(tmp, target)
                    return stats
                t0 = time.time()
                stats = bounce({"sampleRate": 48000}, work / "audio.wav")
                stats["seconds"] = round(time.time() - t0, 1)
                q.put(("audio", stats))
                if audio == "stems":  # each bus alone, without the mix's limiter, at the gain the mix was normalised by less one
                    # shared trim (trimDb) that keeps the loudest stem at −1 dBFS: they sum to the mix × the trim and never clip
                    for bus in page.evaluate("Reel.audio.BUSES"):
                        t0 = time.time()
                        st = bounce({"sampleRate": 48000, "stem": bus, "headroom": STEM_HEADROOM_DB}, work / f"stem.{bus}.wav")
                        st["seconds"] = round(time.time() - t0, 1)
                        q.put(("stem", st))
            current = [0]
            sink = FrameSink(lambda n: q.put(("tick", current[0], n)) if n % TICK_EVERY == 0 else None, size) if mode == "raw" else None
            if sink:  # can this browser reach the recorder at all? If not, fall back to screenshots rather than fail.
                try:
                    page.evaluate("url => fetch(url + '/ping', { method: 'POST', body: new Blob(['ping']) }).then(r => r.ok || Promise.reject(new Error(r.status)))", sink.url)
                except Exception as e:  # noqa: BLE001
                    q.put(("note", f"this browser cannot post frames to the recorder ({str(e).splitlines()[0]}); using PNG screenshots instead"))
                    sink, mode = None, "png"
            while True:
                chunk = jobs.get()
                if chunk is None:  # one of these per worker ends the list
                    break
                s, first, count = chunk
                t0 = time.time()
                current[0] = s
                seg = work / f"seg_{s:02d}.mp4"
                if sink:
                    seen = capture_raw(page, sink, first, count, seg, fps, crf, preset, size, guard3d, hashes, gop)
                    if hashes:
                        q.put(("hashes", s, sink.hashes))
                else:
                    seen = capture_files(page, work, s, first, count, seg, "jpg" if mode == "jpeg" else "png", fps, crf, preset, keep,
                                         lambda n, s=s: q.put(("tick", s, n)) if n % TICK_EVERY == 0 else None, size, guard3d, gop)
                if errors:
                    raise RuntimeError(f"page error while rendering scene {s + 1}: {errors[0]}")
                q.put(("guard", s, first, seen))  # before "scene": the parent decides whether the segment may be reused
                q.put(("scene", s, round(time.time() - t0, 1)))
            if lead:  # asked after the last frame, so the probe cannot touch a captured one
                q.put(("renderer", page.evaluate(RENDERER_JS)))
            browser.close()
        q.put(("done", os.getpid()))
    except Exception as e:  # noqa: BLE001 - reported to the parent, which aborts the run
        q.put(("error", f"{type(e).__name__}: {e}"))


def embed_script(mp4, html, scene, a, size):
    """
    The director's script into the finished file (tools/reverse.py: the scene file, its narration manifest, the names and
    hashes of the audio and manifests it names, the page meta, these settings), in place: `mp4` is remuxed with every packet
    copied and the streams proven unchanged. → {"bytes", "digest", "source", "streams"}, or None when it could not be
    embedded — then the file stays as it was, and the reason is printed (the video itself is fine).
    """
    from tools import reverse
    mp4 = Path(mp4)
    tmp = mp4.with_name(mp4.stem + ".script.mp4")
    try:
        payload = reverse.payload_for(html, scene, {"fps": a.fps, "proxy": bool(a.proxy), "size": list(size), "crf": a.crf, "preset": a.preset},
                                      style=getattr(a, "style", None), palette=getattr(a, "palette", None))
        text = reverse.pack(payload)
        info = reverse.embed(mp4, tmp, text)
        os.replace(tmp, mp4)
    except (reverse.ReverseError, OSError, UnicodeDecodeError) as e:
        tmp.unlink(missing_ok=True)
        print(f"  ! the director's script is not in the file ({e}) — `reely reverse` will measure it as any other mp4")
        return None
    return {"bytes": info["bytes"], "digest": reverse.digest_of(dict(payload, format=reverse.FORMAT)),
            "source": payload["build"]["source"], "scene": payload["scene"]["file"], "streams": info["streams"]}


def has_cover(mp4):
    """True when the file carries an attached picture (cover art)."""
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream_disposition=attached_pic", "-of", "csv=p=0", str(mp4)],
                       capture_output=True, text=True)
    return "1" in r.stdout.split()


def has_script(mp4):
    """True when the file carries the director's script tag (tools/reverse.py: reely_script)."""
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", f"format_tags=reely_script", "-of", "csv=p=0", str(mp4)],
                       capture_output=True, text=True)
    return bool(r.stdout.strip())


def attach_poster(mp4, png):
    """
    --poster: the image as the mp4's cover art — a second video stream marked attached_pic (JPEG), by a remux that copies
    every other stream and the metadata. → the image's name, or None when it is missing, the remux failed or the file
    carries the director's script (the file stays as it was; the reason is printed). ffmpeg's mp4 muxer writes cover art
    only into iTunes metadata and the script only as an mdta key (`use_metadata_tags`): one file cannot hold both, so a
    master keeps its script and the cover goes on the delivery encode (`reely encode --poster`).
    """
    mp4, png = Path(mp4), Path(png)
    if not png.is_file():
        print(f"  ! --poster: {png} is missing — `reely poster` writes it; the mp4 has no cover art")
        return None
    if has_script(mp4):
        print(f"  ! --poster: this master carries the director's script, and an mp4 cannot hold both — the cover goes on the delivery "
              f"encode: reely encode {mp4} --poster {png}  (or render with --no-script)")
        return None
    tmp = mp4.with_name(mp4.stem + ".cover.mp4")
    try:
        ffmpeg(["-i", str(mp4), "-i", str(png), "-map", "0", "-map", "1", "-map_metadata", "0", "-c:v:0", "copy", "-c:a", "copy", "-c:v:1", "mjpeg", "-q:v:1", "2",
                "-disposition:v:1", "attached_pic", "-movflags", "+faststart", str(tmp)], "attaching the poster")
        if not has_cover(tmp):
            raise RuntimeError("ffmpeg wrote no attached picture")
        os.replace(tmp, mp4)
    except (RuntimeError, OSError) as e:
        tmp.unlink(missing_ok=True)
        print(f"  ! --poster: the cover art could not be attached ({e})")
        return None
    return png.name


def probe(path):
    """The finished file's streams. Its frames are counted as the video stream's packets (H.264 in mp4: one frame a packet,
    every one of them written by the encoder): -count_frames would decode the whole video, seconds at the end of every record."""
    r = subprocess.run(["ffprobe", "-v", "error", "-count_packets", "-show_entries", "stream=codec_type,codec_name,profile,pix_fmt,width,height,r_frame_rate,nb_read_packets,sample_rate,channels,duration:format=duration,size",
                        "-of", "json", str(path)], capture_output=True, text=True, encoding="utf-8", errors="replace")
    info = json.loads(r.stdout or "{}")
    for st in info.get("streams", []):  # the name callers read: the packets ARE the frames here
        if st.get("codec_type") == "video" and "nb_read_packets" in st:
            st["nb_read_frames"] = st["nb_read_packets"]
    return info


def parse_scenes(s, n_scenes):
    out = set()
    try:
        for part in s.split(","):
            a, _, b = part.strip().partition("-")
            out.update(range(int(a), int(b or a) + 1))
    except ValueError:
        fail(f"--scenes takes numbers and ranges, e.g. 3,7-8 (got {s!r})")
    bad = [x for x in out if not 1 <= x <= n_scenes]
    if bad or not out:
        fail(f"--scenes: {sorted(bad) or s!r} is outside 1–{n_scenes}")
    return sorted(x - 1 for x in out)


def minutes(seconds):
    return f"{seconds:.0f} s" if seconds < 90 else f"{seconds / 60:.0f} min"


def main():
    budget = cpu_budget()
    ap = argparse.ArgumentParser(description="Render a Reel video to mp4 (frame-exact, headless)")
    ap.add_argument("input", help="a *.scene.js file (built first) or a built out/<name>/index.html")
    ap.add_argument("--out", help="output mp4 (default: out/<name>/<name>.mp4)")
    ap.add_argument("--fps", type=int, default=24)
    ap.add_argument("--workers", type=int,
                    help=f"parallel browsers (default: one per CPU this process may use — {max(1, int(budget))} here; a 3D style drawn on the CPU "
                         f"already uses every core from one browser, so it gets at most {SOFT3D_WORKERS}, and one on a single CPU or in little memory)")
    ap.add_argument("--no-cache", action="store_true", help="render every scene, also the ones whose fingerprint has not changed since the last record")
    ap.add_argument("--scenes", help="render only these scenes, e.g. 3,7-8; finished segments of the other scenes are reused")
    ap.add_argument("--resume", action="store_true", help="render only the scenes an interrupted run did not finish, then assemble")
    ap.add_argument("--shard", metavar="K/N",
                    help="render only the scenes shard K of N is given (`reely shard plan … --n N` prints the plan; the same on every machine) into the "
                         "scene cache, and assemble nothing unless every scene is then cached; carry the cache over with `reely cache export`")
    ap.add_argument("--costs", action="append", default=[], metavar="JSON",
                    help="with --shard: balance the plan by the seconds an earlier record measured (render.latest.json / shard.latest.json; give every machine the same file)")
    ap.add_argument("--merge", nargs="+", metavar="SRC",
                    help="assemble from other shards' scene caches (tars of `reely cache export`, out/<name>/ or cache folders): each segment whose "
                         "fingerprint is this build's is taken, nothing is rendered, and a scene no source brings fails the run")
    ap.add_argument("--cache-dir", metavar="DIR", help="keep the scene cache (segments, fingerprints, the bounce) in DIR instead of out/<name>/.record (.proxy)")
    ap.add_argument("--capture", choices=["raw", "png", "jpeg"], default="raw",
                    help="raw: lossless canvas pixels piped to the encoder (default, fastest) · png: lossless screenshots on disk · jpeg: q92 screenshots")
    ap.add_argument("--jpeg", action="store_true", help="same as --capture jpeg")
    ap.add_argument("--crf", type=int, help=f"x264 quality (default 18; --proxy: {PROXY_CRF})")
    ap.add_argument("--preset", help=f"x264 preset (default medium; --proxy: {PROXY_PRESET})")
    ap.add_argument("--proxy", action="store_true",
                    help=f"a quick look: {round(W * PROXY_SCALE)}×{round(H * PROXY_SCALE)} drawn at half scale through the engine's own path, a fast encode "
                         f"(crf {PROXY_CRF}, {PROXY_PRESET}) → out/<name>/<name>.proxy.mp4, with its own scene cache (.proxy/) apart from the full record's")
    ap.add_argument("--keep-frames", action="store_true", help="keep every frame as an image file (implies --capture png unless jpeg is chosen)")
    ap.add_argument("--no-audio", action="store_true")
    ap.add_argument("--frame-hashes", metavar="JSON", help="(--capture raw) write the sha1 of every frame handed to the encoder, per scene, to JSON: proof that two records drew the same pixels")
    ap.add_argument("--no-guard", action="store_true",
                    help="do not fail the record on a black, flat or NaN-marked frame (the frame guard still measures every frame)")
    ap.add_argument("--no-script", action="store_true",
                    help="leave the director's script out of the file (by default the scene file, its narration manifest and the hashes of what they name "
                         "go into one mp4 metadata tag, `reely reverse` restores them; the picture and sound are the same either way)")
    ap.add_argument("--stems", action="store_true",
                    help="also write each audio bus alone beside the mp4 - <name>.music.wav .fx.wav .voice.wav .bed.wav, before the mix's limiter, at its gain "
                         "less one trim shared by all four that keeps the loudest at -1 dBFS (trimDb), so they never clip and sum to the mix x the trim")
    ap.add_argument("--poster", nargs="?", const="auto", metavar="PNG",
                    help="set the mp4's cover art (an attached picture) from out/<name>/poster.png (`reely poster` writes it) or this image")
    ap.add_argument("--style", help="(scene file input) override //@style")
    ap.add_argument("--palette", help="(scene file input) override //@palette: a name from palettes.json, key=value pairs, or 'none'")
    ap.add_argument("--name", help="(scene file input) output folder name")
    ap.add_argument("--aspect", help="(scene file input) the frame: 9:16, 16:9 (1920×1080) or 1:1 (1080×1080) — overrides //@aspect; the record goes to "
                                     "out/<name>-16x9/<name>-16x9.mp4 beside the vertical one")
    ap.add_argument("--chrome", help="path to a Chrome/Chromium binary")
    ap.add_argument("--gpu", action="store_true", help="render on the real GPU (needed for full-quality three3d; pixels may differ slightly between machines)")
    ap.add_argument("--stage3d", "--quality", dest="stage3d", choices=["auto", "ultra", "full", "draft", "preview"], default="auto",
                    help="3D styles — auto: full quality (three3d on a CPU: half-resolution draft) · realistic: ultra (1080p shading, 4 shutter samples), "
                         "full (80 %%, 3 samples: the default), draft (60 %%, 2), preview (50 %%, 1)")
    a = ap.parse_args()
    console()
    if a.fps < 1:
        fail("--fps must be at least 1")
    if a.scenes and a.resume:
        fail("use --scenes or --resume, not both")
    shard_k = shard_n = None
    if a.shard:
        try:
            from tools.shard import parse_shard
            shard_k, shard_n = parse_shard(a.shard)
        except ValueError as e:
            fail(str(e))
    picked = [o for o, on in (("--scenes", a.scenes), ("--resume", a.resume), ("--shard", a.shard), ("--merge", a.merge)) if on]
    if len(picked) > 1:
        fail(f"use one of {' / '.join(picked)}: each picks the scenes this run renders")
    if (a.shard or a.merge) and a.no_cache:
        fail(f"{'--shard' if a.shard else '--merge'} works through the scene cache: drop --no-cache")
    if a.costs and not a.shard:
        fail("--costs balances a --shard plan: give --shard K/N too (or use `reely shard plan … --costs`)")
    if a.crf is None:
        a.crf = PROXY_CRF if a.proxy else 18
    if a.preset is None:
        a.preset = PROXY_PRESET if a.proxy else "medium"
    size = None  # the frame comes from the page (its //@aspect): set once the build is known

    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            fail(f"{tool} is not installed or not on PATH")
    try:
        import playwright  # noqa: F401
    except ImportError:
        fail("Playwright is missing:  pip install playwright && playwright install chromium   (see README: use a venv on systems with a managed Python)")

    src = Path(a.input)
    if not src.is_file():
        fail(f"not found: {src}")
    if src.suffix == ".js":
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import build as builder
        try:
            html = builder.build(src, a.style, a.name, palette_override=a.palette, aspect_override=a.aspect)
        except builder.BuildError as e:
            builder.die(e.args[0])
    else:
        html = src.resolve()
    name = html.parent.name
    out = Path(a.out).resolve() if a.out else html.parent / (f"{name}.proxy.mp4" if a.proxy else f"{name}.mp4")
    work = Path(a.cache_dir).resolve() if a.cache_dir else html.parent / (".proxy" if a.proxy else ".record")  # a proxy shares no segment, fingerprint or bounce with the full record
    work.mkdir(parents=True, exist_ok=True)
    mode = "jpeg" if a.jpeg else a.capture
    if a.keep_frames and mode == "raw":
        mode = "png"

    fw, fh = frame_of(html)
    size = (round(fw * PROXY_SCALE), round(fh * PROXY_SCALE)) if a.proxy else (fw, fh)
    # ── plan: scenes -> frame ranges ───────────────────────────────────────
    n_scenes, starts = read_format(html)
    if a.stage3d == "auto" and read_meta(html).get("style") == "realistic":
        a.stage3d = "draft" if a.proxy else "full"  # a recording is the finished picture, also on a machine without a GPU; a proxy is a look
    bounds = [round(t * a.fps) for t in starts]  # scene k is frames bounds[k] … bounds[k+1]-1
    lengths = [starts[k + 1] - starts[k] for k in range(n_scenes)]
    shape = f"{n_scenes} scenes × {lengths[0]:.4g} s" if max(lengths) - min(lengths) < 1e-6 else f"{n_scenes} scenes, {min(lengths):.3g}–{max(lengths):.3g} s each"
    total = bounds[-1]
    seg_of = lambda s: work / f"seg_{s:02d}.mp4"  # noqa: E731
    settings = {"fps": a.fps, "crf": a.crf, "preset": a.preset, "scenes": n_scenes, "frames": total, "bounds": bounds}
    gop = gop_frames(a.fps, read_meta(html).get("style"))
    if gop != a.fps * GOP_SECONDS:  # named only when it is not the default, so every other video's cache stays valid
        settings["gop"] = gop
    if a.proxy:
        settings["size"] = list(size)
    manifest_path = work / "manifest.json"
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        manifest = {}
    page_hash = hashlib.sha1(html.read_bytes()).hexdigest()
    have = [s for s in range(n_scenes) if seg_of(s).is_file()]
    meta = read_meta(html)
    key_settings = {"fps": a.fps, "crf": a.crf, "preset": a.preset, **({"gop": settings["gop"]} if "gop" in settings else {})}
    keys, reused = None, []
    if not a.no_cache:  # what does each scene look like now? (one quick page load)
        try:
            keys = scene_keys(html, key_settings, [bounds[k + 1] - bounds[k] for k in range(n_scenes)], a.chrome, a.gpu, a.stage3d, size)
        except Exception as e:  # noqa: BLE001 - no fingerprints, no reuse: render everything
            print(f"  ! could not fingerprint the scenes ({str(e).splitlines()[0]}); rendering all of them")
    if (a.shard or a.merge) and not keys:
        fail(f"{'--shard' if a.shard else '--merge'} needs every scene's fingerprint, and they could not be read (see above)")
    if a.merge:  # other machines' segments into this cache: only the ones this build would draw the same
        from tools import shard as sharding
        try:
            taken = sharding.merge(work, a.merge, keys, a.proxy, page_hash)
        except ValueError as e:
            fail(f"--merge: {e}")
        manifest = sharding.read_manifest(work)
        have = [s for s in range(n_scenes) if seg_of(s).is_file()]
        missing = [s for s in range(n_scenes) if not (s in have and (manifest.get("keys") or {}).get(str(s)) == keys[s])]
        segs_in = sorted(k for k in taken if k != "audio")
        print(f"  ⇣ merged {len(segs_in)} segment(s) from {len(a.merge)} source(s)" + (f": scenes {', '.join(str(s + 1) for s in segs_in)}" if segs_in else "")
              + (" and this build's bounced soundtrack" if "audio" in taken else ""))
        if missing:
            fail(f"--merge: no source holds scene(s) {', '.join(str(s + 1) for s in missing)} as this build draws them (rendered from another revision, "
                 f"or that shard has not run). Render them: --scenes {','.join(str(s + 1) for s in missing)} — or merge again with the missing shard's cache")
    old_keys = manifest.get("keys") or {}
    if a.resume:
        if not have:
            todo = list(range(n_scenes))
        elif manifest.get("settings") != settings or manifest.get("page") != page_hash:
            fail("--resume: the build or the encode settings changed since those segments were recorded. Run again without --resume.")
        else:
            todo = [s for s in range(n_scenes) if s not in have]
    elif a.scenes:
        todo = parse_scenes(a.scenes, n_scenes)
        if [s for s in have if s not in todo] and manifest.get("settings") != settings:
            fail("--scenes: the other segments were recorded with different settings (fps, crf, preset or format). Run a full record.")
    else:  # the default: render what changed since the segments on disk were recorded, reuse what did not
        reused = [s for s in have if keys and old_keys.get(str(s)) == keys[s]]
        todo = [s for s in range(n_scenes) if s not in reused]
        if a.shard:  # only this shard's scenes; the plan is the same on every machine (tools/shard.py)
            from tools import shard as sharding
            shard_plan = sharding.video_plan(html, src.read_text(encoding="utf-8") if src.suffix == ".js" else None, a.fps, shard_n, a.costs or None)
            mine = shard_plan["shards"][shard_k - 1]
            print(f"  shard {shard_k}/{shard_n}: scenes {', '.join(str(s + 1) for s in mine) or 'none'} "
                  f"({100 * sum(shard_plan['costs'][s] for s in mine) / (sum(shard_plan['costs']) or 1):.0f} % of the {'measured' if shard_plan['measured'] else 'estimated'} work)")
            todo = [s for s in todo if s in mine]
        for f in work.glob("seg_*"):
            if f.suffix != ".mp4" or f.stem.endswith(".tmp") or int(f.stem.split("_")[1]) not in reused:
                f.unlink()
    for s in todo:
        seg_of(s).unlink(missing_ok=True)
    kept = {str(s): old_keys[str(s)] for s in range(n_scenes) if s not in todo and str(s) in old_keys}  # fingerprints of the segments that stay

    # The soundtrack is cached beside the segments, with the page it was bounced from: Chromium's bounce is not bit-stable
    # (tools/golden.py: one sample in a thousand lands a step away), so a record that reuses every scene reuses the bounce
    # too, and a merge of shards takes the one shard 1 made — the same build, assembled anywhere, gives the same file.
    wav, stats = work / "audio.wav", work / "audio.json"  # the measured loudness travels with audio.wav, so a resumed run can still report it
    sound = manifest.get("audio") or {}
    sound = sound if (not a.no_cache and sound.get("page") == page_hash and wav.is_file() and stats.is_file()
                      and sound.get("sha256") == hashlib.sha256(wav.read_bytes()).hexdigest()) else None

    def save_manifest():
        manifest_path.write_text(json.dumps({"settings": settings, "page": page_hash, "keys": kept, **({"audio": sound} if sound else {})}), encoding="utf-8")

    save_manifest()
    after = sorted(set(have) | set(todo))
    complete = len(after) == n_scenes  # will every scene have a segment when this run ends?
    if a.stems and a.no_audio:
        fail("--stems and --no-audio: the stems are the audio, one bus at a time — drop one of them")
    if a.stems and not complete:
        fail("--stems bounces the whole soundtrack: record every scene (drop --scenes, or finish with --resume first)")
    if a.stems and a.shard:
        fail("--stems bounces the whole soundtrack on the machine that assembles it: give --stems to the merge, not to a shard")
    want_audio = not a.no_audio and (complete or shard_k == 1) and (a.stems or not ((a.resume and wav.is_file() and have) or sound))  # shard 1 bounces for the merge

    frames_todo = sum(bounds[s + 1] - bounds[s] for s in todo)
    todo.sort(key=lambda s: -(bounds[s + 1] - bounds[s]))  # longest scene first, so the browsers finish together
    soft3d = meta.get("style") in GPU_STYLES and not a.gpu
    n_workers = max(1, min(a.workers or (soft3d_workers(budget) if soft3d else int(budget)), len(todo) or 1))
    took = {}  # scene -> seconds
    frame_hashes = {}  # scene (from 1) -> the sha1 of every frame it handed the encoder (--frame-hashes)
    broken = {}  # scene -> frame_problems(): the frame guard's findings
    how = {"raw": "canvas pixels", "png": "PNG screenshots", "jpeg": "JPEG screenshots"}[mode]
    print(f"recording {name}: {shape} = {total / a.fps:.2f} s · {len(todo)} scene(s) to render · {frames_todo} frames @ {a.fps} fps · "
          f"{size[0]}×{size[1]}{' (proxy)' if a.proxy else ''} · {n_workers} browser(s) on {budget:g} CPU(s) · {how} → libx264 crf {a.crf}")
    if reused:
        print(f"  ↺ {len(reused)} scene(s) unchanged since the last record — reused: {', '.join(str(s + 1) for s in reused)}   (--no-cache renders them again)")
    t0 = time.time()
    audio = renderer = None
    if not want_audio and not a.no_audio and wav.is_file() and stats.is_file():
        try:
            audio = json.loads(stats.read_text(encoding="utf-8"))
        except ValueError:
            pass
        if sound and complete:
            print("  ↺ the soundtrack of this build is in the cache — reused (--no-cache bounces it again)")
    if todo or want_audio:
        ctx = mp.get_context("spawn")
        q = ctx.Queue()
        jobs = ctx.Queue()  # scenes are handed out one at a time, so no browser idles while another still has a backlog
        for s in todo:
            jobs.put((s, bounds[s], bounds[s + 1] - bounds[s]))
        for _ in range(n_workers):
            jobs.put(None)
        procs = [ctx.Process(target=worker, args=((str(html), str(work), jobs, a.fps, mode, a.crf, a.preset, a.chrome, i == 0 and want_audio and ("stems" if a.stems else True), a.keep_frames, a.gpu, a.stage3d, i == 0, q, size, bool(a.frame_hashes)),))
                 for i in range(n_workers)]
        for p in procs:
            p.start()
        done, frames, finished, first_tick, last_note, advised = 0, {}, 0, None, time.time(), False
        last_frame, warned_stall = time.time(), False

        def eta():
            got = sum(frames.values())
            if not first_tick or got <= first_tick[1]:
                return None
            return (frames_todo - got) * (time.time() - first_tick[0]) / (got - first_tick[1])

        try:
            while finished < len(procs):
                try:
                    msg = q.get(timeout=1.0)
                except Exception:  # noqa: BLE001 - queue.Empty: check the workers are still alive
                    if any(p.exitcode not in (None, 0) for p in procs):
                        raise RuntimeError("a capture process died unexpectedly")
                    if not warned_stall and time.time() - last_frame > STALL_AFTER and first_tick:
                        warned_stall = True
                        print(f"  ! no new frame for {STALL_AFTER // 60} min with {n_workers} browsers running. If the CPU is shared or small, stop and run again with --workers 1 --resume")
                    continue
                if msg[0] == "error":
                    raise RuntimeError(msg[1])
                if msg[0] == "done":
                    finished += 1
                elif msg[0] == "note":
                    print(f"  ! {msg[1]}")
                elif msg[0] == "style":
                    st = msg[1]
                    if st.get("gpu") and st.get("tier") == "draft":
                        print(f"  ! {st['id']} is a GPU style and this browser has no GPU: recording in draft quality (3D stage at half resolution).\n"
                              f"    On a machine with a GPU add --gpu for full quality; --stage3d full forces full quality on the CPU, several times slower.")
                    elif st.get("gpu") and not a.gpu:
                        print(f"  ! {st['id']} at full quality on the CPU renderer: expect seconds per frame. --gpu uses a real GPU; --stage3d draft is several times faster.")
                elif msg[0] == "audio":
                    audio = msg[1]
                    stats.write_text(json.dumps(audio), encoding="utf-8")
                    sound = {"page": page_hash, "sha256": hashlib.sha256(wav.read_bytes()).hexdigest()}
                    save_manifest()
                    print(f"  ♪ audio   {audio['lufs']:.1f} LUFS · true peak {audio['truePeakDb']:.1f} dBTP · {audio['events']} events · {audio['tempo']:.0f} bpm · {audio['seconds']}s")
                elif msg[0] == "stem":
                    st = msg[1]
                    level = "silent" if st["silent"] else f"peak {st['peakDb']:.1f} dBFS"
                    print(f"  ♪ stem    {st['stem']:5s}  {level}" + (f" · trimmed {st['trimDb']:.1f} dB with the others" if st.get("trimDb") else "") + (f" · {st['clipped']} samples clipped" if st["clipped"] else "") + f" · {st['seconds']}s")
                elif msg[0] == "hashes":
                    frame_hashes[msg[1] + 1] = msg[2]
                elif msg[0] == "renderer":
                    renderer = msg[1]
                elif msg[0] == "guard":
                    _, sc, first, seen = msg
                    bad = frame_problems(seen, first, a.fps, total / a.fps, meta.get("style") in GPU_STYLES) if not a.no_guard else []
                    if bad:
                        broken[sc] = bad
                        print(f"  ✗ scene {sc + 1:2d}  {len(bad)} broken frame(s): {bad[0][2]} (frame {bad[0][0]}) — the segment will not be reused")
                elif msg[0] in ("tick", "scene"):
                    if msg[0] == "tick":
                        frames[msg[1]] = msg[2]
                    else:
                        done += 1
                        frames[msg[1]] = bounds[msg[1] + 1] - bounds[msg[1]]
                        took[msg[1]] = msg[2]
                        if keys and msg[1] not in broken:  # the segment is on disk, complete and whole: from now on it can be reused
                            kept[str(msg[1])] = keys[msg[1]]
                            save_manifest()
                    got, now = sum(frames.values()), time.time()
                    last_frame, warned_stall = now, False
                    if first_tick is None:
                        first_tick = (now, got)
                    left = eta()
                    if msg[0] == "scene":
                        print(f"  ✓ scene {msg[1] + 1:2d}  {msg[2]:6.1f}s   [{done}/{len(todo)}]  {got}/{frames_todo} frames  {now - t0:5.0f}s elapsed" + (f" · about {minutes(left)} left" if left and done < len(todo) else ""))
                        last_note = now
                    elif left is not None and (now - last_note > PROGRESS_EVERY or (not advised and now - first_tick[0] > 8)):
                        print(f"  … {got}/{frames_todo} frames · {(got - first_tick[1]) / (now - first_tick[0]):.1f} frames/s · about {minutes(left)} left")
                        last_note = now
                    if left is not None and not advised and now - first_tick[0] > 8:
                        advised = True
                        if left > LONG_RECORD_MIN * 60:
                            print(f"  ! this is a long record (about {minutes(left)}). If your shell may be closed or time out, stop now and run it detached:\n"
                                  f"      setsid nohup {Path(sys.executable).name} record.py {a.input} > record.log 2>&1 &\n"
                                  f"    Finished scenes are kept: after an interruption, --resume renders only what is missing.")
        except (RuntimeError, KeyboardInterrupt) as e:
            for p in procs:
                p.terminate()
            fail((str(e) or "interrupted") + f"\n  finished scenes are kept in {work} — run again with --resume to continue")
        for p in procs:
            p.join()
    if a.frame_hashes:
        Path(a.frame_hashes).write_text(json.dumps({"format": "reely-frame-hashes/1", "fps": a.fps, "size": list(size),
                                                    "scenes": {str(k): frame_hashes[k] for k in sorted(frame_hashes)}}, indent=0), encoding="utf-8")
        if mode != "raw":
            print("  ! --frame-hashes reads the frames on their way to the encoder: --capture raw only")

    # ── join + mux ─────────────────────────────────────────────────────────
    segs = [seg_of(s) for s in range(n_scenes)]
    lost = [i + 1 for i, s in enumerate(segs) if not s.is_file()]
    if lost:
        if a.shard:  # one machine's part: the segments are in the cache, the assembly is the merge's
            rep = {"video": name, "shard": [shard_k, shard_n], "fps": a.fps, "cache": str(work), "proxy": bool(a.proxy),
                   "scenes": [{"scene": s + 1, "frames": bounds[s + 1] - bounds[s], "seconds": took.get(s), "cached": s not in took}
                              for s in shard_plan["shards"][shard_k - 1]]}
            (html.parent / "shard.latest.json").write_text(json.dumps(rep, indent=1), encoding="utf-8")
            if broken:
                fail(f"frame guard: broken frame(s) in scene(s) {', '.join(str(k + 1) for k in sorted(broken))} — kept out of the cache (--no-guard for a frame meant to be black)")
            print(f"\n{tint(32, '✓')} shard {shard_k}/{shard_n}: {len(todo)} scene(s) rendered in {time.time() - t0:.0f}s into {work}"
                  + (f" ({len(shard_plan['shards'][shard_k - 1]) - len(todo)} already cached)" if len(shard_plan['shards'][shard_k - 1]) > len(todo) else ""))
            print(f"  carry it over:  ./reely cache export {a.input} --out {name}-{shard_k}.tar{' --proxy' if a.proxy else ''}{' --cache-dir ' + str(work) if a.cache_dir else ''}"
                  f"   then on one machine:  ./reely render {a.input} --merge {name}-1.tar … {name}-{shard_n}.tar")
            return
        if a.scenes:  # a chunk of a longer job: nothing to assemble yet
            print(f"\n{tint(32, '✓')} {len(todo)} scene(s) recorded in {time.time() - t0:.0f}s · still to do: scenes {', '.join(map(str, lost))}  (--scenes … or --resume)")
            return
        fail(f"missing segments for scenes {lost}")
    (work / "concat.txt").write_text("".join(f"file '{s.name}'\n" for s in segs), encoding="utf-8")
    video = work / "video.mp4"
    tmp = out.with_name(out.stem + ".tmp.mp4")
    try:
        ffmpeg(["-f", "concat", "-safe", "0", "-i", str(work / "concat.txt"), "-c", "copy", str(video)], "joining segments")
        if not a.no_audio and wav.is_file():
            ffmpeg(["-i", str(video), "-i", str(wav), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", "apad", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", str(tmp)], "muxing audio")  # apad: when the
            # picture ends a fraction of a frame after the sound (the video's length rounded up to a whole frame), the sound is padded, not the last frame dropped
        else:
            ffmpeg(["-i", str(video), "-c", "copy", "-movflags", "+faststart", str(tmp)], "finalising")
        script = None if a.no_script else embed_script(tmp, html, src if src.suffix == ".js" else None, a, size)
        cover = attach_poster(tmp, html.parent / "poster.png" if a.poster == "auto" else Path(a.poster)) if a.poster else None
        os.replace(tmp, out)
    except RuntimeError as e:
        fail(str(e))
    video.unlink(missing_ok=True)
    stems = []
    if a.stems:  # beside the mp4: <name>.music.wav …
        for f in sorted(work.glob("stem.*.wav")):
            if f.stem.endswith(".tmp"):
                continue
            dst = out.with_name(f"{out.stem}.{f.stem.split('.', 1)[1]}.wav")
            shutil.copyfile(f, dst)
            stems.append(dst)

    # ── verify ─────────────────────────────────────────────────────────────
    info = probe(out)
    v = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), {})
    au = next((s for s in info.get("streams", []) if s.get("codec_type") == "audio"), None)
    got = int(v.get("nb_read_packets", 0))
    dur = float(info.get("format", {}).get("duration", 0))
    mb = int(info.get("format", {}).get("size", 0)) / 1e6
    print(f"\n{tint(32, '✓')} {out}")
    print(f"  video  {v.get('codec_name')} {v.get('profile')} · {v.get('pix_fmt')} · {v.get('width')}×{v.get('height')} · {v.get('r_frame_rate')} fps · {got} frames · {dur:.2f}s")
    if au:
        print(f"  audio  {au.get('codec_name')} · {au.get('sample_rate')} Hz · {au.get('channels')} ch" + (f" · {audio['lufs']:.1f} LUFS / {audio['truePeakDb']:.1f} dBTP" if audio else ""))
    if stems:
        print(f"  stems  {' · '.join(f.name for f in stems)}  (each bus alone, at the mix's gain, before its limiter)")
    if cover:
        print(f"  cover  {cover} (attached picture)")
    if script:
        print(f"  script {script['scene']} in the file ({script['bytes'] / 1024:,.1f} KB, digest {script['digest'][:12]}…; streams copied unchanged) · `reely reverse` restores it")
    print(f"  size   {mb:.1f} MB · recorded in {time.time() - t0:.0f}s" + (f" ({frames_todo / (time.time() - t0):.1f} frames/s overall)" if frames_todo else ""))
    if frames_todo:
        print("  page   no console errors, no page errors")  # any of either stops the run above
    if renderer:
        soft = "swiftshader" in renderer.lower() or "llvmpipe" in renderer.lower()
        print(f"  drawn  on {'the CPU' if soft else 'the GPU'} · {renderer}" + (" · --gpu found no usable GPU" if soft and a.gpu else ""))
    # ── render time per scene ──────────────────────────────────────────────
    report = {"video": name, "fps": a.fps, "workers": n_workers, "quality": a.stage3d, "renderer": renderer, "seconds": round(time.time() - t0, 1), "scenes": []}
    # what `reely judge` reads to know this file is exactly this build (the proxy's report, and the full record's alike)
    report.update(proxy=bool(a.proxy), size=list(size), file=str(out), page=page_hash)
    report["script"] = script
    if took or reused:
        print("  scenes " + ("" if n_workers == 1 else f"(wall time inside one of {n_workers} parallel browsers)"))
    for sc in range(n_scenes):
        n = bounds[sc + 1] - bounds[sc]
        row = {"scene": sc + 1, "frames": n, "seconds": took.get(sc), "cached": sc not in took}
        report["scenes"].append(row)
        if sc in took:
            print(f"    {sc + 1:2d}  {n:4d} frames  {took[sc]:7.1f} s  {took[sc] * 1000 / max(1, n):7.0f} ms/frame")
        elif took or reused:
            print(f"    {sc + 1:2d}  {n:4d} frames        —  reused")
    if took:
        slow = max(took, key=lambda k: took[k] / max(1, bounds[k + 1] - bounds[k]))
        print(f"    slowest: scene {slow + 1} at {took[slow] * 1000 / max(1, bounds[slow + 1] - bounds[slow]):.0f} ms/frame")
    # ── the guard: broken frames, the length of the picture and of the sound ──
    wrong = duration_problems(total, a.fps, got, dur, float(au.get("duration") or 0) if au else None, audio.get("duration") if audio else None)
    lines = guard_report([b for bad in broken.values() for b in bad], a.fps, bounds)
    report["guard"] = {"frames": lines, "durations": wrong, "off": bool(a.no_guard)}
    (html.parent / ("proxy.latest.json" if a.proxy else "render.latest.json")).write_text(json.dumps(report, indent=1), encoding="utf-8")
    if not a.no_audio and not au:
        fail("the output has no audio stream")
    if wrong:
        fail("the file is not the length of the build:\n  " + "\n  ".join(wrong))
    if lines:
        print(tint(31, f"\n✗ frame guard: {sum(len(b) for b in broken.values())} broken frame(s) in scene(s) {', '.join(str(k + 1) for k in sorted(broken))}") + " — they are kept out of the scene cache, so the next record renders them again:")
        for line in lines[:12]:
            print(f"  ✗ {line}")
        if len(lines) > 12:
            print(f"  … and {len(lines) - 12} more (render.latest.json: guard)")
        print("  a frame meant to be black or empty: record with --no-guard")
        sys.exit(1)


if __name__ == "__main__":
    main()
