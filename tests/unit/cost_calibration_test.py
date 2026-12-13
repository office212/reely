#!/usr/bin/env python3
"""tools/_cost.py's records correction against the calibration data (tests/unit/cost_calibration.json): `reely check`'s
scene estimates set against the segments record.py wrote for the same builds — eleven videos, nine styles, a boil.
  - the data shows the bug: the raw model over-predicts the neon video (videos/neuron.scene.js) by more than 1.6×;
  - RECORDS_FIT is what fit_records() makes of the data (so the constants are measured, not tuned by hand);
  - corrected, every video's projection is within 0.75–1.33× its recording, and most scenes within ± 30 %;
  - fitted without a video, the correction still predicts that video better than the raw model (leave-one-out);
  - a still scene is never made dearer than the fit's lowest MAD allows, nor a boil cheaper than its highest."""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import _cost as C  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


DATA = json.loads((ROOT / "tests" / "unit" / "cost_calibration.json").read_text(encoding="utf-8"))
rows = DATA["rows"]
videos = sorted({r["video"] for r in rows})
check(DATA["format"] == "reely-cost-calibration/1" and len(videos) >= 10 and len({r["style"] for r in rows}) >= 8, f"the data: {len(videos)} videos")


def ratio(rs, pred):
    """The projection of a video (seconds-weighted kbit/s) predicted ÷ recorded."""
    return sum(pred(r) * r["seconds"] for r in rs) / sum(r["real"] * r["seconds"] for r in rs)


def fixed(fit):
    return lambda r: r["raw"] / C.records_factor(r["stillMad"], r["style"], fit)


raw = lambda r: r["raw"]  # noqa: E731
by = {v: [r for r in rows if r["video"] == v] for v in videos}
check(ratio(by["neuron"], raw) > 1.6, f"the raw model over-predicts the neon video: {ratio(by['neuron'], raw):.2f}×")

fit = C.fit_records(rows)
for k in ("A", "B", "OFF"):
    check(abs(fit[k] - C.RECORDS_FIT[k]) < 1e-3, f"RECORDS_FIT.{k} is the fit of the data: {C.RECORDS_FIT[k]} vs {fit[k]}")
check(tuple(C.RECORDS_FIT["MAD"]) == tuple(fit["MAD"]) and C.RECORDS_FIT["STYLE"] == fit["STYLE"], f"its MAD range and style residuals too: {fit}")

after = {v: ratio(rs, fixed(C.RECORDS_FIT)) for v, rs in by.items()}
before = {v: ratio(rs, raw) for v, rs in by.items()}
check(all(0.75 <= x <= 1.33 for x in after.values()), "every video within 0.75–1.33× once corrected: " + ", ".join(f"{v} {before[v]:.2f}→{after[v]:.2f}" for v in videos))
check(abs(math.log(after["neuron"])) < abs(math.log(before["neuron"])) / 3, f"neuron: {before['neuron']:.2f}× → {after['neuron']:.2f}×")
within = sum(1 for r in rows if abs(math.log(fixed(C.RECORDS_FIT)(r) / r["real"])) <= math.log(1.3)) / len(rows)
check(within >= 0.7, f"scenes within ± 30 %: {within:.0%}")
spread = lambda d: max(abs(math.log(x)) for x in d.values())  # noqa: E731
check(spread(after) < spread(before), f"the worst video is nearer: {math.exp(spread(before)):.2f} → {math.exp(spread(after)):.2f}")

# leave one video out: the correction fitted on the other ten still predicts it better on the whole
err_raw = err_cv = 0.0
for v in videos:
    f = C.fit_records([r for r in rows if r["video"] != v])
    err_raw += math.log(ratio(by[v], raw)) ** 2
    err_cv += math.log(ratio(by[v], fixed(f))) ** 2
check(err_cv < err_raw / 2, f"leave-one-out: squared log error {err_raw:.3f} → {err_cv:.3f}")

# the under-projection of halftone and origami (2026-12-13): with the fit of 2026-12-10 the halftone video hiccup came out
# at 0.79× its recording (65 MB projected, 82 MB recorded) and origami's volcano at 0.82× — under is the dangerous side,
# a file over its budget. Their own residuals now raise them, and the worst under-projection is nearer than it was.
OLD = {"A": 1.0097, "B": 0.338, "OFF": 0.5, "MAD": (0.25, 4.617), "STYLE": {"neon": 1.235, "watercolor": 0.857}}
was = {v: ratio(rs, fixed(OLD)) for v, rs in by.items()}
for v in ("hiccup", "volcano", "neuron-origami", "volcano-halftone"):
    check(was[v] < 0.9 and 0.9 <= after[v] <= 1.1, f"{v}: {was[v]:.2f}× → {after[v]:.2f}× (within ± 10 % now)")
check(C.RECORDS_FIT["STYLE"].get("halftone", 1) < 1 and C.RECORDS_FIT["STYLE"].get("origami", 1) < 1, "halftone and origami cost more than their MAD says")
check(min(after.values()) > min(was.values()) and min(after.values()) >= 0.84, f"the worst under-projection: {min(was, key=was.get)} {min(was.values()):.2f}× → {min(after, key=after.get)} {min(after.values()):.2f}×")
check(sum(abs(math.log(x)) for x in after.values()) < sum(abs(math.log(x)) for x in was.values()), "on the whole nearer than the fit of 2026-12-10")

lo, hi = C.RECORDS_FIT["MAD"]
check(C.records_factor(0.0) == C.records_factor(lo) and C.records_factor(50.0) == C.records_factor(hi), "no extrapolation beyond the data's MAD range")
check(C.records_factor(1.0, "neon") != C.records_factor(1.0, "flat") or not C.RECORDS_FIT["STYLE"], "a style residual applies by name")

print(f"{'✓' if not bad else '✗'} cost calibration: {bad} failures · " + ", ".join(f"{v} {before[v]:.2f}→{after[v]:.2f}" for v in videos))
sys.exit(1 if bad else 0)
