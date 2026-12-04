"""
_voice.py — the narration's voice, measured for the picture (modules/kinetic.js): what the actor's mouth and the kinetic
type's stress read. build.py embeds it as window.__VOICE__ when a scene file uses them (VOICE_READERS below).

Every HOP seconds, in a window of WINDOW seconds centred on that instant (mono, SR Hz, decoded by ffmpeg):

  amp   the RMS level against the recording's own loud speech (its 98th percentile of the frames over the floor) → 0…99
  cen   the spectral centroid of 80 Hz – 8 kHz, in steps of CEN_STEP Hz → 0…160 (0 where the frame is silent)

A pure function of the file's bytes: the same recording gives the same numbers (tests/unit/voice_test.py).
"""
import re
import shutil
import subprocess

SR = 16000
HOP = 0.01  # 100 values a second: a mouth moves faster than the 24 fps frame, so the player averages around its instant
WINDOW = 0.03
CEN_STEP = 50.0
FLOOR = 0.004  # RMS under this (about −48 dBFS) is silence: no centroid
FORMAT = "reely-voice/1"

# A scene file that reads the voice: a kinetic block or scene key, an actor that acts or moves its lips.
VOICE_READERS = re.compile(r"""\bkinetic\b|\bact\s*:|\blips\s*:""")


class VoiceError(Exception):
    pass


def decode(path, sr=SR):
    """The file as mono float32 samples at `sr` Hz (numpy). ffmpeg does the decoding."""
    import numpy as np
    exe = shutil.which("ffmpeg")
    if not exe:
        raise VoiceError("ffmpeg is needed to measure the narration's voice for lip-sync and stress — install it and build again")
    r = subprocess.run([exe, "-hide_banner", "-loglevel", "error", "-i", str(path), "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"], capture_output=True)
    if r.returncode != 0:
        raise VoiceError(f"{path}: ffmpeg cannot decode it — {r.stderr.decode('utf-8', 'replace').strip()[-300:]}")
    return np.frombuffer(r.stdout, dtype="<f4").astype(np.float64)


def measure(mono, sr=SR, hop=HOP, window=WINDOW):
    """(amp 0…99, cen 0…160) per hop of `mono`: lists of ints. Pure: no file, no clock."""
    import numpy as np
    mono = np.asarray(mono, dtype=np.float64)
    n = max(1, int(round(window * sr)))
    step = hop * sr
    count = int(len(mono) / step) + 1
    pad = np.concatenate([np.zeros(n), mono, np.zeros(n)])
    starts = (np.arange(count) * step).round().astype(np.int64) + n - n // 2
    idx = starts[:, None] + np.arange(n)[None, :]
    frames = pad[idx] * np.hanning(n)[None, :]
    rms = np.sqrt((frames ** 2).mean(axis=1) / 0.375)  # the Hann window's mean square is 3/8: a steady tone reads its own RMS
    spec = np.abs(np.fft.rfft(frames, axis=1))
    freqs = np.fft.rfftfreq(n, 1.0 / sr)
    band = (freqs >= 80) & (freqs <= 8000)
    mag = spec[:, band]
    tot = mag.sum(axis=1)
    cen = np.where(tot > 0, (mag * freqs[band][None, :]).sum(axis=1) / np.maximum(tot, 1e-12), 0.0)
    loud = rms[rms > FLOOR]
    ref = float(np.percentile(loud, 98)) if loud.size else 1.0
    amp = np.clip(np.round(rms / max(ref, 1e-9) * 99), 0, 99).astype(int)
    cq = np.where(rms > FLOOR, np.clip(np.round(cen / CEN_STEP), 0, 160), 0).astype(int)
    return amp.tolist(), cq.tolist()


def voice_of(path):
    """window.__VOICE__ for a narration recording: { format, hop, cenStep, amp: [...], cen: [...] }."""
    amp, cen = measure(decode(path))
    return {"format": FORMAT, "hop": HOP, "cenStep": CEN_STEP, "amp": amp, "cen": cen}
