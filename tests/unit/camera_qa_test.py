#!/usr/bin/env python3
"""
camera_qa_test.py — a layout finding the camera causes names the camera.

sheet.py's layout_findings takes `camera()`: what the camera does to the world at the sampled time, in words
(Reel.camera.describe, '' at the authored framing). It is asked once per frame, and only when there is a finding a
camera can cause — world content out of the frame, in a strip or the button column, under the title or the captions —
and that finding then ends with the clause. The title, the captions and a hud track do not move with the camera: their
findings stay as they were. Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))
import sheet  # noqa: E402

FAILED = []
ZONES = {"frame": {"x": 0, "y": 0, "w": 1080, "h": 1920}, "safe": {"x": 40, "y": 200, "w": 1000, "h": 1320}, "right": {"x": 960, "y": 1000, "w": 120, "h": 520}}
SAID = "the camera (whip from 0.80 s, dir right) holds the world 540 px to the right until the whip starts at 0.80 s"


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


def label(x, y, w, h, text, **more):
    return dict({"kind": "text", "scene": 0, "x": x, "y": y, "w": w, "h": h, "text": text, "size": 56, "color": "#ffffff", "plate": False, "settled": True,
                 "overflow": False, "box": None, "block": "figure"}, **more)


def figure(x, y, w, h, **more):
    return dict({"kind": "figure", "scene": 0, "x": x, "y": y, "w": w, "h": h, "block": "figure"}, **more)


def title(x=340, y=270, w=400, h=115, text="A whip"):
    return {"kind": "title", "scene": 0, "x": x, "y": y, "w": w, "h": h, "text": text, "size": 108}


def caption(x=200, y=1420, w=680, h=90):
    return {"kind": "caption", "scene": 0, "x": x, "y": y, "w": w, "h": h, "text": "a whip"}


class Camera:
    """A stand-in for Reel.camera.describe: counts how often it is asked."""

    def __init__(self, said=SAID):
        self.said, self.asked = said, 0

    def __call__(self):
        self.asked += 1
        return self.said


def findings(items, camera):
    return sheet.layout_findings({"scene": 0, "local": 0.43, "safe": True, "zones": ZONES, "items": items}, 0.43, 1.6, camera)


def by(out, key):
    return [m for k, _, m, _ in out if k[0] == key]


# A label the whip holds in the button column and off the frame, a figure in the side margin: each finding names the camera.
cam = Camera()
out = findings([title(), figure(950, 755, 260, 260), label(862, 1031, 436, 84, "carried away")], cam)
check(cam.asked == 1, f"the camera is asked once per frame, however many findings it causes (asked {cam.asked}×)")
for key in ("frame", "safe"):
    got = by(out, key)
    check(got and all(m.endswith(" — " + SAID) for m in got), f"a {key} finding of world content ends with the camera's clause — got {got}")
check(len([m for _, _, m, _ in out if SAID in m]) == 4, f"4 findings (frame and safe, for the figure and the label), each with the clause — got {[m for _, _, m, _ in out]}")
check(all(m.count(SAID) == 1 for _, _, m, _ in out), "the clause is said once per finding")

# The camera at the authored framing (describe says ''): the findings are as they always were.
plain = findings([title(), figure(950, 755, 260, 260), label(862, 1031, 436, 84, "carried away")], None)
quiet = findings([title(), figure(950, 755, 260, 260), label(862, 1031, 436, 84, "carried away")], Camera(""))
check([m for _, _, m, _ in quiet] == [m for _, _, m, _ in plain], "a camera at rest adds nothing")
check(all(" — the camera" not in m for _, _, m, _ in plain), "without the camera module nothing is added")

# No finding a camera can cause: it is not asked at all (a page round trip per frame would be wasted).
cam = Camera()
findings([title(), figure(400, 700, 280, 280), label(400, 1000, 280, 70, "where it belongs")], cam)
check(cam.asked == 0, f"a clean frame does not ask the camera (asked {cam.asked}×)")
cam = Camera()
out = findings([title(), label(400, 1000, 280, 70, "a"), label(420, 1010, 280, 70, "b")], cam)
check(by(out, "labels") and cam.asked == 0, "two labels that overlap each other: they move together, the camera is not asked")

# Content under the title or the captions: the camera put it there.
cam = Camera()
out = findings([title(), figure(400, 300, 280, 280), caption(), label(300, 1430, 400, 70, "low")], cam)
check(by(out, "title") and all(m.endswith(SAID) for m in by(out, "title")), f"the title collides with a figure the camera carried up — {by(out, 'title')}")
check(by(out, "caption") and all(m.endswith(SAID) for m in by(out, "caption")), f"the captions cover a label the camera carried down — {by(out, 'caption')}")

# What does not move with the camera keeps its finding as it was: the title in the top strip, a hud track in the margin.
cam = Camera()
out = findings([title(340, 120, 400, 115), figure(1000, 700, 200, 200, track="sun", layer="hud", block="track 'sun'")], cam)
check(by(out, "safe") and all(SAID not in m for m in by(out, "safe")), f"the title and a hud track are screen-fixed: no clause — {by(out, 'safe')}")
check(cam.asked == 0, "…and nobody asked")
# An over track moves with the camera like a block
cam = Camera()
out = findings([title(), figure(1000, 700, 200, 200, track="moon", layer="over", block="track 'moon'")], cam)
check(by(out, "safe") and all(m.endswith(SAID) for m in by(out, "safe")), f"an over track is world content: the clause — {by(out, 'safe')}")

# A legacy (non-safe) video: the same clause, on its warnings.
out = sheet.layout_findings({"scene": 0, "local": 0.43, "safe": False, "zones": ZONES, "items": [figure(950, 755, 260, 260)]}, 0.43, 1.6, Camera())
check(out and all(lv == "warning" and m.endswith(SAID) for _, lv, m, _ in out), f"a legacy video's warnings carry it too — {out}")

# A deliberate crop (Reel.camera.crop → { crop: true }): a figure the camera carries past the frame or into the strips is
# the crop — its frame / safe findings go, and so does the title over it, once it is cropped that way. Text never goes.
HINT = "the camera crops it on purpose? add crop: true to the key at 1.50 s"
CROP = {"said": SAID, "crop": {"crop": True, "hint": ""}}
NOCROP = {"said": SAID, "crop": {"crop": False, "hint": HINT}}
big = lambda: figure(-60, 250, 1200, 1300)  # noqa: E731 - a sun at 4×: past the frame, into both strips, under the title
out = findings([title(), big()], Camera(CROP))
check(out == [], f"a figure cropped on purpose: no frame, safe or title finding — got {[m for _, _, m, _ in out]}")
out = findings([title(), big(), caption()], Camera(CROP))
check(out == [], f"…nor the captions over it — got {[m for _, _, m, _ in out]}")
out = findings([title(), big(), label(-200, 1450, 600, 80, "cut off")], Camera(CROP))
check(sorted(k[0] for k, _, _, _ in out) == ["frame", "safe"] and all(b["kind"] == "text" for _, _, _, b in out),
      f"a label the crop carries off the frame is still an error (frame and safe) — got {[m for _, _, m, _ in out]}")
check(all(m.endswith(" — " + SAID + " — " + sheet.CROP_TEXT) for _, _, m, _ in out), f"…and says that crop covers figures, never text — {[m for _, _, m, _ in out]}")
out = findings([title(), figure(380, 300, 320, 320)], Camera(CROP))
check(by(out, "title") and not by(out, "frame"), f"a figure the camera has NOT cropped under the title is still a collision under crop — got {[m for _, _, m, _ in out]}")
check(all(m.endswith(" — " + SAID + " — " + sheet.CROP_INSIDE) for m in by(out, "title")), f"…and says why crop does not cover it — {by(out, 'title')}")
# Without crop: every figure finding the camera causes asks whether it is on purpose, after the camera's clause.
out = findings([title(), big()], Camera(NOCROP))
check(sorted({k[0] for k, _, _, _ in out}) == ["frame", "safe", "title"], f"without crop: frame, safe and title findings — got {[k for k, _, _, _ in out]}")
check(all(m.endswith(" — " + SAID + " — " + HINT) for _, _, m, _ in out), f"…each ending with the hint — {[m for _, _, m, _ in out]}")
out = findings([title(), label(862, 1031, 436, 84, "carried away")], Camera(NOCROP))
check(out and all(HINT not in m and m.endswith(SAID) for _, _, m, _ in out), f"a label gets no crop hint: crop does not cover text — {[m for _, _, m, _ in out]}")
out = findings([title(), big()], Camera({"said": "", "crop": {"crop": True, "hint": ""}}))
check(sorted({k[0] for k, _, _, _ in out}) == ["frame", "safe", "title"] and all(" — " not in m.split("overlap)")[-1] for _, _, m, _ in out if m.startswith("the figure")),
      "a camera at rest crops nothing: the findings are as they were")

if FAILED:
    sys.exit(1)
print("✓ camera_qa: the findings a camera causes name it; a crop on purpose lets figures go, never text; nothing else changes")
