#!/usr/bin/env python3
"""
poster.py — `reely poster x.scene.js`: the most striking frame of a video as its poster, and a thumbnail for a grid.

    reely poster videos/ice.scene.js                  the frame is chosen → out/<name>/poster.png (1080×1920) + thumb.png (540×960)
    reely poster videos/ice.scene.js --at 3:@ice      that frame instead (seconds, or a time spec as `reely preview --at` takes)
    reely poster videos/ice.scene.js --per-scene 8    more candidates per scene (default 5)
    reely render videos/ice.scene.js --poster         …and record.py sets poster.png as the mp4's cover art

How the frame is chosen: candidates at 35 … 95 % of every scene are drawn through the layout QA (player.layout(t): what is
on screen, and whether a cut is in flight) and scored 0…100:

    title     30   a title is on screen (a poster without its headline says nothing)
    figure    30   the largest figure or actor, by area: full marks at an eighth of the frame
    contrast  30   how clearly the frame holds the eye — tools/eyetrace.py's saliency (its top decile's share), half and half with the spread of
                   luminance and the mean local contrast of a 135×240 copy
    clean     10   no caption chip on it
A frame inside a cut (a transition in flight) or flat (one colour) scores 0. Ties go to the earlier frame.

The thumbnail is a 9:16 crop around the picture, scaled to 540×960, with the title strip cut from the poster laid over its
top at full width: enlarged for a grid view, drawn by the style itself (no font is substituted).
"""
import argparse
import io
import json
import math
import sys
from pathlib import Path

HELP = "the most striking frame as out/<name>/poster.png (1080×1920) and thumb.png (540×960, title enlarged); `reely render --poster` sets it as cover art"

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

W, H = 1080, 1920
SMALL = (135, 240)
FRACTIONS = (0.35, 0.5, 0.65, 0.8, 0.95)
WEIGHTS = {"title": 30, "figure": 30, "contrast": 30, "clean": 10}
FIGURE_FULL = 1 / 8  # the share of the frame a figure fills for full marks
THUMB = (540, 960)


class PosterError(Exception):
    pass


# ══════════════════════════ pure parts (tests/unit/poster_test.py) ═════════
def clip_area(m, w=W, h=H):
    x0, y0 = max(0.0, m["x"]), max(0.0, m["y"])
    x1, y1 = min(float(w), m["x"] + m["w"]), min(float(h), m["y"] + m["h"])
    return max(0.0, x1 - x0) * max(0.0, y1 - y0)


def contrast_of(lum):
    """0…1 from a luminance array (0…1): half the spread (std / 0.25), half the mean local contrast (mean |gradient| / 0.06)."""
    import numpy as np
    a = np.asarray(lum, dtype=np.float64)
    if a.size == 0:
        return 0.0
    spread = min(1.0, float(a.std()) / 0.25)
    gx = np.abs(np.diff(a, axis=1)).mean() if a.shape[1] > 1 else 0.0
    gy = np.abs(np.diff(a, axis=0)).mean() if a.shape[0] > 1 else 0.0
    local = min(1.0, float(gx + gy) / 2 / 0.06)
    return 0.5 * spread + 0.5 * local


def score_frame(marks, cut=None, contrast=0.0, flat=False):
    """
    One candidate's score → (0…100, parts). `marks`: the layout QA's items [{ kind, x, y, w, h }] in frame coordinates;
    `cut`: how far the cut into the scene has revealed it (None outside a cut); `contrast` 0…1 (contrast_of or a saliency).
    """
    if cut is not None and cut < 1:
        return 0.0, {"why": "a transition is in flight"}
    if flat:
        return 0.0, {"why": "a flat frame"}
    title = any(m.get("kind") == "title" and clip_area(m) > 0 for m in marks)
    figs = [clip_area(m) for m in marks if m.get("kind") in ("figure", "actor")]
    big = max(figs) / (W * H) if figs else 0.0
    fig = min(1.0, math.sqrt(big / FIGURE_FULL)) if big > 0 else 0.0
    caption = any(m.get("kind") == "caption" for m in marks)
    parts = {"title": WEIGHTS["title"] * (1.0 if title else 0.0), "figure": WEIGHTS["figure"] * fig,
             "contrast": WEIGHTS["contrast"] * max(0.0, min(1.0, contrast)), "clean": 0.0 if caption else WEIGHTS["clean"]}
    return round(sum(parts.values()), 3), {k: round(v, 2) for k, v in parts.items()}


def best(cands):
    """The best candidate: the highest score, then the earliest time."""
    if not cands:
        return None
    return sorted(cands, key=lambda c: (-c["score"], c["t"]))[0]


def candidate_times(starts, fractions=FRACTIONS):
    """Seconds at each fraction of every scene (starts: the scene boundaries, the video's end last)."""
    out = []
    for a, b in zip(starts, starts[1:]):
        for f in fractions:
            out.append(round(min(b - 1 / 48, a + (b - a) * f), 3))
    return out


def union(boxes):
    if not boxes:
        return None
    x0 = min(b["x"] for b in boxes)
    y0 = min(b["y"] for b in boxes)
    x1 = max(b["x"] + b["w"] for b in boxes)
    y1 = max(b["y"] + b["h"] for b in boxes)
    return {"x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0}


def thumb_layout(marks, size=THUMB):
    """
    Where the thumbnail comes from: { title: (x0, y0, x1, y1) of the poster or None, crop: (x0, y0, x1, y1) — a 9:16
    window — and paste: (x, y, w, h) of the title strip on the thumbnail }. Pure: tests/unit/poster_test.py.
    """
    tw, th = size
    t = union([m for m in marks if m.get("kind") == "title"])
    title = None
    top = 200.0
    if t:
        pad = 22
        title = (max(0, int(t["x"] - pad)), max(0, int(t["y"] - pad)), min(W, int(math.ceil(t["x"] + t["w"] + pad))), min(H, int(math.ceil(t["y"] + t["h"] + pad))))
        top = title[3]
    figs = [m for m in marks if m.get("kind") in ("figure", "actor")]
    f = max(figs, key=clip_area) if figs else None
    cx = (f["x"] + f["w"] / 2) if f else W / 2
    # the picture: from under the title to the bottom of the safe zone, widened to 9:16 around the figure
    y0, y1 = max(0.0, top + 8), 1520.0
    ch = max(960.0, y1 - y0)
    cw = ch * tw / th
    if cw > W:
        cw, ch = float(W), W * th / tw
    y0 = max(0.0, min(H - ch, y0 if y1 - y0 >= 960 else (y0 + y1) / 2 - ch / 2))
    x0 = max(0.0, min(W - cw, cx - cw / 2))
    crop = (int(round(x0)), int(round(y0)), int(round(x0 + cw)), int(round(y0 + ch)))
    paste = None
    if title:  # as wide as the thumbnail allows (10 px margins), at most 30 % of its height; centred
        w, h = title[2] - title[0], title[3] - title[1]
        s = min((tw - 20) / w, 0.3 * th / h)
        sw, sh = int(round(w * s)), int(round(h * s))
        paste = ((tw - sw) // 2, 12, sw, sh)
    return {"title": title, "crop": crop, "paste": paste}


def make_thumb(img, marks, size=THUMB):
    """The thumbnail (a PIL image) from the poster and the marks of its frame. Another aspect than 9:16: the frame at half size."""
    from PIL import Image, ImageDraw, ImageFilter
    if img.size != (W, H) or (W, H) != (1080, 1920):
        return img.resize((img.size[0] // 2, img.size[1] // 2), Image.LANCZOS).convert("RGB")
    lay = thumb_layout(marks, size)
    tw, th = size
    out = img.crop(lay["crop"]).resize(size, Image.LANCZOS)
    if lay["title"]:
        x, y, sw, sh = lay["paste"]
        strip = img.crop(lay["title"]).resize((sw, sh), Image.LANCZOS)
        shadow = Image.new("L", (tw, th), 0)
        ImageDraw.Draw(shadow).rounded_rectangle((x - 2, y + 4, x + sw + 2, y + sh + 8), 18, fill=150)
        shadow = shadow.filter(ImageFilter.GaussianBlur(8))
        out = Image.composite(Image.new("RGB", size, (0, 0, 0)), out.convert("RGB"), shadow)
        mask = Image.new("L", (sw, sh), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, sw - 1, sh - 1), 16, fill=255)
        out.paste(strip.convert("RGB"), (x, y), mask)
    return out.convert("RGB")


# ══════════════════════════ the browser part ═══════════════════════════════
PROBE_JS = """([t, sw, sh]) => {
  const L = player.layout(t), c = document.getElementById('rl-stage');
  const s = document.createElement('canvas'); s.width = sw; s.height = sh;
  const g = s.getContext('2d'); g.drawImage(c, 0, 0, s.width, s.height);
  const d = g.getImageData(0, 0, s.width, s.height).data, lum = new Array(s.width * s.height);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) lum[j] = Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
  return { scene: L.scene, local: L.local, cut: L.cut == null ? null : L.cut,
    items: L.items.map(it => ({ kind: it.kind, x: it.x, y: it.y, w: it.w, h: it.h, text: it.text || null })), lum };
}"""


def saliency_contrast(lum, items=()):
    """
    0…1: how clearly the frame holds the eye — tools/eyetrace.py's saliency map (the marks as blobs weighted by kind and
    scaled by the image's contrast in their box, the image's own saliency, the centre bias) on its 24-px grid, read as
    the share of the map's mass in its top decile (one strong focus ≈ 1, a frame where everything competes ≈ 0), averaged
    with the frame's plain contrast so text on a flat field still counts. Without numpy's eyetrace: contrast_of alone.
    """
    try:
        import numpy as np
        from tools import eyetrace as E
        a = np.asarray(lum, dtype=np.float64)
        ys = (np.arange(E.GH) + 0.5) * a.shape[0] / E.GH
        xs = (np.arange(E.GW) + 0.5) * a.shape[1] / E.GW
        grid = a[np.clip(ys.astype(int), 0, a.shape[0] - 1)][:, np.clip(xs.astype(int), 0, a.shape[1] - 1)]
        img = E.image_map(np.repeat((grid * 255.0)[..., None], 3, axis=2))
        marks = []
        for it in items:
            x, y, w, h = E.focus_box(it)
            if w > 0 and h > 0:
                marks.append({"cx": x + w / 2, "cy": y + h / 2, "w": w, "h": h, "weight": E.KIND_WEIGHT.get(it.get("kind"), E.OTHER_WEIGHT)})
        sal = E.saliency(marks, img)
        total = float(sal.sum())
        if total > 1e-9:
            top = np.sort(sal.ravel())[::-1][: max(1, sal.size // 10)]
            focus = min(1.0, max(0.0, (float(top.sum()) / total - 0.1) / 0.5))
            return round(0.5 * focus + 0.5 * contrast_of(lum), 4), "eyetrace"
    except ImportError:
        pass
    return contrast_of(lum), "contrast"


def poster(scene, at=None, per_scene=None, chrome=None, out=None, say=print, aspect=None):
    """Choose (or take `at`) the frame, write poster.png and thumb.png → a report (also poster.latest.json). `aspect`: the
    same scene file in another frame (16:9, 1:1 — its build folder out/<name>-16x9/); the poster is then that frame."""
    global W, H
    import numpy as np
    from PIL import Image
    import build as builder
    import record
    import sheet
    scene = Path(scene)
    if not scene.is_file():
        raise PosterError(f"no such file {scene}")
    try:
        html = Path(builder.build(scene, quiet=True, aspect_override=aspect)) if scene.suffix == ".js" else scene.resolve()
    except builder.BuildError as e:
        raise PosterError("the video does not build:\n  " + "\n  ".join(e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]))
    n, starts = record.read_format(html)
    W, H = record.frame_of(html)  # 1080×1920, or the frame of the page's //@aspect
    small = SMALL if (W, H) == (1080, 1920) else (round(W / 8), round(H / 8))
    outdir = Path(out) if out else html.parent
    outdir.mkdir(parents=True, exist_ok=True)
    fr = FRACTIONS if not per_scene else tuple(0.3 + 0.65 * i / max(1, per_scene - 1) for i in range(per_scene))
    from playwright.sync_api import sync_playwright
    log = []
    with sync_playwright() as p:
        browser = sheet.launch(p, chrome)
        page = sheet.open_player(browser, html, log)
        if at is not None:
            try:
                times = [float(at)]
            except ValueError:
                t = page.evaluate("s => Reel.timeAt(s)", at) if page.evaluate("() => typeof Reel.timeAt === 'function'") else None
                if t is None:
                    raise PosterError(f"--at {at!r}: give seconds, or a time spec such as 3:@word or 2:1.5")
                times = [float(t)]
        else:
            times = candidate_times(starts, fr)
        cands = []
        for t in times:
            r = page.evaluate(PROBE_JS, [t, small[0], small[1]])
            lum = np.asarray(r["lum"], dtype=np.float64).reshape(small[1], small[0]) / 255.0
            # the eye's saliency (tools/eyetrace.py) is a model of the 9:16 frame: another aspect is judged on its contrast
            con, how = saliency_contrast(lum, r["items"]) if small == SMALL else (contrast_of(lum), "contrast")
            s, parts = score_frame(r["items"], r["cut"], con, flat=float(lum.std()) < 0.01)
            cands.append({"t": t, "scene": r["scene"] + 1, "local": r["local"], "score": s, "parts": parts, "saliency": how,
                          "marks": [m for m in r["items"] if m["kind"] in ("title", "figure", "actor", "caption", "text")]})
        pick = best(cands) if at is None else cands[0]
        page.evaluate("async t => { await window.seek(t); }", pick["t"])
        png = page.screenshot(type="png", clip={"x": 0, "y": 0, "width": W, "height": H})
        browser.close()
    img = Image.open(io.BytesIO(png)).convert("RGB")
    if img.size != (W, H):
        img = img.resize((W, H), Image.LANCZOS)
    ppath, tpath = outdir / "poster.png", outdir / "thumb.png"
    img.save(ppath)
    make_thumb(img, pick["marks"]).save(tpath)
    rep = {"format": "reely-poster/1", "scene": str(scene), "size": [W, H], "t": pick["t"], "sceneNo": pick["scene"], "local": pick["local"], "score": pick["score"],
           "parts": pick["parts"], "poster": str(ppath), "thumb": str(tpath),
           "candidates": [{k: c[k] for k in ("t", "scene", "score", "parts")} for c in cands]}
    (outdir / "poster.latest.json").write_text(json.dumps(rep, indent=1, ensure_ascii=False), encoding="utf-8")
    for kind, text in log:
        if kind == "pageerror" or kind == "error":
            say(f"  ✗ {text}")
    return rep


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely poster", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scene", help="a scene file (or a built index.html)")
    ap.add_argument("--at", help="this frame: seconds on the video's timeline, or a time spec ('3:@word', '2:1.5', '@end-1')")
    ap.add_argument("--per-scene", type=int, help=f"candidates per scene (default {len(FRACTIONS)})")
    ap.add_argument("--out", help="the folder for poster.png and thumb.png (default out/<name>/)")
    ap.add_argument("--aspect", help="the frame: 9:16 (default), 16:9 or 1:1 — overrides //@aspect (out/<name>-16x9/)")
    ap.add_argument("--chrome")
    a = ap.parse_args(argv)
    try:
        import build as builder
        builder.console()
    except Exception:  # noqa: BLE001
        pass
    try:
        rep = poster(a.scene, a.at, a.per_scene, a.chrome, a.out, aspect=a.aspect)
    except PosterError as e:
        print(f"reely poster: {e}", file=sys.stderr)
        return 2
    p = rep["parts"]
    print(f"✓ {rep['poster']}  ·  scene {rep['sceneNo']} at {rep['local']:.2f} s (t = {rep['t']:.2f} s) · score {rep['score']:.0f}/100 "
          + ("(" + " · ".join(f"{k} {v:g}" for k, v in p.items() if k != "why") + ")" if "why" not in p else f"({p['why']})"))
    print(f"✓ {rep['thumb']}  ·  {'540×960, the title enlarged' if rep.get('size', [1080, 1920]) == [1080, 1920] else 'the frame at half size'} · {len(rep['candidates'])} frame(s) looked at")
    return 0


if __name__ == "__main__":
    sys.exit(main())
