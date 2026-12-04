#!/usr/bin/env python3
"""
beats.py — `reely beats`: the beat grid of a music file, measured from the audio itself.

    reely beats videos/x.scene.js              analyse the scene's //@music file= track → videos/x.beats.json
    reely beats track.mp3                      analyse any audio file ffmpeg can decode: the table only
    reely beats track.mp3 --out t.beats.json   …and write the manifest
    reely beats x.scene.js --plot beats.png    the onset envelope, beats, downbeats and sections over the waveform
    reely beats x.scene.js --click click.wav   the track with a click on every beat, an accented one on every downbeat
    reely beats x.scene.js --tempo 128         pin the tempo (a known BPM); --tempo-range 80 100 only looks there
    reely beats x.scene.js --meter 3           three beats to the bar (default 4)
    reely beats videos/sky.scene.js --mix      analyse the video's own bounced mix (the generative score, the effects, the
                                               voice) and compare it with the composer's analytic grid
    reely beats videos/x.scene.js --snap [bar|beat]   how far each cut lies from the music's bar lines (or beats), and the
                                               exact //@durations line — or, narrated, the per-scene tails — that land on them

A scene that uses the generative score (no `file=` in its //@music line) needs no manifest: the composer places every
note itself, so its grid is exact by construction (`--mix` measures it anyway, as a check).

WHAT IT MEASURES (numpy only; the file is decoded to mono 22 050 Hz float by an ffmpeg pipe)
  onsets     a log-compressed spectral flux over 48 log-spaced bands (and a low-band variant below 200 Hz that hears the
             kick and the bass), peaks picked against an adaptive threshold; strength 0…1 relative to the track's strong
             onsets (the 95th percentile of the peaks is 1).
  tempo      the autocorrelation of the onset envelope, combed over four multiples of each lag, under a log-normal prior
             around 120 BPM; an octave pair is settled by whether the pulses between the slower candidate's beats are as
             strong as its beats. The two best candidates are reported with a confidence.
  beats      dynamic programming (Ellis 2007): beats sit on onsets while the spacing stays near the period. Beats in a
             break are placed on the grid between the beats around them.
  downbeats  the bar phase that puts the most low-band accent and harmonic change on beat 1 (a Viterbi path over the bar
             positions, so a dropped beat does not flip every bar after it), with a confidence.
  sections   a novelty curve on beat-synchronous chroma, timbre (MFCC-like) and loudness; boundaries snap to the bar, and
             are labelled drop (much louder), break (much quieter or silent), change; `start` is where the music starts,
             `end` where it stops when the file ends in silence.
  steady     the tracked beats keep to one straight line: their drift (a running median over nine beats) stays within
             20 ms of it, and nine beats in ten lie within 35 ms. Then the grid is `offset + n · 60 / tempo` everywhere —
             past the analysed region and around a loop. A tempo ramp, a drummer who drifts or a track without a pulse is
             not steady: use `beats` as listed.

THE MANIFEST  `reely-beats/1`, JSON, keys in a fixed order, times in seconds rounded to 1 ms — the same audio gives the
same file byte for byte, and `audioSha256` lets build.py notice a replaced track:
  { format, audio, audioSha256, duration, tempo (BPM, null without a pulse), tempoConfidence (0…1), steady, offset (the
    time of beat 0 of the fitted grid: a downbeat, in [0, one bar)), meter, beats: [t…], downbeats: [t…],
    onsets: [[t, strength], …], sections: [{ t, label }], analysis: { version, sr, hop, candidates: [[bpm, confidence]…],
    downbeatConfidence, gridError (the furthest a tracked beat lies from the fitted grid, s) } }
Never a confident grid that is not there: silence, a file under 4 s or music without a pulse gets `steady: false`, a
low confidence and onsets only (no beats).

Exit codes: 0 done · 2 cannot run (no ffmpeg, a file that does not decode, bad arguments).
"""
import argparse
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

HELP = "the beat grid of a music file — tempo, beats, downbeats, onsets, sections → <name>.beats.json (--plot, --click, --mix)"

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

FORMAT = "reely-beats/1"
VERSION = 1
SR = 22050
N_FFT, HOP = 1024, 256  # 46 ms windows every 11.6 ms: the onset envelope
FPS = SR / HOP
C_FFT, C_HOP = 4096, 1024  # 186 ms windows every 46 ms: chroma and timbre (pitch needs the longer window)
BANDS, F_LO, F_HI, F_LOW = 48, 30.0, 11000.0, 200.0
GAMMA = 1000.0  # log compression of the band energies (relative to the track's loudest): ~60 dB of range
LAG = 0.0115  # seconds added to a flux peak to land on the attack (measured on clicks and drum hits, see beats_test.py)
BPM_LO, BPM_HI = 40.0, 240.0
PRIOR_BPM, PRIOR_OCT = 120.0, 1.0  # the log-normal prior: centre and width in octaves
TIGHTNESS = 100.0  # how hard the beat tracker holds the period (Ellis 2007)
MIN_SECONDS = 4.0  # shorter than this: onsets only
MIN_CONFIDENCE = 0.2  # below this the track has no pulse worth following: onsets only
STEADY_CONFIDENCE = 0.35
STEADY_DRIFT, STEADY_MAX = 0.020, 0.035  # a steady track drifts at most 20 ms from its fitted grid; 90 % of beats within 35 ms
SILENCE_DB, FLOOR_DB = 45.0, -100.0  # silence: 45 dB under the track's loud level (its 95th percentile), or under −100 dBFS
LABELS = ("start", "drop", "break", "change", "end")  # every label a section can carry


class BeatsError(Exception):
    """A problem the author can fix (a missing file, a file that does not decode): one line, no traceback."""


# ══════════════════════════ decoding ════════════════════════════════════════
def decode(path, sr=SR, channels=1):
    """The file as float64 samples at `sr` Hz: shape (n,) for mono, (n, channels) otherwise. ffmpeg does the decoding."""
    exe = shutil.which("ffmpeg")
    if not exe:
        raise BeatsError("ffmpeg is needed to decode audio — install it (https://ffmpeg.org) and run this again")
    r = subprocess.run([exe, "-hide_banner", "-loglevel", "error", "-nostdin", "-i", str(path), "-vn", "-ac", str(channels), "-ar", str(sr),
                        "-f", "f32le", "-acodec", "pcm_f32le", "-"], capture_output=True)
    if r.returncode != 0:
        why = (r.stderr.decode("utf-8", "replace").strip().splitlines() or ["unknown error"])[-1]
        raise BeatsError(f"{Path(path).name}: ffmpeg cannot decode it — {why}")
    x = np.frombuffer(r.stdout, dtype="<f4").astype(np.float64)
    return x if channels == 1 else x.reshape(-1, channels)


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


# ══════════════════════════ features ════════════════════════════════════════
def frames_of(x, n_fft, hop):
    """Number of centred frames (librosa's center=True): frame k is the window centred on sample k·hop."""
    return 1 + len(x) // hop


def stft_mag(x, n_fft, hop, chunk=1024):
    """|STFT| with a periodic Hann window, centred frames, zero padding; computed in chunks to keep memory flat."""
    n = frames_of(x, n_fft, hop)
    pad = n_fft // 2
    xp = np.concatenate([np.zeros(pad), x, np.zeros(pad + n_fft)])
    win = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(n_fft) / n_fft)
    out = np.empty((n, n_fft // 2 + 1))
    view = np.lib.stride_tricks.sliding_window_view(xp, n_fft)[::hop]
    for a in range(0, n, chunk):
        b = min(n, a + chunk)
        out[a:b] = np.abs(np.fft.rfft(view[a:b] * win, axis=1))
    return out


def band_matrix(n_fft, sr, n_bands=BANDS, lo=F_LO, hi=F_HI):
    """Log-spaced rectangular bands over the rFFT bins → (matrix [bins, bands] averaging each band, band centres in Hz).
    A band narrower than one bin takes the nearest bin; duplicates are merged, so low bands are as wide as the FFT allows."""
    freqs = np.arange(n_fft // 2 + 1) * sr / n_fft
    edges = np.geomspace(lo, min(hi, sr / 2 * 0.98), n_bands + 1)
    cols, centres, seen = [], [], set()
    for a, b in zip(edges[:-1], edges[1:]):
        idx = np.nonzero((freqs >= a) & (freqs < b))[0]
        if not len(idx):
            idx = np.array([int(np.argmin(np.abs(freqs - math.sqrt(a * b))))])
        key = (int(idx[0]), int(idx[-1]))
        if key in seen:
            continue
        seen.add(key)
        col = np.zeros(len(freqs))
        col[idx] = 1.0 / len(idx)
        cols.append(col)
        centres.append(float(freqs[idx].mean()))
    return np.stack(cols, axis=1), np.array(centres)


def spectral_flux(bands, ref):
    """Rectified frame-to-frame rise of the log band energies, against a max over neighbouring bands of the previous
    frame (SuperFlux: a vibrato or a glide is not an onset). → one value per frame, the mean over the bands."""
    if ref <= 0:
        return np.zeros(len(bands))
    L = np.log1p(GAMMA * bands / ref)
    prev = L.copy()
    prev[:, 1:] = np.maximum(prev[:, 1:], L[:, :-1])
    prev[:, :-1] = np.maximum(prev[:, :-1], L[:, 1:])
    d = np.zeros_like(L)
    d[0] = L[0]  # before the file there is silence: a track that starts on a hit has an onset at 0
    d[1:] = np.maximum(0.0, L[1:] - prev[:-1])
    return d.mean(axis=1)


def features(x):
    """Everything the analysis reads from the samples, once."""
    mag = stft_mag(x, N_FFT, HOP)
    fb, centres = band_matrix(N_FFT, SR)
    bands = mag @ fb
    ref = float(bands.max()) if bands.size else 0.0
    env = spectral_flux(bands, ref)
    low = centres < F_LOW
    env_low = spectral_flux(bands[:, low], ref) if low.any() else np.zeros(len(env))
    win = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(N_FFT) / N_FFT)
    rms = np.sqrt((mag ** 2).sum(axis=1) * 2 / (N_FFT * (win ** 2).sum())) if len(mag) else np.zeros(0)  # Parseval: RMS of the window
    return {"env": env, "low": env_low, "rms": rms, "n": len(env)}


def coarse_features(x):
    """Chroma (12), power in 24 log-spaced bands (for timbre), loudness and low-band level per 46 ms frame (C_HOP)."""
    mag = stft_mag(x, C_FFT, C_HOP)
    power = mag ** 2
    freqs = np.arange(C_FFT // 2 + 1) * SR / C_FFT
    sel = (freqs >= 55.0) & (freqs <= 2000.0)
    pc = np.round(12 * np.log2(freqs[sel] / 440.0)).astype(int) % 12
    chroma = np.zeros((len(mag), 12))
    for c in range(12):
        chroma[:, c] = power[:, sel][:, pc == c].sum(axis=1)
    fb, _ = band_matrix(C_FFT, SR, 24, 40.0, 10000.0)
    total = power.sum(axis=1) / (C_FFT * C_FFT / 8)  # ≈ mean square of the samples (Hann window power)
    lowp = power[:, freqs < F_LOW].sum(axis=1) / (C_FFT * C_FFT / 8)
    return {"chroma": chroma, "bands": power @ fb, "db": 10 * np.log10(total + 1e-12), "lowdb": 10 * np.log10(lowp + 1e-12), "n": len(mag)}


def timbre(band_power):
    """MFCC-like: the DCT (coefficients 1…12) of the log of an average band spectrum normalised to its own total, so it
    describes the shape of the sound, not its level. Average the power first, then take the log: a loop of drum hits
    and the silences between them then has one stable timbre."""
    bp = np.asarray(band_power, float)
    tot = bp.sum()
    if tot <= 0:
        return np.zeros(12)
    logb = np.log10(np.maximum(bp / tot, 1e-6))
    k = np.arange(len(logb))
    return np.cos(np.pi / len(logb) * (k[None, :] + 0.5) * np.arange(1, 13)[:, None]) @ logb


def silence_db(level_db):
    """The level under which this track is silent: SILENCE_DB under its loud level (the 95th percentile of the given
    levels), never under FLOOR_DB — so a quietly mastered track is judged like a loud one."""
    return max(FLOOR_DB, float(np.percentile(level_db, 95)) - SILENCE_DB) if len(level_db) else FLOOR_DB


def loud_mask(rms):
    """Frames with sound in them."""
    level = 20 * np.log10(np.asarray(rms) + 1e-12)
    return level > silence_db(level)


# ══════════════════════════ onsets ══════════════════════════════════════════
def parabolic(y, k):
    """Sub-frame position of the peak at index k (a parabola through k−1, k, k+1)."""
    if 0 < k < len(y) - 1:
        a, b, c = y[k - 1], y[k], y[k + 1]
        den = a - 2 * b + c
        if den < 0:
            return k + max(-0.5, min(0.5, 0.5 * (a - c) / den))
    return float(k)


def frame_time(k):
    return k / FPS + LAG


def pick_onsets(env, rms):
    """Peaks of the onset envelope above an adaptive threshold → [(time, strength 0…1)], at least 30 ms apart."""
    n = len(env)
    if n < 3 or env.max() <= 0:
        return []
    w_max, w_pre, w_post, gap = 3, 9, 6, 3  # ±35 ms local max; mean over −100…+70 ms; peaks ≥ 30 ms apart
    pad = np.pad(env, (w_pre, w_pre))  # zeros: silence before and after the file
    csum = np.concatenate([[0.0], np.cumsum(pad)])
    idx = np.arange(n) + w_pre
    mean = (csum[idx + w_post + 1] - csum[idx - w_pre]) / (w_pre + w_post + 1)
    floor = max(0.03, 0.04 * float(np.percentile(env[env > 0], 99))) if (env > 0).any() else 0.0
    peak = np.ones(n, bool)
    for s in range(1, w_max + 1):
        peak[s:] &= env[s:] >= env[:-s]
        peak[:-s] &= env[:-s] > env[s:]
    loud = loud_mask(rms)
    cand = np.nonzero(peak & (env > 2 * mean + floor) & loud)[0]  # twice the local mean: noise peaks reach 1.5–2×, attacks 4–12×
    kept = []
    for k in cand[np.argsort(-env[cand], kind="stable")]:
        if all(abs(k - j) >= gap for j in kept):
            kept.append(int(k))
    kept.sort()
    if not kept:
        return []
    heights = env[kept]
    top = float(np.percentile(heights, 95)) or float(heights.max())
    # strength: the height against the track's strong onsets, times how far the peak stands out of its surroundings
    # (twice the local mean is the threshold, four times is a clear attack) — a ripple in noise stays near 0
    stand = np.minimum(1.0, (env[kept] / np.maximum(mean[kept], 1e-12) - 2.0) / 2.0)
    return [(0.0 if k == 0 else max(0.0, float(frame_time(parabolic(env, k)))), min(1.0, float(env[k]) / top) * float(st)) for k, st in zip(kept, stand)]


# ══════════════════════════ tempo ═══════════════════════════════════════════
def detrend(env, seconds=0.5):
    """The onset envelope minus its local mean, half-wave rectified: what is periodic in it, not how loud it is."""
    w = max(3, int(round(seconds * FPS)) | 1)
    w = max(1, min(w, len(env) - (1 - len(env) % 2)))  # an envelope shorter than the window (a clip under half a second): the whole of it
    k = np.ones(w) / w
    out = np.maximum(0.0, env - np.convolve(env, k, mode="same"))
    return out


def autocorr(e):
    """Unbiased autocorrelation of a zero-mean copy of e, normalised so acf[0] = 1."""
    n = len(e)
    z = e - e.mean()
    f = np.fft.rfft(z, 2 * n)
    acf = np.fft.irfft(f * np.conj(f))[:n]
    acf /= np.maximum(1, n - np.arange(n))
    return acf / acf[0] if acf[0] > 0 else np.zeros(n)


def comb_scores(acf, bpms, fps=FPS, multiples=4):
    """The comb: the mean autocorrelation at 1…4 multiples of each candidate's period (linear interpolation between lags).
    Only multiples that fit well inside the analysed span count."""
    n = len(acf)
    lags = (60.0 * fps / np.asarray(bpms, float))[:, None] * np.arange(1, multiples + 1)[None, :]
    valid = lags <= 0.6 * n
    vals = np.interp(lags, np.arange(n), acf) * valid
    return vals.sum(axis=1) / np.maximum(1, valid.sum(axis=1))


def prior(bpm):
    return np.exp(-0.5 * (np.log2(np.asarray(bpm) / PRIOR_BPM) / PRIOR_OCT) ** 2)


def tempo_candidates(env, lo=BPM_LO, hi=BPM_HI):
    """The best tempi of an onset envelope: [(bpm, score)], best first, at least 4 % apart. Score = comb × prior."""
    e = detrend(env)
    if len(e) < 2 * FPS or e.max() <= 0:
        return [], np.zeros(0), np.zeros(0)
    acf = autocorr(e)
    bpms = np.arange(lo, hi + 1e-9, 0.05)
    comb = comb_scores(acf, bpms)
    score = np.maximum(0.0, comb) * prior(bpms)
    peaks = [i for i in range(1, len(score) - 1) if score[i] >= score[i - 1] and score[i] > score[i + 1] and score[i] > 0]
    if score[0] > score[1]:
        peaks.insert(0, 0)
    if score[-1] > score[-2]:
        peaks.append(len(score) - 1)
    peaks.sort(key=lambda i: (-score[i], i))
    out = []
    for i in peaks:
        if all(abs(math.log(bpms[i] / b)) > 0.04 for b, _ in out):
            out.append((float(bpms[i]), float(score[i])))
        if len(out) == 4:
            break
    return out, acf, comb


# ══════════════════════════ beat tracking ═══════════════════════════════════
def local_score(env, period):
    """The onset envelope normalised and smoothed by a Gaussian a 32nd of the period wide (Ellis 2007)."""
    sd = env.std()
    e = env / sd if sd > 0 else env
    half = int(math.ceil(period / 32 * 4))
    t = np.arange(-half, half + 1)
    g = np.exp(-0.5 * (t * 32.0 / period) ** 2)
    return np.convolve(e, g, mode="same")


def track_beats(env, bpm, tightness=TIGHTNESS, periods=None):
    """Dynamic-programming beat tracker → (beat frame indices, the local score it followed). Every beat is an onset or
    lies about a period from one. `periods` (frames, one per frame) lets the period follow a tempo that moves."""
    period = 60.0 * FPS / bpm
    score = local_score(env, period)
    n = len(score)
    p_lo, p_hi = (period, period) if periods is None else (float(periods.min()), float(periods.max()))
    lo, hi = max(1, int(round(p_lo / 2))), int(round(2 * p_hi))
    window = np.arange(-hi, -lo + 1)
    txcost = -tightness * np.log(-window / period) ** 2
    cum = np.zeros(n)
    back = -np.ones(n, dtype=int)
    for i in range(n):  # a chain may start on any frame: the first beat pays nothing for having no predecessor
        a = i + window
        ok = a >= 0
        if periods is not None:
            ok &= (-window >= periods[i] / 2) & (-window <= 2 * periods[i])
            txcost = -tightness * np.log(-window / periods[i]) ** 2
        cum[i] = score[i]
        if ok.any():
            cand = cum[a[ok]] + txcost[ok]
            j = int(np.argmax(cand))
            if cand[j] > 0:
                cum[i] += cand[j]
                back[i] = int(a[ok][j])
    # the last beat: the last local maximum of the cumulative score that is a fair share of the typical one
    maxes = np.zeros(n, bool)
    maxes[1:-1] = (cum[1:-1] > cum[:-2]) & (cum[1:-1] >= cum[2:])
    if not maxes.any():
        return np.zeros(0, int), score
    med = np.median(cum[maxes])
    last = int(np.nonzero(maxes & (cum > 0.5 * med))[0].max())
    beats = [last]
    while back[beats[-1]] >= 0:
        beats.append(int(back[beats[-1]]))
    beats = np.array(beats[::-1])
    # trim weak beats off both ends (an intro of silence is not a run of beats); the smoothing is edge-normalised, so the
    # first and the last beat are judged on their own strength, not on the missing neighbours outside the track
    h = np.hanning(5)
    w = np.convolve(score[beats], h, mode="same") / np.convolve(np.ones(len(beats)), h, mode="same")
    th = 0.5 * math.sqrt(float(np.mean(w ** 2))) if len(w) else 0
    keep = np.nonzero(w >= th)[0]
    if len(keep):
        beats = beats[keep[0]:keep[-1] + 1]
    return beats, score


def refine_beats(beats, env, period):
    """Beat frames → times: a beat with an onset within ±35 ms moves onto that onset (sub-frame); a beat without one (a
    break) is placed on the line between the supported beats around it."""
    n = len(beats)
    if not n:
        return np.zeros(0)
    t = np.zeros(n)
    supported = np.zeros(n, bool)
    idx = np.clip(np.round(beats).astype(int), 0, len(env) - 1)
    strong = np.percentile(env[idx], 75) if n else 0
    for i, b in enumerate(beats):
        a0, a1 = max(0, int(round(b)) - 3), min(len(env), int(round(b)) + 4)
        k = a0 + int(np.argmax(env[a0:a1]))
        if env[k] >= 0.25 * strong and env[k] > 0:
            t[i] = 0.0 if k == 0 else frame_time(parabolic(env, k))
            supported[i] = True
        else:
            t[i] = frame_time(b)
    sup = np.nonzero(supported)[0]
    if len(sup) >= 2:
        for i in np.nonzero(~supported)[0]:
            left, right = sup[sup < i], sup[sup > i]
            if len(left) and len(right):
                a, b = left[-1], right[0]
                t[i] = t[a] + (t[b] - t[a]) * (i - a) / (b - a)
    return t


def fit_grid(times):
    """Least-squares line through the beat times by index → (period s, time of beat 0, residuals)."""
    i = np.arange(len(times), dtype=float)
    A = np.stack([i, np.ones_like(i)], axis=1)
    (slope, icpt), *_ = np.linalg.lstsq(A, times, rcond=None)
    return float(slope), float(icpt), times - (slope * i + icpt)


def on_line(res):
    """Do beats with these residuals (seconds from the fitted line) make one fixed grid? Played music jitters around its
    grid — that is its feel, and motion on the grid looks right — so the test is on the drift, not the jitter: the
    residuals' running median (nine beats) stays within STEADY_DRIFT everywhere, and nine beats in ten lie within
    STEADY_MAX of the line."""
    r = np.asarray(res, float)
    if len(r) < 8:
        return False
    pad = np.pad(r, 4, mode="edge")
    drift = np.median(np.lib.stride_tricks.sliding_window_view(pad, 9), axis=1)
    return bool(np.max(np.abs(drift)) <= STEADY_DRIFT and np.mean(np.abs(r) <= STEADY_MAX) >= 0.9)


def grid_score(t, env, low):
    """How much attack lands on the times t: the onset envelope plus twice the low band (a kick says 'beat' louder
    than a hat), both normalised, read between frames by interpolation."""
    s = env / (env.std() or 1) + 2 * low / (low.std() or 1)
    return float(np.interp((np.asarray(t) - LAG) * FPS, np.arange(len(s)), s).sum())


def one_grid(times, env, low):
    """The tracker's beats of a track that keeps one tempo can still leave the line in two ways: a few beats snatched by
    a stray onset (a soft passage, the fade at the end), or a stretch on the off-beat (offbeat hats in an intro before
    the kick, a breakdown). Fit the line through the larger group, check that every stretch off it is either short
    (at most four beats) or sits on one phase of the same line, and extend the line over the whole run; of two phases
    keep the one that puts more attack (and more kick) on its beats.
    → grid times, or None when the beats do not share one tempo (a ramp, rubato: the tracker's beats stand)."""
    if len(times) < 16:
        return None
    p = float(np.median(np.diff(times)))
    best = None
    for ref in times[np.linspace(0, len(times) - 1, 8).astype(int)]:
        a, b = float(ref), p
        for _ in range(4):  # fit, re-index, refit on the beats near the line
            k = np.round((times - a) / b)
            inl = np.abs(times - (a + b * k)) <= STEADY_MAX
            if inl.sum() < 2 or len(np.unique(k[inl])) < 2:
                break
            b, a = (float(v) for v in np.polyfit(k[inl], times[inl], 1))
        k = np.round((times - a) / b)
        inl = np.abs(times - (a + b * k)) <= STEADY_MAX
        if best is None or inl.sum() > best[2].sum():
            best = (a, b, inl)
    a, b, inl = best
    if inl.mean() < 0.5 or inl.all() or abs(b / p - 1) > 0.02:
        return None
    runs, start = [], None  # stretches of consecutive beats off the line
    for i, ok in enumerate(np.append(inl, True)):
        if not ok and start is None:
            start = i
        elif ok and start is not None:
            runs.append((start, i))
            start = None
    long = np.concatenate([np.arange(s, e) for s, e in runs if e - s > 4] or [np.zeros(0, int)])
    shift = None
    if len(long):
        frac = ((times[long] - a) / b) % 1.0
        hist = np.histogram(frac, bins=20, range=(0, 1))[0]
        peak = int(np.argmax(np.convolve(np.concatenate([hist[-1:], hist, hist[:1]]), np.ones(3), mode="valid")))
        near = np.abs(((frac - (peak + 0.5) / 20) + 0.5) % 1.0 - 0.5) <= 0.1
        if near.mean() < 0.8:  # a long stretch that is not on one phase either: the tempo moves
            return None
        ang = np.exp(2j * np.pi * frac[near])
        shift = (np.angle(ang.mean()) / (2 * np.pi)) % 1.0
    elif inl.mean() < 0.85:
        return None  # scattered beats everywhere: no grid
    k0, k1 = math.floor((times[0] - a) / b - 0.5), math.ceil((times[-1] - a) / b + 0.5)
    grid = a + b * np.arange(k0, k1 + 1)
    grid = grid[(grid >= times[0] - 0.75 * b) & (grid <= times[-1] + 0.75 * b) & (grid >= 0)]
    if shift is not None:
        alt = grid + shift * b
        alt = alt[alt <= times[-1] + 0.75 * b]
        if grid_score(alt, env, low) / max(1, len(alt)) > grid_score(grid, env, low) / max(1, len(grid)):
            grid = alt
    return grid


# ══════════════════════════ how sure ════════════════════════════════════════
def pulse_clarity(env, rms, lo, hi, win_s=6.0, hop_s=2.0):
    """How clearly the music pulses, at whatever tempo: the median over 6 s windows (those with sound in them) of the
    best two-tooth comb score. Short windows and a short comb, so a tempo ramp still pulses in every window; noise does
    not. ≈0.08 for pink noise, 0.36 for a ramp from 90 to 140 BPM, 0.68 for a played groove over a pad, 0.87 for a drum
    machine."""
    e = detrend(env)
    W, H = int(win_s * FPS), int(hop_s * FPS)
    starts = range(0, max(1, len(e) - W + 1), H) if len(e) >= W else [0]
    bpms = np.arange(lo, hi + 1e-9, 0.5)
    loud = loud_mask(rms)
    vals = []
    for a in starts:
        seg = e[a:a + W]
        if len(seg) < 2 * FPS or loud[a:a + W].sum() < 0.05 * len(seg) or seg.max() <= 0:
            continue
        vals.append(float(comb_scores(autocorr(seg), bpms, multiples=2).max()))
    return float(np.median(vals)) if vals else 0.0


def local_periods(env, rms, bpm, win_s=6.0, hop_s=1.0):
    """The period, frame by frame, of a tempo that moves: per 6 s window the best two-tooth comb peak between 2/3 and
    3/2 of the global tempo (under a prior centred on it), median-smoothed over five windows and interpolated.
    → periods in frames, or None when the tempo moves by less than 4 % (the global period serves)."""
    e = detrend(env)
    W, H = int(win_s * FPS), int(hop_s * FPS)
    if len(e) < W + 2 * H:
        return None
    bpms = np.arange(bpm / 1.5, bpm * 1.5, 0.25)
    pr = np.exp(-0.5 * (np.log2(bpms / bpm) / 0.5) ** 2)
    loud = loud_mask(rms)
    centres, local = [], []
    for a in range(0, len(e) - W + 1, H):
        seg = e[a:a + W]
        if loud[a:a + W].sum() < 0.05 * W or seg.max() <= 0:
            continue
        sc = comb_scores(autocorr(seg), bpms, multiples=2) * pr
        if sc.max() > 0:
            centres.append(a + W / 2)
            local.append(float(bpms[int(np.argmax(sc))]))
    if len(local) < 3:
        return None
    local = np.array(local)
    pad = np.pad(local, 2, mode="edge")
    local = np.median(np.lib.stride_tricks.sliding_window_view(pad, 5), axis=1)
    if local.max() / local.min() < 1.04:
        return None
    curve = np.interp(np.arange(len(env)), centres, local)
    return 60.0 * FPS / curve


def confidence_of(clarity):
    """Pulse clarity → 0…1: 0.1 and below is no pulse, 0.6 and above is as clear as a drum machine."""
    return min(1.0, max(0.0, (clarity - 0.1) / 0.5))


def octave_evidence(env, bpm):
    """Track at `bpm` and ask the beats two questions → (up, down, beats, score):
    up   — how strong the midpoints between the beats are, relative to the beats (≈1: the real beat is twice as fast);
    down — the weaker of the even / odd beats relative to the stronger (≪1: every other beat is an off-beat, the real beat
           is half as fast)."""
    beats, score = track_beats(env, bpm)
    if len(beats) < 4:
        return 0.0, 1.0, beats, score
    on = float(score[beats].mean()) or 1e-9
    mids = np.round((beats[:-1] + beats[1:]) / 2).astype(int)
    up = float(score[mids].mean()) / on
    even, odd = float(score[beats[0::2]].mean()), float(score[beats[1::2]].mean())
    down = min(even, odd) / max(even, odd, 1e-9)
    return up, down, beats, score


UP_AT, DOWN_AT, FAST_TACTUS = 0.75, 0.45, 200.0


def choose_level(env, cands, comb, lo, hi):
    """The metrical level: start from the best comb × prior candidate, move up an octave when the pulses between its
    beats are as strong as the beats, down when every other beat is weak. → (bpm, certainty 0.5…1, beats, score)."""
    def near(target):  # the comb's own peak within ±3 % of a target tempo (sub-percent precision for the tracker)
        bpms = np.arange(lo, hi + 1e-9, 0.05)
        sel = np.nonzero(np.abs(np.log(bpms / target)) <= 0.03)[0]
        return float(bpms[sel[np.argmax(comb[sel])]]) if len(sel) and len(comb) == len(bpms) else float(target)

    bpm = cands[0][0]
    up, down, beats, score = octave_evidence(env, bpm)
    if up >= UP_AT and 2 * bpm <= min(hi, FAST_TACTUS):
        bpm = near(2 * bpm)
        up, down, beats, score = octave_evidence(env, bpm)
    elif down <= DOWN_AT and bpm / 2 >= lo:
        bpm = near(bpm / 2)
        up, down, beats, score = octave_evidence(env, bpm)
    certainty = 0.5 + 0.5 * min(1.0, abs(up - UP_AT) / 0.15, abs(down - DOWN_AT) / 0.15)
    return bpm, certainty, beats, score


# ══════════════════════════ bars ════════════════════════════════════════════
def zscore(v):
    v = np.asarray(v, float)
    sd = v.std()
    return (v - v.mean()) / sd if sd > 1e-9 else np.zeros(len(v))


def span_means(values, frame_t, edges):
    """Mean of per-frame rows (values[k] at time frame_t[k]) over each span [edges[i], edges[i+1])."""
    idx = np.searchsorted(frame_t, edges)
    out = np.zeros((len(edges) - 1,) + values.shape[1:])
    for i in range(len(edges) - 1):
        a, b = idx[i], max(idx[i + 1], idx[i] + 1)
        out[i] = values[min(a, len(values) - 1):min(b, len(values))].mean(axis=0) if len(values) else 0
    return out


def beat_spans(times, duration):
    period = float(np.median(np.diff(times))) if len(times) > 1 else 0.5
    return np.append(times, min(duration, times[-1] + period))


def accents(times, f, coarse, duration):
    """Per beat: how much it sounds like beat 1 — low-band attack (the kick, a new bass note) plus harmonic change
    (the chord moves on the bar line), each z-scored over the track."""
    low = f["low"]
    kick = np.array([low[max(0, k - 3):k + 4].max() if len(low) else 0 for k in np.round((times - LAG) * FPS).astype(int)])
    ct = np.arange(coarse["n"]) * C_HOP / SR
    chroma = span_means(coarse["chroma"], ct, beat_spans(times, duration))
    energy = chroma.sum(axis=1)
    norm = np.linalg.norm(chroma, axis=1, keepdims=True)
    chroma = np.where(norm > 0, chroma / np.maximum(norm, 1e-12), 0)
    change = np.zeros(len(times))
    change[1:] = 1 - (chroma[1:] * chroma[:-1]).sum(axis=1)
    tonal = energy >= 0.05 * (np.median(energy) if len(energy) else 0)  # the colour of a near-silent span is noise
    if len(times) > 1:
        ok = tonal[1:] & tonal[:-1]
        fill = float(np.median(change[1:][ok])) if ok.any() else 0.0
        change[1:][~ok] = fill
        change[0] = fill
    clip = lambda v: np.clip(zscore(v), -3, 3)  # noqa: E731  (one odd beat must not outvote the bars)
    return clip(kick) + clip(change)


def bar_phase(acc, meter, jump=4.0):
    """Viterbi over the position of each beat in its bar (0 = beat 1): the path puts the most accent on beat 1, a
    position may only skip (a dropped or an extra beat) at the cost of `jump` accent units.
    → (position of every beat, confidence 0…1 that beat 1 is where it says)."""
    n, M = len(acc), meter
    if n < 2 * M:
        return np.arange(n) % M, 0.0
    gain = np.zeros((n, M))
    gain[:, 0] = acc
    score = gain[0].copy()
    score[0] += 0.25  # a slight preference for music that starts on beat 1
    back = np.zeros((n, M), int)
    for i in range(1, n):
        new = np.empty(M)
        for s in range(M):
            prev = (s - 1) % M
            cand = score - jump
            cand[prev] = score[prev]
            j = int(np.argmax(cand))
            back[i, s], new[s] = j, cand[j] + gain[i, s]
        score = new
    pos = np.zeros(n, int)
    pos[-1] = int(np.argmax(score))
    for i in range(n - 1, 0, -1):
        pos[i - 1] = back[i, pos[i]]
    totals = sorted((float(acc[(np.arange(n) - p) % M == 0].mean()) for p in range(M)), reverse=True)
    # sure when beat 1 stands out from the runner-up phase AND carries a real accent (1.5 z-units: what a kick on one
    # or a chord change on the bar line gives); a meter that does not fit spreads the accents over every phase
    conf = (1 - math.exp(-max(0.0, totals[0] - totals[1]))) * min(1.0, max(0.0, totals[0] / 1.5))
    return pos, conf


# ══════════════════════════ sections ════════════════════════════════════════
def silent_runs(rms, min_s):
    """Spans of silent frames (see loud_mask) lasting at least min_s → [(t0, t1)]."""
    if not len(rms):
        return []
    quiet = ~loud_mask(rms)
    runs, start = [], None
    for k, q in enumerate(np.append(quiet, False)):
        if q and start is None:
            start = k
        elif not q and start is not None:
            if (k - start) / FPS >= min_s:
                runs.append((start / FPS, k / FPS))
            start = None
    return runs


def sections_of(times, downbeat_t, db_conf, coarse, onsets, rms, duration, meter):
    """Where the music changes → [{t, label}], in time order, starting with `start` (the first attack).
    Silence inside the music is a `break` from the first beat after the last attack before it, and a `drop` on the first
    attack after it. Elsewhere a novelty curve compares four bars before with four bars after each beat (8 s around each
    half second without beats) on loudness, low end, chroma and timbre: much louder is a `drop`, much quieter a `break`,
    anything else that moves by a unit is a `change`. `end` is the last attack when the file runs on in silence."""
    if not onsets:
        return []
    on_t = np.array([o for o, _ in onsets])
    beat_len = float(np.median(np.diff(times))) if len(times) > 1 else 0.5
    marks = [(float(on_t[0]), "start", 99.0)]
    for t0, t1 in silent_runs(rms, max(1.0, 2 * beat_len)):
        before, after = on_t[on_t < t0], on_t[on_t >= t1 - 0.05]
        if not len(before) or not len(after):
            continue
        t = float(before[-1])
        nxt = times[times > before[-1] + 0.25 * beat_len] if len(times) else []
        marks.append((float(nxt[0]) if len(nxt) and nxt[0] < t1 else t + 0.25, "break", 50.0))
        marks.append((float(after[0]), "drop", 50.0))
    runs = silent_runs(rms, max(1.0, 2 * beat_len))  # longer than the gap between two slow beats
    if runs and runs[-1][1] >= duration - 0.1 and len(on_t) > 1:  # the file runs on in silence: where the music ends
        last = on_t[on_t < runs[-1][0]]
        if len(last) and last[-1] > on_t[0]:
            marks.append((float(last[-1]), "end", 99.0))
    edges = beat_spans(times, duration) if len(times) >= 8 else np.arange(0.0, duration + 0.5, 0.5)
    W = 4 * meter if len(times) >= 8 else 16  # four bars, or eight seconds
    n = len(edges) - 1
    if n >= 2 * W:
        ct = np.arange(coarse["n"]) * C_HOP / SR
        chroma = span_means(coarse["chroma"], ct, edges)
        bands = span_means(coarse["bands"], ct, edges)
        power = span_means(10 ** (coarse["db"] / 10), ct, edges)
        lowp = span_means(10 ** (coarse["lowdb"] / 10), ct, edges)
        db = lambda p: 10 * math.log10(max(float(p), 1e-12))  # noqa: E731
        quiet = silence_db(coarse["db"])
        nov, info = np.zeros(n), [None] * n
        for j in range(W, n - W + 1):  # whole windows only: a chord cycle cut in half reads as a change
            a, b = slice(j - W, j), slice(j, j + W)
            pa, pb = db(power[a].mean()), db(power[b].mean())
            if pa <= quiet or pb <= quiet:
                continue  # a silence is handled above, on its exact edges
            ca, cb = chroma[a].mean(axis=0), chroma[b].mean(axis=0)
            na, nb = np.linalg.norm(ca), np.linalg.norm(cb)
            cos = float(ca @ cb / (na * nb)) if na > 0 and nb > 0 else 1.0
            d_db, d_low = pb - pa, db(lowp[b].mean()) - db(lowp[a].mean())
            d_tim = float(np.sqrt(np.mean((timbre(bands[a].mean(axis=0)) - timbre(bands[b].mean(axis=0))) ** 2)))
            nov[j] = max(abs(d_db) / 6, abs(d_low) / 9, (1 - cos) / 0.25, d_tim)
            info[j] = (d_db, d_low)
        for j in range(n):
            if nov[j] >= 1.0 and nov[j] >= nov[max(0, j - W):j + W + 1].max():
                d_db, d_low = info[j]
                label = "drop" if d_db >= 6 or (d_low >= 9 and d_db > 0) else "break" if d_db <= -6 or (d_low <= -9 and d_db < 0) else "change"
                t = float(edges[j])
                if len(downbeat_t) and db_conf >= 0.5:  # a section starts on a bar line
                    k = int(np.argmin(np.abs(downbeat_t - t)))
                    if abs(downbeat_t[k] - t) <= 2.01 * beat_len:
                        t = float(downbeat_t[k])
                marks.append((t, label, float(nov[j])))
    # the exact marks (start, end, the edges of a silence) all stay; a novelty mark within two bars of one of them, or of
    # a stronger novelty mark, goes
    gap = 2 * meter * beat_len * 0.9 if len(times) >= 8 else 4.0
    exact = [m for m in marks if m[2] >= 50]
    novel = sorted((m for m in marks if m[2] < 50), key=lambda m: (-m[2], m[0]))
    kept = []
    for m in novel:
        if all(abs(m[0] - o[0]) >= gap for o in exact + kept):
            kept.append(m)
    out = []
    for t, label, _ in sorted(exact + kept, key=lambda m: (m[0], -m[2])):
        if not out or t - out[-1]["t"] >= 0.05:
            out.append({"t": t, "label": label})
    return out


# ══════════════════════════ the analysis ════════════════════════════════════
def no_grid(out, why):
    out.update({"tempo": None, "steady": False, "beats": [], "downbeats": []})
    out["analysis"]["why"] = why
    return out


def analyse(x, meter=4, tempo=None, tempo_range=None):
    """The whole analysis of mono float samples at SR Hz → the manifest's fields (without format / audio / sha)."""
    duration = len(x) / SR
    lo, hi = tempo_range or (BPM_LO, BPM_HI)
    out = {"duration": duration, "tempo": None, "tempoConfidence": 0.0, "steady": False, "offset": 0.0, "meter": meter,
           "beats": [], "downbeats": [], "onsets": [], "sections": [],
           "analysis": {"version": VERSION, "sr": SR, "hop": HOP, "candidates": [], "downbeatConfidence": 0.0, "gridError": None}}
    if len(x) < N_FFT:
        return no_grid(out, "the file is shorter than a single analysis window")
    f = features(x)
    env = f["env"]
    onsets = pick_onsets(env, f["rms"])
    out["onsets"] = onsets
    coarse = coarse_features(x)
    if not onsets:
        return no_grid(out, "silence: no onset anywhere")
    clarity = pulse_clarity(env, f["rms"], lo, hi)
    if tempo:
        cands, comb = [(float(tempo), 1.0)], np.zeros(0)
        _, _, beats, score = octave_evidence(env, float(tempo))
        bpm, certainty = float(tempo), 1.0
    else:
        cands, _, comb = tempo_candidates(env, lo, hi)
        if not cands:
            out["sections"] = sections_of(np.zeros(0), np.zeros(0), 0.0, coarse, onsets, f["rms"], duration, meter)
            return no_grid(out, "no periodicity in the onsets")
        bpm, certainty, beats, score = choose_level(env, cands, comb, lo, hi)
    conf = round(confidence_of(clarity) * certainty, 2)
    if duration < MIN_SECONDS:  # a few seconds cannot prove a tempo, however clean they sound
        conf = min(conf, 0.1)
    out["tempoConfidence"] = conf
    alt = [c for c in cands if abs(math.log(c[0] / bpm)) > 0.04]
    s_now = max([s for b, s in cands if abs(math.log(b / bpm)) <= 0.04] or [cands[0][1]])
    out["analysis"]["candidates"] = [[bpm, conf]] + ([[alt[0][0], round(conf * min(1.0, alt[0][1] / max(s_now, 1e-9)) * (1.5 - certainty), 2)]] if alt else [])
    if duration < MIN_SECONDS:
        out["sections"] = sections_of(np.zeros(0), np.zeros(0), 0.0, coarse, onsets, f["rms"], duration, meter)
        return no_grid(out, f"too short for a grid ({duration:.1f} s; a beat grid needs {MIN_SECONDS:g} s)")
    if conf < MIN_CONFIDENCE and not tempo:
        out["sections"] = sections_of(np.zeros(0), np.zeros(0), 0.0, coarse, onsets, f["rms"], duration, meter)
        return no_grid(out, f"no clear pulse (confidence {conf:.2f})")
    times = refine_beats(beats, env, 60 * FPS / bpm)
    if not tempo and len(times) >= 8 and not on_line(fit_grid(times)[2]):  # a tempo that moves: let the period follow it
        periods = local_periods(env, f["rms"], bpm)
        if periods is not None:
            beats, _ = track_beats(env, bpm, periods=periods)
            times = refine_beats(beats, env, 60 * FPS / bpm)
    if len(times) < 4:
        out["sections"] = sections_of(np.zeros(0), np.zeros(0), 0.0, coarse, onsets, f["rms"], duration, meter)
        return no_grid(out, "fewer than four beats")
    period, icpt, res = fit_grid(times)
    steady = bool(conf >= STEADY_CONFIDENCE and on_line(res))
    if not steady and conf >= STEADY_CONFIDENCE:  # one tempo, but a few strays or an off-beat stretch: one line
        grid = one_grid(times, env, f["low"])
        if grid is not None:
            again = refine_beats((grid - LAG) * FPS, env, 60 * FPS / bpm)
            p2, i2, r2 = fit_grid(again)
            if on_line(r2):
                times, period, icpt, res, steady = again, p2, i2, r2, True
    err = float(np.max(np.abs(res)))
    acc = accents(times, f, coarse, duration)
    pos, db_conf = bar_phase(acc, meter)
    downbeats = times[pos == 0]
    other = 3 if meter == 4 else 4 if meter == 3 else None
    if other:  # only a hint for the table: the author decides the meter
        out["_other_meter"] = (other, bar_phase(acc, other)[1])
    if steady:
        out["tempo"] = 60.0 / period
        phase = int(np.bincount(np.nonzero(pos == 0)[0] % meter, minlength=meter).argmax())  # the bar phase most bars agree on
        t0, bar = icpt + phase * period, meter * period
        out["offset"] = t0 - math.floor(t0 / bar + 1e-9) * bar
    else:
        out["tempo"] = 60.0 / float(np.median(np.diff(times)))
        out["offset"] = float(downbeats[0] if len(downbeats) else times[0])
    out.update({"steady": steady, "beats": times, "downbeats": downbeats})
    out["analysis"].update({"downbeatConfidence": round(db_conf, 2), "gridError": err})
    out["sections"] = sections_of(times, downbeats, db_conf, coarse, onsets, f["rms"], duration, meter)
    return out


# ══════════════════════════ the manifest ════════════════════════════════════
def r3(t):
    return round(float(t), 3) + 0.0  # + 0.0: never "-0.0"


def manifest(res, audio_name, sha):
    """The analysis as a `reely-beats/1` manifest: keys in a fixed order, times rounded to 1 ms."""
    a = res["analysis"]
    analysis = {"version": a["version"], "sr": a["sr"], "hop": a["hop"],
                "candidates": [[round(float(b), 2), round(float(c), 2)] for b, c in a["candidates"]],
                "downbeatConfidence": round(float(a["downbeatConfidence"]), 2),
                "gridError": None if a["gridError"] is None else r3(a["gridError"])}
    if a.get("why"):
        analysis["why"] = a["why"]
    tempo = res["tempo"]
    return {
        "format": FORMAT,
        "audio": audio_name,
        "audioSha256": sha,
        "duration": r3(res["duration"]),
        "tempo": None if tempo is None else round(float(tempo), 3 if res["steady"] else 2) + 0.0,
        "tempoConfidence": round(float(res["tempoConfidence"]), 2) + 0.0,
        "steady": bool(res["steady"]),
        "offset": r3(res["offset"]),
        "meter": int(res["meter"]),
        "beats": [r3(t) for t in res["beats"]],
        "downbeats": [r3(t) for t in res["downbeats"]],
        "onsets": [[r3(t), round(float(s), 2) + 0.0] for t, s in res["onsets"]],
        "sections": [{"t": r3(s["t"]), "label": s["label"]} for s in res["sections"]],
        "analysis": analysis,
    }


def dumps(m):
    """One key per line, every value on one line, no spaces inside the arrays: small, diffable, byte-stable."""
    tight = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))  # noqa: E731
    keys = list(m)
    return "{\n" + "".join(f"  {json.dumps(k)}: {tight(m[k])}{',' if i < len(keys) - 1 else ''}\n" for i, k in enumerate(keys)) + "}\n"


# ══════════════════════════ for people ══════════════════════════════════════
def clock(t):
    return f"{int(t // 60)}:{t % 60:05.2f}"


def say(msg=""):
    print(msg, flush=True)


def tint(code, text):
    import build as builder
    return builder.tint(code, text)


def report(m, res, where=None, wrote=None):
    """The table a person reads after a run."""
    a = m["analysis"]
    head = f"{tint(32, '✓')} {wrote}" if wrote else f"{tint(32, '✓')} {m['audio']}"
    say(head + (f"   ({where})" if where else ""))
    say(f"  audio      {m['audio']} · {m['duration']:.2f} s" + (f" · sha256 {m['audioSha256'][:12]}…" if m.get("audioSha256") else ""))
    if m["tempo"] is None:
        say(f"  tempo      none — {a.get('why', 'no beat to follow')}")
        if a["candidates"]:
            say(f"             (the best guess was {a['candidates'][0][0]:g} BPM, confidence {a['candidates'][0][1]:.2f}: not enough to follow)")
    else:
        period = 60.0 / m["tempo"]
        if m["steady"]:
            say(f"  tempo      {m['tempo']:.2f} BPM · confidence {m['tempoConfidence']:.2f} · steady: one fixed grid — beat 0 at {m['offset']:.3f} s, "
                f"a beat every {period:.4f} s (every tracked beat within {a['gridError'] * 1000:.0f} ms of it)")
        else:
            say(f"  tempo      {m['tempo']:.2f} BPM (median) · confidence {m['tempoConfidence']:.2f} · {tint(33, 'not steady')}: "
                + (f"the beats stray up to {a['gridError'] * 1000:.0f} ms from one straight line — use the beats as listed, "
                   "do not extend tempo × n" if a["gridError"] is not None else "too little to call it a grid"))
        if len(a["candidates"]) > 1:
            say(f"             the other reading: {a['candidates'][1][0]:g} BPM ({a['candidates'][1][1]:.2f})  — pin one with --tempo N")
    bars = len(m["downbeats"])
    if m["beats"]:
        conf = a["downbeatConfidence"]
        say(f"  beats      {len(m['beats'])} · {bars} bars of {m['meter']} · beat 1 " + (f"found with confidence {conf:.2f}" if conf >= 0.5 else
            tint(33, f"is a guess (confidence {conf:.2f}): nothing in the music marks it — check by ear with --click")))
        other = res.get("_other_meter")
        if other and other[1] >= 0.6 and other[1] > conf + 0.3:
            say(f"             ! this sounds like {other[0]} beats to the bar (confidence {other[1]:.2f}) — try --meter {other[0]}")
    else:
        say("  beats      none")
    strong = sum(1 for _, s in m["onsets"] if s >= 0.5)
    say(f"  onsets     {len(m['onsets'])} ({strong} strong)")
    say("  sections   " + (" · ".join(f"{clock(s['t'])} {s['label']}" for s in m["sections"]) if m["sections"] else "none"))


# ══════════════════════════ --plot ══════════════════════════════════════════
PLOT_SURFACE, PLOT_TEXT, PLOT_MUTED, PLOT_GRID = "#ffffff", "#191919", "#666666", "#e6e6e6"
PLOT_WAVE, PLOT_ENV, PLOT_BEAT, PLOT_DOWN, PLOT_SECTION = "#d4d4d4", "#257de0", "#8c8c8c", "#f47230", "#6a4ce2"


def font(size):
    from PIL import ImageFont
    for name in ("DejaVuSans.ttf", "LiberationSans-Regular.ttf", "Arial.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def plot(x, res, m, path, title, seconds_per_row=10.0):
    """The analysis drawn over the waveform, ten seconds a row: grey waveform, the onset envelope (blue), every beat
    (thin grey), every downbeat with its bar number (orange), onsets as ticks under each row (height = strength), and
    the sections (violet, labelled)."""
    from PIL import Image, ImageDraw
    dur = max(m["duration"], 0.01)
    rows = max(1, math.ceil(dur / seconds_per_row))
    W, left, right, top, row_h, gap = 2000, 70, 30, 150, 150, 52
    H = top + rows * (row_h + gap) + 20
    img = Image.new("RGB", (W, H), PLOT_SURFACE)
    d = ImageDraw.Draw(img)
    f_title, f_text, f_small = font(26), font(17), font(14)
    d.text((left, 18), title, fill=PLOT_TEXT, font=f_title)
    if m["tempo"] is None:
        line = f"no beat grid — {m['analysis'].get('why', '')}"
    else:
        line = (f"{m['tempo']:.2f} BPM · confidence {m['tempoConfidence']:.2f} · " + ("steady" if m["steady"] else "not steady")
                + f" · {len(m['beats'])} beats · {len(m['downbeats'])} bars of {m['meter']} · beat 1 confidence {m['analysis']['downbeatConfidence']:.2f}")
    d.text((left, 54), line, fill=PLOT_MUTED, font=f_text)
    lx = left
    for colour, label, wide in ((PLOT_WAVE, "waveform", 10), (PLOT_ENV, "onset envelope", 3), (PLOT_BEAT, "beat", 1),
                                (PLOT_DOWN, "downbeat (bar number)", 3), (PLOT_SECTION, "section", 3), (PLOT_TEXT, "onset (tick height = strength)", 1)):
        d.rectangle([lx, 98 - min(wide, 10) // 2, lx + 22, 98 + (min(wide, 10) + 1) // 2], fill=colour)
        d.text((lx + 28, 90), label, fill=PLOT_TEXT, font=f_small)
        lx += 40 + int(d.textlength(label, font=f_small)) + 24
    plot_w = W - left - right
    px = lambda t, r: left + (t - r * seconds_per_row) / seconds_per_row * plot_w  # noqa: E731
    f = features(x) if len(x) >= N_FFT else {"env": np.zeros(1)}
    env = f["env"]
    env_top = float(np.percentile(env, 99.5)) or 1.0
    peak = float(np.max(np.abs(x))) if len(x) else 1.0
    downs = {r3(t): i + 1 for i, t in enumerate(m["downbeats"])}
    for r in range(rows):
        y0 = top + r * (row_h + gap)
        mid, amp = y0 + row_h * 0.5, row_h * 0.45
        t0, t1 = r * seconds_per_row, min(dur, (r + 1) * seconds_per_row)
        d.rectangle([left, y0, W - right, y0 + row_h], outline=PLOT_GRID)
        for s in range(int(t0), int(math.ceil(t1)) + 1):  # one recessive tick per second, a time every two
            if t0 <= s <= t1:
                X = px(s, r)
                d.line([X, y0 + row_h - 5, X, y0 + row_h], fill=PLOT_MUTED)
                if s % 2 == 0:
                    label = clock(s)[:-3]
                    w = d.textlength(label, font=f_small)
                    d.text((min(max(X - w / 2, left), W - right - w), y0 + row_h + 17), label, fill=PLOT_MUTED, font=f_small)
        a, b = int(t0 * SR), int(t1 * SR)
        cols = int(px(t1, r) - left)
        if b > a and cols > 0:  # the waveform: min/max per pixel column
            seg = x[a:b]
            edges = np.linspace(0, len(seg), cols + 1).astype(int)
            for c in range(cols):
                chunk = seg[edges[c]:max(edges[c + 1], edges[c] + 1)]
                if len(chunk):
                    hi_, lo_ = float(chunk.max()) / (peak or 1), float(chunk.min()) / (peak or 1)
                    d.line([left + c, mid - hi_ * amp, left + c, mid - lo_ * amp], fill=PLOT_WAVE)
        for s in m["sections"]:
            if t0 <= s["t"] < t1 or (r == rows - 1 and s["t"] == t1):
                X = px(s["t"], r)
                d.line([X, y0 - 4, X, y0 + row_h], fill=PLOT_SECTION, width=3)
                d.text((X + 5, y0 - 19), s["label"], fill=PLOT_TEXT, font=f_small)
        for t in m["beats"]:
            if t0 <= t < t1:
                X = px(t, r)
                if t in downs:
                    d.line([X, y0, X, y0 + row_h], fill=PLOT_DOWN, width=2)
                    d.text((X + 3, y0 + 2), str(downs[t]), fill=PLOT_TEXT, font=f_small)
                else:
                    d.line([X, y0 + row_h * 0.15, X, y0 + row_h], fill=PLOT_BEAT, width=1)
        k0, k1 = int(t0 * FPS), min(len(env), int(t1 * FPS) + 1)
        if k1 - k0 > 1:  # the onset envelope, as the beat tracker sees it (shifted onto the attacks)
            pts = [(px(k / FPS + LAG, r), y0 + row_h - min(1.0, env[k] / env_top) * row_h * 0.9) for k in range(k0, k1)]
            d.line(pts, fill=PLOT_ENV, width=2)
        for t, s in m["onsets"]:
            if t0 <= t < t1:
                X = px(t, r)
                d.line([X, y0 + row_h + 2, X, y0 + row_h + 3 + s * 11], fill=PLOT_TEXT)
    img.save(path)


# ══════════════════════════ --click ═════════════════════════════════════════
def click_track(source, res, path, sr=44100):
    """The track (stereo, 44.1 kHz) with a short 1 kHz click on every beat and a louder 1.6 kHz one on every downbeat."""
    y = decode(source, sr, 2)
    out = 0.7 * y
    n = int(0.03 * sr)
    t = np.arange(n) / sr
    tick = lambda f, g: g * np.sin(2 * np.pi * f * t) * np.exp(-t / 0.006)  # noqa: E731
    down = set(round(float(v), 3) for v in res["downbeats"])
    for b in res["beats"]:
        c = tick(1600, 0.8) if round(float(b), 3) in down else tick(1000, 0.45)
        i = int(round(float(b) * sr))
        if 0 <= i < len(out):
            k = min(n, len(out) - i)
            out[i:i + k] += c[:k, None]
    top = float(np.max(np.abs(out))) if out.size else 0
    if top > 0.99:
        out *= 0.99 / top
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((np.clip(out, -1, 1) * 32767).astype("<i2").tobytes())


# ══════════════════════════ --mix ═══════════════════════════════════════════
def bounce_mix(scene, chrome=None):
    """Build the scene and bounce its whole soundtrack the way record.py does → (WAV bytes, what the composer knows)."""
    import base64
    import tempfile
    import build as builder
    import record
    from playwright.sync_api import Error as PlaywrightError, sync_playwright
    with tempfile.TemporaryDirectory(prefix="reely-beats-") as tmp:
        try:
            html = builder.build(scene, name=re.sub(r"\.scene$", "", scene.stem), out_dir=tmp, quiet=True)
        except builder.BuildError as e:
            probs = e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
            raise BeatsError(f"{scene.name} does not build — " + "; ".join(probs[:3]))
        try:
            with sync_playwright() as p:
                browser = record.launch(p, chrome or (os.environ.get("REELY_CHROME") if os.path.isfile(os.environ.get("REELY_CHROME", "")) else None))
                page, errors = record.open_player(browser, html)
                stats = page.evaluate("Reel.audio.bounce({ sampleRate: 48000 })")
                size, data = 1 << 20, bytearray()
                for i in range((stats["bytes"] + size - 1) // size):
                    data += base64.b64decode(page.evaluate("([i, s]) => Reel.audio.wavChunk(i, s)", [i, size]))
                score = page.evaluate("(() => { const s = Reel.audio.session || {}; return { tempo: s.tempo || null, beat: s.beat || null, track: !!s.track, duration: s.duration || null }; })()")
                browser.close()
        except (RuntimeError, PlaywrightError) as e:  # no browser, a player that does not boot: one line, as for a bad file
            raise BeatsError(f"cannot bounce the mix of {scene.name} — {str(e).strip().splitlines()[0] if str(e).strip() else type(e).__name__}")
    return bytes(data), score


def compare_grid(m, score, meter=4):
    """The analysed beats against the composer's analytic grid (beat k at k · 60 / tempo, bar 1 at 0)."""
    if not score.get("tempo") or score.get("track"):
        say("  composer   the music is a file: there is no analytic grid to compare with" if score.get("track") else "  composer   no tempo reported by the score")
        return
    tempo, beat = float(score["tempo"]), float(score["beat"])
    say(f"  composer   {tempo:.3f} BPM (a beat every {beat:.4f} s, a bar of {meter} every {beat * meter:.3f} s, bar 1 at 0.000 s)")
    if m["tempo"] is None or not m["beats"]:
        cands = m["analysis"].get("candidates") or []
        guess = float(cands[0][0]) if cands else None
        note = ""
        if guess:
            r = min((0.5, 1, 2), key=lambda r: abs(guess / tempo / r - 1))
            if abs(guess / tempo / r - 1) <= 0.01:
                note = f" — though its best guess, {guess:g} BPM, is the composer's tempo" + ("" if r == 1 else " at another octave")
        say(f"  agreement  {tint(33, 'no grid')}: the pulse is too faint in the mix to follow (confidence {m['tempoConfidence']:.2f}){note}")
        return
    ratio = m["tempo"] / tempo
    level = next((name for r, name in ((1, "the same tempo"), (2, "twice the composer's tempo (eighth notes)"), (0.5, "half the composer's tempo (half notes)"),
                                       (1.5, "3/2 of it"), (2 / 3, "2/3 of it")) if abs(ratio / r - 1) <= 0.01), None)
    say(f"  agreement  analysed {m['tempo']:.3f} BPM = {ratio:.4f} × the composer's" + (f" — {level}" if level else f" — {tint(33, 'not a simple ratio')}"))
    unit = beat / round(ratio) if ratio > 1.5 else beat * round(1 / ratio) if ratio < 0.75 else beat
    off = np.array([(b + unit / 2) % unit - unit / 2 for b in m["beats"]])
    if not len(off):
        return
    lag = float(np.median(off))
    around = np.abs(off - lag)
    say(f"             the mix sounds {lag * 1000:+.0f} ms after the composer's grid (median; the bounce's compressors look ahead, a voice "
        f"has an attack) — around that, {np.mean(around <= 0.020) * 100:.0f} % of the beats within 20 ms, {np.mean(around <= 0.035) * 100:.0f} % within 35 ms")


# ══════════════════════════ --snap: the cuts against the grid ═══════════════
MIN_SCENE, MAX_SCENE, FRAME = 1.5, 60.0, 1 / 24  # build.py's scene range and the frame a cut may be off by


def seconds(x):
    """A duration as //@durations takes it: exact to the microsecond, no trailing zeros."""
    return f"{x:.6f}".rstrip("0").rstrip(".")


def grid_lines(scene, g, unit, horizon):
    """The lines a cut may land on — the grid the video plays (the build's report `g`), carried on to `horizon` seconds."""
    import build as builder
    period = g["bar"] if unit == "bar" else g["beat"]
    if g["source"] == "score":  # the composer's grid is a line from 0 at the tempo it plays (lock on or off): extend it exactly
        return [k * period for k in range(int(horizon / period) + 2)]
    try:  # a music file: its own grid (looped, steady or as tracked), as modules/beats.js builds it
        mg = builder.music_grid(scene, horizon=horizon)
    except builder.BuildError as e:
        raise BeatsError("; ".join(e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]))
    return mg["downbeats" if unit == "bar" else "beats"]


def snap_scene(scene, unit):
    """`reely beats <scene> --snap [bar|beat]`: every cut against the grid, then the exact lines that put them on it."""
    import tempfile
    import build as builder
    rep = {}
    with tempfile.TemporaryDirectory(prefix="reely-beats-") as tmp:
        try:
            builder.build(scene, name=re.sub(r"\.scene$", "", scene.stem), out_dir=tmp, quiet=True, report=rep)
        except builder.BuildError as e:
            probs = e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
            raise BeatsError(f"{scene.name} does not build — " + "; ".join(probs[:3]))
    g = rep.get("grid")
    if not g:
        raise BeatsError(f"{scene.name}: the build reported no beat grid (modules/beats.js is not in this build)")
    if g.get("none"):
        raise BeatsError(f"{scene.name}: this video {g['none']}")
    meta = builder.parse_meta(scene.read_text(encoding="utf-8"))
    starts, durs, total, loop = g["starts"], g["durs"], float(g["duration"]), bool(g.get("loop"))
    n, period = len(durs), g["bar"] if unit == "bar" else g["beat"]
    lines = grid_lines(scene, g, unit, total + n * period + MAX_SCENE)
    name, label = ("bar line", "bars") if unit == "bar" else ("beat", "beats")
    near = lambda t: min(lines, key=lambda x: abs(x - t))  # noqa: E731
    src = ("the score" + (f" (lock on: {g['authoredTempo']:g} BPM as written, rounded so whole bars fill a scene)" if g.get("lock") and abs(g["authoredTempo"] - g["tempo"]) > 1e-6 else "")
           if g["source"] == "score" else f"{meta.get('music', '').split('file=')[-1].split()[0]} ({'its beat grid manifest' if g['source'] == 'manifest' else 'the grid //@beats declares'})")
    say(f"{scene.name} — the cuts against the music's {name}s")
    say(f"  grid    {src} at {g['tempo']:.6g} BPM: a {name} every {period:.4f} s" + (f", the first downbeat at {g['offset']:.3f} s" if g.get("offset") else ""))
    cuts = [(i + 1, starts[i]) for i in range(1, n)] + ([("wrap", total)] if loop else [])
    say(f"  {'cut':>6}  {'at':>9}  {'nearest ' + name:>17}  {'off':>8}")
    off = 0
    for who, t in cuts:
        x = near(t)
        bad = abs(t - x) > FRAME + 1e-6
        off += bad
        what = f"→ {who:>2}" if who != "wrap" else "wrap"
        say(f"  {what:>6}  {t:8.3f}s  {x:16.3f}s  {round((t - x) * 1000) + 0:+6.0f} ms  " + (tint(33, "✗ off") if bad else tint(32, "✓")))
    if not cuts:
        say("  one scene and no loop: there is no cut to put on the grid")
        return 0
    if not off:
        say(f"\n  every cut is on a {name} (within a frame, {FRAME * 1000:.0f} ms) — nothing to change")
        return 0
    say(f"\n  {off} of {len(cuts)} cut{'s' if len(cuts) > 1 else ''} off the {name}s by more than a frame ({FRAME * 1000:.0f} ms)")
    rel = builder.scene_label(scene)
    if meta.get("narration"):  # a narrated video: the scenes last as long as their sentences — the tails take the slack
        man = json.loads((scene.parent / meta["narration"]).read_text(encoding="utf-8"))
        recorded = str(man.get("voice", "")).startswith("recording")
        t0, pads = 0.0, []
        for d in durs:
            end = t0 + d
            x = next((x for x in lines if x >= end - 1e-4), end)
            pads.append(x - end)
            t0 = x
        say(f"\n  every scene holds on to the next {name} — these tails put each cut on one (the music as it plays now, {g['tempo']:.6g} BPM):\n")
        for i, (sc, pad) in enumerate(zip(man["scenes"], pads)):
            tail = float(sc.get("tail", man.get("tail", builder.TAIL)))
            say(f"    scene {i + 1:2d}   tail: {tail + pad:.2f}" + (f"     (+{pad:.2f} s)" if pad > 0.005 else "     (as it is)"))
        say(f"\n  write them next to each scene's `say`, then run  reely narrate {rel}  again — or let narrate pad them itself:")
        say(f"    reely narrate {rel} --grid {unit}" + ("   (with the same --audio / --words: a recording's cuts move inside its pauses)" if recorded else "")
            + ("\n    (--grid plays the score at its tempo as written, " + f"{g['authoredTempo']:g} BPM, with lock off)" if g["source"] == "score" and g.get("lock") else ""))
        return 0
    if not meta.get("durations"):  # evenly long scenes: a whole number of units each keeps them even, when the grid repeats from 0
        k = max(round(durs[0] / period), math.ceil((MIN_SCENE - 1e-6) / period))
        even = round(k * period, 6)
        if even <= MAX_SCENE and all(abs(near(j * even) - j * even) <= 1e-3 for j in range(1, n + 1)):
            say(f"\n  every scene {seconds(even)} s long ({k} {label if k > 1 else name}) puts every cut on a {name} — in the meta block, write:\n")
            say(f"//@sceneDuration {seconds(even)}")
            return 0
    # //@durations (or even scenes on a grid that does not start at 0): each cut moves to the nearest line, each scene 1.5–60 s
    prev, new = 0.0, []
    for i in range(n):
        last = i == n - 1
        c = total if last else starts[i + 1]
        if last and not loop:  # the end of a video that does not loop is not a cut: the last scene keeps its length
            x = prev + max(MIN_SCENE, durs[i])
        else:
            ok = [x for x in lines if MIN_SCENE - 1e-6 <= x - prev <= MAX_SCENE + 1e-6]
            if not ok:
                raise BeatsError(f"scene {i + 1}: no {name} lies 1.5–60 s after the cut before it — try --snap beat")
            x = min(ok, key=lambda x: (abs(x - c), x))
        new.append(round(x - prev, 6))
        prev = x
    count, prev = [], 0.0
    for i, d in enumerate(new):
        k = sum(1 for x in lines if prev - 1e-6 <= x < prev + d - 1e-6)
        if i == n - 1 and not loop and abs(d / period - round(d / period)) > 1e-3:  # the last scene kept its length: a fraction of a bar
            k = f"{d / period:.2f}".rstrip("0")
        count.append(k)
        prev += d
    say(f"\n  these lengths put every cut on a {name} — " + ("replace the //@durations line with:" if meta.get("durations") else
                                                         "in the meta block, write (it replaces //@scenes and //@sceneDuration):") + "\n")
    say("//@durations " + ", ".join(seconds(d) for d in new))
    say(f"// {label} per scene: " + ", ".join(str(c) for c in count) + ("" if loop else "  (the last scene keeps its length: the end is not a cut)"))
    moved = [f"scene {i + 1} {'+' if d > o else ''}{seconds(d - o)} s" for i, (d, o) in enumerate(zip(new, durs)) if abs(d - o) > 1e-6]
    if moved:
        say("  (" + ", ".join(moved) + ")")
    return 0


# ══════════════════════════ the command ═════════════════════════════════════
def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely beats", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input", help="a scene file (its //@music file= track) or an audio file")
    ap.add_argument("--out", help="where to write the manifest (default for a scene file: <name>.beats.json next to it; an audio file: none)")
    ap.add_argument("--json", action="store_true", help="print the manifest to stdout instead of the table")
    ap.add_argument("--tempo", type=float, help="pin the tempo (BPM): the tracker follows this period")
    ap.add_argument("--tempo-range", type=float, nargs=2, metavar=("LO", "HI"), help="only consider tempi between LO and HI BPM")
    ap.add_argument("--meter", type=int, default=4, choices=range(2, 13), metavar="N", help="beats to the bar (default 4; 3 for a waltz)")
    ap.add_argument("--plot", help="draw the analysis over the waveform into this PNG")
    ap.add_argument("--click", help="write the track with a click on every beat (accented on beat 1) into this WAV")
    ap.add_argument("--mix", action="store_true", help="analyse the video's own bounced mix (scene files only) and compare it with the composer's grid")
    ap.add_argument("--chrome", help="the Chromium to bounce --mix with (default: $REELY_CHROME, then record.py's search)")
    ap.add_argument("--snap", nargs="?", const="bar", choices=["bar", "beat"],
                    help="scene files: how far each cut lies from the music's bar lines (or beats), and the //@durations line or tails that land on them")
    a = ap.parse_args(argv)
    try:
        import build as builder
        builder.console()
    except Exception:  # noqa: BLE001 - the analysis itself never needs build.py
        pass
    if a.tempo is not None and not 20 <= a.tempo <= 400:
        print(f"reely beats: --tempo {a.tempo:g} is not a tempo — give beats per minute, 20–400 (e.g. --tempo 128)", file=sys.stderr)
        return 2
    if a.tempo_range and not (20 <= a.tempo_range[0] < a.tempo_range[1] <= 400 and a.tempo_range[1] / a.tempo_range[0] >= 1.1):
        print(f"reely beats: --tempo-range {a.tempo_range[0]:g} {a.tempo_range[1]:g} must be two tempi in BPM, low then high, at least 10 % apart (e.g. --tempo-range 80 100)", file=sys.stderr)
        return 2
    try:
        return run(a)
    except BeatsError as e:
        print(f"reely beats: {e}", file=sys.stderr)
        return 2


def run(a):
    src = Path(a.input)
    if not src.is_file():
        raise BeatsError(f"not found: {a.input}")
    scene = src if src.name.endswith(".js") else None
    if a.snap:
        if not scene:
            raise BeatsError(f"--snap reads a scene file's cuts — give videos/<name>.scene.js, not {src.name}")
        return snap_scene(scene, a.snap)
    out_path = Path(a.out) if a.out else None
    where = None
    if scene:
        import build as builder
        meta = builder.parse_meta(scene.read_text(encoding="utf-8"))
        if "music" not in meta:
            raise BeatsError(f"{scene.name} has no //@music line — give a scene file (videos/<name>.scene.js) or an audio file")
        music = builder.parse_kv(meta.get("music", ""))
        stem = re.sub(r"\.scene$", "", scene.stem)
        if a.mix:
            print(f"bouncing the mix of {scene.name} (a minute or two: the page renders its whole soundtrack offline)…",
                  file=sys.stderr if a.json else sys.stdout, flush=True)  # --json keeps stdout for the manifest
            data, score = bounce_mix(scene, a.chrome)
            import tempfile
            with tempfile.TemporaryDirectory(prefix="reely-beats-") as tmp:
                wav = Path(tmp) / f"{stem}.mix.wav"
                wav.write_bytes(data)
                m = analyse_file(wav, a, out_path, f"{stem}.mix.wav", where=f"the bounced mix of {scene.name}", keep_audio=True)
                if not a.json:
                    compare_grid(m, score, a.meter)
            return 0
        if not music.get("file"):
            mood = music.get("mood", "?")
            say(f"{scene.name} plays the generative score (mood={mood}" + (f", tempo={music['tempo']}, which the composer may round so whole bars fill a scene"
                                                                       if music.get("tempo") else "") + ").\n"
                "Its beat grid is analytic: the composer places every note on its own grid, so there is nothing to measure and no\n"
                "manifest to write. To hear how the mix lines up with that grid anyway:  reely beats " + str(a.input) + " --mix")
            return 0
        audio = (scene.parent / music["file"]).resolve()
        if not audio.is_file():
            raise BeatsError(f"//@music file={music['file']} is not next to {scene.name}")
        out_path = out_path or scene.parent / f"{stem}.beats.json"
        where = f"//@music file={music['file']} of {scene.name}"
        analyse_file(audio, a, out_path, music["file"], where=where)
        if not a.json and meta.get("beats") != out_path.name and out_path.parent.resolve() == scene.parent.resolve():
            say(f"\n  ! add this line to the meta block of {scene.name}:   //@beats {out_path.name}")
        return 0
    analyse_file(src, a, out_path, src.name)
    return 0


def analyse_file(audio, a, out_path, audio_name, where=None, keep_audio=False):
    """Decode, analyse, write the manifest (when there is somewhere to write it), print, plot, click. → the manifest."""
    x = decode(audio)
    res = analyse(x, meter=a.meter, tempo=a.tempo, tempo_range=tuple(a.tempo_range) if a.tempo_range else None)
    m = manifest(res, audio_name, sha256(audio))
    text = dumps(m)
    wrote = None
    if out_path:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        if keep_audio:  # a manifest of a bounced mix keeps its audio beside it, so the hash names a file that exists
            (out_path.parent / audio_name).write_bytes(Path(audio).read_bytes())
        same = out_path.is_file() and out_path.read_text(encoding="utf-8") == text
        if not same:
            out_path.write_text(text, encoding="utf-8")
        wrote = f"{out_path}" + ("  (already up to date — nothing changed)" if same else "")
    if a.json:
        sys.stdout.write(text)
    else:
        report(m, res, where, wrote)
    if a.plot:
        Path(a.plot).parent.mkdir(parents=True, exist_ok=True)
        plot(x, res, m, a.plot, f"{audio_name} — reely beats")
        if not a.json:
            say(f"  plot       {a.plot}")
    if a.click:
        Path(a.click).parent.mkdir(parents=True, exist_ok=True)
        click_track(audio, res, a.click)
        if not a.json:
            say(f"  click      {a.click}  (a click on every beat, a higher, louder one on beat 1)")
    return m


if __name__ == "__main__":
    sys.exit(main())
