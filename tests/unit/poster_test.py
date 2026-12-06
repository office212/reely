#!/usr/bin/env python3
"""tools/poster.py's pure parts: the frame scorer on synthetic marks, the candidate times, the thumbnail's layout."""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import poster as P  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


TITLE = {"kind": "title", "x": 240, "y": 280, "w": 600, "h": 110}
FIG = {"kind": "figure", "x": 340, "y": 700, "w": 400, "h": 400}
SMALL_FIG = {"kind": "figure", "x": 500, "y": 900, "w": 80, "h": 80}
CAP = {"kind": "caption", "x": 300, "y": 1400, "w": 480, "h": 100}

s_all, parts = P.score_frame([TITLE, FIG], None, 0.5)
check(parts == {"title": 30.0, "figure": 30.0 * min(1, (400 * 400 / (1080 * 1920) / P.FIGURE_FULL) ** 0.5), "contrast": 15.0, "clean": 10}
      or abs(s_all - sum(parts.values())) < 0.01, f"the parts add up ({parts})")
check(P.score_frame([TITLE, FIG], 0.4, 1.0)[0] == 0, "a cut in flight scores 0")
check(P.score_frame([TITLE, FIG], 1.0, 0.5)[0] == s_all, "a finished cut is no cut")
check(P.score_frame([TITLE, FIG], None, 0.5, flat=True)[0] == 0, "a flat frame scores 0")
check(abs(P.score_frame([FIG], None, 0.5)[0] - (s_all - 30)) < 1e-6, "no title: 30 less")
check(P.score_frame([TITLE, SMALL_FIG], None, 0.5)[0] < s_all, "a small figure scores less than a large one")
check(abs(P.score_frame([TITLE, FIG, CAP], None, 0.5)[0] - (s_all - 10)) < 1e-6, "a caption chip: 10 less")
off = dict(TITLE, x=-2000)
check(abs(P.score_frame([off, FIG], None, 0.5)[0] - (s_all - 30)) < 1e-6, "a title outside the frame does not count")
big = {"kind": "figure", "x": 0, "y": 0, "w": 1080, "h": 1920}
check(P.score_frame([TITLE, big], None, 0)[1]["figure"] == 30, "the figure part is capped")

c = [{"t": 3.0, "score": 70}, {"t": 1.0, "score": 70}, {"t": 2.0, "score": 60}]
check(P.best(c)["t"] == 1.0, "ties go to the earlier frame")
check(P.best([]) is None, "no candidates: none")
ts = P.candidate_times([0, 4, 10], (0.5, 1.0))
check(ts == [2.0, round(4 - 1 / 48, 3), 7.0, round(10 - 1 / 48, 3)], f"candidate times inside each scene: {ts}")

flat = np.full((240, 135), 0.5)
check(P.contrast_of(flat) == 0, "a flat picture has no contrast")
chk = (np.indices((240, 135)).sum(axis=0) % 2).astype(float)
check(P.contrast_of(chk) == 1.0, "a checkerboard has full contrast")

lay = P.thumb_layout([TITLE, FIG])
x0, y0, x1, y1 = lay["crop"]
check(abs((x1 - x0) / (y1 - y0) - 540 / 960) < 0.01, f"the crop is 9:16 ({lay['crop']})")
check(0 <= x0 and x1 <= 1080 and 0 <= y0 and y1 <= 1920, "the crop is inside the frame")
check(y0 >= lay["title"][3], "the picture starts under the title strip")
check(x0 <= FIG["x"] and x1 >= FIG["x"] + FIG["w"], "the figure is inside the crop")
px, py, pw, ph = lay["paste"]
check(pw <= 520 and ph <= 0.3 * 960 + 1 and px >= 10 and px + pw <= 530, f"the title strip fits the thumbnail ({lay['paste']})")
check(pw / (lay["title"][2] - lay["title"][0]) > 540 / 1080, "the title is enlarged against a plain downscale")
nt = P.thumb_layout([FIG])
check(nt["title"] is None and nt["paste"] is None, "no title: no strip")

img = Image.new("RGB", (1080, 1920), (20, 40, 80))
th = P.make_thumb(img, [TITLE, FIG])
check(th.size == (540, 960) and th.mode == "RGB", f"the thumbnail is 540×960 ({th.size})")

# the eye prediction is really used (it once fell back to contrast_of on every frame: a malformed call, swallowed)
flat = np.full((240, 135), 0.5)
flat[100:140, 50:85] = 1.0
focused, how = P.saliency_contrast(flat, [{"kind": "figure", "x": 400, "y": 800, "w": 280, "h": 320}])
check(how == "eyetrace", f"saliency_contrast reads tools/eyetrace.py's saliency: {how}")
busy = np.full((240, 135), 0.5)
busy[::30, :] = 1.0
spread = [{"kind": "text", "x": 60 + 330 * (k % 3), "y": 260 + 420 * (k // 3), "w": 300, "h": 120} for k in range(12)]
scattered, _ = P.saliency_contrast(busy, spread)
check(focused > scattered, f"one clear focus scores above twelve competing labels: {focused} vs {scattered}")

sys.exit(1 if bad else 0)
