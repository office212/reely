"""
The quality gate's probe (styles/realistic.js Reel.real.probe / probeSeries) on the frozen quality fixture: it finds both
eyes of the close-up where they are drawn, it changes no pixel, a series poses without rendering, the stylized cast is
never a person for the grade, and tools/realism.py grades the frames.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from tools import realism  # noqa: E402

TAGS = ("cast",)  # a heavy realistic-character test: CI runs it when the cast's files change, and every night


def run(h):
    p = h.open("tests/quality.scene.js", stage3d="preview")
    t = p.starts[0] + 1.5
    before = p.hash(t)
    pr = p.eval("Reel.real.probe()")
    h.check(pr is not None and pr["scene"] == 0, f"the probe describes the frame just drawn: {pr and pr.get('scene')}")
    sub = pr["subjects"][0]
    h.check(sub["person"] and sub["object"] == "woman", f"the close-up's subject is a person: {sub['object']}")
    eyes = [e for e in sub["eyes"] if e["front"]]
    h.equal(len(eyes), 2, "two front-facing eyes in the close-up")
    io = abs(eyes[0]["x"] - eyes[1]["x"])
    h.check(120 < io < 600 and all(200 < e["x"] < 880 and 500 < e["y"] < 1300 for e in eyes), f"the eyes are where a headshot puts them: {[(round(e['x']), round(e['y'])) for e in eyes]}")
    h.check(all(e.get("pupil") and e.get("local") and e.get("dir") for e in eyes), "each eye carries its pupil, its place in the head and its direction")
    h.check(pr["lens"] == 85 and pr["head"], f"a headshot through the 85 mm lens: {pr['lens']}")
    ser = p.eval("ts => Reel.real.probeSeries(ts)", [0.0, 1.0, 2.0, 3.6, 7.2])
    h.equal(len(ser), 5, "probeSeries answers each time")
    h.check(all(s["subjects"][0]["face"] is not None for s in ser), "the series reads the face rig (the lids)")
    h.check(len({round(s["subjects"][0]["eyes"][0]["x"], 2) for s in ser}) > 1, "the head moves through the series")
    h.equal(p.hash(t), before, "the frame drawn again after the probe and a series is the same frame")
    # the eyes are where the pixels say: the iris is darker than the skin around it
    px = p.luma(t)
    for e in eyes:
        x, y, r = int(e["x"]), int(e["y"]), int(e["r"])
        inner, ring = float(px[y - r // 4:y + r // 4, x - r // 4:x + r // 4].mean()), float(px[y + int(1.6 * r):y + int(2.0 * r), x - r // 2:x + r // 2].mean())
        h.check(inner < ring, f"the eye at ({x}, {y}) is darker than the cheek below it ({inner:.0f} vs {ring:.0f})")
    g = realism.grade_player(p, [t])
    f = g["frames"][0]
    h.check(f["size"] == "close" and f["grade"] is not None and 0 <= f["grade"] <= 100, f"the close-up is graded: {f['text']}")
    h.check({"lens", "focus", "modeling", "catchlight", "skin", "blinks", "saccades"} <= set(f["parts"]), f"every close-up part is there: {sorted(f['parts'])}")
    h.check(f["parts"]["lens"]["score"] == 1 and f["parts"]["focus"]["score"] >= 0.9, "an 85 mm lens focused on the near eye")
    # the stylized cast stays stylized: never a person for the grade
    s = h.open("tests/stylized.scene.js", stage3d="preview")
    s.pixels(s.starts[6] + 1.0)
    sp = s.eval("Reel.real.probe()")
    h.check(all(x["stylized"] and not x["person"] for x in sp["subjects"]), f"a stylized cast member is not graded: {[(x['object'], x['stylized'], x['person']) for x in sp['subjects']]}")
