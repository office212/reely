#!/usr/bin/env python3
"""
bench_test.py — `reely bench` (tools/bench.py) without a browser: the budget logic and the calibration.

  sample      the fixed frames: four runs per scene (the cut into it, 35, 55 and 80 % of it), on the fps grid, inside the scene,
              the same every time; the warm-up is the first frames again
  stats       median and p95 (linear between ranks)
  normalise   a machine whose calibration loop is twice as slow halves the times it measured
  budgets     1.5× the median rounded up to 5 ms (the 70 s wall to 10 s); a 2D style inside 25 ms is 'fast', a 3D style stays 3d
  judge       over budget (after normalising) fails, a tolerance lets it through, a 'fast' style over the class ceiling
              fails, a style without a budget fails, a style on disk the run did not measure fails only without a budget
  every style styles/budgets.json has an entry for every styles/*.js the bench measures (a new style must add its own)
  check line  `reely check`'s line: ok inside the budget, a warning over it, nothing for another frame size or a genome
Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
from tools import bench  # noqa: E402

FAILED = []


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


# ── sample ───────────────────────────────────────────────────────────────
starts = [0.0, 5.56, 12.04]
warm, times = bench.sample_times(starts, 30, 4, 2)
check(len(times) == 32, f"two scenes × four runs × four frames ({len(times)})")
check(times == bench.sample_times(starts, 30, 4, 2)[1], "the sample is the same every time")
check(all(abs(t * 30 - round(t * 30)) < 1e-4 for t in times), "every frame on the 30 fps grid")
check([round(t * 30) for t in times[:4]] == [4, 5, 6, 7], f"the first run starts 0.15 s into the cut, frames 4–7 ({times[:4]})")
check(all(starts[0] <= t < starts[-1] for t in times), "inside the video")
check(min(times[16:]) >= 5.56 and max(times[:16]) < 5.56, f"each scene's runs are inside it ({times})")
check(len([t for t in times if any(0 <= t - a < 0.3 for a in starts[:-1])]) == 8, "a quarter of the sample in the cuts")
check(warm == times[:2], "the warm-up is the first frames again")

# ── stats ────────────────────────────────────────────────────────────────
s = bench.stats([10, 20, 30, 40, 50])
check(s == {"median": 30.0, "p95": 48.0, "n": 5}, f"median 30, p95 48 of 10…50 ({s})")
check(bench.stats([])["median"] is None, "no values: no median")
check(bench.pct([1, 2], 50) == 1.5, "p50 of 1, 2 is 1.5")

# ── normalise ────────────────────────────────────────────────────────────
check(bench.normalise(40, 80, 40) == 20, "a machine twice as slow (calibration 80 against 40): 40 ms counts as 20")
check(bench.normalise(40, 40, 40) == 40, "the reference machine: unchanged")
check(bench.normalise(40, 30, None) == 40, "no reference: unchanged")

# ── budgets ──────────────────────────────────────────────────────────────
b = bench.budget_for(17.2, 59.0)
check(b == {"class": "fast", "draw": 30, "wall70": 90}, f"17.2 ms, 59 s → fast, 30 ms, 90 s ({b})")
b = bench.budget_for(39.5, 120.0)
check(b == {"class": "2d", "draw": 60, "wall70": 180}, f"39.5 ms → 2d, 60 ms ({b})")
b = bench.budget_for(6.6, 57.0)
check(b["draw"] == 15 and b["class"] == "fast", f"a very fast style still gets the 15 ms floor ({b})")
b = bench.budget_for(20.0, cls="3d")
check(b["class"] == "3d" and "wall70" not in b, f"a 3D style stays 3d; no wall without a projection ({b})")

# ── judge ────────────────────────────────────────────────────────────────
budgets = {"reference": {"calibration": 40.0}, "classes": {"fast": {"draw": 25}},
           "styles": {"flat": {"class": "fast", "draw": 30, "wall70": 90}, "neon": {"class": "2d", "draw": 60, "wall70": 180}}}
res = {"flat": {"draw": {"median": 17.0}, "wall70": 60.0}, "neon": {"draw": {"median": 50.0}}}
rows, probs = bench.judge(res, budgets, 40.0)
check(not probs and all(r["ok"] for r in rows), f"inside the budgets: no problem ({probs})")
rows, probs = bench.judge({"neon": {"draw": {"median": 70.0}}}, budgets, 40.0)
check(len(probs) == 1 and "over its budget of 60 ms" in probs[0], f"70 ms against 60: over ({probs})")
rows, probs = bench.judge({"neon": {"draw": {"median": 70.0}}}, budgets, 80.0)
check(not probs and rows[0]["normalised"] == 35.0, f"the same 70 ms on a machine twice as slow is 35: inside ({probs}, {rows})")
rows, probs = bench.judge({"neon": {"draw": {"median": 70.0}}}, budgets, 40.0, tolerance=1.3)
check(not probs, f"a tolerance of 1.3 lets 70 against 60 through ({probs})")
budgets["styles"]["flat"]["draw"] = 60
rows, probs = bench.judge({"flat": {"draw": {"median": 42.0}}}, budgets, 40.0)
check(len(probs) == 1 and "fast class" in probs[0], f"a fast style over the class's 25 ms × 1.5 headroom (40) fails ({probs})")
rows, probs = bench.judge({"flat": {"draw": {"median": 30.0}}}, budgets, 40.0)
check(not probs, f"a fast style at 30 ms is inside the class's ceiling of 40 ({probs})")
budgets["styles"]["flat"]["draw"] = 30
rows, probs = bench.judge({"flat": {"draw": {"median": 10.0}, "wall70": 120.0}}, budgets, 40.0)
check(len(probs) == 1 and "70 s video" in probs[0], f"the projected wall over its budget fails ({probs})")
rows, probs = bench.judge({"mystyle": {"draw": {"median": 10.0}}}, budgets, 40.0)
check(len(probs) == 1 and "no budget" in probs[0] and not rows[0]["ok"], f"a measured style without a budget fails ({probs})")
rows, probs = bench.judge({}, budgets, 40.0, styles=["flat", "newstyle"])
check(len(probs) == 1 and probs[0].startswith("newstyle:"), f"a style on disk without a budget fails even unmeasured ({probs})")

# ── every style on disk has a budget ─────────────────────────────────────
real = bench.load_budgets()
missing = bench.missing_budgets(real)
check(not missing, f"styles/budgets.json has no budget for {missing} — run `reely bench --styles {','.join(missing)} --write-budgets`")
check(real.get("format") == bench.BUDGET_FORMAT and (real.get("reference") or {}).get("calibration"), "styles/budgets.json has its format and a reference calibration")
check("realistic" not in bench.styles_on_disk() and "flat" in bench.styles_on_disk(), "the bench measures the stylized styles, not the photoreal one")
for st, v in (real.get("styles") or {}).items():
    check(isinstance(v.get("draw"), int) and v["draw"] > 0 and v.get("class") in ("fast", "2d", "3d"), f"{st}: a draw budget and a class ({v})")
    check(v.get("class") != "fast" or v["draw"] <= bench.round_up(bench.FAST_DRAW * bench.HEADROOM, bench.DRAW_STEP), f"{st}: a fast style's budget stays near the fast class ({v})")

# ── reely check's line ───────────────────────────────────────────────────
level, text = bench.check_line("flat", 17.0, 40.0, budgets)
check(level == "ok" and "budget 30 ms" in text, f"inside: ok ({level}: {text})")
level, text = bench.check_line("neon", 90.0, 40.0, budgets)
check(level == "warn", f"over: a warning ({level}: {text})")
check(bench.check_line("flat", 17.0, 40.0, budgets, size=(1920, 1080))[0] is None, "another frame: nothing to say")
check(bench.check_line("genome:zuba", 17.0, 40.0, budgets)[0] is None, "a genome: nothing to say")

if FAILED:
    sys.exit(1)
print("✓ bench: sample, stats, normalise, budgets, judge, every style budgeted, the check line")

# the bench's sink: the lead-in frame before each run of the sample is sent, and left out of the frames kept for the encoder
flags = bench.preroll_flags([1.0, 1.0 + 1 / 30, 2.0, 2.0 + 1 / 30, 2.0 + 2 / 30], 30)
check(flags == [True, False, False, True, False, False, False], f"a lead-in before each run of the sample: {flags}")
import io
buf = io.BytesIO(); keep = bench._Keep(buf, [True, False, True, False])
for b in (b"a", b"b", b"c", b"d"):
    keep.write(b)
check(buf.getvalue() == b"bd", "the sink keeps the sample's frames only")
print("✓ bench: the sink's lead-ins")

# --write-budgets keeps the file's reference calibration and normalises the run onto it
import tempfile, os
rep = {"machine": "m", "calibration": 80.0, "date": "d", "styles": {"zz": {"draw": {"median": 40.0}, "wall70": 200.0, "class": "2d"}}}
with tempfile.TemporaryDirectory() as td:
    out = bench.write_budgets(rep, {"reference": {"calibration": 40.0}, "styles": {"keep": {"class": "fast", "draw": 20}}}, os.path.join(td, "b.json"))
check(out["reference"]["calibration"] == 40.0, "the reference calibration is kept")
check(out["styles"]["zz"]["draw"] == bench.budget_for(20.0, 100.0, cls="2d")["draw"], f"a run on a machine twice as slow is budgeted at half: {out['styles']['zz']}")
check("keep" in out["styles"], "unmeasured styles are kept")
print("✓ bench: write_budgets keeps the reference")
