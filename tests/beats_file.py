#!/usr/bin/env python3
"""
beats_file.py — the drum loop of tests/beats_file.scene.js, made with numpy from a fixed seed: 100 BPM in 4/4, three bars
(7.2 s, a seamless loop: what rings past the end wraps round to the start). Kick on beats 1 and 3 (1 louder), snare on 2
and 4, hats on the eighths, a bass note on every bar line. Beat k sounds at k · 0.6 s exactly; bar 1 at 0.

    python3 tests/beats_file.py              write tests/beats_file.flac (11 kHz, 8 bits, lossless) and measure it with
                                              `reely beats tests/beats_file.scene.js` → tests/beats_file.beats.json
    python3 tests/beats_file.py out.wav      write the loop as a WAV elsewhere (tests/browser/beats.py does, at test time)

The committed .flac is this loop, sample for sample: tests/browser/beats.py makes it again and compares.
"""
import sys
import wave
from pathlib import Path

import numpy as np

SR, BPM, METER, BARS = 11025, 100.0, 4, 3
BEAT = 60.0 / BPM
LENGTH = BARS * METER * BEAT  # 7.2 s
HERE = Path(__file__).resolve().parent


def beats():
    """The true beat times of one pass of the loop (s)."""
    return [k * BEAT for k in range(BARS * METER)]


def loop():
    """One pass of the loop: float64 samples in −1…1 at SR, exactly LENGTH seconds long."""
    r = np.random.default_rng(7)
    n = int(round(LENGTH * SR))
    buf = np.zeros(n + SR)  # a second of overhang, folded back onto the start below

    def fade(y):
        return y * np.minimum(1, (len(y) - np.arange(len(y))) / (0.01 * SR))

    def put(at, y):
        i = int(round(at * SR))
        buf[i:i + len(y)] += y

    t35, t25, t08 = (np.arange(int(s * SR)) / SR for s in (0.35, 0.25, 0.08))
    for k, t in enumerate(beats()):
        pos = k % METER
        if pos in (0, 2):  # kick: a falling sine with a click on top
            y = np.sin(2 * np.pi * np.cumsum(50 + 90 * np.exp(-t35 / 0.03)) / SR) * np.exp(-t35 / 0.12)
            y[:33] += r.standard_normal(33) * 0.5 * np.exp(-np.arange(33) / 11)
            put(t, fade(y) * (1.0 if pos == 0 else 0.7))
        if pos in (1, 3):  # snare: noise and a tone
            put(t, 0.7 * fade(r.standard_normal(len(t25)) * np.exp(-t25 / 0.07) * 0.6 + np.sin(2 * np.pi * 190 * t25) * np.exp(-t25 / 0.04) * 0.5))
        for at, g in ((t, 0.25), (t + BEAT / 2, 0.15)):  # hats on the eighths: a metallic chord, not noise (it packs small)
            put(at, g * fade(sum(np.sin(2 * np.pi * f * t08) for f in (2051.0, 2873.0, 3581.0, 4127.0, 4789.0)) / 3 * np.exp(-t08 / 0.015)))
        if pos == 0:  # a bass note per bar: the harmonic change that marks beat 1
            tb = np.arange(int(METER * BEAT * 0.9 * SR)) / SR
            put(t, fade(0.25 * np.sin(2 * np.pi * (55.0, 73.4, 65.4)[k // METER] * tb) * np.minimum(1, tb / 0.01) * np.exp(-tb / 1.5)))
    y = buf[:n].copy()
    y[:SR] += buf[n:]  # the loop is seamless: the tail of its last bar rings on over its first
    return y / np.abs(y).max() * 0.7


def pcm16(y):
    """16-bit samples that carry 8 bits (a multiple of 256): FLAC stores the empty low bits for free (33 KB, not 66)."""
    return (np.round(np.clip(y, -1, 1) * 127) * 256).astype("<i2")


def write_wav(path, y=None):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm16(loop() if y is None else y).tobytes())
    return Path(path)


def main(argv):
    if argv:
        print(write_wav(argv[0]))
        return 0
    import subprocess
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        wav = write_wav(Path(tmp) / "loop.wav")
        flac = HERE / "beats_file.flac"
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav), "-map_metadata", "-1", "-fflags", "+bitexact",
                        "-flags:a", "+bitexact", "-c:a", "flac", "-compression_level", "12", str(flac)], check=True)
    print(flac, f"{flac.stat().st_size // 1024} KB")
    return subprocess.run([sys.executable, str(HERE.parent / "reely.py"), "beats", str(HERE / "beats_file.scene.js")]).returncode


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
