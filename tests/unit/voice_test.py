#!/usr/bin/env python3
"""
voice_test.py — tools/_voice.py (the narration's voice measured for lip-sync and stress, modules/kinetic.js) on signals
synthesised here, and build.py's side: the page carries window.__VOICE__ only when the scene file reads it.

  level      a loud tone reads 99, a tone 12 dB under it about a quarter, silence 0
  centroid   a 400 Hz tone is dark (round), a 4 kHz tone bright (wide); silence has none
  hop        one value per 10 ms, the first on t = 0
  pure       the same samples give the same numbers
  readers    a kinetic block, act:, lips: or a waveform in the shot read the voice; react: and a comment do not
  build      tests/kinetic.scene.js embeds it, tests/smoke.scene.js does not

Run: python3 tests/unit/voice_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import build  # noqa: E402
from tools import _voice as V  # noqa: E402

failed = []


def check(ok, msg):
    if not ok:
        failed.append(msg)
        print("✗", msg)


sr = V.SR
t = np.arange(int(sr * 0.5)) / sr
loud = 0.5 * np.sin(2 * np.pi * 400 * t)
quiet = 0.125 * np.sin(2 * np.pi * 4000 * t)
sig = np.concatenate([loud, np.zeros(int(sr * 0.2)), quiet])
amp, cen = V.measure(sig)
check(len(amp) == int(len(sig) / (V.HOP * sr)) + 1, f"one value per hop: {len(amp)}")
mid = lambda a, b: int(round((a + b) / 2 / V.HOP))  # noqa: E731
check(amp[mid(0.1, 0.4)] == 99, f"the loud tone reads 99 (got {amp[mid(0.1, 0.4)]})")
q = amp[mid(0.8, 1.1)]
check(15 <= q <= 35, f"a tone 12 dB under reads about a quarter (got {q})")
check(amp[mid(0.55, 0.65)] == 0 and cen[mid(0.55, 0.65)] == 0, "silence: level 0, no centroid")
c1, c2 = cen[mid(0.1, 0.4)] * V.CEN_STEP, cen[mid(0.8, 1.1)] * V.CEN_STEP
check(300 <= c1 <= 600, f"a 400 Hz tone's centroid is dark (got {c1} Hz)")
check(3600 <= c2 <= 4400, f"a 4 kHz tone's centroid is bright (got {c2} Hz)")
check(V.measure(sig) == (amp, cen), "the same samples give the same numbers")

for src, want in [("block: { type: 'kinetic' }", True), ("kinetic: 'slam'", True), ("actor: { act: 'auto' }", True), ("actor: { lips: true }", True),
                  ("graphics: [{ type: 'waveform' }]", True), ("shot: 'man in the studio, a glowing waveform'", True),
                  ("// a waveform of the mix", False),
                  ("react: { block: { scale: 'onset' } }", False), ("type: 'figure'", False)]:
    check(bool(V.VOICE_READERS.search(src)) == want, f"VOICE_READERS on {src!r} should be {want}")

with tempfile.TemporaryDirectory() as tmp:
    for name, want in [("kinetic", True), ("smoke", False)]:
        try:
            build.build(ROOT / "tests" / f"{name}.scene.js", out_dir=tmp, quiet=True)
            html = (Path(tmp) / name / "index.html").read_text(encoding="utf-8")
            check(("window.__VOICE__=" in html) == want, f"tests/{name}.scene.js: window.__VOICE__ {'missing' if want else 'embedded'}")
        except build.BuildError as e:
            check(False, f"tests/{name}.scene.js does not build: {e}")

sys.exit(1 if failed else 0)
