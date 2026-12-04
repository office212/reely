#!/usr/bin/env python3
"""
tracks_qa_test.py — how sheet.py judges a track that lies on top of a label.

modules/tracks.js tags every report a track makes with `track` (its id), `layer` (under / over / hud) and `block`
("track 'id'"); the reports of a frame arrive in the order things are painted. layout_findings reads what lies on top
from that order: an over track covers the block labels painted before it, a hud track the title too; an under track is
painted beneath both and covers nothing. Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))
import sheet  # noqa: E402

FAILED = []
ZONES = {"frame": {"x": 0, "y": 0, "w": 1080, "h": 1920}, "safe": {"x": 40, "y": 200, "w": 1000, "h": 1320}, "right": {"x": 960, "y": 1000, "w": 120, "h": 520}}


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


def label(x, y, w, h, text, block="figure", plate=False, **more):
    return dict({"kind": "text", "scene": 0, "x": x, "y": y, "w": w, "h": h, "text": text, "size": 56, "color": "#ffffff", "plate": plate, "settled": True,
                 "overflow": False, "box": None, "block": block}, **more)


def track(kind, ident, layer, x, y, w, h, **more):
    it = {"kind": kind, "scene": 0, "x": x, "y": y, "w": w, "h": h, "track": ident, "layer": layer, "block": f"track '{ident}'"}
    if kind == "text":
        it.update({"size": 52, "color": "#ffffff", "plate": False, "settled": True, "overflow": False, "box": None})
    it.update(more)
    return it


def title(x=340, y=270, w=400, h=115, text="The tide"):
    return {"kind": "title", "scene": 0, "x": x, "y": y, "w": w, "h": h, "text": text, "size": 108}


def findings(items):
    return sheet.layout_findings({"scene": 0, "local": 2.0, "safe": True, "zones": ZONES, "items": items}, 2.0)


def of(items, key):
    return [m for k, lv, m, _ in findings(items) if k[0] == key and lv == "error"]


low = label(407, 1181, 266, 84, "low tide")
moon = track("figure", "moon", "over", 465, 1115, 150, 150)

# an over track painted after the label (the order the engine paints them in) strikes it through
got = of([low, moon], "track")
check(len(got) == 1 and got[0].startswith("the over track 'moon' covers the figure label “low tide” (150×84 px overlap)"), f"an over track on a label: {got}")
check("layer: 'under'" in (got[0] if got else ""), f"the message should offer the under layer: {got}")
# the same box painted BEFORE the label lies beneath it: an under track never covers a block label
check(of([dict(moon, layer="under"), low], "track") == [], "an under track painted before the label is reported as covering it")
check(of([moon, low], "track") == [], "a track painted before the label is reported as covering it")
# its own label is not covered by its own figure (a block in a track lays out its parts itself)
check(of([track("text", "moon", "over", 465, 1150, 150, 60, text="moon"), moon], "track") == [], "a track covers its own label")
# a figure's box is its whole square: a graze of its margin is no finding
check(of([low, track("figure", "moon", "over", 407 + 266 - 18, 1100, 150, 150)], "track") == [], "18 px of a track figure's margin over a label is reported")
check(len(of([low, track("figure", "moon", "over", 407 + 266 - 30, 1100, 150, 150)], "track")) == 1, "30 px of a track figure over a label is not reported")

# the title: a hud track is painted over it (one finding, the track's); an over track beneath it (the title check's)
ti = title()
sun = track("figure", "sun", "hud", 455, 245, 170, 170)
got = findings([ti, sun])
check([m for k, _, m, _ in got if k[0] == "track"] == ["the hud track 'sun' covers the title (170×115 px overlap) — move the track (its keys, path or from / to), "
                                                         "or put it on layer: 'over' (beneath the title)"], f"a hud track on the title: {[m for _, _, m, _ in got]}")
check(not any(k[0] == "title" for k, _, _, _ in got), f"a hud track on the title is reported twice: {[m for _, _, m, _ in got]}")
got = of([dict(sun, layer="over"), ti], "title")
check(len(got) == 1 and "the title collides with the track 'sun' figure" in got[0] and "move the track" in got[0] and "move the block" not in got[0],
      f"an over track beneath the title should be a title collision that says to move the track: {got}")
check(of([dict(sun, layer="over"), ti], "track") == [], "an over track beneath the title is reported as covering it")
# an under track is scenery beneath the blocks and the title (a moon in the sky behind the headline): no collision — the
# contrast check judges the title over it
got = findings([dict(sun, layer="under"), ti])
check(not any(k[0] in ("title", "track") for k, _, _, _ in got), f"an under track behind the title is reported: {[m for _, _, m, _ in got]}")
# a block figure under the title keeps its old message
got = of([ti, {"kind": "figure", "scene": 0, "x": 455, "y": 245, "w": 170, "h": 170, "block": "figure"}], "title")
check(got == ["the title collides with the figure (170×115 px overlap) — shorten the title or move the block down"], f"the title message for a block changed: {got}")
# …named once ("the figure", not "the figure figure"); another block's figure keeps its block's name
got = of([ti, {"kind": "figure", "scene": 0, "x": 455, "y": 245, "w": 170, "h": 170, "block": "zoom"}], "title")
check(got == ["the title collides with the zoom figure (170×115 px overlap) — shorten the title or move the block down"], f"the title message for a zoom block: {got}")

# labels of tracks: two plain labels are the labels check's (said once); a plated label is solid, and so is a plated victim under plain text
tag = track("text", "tag", "hud", 420, 1190, 240, 64, text="high tide")
got = findings([low, tag])
check([k[0] for k, lv, _, _ in got if lv == "error"] == ["labels"], f"a plain track label on a plain block label should be one labels finding: {[m for _, _, m, _ in got]}")
got = of([low, dict(tag, plate=True)], "track")
check(len(got) == 1 and got[0].startswith("the hud track 'tag' label “high tide” covers the figure label “low tide”"), f"a plated track label on a block label: {got}")
got = of([dict(low, plate=True), tag], "track")
check(len(got) == 1 and "covers the figure label “low tide”" in got[0], f"a plain track label on a plated block label: {got}")
# a track's label against another track's label: the labels check covers tracks too
got = of([track("text", "a", "over", 300, 900, 300, 60, text="first"), track("text", "b", "hud", 320, 910, 300, 60, text="second")], "labels")
check(len(got) == 1 and "the track 'a' label “first”" in got[0] and "the track 'b' label “second”" in got[0], f"two track labels on each other: {got}")
# a track's figure over another track's label painted before it
got = of([track("text", "a", "over", 300, 900, 300, 60, text="first"), track("figure", "b", "over", 320, 860, 150, 150)], "track")
check(len(got) == 1 and "the over track 'b' covers the track 'a' label “first”" in got[0], f"a track figure on another track's label: {got}")

# the captions are painted after every track: the captions check says it, the track check does not
chip = {"kind": "caption", "scene": 0, "x": 200, "y": 1380, "w": 680, "h": 130, "text": "words"}
got = findings([track("figure", "moon", "hud", 465, 1330, 150, 150), chip])
check([k[0] for k, lv, _, _ in got if lv == "error"] == ["caption"], f"the captions over a track: {[m for _, _, m, _ in got]}")

print(f"✗ tracks_qa_test: {len(FAILED)} failed" if FAILED else "✓ tracks_qa_test: a track on top of a label, the title and the captions")
sys.exit(1 if FAILED else 0)
