#!/usr/bin/env python3
"""
sheet.py — QA pass for a built video: contact sheet, render timings, errors.

    python sheet.py out/seed/index.html
    python sheet.py videos/seed.scene.js                    # builds first, like record.py
    python sheet.py out/seed/index.html --times 0.5,4,12.3 --cols 4
    python sheet.py out/seed/index.html --every 2 --full out/seed/stills

For every timestamp it
  · measures the cold render (first visit: sprites are being painted) and the
    warm average over a few neighbouring frames, at full resolution (what
    record.py captures) and at half resolution (where the live player's
    governor settles on a machine that cannot hold 60 fps), and flags anything
    over the 16 ms / 60 fps budget
  · seeks through window.seek(t) and screenshots the clean frame
  · re-visits the frames in a different order and compares pixel hashes, so a
    non-deterministic scene is caught here, not in the final render
  · collects console errors, warnings and uncaught page errors
  · checks the layout of every sampled frame (see LAYOUT below): text that does not
    fit its box or the frame, a title on top of a figure, captions over content,
    labels on top of each other, text with too little contrast, and anything inside
    the strips TikTok / Reels / Shorts cover with their own UI. Each failure names
    the scene, the time and what is wrong, and is outlined in red on the sheet.
and writes one labelled contact sheet. The default timestamps are the poster frame
(t = 0) and four per scene: mid-transition, while the title animates, early and late
(in a scene shorter than 3.5 s the first two come sooner, as the cut and the title do);
the layout is also checked on every scene's first frame, everything on screen, and the
last moment. The sheet is
written next to the page as sheet.latest.png (a shipped sheet.png is never
overwritten) unless --out says otherwise. Exit code 1 on page errors or a
determinism failure (and on budget overruns with --strict), and on layout errors in
a video that uses the safe layout (blocks / narration manifest). Older hand-drawn
videos get the same findings as warnings.

LAYOUT  The title, the captions and every block report the rectangles they occupy
(player.layout(t)); raw draw code can join in with S.text(...) and S.mark(...).
Contrast is measured on the rendered pixels (WCAG ratio, threshold 3 : 1 — all video
text is large). The full report is also written next to the sheet as layout.latest.json.

TRANSFORMS  A box is judged where it LANDS. Every report carries the canvas transform
that was active when it was drawn: `quad` (its four corners in the frame), x / y / w / h
(the upright bounds of that quad), `rot`, `sx`, `sy` and — when the transform moved it —
`own` (the box in its own space). Frame, safe-zone, title and caption checks read the
bounds; two boxes of which one is turned are compared as quads (a slanted label's bounds
reach far past its corners); contrast is measured on the pixels inside the quad; "too
small" is the size on screen (size × scale); "does not fit" and "overflows its box" stay
in the text's own space; mirrored text is an error; the red outline is the quad.

ENCODING COST  An encoder pays for change. For every scene a few runs of adjacent frames
are compared (tools/_cost.py): how much moves, what x264 would spend on it at record.py's
settings, and how much of that is the style's texture pass rather than anything directed
(the same frames are rendered again with the texture held still). The table ends with the
projected file size against the delivery budget — //@deliver whatsapp is 16 MB; without the
key 16 MB is only a reference. "texture boils" and an over-budget projection are warnings,
never failures; the numbers are in layout.latest.json under "cost". --no-cost skips it.
"""
import argparse
import io
import json
import shutil
import sys
import time
from pathlib import Path

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sys.exit("sheet.py needs Playwright:  pip install playwright && playwright install chromium   (see README: use a venv on systems with a managed Python)")
try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    sys.exit("sheet.py needs Pillow:  pip install pillow")

W, H = 1080, 1920  # frame size; scene count and length come from the page (see read_format)
BUDGET_MS = 16.0
LIVE_SCALE = 0.5  # the lowest resolution step of the live player's frame-budget governor
# GPU off: Canvas 2D is rasterised by Skia on the CPU and WebGL by the SwiftShader that ships inside Chromium, with fixed
# colour and font settings. No GPU, driver or system GL is in the loop, so the same browser draws the same frame every run.
CHROME_ARGS = ["--disable-gpu", "--enable-unsafe-swiftshader", "--force-color-profile=srgb", "--font-render-hinting=none", "--disable-lcd-text",
               "--hide-scrollbars", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling",
               "--disable-renderer-backgrounding", "--allow-file-access-from-files"]
GPU_ARGS = [a for a in CHROME_ARGS if a != "--disable-gpu"] + ["--ignore-gpu-blocklist", "--enable-gpu-rasterization"]  # --gpu: use the real one


def read_format(html):
    """(scene count, start time of every scene plus the end) from the meta build.py wrote into the page; 10 × 8 s when it says nothing."""
    text = Path(html).read_text(encoding="utf-8", errors="replace")
    at = text.find("window.__VIDEO_META__=")
    meta = {}
    if at >= 0:
        try:
            meta, _ = json.JSONDecoder().raw_decode(text, at + len("window.__VIDEO_META__="))
        except ValueError:
            pass
    n, dur = int(meta.get("scenes") or 10), float(meta.get("sceneDuration") or 8)
    durs = meta.get("sceneDurations")
    if isinstance(durs, list) and len(durs) == n:  # narration-timed: every scene has its own length
        starts = [0.0]
        for d in durs:
            starts.append(round(starts[-1] + float(d), 6))
        return n, starts
    return n, [k * dur for k in range(n)] + [round(n * dur, 6)]


SHORT_SCENE = 3.5  # below this the engine shrinks its default cut, title entrance and block start with the scene


def short_scale(length):
    """1 for a scene of 3.5 s or more, else the fraction of that it lasts — the rule of Reel.shortScale in engine.js."""
    return 1.0 if length >= SHORT_SCENE else max(0.0, float(length)) / SHORT_SCENE


def sample_offsets(length):
    """
    Where one scene is looked at for the contact sheet, in seconds into it: mid-transition, while the title animates, early
    and late. A short beat (under 3.5 s) arrives sooner — its cut and its title shrink with it — so the first two looks
    come sooner by the same factor; a full-length scene gets the times it always got.
    """
    k = short_scale(length)
    return sorted({0.5 * k, min(1.5 * k, length * 0.3), length * 0.375, length * 0.825})


def default_times(starts, lengths):
    """The frames of the contact sheet by default: the poster frame (t = 0 — what a feed shows before anyone presses play),
    then four looks per scene (sample_offsets)."""
    return [0.0] + [round(starts[s] + o, 2) for s in range(len(lengths)) for o in sample_offsets(lengths[s])]


def layout_looks(starts, lengths, soft3d=False, sampled=()):
    """
    The frames the layout is checked on besides the sampled ones (no thumbnail): every scene's FIRST frame — what a block
    at 0, a title at 0 or an actor entering at 0 puts there (frame 0 is a picture; under a wipe that frame still shows the
    scene before, so only what the scene reports is judged there, see `cut` in layout_findings) — then everything on screen
    (60 %) and the last moment. A 3D style on a CPU skips the 60 % look: the sampled frames already show the scene filled.
    A first frame that is a sampled frame already (the poster frame, by default) is not looked at twice.
    """
    out = []
    for s, length in enumerate(lengths):
        first = () if any(abs(t - starts[s]) < 1e-9 for t in sampled) else (starts[s],)
        out += [*first, *(() if soft3d else (round(starts[s] + length * 0.6, 2),)), round(starts[s + 1] - 0.25, 2)]
    return out


def chrome_candidates():
    """Browsers to try after Playwright's own: $REELY_CHROME, the system ones, and a pre-installed Playwright browser."""
    import os
    found = [os.environ.get("REELY_CHROME")] + [shutil.which(x) for x in ("google-chrome", "chromium", "chromium-browser", "chrome")]
    found += [str(x) for x in (Path("/opt/pw-browsers/chromium"),) if x.exists()]
    return [x for x in found if x]


# ── layout QA ──────────────────────────────────────────────────────────────
MIN_CONTRAST = 3.0  # WCAG ratio for large text
MIN_TEXT_PX = 30
TRACK_TOL = 20  # a track's figure mark is its object's whole square (as the actor's is its whole pose): overlaps up to this are its margin
SMEAR_PX = 40  # a camera that carries the frame this far in one shutter (here or on the next frame) is a whip in flight: its frames are a smear
CAMERA_CAUSES = ("frame", "safe", "title", "caption")  # findings where world content meets the frame's edge, its strips or the HUD: a camera can cause them
# What the camera does to the world at t ('' at the authored framing, or without the camera module), and whether it crops on
# purpose there (`crop: true`; else a hint saying how to say so): asked only for a finding it can cause.
CAMERA_JS = """t => { const C = window.Reel && Reel.camera;
  if (!C || typeof C.describe !== 'function') return '';
  return { said: C.describe(t), crop: typeof C.crop === 'function' ? C.crop(t) : null }; }"""
# A text finding under a crop: crop: true lets figures go, never words.
CROP_TEXT = "crop: true covers figures, never text: a label the camera crops is lost — pull back before it leaves, or move the label"
# A figure finding under a crop that the crop does not cover: the figure is still inside the frame and the strips.
CROP_INSIDE = "crop: true covers a figure the camera carries past the frame or into the strips — this one is still inside them: move the block or shorten the title"
# Draw the frame, collect what reported a box, and measure the contrast of every piece of text on the real pixels.
LAYOUT_JS = """t => {
  const L = player.layout(t), c = document.getElementById('rl-stage'), ctx = c.getContext('2d'), k = c.width / player.width;
  const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  // inside a masked cut: how much of each label's box the mask has revealed (the incoming scene's buffer, alpha = mask)
  const RB = L.cut != null && L.cut < 1 && Reel.internals.revealed ? Reel.internals.revealed() : null;
  const shown = it => {
    if (RB === 'none') return 0;
    const kb = RB.width / player.width, bx = Math.max(0, Math.floor(it.x * kb)), by = Math.max(0, Math.floor(it.y * kb)),
      bw = Math.min(RB.width - bx, Math.ceil(it.w * kb)), bh = Math.min(RB.height - by, Math.ceil(it.h * kb));
    if (bw < 1 || bh < 1) return 0;
    const a = RB.getContext('2d').getImageData(bx, by, bw, bh).data;
    let s = 0;
    for (let i = 3; i < a.length; i += 4) s += a[i];
    return +(s / (255 * (a.length / 4))).toFixed(3);
  };
  for (const it of L.items) {
    if (it.kind !== 'text' && it.kind !== 'title' && it.kind !== 'caption') continue;
    if (RB) it.revealed = shown(it);
    const x = Math.max(0, Math.floor(it.x * k)), y = Math.max(0, Math.floor(it.y * k)),
      w = Math.min(c.width - x, Math.ceil(it.w * k)), h = Math.min(c.height - y, Math.ceil(it.h * k));
    if (w < 4 || h < 4) continue;
    const d = ctx.getImageData(x, y, w, h).data, ls = [];
    // A turned box (rotated, skewed): only the pixels inside its quad are the text's — the upright bounds around a
    // slanted label are mostly something else. An upright box is read whole, as it always was.
    const q = it.quad, flat = (a, b) => Math.abs(a - b) < 0.5;
    let skip = null, n = d.length / 4;
    if (q && !((flat(q[0][1], q[1][1]) && flat(q[1][0], q[2][0])) || (flat(q[0][0], q[1][0]) && flat(q[1][1], q[2][1])))) {
      const ux = q[1][0] - q[0][0], uy = q[1][1] - q[0][1], vx = q[3][0] - q[0][0], vy = q[3][1] - q[0][1], det = ux * vy - uy * vx;
      if (Math.abs(det) < 1e-6) continue;
      skip = new Uint8Array(w * h); n = 0;
      for (let j = 0, p = 0; j < h; j++) for (let c0 = 0; c0 < w; c0++, p++) {
        const px = (x + c0 + 0.5) / k - q[0][0], py = (y + j + 0.5) / k - q[0][1], u = (px * vy - py * vx) / det, v = (ux * py - uy * px) / det;
        if (u < 0 || u > 1 || v < 0 || v > 1) skip[p] = 1; else n++;
      }
      if (n < 16) continue;
    }
    if (it.kind === 'text' && it.color && !it.plate) {
      // known ink colour: compare it with the pixels around the glyphs that are clearly not ink
      const r0 = parseInt(it.color.slice(1, 3), 16), g0 = parseInt(it.color.slice(3, 5), 16), b0 = parseInt(it.color.slice(5, 7), 16);
      let ink = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (skip && skip[i >> 2]) continue;
        const dist = Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0);
        if (dist < 60) ink++; else if (dist > 150) ls.push(lum(d[i], d[i + 1], d[i + 2]));
      }
      if (ls.length < 40) continue;
      ls.sort((a, b) => a - b);
      it.ink = ink / n;
      it.contrast = +ratio(lum(r0, g0, b0), ls[ls.length >> 1]).toFixed(2);
    } else {
      // styled lettering (title, chip): the lightest and darkest tenth of the box must differ enough to read
      for (let i = 0; i < d.length; i += 4) if (!(skip && skip[i >> 2])) ls.push(lum(d[i], d[i + 1], d[i + 2]));
      ls.sort((a, b) => a - b);
      it.contrast = +ratio(ls[Math.floor(ls.length * 0.03)], ls[Math.floor(ls.length * 0.97)]).toFixed(2);
      if (it.plate && /^#[0-9a-f]{6}$/i.test(it.color || '') && it.contrast < 4.5) {
        // a thin glyph on its plate ("!", "1") inks under 3 % of the box, so the lightest tenth is the plate itself: read
        // the known ink against the plate around it instead (a glyph that is really there, at least 0.4 % of the box)
        // the ink as painted: the pixel nearest the label's colour (a fade or a grade moves it a little)
        const c0 = [1, 3, 5].map(j => parseInt(it.color.slice(j, j + 2), 16)), bg = [];
        let best = 1e9, r0 = c0[0], g0 = c0[1], b0 = c0[2];
        for (let i = 0; i < d.length; i += 4) {
          if (skip && skip[i >> 2]) continue;
          const dist = Math.abs(d[i] - c0[0]) + Math.abs(d[i + 1] - c0[1]) + Math.abs(d[i + 2] - c0[2]);
          if (dist < best) (best = dist), (r0 = d[i]), (g0 = d[i + 1]), (b0 = d[i + 2]);
        }
        let ink = 0;
        for (let i = 0; i < d.length && best < 320; i += 4) {
          if (skip && skip[i >> 2]) continue;
          const dist = Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0);
          if (dist < 60) ink++; else if (dist > 150) bg.push(lum(d[i], d[i + 1], d[i + 2]));
        }
        if (ink >= 0.004 * n && bg.length >= 40) {
          bg.sort((a, b) => a - b);
          it.contrast = Math.max(it.contrast, +ratio(lum(r0, g0, b0), bg[bg.length >> 1]).toFixed(2));
        }
      }
    }
  }
  // how far the camera carries the frame in one shutter, here or on the next frame (0 without a camera): a whip in flight
  const cam = window.Reel && Reel.camera && Reel.camera.core;
  L.smear = cam && typeof cam.smearAt === 'function' ? Math.max(cam.smearAt(t, L.scene), cam.smearAt(t + 1 / 24, L.scene)) : 0;
  return L;
}"""


def quad_of(it):
    """The four corners of a reported box where they land in the frame: its `quad`, else the corners of its rectangle."""
    q = it.get("quad")
    if q and len(q) == 4:
        return [(float(px), float(py)) for px, py in q]
    x, y, w, h = it["x"], it["y"], it["w"], it["h"]
    return [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]


def turned(it):
    """True when a box does not stand upright in the frame (rotated or skewed): then its bounds x / y / w / h are larger than it is."""
    q = it.get("quad")
    if not q or len(q) != 4:
        return False
    flat = lambda a, b: abs(a - b) < 0.5  # noqa: E731 - a quarter turn is still upright
    return not ((flat(q[0][1], q[1][1]) and flat(q[1][0], q[2][0])) or (flat(q[0][0], q[1][0]) and flat(q[1][1], q[2][1])))


def reach(p, q):
    """How far two convex polygons reach into each other, in px: the narrowest overlap of their shadows on any edge normal
    (the separating-axis test). ≤ 0 when a line fits between them. For two upright rectangles: min(overlap width, height)."""
    depth = float("inf")
    for poly in (p, q):
        for i in range(len(poly)):
            (x0, y0), (x1, y1) = poly[i], poly[(i + 1) % len(poly)]
            nx, ny = y0 - y1, x1 - x0
            n = (nx * nx + ny * ny) ** 0.5
            if n < 1e-9:
                continue
            a = [(x * nx + y * ny) / n for x, y in p]
            b = [(x * nx + y * ny) / n for x, y in q]
            depth = min(depth, min(max(a), max(b)) - max(min(a), min(b)))
    return depth


def clip(subject, clipper):
    """The part of convex polygon `subject` that lies inside convex polygon `clipper` (Sutherland–Hodgman): points, [] when apart."""
    area2 = sum(clipper[i][0] * clipper[(i + 1) % len(clipper)][1] - clipper[(i + 1) % len(clipper)][0] * clipper[i][1] for i in range(len(clipper)))
    if area2 < 0:  # a mirrored box lists its corners the other way round
        clipper = clipper[::-1]
    out = list(subject)
    for i in range(len(clipper)):
        (ax, ay), (bx, by) = clipper[i], clipper[(i + 1) % len(clipper)]
        side = lambda pt: (bx - ax) * (pt[1] - ay) - (by - ay) * (pt[0] - ax)  # noqa: E731 - ≥ 0: on the inner side of this edge
        src, out = out, []
        for j in range(len(src)):
            p, q = src[j], src[(j + 1) % len(src)]
            sp, sq = side(p), side(q)
            if sp >= 0:
                out.append(p)
            if (sp > 0 > sq) or (sp < 0 < sq):
                t = sp / (sp - sq)
                out.append((p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])))
        if not out:
            return []
    return out


def overlap(a, b, tol=6):
    """Overlap of two boxes in px (width, height) beyond a tolerance, or None. Two upright boxes are compared as rectangles.
    When either is turned, the quads themselves are compared — the bounds of a slanted label reach far past its corners, and
    two slanted lines that never touch have bounds that do — and the size is that of the area they share."""
    if not (turned(a) or turned(b)):
        w = min(a["x"] + a["w"], b["x"] + b["w"]) - max(a["x"], b["x"])
        h = min(a["y"] + a["h"], b["y"] + b["h"]) - max(a["y"], b["y"])
        return (w, h) if w > tol and h > tol else None
    p, q = quad_of(a), quad_of(b)
    if reach(p, q) <= tol:
        return None
    shared = clip(p, q)
    if len(shared) < 3:
        return None
    xs, ys = [pt[0] for pt in shared], [pt[1] for pt in shared]
    return (max(xs) - min(xs), max(ys) - min(ys))


def world_named(found, L, worlds, info):
    """Living styles: a finding says which world it was judged in (the one the frame shows most of)."""
    if not worlds:
        return found
    where = f" — in the {L.get('world') or info['id']} world"
    return [(key, level, msg + where, box) for key, level, msg, box in found]


def layout_findings(L, t, title_at=1.6, camera=None):
    """Everything wrong with the layout of one frame: [(key, level, message, box)]. `camera()` → what the camera does to the
    world at t, in words ('' at rest): called once, and only when there is a finding it can cause, which then says so."""
    out, z = [], L["zones"]
    items = [it for it in L["items"] if it["w"] > 0 and it["h"] > 0 and it["kind"] != "offscreen"]
    # "the zoom figure", "the scene label “…”" — and a figure block's own figure is named once: "the figure"
    name = lambda it: {"title": "the title", "caption": "the captions", "figure": "the figure" if it.get("block") == "figure" else f"the {it.get('block') or 'scene'} figure"}.get(it["kind"]) or f"the {it.get('block') or 'scene'} label “{it.get('text', '')[:40]}”"  # noqa: E731
    texts = [it for it in items if it["kind"] == "text"]
    content = [it for it in items if it["kind"] in ("text", "figure")]
    titles = [it for it in items if it["kind"] == "title"]
    chips = [it for it in items if it["kind"] == "caption"]
    caps = [it for it in chips if it.get("alpha", 1) > 0.5]  # a chip faded below half: only the ghost check's, below

    def add(key, msg, box, level="error"):
        out.append((key, level, msg, box))

    for it in L["items"]:
        if it["kind"] == "offscreen":  # reported from a canvas that is not the frame: nobody knows where it ends up
            what = f"the scene label “{(it.get('text') or '')[:40]}”" if it.get("of") == "text" else f"a {it.get('of') or 'mark'} mark"
            add(("offscreen", it.get("of"), it.get("text")), f"{what} is drawn into an offscreen canvas, so the layout QA cannot see where it lands — draw it on the scene's own context, "
                "or report its place there with S.mark('figure', x, y, w, h)", it, "warning")
    for it in texts:
        own = it.get("own") or it  # the label in its own space: fitting is about the text, not about where a transform put it
        if it.get("overflow"):
            add(("fit", it.get("text")), f"{name(it)} does not fit: still {own['w']:.0f} px wide at its smallest size ({it['size']:.0f} px) — shorten the text or give it fewer words", it)
        box = it.get("box")
        if box:
            over = {"left": box["x"] - own["x"], "right": own["x"] + own["w"] - box["x"] - box["w"], "top": box["y"] - own["y"], "bottom": own["y"] + own["h"] - box["y"] - box["h"]}
            side = max(over, key=over.get)
            if over[side] > 4:
                add(("box", it.get("text")), f"{name(it)} overflows its box by {over[side]:.0f} px on the {side}", it)
        scale = min(abs(it.get("sx", 1)), abs(it.get("sy", 1)))  # how large the type is on screen: what a transform shrank is small, whatever its size says
        if it.get("size", 99) * scale < MIN_TEXT_PX:
            tall = f"{it['size']:.0f} px tall" if abs(scale - 1) < 1e-3 else f"{it['size'] * scale:.0f} px tall on screen ({it['size']:.0f} px type under a ×{scale:.2g} scale)"
            add(("small", it.get("text")), f"{name(it)} is only {tall} — too small to read on a phone (minimum {MIN_TEXT_PX})", it, "warning")
    for it in texts + titles:
        if it.get("sx", 1) < 0:
            add(("mirrored", it["kind"], it.get("text")), f"{name(it)} is mirrored: it is drawn inside a flipped transform (a negative ctx.scale) and reads backwards — draw it after the flip is restored", it)
    for it in content + titles + caps:
        f = z["frame"]
        if it["x"] < f["x"] - 2 or it["y"] < f["y"] - 2 or it["x"] + it["w"] > f["w"] + 2 or it["y"] + it["h"] > f["h"] + 2:
            add(("frame", it["kind"], it.get("text")), f"{name(it)} runs outside the {f['w']}×{f['h']} frame (x {it['x']:.0f}…{it['x'] + it['w']:.0f}, y {it['y']:.0f}…{it['y'] + it['h']:.0f})", it)
    painted = {id(it): n for n, it in enumerate(L["items"])}  # the reports arrive in the order things are painted: a later one lies on top
    for ti in titles:
        for it in content:
            if it.get("track") is not None and (painted[id(it)] > painted[id(ti)] or it.get("layer") == "under"):
                continue  # a hud track painted over the title: "the hud track … covers the title", below. An under track is
                # scenery beneath the blocks and the title, like the background: the contrast check judges the title over it
            o = overlap(ti, it)
            if o:
                fix = "move the track (its keys or path) or shorten the title" if it.get("track") is not None else "shorten the title or move the block down"
                add(("title", it["kind"], it.get("text"), it.get("block")), f"the title collides with {name(it)} ({o[0]:.0f}×{o[1]:.0f} px overlap) — {fix}", it)
    # A track on top of a label strikes it through: an over track is painted above the blocks and their labels, a hud track
    # above the title as well. Its figure (or a plated label of its own) covering any label painted before it is an error;
    # two plain labels are the labels check's. An under track lies beneath the blocks and the title, so it covers neither
    # (the contrast check judges a label over it). The captions are painted after every track: they are the captions check's.
    for tk in [it for it in content if it.get("track") is not None]:
        solid = tk["kind"] == "figure" or tk.get("plate")
        for v in texts + titles:
            if v is tk or v.get("track") == tk["track"] or painted[id(v)] > painted[id(tk)] or not (solid or v["kind"] == "title" or v.get("plate")):
                continue
            o = overlap(tk, v, TRACK_TOL if tk["kind"] == "figure" else 6)
            if o:
                layer = tk.get("layer") or "over"
                what = f"the {layer} track '{tk['track']}'" + ("" if tk["kind"] == "figure" else f" label “{(tk.get('text') or '')[:40]}”")
                instead = {"over": ", or put it on layer: 'under' (beneath the blocks)", "hud": ", or put it on layer: 'over' (beneath the title)" if v["kind"] == "title" else ", or put it on layer: 'under' (beneath the blocks)"}.get(layer, "")
                add(("track", tk["track"], tk.get("text"), v["kind"], v.get("text")), f"{what} covers {name(v)} ({o[0]:.0f}×{o[1]:.0f} px overlap) — move the track (its keys, path or from / to){instead}", tk)
    for cp in caps:
        for it in content:
            o = overlap(cp, it)
            if o:
                add(("caption", it["kind"], it.get("text"), it.get("block")), f"the captions cover {name(it)} ({o[0]:.0f}×{o[1]:.0f} px overlap)", it)
    # A ghost chip: a caption plate on screen whose words cannot be read — no word inside it, its words faded with it below
    # 3 : 1 on the plate (the engine's own account: `plate`, `ink`, `shown`), or the chip's pixels barely spanning 3 : 1
    # from its darkest to its lightest (measured on the frame). A chip that travels with a moving cut is the cut's.
    for cp in chips:
        if cp.get("carried"):
            continue
        why = None
        if cp.get("plate", 1) >= 0.08:
            if cp.get("shown") == 0:
                why = "no word is inside it"
            elif cp.get("ink") is not None and cp["ink"] < MIN_CONTRAST:
                why = f"its words read at {cp['ink']:.1f} : 1 on it (faded with the plate, at {cp.get('alpha', 1):.2f})"
            elif cp.get("contrast") is not None and cp["contrast"] < MIN_CONTRAST:
                why = f"its pixels span only {cp['contrast']:.1f} : 1 from darkest to lightest"
        if why:
            add(("ghost", cp.get("text")), f"the caption chip “{(cp.get('text') or '')[:40]}” is a ghost: a plate on screen whose words cannot be read — {why}; "
                "a chip is drawn in full or not at all (engine.js drawCaptions)", cp)
    for ac in [it for it in items if it["kind"] == "actor"]:
        for it in texts:
            o = overlap(ac, it, 20)
            if o:
                add(("actor", it.get("text")), f"the actor stands on {name(it)} ({o[0]:.0f}×{o[1]:.0f} px overlap) — move the actor (x / y / scale) or the block", it)
    plain = [it for it in texts if not it.get("plate")]
    for i, a in enumerate(plain):
        for b in plain[i + 1:]:
            o = overlap(a, b)
            if o:
                add(("labels", a.get("text"), b.get("text")), f"{name(a)} and {name(b)} overlap ({o[0]:.0f}×{o[1]:.0f} px)", a)
    hidden = L.get("cut") is not None and L["cut"] <= 0  # the cut into the scene has revealed nothing yet: what is behind its labels is the scene before
    # inside a masked cut, a label that is there from its first frame (a loop, enter: 'none', at: 0) may still lie under the
    # part of the mask that shows the scene before (`revealed`: how much of its box the mask shows, < 0.9): its pixels
    # are not on screen yet, so its contrast is judged where the mask has uncovered it
    for it in texts + titles:
        c = it.get("contrast")
        if c is not None and c < MIN_CONTRAST and it.get("settled", True) and not hidden and it.get("revealed", 1) >= 0.9 and not (it["kind"] == "title" and L["local"] < title_at):  # judged once it has finished appearing
            add(("contrast", it["kind"], it.get("text")), f"{name(it)} has a contrast of {c:.1f} : 1 against what is behind it (minimum {MIN_CONTRAST:g} : 1)", it)
        g = it.get("grade")  # modules/colorscript.js held its grade back over this label so that it still reads
        if g and g.get("k", 1) < 1 and not hidden and it.get("settled", True) and it.get("revealed", 1) >= 0.9:  # as the contrast check: once it has finished appearing
            add(("grade", it["kind"], it.get("text")), f"the colour script's grade is held back to {round(g['k'] * 100)} % over {name(it)} so that it reads "
                f"({g['contrast'][0]:.1f} : 1 at full strength → {g['contrast'][1]:.1f} : 1) — lighten the grade there (lift, light, contrast) or give the label a plate", it, "warning")
    s, r = z["safe"], z["right"]
    for it in content + titles + caps:
        where = None
        if it["y"] < s["y"] - 2:
            where = f"the top strip the apps cover (above y {s['y']}; it starts at y {it['y']:.0f})"
        elif it["y"] + it["h"] > s["y"] + s["h"] + 2:
            where = f"the bottom strip the apps cover (below y {s['y'] + s['h']}; it ends at y {it['y'] + it['h']:.0f})"
        elif it["kind"] != "figure" and (overlap(it, {"x": r["x"], "y": r["y"], "w": 1e5, "h": 1e5}, 2) if turned(it) else it["x"] + it["w"] > r["x"] + 2 and it["y"] + it["h"] > r["y"] + 2):
            where = f"the button column on the lower right (x > {r['x']} below y {r['y']}; it reaches x {it['x'] + it['w']:.0f})"
        elif it["x"] < s["x"] - 2 or it["x"] + it["w"] > s["x"] + s["w"] + 2:
            where = f"the side margin (keep x within {s['x']}…{s['x'] + s['w']})"
        if where:
            add(("safe", it["kind"], it.get("text"), it.get("block")), f"{name(it)} is inside {where}", it, "error" if L["safe"] else "warning")
    # A label the camera carried into a margin, out of the frame, under the title or the captions is the camera's doing: the
    # finding names it, or the author goes looking at the block. Only world content moves with it (not the title, the
    # captions or a hud track).
    moved = [n for n, (key, _, _, box) in enumerate(out) if key[0] in CAMERA_CAUSES and box.get("kind") in ("text", "figure") and box.get("layer") != "hud"]
    # Frames nobody reads as a layout: inside a fast camera move (a whip: the first frame of the gesture and the smear after
    # it — where it LANDS is judged, and a camera that holds the world off before its whip starts is still an error), and a
    # scene's first frame under a wipe that has revealed none of it yet (where its content meets the frame's edges, strips
    # and captions is not on screen; its own geometry — fit, boxes, labels on labels — is judged there as everywhere).
    drop = set(moved) if L.get("smear", 0) >= SMEAR_PX else set()
    # Inside a transition that MOVES the pictures (push, slide, match, morph: engine.js marks what it carried `carried`), a
    # label on its way across the frame meets the frame's edges, the app strips and the other picture's captions on
    # purpose, and a picture scaled down by a match cut shows its type small: those meetings are the move, not the
    # layout, and the scene's resting frames judge them. Its own geometry (fit, boxes, labels on labels, the title over its
    # own blocks) and the contrast where it has arrived are judged as everywhere.
    drop |= {n for n, (key, _, _, box) in enumerate(out) if key[0] in ("frame", "safe", "caption", "small") and (box.get("carried") or (key[0] == "caption" and any(c.get("carried") for c in caps)))}
    if hidden:
        drop |= {n for n, (key, _, _, box) in enumerate(out) if key[0] in ("frame", "safe", "caption") and box.get("kind") != "caption"}
    if drop:
        out = [f for n, f in enumerate(out) if n not in drop]
        moved = [n for n, (key, _, _, box) in enumerate(out) if key[0] in CAMERA_CAUSES and box.get("kind") in ("text", "figure") and box.get("layer") != "hud"]
    cam = camera() if camera and moved else ""
    said, crop = (cam.get("said") or "", cam.get("crop") or {}) if isinstance(cam, dict) else (cam or "", {})
    # A deliberate crop (`crop: true` on the camera or a key): a figure the camera carries past the frame edge or into the
    # app-covered strips is the crop, and so is the title or the captions over a figure it has cropped that way — a frame
    # filled by one figure lies under them by intent, and the contrast check still judges the title on the real pixels. A
    # figure the camera has NOT cropped under the title is still a collision; text is never exempt.
    cropped = set()
    if said and crop.get("crop"):
        edge = {id(out[n][3]) for n in moved if out[n][0][0] in ("frame", "safe") and out[n][3].get("kind") == "figure"}
        cropped = {n for n in moved if out[n][3].get("kind") == "figure" and id(out[n][3]) in edge}
    for n in moved if said else ():
        key, level, msg, box = out[n]
        extra = (CROP_INSIDE if crop.get("crop") else crop.get("hint")) if box.get("kind") == "figure" else CROP_TEXT if crop.get("crop") else ""
        out[n] = (key, level, f"{msg} — {said}" + (f" — {extra}" if extra else ""), box)
    out = [f for n, f in enumerate(out) if n not in cropped]
    if not L["safe"]:
        out = [(k, "warning", m, b) for k, _, m, b in out]
    return out


def launch(p, chrome=None, gpu=False):
    """Playwright's Chromium if installed, else a system Chrome/Chromium. gpu=True lets Chrome use the real GPU."""
    args = GPU_ARGS if gpu else CHROME_ARGS
    tried = []
    if chrome:
        return p.chromium.launch(executable_path=chrome, headless=True, args=args)
    for kw in ({}, {"channel": "chrome"}, *({"executable_path": x} for x in chrome_candidates())):
        try:
            return p.chromium.launch(headless=True, args=args, **kw)
        except Exception as e:  # noqa: BLE001 - try the next candidate
            tried.append(str(e).splitlines()[0])
    sys.exit("no usable Chromium found — run `playwright install chromium` or pass --chrome /path/to/chrome\n  " + "\n  ".join(tried))


def open_player(browser, html, log, stage3d="auto"):
    page = browser.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
    page.on("console", lambda m: log.append((m.type, m.text)) if m.type in ("error", "warning") and "willReadFrequently" not in m.text and "GL Driver Message" not in m.text else None)
    page.on("pageerror", lambda e: log.append(("pageerror", str(e))))
    page.goto(Path(html).resolve().as_uri() + "?capture=1" + ("" if stage3d == "auto" else f"&stage3d={stage3d}"))
    page.wait_for_function("window.__ready === true || !!window.__error", timeout=180_000)
    err = page.evaluate("window.__error || null")
    if err:
        sys.exit(f"player failed to boot:\n{err}")
    evaluate = page.evaluate

    def guarded(*args, **kw):
        # A frame that throws while it is drawn (an anchor only draw() code reads, a block that throws) is the video's
        # error, and the engine has put its line in player.errors: stop on that line, not on a Playwright traceback.
        try:
            return evaluate(*args, **kw)
        except Exception as e:  # noqa: BLE001 - whatever the page threw
            try:
                said = evaluate("(window.player && player.errors || []).slice(-1)[0] || null")
            except Exception:  # noqa: BLE001 - the page is gone: the first error is the one to show
                said = None
            if not said or str(said) not in str(e):  # not a frame of the video: a tool or browser failure keeps its traceback
                raise
            print(f"  ✗ error: a frame could not be drawn — {said}\n  the check stopped at that frame: nothing after it was looked at", flush=True)
            sys.exit(1)

    page.evaluate = guarded
    return page


# The frame on the stage right now, as a hash (no new render).
HASH_NOW_JS = """() => { const c = document.getElementById('rl-stage');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 2166136261;
  for (let i = 0; i < d.length; i += 4) { h = Math.imul(h ^ d[i], 16777619); h = Math.imul(h ^ d[i + 1], 16777619); h = Math.imul(h ^ d[i + 2], 16777619); }
  return h >>> 0; }"""
# One render that serves the thumbnail, the layout checks and the timing (3D styles on a CPU, where a frame costs seconds).
ONCE_JS = """t => { const a = performance.now(); const L = player.layout(t); player.flush(); return { ms: performance.now() - a, scene: L.scene }; }"""
HASH_JS = """async t => { await window.seek(t); const c = document.getElementById('rl-stage');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 2166136261;
  for (let i = 0; i < d.length; i += 4) { h = Math.imul(h ^ d[i], 16777619); h = Math.imul(h ^ d[i + 1], 16777619); h = Math.imul(h ^ d[i + 2], 16777619); }
  return h >>> 0; }"""
RENDERER_JS = """() => { try { const gl = document.createElement('canvas').getContext('webgl'), e = gl.getExtension('WEBGL_debug_renderer_info');
  return String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch (err) { return 'unknown'; } }"""
BENCH_JS = """([t, n]) => { const end = player.duration - 0.01, a = performance.now(); player.render(t); player.flush(); const cold = performance.now() - a; let sum = 0, max = 0;
  for (let i = 1; i <= n; i++) { const b = performance.now(); player.render(Math.min(end, t + i / 60)); player.flush(); const d = performance.now() - b; sum += d; if (d > max) max = d; }
  return { cold, warm: n ? sum / n : cold, max }; }"""
# Give the stage canvas another backing size, exactly as the live player's governor does (every loaded style is told — a living-styles video has one per world — so WebGL targets follow).
SCALE_JS = """s => { const c = document.getElementById('rl-stage');
  c.width = Math.round(player.width * s); c.height = Math.round(player.height * s);
  for (const st of Object.values(Reel.styles || {})) if (st && st.resize) st.resize(c.width, c.height); }"""
# Living styles (modules/worlds.js): which world paints which stretch of each scene — null for a video of one style.
WORLDS_JS = "(() => (window.Reel && Reel.worlds && Reel.worlds.active() ? { spans: Reel.worlds.spans(), keys: [...new Set(Reel.worlds.spans().flat().map(s => s.world))] } : null))()"


def world_costs(cost, spans):
    """
    The encoding-cost estimate per world: a scene's estimated bitrate is spread over the stretches each world paints of it
    (a change in flight counts half to each side). → [{"world", "seconds", "kbps", "sizeMB", "scenes"}] in order of first
    appearance; [] without worlds or without an estimate.
    """
    if not spans or not cost or not cost.get("scenes"):
        return []
    acc = {}
    for sc in cost["scenes"]:
        i = sc["scene"] - 1
        for part in spans[i] if i < len(spans) else []:
            sec = max(0.0, part["to"] - part["from"])
            w = acc.setdefault(part["world"], {"world": part["world"], "seconds": 0.0, "kbits": 0.0, "scenes": []})
            w["seconds"] += sec
            w["kbits"] += sc["kbps"] * sec
            if sc["scene"] not in w["scenes"]:
                w["scenes"].append(sc["scene"])
    return [{"world": w["world"], "seconds": round(w["seconds"], 3), "kbps": round(w["kbits"] / w["seconds"], 1) if w["seconds"] > 0 else 0.0,
             "sizeMB": round(w["kbits"] * 1000 / 8 / 1e6, 3), "scenes": w["scenes"]} for w in acc.values()]


STYLE_JS = "(() => { const s = Reel.styles[(window.__VIDEO_META__ || {}).style] || {}; return { id: s.id || '', gpu: !!s.gpu, tier: s.tier || null }; })()"


def frame_finding(im, t, duration, gpu=False):
    """
    A sampled frame that cannot be right: black, one flat colour, blown out, or (a GPU style) carrying the NaN mark — the
    exact magenta the realistic style paints where the light is not a number (record.py's frame guard). None when it
    looks like a picture.
    """
    if gpu:
        import numpy as np  # only here: the 2D videos' checks need no NumPy
        px = np.asarray(im.convert("RGB"))
        nan = int(np.count_nonzero((px[..., 0] == 255) & (px[..., 1] == 0) & (px[..., 2] == 255)))
        if nan:
            return f"{nan} pixel(s) whose light is not a number (a NaN out of a shader, marked magenta)"
    g = im.convert("L").resize((90, 160))
    hist = g.histogram()
    n = sum(hist)
    mean = sum(i * c for i, c in enumerate(hist)) / n
    lo = next(i for i, c in enumerate(hist) if c)
    hi = next(i for i in range(255, -1, -1) if hist[i])
    edge = t < 0.6 or t > duration - 0.6  # the intro and the fade-out may be dark
    if mean < 6 and not edge:
        return "the frame is black"
    if hi - lo < 10 and not edge:
        return "the frame is one flat colour (nothing was drawn)"
    if sum(hist[246:]) > 0.97 * n:
        return "the frame is blown out to white"
    return None


# ── encoding cost ──────────────────────────────────────────────────────────
# A video encoder pays for change, so what moves in a scene — and whether anybody directed it to move — decides the size
# of the file. tools/_cost.py holds the measurement, the model and its calibration; these two functions are sheet.py's
# share: run the estimate on the page that is open anyway, and print it.
def encoding_cost(page, starts, groups, soft3d):
    """
    The encoding-cost estimate of the video open in `page`: per scene the motion between adjacent frames, the bitrate
    x264 would spend on it at record.py's settings, and the share of it that is the texture pass; then the projected
    file size against the delivery budget. → the report (see tools/_cost.py `estimate`), or {"skipped": why}.
    """
    if groups is None:
        groups = 0 if soft3d else -1
    if groups == 0:
        return {"skipped": "a 3D style on the CPU costs seconds per frame — pass --cost 2 to estimate anyway, or let `reely qa` measure the recorded file" if soft3d else "--no-cost"}
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from tools import _cost
    meta = page.evaluate("window.__VIDEO_META__ || {}")
    try:
        return _cost.estimate(page, starts, meta, groups=_cost.GROUPS if groups < 0 else groups, attribute=not soft3d)
    except Exception as e:  # the estimate is advice: when the page cannot be measured, say so and let the layout QA finish
        return {"skipped": "the frames could not be measured", "error": (str(e).strip().splitlines() or [type(e).__name__])[0][:300]}


def print_cost(cost):
    """The estimate as report lines. Findings are warnings (`!`) and notes (`·`): they never fail the check."""
    if not cost:
        return
    if cost.get("error"):
        print(f"encoding cost  not estimated\n  ! cost: {cost['skipped']} — {cost['error']}")
        return
    if cost.get("skipped"):
        print(f"encoding cost  not estimated: {cost['skipped']}")
        return
    from tools import _cost
    for line in _cost.report_lines(cost):
        print(line)


def font(size):
    """A system sans for the labels: Linux, Windows and macOS names in turn, then Pillow's built-in face."""
    for name in ("DejaVuSans-Bold.ttf", "DejaVuSans.ttf", "LiberationSans-Bold.ttf", "arialbd.ttf", "arial.ttf", "segoeui.ttf", "Arial Bold.ttf", "Arial.ttf", "Helvetica.ttc"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size)  # Pillow >= 10.1 scales its built-in face
    except TypeError:
        return ImageFont.load_default()


def main():
    ap = argparse.ArgumentParser(description="Contact sheet + render-time audit for a built Reel video")
    ap.add_argument("html", help="out/<name>/index.html, or a *.scene.js file (built first)")
    ap.add_argument("--times", help="comma-separated timestamps in seconds")
    ap.add_argument("--every", type=float, help="one frame every N seconds instead of the default set")
    ap.add_argument("--cols", type=int, help="thumbnails per row (default: 8 for the default set — two scenes per row — else 6)")
    ap.add_argument("--thumb", type=int, default=270, help="thumbnail width in px")
    ap.add_argument("--bench", type=int, default=6, help="warm frames timed per timestamp")
    ap.add_argument("--no-live", action="store_true", help="skip the half-resolution (live governor) timings")
    ap.add_argument("--out", help="sheet path (default: sheet.latest.png next to the page)")
    ap.add_argument("--full", help="also save full-size PNG stills into this folder")
    ap.add_argument("--no-verify", action="store_true", help="skip the determinism re-check")
    ap.add_argument("--strict", action="store_true", help="exit 1 when any frame is over budget at full resolution")
    ap.add_argument("--no-layout", action="store_true", help="skip the layout checks")
    ap.add_argument("--layout-strict", action="store_true", help="layout warnings fail the run too")
    ap.add_argument("--cost", type=int, metavar="N", help="encoding-cost estimate: runs of three adjacent frames measured per scene (default 7; a 3D style on a CPU: 0)")
    ap.add_argument("--no-cost", dest="cost", action="store_const", const=0, help="skip the encoding-cost estimate")
    ap.add_argument("--chrome", help="path to a Chrome/Chromium binary")
    ap.add_argument("--gpu", action="store_true", help="time frames on the real GPU instead of the deterministic CPU rasteriser")
    ap.add_argument("--stage3d", "--quality", dest="stage3d", choices=["auto", "ultra", "full", "draft", "preview"], default="auto", help="3D styles — see record.py --help (default on a CPU: draft)")
    ap.add_argument("--style", help="(scene file input) override //@style")
    ap.add_argument("--palette", help="(scene file input) override //@palette: a name from palettes.json, key=value pairs, or 'none'")
    ap.add_argument("--aspect", help="(scene file input) override //@aspect: 9:16, 16:9 or 1:1 — the layout QA judges that frame's zones")
    a = ap.parse_args()
    for stream in (sys.stdout, sys.stderr):  # UTF-8 output everywhere: a Windows pipe defaults to a legacy code page
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")

    html = Path(a.html)
    if not html.is_file():
        sys.exit(f"not found: {html} — pass a built index.html or a scene file")
    if html.suffix == ".js":
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import build as builder
        try:
            html = builder.build(html, a.style, palette_override=a.palette, aspect_override=a.aspect)
        except builder.BuildError as e:
            builder.die(e.args[0])
    global W, H
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from tools import aspect as _aspect
    W, H = _aspect.frame_of(html)  # the frame the page draws: 1080×1920, or its //@aspect's
    n_scenes, starts = read_format(html)
    duration = starts[-1]
    lengths = [starts[k + 1] - starts[k] for k in range(n_scenes)]
    even = max(lengths) - min(lengths) < 1e-6
    scene_dur = lengths[0]
    shape = f"{n_scenes} scenes × {scene_dur:.4g} s" if even else f"{n_scenes} scenes, {min(lengths):.3g}–{max(lengths):.3g} s each"
    scene_of = lambda t: max(k for k in range(n_scenes) if t + 1e-9 >= starts[k]) + 1  # noqa: E731
    title_at = lambda L: 1.6 * short_scale(lengths[min(L["scene"], n_scenes - 1)])  # noqa: E731 — when a title has finished appearing (sooner in a short beat)
    default_set = not (a.times or a.every)
    if a.times:
        try:
            times = [float(x) for x in a.times.split(",") if x.strip()]
        except ValueError:
            sys.exit(f"--times must be comma-separated seconds, e.g. 0.5,4,12.3 (got {a.times!r})")
    elif a.every:
        times = [round(i * a.every, 3) for i in range(int(duration / a.every))] if a.every > 0 else []
    else:
        times = default_times(starts, lengths)
    times = [min(max(t, 0.0), duration - 1e-3) for t in times]
    if not times:
        sys.exit(f"no timestamps to check — pass --times 0.5,4,12.3 or --every with a step between 0 and {duration:g} seconds")
    out = Path(a.out) if a.out else html.parent / "sheet.latest.png"
    full = Path(a.full) if a.full else None
    if full:
        full.mkdir(parents=True, exist_ok=True)
    live = not a.no_live and a.bench > 0

    log, rows, thumbs, findings, broken = [], [], [], {}, []
    dense = {}  # scene → the layout items of each sampled frame outside a cut (tools/density.py)
    check_layout = not a.no_layout
    th = round(a.thumb * H / W)
    t0 = time.time()
    with sync_playwright() as p:
        browser = launch(p, a.chrome, a.gpu)
        page = open_player(browser, html, log, a.stage3d)
        title = page.evaluate("(window.__VIDEO_META__ || {}).title || document.title")
        has_camera = page.evaluate("() => !!(window.Reel && Reel.camera && typeof Reel.camera.describe === 'function')")
        camera_at = (lambda t: lambda: page.evaluate(CAMERA_JS, t)) if has_camera else (lambda t: None)  # noqa: E731
        info = page.evaluate(STYLE_JS)
        worlds = page.evaluate(WORLDS_JS)  # living styles: None for a video of one style
        from tools import pacing as _pacing
        try:
            late_items = _pacing.findings(page.evaluate(_pacing.LATE_JS))  # block items that land after 70 % of their scene
        except Exception:  # noqa: BLE001 — a page without blocks.js (a hand-drawn video) has none
            late_items = []
        soft3d = info["gpu"] and not a.gpu  # a WebGL style on the CPU rasteriser: a frame costs seconds, so every one counts
        hashes = {}
        if soft3d:
            a.bench, live = min(a.bench, 1), False
        for t in times:
            if soft3d:
                # One render per sampled frame: it is timed, laid out, photographed and hashed. (Before: a timed render, a
                # warm one, a seek and a layout render — four per frame — and two more for the determinism check.)
                once = page.evaluate(ONCE_JS, t)
                b = {"cold": once["ms"], "warm": once["ms"], "max": once["ms"]}
                hashes[t] = page.evaluate(HASH_NOW_JS)
            else:
                b = page.evaluate(BENCH_JS, [t, a.bench])
                page.evaluate("t => window.seek(t)", t)
            png = page.screenshot(type="png", clip={"x": 0, "y": 0, "width": W, "height": H})
            if full:
                (full / f"t{t:06.2f}.png").write_bytes(png)
            shot = Image.open(io.BytesIO(png)).convert("RGB")
            thumbs.append(shot.resize((a.thumb, th), Image.LANCZOS))
            rows.append({"t": t, **b, "bad": []})
            wrong = frame_finding(shot, t, duration, info["gpu"])
            if wrong:
                broken.append((t, wrong))
                rows[-1]["bad"].append({"x": 0, "y": 0, "w": W, "h": H})
            if check_layout:
                L = page.evaluate(LAYOUT_JS.replace("const L = player.layout(t)", "const L = player.layout(t)" if not soft3d else "const L = Object.assign(player.lastLayout(), {})"), t)
                if worlds:
                    rows[-1]["world"] = L.get("world") or info["id"]
                if L.get("cut") is None or L.get("cut") >= 1:
                    dense.setdefault(L["scene"], []).append(L["items"])
                for key, level, msg, box in world_named(layout_findings(L, t, title_at(L), camera_at(t)), L, worlds, info):
                    f = findings.setdefault((L["scene"], key), {"scene": L["scene"] + 1, "t": t, "local": L["local"], "level": level, "message": msg, "frames": 0, "box": box})
                    f["frames"] += 1
                    if level == "error":
                        rows[-1]["bad"].append(box)
            flag = "  OVER BUDGET" if b["warm"] > BUDGET_MS else ""
            print(f"  t={t:6.2f}s  scene {scene_of(t):2d}  cold {b['cold']:7.1f} ms   warm {b['warm']:6.1f} ms  (max {b['max']:6.1f}){flag}")
        if check_layout:  # more looks per scene that need no thumbnail: its first frame, everything on screen, the last moment
            for t in layout_looks(starts, lengths, soft3d, times):
                L = page.evaluate(LAYOUT_JS, t)
                if L.get("cut") is None or L.get("cut") >= 1:
                    dense.setdefault(L["scene"], []).append(L["items"])
                for key, level, msg, box in world_named(layout_findings(L, t, title_at(L), camera_at(t)), L, worlds, info):
                    f = findings.setdefault((L["scene"], key), {"scene": L["scene"] + 1, "t": t, "local": L["local"], "level": level, "message": msg, "frames": 0, "box": box})
                    f["frames"] += 1
        mismatches = []
        if not a.no_verify and soft3d:  # one frame per scene, rendered again in reverse order, against the hash taken above
            picks = [max((t for t in times if scene_of(t) == s + 1), key=lambda t: -abs(t - (starts[s] + lengths[s] * 0.4)), default=None) for s in range(n_scenes)]
            again = {t: page.evaluate(HASH_JS, t) for t in reversed([t for t in picks if t is not None])}
            mismatches = [t for t in again if again[t] != hashes[t]]
        elif not a.no_verify:  # same frames, two different visiting orders → hashes must agree
            back = {t: page.evaluate(HASH_JS, t) for t in reversed(times)}
            fwd = {t: page.evaluate(HASH_JS, t) for t in times}
            mismatches = [t for t in times if back[t] != fwd[t]]
        cost = encoding_cost(page, starts, a.cost, soft3d)  # after every frame that is shown or hashed, before the stage is resized
        if live:  # last, so resizing the stage cannot touch a frame that was captured or hashed
            page.evaluate(SCALE_JS, LIVE_SCALE)
            for r in rows:
                page.evaluate(BENCH_JS, [r["t"], 1])  # the caches for this size, kept out of the measurement
                r["live"] = page.evaluate(BENCH_JS, [r["t"], a.bench])["warm"]
        try:  # the style's render budget (styles/budgets.json): this machine's speed, by the bench's calibration loop (its own canvas)
            from tools import bench as _bench
            calibration = page.evaluate(_bench.CALIBRATE_JS, 7) if not worlds and (W, H) == (1080, 1920) else None
        except Exception:  # noqa: BLE001 - the budget line is a guide; never the reason a check fails
            _bench, calibration = None, None
        renderer = page.evaluate(RENDERER_JS)  # asked last, so the probe cannot touch a measured frame
        browser.close()

    # ── contact sheet ──────────────────────────────────────────────────────
    cols = max(1, min(a.cols or (8 if default_set else 6), len(thumbs)))
    n_rows = -(-len(thumbs) // cols)
    pad, lab, head = 14, 40, 92
    sheet = Image.new("RGB", (pad + cols * (a.thumb + pad), head + n_rows * (th + lab + pad) + pad), (24, 25, 32))
    d = ImageDraw.Draw(sheet)
    f_big, f_lab = font(30), font(19)
    warm = [r["warm"] for r in rows]
    avg, worst = sum(warm) / len(warm), max(warm)
    over = [r for r in rows if r["warm"] > BUDGET_MS]
    d.text((pad, 16), f"{title}", font=f_big, fill=(245, 245, 250))
    d.text((pad, 56), f"style {info['id']}{' · worlds ' + ', '.join(k for k in worlds['keys'] if k != info['id']) if worlds else ''} · {shape} · {len(rows)} frames · avg {avg:.1f} ms · worst {worst:.1f} ms · budget {BUDGET_MS:.0f} ms"
           + ("" if a.no_verify else f" · deterministic: {'NO' if mismatches else 'yes'}"), font=f_lab, fill=(170, 175, 190))
    for i, (im, r) in enumerate(zip(thumbs, rows)):
        x, y = pad + (i % cols) * (a.thumb + pad), head + (i // cols) * (th + lab + pad)
        sheet.paste(im, (x, y))
        if r["bad"]:  # layout errors, outlined where they are — on a layer of their own: a box that leaves the frame must not run into the next thumbnail
            k, m = a.thumb / W, 4
            layer = Image.new("RGBA", (a.thumb + 2 * m, th + 2 * m), (0, 0, 0, 0))
            dl = ImageDraw.Draw(layer)
            for b in r["bad"]:
                if turned(b):  # a turned box: its own outline, not the bounds around it
                    pts = [(m + px * k, m + py * k) for px, py in quad_of(b)]
                    dl.line(pts + pts[:2], fill=(255, 60, 60, 255), width=3, joint="curve")
                else:
                    dl.rectangle([m + b["x"] * k - 2, m + b["y"] * k - 2, m + (b["x"] + b["w"]) * k + 2, m + (b["y"] + b["h"]) * k + 2], outline=(255, 60, 60, 255), width=3)
            sheet.paste(layer, (x - m, y - m), layer)
        hot = r["warm"] > BUDGET_MS
        d.rectangle([x, y + th, x + a.thumb, y + th + lab], fill=(92, 34, 34) if hot else (38, 40, 52))
        txt = f"{r['warm']:.1f} ms"
        left = f"{r['t']:.2f}s  S{scene_of(r['t'])}" + (f" {r['world']}" if r.get("world") and r["world"] != info["id"] else "")
        room = a.thumb - 24 - d.textlength(txt, font=f_lab)  # a long world name ('watercolor', 'blueprint@arctic') is cut short of the time
        while len(left) > 4 and d.textlength(left, font=f_lab) > room:
            left = left[:-2] + "…"
        d.text((x + 8, y + th + 9), left, font=f_lab, fill=(240, 240, 245))
        d.text((x + a.thumb - 8 - d.textlength(txt, font=f_lab), y + th + 9), txt, font=f_lab, fill=(255, 170, 160) if hot else (150, 220, 170))
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out)

    # ── report ─────────────────────────────────────────────────────────────
    soft = "swiftshader" in renderer.lower() or "llvmpipe" in renderer.lower()
    print(f"\ncontact sheet  {out}  ({sheet.width}×{sheet.height})")
    print(f"format         {shape} = {duration:g} s")
    print(f"render time    avg {avg:.1f} ms · worst {worst:.1f} ms · cold worst {max(r['cold'] for r in rows):.0f} ms · {len(rows) - len(over)} of {len(rows)} frames inside {BUDGET_MS:.0f} ms"
          f"   (full resolution, {W}×{H}: what record.py captures)")
    if live:
        lv = [r["live"] for r in rows]
        print(f"live floor     avg {sum(lv) / len(lv):.1f} ms · worst {max(lv):.1f} ms · {sum(1 for v in lv if v <= BUDGET_MS)} of {len(lv)} frames inside {BUDGET_MS:.0f} ms"
              f"   ({round(W * LIVE_SCALE)}×{round(H * LIVE_SCALE)}: where the live player's governor settles when it cannot hold 60 fps)")
    print(f"               measured on {'the CPU rasteriser' if soft else 'the GPU'}: {renderer}  · {time.time() - t0:.0f}s total")
    if soft:
        print("               " + ("--gpu was requested, but this browser found no usable GPU" if a.gpu else "this is the recording path; pass --gpu to time the same frames on a real GPU"))
    if info["gpu"]:
        print(f"               {info['id']} is a GPU style: " + ("3D stage in draft quality (half resolution) because the renderer is software" if info["tier"] == "draft" else "3D stage at full quality"))
    if info["gpu"] and soft:
        over = []  # a 3D style on a software renderer is not a live player: the budget is for a real GPU (--gpu)
        print(f"  ! render time: {info['id']} is a 3D style drawn on the CPU here — the 16 ms budget applies to a machine with a GPU (--gpu)")
    for r in over:
        print(f"  ⚠ budget: t={r['t']:.2f}s renders in {r['warm']:.1f} ms (> {BUDGET_MS:.0f} ms)" + (f" · {r['live']:.1f} ms at the live floor" if live else ""))
    if not over and not (info["gpu"] and soft):
        print(f"  ✓ every sampled frame is inside the {BUDGET_MS:.0f} ms budget")
    if calibration:
        level, text = _bench.check_line(info["id"], avg, calibration, size=(W, H))
        if level:
            print(f"  {'✓' if level == 'ok' else '!'} style budget: {text}")
    for t, wrong in broken:
        print(f"  ✗ frame: scene {scene_of(t)} · t={t:.2f}s · {wrong}")
    if not broken:
        print("  ✓ frames: no sampled frame is black, flat or blown out")
    if not a.no_verify:
        print("  ✓ deterministic: identical pixels regardless of seek order" if not mismatches else f"  ✗ NOT deterministic at t={mismatches}")
    errors = [m for m in log if m[0] in ("error", "pageerror")]
    for kind, text in log:
        print(f"  {'✗' if kind != 'warning' else '!'} {kind}: {text}")
    if not log:
        print("  ✓ no console errors or warnings")
    print_cost(cost)
    by_world = world_costs(cost, (worlds or {}).get("spans"))
    if by_world and isinstance(cost, dict):
        cost["worlds"] = by_world
        for w in by_world:
            print(f"  world {w['world']:<16} {w['seconds']:5.1f} s · ~{w['kbps']:,.0f} kbit/s · ~{w['sizeMB']:.2f} MB · scene{'s' if len(w['scenes']) > 1 else ''} {', '.join(map(str, w['scenes']))}")
    layout_errors = []
    if check_layout:
        found = sorted(findings.values(), key=lambda f: (f["level"] != "error", f["scene"], f["t"]))
        layout_errors = [f for f in found if f["level"] == "error" or a.layout_strict]
        for f in found:
            print(f"  {'✗' if f in layout_errors else '!'} layout: scene {f['scene']} · t={f['t']:.2f}s ({f['local']:.1f}s into the scene) · {f['message']}"
                  + (f" · in {f['frames']} sampled frames" if f["frames"] > 1 else ""))
        if not found:
            print("  ✓ layout: text fits, nothing collides, contrast is fine, and the app-covered strips are clear")
        elif not layout_errors:
            print(f"  ! layout: {len(found)} warning(s), no error — warnings do not fail the check" + " (in a hand-drawn video without the safe layout every finding is one)")
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        from tools import density as _density
        thin = _density.findings(dense, cost)  # sparse and dead scenes: warnings with a fix, never an error
        for f in thin:
            print(f"  ! {f['kind']}: {f['message']}")
        for f in late_items:  # a warning with a fix, never an error
            print(f"  ! pacing: {f['message']}")
        if dense and not thin:
            print("  ✓ density: no block scene is sparse or dead")
        report = out.parent / "layout.latest.json"
        report.write_text(json.dumps({"video": str(html), "errors": len([f for f in found if f["level"] == "error"]), "findings": found,
                                      "brokenFrames": [{"t": t, "scene": scene_of(t), "message": m} for t, m in broken], "cost": cost, "density": thin, "pacing": late_items}, indent=1, ensure_ascii=False), encoding="utf-8")
        print(f"layout report  {report}  ({len([f for f in found if f['level'] == 'error'])} errors, {len([f for f in found if f['level'] != 'error'])} warnings)")
    sys.exit(1 if errors or mismatches or (a.strict and over) or layout_errors or broken else 0)


if __name__ == "__main__":
    main()
