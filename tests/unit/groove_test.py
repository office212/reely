#!/usr/bin/env python3
"""
groove_test.py — tools/groove.py (`reely narrate --groove`: the narration's stressed syllables onto the beat grid) on data
and signals made here.

  alignment   placing phrases lands more stressed onsets within 40 ms of a line than the natural layout, and never fewer
  bounds      every stretch is within ±6 % (0 without --stretch), every start inside [lo, hi]; phrases never overlap
  onsets      a stressed word's onset is the level's attack, a function word is never stressed
  wsola       the length scales by the factor, the pitch stays (a 220 Hz tone is still 220 Hz), factor 1 is the identity
  fraction    the share of onsets on the grid
  phrases     a finished recording's words split at breaths over 0.15 s

Run: python3 tests/unit/groove_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import random
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import groove as G  # noqa: E402

failed = []


def check(ok, msg):
    if not ok:
        failed.append(msg)
        print("✗", msg)


# ── alignment and bounds: forty random phrases laid out in order, as `reely narrate` does ──
beat = 60 / 96
lines = [round(k * beat / 2, 6) for k in range(400)]  # half-beats
rng = random.Random(7)
t, prev_end, before, after = 1.0, -1e9, [], []
for _ in range(40):
    length = rng.uniform(0.8, 2.6)
    ons = sorted(rng.uniform(0.05, length - 0.1) for _ in range(rng.randint(1, 4)))
    gap = rng.choice([0.2, 0.34, 1.6])
    lo = max(prev_end + G.MIN_GAP, t - max(0.0, t - prev_end - G.MIN_GAP))
    start, f, hits = G.place(ons, t, lo, t + beat / 2, lines, beat / 2)
    nat_hits = sum(G.nearest(lines, t + o) <= G.TOL for o in ons)
    check(hits >= nat_hits, f"a phrase lost onsets on the grid: {hits} < {nat_hits}")
    check(abs(f - 1) <= G.MAX_STRETCH + 1e-9, f"stretch {f} outside ±6 %")
    check(lo - 1e-9 <= start <= t + beat / 2 + 1e-9, f"start {start} outside [{lo}, {t + beat / 2}]")
    check(start >= prev_end + G.MIN_GAP - 1e-9, f"phrases overlap: starts {start}, the one before ends {prev_end}")
    before += [t + o for o in ons]
    after += [start + f * o for o in ons]
    prev_end = start + f * length
    t = prev_end + gap
fb, fa = G.fraction(before, lines), G.fraction(after, lines)
check(fa >= fb + 0.25, f"the groove should land far more onsets on the grid: {fb:.2f} → {fa:.2f}")
check(fa >= 0.6, f"after the groove most onsets are on the grid: {fa:.2f}")

# an onset exactly between two lines, ±6 % at most: a stretch-only placement (no room to move) still reaches one
s, f, hits = G.place([0.0, 1.0 + beat / 4], 10.0, 10.0, 10.0, lines, beat / 2)
check(s == 10.0 and abs(f - 1) <= 0.06 + 1e-9, f"held start, bounded stretch: {s}, {f}")
s, f, hits = G.place([0.3, 0.9], 5.0, 5.0, 5.3, lines, beat / 2, stretch=0)
check(f == 1.0, f"--stretch off: no stretch ({f})")
s, f, hits = G.place([0.3, 0.9], 5.0, 5.2, 4.9, lines, beat / 2)
check(s == 5.2, f"hi < lo: the phrase waits at lo ({s})")
s, f, hits = G.place([], 5.0, 4.9, 5.3, lines, beat / 2)
check((s, f) == (5.0, 1.0), f"no stressed onset: the phrase stays ({s}, {f})")

# ── stressed onsets ──
hop = 0.01
amp = [0] * 200
for a, b, lvl in ((10, 40, 90), (50, 60, 20), (80, 130, 80)):
    for k in range(a, b):
        amp[k] = lvl if k > a + 3 else lvl * (k - a) / 4
ons = G.stressed_onsets([["Water", 0.08, 0.4], ["is", 0.5, 0.6], ["frozen.", 0.78, 1.3]], amp, hop)
check(len(ons) == 2, f"two content words stressed, the function word not: {ons}")
check(all(abs(o - e) <= 0.03 for o, e in zip(ons, (0.11, 0.81))), f"onsets at the attack: {ons}")
check(G.stressed_onsets([["the", 0, 0.2], ["of", 0.3, 0.4]], amp, hop) == [], "function words carry no stress")
check(G.stressed_onsets([["Ice", 0.2, 0.4]], [], hop) == [0.2], "without a level a content word's start counts")

# ── wsola ──
sr = 16000
x = 0.5 * np.sin(2 * np.pi * 220 * np.arange(sr) / sr)
for fac in (0.94, 1.06):
    y = G.wsola(x, fac, sr)
    check(abs(len(y) - round(len(x) * fac)) <= 1, f"wsola {fac}: length {len(y)} for {len(x)}")
    mid = y[2000:-2000]
    zc = np.sum((mid[:-1] < 0) & (mid[1:] >= 0)) / (len(mid) / sr)
    check(abs(zc - 220) < 3, f"wsola {fac}: the pitch moved to {zc:.1f} Hz")
    check(np.sqrt(np.mean(mid ** 2)) > 0.3, f"wsola {fac}: the level fell")
check(np.array_equal(G.wsola(x, 1.0, sr), x), "factor 1 is the identity")
check(np.array_equal(G.wsola(x, 1.04, sr), G.wsola(x, 1.04, sr)), "wsola is deterministic")

# ── fraction, phrases ──
check(G.fraction([0.0, 0.31, 0.5], [0.0, 0.3125]) == 2 / 3, "fraction counts within 40 ms")
check(G.fraction([], lines) is None, "no onsets: no fraction")
check(G.phrases_of([("a", 0, 0.2), ("b", 0.25, 0.5), ("c", 0.8, 1.0)]) == [[0, 1], [2, 2]], "a breath over 0.15 s splits phrases")

sys.exit(1 if failed else 0)
