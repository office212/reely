"""No ghost caption chip, on real pixels (engine.js drawCaptions / drawBigCaption; sheet.py's ghost check).

Batch 4's videos showed the chip fading through an empty plate between phrases: the dark plate stayed visible while its
white words vanished into a light picture. Now a chip is drawn in full or not at all. tests/captions.scene.js in five
styles and tests/captions_plate.scene.js (one word at a time on a plate, a kinetic scene that keeps its captions) are
swept frame by frame (1/24 s) around every phrase change and every exit: wherever a chip is reported, the layout QA's own
frame measure (sheet.LAYOUT_JS: the chip's pixels from darkest to lightest) reads 3 : 1 or more and layout_findings has
no ghost. A chip painted at a quarter of its opacity is found
by the same measure (the check works on pixels, not only on the engine's account).
"""
import numpy as np

import sheet

STYLES = ["flat", "origami", "halftone", "watercolor", "neon"]


def frames_near(p, step=1 / 24):
    """Times around every phrase change and every exit of the captions: on the video's own frame grid."""
    ws = p.eval("n => { const out = []; for (let i = 0; i < n; i++) { const S = Reel.internals.scene(i);"
                " for (const w of S.words) out.push([S.start + w.t0, S.start + w.t1]); } return out; }", len(p.starts) - 1)
    marks = set()
    for k, (t0, t1) in enumerate(ws):
        nxt = ws[k + 1][0] if k + 1 < len(ws) else None
        if nxt is None or nxt - t1 > 0.15:
            marks.add(t1)
            if nxt is not None:
                marks.add(nxt)
    ts = set()
    for m in marks:
        for n in range(-4, 9):
            ts.add(round(round((m + n * step) / step) * step, 4))
    return sorted(t for t in ts if 0 <= t < p.duration)


def sweep(h, p, label):
    ghosts, low, seen = [], [], 0
    for t in frames_near(p):
        L = p.eval(sheet.LAYOUT_JS, t)
        caps = [it for it in L["items"] if it["kind"] == "caption"]
        found = [m for k, lv, m, _ in sheet.layout_findings(L, t) if k[0] == "ghost"]
        ghosts += [f"{t:.3f}: {m}" for m in found]
        for c in caps:
            seen += 1
            if c.get("contrast") is not None and c["contrast"] < 3:
                low.append(f"{t:.3f} “{c['text']}”: {c['contrast']} : 1")
    h.check(seen > 20, f"{label}: chips were on the frames swept ({seen})")
    h.check(not ghosts, f"{label}: no ghost chip — " + "; ".join(ghosts[:4]))
    h.check(not low, f"{label}: every chip on screen spans 3 : 1 on its pixels — " + "; ".join(low[:4]))


def run(h):
    for style in STYLES:
        p = h.open("tests/captions.scene.js", style=style)
        sweep(h, p, style)
        p.close()

    p = h.open("tests/captions_plate.scene.js")
    sweep(h, p, "one word at a time on a plate")
    # a ghost made on purpose: the chip painted at a quarter of its opacity over the light first scene is found on pixels
    t = 5.62  # the chip of scene 1 has gone; the ghost is the words of 2.6 s on the light picture's caption line
    box = p.eval("""t => { window.seek(t); const c = document.getElementById('rl-stage'), ctx = c.getContext('2d'), k = c.width / player.width;
      const S = Reel.internals.scene(0), words = S.words.map(w => ({ w: w.w, t0: S.start + w.t0, t1: S.start + w.t1 }));
      ctx.save(); ctx.setTransform(k, 0, 0, k, 0, 0); ctx.globalAlpha = 0.25;
      const b = Reel.type.captions(ctx, words, 2.6, { highlight: '#ffd84d', chip: 'rgba(31,35,64,.92)', bottom: Reel.ZONES.captions.y + Reel.ZONES.captions.h - 5 });
      ctx.restore(); return { x: b.x, y: b.y, w: b.w, h: b.h, text: b.text }; }""", t)
    px = p.pixels(None)[..., :3].astype(np.float64) / 255
    lin = np.where(px <= 0.03928, px / 12.92, ((px + 0.055) / 1.055) ** 2.4)
    lum = 0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2]
    x0, y0 = int(box["x"]), int(box["y"])
    region = np.sort(lum[y0:y0 + int(box["h"]), x0:x0 + int(box["w"])].ravel())
    spread = (region[int(len(region) * 0.97)] + 0.05) / (region[int(len(region) * 0.03)] + 0.05)
    item = dict(box, kind="caption", scene=0, alpha=1, contrast=round(float(spread), 2))
    L = {"scene": 0, "local": t, "safe": True, "zones": {"safe": {"x": 40, "y": 200, "w": 1000, "h": 1320}, "right": {"x": 960, "y": 1000}, "frame": {"x": 0, "y": 0, "w": 1080, "h": 1920}}, "items": [item], "cut": None}
    got = [m for k, lv, m, _ in sheet.layout_findings(L, t) if k[0] == "ghost"]
    h.check(not [it for it in p.layout(t)["items"] if it["kind"] == "caption"], f"no chip of its own at {t} s")
    h.check(spread < 3 and got, f"a chip painted at 25 % over a light picture is a ghost on its pixels ({spread:.2f} : 1): {got}")
    from PIL import Image
    Image.fromarray((px[y0 - 40:y0 + int(box["h"]) + 40] * 255).astype(np.uint8)).save(h.out("captions-ghost-made.png"))
    p.close()
