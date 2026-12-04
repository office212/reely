#!/usr/bin/env python3
"""
frame0_qa_test.py — `reely check` looks at frame 0: the video's first frame (the poster frame, a sampled frame with a
thumbnail on the sheet) and every scene's first frame (a layout look). A block at 0, a title at 0, an actor that stands
there from the first frame — that frame is a picture, so the layout QA judges it.

Under a wipe a scene's first frame still shows the scene before it (or the blank page of the opening wipe): player.layout
says so with `cut` (how far the mask has revealed the scene: 0 there). Its own geometry is judged (fit, boxes, labels on
labels); their contrast and where they meet the frame's edges and strips are not — none of it is on screen yet. And a
whip in flight (`smear`: how far the camera carries the frame in one shutter) is a smear, not a layout: what the camera
causes there is not judged; where the whip lands is. Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))
import sheet  # noqa: E402

FAILED = []


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


ZONES = {"frame": {"x": 0, "y": 0, "w": 1080, "h": 1920}, "safe": {"x": 40, "y": 200, "w": 1000, "h": 1320}, "right": {"x": 960, "y": 1000, "w": 120, "h": 520}}
starts, lengths = [0.0, 6.0, 9.0, 16.5], [6.0, 3.0, 7.5]

# ── what is sampled ────────────────────────────────────────────────────────
times = sheet.default_times(starts, lengths)
check(times[0] == 0.0, f"the poster frame (t = 0) is the first sampled frame — got {times[:3]}")
check(len(times) == 1 + 4 * len(lengths), f"the poster frame and four looks per scene — got {len(times)}")
check(times[1:5] == [round(o, 2) for o in sheet.sample_offsets(6.0)], "scene 1's four looks are the historic ones")
looks = sheet.layout_looks(starts, lengths, sampled=times)
for s in range(1, len(lengths)):
    check(starts[s] in looks, f"scene {s + 1}'s first frame ({starts[s]} s) is a layout look — got {looks}")
check(looks.count(0.0) == 0, "the poster frame is sampled already: no second look at it")
check(0.0 in sheet.layout_looks(starts, lengths, sampled=[0.5, 3.0]), "with --times that leave t = 0 out, scene 1's first frame is a look of its own")
check(len(sheet.layout_looks(starts, lengths, soft3d=True, sampled=times)) == 2 * len(lengths) - 1, "a 3D style on a CPU: first frames and last moments only")
check(all(0 <= t <= starts[-1] for t in looks), "every look lies inside the video")


# ── how a scene's first frame is judged ────────────────────────────────────
def label(**more):
    it = {"kind": "text", "scene": 1, "x": 300, "y": 700, "w": 480, "h": 70, "text": "low tide", "size": 56, "color": "#ffffff", "plate": False,
          "settled": True, "overflow": False, "box": None, "block": "figure", "contrast": 1.2}
    it.update(more)
    return it


def kinds(L):
    return sorted({f[0][0] for f in sheet.layout_findings(dict({"scene": 1, "local": 0.0, "safe": True, "zones": ZONES}, **L), L.get("local", 0.0))})


check(kinds({"items": [label()], "cut": 0.0}) == [], "inside a wipe that has revealed nothing, a label's contrast is not judged (the pixels are the scene before)")
check(kinds({"items": [label()], "cut": 0.3}) == ["contrast"], "once the wipe shows part of the scene, contrast is judged as on any sampled frame")
check(kinds({"items": [label(revealed=0.2)], "cut": 0.4}) == [], "a label the mask still hides (revealed 0.2 of its box) is not judged against the scene before")
check(kinds({"items": [label(revealed=1.0)], "cut": 0.4}) == ["contrast"], "a label the mask has uncovered is judged inside the cut")
check(kinds({"items": [label()]}) == ["contrast"], "a hard cut (no `cut` in the report): the first frame is the scene's own, and contrast is judged")
check(kinds({"items": [label(), label(x=320, text="high tide")], "cut": 0.0}) == ["labels"], "geometry is the scene's own: two labels on each other are an error on its first frame too")
check(kinds({"items": [label(y=1600, contrast=None)], "cut": 0.0}) == [], "where a hidden scene's label meets the frame's strips is not on screen yet")
check(kinds({"items": [label(y=1600, contrast=None)], "cut": 0.2}) == ["safe"], "…and is judged as soon as the wipe shows the scene")
check(kinds({"items": [label(y=1600, contrast=None)]}) == ["safe"], "a hard cut: the first frame is the scene's own, strips included")
cap = {"kind": "caption", "scene": 1, "x": 200, "y": 1600, "w": 600, "h": 90}
check(kinds({"items": [cap], "cut": 0.0}) == ["safe"], "the captions are the frame's, not the hidden scene's: judged on every frame")

# ── a whip in flight ───────────────────────────────────────────────────────
off = label(x=1003, y=1181, w=154, h=84, contrast=None)  # carried into the button column by the camera
check(kinds({"items": [off], "local": 0.5, "smear": 82.0}) == [], "a whip's frames are a smear: where a label passes is not a layout")
check(kinds({"items": [off], "local": 0.5, "smear": 21.5}) == ["frame", "safe"], "a slower swing (a keyframe move) is judged frame by frame")
check(kinds({"items": [off], "local": 0.5, "smear": 0}) == ["frame", "safe"], "a camera at rest that holds a label in the column: an error")
check(kinds({"items": [off, label(x=1010, y=1190, w=100, h=60, text="other", contrast=None)], "local": 0.5, "smear": 82.0}) == ["labels"], "two labels on each other are not the camera's doing: judged in a whip too")

sys.exit(1 if FAILED else 0)
