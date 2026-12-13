#!/usr/bin/env python3
"""
mixqa.py — how the mix sounds, measured on samples: loudness curves, dips, the duck's pumping, the voice masked by the
music, and a loop's seam. Pure numpy (no scipy); `reely qa` (qa.py) and `reely loopqa` (tools/loopqa.py) call it.

    k_weight(x, sr)                        the BS.1770 K-weighting (a high shelf + a high-pass), applied in the frequency domain
    loudness_track(x, sr, window, hop)     → (times, LUFS): momentary (0.4 s) or short-term (3 s) loudness every `hop` s;
                                           loop=True reads the signal round (the window wraps at the ends)
    dips(times, lufs, declared, …)         short-term loudness falling more than `drop` LU under the level around it and
                                           coming back, outside a declared silence → [{ t0, t1, t, depth }]
    seam_level(x, sr)                      a loop's wrap: the short-term and momentary loudness at the seam against the
                                           level around it → { st_dip, mom_dip, … } (a dip of more than 1.5 LU fails loopqa)
    band_jump(x, sr, at, span)             the low / mid / high band levels just before `at` against just after it → dB
    masking(voice, rest, sr)               the voice against everything else in the voice's band (300 Hz – 4 kHz), on
                                           the frames where the voice speaks → { median, p10, low_share, frames }
    fx_over_voice(voice, fx, sr)           the effects against the voice while a word is spoken (momentary loudness) → the
                                           stretches where an effect is more than FX_OVER_LU louder than the voice
    peak_margin(voice, rest, sr, tension)  the voice over the rest in its band while a WORD is spoken, by the tension curve's
                                           level (calm < 0.4, peak ≥ PEAK_TENSION) → { peak, calm, … } (median dB per band)
    pumping(voice, rest, sr)               the music's floor rising in a short breath of the voice over its level under the
                                           phrases either side (a duck that lets go and grabs again) → { events, per_minute, times }
    plot_seam(path, …)                     the loudness across a loop's wrap as a picture (PIL)

Everything is deterministic and works on float arrays [n] or [n, channels] in −1…1.
"""
import math

import numpy as np

MOMENTARY, SHORT = 0.4, 3.0
VOICE_BAND = (300.0, 4000.0)
SEAM_DIP_LU = 1.5  # a loop's seam: the loudness may not dip more than this under the level around it
DIP_LU = 6.0  # reely qa: a short-term dip deeper than this outside a declared silence is a hole in the mix (a warning)…
HOLE_LU = 10.0  # …and deeper than this an error
MASK_DB = 6.0  # reely qa: in the voice's band the voice should stand this far above the music and the effects…
MASK_SHARE = 0.3  # …and a mix where more than this share of the spoken frames falls short masks the voice
FX_OVER_LU = 3.0  # reely qa: an effect louder than the voice by more than this while a word is spoken (a warning)…
FX_BURY_LU = 6.0  # …and by more than this an error: the word is buried
PUMP_PER_MIN = 10.0  # reely qa: more swells-and-ducks a minute than this is pumping
PEAK_TENSION = 0.75  # reely qa: where the tension curve stands this high or higher is the peak…
PEAK_MARGIN_DB = 8.0  # …and there the voice should stand this far over the music and the effects in its band (a warning)


def _mono2(x):
    x = np.asarray(x, dtype=np.float64)
    return x[:, None] if x.ndim == 1 else x


def _biquad_response(b, a, w):
    """|H(e^jw)|² of a biquad at the angular frequencies w (rad / sample)."""
    z = np.exp(-1j * w)
    h = (b[0] + b[1] * z + b[2] * z * z) / (a[0] + a[1] * z + a[2] * z * z)
    return np.abs(h) ** 2


def k_filter_gain(sr, n):
    """The K-weighting's power gain at the rfft bins of an n-sample signal at sr (BS.1770, any rate)."""
    w = 2 * np.pi * np.fft.rfftfreq(n, 1.0 / sr) / sr
    # stage 1: a high shelf (+4 dB above ~1.5 kHz); stage 2: a high-pass at 38 Hz — the generic design (pyloudnorm's)
    G, Q, fc = 4.0, 1 / math.sqrt(2), 1500.0
    A = 10 ** (G / 40.0)
    w0 = 2 * math.pi * fc / sr
    alpha = math.sin(w0) / (2 * Q)
    b = [A * ((A + 1) + (A - 1) * math.cos(w0) + 2 * math.sqrt(A) * alpha), -2 * A * ((A - 1) + (A + 1) * math.cos(w0)), A * ((A + 1) + (A - 1) * math.cos(w0) - 2 * math.sqrt(A) * alpha)]
    a = [(A + 1) - (A - 1) * math.cos(w0) + 2 * math.sqrt(A) * alpha, 2 * ((A - 1) - (A + 1) * math.cos(w0)), (A + 1) - (A - 1) * math.cos(w0) - 2 * math.sqrt(A) * alpha]
    g1 = _biquad_response(b, a, w)
    Q2, fc2 = 0.5, 38.0
    w0 = 2 * math.pi * fc2 / sr
    alpha = math.sin(w0) / (2 * Q2)
    b = [(1 + math.cos(w0)) / 2, -(1 + math.cos(w0)), (1 + math.cos(w0)) / 2]
    a = [1 + alpha, -2 * math.cos(w0), 1 - alpha]
    return g1 * _biquad_response(b, a, w)


def k_weight(x, sr):
    """x [n, ch] → the K-weighted signal (zero-phase: the magnitude of BS.1770's filters, applied by FFT)."""
    x = _mono2(x)
    n = len(x)
    g = np.sqrt(k_filter_gain(sr, n))
    return np.stack([np.fft.irfft(np.fft.rfft(x[:, c]) * g, n) for c in range(x.shape[1])], axis=1)


def loudness_track(x, sr, window=SHORT, hop=0.1, loop=False, weighted=None):
    """→ (times, LUFS): the loudness of the `window` s centred on each time, every `hop` s from 0 to the end. `weighted`:
    the K-weighted signal when the caller has it already. loop: the window wraps round the ends (a loop's sound)."""
    kw = k_weight(x, sr) if weighted is None else weighted
    p = np.sum(kw * kw, axis=1)  # the channels' powers summed (L + R, weight 1 each)
    n = len(p)
    w = max(1, int(round(window * sr)))
    if loop:
        ext = np.concatenate([p[-w:], p, p[:w]])
        off = w
    else:
        ext, off = p, 0
    cs = np.concatenate([[0.0], np.cumsum(ext)])
    times = np.arange(0.0, n / sr + 1e-9, hop)
    out = []
    for t in times:
        c = int(round(t * sr)) + off
        a, b = c - w // 2, c + (w - w // 2)
        if not loop:
            a, b = max(0, a), min(n, b)
        a, b = max(0, a), min(len(ext), b)
        ms = (cs[b] - cs[a]) / max(1, b - a)
        out.append(-0.691 + 10 * math.log10(ms) if ms > 1e-12 else -120.0)
    return times, np.asarray(out)


def _inside(t, spans, pad=0.0):
    return any(a - pad <= t <= b + pad for a, b in spans)


def dips(times, lufs, declared=(), drop=DIP_LU, around=4.0, edge=1.5, floor=-50.0):
    """
    Short-term dips in a mix → [{ t0, t1, t, depth }]: stretches where the loudness falls more than `drop` LU under the
    median of the `around` s either side and comes back, outside `declared` spans (a mute, a freeze, a form's silence,
    padded by the window) and the first and last `edge` s. Stretches already under `floor` LUFS around them (a quiet video)
    are not judged.
    """
    times = np.asarray(times, dtype=np.float64)
    v = np.asarray(lufs, dtype=np.float64)
    if len(times) < 3:
        return []
    hop = times[1] - times[0]
    k = max(1, int(round(around / hop)))
    end = times[-1]
    flagged = []
    for j, t in enumerate(times):
        if t < edge or t > end - edge or _inside(t, declared, SHORT / 2):
            continue
        ctx = np.concatenate([v[max(0, j - k):max(0, j - k // 4)], v[j + k // 4 + 1:j + k + 1]])
        if len(ctx) < 4:
            continue
        ref = float(np.median(ctx))
        if ref < floor:
            continue
        if ref - v[j] > drop:
            flagged.append((t, ref - v[j]))
    out = []
    for t, d in flagged:
        if out and t - out[-1]["t1"] <= hop * 1.5:
            o = out[-1]
            o["t1"] = round(t, 3)
            if d > o["depth"]:
                o["depth"], o["t"] = round(d, 2), round(t, 3)
        else:
            out.append({"t0": round(t, 3), "t1": round(t, 3), "t": round(t, 3), "depth": round(d, 2)})
    return out


def seam_level(x, sr, around=6.0, hop=0.05):
    """
    A loop's seam (the last sample runs into the first): the short-term (3 s) and momentary (0.4 s) loudness centred on
    the wrap against their median over the `around` s either side of it (the wrap's own window left out), read round the
    loop → { st_wrap, st_around, st_dip, mom_wrap, mom_around, mom_dip, curve: { t, st, mom } } — a dip is negative.
    `curve` runs from −around to +around seconds about the wrap, for the plot.
    """
    x = _mono2(x)
    n = len(x)
    D = n / sr
    kw = k_weight(x, sr)
    ts, st = loudness_track(x, sr, SHORT, hop, loop=True, weighted=kw)
    _, mo = loudness_track(x, sr, MOMENTARY, hop, loop=True, weighted=kw)
    m = len(ts)
    span = min(around, D / 2 - hop)
    k = max(1, int(round(span / hop)))
    # the curve about the wrap: the end of the loop then its head
    idx = [(j % m) for j in range(m - k, m + k + 1)]
    rel = [round((j - m) * hop, 4) for j in range(m - k, m + k + 1)]
    st_c, mo_c = st[idx], mo[idx]
    centre = k
    excl_st, excl_mo = int(round(SHORT / 2 / hop)), int(round(MOMENTARY / hop))

    def dip(curve, excl):
        ctx = np.concatenate([curve[:max(0, centre - excl)], curve[centre + excl + 1:]])
        ref = float(np.median(ctx)) if len(ctx) else float(curve[centre])
        return float(curve[centre]), ref, float(curve[centre]) - ref

    sw, sa, sd = dip(st_c, excl_st)
    mw, ma, md = dip(mo_c, excl_mo)
    return {"st_wrap": round(sw, 2), "st_around": round(sa, 2), "st_dip": round(sd, 2), "mom_wrap": round(mw, 2), "mom_around": round(ma, 2), "mom_dip": round(md, 2),
            "curve": {"t": rel, "st": [round(float(v), 2) for v in st_c], "mom": [round(float(v), 2) for v in mo_c]}}


BANDS = ((20.0, 250.0), (250.0, 4000.0), (4000.0, 16000.0))


def band_levels(seg, sr):
    """dB of the low (< 250 Hz), mid (250 Hz – 4 kHz) and high (> 4 kHz) bands of a mono segment."""
    seg = np.asarray(seg, dtype=np.float64)
    if len(seg) < 16:
        return [-120.0] * len(BANDS)
    spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)))) ** 2
    f = np.fft.rfftfreq(len(seg), 1.0 / sr)
    out = []
    for lo, hi in BANDS:
        e = float(np.sum(spec[(f >= lo) & (f < hi)])) / len(seg)
        out.append(10 * math.log10(e) if e > 1e-14 else -120.0)
    return out


BAND_RANGE = 20.0  # a band more than this under the loudest one (either side) is not heard against it: it is floored there


def band_jump(x, sr, at, span=0.3, loop=True):
    """
    The largest change of a band's level from the `span` s before `at` to the `span` s after it (dB; the signal read
    round). Each band is floored BAND_RANGE dB under the loudest band of the two windows: the balance of what is heard,
    not a near-silent band's −80 → −50 dB.
    """
    x = _mono2(x).mean(axis=1)
    n = len(x)
    c, w = int(round(at * sr)), int(round(span * sr))
    take = (lambda a, b: x[np.arange(a, b) % n]) if loop else (lambda a, b: x[max(0, a):min(n, b)])
    before, after = band_levels(take(c - w, c), sr), band_levels(take(c, c + w), sr)
    top = max(max(before), max(after))
    if top <= -90:
        return 0.0
    fl = top - BAND_RANGE
    return float(max(abs(max(a, fl) - max(b, fl)) for a, b in zip(before, after)))


def spectrum_seam(x, sr, samples=24, span=0.3, at=None):
    """
    A loop's seam in the spectrum: the band jump across the wrap against the same jump at `samples` instants spread
    over the loop (the music changes as it goes) and at the instants `at` (s; the beat lines: the wrap is on a beat, and
    a kick on every beat jumps the low band there too) → { wrap, median, p90, limit, ok }: the wrap may jump no more
    than the 90th percentile of those plus 3 dB, and never needs to be under 6 dB.
    """
    n = len(_mono2(x))
    D = n / sr
    pts = [t for t in (at or []) if span <= t <= D - span] + [(k + 0.5) * D / samples for k in range(samples)]
    js = [band_jump(x, sr, t, span) for t in pts]
    wrap = band_jump(x, sr, 0.0, span)
    p90 = float(np.percentile(js, 90)) if js else 0.0
    limit = max(6.0, p90 + 3.0)
    return {"wrap": round(float(wrap), 2), "median": round(float(np.median(js)) if js else 0.0, 2), "p90": round(p90, 2), "limit": round(limit, 2), "ok": bool(wrap <= limit)}


def _stft_band(x, sr, band=VOICE_BAND, win=0.05, hop=0.025):
    """Power in `band` per frame of a mono signal → (times, dB)."""
    x = _mono2(x).mean(axis=1)
    w, h = int(round(win * sr)), int(round(hop * sr))
    if len(x) < w:
        return np.zeros(0), np.zeros(0)
    nf = 1 + (len(x) - w) // h
    win_f = np.hanning(w)
    f = np.fft.rfftfreq(w, 1.0 / sr)
    sel = (f >= band[0]) & (f < band[1])
    out = np.empty(nf)
    for k in range(nf):
        seg = x[k * h:k * h + w] * win_f
        e = float(np.sum(np.abs(np.fft.rfft(seg))[sel] ** 2)) / w
        out[k] = 10 * math.log10(e) if e > 1e-14 else -140.0
    return (np.arange(nf) * h + w / 2) / sr, out


def masking(voice, rest, sr, band=VOICE_BAND):
    """
    The voice against everything else (music, effects, beds) in the voice's band, on the frames where the voice speaks
    (its band level within 25 dB of its loud frames, above −60 dB) → { median, p10, low_share, frames }: dB of voice over
    the rest; low_share the share of spoken frames under MASK_DB.
    """
    n = min(len(voice), len(rest))
    tv, v = _stft_band(np.asarray(voice)[:n], sr, band)
    _, r = _stft_band(np.asarray(rest)[:n], sr, band)
    if not len(v):
        return {"median": None, "p10": None, "low_share": 0.0, "frames": 0}
    loud = np.percentile(v, 95)
    spoken = (v > loud - 25) & (v > -60)
    if not spoken.any():
        return {"median": None, "p10": None, "low_share": 0.0, "frames": 0}
    d = v[spoken] - r[spoken]
    return {"median": round(float(np.median(d)), 2), "p10": round(float(np.percentile(d, 10)), 2), "low_share": round(float(np.mean(d < MASK_DB)), 3), "frames": int(spoken.sum())}


def fx_over_voice(voice, fx, sr, over=FX_OVER_LU, window=MOMENTARY, hop=0.05, words=None, pad=0.1):
    """
    The effects stem against the voice stem on the frames where a word is spoken (the voice's momentary loudness within
    20 LU of its loud frames, above −50 LUFS; with `words` — [(t0, t1)] of the narration manifest — only frames whose
    centre lies inside a word, ± `pad` s: a breath before a phrase is voice, not a word an effect can bury): the stretches where the effects' momentary loudness is more than `over`
    LU above the voice's → { events: [{ t0, t1, t, over }], worst (LU: the largest fx − voice on a spoken frame, None
    without speech), frames }. Both stems as the page bounces them: at the mix's gain, the duck applied.
    """
    n = min(len(voice), len(fx))
    if not n:
        return {"events": [], "worst": None, "frames": 0}
    ts, lv = loudness_track(np.asarray(voice)[:n], sr, window, hop)
    _, lf = loudness_track(np.asarray(fx)[:n], sr, window, hop)
    spoken = (lv > np.percentile(lv, 95) - 20) & (lv > -50)
    if words:
        inside = np.zeros(len(ts), dtype=bool)
        for a, b in words:
            inside |= (ts >= a - pad) & (ts <= b + pad)
        spoken &= inside
    if not spoken.any():
        return {"events": [], "worst": None, "frames": 0}
    d = lf - lv
    events = []
    for a, b in _runs(spoken & (d > over)):
        k = a + int(np.argmax(d[a:b]))
        events.append({"t0": round(float(ts[a]), 2), "t1": round(float(ts[b - 1] + hop), 2), "t": round(float(ts[k]), 2), "over": round(float(d[k]), 2)})
    return {"events": events, "worst": round(float(d[spoken].max()), 2), "frames": int(spoken.sum())}


def envelope_db(x, sr, win=0.05, hop=0.01):
    """RMS in dBFS every `hop` s over `win` s → (times, dB)."""
    x = _mono2(x).mean(axis=1)
    w, h = int(round(win * sr)), int(round(hop * sr))
    p = np.concatenate([[0.0], np.cumsum(x * x)])
    idx = np.arange(0, max(1, len(x) - w), h)
    ms = (p[idx + w] - p[idx]) / w
    return (idx + w / 2) / sr, np.where(ms > 1e-14, 10 * np.log10(np.maximum(ms, 1e-14)), -140.0)


def _runs(mask):
    """[(start, end)] index runs where mask is true (end exclusive)."""
    out, k, n = [], 0, len(mask)
    while k < n:
        if mask[k]:
            e = k
            while e < n and mask[e]:
                e += 1
            out.append((k, e))
            k = e
        else:
            k += 1
    return out


def peak_margin(voice, rest, sr, tension, words=None, band=VOICE_BAND, peak=PEAK_TENSION, calm=0.4):
    """
    The voice over everything else in its band (300 Hz – 4 kHz) on the frames where a word is spoken (the voice's band
    level within 25 dB of its loud frames, above −60 dB; with `words` [(t0, t1)] only inside a word), split by the tension
    curve where the frame is — `tension`: (times, values), the designed curve sampled → { peak, calm, mid: the median
    margin in dB (None where no word is spoken there), peak_p10, frames: { peak, calm, mid } }. At the peak the music is at
    its loudest: a margin under PEAK_MARGIN_DB there buries words a calm scene keeps.
    """
    n = min(len(voice), len(rest))
    tv, v = _stft_band(np.asarray(voice)[:n], sr, band)
    _, r = _stft_band(np.asarray(rest)[:n], sr, band)
    out = {"peak": None, "calm": None, "mid": None, "peak_p10": None, "frames": {"peak": 0, "calm": 0, "mid": 0}}
    if not len(v):
        return out
    spoken = (v > np.percentile(v, 95) - 25) & (v > -60)
    if words:
        inside = np.zeros(len(tv), dtype=bool)
        for a, b in words:
            inside |= (tv >= a) & (tv <= b)
        spoken &= inside
    z = np.interp(tv, np.asarray(tension[0], dtype=float), np.asarray(tension[1], dtype=float))
    d = v - r
    for name, sel in (("peak", z >= peak), ("calm", z < calm), ("mid", (z >= calm) & (z < peak))):
        s = spoken & sel
        out["frames"][name] = int(s.sum())
        if s.sum() >= 8:
            out[name] = round(float(np.median(d[s])), 2)
            if name == "peak":
                out["peak_p10"] = round(float(np.percentile(d[s], 10)), 2)
    return out


def pumping(voice, rest, sr, rise=4.0, gap=(0.15, 1.5), side=0.5):
    """
    The duck pumping: in a short gap of the voice (`gap` s), everything but the voice rising `rise` dB over its level
    under the phrases either side (the lower quartile of `side` s of each) → { events, per_minute, times }. The floor, not peaks:
    a drum hit in a breath is the groove, not the duck; a duck that lets go in every breath and grabs again is a pump.
    """
    n = min(len(voice), len(rest))
    t, e = envelope_db(np.asarray(rest)[:n], sr)
    if len(e) < 5:
        return {"events": 0, "per_minute": 0.0, "times": []}
    _, ve = envelope_db(np.asarray(voice)[:n], sr)
    m = min(len(e), len(ve))
    t, e, ve = t[:m], e[:m], ve[:m]
    hop = 0.01
    voiced = ve > (np.percentile(ve, 95) - 30)
    # close the voice's own dips shorter than 60 ms (the stops between syllables are not gaps)
    for a, b in _runs(~voiced):
        if (b - a) * hop < 0.06 and a > 0 and b < m:
            voiced[a:b] = True
    sv, times = int(round(side / hop)), []
    for a, b in _runs(~voiced):
        if a == 0 or b >= m or not (gap[0] <= (b - a) * hop <= gap[1]):
            continue
        g = float(np.percentile(e[a:b], 25))
        before, after = float(np.percentile(e[max(0, a - sv):a], 25)), float(np.percentile(e[b:b + sv], 25))
        if g > -60 and g - max(before, after) >= rise:
            times.append(round(float(t[(a + b) // 2]), 2))
    D = n / sr
    return {"events": len(times), "per_minute": round(len(times) / max(D, 1e-9) * 60, 2), "times": times}


def plot_seam(path, curve, D, title="", extra=None):
    """The loudness across a loop's wrap (seam_level's curve) as a PNG: short-term and momentary, the wrap at the centre."""
    from PIL import Image, ImageDraw
    W, H, L, R, T, B = 900, 420, 64, 20, 40, 46
    img = Image.new("RGB", (W, H), "#0f1420")
    d = ImageDraw.Draw(img)
    ts, st, mo = curve["t"], curve["st"], curve["mom"]
    vals = [v for v in st + mo if v > -90]
    hi = math.ceil((max(vals) if vals else -10) / 3) * 3 + 3
    lo = hi - 30
    x = lambda t: L + (t - ts[0]) / max(1e-9, ts[-1] - ts[0]) * (W - L - R)  # noqa: E731
    y = lambda v: T + (hi - max(lo, min(hi, v))) / (hi - lo) * (H - T - B)  # noqa: E731
    for v in range(int(lo), int(hi) + 1, 3):
        d.line([(L, y(v)), (W - R, y(v))], fill="#222a3a")
        d.text((6, y(v) - 6), f"{v:>4} LUFS", fill="#7f8aa3")
    for s in range(int(math.ceil(ts[0])), int(ts[-1]) + 1):
        d.line([(x(s), T), (x(s), H - B)], fill="#1b2232")
        d.text((x(s) - 8, H - B + 6), f"{s:+d}s" if s else "wrap", fill="#7f8aa3")
    d.line([(x(0), T), (x(0), H - B)], fill="#ffd166", width=2)
    d.line([(x(t), y(v)) for t, v in zip(ts, mo)], fill="#5b8def", width=1)
    d.line([(x(t), y(v)) for t, v in zip(ts, st)], fill="#7cf7d4", width=3)
    d.text((L, 12), (title + "  " if title else "") + f"loop {D:.2f} s · teal: short-term (3 s) · blue: momentary (0.4 s) · the end of the loop left of the wrap, its head right", fill="#e6e9f0")
    if extra:
        d.text((L, H - 18), extra, fill="#e6e9f0")
    img.save(path)
    return path


# ── a built page's mix (reely qa) ───────────────────────────────────────────
def page_mix(html, chrome=None):
    """
    Open a built page, bounce its mix and its voice stem → { sr, mix [n, 2], voice [n, 2] | None, declared: [(t0, t1)],
    fx [n, 2] | None (the effects stem, with a voice), regions, loop, duration }. declared: the mutes, a form's silences and the `time` freezes — quiet on purpose.
    """
    import record
    from playwright.sync_api import sync_playwright
    from tools._harness import Player, read_wav
    with sync_playwright() as pw:
        br = record.launch(pw, chrome)
        page, errs = record.open_player(br, str(html), "auto")
        p = Player(page, errs, str(html))
        try:
            stats, data = p.audio_bytes()
            sr, mix = read_wav(data)
            info = p.eval("""() => { const S = Reel.audio.session;
              return { narration: !!S.narration, loop: !!S.loop, designed: !!(Reel._video && Reel._video.loop), D: Reel.DURATION,
                       mutes: (S.mutes || []).map(m => [m.t0, m.t1]),
                       words: ((window.__VIDEO_META__ || {}).narration || { scenes: [] }).scenes.flatMap(s => (s.words || []).map(w => [+w[1], +w[2]])),
                       holds: Reel.timewarp && Reel.timewarp.holds ? Reel.timewarp.holds() : [],
                       tension: Reel.tension && Reel.tension.active && Reel.tension.active()
                         ? Array.from({ length: Math.ceil(Reel.DURATION / 0.1) + 1 }, (_, k) => [k * 0.1, Reel.tension.at(k * 0.1)]) : null }; }""")
            voice = fx = None
            if info["narration"]:
                _, vd = p.audio_bytes({"stem": "voice", "gainDb": stats.get("gainDb", 0)})
                _, voice = read_wav(vd)
                _, fd = p.audio_bytes({"stem": "fx", "gainDb": stats.get("gainDb", 0)})
                _, fx = read_wav(fd)
        finally:
            p.close()
            br.close()
    return {"sr": sr, "mix": mix, "voice": voice, "fx": fx, "declared": [tuple(x) for x in info["mutes"]] + [tuple(x) for x in info["holds"]], "loop": info["loop"], "designed": info["designed"], "duration": info["D"], "words": [tuple(w) for w in info.get("words") or []],
            "tension": ([x[0] for x in info["tension"]], [x[1] for x in info["tension"]]) if info.get("tension") else None}


def analyse(got, dip_lu=DIP_LU):
    """
    page_mix()'s result → (findings [{ level, kind, message, t }], facts): short-term dips outside the declared silences,
    the duck pumping, the voice masked by the rest, an effect louder than the voice on a spoken word, and a loop's seam
    (its level at the wrap).
    """
    sr, mix, voice = got["sr"], got["mix"], got["voice"]
    D = got["duration"]
    n = min(len(mix), int(round(D * sr)))
    mix = mix[:n]
    out, facts = [], {}
    ts, st = loudness_track(mix, sr, SHORT, 0.1, loop=got["loop"])
    found = dips(ts, st, got["declared"], dip_lu, edge=0.0 if got["loop"] else 1.5)
    facts["dips"] = found
    for d in found[:6]:
        out.append({"level": "error" if d["depth"] > HOLE_LU else "warning", "kind": "dip", "t": d["t"], "message": f"the mix's short-term loudness falls {d['depth']:.1f} LU under the level around it ({d['t0']:.1f}–{d['t1']:.1f} s) and comes back — a hole outside any declared silence (a mute, a form's silence before its drop, a freeze)"})
    if voice is not None:
        voice = voice[:n]
        rest = mix - voice  # the stems sum to the mix before its limiter: near enough for a ratio in the voice's band
        mk = masking(voice, rest, sr)
        pm = pumping(voice, rest, sr)
        facts["masking"], facts["pumping"] = mk, pm
        if mk["median"] is not None and mk["low_share"] > MASK_SHARE:
            out.append({"level": "error" if mk["median"] < MASK_DB else "warning", "kind": "masking", "t": None,
                        "message": f"the voice stands {mk['median']:.1f} dB over the music and the effects in its band (300 Hz – 4 kHz; the median of {mk['frames']} spoken frames, {mk['low_share'] * 100:.0f} % under {MASK_DB:g} dB) — the music masks the words: lower mix.music or deepen the duck (mix.duckDb)"})
        if pm["per_minute"] > PUMP_PER_MIN:
            out.append({"level": "warning", "kind": "pumping", "t": pm["times"][0] if pm["times"] else None,
                        "message": f"the music swells and ducks again {pm['events']} times ({pm['per_minute']:.1f} a minute) in the voice's short pauses — the duck pumps: hold it through them (mix: {{ duck: {{ hold: 0.35 }} }})"})
        tz = got.get("tension")
        if tz is not None and max(tz[1]) >= PEAK_TENSION:
            pm = peak_margin(voice, rest, sr, tz, words=got.get("words") or None)
            facts["peak_margin"] = pm
            if pm["peak"] is not None and pm["peak"] < PEAK_MARGIN_DB:
                out.append({"level": "warning", "kind": "peak margin", "t": None,
                            "message": f"at the tension peak the voice stands only {pm['peak']:.1f} dB over the music and the effects while a word is spoken "
                                       f"(300 Hz – 4 kHz; {pm['calm'] if pm['calm'] is not None else '—'} dB in the calm; want {PEAK_MARGIN_DB:g}) — "
                                       f"the music swells into the words: a deeper mix.duckDb, or the peak's lift in the breaths (mix.lanes.music)"})
    if voice is not None and got.get("fx") is not None:
        fo = fx_over_voice(voice, got["fx"][:n], sr, words=got.get("words") or None)
        facts["fx_over_voice"] = fo
        for e in fo["events"][:6]:
            out.append({"level": "error" if e["over"] > FX_BURY_LU else "warning", "kind": "fx over voice", "t": e["t"],
                        "message": f"an effect is {e['over']:.1f} LU louder than the voice while a word is spoken ({e['t0']:.2f}–{e['t1']:.2f} s; more than {FX_OVER_LU:g} LU) — lower that effect's gain or move it off the word"})
    if got["loop"]:
        lv = seam_level(mix, sr)
        facts["seam"] = {k: v for k, v in lv.items() if k != "curve"}
        if lv["st_dip"] < -SEAM_DIP_LU:
            out.append({"level": "error" if got.get("designed") else "warning", "kind": "loop seam", "t": 0.0, "message": f"the loudness dips {lv['st_dip']:+.1f} LU at the loop's wrap (more than {SEAM_DIP_LU} LU) — `reely loopqa` shows where"})
    return out, facts
