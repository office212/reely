"""The frame fill (tools/framefill.py) on tests/fill.scene.js: neon's sky reaches the captions (its floor lies under them),
`vivid` under //@palette electric is a dusk (not olive), the kinetic accent is legible on it, a vertical flow of short
steps is centred, the zoom's source and the counter's icon are heroes — and in watercolor the hexagon's sides are
straight (the brush keeps a polygon's sides and softens only its corners)."""
import numpy as np

import sheet
from tools import framefill


def run(h):
    p = h.open("tests/fill.scene.js")
    rep = framefill.measure(p)
    sc = rep["scenes"]
    h.check(all(s is not None for s in sc), f"every scene measured: {sc}")
    if not all(sc):
        return
    h.check(rep["video"]["fill"] >= 0.85, f"the video fills its frame: {rep['video']}")
    # the flow's column (its nodes and its widest label) is centred across the stage, not hugging the left
    items = [it for it in p.layout(p.starts[1] + 3.0)["items"] if it.get("block") == "flow" and it["kind"] in ("figure", "text")]
    x0, x1 = min(it["x"] for it in items), max(it["x"] + it["w"] for it in items)
    h.check(abs((x0 + x1) / 2 - 540) <= 40, f"the flow's steps are centred across the stage: {round(x0)} … {round(x1)}")
    for i in range(len(sc)):
        h.check(sc[i]["low"] >= 0.3, f"scene {i + 1}: the picture carries the band's lower half (neon's sky to the captions): low {sc[i]['low']}")
    # neon's floor: the horizon under the caption chip — the sky is above y 1500, the grid floor below 1530
    px = p.pixels(p.starts[1] + 2.5).astype(float)
    floor = px[1560:1900, :, :3]
    h.check(floor.std() > 4, f"the grid floor lies under the captions (its lines below y 1530): spread {floor.std():.1f}")
    # vivid × electric: the sky of scene 1 is a dusk — red over green, never olive
    v = p.pixels(p.starts[0] + 3.0).astype(float)[700:1300, 20:120, :3].mean(axis=(0, 1))
    h.check(v[0] >= v[1], f"the vivid sky under electric is not olive: mean rgb {np.round(v, 1).tolist()}")
    # the kinetic accent (and every word) reads on that sky: the layout QA's contrast finds nothing in scene 1
    bad = []
    for t in (p.starts[0] + 2.0, p.starts[0] + 3.2, p.starts[1] - 0.8):
        L = p.eval(sheet.LAYOUT_JS, t)
        bad += [m for key, level, m, _ in sheet.layout_findings(L, t) if key[0] == "contrast"]
    h.check(not bad, "the kinetic words read on the vivid sky:\n    " + "\n    ".join(bad[:4]))
    # the zoom's source and the counter's icon: heroes, not thumbnails
    figs = lambda t, blk: [it for it in p.layout(t)["items"] if it["kind"] == "figure" and it.get("block") == blk]  # noqa: E731
    src = min(figs(p.starts[2] + 3.5, "zoom"), key=lambda it: it["w"] * it["h"])
    h.check(src["w"] >= 250, f"the zoom's source is a hero: {round(src['w'])} px")
    icon = figs(p.starts[3] + 3.5, "counter")
    h.check(icon and icon[0]["w"] >= 240, f"the counter's icon is a hero: {[round(i['w']) for i in icon]}")
    p.strip([p.starts[i] + 3.2 for i in range(5)], h.out("fill-neon.png"))
    p.close()
    # watercolor: the hexagon's sides are straight lines (sample the ink along the top-right side's chord)
    w = h.open("tests/fill.scene.js", style="watercolor")
    t = w.starts[4] + 3.5
    hexa = [it for it in w.layout(t)["items"] if it["kind"] == "figure" and it.get("block") == "figure"][0]
    x0, y0, s = hexa["x"], hexa["y"], hexa["w"]
    lum = w.luma(t)
    # the side from the corner (50, 10) to (85, 30) of the object's 100-box: its middle must be ink; a lumpy loop bulges off it
    mid = (x0 + s * 0.675, y0 + s * 0.20)
    patch = lum[int(mid[1]) - 6:int(mid[1]) + 7, int(mid[0]) - 6:int(mid[0]) + 7]
    ring = lum[int(mid[1]) - 40:int(mid[1]) + 41, int(mid[0]) - 40:int(mid[0]) + 41]
    h.check(patch.mean() < ring.mean() - 8, f"the hexagon's side runs through its chord's middle (ink {patch.mean():.0f} against {ring.mean():.0f} around it)")
    w.strip([w.starts[4] + 3.5], h.out("fill-watercolor-hexagon.png"))
