"""
_voice.py — the narration's voice, measured for the picture (modules/kinetic.js): what the actor's mouth and the kinetic
type's stress read. build.py embeds it as window.__VOICE__ when a scene file uses them (VOICE_READERS below).

Every HOP seconds, in a window of WINDOW seconds centred on that instant (mono, SR Hz, decoded by ffmpeg):

  amp   the RMS level against the recording's own loud speech (its 98th percentile of the frames over the floor) → 0…99
  cen   the spectral centroid of 80 Hz – 8 kHz, in steps of CEN_STEP Hz → 0…160 (0 where the frame is silent)
  pitch only for modules/voicescore.js (`voice_of(path, pitch=True)`): the voice's fundamental in half-semitones —
        2 × its MIDI note, 0 where the frame is silent or unvoiced (normalised autocorrelation over PITCH_WINDOW, 70–400 Hz)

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

# A scene file that reads the voice: a kinetic block or scene key, an actor that acts or moves its lips, the edit's
# stressed words (punch, coverage), a waveform in a realistic shot (stage 18: it moves with the voice).
VOICE_READERS = re.compile(r"""\bkinetic\b|\bact\s*:|\blips\s*:|\bvoicescore\s*:|\bpunch\s*:|\bcoverage\s*:|['"]waveform['"]|\bshot\s*:\s*['"][^'"\n]*\bwave ?form\b""")
# A scene file whose score listens to the voice (modules/voicescore.js): it needs the pitch as well.
PITCH_READERS = re.compile(r"""\bvoicescore\s*:""")
PITCH_WINDOW = 0.04  # two periods of a 50 Hz voice
PITCH_RANGE = (70.0, 400.0)
VOICED = 0.45  # the normalised autocorrelation's peak a voiced frame reaches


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


def pitch_track(mono, sr=SR, hop=HOP, window=PITCH_WINDOW):
    """The fundamental per hop of `mono` in half-semitones (2 × MIDI note, rounded); 0 where silent or unvoiced. Pure."""
    import numpy as np
    mono = np.asarray(mono, dtype=np.float64)
    n = max(8, int(round(window * sr)))
    step = hop * sr
    count = int(len(mono) / step) + 1
    pad = np.concatenate([np.zeros(n), mono, np.zeros(n)])
    starts = (np.arange(count) * step).round().astype(np.int64) + n - n // 2
    lo, hi = int(sr / PITCH_RANGE[1]), int(np.ceil(sr / PITCH_RANGE[0]))
    size = 1 << int(np.ceil(np.log2(2 * n)))
    w = np.hanning(n)
    wac = np.array([np.dot(w[:n - k], w[k:]) for k in range(hi + 2)])
    wac = np.maximum(wac / wac[0], 1e-3)  # the window's own autocorrelation divides out: a steady tone reads ≈ 1 at its period
    out = np.zeros(count, dtype=int)
    for a in range(0, count, 2048):  # in blocks: a long narration needs no huge matrix
        idx = starts[a:a + 2048, None] + np.arange(n)[None, :]
        fr = pad[idx]
        fr = fr - fr.mean(axis=1, keepdims=True)
        rms = np.sqrt((fr ** 2).mean(axis=1))
        spec = np.fft.rfft(fr * w[None, :], size, axis=1)
        ac = np.fft.irfft(np.abs(spec) ** 2, size, axis=1)[:, :hi + 2]
        r = ac / np.maximum(ac[:, :1], 1e-12) / wac[None, :]
        seg = r[:, lo:hi + 1]
        k = seg.argmax(axis=1)
        rows = np.arange(len(k))
        peak = seg[rows, k]
        ia = np.clip(k + lo, 1, hi)
        y0, y1, y2 = r[rows, ia - 1], r[rows, ia], r[rows, ia + 1]
        den = y0 - 2 * y1 + y2
        safe = np.where(np.abs(den) > 1e-9, den, 1.0)
        lag = ia + np.where(np.abs(den) > 1e-9, 0.5 * (y0 - y2) / safe, 0.0)  # the peak between two lags
        midi = 69 + 12 * np.log2(sr / np.maximum(lag, 1.0) / 440.0)
        ok = (peak > VOICED) & (rms > FLOOR)
        out[a:a + len(k)] = np.where(ok, np.clip(np.round(midi * 2), 1, 255), 0)
    smooth = out.copy()  # a stray frame (an octave slip) takes the median of its voiced neighbours
    for i in range(2, count - 2):
        near = [x for x in out[i - 2:i + 3] if x]
        if out[i] and len(near) >= 3:
            smooth[i] = int(np.median(near))
    return smooth.tolist()


def voice_of(path, pitch=False):
    """window.__VOICE__ for a narration recording: { format, hop, cenStep, amp, cen } (+ pitch, for modules/voicescore.js)."""
    mono = decode(path)
    amp, cen = measure(mono)
    out = {"format": FORMAT, "hop": HOP, "cenStep": CEN_STEP, "amp": amp, "cen": cen}
    if pitch:
        out["pitch"] = pitch_track(mono)
    return out
