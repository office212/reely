#!/usr/bin/env python3
"""
eyetrace.py — `reely eyetrace`: where the viewer's eye is across every cut.

    reely eyetrace videos/x.scene.js              build, sample, predict → out/<name>/eyetrace.latest.png + eyetrace.latest.json
    reely eyetrace videos/x.scene.js --jump 0.4   flag cuts whose jump is over 40 % of the frame diagonal (default 0.45)
    reely eyetrace videos/x.scene.js --fps 12     sample twelve frames a second (default 8)

THE MODEL (deterministic, numpy on a CPU). Every sampled frame becomes a saliency map on a 24-px grid (45 × 80 cells):

  marks     what the layout QA is told (player.layout(t)): the figure, every label, the title, the actor's face, the
            captions, a track's figure. Each is a soft blob at its centre, weighted by its kind (a figure 1, a label 0.75,
            the title 0.7, the face 0.8, the captions 0.3), its size (√area against 300 px), its NOVELTY (what has
            just appeared — × 2.5 on its first frame, decaying with a 0.8 s time constant — or moved), and its contrast
            against the frame (the image term inside its box)
  image     colour and luminance contrast of the rendered pixels at the grid's resolution (frequency-tuned saliency:
            each cell's distance from the frame's mean colour, plus its local luminance contrast), × 0.35
  centre    a centre bias: the map × (0.65 + 0.35 × a Gaussian about the middle of the stage)

The gaze TARGET of a frame is the weighted centroid of the map's strongest peak; its spread, the radius that holds the
map's mass above half its peak. The gaze PATH follows the targets with a saccade limit: the eye cannot jump more than
600 px in 150 ms (it is carried at most that far, pro rata) unless something new has appeared where it lands; inside
60 px it drifts half-way (a fixation does not twitch).

THE FINDINGS
  cut       the gaze on the last frame of scene A against the attention peak of scene B (the target of its strongest
            frame in its first 2 s): a jump over `--jump` × the frame diagonal (2203 px) is flagged — unless the cut is a
            `match` or a `morph` (it moves the eye on purpose) or scene B's camera leads the eye (`whip`, `continue`).
            Each finding names the scene, the time and both points, and suggests: move B's block toward A's gaze (a slot),
            a match cut from 'figure' to 'figure', or `camera: 'continue'`.
  unsettled a scene whose attention never settles: `--peaks` (3) or more competing peaks (each at least 60 % of the
            strongest, 220 px apart) for more than `--seconds` (1.5 s) on end.

The sheet (eyetrace.latest.png): one row per scene — four frames with the gaze path of the scene drawn across them (the
point and its spread on each), a heat tile (where the eye spent the scene), and under the row a strip of the competing
peaks over time (green one, amber two, red three or more). A flagged cut is drawn as a red arrow from A's gaze to B's peak.

Exit codes: 0 nothing flagged · 1 a cut or a scene is flagged · 2 cannot run (no such file, the video does not build).
"""
import argparse
import base64
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "where the eye is across every cut: a saliency model's gaze path, the cuts that make it jump and the scenes that never settle → out/<name>/eyetrace.latest.png (+ .json)"

W, H = 1080, 1920
DIAG = math.hypot(W, H)
CELL = 24  # px of a grid cell
GW, GH = W // CELL, H // CELL  # 45 × 80
FPS = 8  # samples a second
JUMP = 0.45  # a cut's jump over this share of the diagonal is flagged
MAX_JUMP, WINDOW = 600.0, 0.15  # the saccade limit: px in seconds, without a reason
FIX_RADIUS = 60.0  # inside this the gaze drifts half-way instead of jumping
PEAK_RATIO, PEAK_SEP = 0.65, 240.0  # a competing peak: at least this share of the strongest, this far from a stronger one
PEAKS, SETTLE = 3, 1.5  # three or more competing peaks for more than 1.5 s: the scene does not settle
PEAK_WINDOW = 2.0  # seconds of scene B searched for its attention peak
IMAGE_WEIGHT = 0.35
KIND_WEIGHT = {"figure": 1.0, "text": 0.75, "title": 0.7, "actor": 0.8, "caption": 0.3}
OTHER_WEIGHT = 0.7  # any other mark kind (a draw()'s S.mark)
SKIP_KINDS = {"block", "offscreen"}
READ_KINDS, READ_AFTER, READ_FACTOR = ("text", "title"), 1.5, 0.55  # a label on screen this long has been read: × 0.55
STAGE_CENTRE = (540.0, 935.0)
LEADS = ("whip", "continue")  # a scene camera that carries the eye across the cut
EXEMPT_CUTS = ("match", "morph")


# ── the model (pure: tests/unit/eyetrace_test.py) ──────────────────────────
def _blur(a, sigma):
    """Separable Gaussian blur of a 2-D array (sigma in cells), edges held."""
    import numpy as np
    if sigma <= 0:
        return a
    r = max(1, int(math.ceil(sigma * 3)))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    p = np.pad(a, ((r, r), (0, 0)), mode="edge")
    a = sum(k[i] * p[i:i + a.shape[0]] for i in range(2 * r + 1))
    p = np.pad(a, ((0, 0), (r, r)), mode="edge")
    return sum(k[i] * p[:, i:i + a.shape[1]] for i in range(2 * r + 1))


def image_map(rgb):
    """Colour + luminance contrast saliency of an RGB(A) image at the grid's resolution (GH × GW) → 0…1."""
    import numpy as np
    a = np.asarray(rgb, dtype=np.float64)[..., :3] / 255.0
    L = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    opp = np.stack([L, a[..., 0] - a[..., 1], 0.5 * (a[..., 0] + a[..., 1]) - a[..., 2]], axis=-1)
    opp = np.stack([_blur(opp[..., c], 0.8) for c in range(3)], axis=-1)
    colour = np.sqrt(((opp - opp.reshape(-1, 3).mean(axis=0)) ** 2).sum(axis=-1))
    local = np.abs(opp[..., 0] - _blur(opp[..., 0], 4.0))
    m = colour + 1.5 * local
    top = float(m.max())
    return m / top if top > 1e-9 else np.zeros_like(m)


def centre_bias():
    """0.65 + 0.35 × a Gaussian about the middle of the stage, on the grid."""
    import numpy as np
    ys, xs = (np.arange(GH) + 0.5) * CELL, (np.arange(GW) + 0.5) * CELL
    g = np.exp(-0.5 * (((xs[None, :] - STAGE_CENTRE[0]) / (0.42 * W)) ** 2 + ((ys[:, None] - STAGE_CENTRE[1]) / (0.3 * H)) ** 2))
    return 0.65 + 0.35 * g


def mark_key(it, n):
    """An identity for a mark across frames: its kind, its text, its block, and its ordinal among equal ones."""
    return f"{it.get('kind')}|{it.get('text') or ''}|{it.get('block') or ''}|{it.get('track') or ''}|{n}"


def focus_box(it):
    """Where the eye looks at a mark: its box; the actor's face (the top fifth of its pose)."""
    x, y, w, h = (float(it.get(k) or 0) for k in ("x", "y", "w", "h"))
    if it.get("kind") == "actor":
        return x + w * 0.2, y, w * 0.6, h * 0.35
    return x, y, w, h


def attend(items, seen, t, scene):
    """
    The marks of one frame with their weights → [{kind, cx, cy, w, h, weight, novelty, new}]. `seen` (a dict, updated)
    remembers every mark of the scene: key → (first t, centre, last t). Novelty is 1 + 1.5 × e^(−age / 0.8) plus its
    speed (px/s ÷ 800, at most 1); a mark first seen on this frame is `new`.
    """
    out, count = [], {}
    for it in items or []:
        kind = it.get("kind")
        if kind in SKIP_KINDS or not it.get("w") or not it.get("h"):
            continue
        base = KIND_WEIGHT.get(kind, OTHER_WEIGHT)
        n = count[(kind, it.get("text"), it.get("block"))] = count.get((kind, it.get("text"), it.get("block")), -1) + 1
        key = (scene, mark_key(it, n))
        x, y, w, h = focus_box(it)
        cx, cy = x + w / 2, y + h / 2
        first, (px, py), last = seen.get(key, (t, (cx, cy), t))
        speed = math.hypot(cx - px, cy - py) / max(1e-3, t - last) if t > last else 0.0
        seen[key] = (first, (cx, cy), t)
        nov = 1.0 + 1.5 * math.exp(-(t - first) / 0.8) + min(1.0, speed / 800.0)
        if kind in READ_KINDS and t - first > READ_AFTER:
            nov *= READ_FACTOR  # words that have been read hold the eye less (inhibition of return)
        size = min(1.5, max(0.3, math.sqrt(w * h) / 300.0))
        out.append({"kind": kind, "text": it.get("text"), "cx": cx, "cy": cy, "w": w, "h": h, "weight": base * size * nov,
                    "novelty": round(nov, 3), "new": t - first < 1e-9})
    return out


def saliency(marks, img=None, bias=None, image=True):
    """The frame's saliency map (GH × GW): the marks' blobs (scaled by the image's contrast in their box) + 0.35 × the image, × the centre bias."""
    import numpy as np
    ys, xs = (np.arange(GH) + 0.5) * CELL, (np.arange(GW) + 0.5) * CELL
    m = np.zeros((GH, GW))
    for k in marks:
        con = 1.0
        if img is not None:
            x0, x1 = int(max(0, (k["cx"] - k["w"] / 2) // CELL)), int(min(GW, math.ceil((k["cx"] + k["w"] / 2) / CELL)))
            y0, y1 = int(max(0, (k["cy"] - k["h"] / 2) // CELL)), int(min(GH, math.ceil((k["cy"] + k["h"] / 2) / CELL)))
            con = 0.6 + 0.4 * float(img[y0:max(y1, y0 + 1), x0:max(x1, x0 + 1)].mean()) if x1 > x0 and y1 > y0 else 0.6
        sx, sy = max(30.0, 0.35 * k["w"]), max(30.0, 0.35 * k["h"])
        m += k["weight"] * con * np.exp(-0.5 * (((xs[None, :] - k["cx"]) / sx) ** 2 + ((ys[:, None] - k["cy"]) / sy) ** 2))
    if img is not None and image:
        m = m + IMAGE_WEIGHT * img
    return m * (bias if bias is not None else centre_bias())


def peaks(m, ratio=PEAK_RATIO, sep=PEAK_SEP):
    """The competing peaks of a map: local maxima at least `ratio` × the strongest, `sep` px from a stronger one → [(x, y, v)] strongest first."""
    import numpy as np
    top = float(m.max())
    if top <= 1e-9:
        return []
    p = np.pad(m, 1, mode="constant", constant_values=-1)
    loc = np.ones_like(m, dtype=bool)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy or dx:
                loc &= m >= p[1 + dy:1 + dy + m.shape[0], 1 + dx:1 + dx + m.shape[1]]
    cand = sorted(((float(m[j, i]), (i + 0.5) * CELL, (j + 0.5) * CELL) for j, i in zip(*np.nonzero(loc & (m >= ratio * top)))), reverse=True)
    out = []
    for v, x, y in cand:
        if all(math.hypot(x - a, y - b) >= sep for a, b, _ in out):
            out.append((x, y, v))
    return out


def gaze_of(m):
    """(x, y, spread px, strength) of a map: the weighted centroid of its strongest peak (within 120 px) and the radius of its mass above half the peak."""
    import numpy as np
    top = float(m.max())
    if top <= 1e-9:
        return STAGE_CENTRE[0], STAGE_CENTRE[1], DIAG / 4, 0.0
    j, i = np.unravel_index(int(np.argmax(m)), m.shape)
    ys, xs = (np.arange(GH) + 0.5) * CELL, (np.arange(GW) + 0.5) * CELL
    X, Y = np.meshgrid(xs, ys)
    near = (np.hypot(X - xs[i], Y - ys[j]) <= 120) * m
    gx, gy = float((near * X).sum() / near.sum()), float((near * Y).sum() / near.sum())
    hot = np.where(m >= 0.5 * top, m, 0.0)
    spread = float(np.sqrt((hot * ((X - gx) ** 2 + (Y - gy) ** 2)).sum() / hot.sum()))
    return gx, gy, max(CELL, spread), top


def saccade_limit(times, targets, reasons, max_jump=MAX_JUMP, window=WINDOW, fix=FIX_RADIUS):
    """
    The gaze path through the targets [(x, y)] at `times`: the eye moves at most max_jump px per `window` seconds (pro
    rata) unless reasons[k] (something new appeared where it lands); inside `fix` px it drifts half-way. → [(x, y)].
    """
    out = []
    for k, (t, (x, y)) in enumerate(zip(times, targets)):
        if not out:
            out.append((x, y))
            continue
        gx, gy = out[-1]
        d = math.hypot(x - gx, y - gy)
        if d <= fix:
            out.append((gx + (x - gx) / 2, gy + (y - gy) / 2))
            continue
        allowed = max_jump * max(0.0, t - times[k - 1]) / window
        if reasons[k] or d <= allowed:
            out.append((x, y))
        else:
            f = allowed / d
            out.append((gx + (x - gx) * f, gy + (y - gy) * f))
    return out


def leads(camera):
    """Does a scene's camera carry the eye across the cut into it (a whip, 'continue')? → the move's name or None."""
    if isinstance(camera, str):
        return camera if camera in LEADS else None
    if isinstance(camera, dict):
        mv = camera.get("move")
        return mv if mv in LEADS else None
    return None


def slot_toward(x, y):
    """The block slot nearest a point: 'left' / 'right' when it is off to a side, else 'top' / 'bottom'."""
    dx, dy = x - STAGE_CENTRE[0], y - STAGE_CENTRE[1]
    if abs(dx) >= 150 and abs(dx) * 1.2 >= abs(dy):
        return "left" if dx < 0 else "right"
    return "top" if dy < 0 else "bottom"


def cut_finding(i, start, a, b, jump=JUMP, kind=None, camera=None, b_t=None):
    """
    The cut into scene i (0-based; the cut at global `start`): gaze `a` = (x, y) on A's last frame, `b` = B's attention
    peak (x, y) at global `b_t`. → a finding dict when the jump is over `jump` × the diagonal and nothing exempts it,
    else None. `kind` is the transition's type (a match or morph is exempt), `camera` B's scene camera (a lead is exempt).
    """
    d = math.hypot(b[0] - a[0], b[1] - a[1])
    if d <= jump * DIAG + 1e-9:
        return None
    if kind in EXEMPT_CUTS or leads(camera):
        return None
    slot = slot_toward(*a)
    return {"kind": "cut", "scene": i + 1, "from": i, "t": round(start, 3), "peakT": round(b_t if b_t is not None else start, 3),
            "a": [round(a[0]), round(a[1])], "b": [round(b[0]), round(b[1])], "jump": round(d / DIAG, 3), "px": round(d),
            "text": f"scene {i + 1} · t={start:.2f}s: the eye jumps {d / DIAG * 100:.0f} % of the frame diagonal ({d:.0f} px) across the cut — "
                    f"from ({a[0]:.0f}, {a[1]:.0f}) on scene {i}'s last frame to ({b[0]:.0f}, {b[1]:.0f}), scene {i + 1}'s attention peak "
                    f"({(b_t or start) - start:.2f} s in; over {jump * 100:.0f} %)",
            "suggest": [f"move scene {i + 1}'s block toward where the eye already is (slot: '{slot}')",
                        "or cut with transition: { type: 'match', from: 'figure', to: 'figure' } (the block of scene "
                        f"{i + 1} there on its first frame: at: 0)",
                        "or lead the eye across it: camera: 'continue' on scene " + str(i + 1)]}


def unsettled_runs(times, counts, n=PEAKS, seconds=SETTLE):
    """[(t0, t1)] runs of samples with `n` or more competing peaks lasting more than `seconds` (to the next sample)."""
    out, a = [], None
    for k, c in enumerate(list(counts) + [0]):
        if k < len(counts) and c >= n:
            a = k if a is None else a
        elif a is not None:
            t1 = times[k] if k < len(times) else times[-1]
            if t1 - times[a] > seconds + 1e-9:
                out.append((times[a], t1))
            a = None
    return out


def trace(frames, starts, cuts, jump=JUMP, n_peaks=PEAKS, settle=SETTLE):
    """
    The whole analysis on sampled frames → (rows, findings). frames: [{t, scene, items, img (GH × GW, 0…1) | None}] in
    time order; starts: the scenes' start times plus the end; cuts: per scene {type, camera}.
    """
    bias = centre_bias()
    seen, rows = {}, []
    for f in frames:
        marks = attend(f["items"], seen, f["t"], f["scene"])
        m = saliency(marks, f.get("img"), bias)
        gx, gy, spread, top = gaze_of(m)
        # the rivals: the marks alone (a bright patch of background is not a thing to look at), the captions left out (where one reads)
        pk = peaks(saliency([k for k in marks if k["kind"] != "caption"], f.get("img"), bias, image=False))
        reason = any(k["new"] and math.hypot(k["cx"] - gx, k["cy"] - gy) <= max(k["w"], k["h"]) / 2 + 60 for k in marks)
        rows.append({"t": f["t"], "scene": f["scene"], "target": [gx, gy], "spread": spread, "strength": top, "peaks": len(pk),
                     "peakPoints": [[round(x), round(y)] for x, y, _ in pk[:5]], "reason": reason, "map": m})
    path = saccade_limit([r["t"] for r in rows], [r["target"] for r in rows], [r["reason"] for r in rows])
    for r, g in zip(rows, path):
        r["gaze"] = [g[0], g[1]]
    findings = []
    n = len(starts) - 1
    for i in range(1, n):
        s = starts[i]
        before = [r for r in rows if r["scene"] == i - 1 and r["t"] < s]
        within = [r for r in rows if r["scene"] == i and s <= r["t"] <= s + min(PEAK_WINDOW, starts[i + 1] - s)]
        if not before or not within:
            continue
        best = max(within, key=lambda r: r["strength"])
        f = cut_finding(i, s, before[-1]["gaze"], best["target"], jump, (cuts[i] or {}).get("type"), (cuts[i] or {}).get("camera"), best["t"])
        if f:
            findings.append(f)
    for i in range(n):
        rs = [r for r in rows if r["scene"] == i]
        for t0, t1 in unsettled_runs([r["t"] for r in rs], [r["peaks"] for r in rs], n_peaks, settle):
            pts = max((r for r in rs if t0 <= r["t"] <= t1), key=lambda r: r["peaks"])["peakPoints"]
            findings.append({"kind": "unsettled", "scene": i + 1, "t": round(t0, 3), "to": round(t1, 3), "peaks": pts,
                             "text": f"scene {i + 1} · {t0:.2f}–{t1:.2f}s ({t0 - starts[i]:.2f} s into the scene): the attention never settles — "
                                     f"{len(pts)} competing peaks for {t1 - t0:.1f} s at " + ", ".join(f"({x}, {y})" for x, y in pts),
                             "suggest": ["give the scene one hero: fewer labels at once (stagger them with `at` on their words), or one block instead of two"]})
    return rows, findings


def sample_times(starts, fps=FPS):
    """Every 1/fps s over the video, plus each scene's last frame (1/24 s before the next cut), sorted."""
    D = starts[-1]
    ts = {round(k / fps, 4) for k in range(int(D * fps) + 1) if k / fps < D - 1e-3}
    ts |= {round(s - 1 / 24, 4) for s in starts[1:]}
    return sorted(t for t in ts if 0 <= t < D)


# ── the page ───────────────────────────────────────────────────────────────
SAMPLE_JS = """([ts, gw, gh]) => {
  const c = document.getElementById('rl-stage');
  const s = window.__eyetrace || (window.__eyetrace = document.createElement('canvas'));
  s.width = gw; s.height = gh;
  const x = s.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  return ts.map(t => {
    const L = player.layout(t);
    x.clearRect(0, 0, gw, gh); x.drawImage(c, 0, 0, gw, gh);
    const d = x.getImageData(0, 0, gw, gh).data; let b = '';
    for (let k = 0; k < d.length; k += 0x8000) b += String.fromCharCode.apply(null, d.subarray(k, k + 0x8000));
    return { t, scene: L.scene, items: L.items.filter(i => i.kind !== 'block' && i.kind !== 'offscreen' && i.w > 0 && i.h > 0)
      .map(i => ({ kind: i.kind, x: i.x, y: i.y, w: i.w, h: i.h, text: i.text || null, block: i.block || null, track: i.track || null })), px: btoa(b) };
  });
}"""
CUTS_JS = """() => Array.from({ length: player.sceneStarts.length - 1 }, (_, i) => {
  const tr = Reel.internals.transitionFor(i), d = (Reel.internals.scene(i) || {}).def || {};
  let cam = d.camera == null ? null : d.camera;
  if (cam != null && typeof cam !== 'string') cam = Array.isArray(cam) ? 'keys' : { move: cam.move || null };
  return { type: tr && typeof tr.type === 'string' ? tr.type : null, camera: cam };
})"""
THUMB_JS = """([t, w, h]) => { player.layout(t); const c = document.getElementById('rl-stage');
  const s = document.createElement('canvas'); s.width = w; s.height = h; const x = s.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h); return s.toDataURL('image/jpeg', 0.85).split(',')[1]; }"""


def collect(p, fps=FPS, thumbs=None, say=None):
    """From an open Player: the sampled frames (items + the grid image), the cuts, and optional thumbnails {t: PIL image}."""
    import numpy as np
    starts = list(p.starts)
    if abs(starts[-1] - p.duration) > 1e-6:
        starts.append(p.duration)
    times = sample_times(starts, fps)
    frames = []
    for k in range(0, len(times), 24):
        for r in p.eval(SAMPLE_JS, [times[k:k + 24], GW, GH]):
            px = np.frombuffer(base64.b64decode(r["px"]), dtype=np.uint8).reshape(GH, GW, 4)
            frames.append({"t": r["t"], "scene": r["scene"], "items": r["items"], "img": image_map(px)})
        if say and k and k % 240 == 0:
            say(f"  {k}/{len(times)} frames")
    cuts = p.eval(CUTS_JS)
    shots = {}
    if thumbs:
        import io
        from PIL import Image
        for t in thumbs:
            data = base64.b64decode(p.eval(THUMB_JS, [t, THUMB_W, THUMB_H]))
            shots[t] = Image.open(io.BytesIO(data)).convert("RGB")
    if p.errors:
        raise RuntimeError(p.errors[0][:300])
    return starts, frames, cuts, shots


def measure(p, fps=6, jump=JUMP):
    """What `reely judge` asks: the analysis on an open Player → {cuts, unsettled, findings}."""
    starts, frames, cuts, _ = collect(p, fps)
    _, findings = trace(frames, starts, cuts, jump)
    return {"jump": jump, "findings": findings, "cuts": sum(f["kind"] == "cut" for f in findings),
            "unsettled": sum(f["kind"] == "unsettled" for f in findings)}


# ── the sheet ──────────────────────────────────────────────────────────────
THUMB_W, THUMB_H = 216, 384
PER_ROW = 4


def thumb_times(starts, rows, findings):
    """Per scene four frames: its attention peak in the opening, a third and two thirds through, and its last frame."""
    out = {}
    for i in range(len(starts) - 1):
        a, b = starts[i], starts[i + 1]
        rs = [r for r in rows if r["scene"] == i]
        if not rs:
            continue
        open_ = [r for r in rs if r["t"] <= a + min(PEAK_WINDOW, b - a)] or rs
        peak = max(open_, key=lambda r: r["strength"])["t"]
        pick = [peak, a + (b - a) / 3, a + 2 * (b - a) / 3, rs[-1]["t"]]
        out[i] = [min(rs, key=lambda r, t=t: abs(r["t"] - t))["t"] for t in pick]
    return out


def heat(rows, scene):
    """Where the eye spent a scene: gaze points splatted with their spread, normalised → GH × GW 0…1."""
    import numpy as np
    ys, xs = (np.arange(GH) + 0.5) * CELL, (np.arange(GW) + 0.5) * CELL
    m = np.zeros((GH, GW))
    for r in rows:
        if r["scene"] == scene:
            gx, gy = r["gaze"]
            s = max(40.0, r["spread"] * 0.5)
            m += np.exp(-0.5 * (((xs[None, :] - gx) / s) ** 2 + ((ys[:, None] - gy) / s) ** 2))
    top = m.max()
    return m / top if top > 0 else m


def paint(path, title, starts, rows, findings, ttimes, shots):
    """The contact sheet: a row per scene (four frames with the gaze path, a heat tile), a peak strip under it."""
    import numpy as np
    from PIL import Image, ImageDraw
    import sheet
    font = sheet.font(15)
    sx, sy = THUMB_W / W, THUMB_H / H
    pad, strip, head = 10, 14, 22
    n = len(starts) - 1
    cols = PER_ROW + 1
    rowh = head + THUMB_H + 4 + strip + pad
    sheet = Image.new("RGB", (pad + cols * (THUMB_W + pad), 34 + n * rowh), "#15171c")
    d = ImageDraw.Draw(sheet)
    d.text((pad, 8), title, fill="#e8e8e8", font=font)
    by_scene = {}
    for f in findings:
        by_scene.setdefault(f["scene"] - 1, []).append(f)
    for i in range(n):
        y0 = 34 + i * rowh
        rs = [r for r in rows if r["scene"] == i]
        flags = by_scene.get(i, [])
        lab = f"scene {i + 1} · {starts[i]:.2f}–{starts[i + 1]:.2f} s" + ("" if not flags else " · " + " · ".join("✗ cut jump" if f["kind"] == "cut" else "✗ never settles" for f in flags))
        d.text((pad, y0 + 3), lab, fill="#ff6b6b" if flags else "#bfc3cc", font=font)
        path_pts = [(r["gaze"][0] * sx, r["gaze"][1] * sy) for r in rs]
        for c, t in enumerate(ttimes.get(i, [])):
            x0 = pad + c * (THUMB_W + pad)
            im = shots.get(t)
            if im is None:
                continue
            tile = im.copy()
            td = ImageDraw.Draw(tile, "RGBA")
            if len(path_pts) > 1:
                td.line(path_pts, fill=(255, 220, 60, 150), width=2)
            r = min(rs, key=lambda r, t=t: abs(r["t"] - t))
            gx, gy, sp = r["gaze"][0] * sx, r["gaze"][1] * sy, r["spread"] * sx
            td.ellipse([gx - sp, gy - sp, gx + sp, gy + sp], outline=(255, 220, 60, 200), width=2)
            td.ellipse([gx - 5, gy - 5, gx + 5, gy + 5], fill=(255, 60, 60, 255))
            if c == 0:
                for f in flags:
                    if f["kind"] == "cut":
                        (ax, ay), (bx, bb) = (f["a"][0] * sx, f["a"][1] * sy), (f["b"][0] * sx, f["b"][1] * sy)
                        td.line([(ax, ay), (bx, bb)], fill=(255, 40, 40, 255), width=4)
                        ang = math.atan2(bb - ay, bx - ax)
                        td.polygon([(bx, bb), (bx - 14 * math.cos(ang - 0.45), bb - 14 * math.sin(ang - 0.45)),
                                    (bx - 14 * math.cos(ang + 0.45), bb - 14 * math.sin(ang + 0.45))], fill=(255, 40, 40, 255))
                        td.ellipse([ax - 7, ay - 7, ax + 7, ay + 7], outline=(255, 40, 40, 255), width=3)
            td.text((4, THUMB_H - 20), f"{t - starts[i]:.2f} s", fill=(255, 255, 255, 230), font=font)
            sheet.paste(tile, (x0, y0 + head))
        # the heat tile: where the eye spent the scene, over the scene's last frame darkened
        hx = pad + PER_ROW * (THUMB_W + pad)
        base = shots.get((ttimes.get(i) or [None])[-1])
        hm = heat(rows, i)
        hot = np.zeros((GH, GW, 3))
        hot[..., 0] = np.clip(hm * 2.0, 0, 1)
        hot[..., 1] = np.clip(hm * 2.0 - 0.7, 0, 1)
        hot[..., 2] = np.clip(hm * 3.0 - 2.0, 0, 1)
        himg = Image.fromarray((hot * 255).astype(np.uint8)).resize((THUMB_W, THUMB_H), Image.BILINEAR)
        alpha = Image.fromarray((np.clip(hm * 1.5, 0, 1) * 220).astype(np.uint8)).resize((THUMB_W, THUMB_H), Image.BILINEAR)
        under = Image.blend(base, Image.new("RGB", base.size, "#000"), 0.6) if base is not None else Image.new("RGB", (THUMB_W, THUMB_H), "#000")
        under.paste(himg, (0, 0), alpha)
        ImageDraw.Draw(under).text((4, THUMB_H - 20), "heat", fill="#ffffff", font=font)
        sheet.paste(under, (hx, y0 + head))
        # the peak strip: competing peaks over the scene's time
        sy0 = y0 + head + THUMB_H + 4
        span, wide = starts[i + 1] - starts[i], cols * (THUMB_W + pad) - pad
        for k, r in enumerate(rs):
            t1 = rs[k + 1]["t"] if k + 1 < len(rs) else starts[i + 1]
            xa, xb = pad + (r["t"] - starts[i]) / span * wide, pad + (t1 - starts[i]) / span * wide
            col = "#3fb950" if r["peaks"] <= 1 else "#d29922" if r["peaks"] == 2 else "#f85149"
            d.rectangle([xa, sy0, max(xa + 1, xb), sy0 + strip], fill=col)
    path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(path)
    return path


# ── the run ────────────────────────────────────────────────────────────────
def run(a):
    import build as builder
    import record
    from playwright.sync_api import sync_playwright
    from tools._harness import Player
    scene = Path(a.scene)
    if not scene.is_file():
        print(f"reely eyetrace: no such file {a.scene}", file=sys.stderr)
        return 2
    try:
        html = builder.build(scene, quiet=True)
    except builder.BuildError as e:
        probs = e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
        print("reely eyetrace: the video does not build:\n  " + "\n  ".join(probs), file=sys.stderr)
        return 2
    out = Path(a.out) if a.out else Path(html).parent
    with sync_playwright() as pw:
        br = record.launch(pw, a.chrome)
        try:
            page, errs = record.open_player(br, html, "auto")
            p = Player(page, errs, html)
            starts, frames, cuts, _ = collect(p, a.fps, say=print)
            rows, findings = trace(frames, starts, cuts, a.jump, a.peaks, a.seconds)
            ttimes = thumb_times(starts, rows, findings)
            shots = {}
            import io
            from PIL import Image
            for ts in ttimes.values():
                for t in ts:
                    if t not in shots:
                        shots[t] = Image.open(io.BytesIO(base64.b64decode(p.eval(THUMB_JS, [t, THUMB_W, THUMB_H])))).convert("RGB")
            if p.errors:
                raise RuntimeError(p.errors[0][:300])
        except RuntimeError as e:
            print(f"reely eyetrace: {e}", file=sys.stderr)
            return 2
        finally:
            br.close()
    name = re.sub(r"\.scene$", "", scene.stem)
    n_cuts = sum(f["kind"] == "cut" for f in findings)
    n_uns = sum(f["kind"] == "unsettled" for f in findings)
    title = f"{name} · eyetrace · {len(rows)} frames at {a.fps:g} fps · jump limit {a.jump * 100:.0f} % of the diagonal · {n_cuts} cut(s) flagged, {n_uns} unsettled stretch(es)"
    png = paint(out / "eyetrace.latest.png", title, starts, rows, findings, ttimes, shots)
    cut_rows = []
    for i in range(1, len(starts) - 1):
        f = next((f for f in findings if f["kind"] == "cut" and f["scene"] == i + 1), None)
        cut_rows.append({"scene": i + 1, "t": round(starts[i], 3), "type": cuts[i].get("type"), "camera": cuts[i].get("camera"), "flagged": bool(f)})
    report = {"format": "reely-eyetrace/1", "scene": str(scene), "duration": starts[-1], "starts": starts, "fps": a.fps, "jump": a.jump,
              "diagonal": round(DIAG, 1), "cuts": cut_rows, "findings": findings,
              "frames": [{"t": r["t"], "scene": r["scene"] + 1, "gaze": [round(r["gaze"][0]), round(r["gaze"][1])],
                          "target": [round(r["target"][0]), round(r["target"][1])], "spread": round(r["spread"]), "peaks": r["peaks"],
                          "peakPoints": r["peakPoints"]} for r in rows]}
    (out / "eyetrace.latest.json").write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"eyetrace · {scene} · {len(rows)} frames, {len(starts) - 2} cut(s)")
    for f in findings:
        print(f"  ✗ eyetrace: {f['text']}")
        for s in f["suggest"]:
            print(f"      → {s}")
    if not findings:
        print(f"  ✓ every cut keeps the eye within {a.jump * 100:.0f} % of the diagonal (or moves it on purpose), and every scene settles")
    print(f"  → {png} · {out / 'eyetrace.latest.json'}")
    return 1 if findings else 0


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely eyetrace", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scene", help="a scene file")
    ap.add_argument("--jump", type=float, default=JUMP, help=f"flag a cut whose gaze jump is over this share of the frame diagonal (default {JUMP})")
    ap.add_argument("--fps", type=float, default=FPS, help=f"frames sampled a second (default {FPS})")
    ap.add_argument("--peaks", type=int, default=PEAKS, help=f"competing peaks that make a scene unsettled (default {PEAKS})")
    ap.add_argument("--seconds", type=float, default=SETTLE, help=f"for longer than this (default {SETTLE})")
    ap.add_argument("--out", help="where eyetrace.latest.png and eyetrace.latest.json go (default: out/<name>/)")
    ap.add_argument("--chrome", help="the Chromium to use (default: $REELY_CHROME, then record.py's search)")
    a = ap.parse_args(argv)
    if not 0 < a.jump <= 1 or not 1 <= a.fps <= 24 or a.peaks < 2 or a.seconds <= 0:
        print("reely eyetrace: --jump is 0…1, --fps 1…24, --peaks 2 or more, --seconds above 0", file=sys.stderr)
        return 2
    try:
        import build as builder
        builder.console()
    except Exception:  # noqa: BLE001
        pass
    return run(a)


if __name__ == "__main__":
    sys.exit(main())
