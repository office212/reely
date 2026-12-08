#!/usr/bin/env python3
"""
fairness_test.py — tools/fairness.py's arithmetic (the faces themselves are graded by tests/browser/fairness.py).

  summary   the spread is max − min of the graded faces; the worst and the best are named; the mean per tone runs
            light → deep; a grade that falls with the tone gives a negative r; the parts that differ most come first;
            the bound passes at the spread and fails above it; nothing graded fails
  tones     a tone name's place light → deep; a hex colour has none
  --only    '1,3-4' → 0-based scenes; a scene outside the set is refused
  the set   tests/fairness.scene.js has twenty headshots across all nine tone names, men and women, children and elders,
            one light, one size, tagged cast

Run: python3 tests/unit/fairness_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import fairness as FA  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


def face(scene, member, tone, grade, modeling=1.0):
    return {"scene": scene, "member": member, "tone": tone, "grade": grade, "parts": {"modeling": {"score": modeling}, "lens": {"score": 1.0}}}


def main():
    faces = [face(1, "woman", "porcelain", 97.0), face(2, "man", "fair", 99.0), face(3, "woman", "deep", 88.0, 0.2), face(4, "man", "deep", 96.0, 0.9),
             face(5, "child", "#8d5524", 95.0), dict(face(6, "elder", "tan", None), grade=None)]
    s = FA.summary(faces, 14.0)
    check(s["n"] == 5 and s["spread"] == 11.0 and s["min"] == 88.0 and s["max"] == 99.0 and s["ungraded"] == [6], f"summary: {s}")
    check(s["worst"]["scene"] == 3 and s["best"]["scene"] == 2, f"summary: the worst and the best face: {s['worst']} {s['best']}")
    check(list(s["byTone"]) == ["porcelain", "fair", "deep", "#8d5524"] and s["byTone"]["deep"] == 92.0, f"summary: per tone, light → deep: {s['byTone']}")
    check(s["toneR"] is not None and s["toneR"] < -0.5, f"summary: the grade falls with the tone: r {s['toneR']}")
    check(s["parts"] and s["parts"][0]["part"] == "modeling" and abs(s["parts"][0]["spread"] - 0.8) < 1e-9, f"summary: the part that differs most: {s['parts']}")
    check(s["pass"] is True and FA.summary(faces, 10.9)["pass"] is False, "summary: the bound passes at the spread, fails under it")
    check(FA.summary([dict(face(1, "man", "deep", None), grade=None)])["pass"] is False, "summary: nothing graded fails")
    check(FA.tone_rank("porcelain") == 0 and FA.tone_rank("deep") == 1 and FA.tone_rank("#000000") is None, "tones: light → deep")
    check(FA.parse_only("1,3-4", 20) == [0, 2, 3], "--only: 1-based in, 0-based out")
    try:
        FA.parse_only("21", 20)
        check(False, "--only: scene 21 of 20 is refused")
    except FA.Stop as e:
        check("not in the set" in str(e), f"--only: {e}")
    lines = FA.report_lines(s)
    check(any("spread 11.0" in ln for ln in lines) and any("by tone" in ln for ln in lines), f"report lines: {lines}")
    src = (ROOT / FA.FIXTURE).read_text(encoding="utf-8")
    rows = re.findall(r"face\('(\w+)', '(\w+)', (\d+)\)", src)
    check(len(rows) == 20 and {t for _, t, _ in rows} == set(FA.TONES) and {"man", "woman", "child", "elder"} <= {m for m, _, _ in rows},
          f"the set: twenty faces over every tone and member ({len(rows)}, {sorted({t for _, t, _ in rows})})")
    check("// tags: cast" in src and src.count("light: 'loop'") == 1 and "size: 'headshot'" in src, "the set: tagged cast, one light, one size")
    check(FA.MAX_SPREAD <= 14.0, f"the bound is never raised past the measured spread's margin: {FA.MAX_SPREAD}")
    print(f"fairness_test: {'all passed' if not FAILS else f'{len(FAILS)} failed'}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
