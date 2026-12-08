"""
fairness — equal quality across skin tones (tools/fairness.py) on the fairness set (tests/fairness.scene.js), at the
draft tier: four of its twenty faces — the woman and the man at both ends of the tone scale (porcelain, deep), the
faces whose grades lie furthest apart when the set was measured — are drawn and graded with the character realism
grade. Each is a person, a close-up, graded; the spread of the four stays within the bound (tools/fairness.MAX_SPREAD)
that `reely fairness` holds all twenty to. ≈ 40 s.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from tools import fairness as FA  # noqa: E402
from tools import realism  # noqa: E402

TAGS = ("cast",)  # a heavy realistic-character test: CI runs it when the cast's files change, and every night
SCENES = (1, 2, 19, 20)  # woman porcelain, man porcelain, woman deep, man deep


def run(h):
    p = h.open(FA.FIXTURE, stage3d="draft")
    shots = p.eval(realism.SHOTS_JS)
    h.equal(realism.person_scenes(shots), list(range(20)), "every scene of the set has a person in it")
    h.equal([shots[i - 1]["people"][0]["tone"] for i in SCENES], ["porcelain", "porcelain", "deep", "deep"], "the four faces' tones")
    faces = []
    for i, t in realism.scene_times(list(p.starts), [k - 1 for k in SCENES], 0.5):
        g = realism.grade_player(p, [t])["frames"][0]
        who = shots[i]["people"][0]
        faces.append({"scene": i + 1, "member": who["object"], "tone": who["tone"], "grade": g["grade"], "parts": g["parts"]})
        h.check(g["size"] == "close" and g["grade"] is not None, f"scene {i + 1} ({who['object']}, {who['tone']}) is a graded close-up: {g['text']}")
    s = FA.summary(faces)
    h.check(s["n"] == 4 and s["pass"], f"the spread of the four faces is within {FA.MAX_SPREAD:g}: {FA.report_lines(s)}")
    h.check(s["min"] >= 80, f"no face of the four grades under 80: {[(f['scene'], f['grade']) for f in faces]}")
