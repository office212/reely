#!/usr/bin/env python3
"""
tension_test.py — tools/tension.py's pure parts (the browser side is tests/browser/tension.py).

  spread         values → 0…1 between their 10th and 95th percentiles; a flat run is all 0
  smooth         a centred moving mean over a second keeps the length and the mean of a step
  loudness       a −6 dBFS sine reads −9 dB RMS; silence reads −140
  disagreements  a span apart for a second or more is found (scene, side, means); a shorter one, or one under the
                 threshold, is not; 'over' and 'under' are told apart
  advice         names the time, the scene and what to do

Run: python3 tests/unit/tension_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import tension as T  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


def main():
    s = T.spread(list(range(101)))
    check(abs(s[10]) < 1e-9 and abs(s[95] - 1) < 1e-9 and abs(s[0]) < 1e-9 and abs(s[100] - 1) < 1e-9, f"spread: {s[[0, 10, 95, 100]]}")
    check(not T.spread([3, 3, 3]).any(), "spread: a flat run is not all 0")
    step = [0.0] * 10 + [1.0] * 10
    m = T.smooth(step, 0.5)
    check(len(m) == 20 and abs(m.mean() - 0.5) < 0.06 and m[0] == 0 and m[-1] == 1, f"smooth: {m}")
    sr = 48000
    t = np.arange(sr * 2) / sr
    x = 0.5 * np.sin(2 * np.pi * 440 * t)
    db = T.loudness(np.stack([x, x], axis=1), sr, [0.5, 1.0, 1.5])
    check(all(abs(v + 9.03) < 0.1 for v in db), f"loudness of a −6 dBFS sine: {db}")
    check(T.loudness(np.zeros((sr, 2)), sr, [0.5]) == [-140.0], "loudness of silence")
    times = [k * 0.5 for k in range(24)]
    starts = [0, 3, 6, 9, 12]
    designed = [0.5] * 24
    measured = [0.5] * 24
    for k in range(13, 16):  # 6.5–8.0 s: 0.8 under
        measured[k] = 0.1
    measured[2] = 1.0  # a lone half second over: too short
    for k in range(19, 22):  # 9.5–11.0 s: 0.3 over, under the threshold
        measured[k] = 0.8
    found = T.disagreements(times, designed, measured, starts)
    check(len(found) == 1, f"disagreements: {found}")
    if found:
        f = found[0]
        check((f["from"], f["to"], f["scene"], f["side"], f["designed"], f["measured"]) == (6.5, 8.0, 3, "under", 0.5, 0.1), f"the span: {f}")
        line = T.advice(f)
        check("6.5–8.0 s (scene 3)" in line and "calmer" in line, line)
    over = T.disagreements(times, [0.1] * 24, [0.9] * 24, starts)
    check(len(over) == 1 and over[0]["side"] == "over" and over[0]["to"] == 12 and "hold scene" in T.advice(over[0]), f"over: {over}")
    print("✓ tension_test: all checks passed" if not FAILS else f"✗ tension_test: {len(FAILS)} failed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
