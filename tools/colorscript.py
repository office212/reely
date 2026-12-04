#!/usr/bin/env python3
"""
colorscript.py — `reely colorscript`: the video's colour script, painted the way a film's is planned: one strip.

    reely colorscript videos/x.scene.js            → out/<name>/colorscript.latest.png + colorscript.latest.json
    reely colorscript videos/x.scene.js --frames 16   sixteen thumbnails along the video (default 12)

The strip, left to right along the video: a thumbnail of the frame at the middle of each of N equal slices; under each
its mean colour and the palette as it is on screen at that moment (the style's six colours, accent, ink and paper, each
through the frame's grade); under all of them the tension curve (modules/tension.js) with the scenes marked and a tick
at every thumbnail. A video without a `colorscript` gets its colour as authored (and the line says so).

The data (colorscript.latest.json): per thumbnail the time, the scene, the tension, the look (temp, sat, contrast, …),
the palette slots before and after the grade, the frame's mean colour, and every label whose grade was held back for
readability at that frame (modules/colorscript.js: the clamp — text that would have dropped under 3 : 1).

Exit codes: 0 painted · 2 cannot run (no such file, the video does not build, the page fails).
"""
import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "the colour script itself: N thumbnails along the video, the palette per moment and the tension curve → out/<name>/colorscript.latest.png (+ .json)"

THUMB_H = 320  # px of each thumbnail in the strip
SLOT_NAMES = ["color 1", "color 2", "color 3", "color 4", "color 5", "color 6", "accent", "ink", "paper"]


# ── pure functions (tests/unit/colorscript_test.py) ────────────────────────
def sample_times(duration, n):
    """The middle of each of n equal slices of the video (seconds, rounded to a frame)."""
    return [round(round((k + 0.5) * duration / n * 24) / 24, 4) for k in range(n)]


def scene_of(t, starts):
    """1-based scene index at global t, from the scenes' start times."""
    return max(i for i, s in enumerate(starts) if s <= t + 1e-9) + 1


def mean_colour(rgb):
    """The mean colour of an RGB(A) numpy image as '#rrggbb'."""
    import numpy as np
    m = np.asarray(rgb)[..., :3].reshape(-1, 3).mean(axis=0)
    return "#" + "".join(f"{int(round(v)):02x}" for v in m)


def clamp_lines(rows):
    """One line per held-back label: when, which text, how far the grade was pulled back and the contrast it keeps."""
    out = []
    for r in rows:
        for c in r.get("clamps") or []:
            what = f"the {c['kind']} “{c['text']}”" if c.get("text") else f"a {c['kind']}"
            out.append(f"{r['t']:.2f} s (scene {r['scene']}): {what} — the grade is held back to {round(c['k'] * 100)} % over it "
                       f"(contrast {c['graded']:.1f} : 1 at full strength → {c['kept']:.1f} : 1; {c['before']:.1f} : 1 as drawn)")
    return out


# ── the picture ────────────────────────────────────────────────────────────
def paint(path, rows, thumbs, curve, starts, duration, title):
    """The strip: thumbnails, mean colour, palette swatches, the tension curve under them."""
    from PIL import Image, ImageDraw, ImageFont
    n = len(rows)
    tw = round(THUMB_H * 1080 / 1920)
    gap, pad, head = 6, 24, 54
    band, sw = 26, max(4, (tw - 8) // 9)
    curve_h = 150
    W = pad * 2 + n * tw + (n - 1) * gap
    H = head + THUMB_H + 8 + band + 6 + sw + 2 * 0 + 14 + curve_h + 46
    im = Image.new("RGB", (W, H), "#121318")
    d = ImageDraw.Draw(im)
    try:
        font = ImageFont.load_default(size=18)
        small = ImageFont.load_default(size=14)
    except TypeError:  # Pillow < 10.1
        font = small = ImageFont.load_default()
    d.text((pad, 16), title, fill="#f0f0f4", font=font)
    y0 = head
    for k, (r, th) in enumerate(zip(rows, thumbs)):
        x = pad + k * (tw + gap)
        im.paste(th.resize((tw, THUMB_H), Image.LANCZOS), (x, y0))
        d.rectangle([x, y0 + THUMB_H + 8, x + tw - 1, y0 + THUMB_H + 8 + band], fill=r["mean"])
        slots = r.get("graded") or []
        for j, c in enumerate(slots):
            sx = x + 4 + j * sw
            d.rectangle([sx, y0 + THUMB_H + 14 + band, sx + sw - 2, y0 + THUMB_H + 14 + band + sw], fill=c)
        if r.get("clamps"):
            d.rectangle([x, y0, x + tw - 1, y0 + THUMB_H - 1], outline="#ff5d5d", width=3)
        d.text((x + 4, y0 + 4), f"{r['t']:.1f}s", fill="#ffffff", font=small, stroke_width=2, stroke_fill="#000000")
    # the tension curve under the strip, on the same time axis as the thumbnails' centres
    cy0 = y0 + THUMB_H + 14 + band + sw + 14
    L, R = pad, W - pad
    X = lambda t: L + (R - L) * (t / duration if duration else 0)  # noqa: E731
    Y = lambda v: cy0 + curve_h * (1 - v)  # noqa: E731
    d.rectangle([L, cy0, R, cy0 + curve_h], fill="#191b22")
    for v in (0.25, 0.5, 0.75):
        d.line([L, Y(v), R, Y(v)], fill="#262935")
    for i, s in enumerate(starts):
        d.line([X(s), cy0, X(s), cy0 + curve_h], fill="#3b3f52")
        d.text((X(s) + 4, cy0 + curve_h + 6), f"S{i + 1}", fill="#8a8fa3", font=small)
    if curve:
        pts = [(X(t), Y(v)) for t, v in curve]
        # the curve coloured by the moment's own mean colour where a thumbnail sits, gold elsewhere
        d.line(pts, fill="#ffd84d", width=4)
    for k, r in enumerate(rows):
        cx = pad + k * (tw + gap) + tw / 2
        tx = X(r["t"])
        d.line([cx, y0 + THUMB_H + 14 + band + sw + 2, tx, cy0], fill="#4a4e60")
        d.ellipse([tx - 5, Y(r["tension"]) - 5, tx + 5, Y(r["tension"]) + 5], fill=r["mean"], outline="#ffffff")
    d.text((L, cy0 + curve_h + 24), "tension" if curve else "no tension curve (0.5)", fill="#8a8fa3", font=small)
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path)
    return path


def run(a):
    import build as builder
    import record
    from playwright.sync_api import sync_playwright
    from tools._harness import Player
    scene = Path(a.scene)
    if not scene.is_file():
        print(f"reely colorscript: no such file {a.scene}", file=sys.stderr)
        return 2
    try:
        html = builder.build(scene, quiet=True)
    except builder.BuildError as e:
        probs = e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
        print("reely colorscript: the video does not build:\n  " + "\n  ".join(probs), file=sys.stderr)
        return 2
    out = Path(a.out) if a.out else Path(html).parent
    out.mkdir(parents=True, exist_ok=True)
    rows, thumbs = [], []
    with sync_playwright() as pw:
        br = record.launch(pw, a.chrome)
        try:
            page, errs = record.open_player(br, html, "auto")
            p = Player(page, errs, html)
            D = p.duration
            starts = [s for s in p.starts if s < D - 1e-6]  # the scenes' starts (the list may end with the end itself)
            times = sample_times(D, a.frames)
            info = p.eval("() => ({ script: !!(Reel.colorscript && Reel.colorscript.active()), spec: Reel._video.colorscript == null ? null : "
                          "(typeof Reel._video.colorscript === 'string' ? Reel._video.colorscript : 'keys'), tension: !!(Reel.tension && Reel.tension.active()) })")
            fine = [round(k * D / 240, 4) for k in range(241)]
            curve = p.eval("ts => ts.map(t => [t, Reel.tension ? Reel.tension.at(t) : 0.5])", fine) if info["tension"] else None
            for t in times:
                p.layout(t)  # draws the frame with the layout QA on: the clamps are measured exactly as `reely check` sees them
                d = p.eval("t => Object.assign(Reel.colorscript ? Reel.colorscript.describe(t) : { tension: 0.5, look: {} }, { clamps: Reel.colorscript ? Reel.colorscript.clamps() : [] })", t)
                px = p.pixels(None)
                th = p.image(None)
                rows.append({"t": t, "scene": scene_of(t, starts), "tension": d.get("tension", 0.5), "look": d.get("look", {}),
                             "base": d.get("base"), "target": d.get("target"), "graded": d.get("graded"), "mean": mean_colour(px),
                             "clamps": d.get("clamps") or []})
                thumbs.append(th)
            if p.errors:
                raise RuntimeError(p.errors[0][:300])
        except RuntimeError as e:
            print(f"reely colorscript: {e}", file=sys.stderr)
            return 2
        finally:
            br.close()
    name = re.sub(r"\.scene$", "", scene.stem)
    label = f"'{info['spec']}'" if info["spec"] and info["spec"] != "keys" else "keys" if info["spec"] else "none (the colour as authored)"
    title = f"{name} · colour script: {label} · {len(rows)} frames over {D:.1f} s"
    png = paint(out / "colorscript.latest.png", rows, thumbs, curve, starts, D, title)
    report = {"scene": str(scene), "duration": D, "script": info["spec"], "slots": SLOT_NAMES, "frames": rows,
              "tension": [[round(t, 3), round(v, 3)] for t, v in curve] if curve else None}
    (out / "colorscript.latest.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(f"colorscript · {scene} · {title.split(' · ', 1)[1]}")
    if not info["script"]:
        print("  ! no colorscript: the strip shows the colour as authored — add `colorscript: 'auto'` (it follows the tension curve) or keys next to `scenes`")
    held = clamp_lines(rows)
    for line in held:
        print(f"  ! readability: {line}")
    if info["script"] and not held:
        print("  ✓ every label of the sampled frames reads under the grade (no clamp needed)")
    print(f"  → {png} · {out / 'colorscript.latest.json'}")
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely colorscript", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scene", help="a scene file")
    ap.add_argument("--frames", type=int, default=12, help="thumbnails along the video (default 12, 2…48)")
    ap.add_argument("--out", help="where colorscript.latest.png and colorscript.latest.json go (default: out/<name>/)")
    ap.add_argument("--chrome", help="the Chromium to use (default: $REELY_CHROME, then record.py's search)")
    a = ap.parse_args(argv)
    if not 2 <= a.frames <= 48:
        print("reely colorscript: --frames is 2…48", file=sys.stderr)
        return 2
    try:
        import build as builder
        builder.console()
    except Exception:  # noqa: BLE001
        pass
    return run(a)


if __name__ == "__main__":
    sys.exit(main())
