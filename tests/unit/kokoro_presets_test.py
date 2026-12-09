#!/usr/bin/env python3
"""
kokoro_presets_test.py — narration styles on the neural voice (tools/voicestyle.py through `reely voices say --preset`).
Skipped where the Kokoro model or sherpa-onnx is missing (tests/unit/voicestyle_test.py holds the espeak-ng draft to the
same rules everywhere).

  blends      a preset's speaker may be a blend of two: its embedding is written into a copy of the voice file and read
  different   trailer, hype and whisper read one sentence: hype at least 1.5 × as fast as trailer, trailer at least
              4 semitones under hype, whisper at least 2 LU quieter than hype, trailer's pauses longer
  timed       the words of each read are in order and inside it, and where the voice is: re-aligned on the processed
              audio (tools/align.py) they sit within 60 ms (median) of the timings the delivery's time map gave
Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import sys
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
    print("· kokoro presets: the model, sherpa-onnx or libespeak-ng is not here — skipped")
    sys.exit(0)

from tools import voices  # noqa: E402
from tools import voicestyle as VS  # noqa: E402

TEXT = "Ice is just *solid* water. So why does it float?"
rows = {}
for name in ("trailer", "hype", "whisper"):
    x, sr, words, label = voices.read(TEXT, name, "kokoro", room="none", no_breaths=True)
    rows[name] = VS.measure(x, sr, [w[0] for w in words])
    ts = [w[1] for w in words]
    check(ts == sorted(ts) and words[0][1] >= 0.19 and words[-1][2] <= len(x) / sr, f"{name}: the words in order, inside the read")
    lead = int(0.2 * sr)
    said = [tts.speakable(w[0]) for w in words]
    cut = 0
    for k, w in enumerate(words):  # the first sentence, re-aligned on the processed voice
        if w[0].rstrip("*").endswith("."):
            cut = k + 1
            break
    end = int((words[cut - 1][2] + 0.03) * sr)
    got, _ = align.timings(said[:cut], x[lead:end], sr)
    err = np.abs([g[1] + 0.2 - w[1] for g, w in zip(got, words[:cut])])
    check(np.median(err) < 0.06, f"{name}: the words are where the voice is (median {np.median(err) * 1000:.0f} ms, worst {err.max() * 1000:.0f} ms)")
    check("·" in label or name == "whisper", f"{name}: read by a blend of speakers ({label})")
t, h, w = rows["trailer"], rows["hype"], rows["whisper"]
check(h["rate"] > 1.5 * t["rate"], f"hype is fast, trailer slow: {h['rate']} against {t['rate']} wpm")
check(12 * np.log2(h["f0"] / t["f0"]) > 4, f"trailer is deep: {t['f0']} Hz under hype's {h['f0']} Hz")
check(w["lufs"] < h["lufs"] - 2, f"whisper is quiet: {w['lufs']} against {h['lufs']} LUFS")
check(t["pause_ratio"] > h["pause_ratio"] + 0.05, f"trailer pauses: {t['pause_ratio']} against {h['pause_ratio']}")
check(all(r["peak"] <= -1.4 for r in rows.values()), "no read peaks over −1.5 dBFS")

if FAILED:
    print(f"\n{len(FAILED)} check(s) failed")
    sys.exit(1)
print("✓ kokoro presets: blends, three reads that differ, words where the voice is")
