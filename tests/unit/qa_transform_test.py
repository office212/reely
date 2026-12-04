#!/usr/bin/env python3
"""
qa_transform_test.py — how sheet.py judges boxes that a canvas transform moved, turned, scaled or flipped.

The engine reports every box with the quad it lands on (tests/unit/qa_transform.test.js); this file tests the judge:
quad against quad (the separating-axis test and the clipped overlap), and layout_findings on hand-made frames — a
slanted label is not "overlapping" its neighbour because their bounds do, type that a transform shrank is small, fitting
stays in the text's own space, mirrored text is an error. Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))
import sheet  # noqa: E402

FAILED = []


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


def near(got, want, tol, what):
    check(got is not None and abs(got - want) <= tol, f"{what}: {got} — expected {want} ± {tol}")


ZONES = {"frame": {"x": 0, "y": 0, "w": 1080, "h": 1920}, "safe": {"x": 40, "y": 200, "w": 1000, "h": 1320}, "right": {"x": 960, "y": 1000, "w": 120, "h": 520}}


def placed(kind, cx, cy, w, h, rot=0.0, sx=1.0, sy=1.0, **more):
    """A report as the engine makes it: a w × h box drawn centred on the origin, under translate(cx, cy) · rotate(rot) · scale(sx, sy)."""
    co, si = math.cos(rot), math.sin(rot)
    quad = [[round(cx + co * sx * x - si * sy * y, 2), round(cy + si * sx * x + co * sy * y, 2)] for x, y in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))]
    xs, ys = [p[0] for p in quad], [p[1] for p in quad]
    it = {"kind": kind, "scene": 0, "x": min(xs), "y": min(ys), "w": round(max(xs) - min(xs), 2), "h": round(max(ys) - min(ys), 2), "quad": quad, "rot": rot, "sx": sx, "sy": sy,
          "own": {"x": -w / 2, "y": -h / 2, "w": w, "h": h}}
    if kind == "text":
        it.update({"text": "label", "size": 56, "color": "#ffffff", "plate": False, "settled": True, "overflow": False, "box": None, "block": None})
    it.update(more)
    return it


def plain(kind, x, y, w, h, **more):
    """A report as the engine made it before it knew about transforms: a rectangle and nothing else."""
    it = {"kind": kind, "scene": 0, "x": x, "y": y, "w": w, "h": h}
    if kind == "text":
        it.update({"text": "label", "size": 56, "color": "#ffffff", "plate": False, "settled": True, "overflow": False, "box": None, "block": None})
    it.update(more)
    return it


def findings(items, safe=True, local=2.0):
    return sheet.layout_findings({"scene": 0, "local": local, "safe": safe, "zones": ZONES, "items": items}, local)


def keys(items, **kw):
    return sorted({f[0][0] for f in findings(items, **kw)})


def rect(x, y, w, h):
    return [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]


# ── quad against quad ─────────────────────────────────────────────────────
# two upright rectangles: the separating-axis depth is min(overlap width, overlap height)
near(sheet.reach(rect(0, 0, 100, 50), rect(80, 30, 100, 50)), 20, 1e-9, "reach of two rectangles that overlap by 20 × 20")
near(sheet.reach(rect(0, 0, 100, 50), rect(60, 45, 100, 50)), 5, 1e-9, "reach of two rectangles that overlap by 40 × 5")
check(sheet.reach(rect(0, 0, 100, 50), rect(130, 0, 100, 50)) < 0, "two rectangles 30 px apart are not apart for reach()")
near(sheet.reach(rect(0, 0, 100, 50), rect(100, 0, 100, 50)), 0, 1e-9, "reach of two rectangles that touch")

# a diamond in the bounds-corner of a square: the bounds overlap, the shapes do not
diamond = [(150, 100), (200, 150), (150, 200), (100, 150)]  # bounds 100…200
square = rect(0, 0, 112, 112)  # reaches 12 px into the diamond's bounds on both axes
check(sheet.reach(square, diamond) < 0, f"a square in the empty corner of a diamond's bounds counts as overlapping (reach {sheet.reach(square, diamond):.2f})")
check(sheet.clip(square, diamond) == [], "clip() of a square and a diamond that do not touch is not empty")
# grow the square by 30 px: now they do overlap, and the shared area is a small triangle at the square's corner
square2 = rect(0, 0, 142, 142)
near(sheet.reach(square2, diamond), (142 + 142 - 250) / math.sqrt(2), 1e-6, "reach of a square whose corner is 24 px (along the diagonal) inside a diamond")
tri = sheet.clip(square2, diamond)
check(len(tri) == 3, f"the shared area of the square and the diamond should be a triangle, got {tri}")
area = abs(sum(tri[i][0] * tri[(i + 1) % len(tri)][1] - tri[(i + 1) % len(tri)][0] * tri[i][1] for i in range(len(tri)))) / 2 if tri else 0
near(area, 34 * 34 / 2, 1e-6, "area of that triangle")  # legs of 34 px along both edges of the square's corner
# clip() must not care which way round either polygon is listed (a mirrored box lists its corners backwards)
for a, b, what in ((square2[::-1], diamond, "subject reversed"), (square2, diamond[::-1], "clipper reversed"), (diamond, square2, "swapped")):
    c = sheet.clip(a, b)
    ar = abs(sum(c[i][0] * c[(i + 1) % len(c)][1] - c[(i + 1) % len(c)][0] * c[i][1] for i in range(len(c)))) / 2 if c else 0
    near(ar, area, 1e-6, f"clip() area with {what}")
# one box wholly inside another: the shared area is the inner box
inner = sheet.clip(rect(40, 40, 20, 10), rect(0, 0, 100, 100))
near(max(p[0] for p in inner) - min(p[0] for p in inner), 20, 1e-9, "clip() of a box inside a box: width")

# turned(): a quarter turn is still upright; a slant or a skew is not; a plain rectangle (no quad) never is
check(not sheet.turned(plain("text", 0, 0, 10, 10)), "a report without a quad is turned")
check(not sheet.turned(placed("text", 500, 500, 300, 60)), "an unrotated quad is turned")
check(not sheet.turned(placed("text", 500, 500, 300, 60, rot=math.pi / 2)), "a quarter turn is turned (its bounds are itself)")
check(not sheet.turned(placed("text", 500, 500, 300, 60, rot=math.pi, sx=-1)), "a half turn with a flip is turned")
check(sheet.turned(placed("text", 500, 500, 300, 60, rot=0.05)), "a 3° slant is not turned")
check(sheet.turned({"quad": [[0, 0], [100, 0], [130, 50], [30, 50]]}), "a skewed box is not turned")
check(sheet.quad_of(plain("figure", 10, 20, 30, 40)) == [(10, 20), (40, 20), (40, 60), (10, 60)], "quad_of() of a plain rectangle")

# overlap(): rectangles exactly as before; quads when either is turned
check(sheet.overlap(plain("text", 0, 0, 100, 50), plain("text", 80, 30, 100, 50)) == (20, 20), "overlap() of two plain rectangles changed")
check(sheet.overlap(plain("text", 0, 0, 100, 50), plain("text", 96, 30, 100, 50)) is None, "a 4 px overlap is inside the 6 px tolerance")
check(sheet.overlap(placed("text", 50, 25, 100, 50), plain("text", 80, 30, 100, 50)) == (20, 20), "an upright quad and a plain rectangle: as rectangles")
# the fixture's case: two parallel lines at −0.35 rad, 190 px apart — bounds overlap by 75 px, the lines are 178 px apart
a, b = placed("text", 540, 700, 620, 64, rot=-0.35), placed("text", 540, 890, 620, 64, rot=-0.35)
check(min(a["y"] + a["h"], b["y"] + b["h"]) - max(a["y"], b["y"]) > 60, "the test is void: the bounds of the two slanted lines should overlap")
check(sheet.overlap(a, b) is None, f"two parallel slanted lines that never touch overlap: {sheet.overlap(a, b)}")
# crossing lines do overlap, and the size is that of the shared area, not of the bounds
cross = sheet.overlap(placed("text", 540, 800, 620, 64, rot=0.5), placed("text", 540, 800, 620, 64, rot=-0.5))
check(cross is not None and 60 < cross[0] < 180 and 60 < cross[1] < 180, f"two crossing slanted lines: overlap {cross}, expected the small diamond where they cross")
# a slanted label whose bounds reach over an upright one, without touching it
up = placed("text", 300, 1000, 300, 60)
slant = placed("text", 600, 1150, 500, 60, rot=-0.6)
check(sheet.overlap(plain("x", up["x"], up["y"], up["w"], up["h"]), plain("x", slant["x"], slant["y"], slant["w"], slant["h"])) is not None, "the test is void: those bounds should overlap")
check(sheet.overlap(up, slant) is None, f"an upright label under the empty corner of a slanted one's bounds overlaps: {sheet.overlap(up, slant)}")

# ── layout_findings ───────────────────────────────────────────────────────
# reports with and without the transform fields are judged the same when nothing is transformed
old = [plain("title", 190, 250, 700, 160, text="A title", size=108),
       plain("text", 300, 400, 480, 60, text="under the title"), plain("figure", 280, 700, 520, 520, block="figure"), plain("text", 900, 1100, 170, 60, text="in the column"),
       plain("text", 300, 1490, 480, 60, text="in the strip"), plain("caption", 200, 1380, 680, 130, text="words"), plain("text", 320, 1450, 300, 60, text="under the chip")]
new = [dict(it, quad=[[it["x"], it["y"]], [it["x"] + it["w"], it["y"]], [it["x"] + it["w"], it["y"] + it["h"]], [it["x"], it["y"] + it["h"]]], rot=0, sx=1, sy=1) for it in old]
f_old, f_new = findings(old), findings(new)
check([(k, lv, m) for k, lv, m, _ in f_old] == [(k, lv, m) for k, lv, m, _ in f_new], "the same untransformed frame is judged differently once its reports carry quads")
check({"title", "safe", "caption", "labels"} <= {f[0][0] for f in f_old}, f"the untransformed frame should trip title, safe, caption and labels checks, got {sorted({f[0][0] for f in f_old})}")

# slanted lines: no finding at all
check(keys([a, b]) == [], f"two parallel slanted lines: {[f[2] for f in findings([a, b])]}")
check("labels" in keys([placed("text", 540, 800, 620, 64, rot=0.5), placed("text", 540, 800, 620, 64, rot=-0.5)]), "two crossing labels are not reported")

# the bounds decide the frame and the strips: a slanted label whose corner dips below y 1520 is in the bottom strip
low = placed("text", 540, 1420, 620, 64, rot=0.35)
check(low["y"] + low["h"] > 1522 and 1420 + 32 < 1520, "the test is void: only the slant should reach the strip")
check("safe" in keys([low]), "a slanted label whose corner reaches the bottom strip is not reported")
check("frame" in keys([placed("text", 540, 900, 600, 72, sx=2.4, sy=2.4)]), "a label a scale grew past both edges is not reported as outside the frame")
check(keys([placed("text", 540, 900, 1052, 136, sx=0.5, sy=0.5, size=120)]) == [], "a 1052 px line under a 0.5 scale fits the frame, but is reported")

# the button column is a region, so a turned label is tested as a quad: bounds in the column, label not
corner = placed("text", 860, 960, 300, 60, rot=-0.9)  # runs up to the right: its right end is above y 1000, its low end left of x 960
check(corner["x"] + corner["w"] > 962 and corner["y"] + corner["h"] > 1002, "the test is void: the bounds should reach into the button column")
got = [m for k, _, m, _ in findings([corner]) if k[0] == "safe"]
check(all("button column" not in m for m in got), f"a slanted label whose bounds, but not its corners, reach the button column: {got}")
check(any("button column" in m for k, _, m, _ in findings([placed("text", 950, 1150, 300, 60, rot=0.9)])), "a slanted label that does lie in the button column is not reported")
check(any("button column" in m for k, _, m, _ in findings([plain("text", 900, 1100, 170, 60)])), "an upright label in the button column is not reported")

# small text: the size on screen
small = [f for f in findings([placed("text", 540, 900, 400, 60, sx=0.5, sy=0.5, size=48)]) if f[0][0] == "small"]
check(len(small) == 1 and small[0][1] == "warning" and "24 px tall on screen" in small[0][2], f"48 px type under a 0.5 scale should warn about 24 px on screen: {[f[2] for f in small]}")
check("small" not in keys([placed("text", 540, 900, 400, 60, sx=2, sy=2, size=20)]), "20 px type under a 2× scale is 40 px on screen, but is reported as small")
check("small" in keys([placed("text", 540, 900, 400, 60, sx=1, sy=0.4, size=60)]), "type squashed to 0.4 of its height is not reported as small")
plain_small = [f[2] for f in findings([plain("text", 300, 900, 400, 40, size=24)]) if f[0][0] == "small"]
check(plain_small == ["the scene label “label” is only 24 px tall — too small to read on a phone (minimum 30)"], f"the untransformed small-text message changed: {plain_small}")

# fit and box overflow stay in the text's own space
fits = placed("text", 540, 900, 300, 60, rot=0.4, box={"x": -160, "y": -40, "w": 320, "h": 80})  # inside its box; its bounds are far larger
check("box" not in keys([fits]), "a turned label that is inside its own box overflows it")
spills = placed("text", 540, 900, 300, 60, rot=0.4, box={"x": -160, "y": -40, "w": 280, "h": 80})  # 30 px over on the right, in its own space
got = [m for k, _, m, _ in findings([spills]) if k[0] == "box"]
check(len(got) == 1 and "by 30 px on the right" in got[0], f"a turned label 30 px over its own box on the right: {got}")
wide = placed("text", 540, 900, 1000, 60, sx=0.5, sy=0.5, overflow=True, size=60)
got = [m for k, _, m, _ in findings([wide]) if k[0] == "fit"]
check(len(got) == 1 and "still 1000 px wide" in got[0], f"the fit message should give the text's own width: {got}")

# mirrored text is an error; a mirrored figure or actor is not
got = [f for f in findings([placed("text", 540, 1040, 400, 60, sx=-1)]) if f[0][0] == "mirrored"]
check(len(got) == 1 and got[0][1] == "error", f"mirrored text should be an error: {got}")
check("mirrored" not in keys([placed("figure", 540, 800, 300, 300, sx=-1), placed("actor", 220, 1200, 160, 210, sx=-1)]), "a flipped figure or actor is reported as mirrored")

# a title that is turned collides by its quad, and the actor check uses quads as well
title = placed("title", 540, 330, 800, 120, rot=-0.2)
under = placed("text", 300, 480, 300, 50)  # under the title's raised left… its bounds reach down to y ≈ 470 on the left
check(title["y"] + title["h"] > under["y"] + 8, "the test is void: the turned title's bounds should reach the label")
check(("title" in keys([title, under])) == (sheet.overlap(title, under) is not None), "title check disagrees with overlap()")
lean = placed("actor", 220, 1250, 160, 210, rot=0.5)
beside = placed("text", 420, 1180, 200, 50)
check(("actor" in keys([lean, beside])) == (sheet.overlap(lean, beside, 20) is not None), "actor check disagrees with overlap()")

# a report from an offscreen canvas is a warning that says what to do, and never takes part in the other checks
off = {"kind": "offscreen", "scene": 0, "of": "text", "text": "lost label", "x": 0, "y": 0, "w": 0, "h": 0}
got = findings([off])
check(len(got) == 1 and got[0][1] == "warning" and "lost label" in got[0][2] and "offscreen canvas" in got[0][2], f"offscreen report: {[(f[1], f[2]) for f in got]}")

# a legacy (non-safe) video: everything is a warning, transformed or not
check({f[1] for f in findings([placed("text", 540, 1040, 400, 60, sx=-1), low], safe=False)} == {"warning"}, "findings of a legacy video should all be warnings")

print(f"✗ qa_transform_test: {len(FAILED)} failed" if FAILED else "✓ qa_transform_test: quad geometry and transformed findings")
sys.exit(1 if FAILED else 0)
