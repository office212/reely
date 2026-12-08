#!/usr/bin/env python3
"""tools/storyboard.py's pure parts: the pieces of an edit, where the frames fall, what a frame shows, a shot as a line, the wrap."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import storyboard as B  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


# the pieces between an edit's cuts; cuts outside the scene are dropped
check(B.pieces(8, [2, 5]) == [(0.0, 2), (2, 5), (5, 8.0)], f"pieces {B.pieces(8, [2, 5])}")
check(B.pieces(8, []) == [(0.0, 8.0)], "no cuts: one piece")
check(B.pieces(8, [0, 8, 9]) == [(0.0, 8.0)], "a cut on an edge is not a piece")

# a scene without an edit: one frame at 65 %, or N along it past the cut into the scene
check(B.frame_times(10) == [6.5], f"one frame at 65 %: {B.frame_times(10)}")
t3 = B.frame_times(10, frames=3)
check(len(t3) == 3 and t3[0] > B.LEAD and t3 == sorted(t3) and t3[-1] < 10, f"three along it: {t3}")
check(B.frame_times(10, frames=9, most=4) == B.frame_times(10, frames=4), "--max caps --frames")
check(B.frame_times(2.0)[0] >= B.settle(2.0), "a short beat: past its (shorter) cut")
# with an edit: the middle of each piece; the first past the cut into the scene; the longest pieces when there are many
te = B.frame_times(9, [1.2, 4, 6])
check(len(te) == 4 and te[1] == round(62 / 24, 4) and te[2] == 5.0 and te[3] == 7.5, f"one frame per piece: {te}")
check(B.LEAD <= te[0] < 1.2, f"the first piece's frame lands past the cut into the scene, inside the piece: {te[0]}")
many = B.frame_times(20, [2, 3, 8, 9, 15, 19], most=3)
check(len(many) == 3 and many == sorted(many), f"the three longest pieces, in order: {many}")
check(all(abs(t * 24 - round(t * 24)) < 1e-2 for t in te + many + t3), "every time on a 24 fps frame")

# what a frame shows
plan = {"shots": [{"from": 0, "to": 3, "label": "wide"}, {"from": 3, "to": 8, "label": "close"}],
        "punches": [{"t": 4, "end": 5.5, "zoom": 1.2}], "inserts": [{"from": 6, "to": 7, "label": "snowflake"}]}
check(B.what_at(plan, 1) == "wide", B.what_at(plan, 1))
check(B.what_at(plan, 4.5) == "close · punch 1.20×", B.what_at(plan, 4.5))
check(B.what_at(plan, 6.5) == "insert snowflake", B.what_at(plan, 6.5))
check(B.what_at(None, 2) == "", "no edit: nothing")

# a shot as one line
check(B.shot_text("penguin on snow at dawn") == "penguin on snow at dawn", "a sentence as written")
s = B.shot_text({"subject": [{"object": "woman"}, "man"], "set": "room", "light": "window", "camera": {"move": "push-in", "size": "close"}})
check(s == "woman + man on room, window, push-in, close", s)
check(B.shot_text(None) == "", "no shot")

# the wrap: lines under the width, every word kept, in order
txt = "Ice is just solid water, and yet it floats on the water it came from."
lines = B.wrap(txt, 120, lambda s: len(s) * 6)
check(all(len(x) * 6 <= 120 or " " not in x for x in lines) and " ".join(lines) == txt, f"wrap {lines}")
check(B.clean_title("Ice *floats*") == "Ice floats", "the title's stars dropped")

if bad:
    sys.exit(1)
print("✓ storyboard: pieces, frame times, what a frame shows, a shot as a line, the wrap")
