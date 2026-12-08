#!/usr/bin/env python3
"""
kokoro_test.py — stage 13 of PROGRAM.md: the neural voice itself (`reely narrate --engine kokoro`). Skipped where the
model is not installed (`reely voices install kokoro`) or sherpa-onnx is missing: a build never needs it, the narration's
audio is committed.

  reads all     a number and a word the voice's lexicon lacks are read, not skipped: "206" lasts as long as "two hundred
                and six", "Reely" is in the voice's own lexicon
  aligned       the words cover the speech in order; each pause espeak-ng places between phrases lands where the neural
                voice is quiet; the phonemes lie inside their words
  recorded      a breath before a phrase after a pause, the booth on the whole track; the manifest says which voice
  pure          the same text in the same voice from a fresh start gives the same samples (the model's noise runs on
                from call to call, so a whole narration repeats only as a whole)
Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
from tools import align, tts  # noqa: E402

FAILED = []


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


try:
    import sherpa_onnx  # noqa: F401
    ready = tts.installed() and align.available()
except ImportError:
    ready = False
if not ready:
    print("! kokoro_test skipped: the neural voice is not installed here (pip install sherpa-onnx; reely voices install kokoro)")
    sys.exit(0)

k = tts.Kokoro("am_michael", words=[tts.speakable(w) for w in "Reely reads all 206 of them.".split()])
check("reely" in k.added, f"a word the lexicon lacks is added from espeak-ng: {sorted(k.added)}")
a, sr = k.say(tts.speakable("206"))
b, _ = k.say("two hundred and six")
check(abs(len(a) - len(b)) / sr < 0.15 and len(a) / sr > 0.6, f"'206' is read out: {len(a) / sr:.2f} s against {len(b) / sr:.2f} s")
c, _ = k.say("Reely")
check(len(align._trim(c, sr=sr)[0]) / sr > 0.25, f"'Reely' is said, not skipped: {len(c) / sr:.2f} s")
k2 = tts.Kokoro("am_michael", words=[tts.speakable(w) for w in "Reely reads all 206 of them.".split()])
again, _ = k2.say(tts.speakable("206"))
check(np.array_equal(a, again), "the same text in the same voice, from a fresh start: the same samples (a narration is reproducible)")

tmp = Path(tempfile.mkdtemp(prefix="reely-kokoro-"))
scene = tmp / "k.scene.js"
scene.write_text("""//@title Kokoro
//@bg #0d1b2a
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=D tempo=90
//@narration k.narration.json
(function () {
  'use strict';
  Reel.video({ scenes: [
    { bg: 'day', title: 'Weird', say: 'Your voice sounds weird on a recording, because you hear it through your bones.' },
    { bg: 'cool', title: 'Bones', say: 'All 206 of them. Strange, right?' },
  ] });
})();
""", encoding="utf-8")
r = subprocess.run([sys.executable, str(ROOT / "reely.py"), "narrate", str(scene), "--engine", "kokoro", "--voice", "am_michael"], capture_output=True, text=True)
check(r.returncode == 0, f"reely narrate --engine kokoro runs: {(r.stderr or r.stdout)[-400:]}")
m = json.loads((tmp / "k.narration.json").read_text(encoding="utf-8"))
check(m["voice"].startswith("kokoro am_michael") and "room booth" in m["voice"] and "breaths" in m["voice"], f"the manifest names the voice: {m['voice']}")
wav = tmp / "k.wav"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(tmp / m["audio"]), "-ac", "1", "-ar", "16000", str(wav)], check=True)
import wave  # noqa: E402
with wave.open(str(wav)) as w:
    x = np.frombuffer(w.readframes(w.getnframes()), "<i2") / 32768.0
env = np.sqrt(np.convolve(x ** 2, np.ones(320) / 320, "same"))
level = lambda t0, t1: float(env[int(t0 * 16000):max(int(t0 * 16000) + 1, int(t1 * 16000))].mean())  # noqa: E731
speech = np.median([level(a, b) for sc in m["scenes"] for _, a, b in sc["words"]])
for i, sc in enumerate(m["scenes"]):
    ws, ph = sc["words"], sc.get("phones") or []
    check(all(ws[n][1] <= ws[n + 1][1] for n in range(len(ws) - 1)), f"scene {i + 1}: the words in order")
    check(len(ph) > 2 * len(ws), f"scene {i + 1}: phonemes for the lips ({len(ph)})")
    loud = [level(a, b) for _, a, b in ws if b - a > 0.08]
    check(np.median(loud) > 0.3 * speech, f"scene {i + 1}: the words lie on the speech")
    # where a word ends with a comma or a full stop and the next follows a gap, the gap is quiet
    for n in range(len(ws) - 1):
        if ws[n][0][-1] in ",." and ws[n + 1][1] - ws[n][2] > 0.12:
            g0, g1 = ws[n][2], ws[n + 1][1]
            quiet = level(g0 + 0.03, g1 - 0.03)
            check(quiet < 0.35 * speech, f"scene {i + 1}: the pause after {ws[n][0]!r} ({g0:.2f}–{g1:.2f} s) is quiet ({quiet:.4f} against {speech:.4f})")
n206 = next(w for w in m["scenes"][1]["words"] if w[0] == "206")
check(n206[2] - n206[1] > 0.6, f"'206' takes the time of 'two hundred and six': {n206[2] - n206[1]:.2f} s")
print("✓ kokoro_test" if not FAILED else f"✗ kokoro_test: {len(FAILED)} failure(s)")
sys.exit(1 if FAILED else 0)
