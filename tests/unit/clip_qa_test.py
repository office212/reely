#!/usr/bin/env python3
"""
clip_qa_test.py — `reely qa` hears clipping (stage 10): a flat top — three or more samples in a row at full scale on one
channel — is a waveform cut off by a gain stage or the codec, an error with its time and scene; a peak that touches full
scale once is not. Pure arrays first, then a WAV through ffmpeg (qa.decoded_audio), as a recorded file would be read.
Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))
import qa  # noqa: E402

FAILED = []


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


SR = 48000
t = np.arange(SR) / SR
clean = 0.89 * np.sin(2 * np.pi * 440 * t)
check(qa.clipping([clean, clean], SR) == [], "a sine at −1 dBFS: no flat top")
touch = clean.copy()
touch[1000] = 1.0
check(qa.clipping([touch, clean], SR) == [], "one sample at full scale is a peak that touched, not clipping")
hot = np.clip(1.6 * np.sin(2 * np.pi * 440 * t), -1, 1)
got = qa.clipping([clean, hot], SR)
check(len(got) > 400 and all(c == 1 for _, _, c in got), f"a sine driven 4 dB into the rail clips on every half cycle of its channel ({len(got)})")
check(got and got[0][0] < 0.002 and got[0][1] >= qa.CLIP_RUN, f"the first flat top is near the start: {got[:1]}")
burst = clean.copy()
burst[24000:24005] = -1.0
got = qa.clipping([burst], SR)
check(got == [(0.5, 5, 0)], f"a five-sample flat top at 0.5 s on the left: {got}")
check(qa.clipping([burst], SR, run=6) == [], "a run shorter than `run` is not counted")

# through ffmpeg, as qa reads a recorded file: 16-bit full scale is 32767 / 32768 of 1
with tempfile.TemporaryDirectory() as d:
    for name, x, want in (("clean", clean, 0), ("hot", hot, 1)):
        p = Path(d) / f"{name}.wav"
        with wave.open(str(p), "wb") as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(SR)
            pcm = np.round(np.stack([x, x], axis=1) * 32767).astype("<i2")
            w.writeframes(pcm.tobytes())
        chs, sr = qa.decoded_audio(p)
        check(chs is not None and sr == SR and len(chs[0]) == SR, f"{name}: decoded at {sr} Hz, {None if chs is None else len(chs[0])} samples")
        n = len(qa.clipping(chs, sr)) if chs is not None else -1
        check((n > 0) == bool(want), f"{name}: {n} flat top(s) found in the decoded file")

sys.exit(1 if FAILED else 0)
