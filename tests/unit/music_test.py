#!/usr/bin/env python3
"""
music_test.py — tools/music.py (`reely music`): the genre scores rendered by Node and measured here.

  measures    the sheet's own instruments on signals made here: a click track's tempo, a scale's key, a sine's balance
  sheet       twelve genres, 30 s each: every one at −16 ± 0.5 LUFS and under −0.9 dBFS with no sample at full scale,
              inside its balance bounds, at its written tempo and in its written key, its onsets on the grid — and no
              two genres measure alike (the same check as `reely music sheet --check`)
  same        the same options give the same WAV, byte for byte; a loop's seam closes
  errors      an unknown genre is one line with the spelling that works

Run: python3 tests/unit/music_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import hashlib
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import music as M  # noqa: E402

failed = []


def check(ok, msg):
    if not ok:
        failed.append(msg)
        print("✗ " + msg)
    return ok


def main():
    sr = 48000
    t = np.arange(sr * 12) / sr
    # ── the measures on known signals ──
    click = np.zeros(len(t))
    for k in range(int(12 / 0.5)):
        i = int(k * 0.5 * sr)
        click[i:i + 600] += np.hanning(600) * np.sin(2 * np.pi * 1800 * t[:600])
    x = np.stack([click, click], axis=1)
    bpm = M.tempo_of(x, sr)
    check(bpm is not None and min(abs(bpm - 120), abs(bpm - 60)) < 1.5, f"a click every 0.5 s measures 120 BPM (or its half): {bpm}")
    notes = [57, 59, 60, 62, 64, 65, 67, 69, 64, 60, 57, 64]  # A minor, home on A
    tone = np.concatenate([np.sin(2 * np.pi * 440 * 2 ** ((n - 69) / 12) * t[:sr]) * np.hanning(sr) for n in notes])
    y = np.stack([tone, tone], axis=1)
    key, _ = M.key_of(y, sr)
    check(M.relative(key, "Am"), f"an A minor line measures A minor or its relative: {key}")
    check(M.in_scale(y, sr, [9, 11, 0, 2, 4, 5, 7]) > 0.8, "its chroma is on A minor's notes")
    check(M.in_scale(y, sr, [10, 0, 1, 3, 5, 6, 8]) < 0.6, "and not on B flat minor's")
    low = np.stack([np.sin(2 * np.pi * 80 * t)] * 2, axis=1)
    b = M.balance(low, sr)
    check(b["low"] > 0.95 and b["high"] < 0.01, f"an 80 Hz sine is all low: {b}")
    check(abs(M.lufs(low * 0.1, sr) - M.lufs(low * 0.05, sr) - 6.02) < 0.1, "half the amplitude is 6 LU down")

    # ── the sheet ──
    with tempfile.TemporaryDirectory(prefix="reely-music-") as tmp:
        tmp = Path(tmp)
        rows = M.sheet(tmp, seconds=30.0)
        check(len(rows) == 12, f"twelve genres: {[m['genre'] for m in rows]}")
        for bad in M.check(rows):
            check(False, bad)
        for m in rows:
            check(m["clipped"] == 0, f"{m['genre']}: no sample at full scale")
            check(m["renderMs"] < 20000, f"{m['genre']}: 30 s rendered in {m['renderMs']} ms")
        if len(rows) == 12:
            f = np.array([M.features(m) for m in rows])
            d = np.linalg.norm(f[:, None] - f[None], axis=2) + np.eye(12) * 9
            i, j = np.unravel_index(d.argmin(), d.shape)
            print(f"  the two genres that measure closest: {rows[i]['genre']} · {rows[j]['genre']} ({d.min():.2f}; the bar is {M.MIN_DISTANCE})")
        # ── the same bytes, and a loop ──
        a, b2 = tmp / "a.wav", tmp / "b.wav"
        M.render({"genre": "funk", "key": "E"}, 8, a, seed=3)
        M.render({"genre": "funk", "key": "E"}, 8, b2, seed=3)
        check(hashlib.sha256(a.read_bytes()).digest() == hashlib.sha256(b2.read_bytes()).digest(), "the same options give the same WAV")
        M.render({"genre": "funk", "key": "E"}, 8, b2, seed=4)
        check(a.read_bytes() != b2.read_bytes(), "another seed gives another score")
        lp = tmp / "loop.wav"
        info = M.render({"genre": "synthwave"}, 10, lp, loop=True)
        m = M.measure(lp, info)
        check(info["loop"] and m["seam"]["ok"], f"a loop's seam closes: {m.get('seam')}")
        check(abs(m["seconds"] - info["duration"]) < 1e-3 and abs(info["duration"] / (240 / info["tempo"]) - info["bars"]) < 1e-6, "a loop is whole bars long")
        us = tmp / "user.wav"
        info = M.render({"genre": "pop", "progression": "Am F C G", "melody": "E4 q, G4 e, A4 e, r q, C5 q"}, 16, us)
        m = M.measure(us, info)
        check(info["key"] == "Am" and m["keyOk"], f"a written progression in A minor measures in key: {m['key']} (in scale {m['inScale']})")
    try:
        M.render({"genre": "lofy"}, 4)
        check(False, "an unknown genre is refused")
    except M.MusicError as e:
        check("did you mean 'lofi'" in str(e), f"an unknown genre says the spelling that works: {e}")
    print("music_test: " + ("ok" if not failed else f"{len(failed)} failed"))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
