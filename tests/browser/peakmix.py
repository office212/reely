"""
The mix at the peak (audio.js) — measured on real bounces of tests/peakmix.scene.js (a narrated video whose curve peaks in
scene 4, the classic effects) against the same file with `mix: { breathe: { peak: false } }` (the same breath, the old
duck: a third shallower at the peak, no carve) and with `mix: { fxUnder: 0 }`.

  margin    in the voice's band, while a word is spoken where the curve stands at 0.75 or more, the voice stands at least
            8 dB over the music and the effects (tools/mixqa.peak_margin) — and further than with the old duck
  weight    the carve takes the voice's band only: under the phrases at the peak the music below 250 Hz is within 1 dB of
            the old duck's
  bigger    the peak is still bigger where no one speaks: between the phrases the music is louder at the peak than in the
            calm; the music stem is brighter (more of it over 5 kHz) and wider (side against mid) at the peak than the
            same music with the old duck, and as it is in the calm
  accents   the classic effects step 8 dB under the words they sound on (more where the curve lifted the fx bus) (Reel.audio.describe().fxUnder) — and outside those
            spans the fx stem is the one bounced with `fxUnder: 0`, to the bounce's own noise
  stems     `headroom` (record.py --stems): one trim for all four stems, the loudest at the headroom or under, nothing
            clipped, each stem the untrimmed one × the trim; the mix's −16 LUFS / −1 dBTP untouched
The numbers are kept in out/selftest/peakmix/report.json.
"""
import json
import shutil

import numpy as np

FIX = "tests/peakmix.scene.js"


def db(x):
    v = float(np.sqrt(np.mean(np.square(x, dtype=np.float64)))) if len(x) else 0.0
    return 20 * np.log10(v) if v > 0 else -200.0


def stems(p, names=("voice", "music", "fx")):
    from tools._harness import read_wav
    stats, data = p.audio_bytes()
    sr, mix = read_wav(data)
    out = {"sr": sr, "mix": mix, "stats": stats}
    for b in names:
        _, d = p.audio_bytes({"stem": b, "gainDb": stats["gainDb"]})
        out[b] = read_wav(d)[1]
    return out


def band_share(x, sr, lo):
    """The share of a stretch's energy above `lo` Hz (mono)."""
    m = x.mean(axis=1)
    sp = np.abs(np.fft.rfft(m * np.hanning(len(m)))) ** 2
    f = np.fft.rfftfreq(len(m), 1 / sr)
    return float(sp[f >= lo].sum() / (sp.sum() + 1e-20))


def side_mid(x):
    """Side against mid in dB (a wider stereo picture is higher)."""
    return db((x[:, 0] - x[:, 1]) / 2) - db((x[:, 0] + x[:, 1]) / 2)


def run(h):
    from tools import mixqa
    src = (h.root / FIX).read_text(encoding="utf-8")
    for f in ("breath.narration.json", "breath.narration.mp3"):
        shutil.copy(h.root / "tests" / f, h.tmp / f)
    p = h.open(FIX)
    old = h.open(h.scene(src.replace("    scenes: [", "    mix: { breathe: { peak: false } },\n    scenes: [", 1), "peakmix_old"))
    rep = {}
    d = p.eval("() => Reel.audio.describe()")
    h.check(d["peakMix"] and d["peakMix"]["lane"] and old.eval("() => Reel.audio.describe().peakMix") is None, "the peak mix is on, and off with breathe: { peak: false }")
    S = list(p.starts)
    times = [k * 0.1 for k in range(int(p.duration / 0.1) + 1)]
    curve = p.eval("t => t.map(x => Reel.tension.at(x))", times)
    words = p.eval("() => Reel.audio.session.words.map(w => [w.t0, w.t1])")
    a, b = stems(p), stems(old)
    sr = a["sr"]
    n = min(len(a["mix"]), len(a["voice"]), len(b["mix"]), len(b["voice"]))

    # ── the margin at the peak ──
    def margin(x):
        return mixqa.peak_margin(x["voice"][:n], x["mix"][:n] - x["voice"][:n], sr, (times, curve), words=words)
    ma, mb = margin(a), margin(b)
    rep.update(margin=ma, margin_old=mb)
    h.check(ma["peak"] is not None and ma["peak"] >= mixqa.PEAK_MARGIN_DB, f"at the peak the voice stands {ma['peak']} dB over the rest while a word is spoken (want {mixqa.PEAK_MARGIN_DB:g})")
    h.check(mb["peak"] is not None and ma["peak"] >= mb["peak"] + 3, f"and further than with the old duck: {ma['peak']} against {mb['peak']} dB")
    h.check(ma["calm"] is not None and abs(ma["calm"] - mb["calm"]) < 1.5, f"in the calm the margin is what it was: {ma['calm']} against {mb['calm']} dB")

    # ── the carve leaves the climax its weight: the lows under the phrases at the peak are where the old duck had them ──
    def lows(x, sel):
        m_ = x[:n][sel].mean(axis=1)
        sp = np.abs(np.fft.rfft(m_ * np.hanning(len(m_)))) ** 2
        f = np.fft.rfftfreq(len(m_), 1 / sr)
        return 10 * np.log10(sp[(f >= 30) & (f < 250)].sum() + 1e-30)
    under = np.zeros(n, dtype=bool)
    for w0, w1 in words:
        under[int(w0 * sr):int(w1 * sr)] = True
    zt_ = np.interp(np.arange(n) / sr, times, curve)
    sel = under & (zt_ >= 0.75)
    weight = lows(a["music"], sel) - lows(b["music"], sel)
    rep["weight"] = round(weight, 2)
    h.check(abs(weight) < 1.0, f"under the phrases at the peak the music below 250 Hz is where the old duck had it ({weight:+.2f} dB)")

    # ── the peak is bigger between the phrases, brighter and wider ──
    seg = lambda x, u, v: x[int(u * sr):int(v * sr)]  # noqa: E731
    spoken = np.zeros(n, dtype=bool)
    for w0, w1 in words:
        spoken[max(0, int((w0 - 0.3) * sr)):int((w1 + 0.3) * sr)] = True
    zt = np.interp(np.arange(n) / sr, times, curve)
    m = a["music"][:n]
    open_peak = db(m[(~spoken) & (zt >= 0.75)])
    open_calm = db(m[(~spoken) & (zt < 0.4)])
    rep.update(open_peak=round(open_peak, 2), open_calm=round(open_calm, 2))
    h.check(open_peak > open_calm + 6, f"between the phrases the music is louder at the peak ({open_peak:.1f} dBFS) than in the calm ({open_calm:.1f})")
    pk0, pk1 = S[3] + 0.3, S[4] - 0.3  # scene 4: the peak
    bright_a, bright_b = band_share(seg(a["music"], pk0, pk1), sr, 5000), band_share(seg(b["music"], pk0, pk1), sr, 5000)
    wide_a, wide_b = side_mid(seg(a["music"], pk0, pk1)), side_mid(seg(b["music"], pk0, pk1))
    wide_calm = side_mid(seg(a["music"], S[0] + 0.5, S[1] - 0.3)) - side_mid(seg(b["music"], S[0] + 0.5, S[1] - 0.3))
    rep.update(bright=[bright_a, bright_b], wide=[round(wide_a, 2), round(wide_b, 2)], wide_calm=round(wide_calm, 2))
    h.check(bright_a > bright_b * 1.3, f"the music at the peak is brighter: {bright_a * 100:.2f} % of it over 5 kHz against {bright_b * 100:.2f} %")
    h.check(wide_a > wide_b + 1.5, f"and wider: side {wide_a:+.1f} dB against the mid, {wide_b:+.1f} dB with the old duck")
    h.check(abs(wide_calm) < 0.5, f"in the calm the picture is as wide as it was ({wide_calm:+.2f} dB)")
    st = a["stats"]
    h.check(abs(st["lufs"] - (-16)) <= 0.5 and st["truePeakDb"] <= -1.0 + 0.05, f"the record's target is met: {st['lufs']} LUFS, {st['truePeakDb']} dBTP")
    rep["mix"] = {"lufs": st["lufs"], "truePeak": st["truePeakDb"]}

    # ── the classic accents under the words they sound on ──
    spans = d["fxUnder"]
    h.check(len(spans) >= 2 and all(s["db"] >= 8 for s in spans) and any(s["db"] == 8 for s in spans) and any(s["db"] > 10 for s in spans),
            f"the effects that sound on a word: 8 dB, deeper where the curve lifted the fx bus: {spans}")
    q = h.open(h.scene(src.replace("    scenes: [", "    mix: { fxUnder: 0 },\n    scenes: [", 1), "peakmix_fx0"))
    h.check(q.eval("() => Reel.audio.describe().fxUnder") == [], "fxUnder: 0 — no step")
    fa = a["fx"][:n]
    _, d_ = q.audio_bytes({"stem": "fx", "gainDb": a["stats"]["gainDb"]})  # at the same gain: only the step differs
    from tools._harness import read_wav
    fb = read_wav(d_)[1][:n]
    inside = np.zeros(n, dtype=bool)
    near = np.zeros(n, dtype=bool)
    for s_ in spans:
        if s_["db"] == 8:  # the step measured where it is exactly 8 dB
            inside[int((s_["t0"] + 0.06) * sr):int((s_["t1"] - 0.02) * sr)] = True
        near[max(0, int((s_["t0"] - 0.05) * sr)):int((s_["t1"] + 0.4) * sr)] = True  # the step's ramps and the reverb's tail
    loud = inside & (np.abs(fb).max(axis=1) > 1e-3)
    step = db(fb[loud]) - db(fa[loud])
    rest = ~near
    resid = db(fa[rest] - fb[rest]) - db(fb[rest])
    rep.update(fx_step=round(step, 2), fx_resid=round(resid, 2))
    h.check(6.5 < step < 9.5, f"on the words they sound on the effects are {step:.1f} dB lower (8)")
    h.check(resid < -50, f"everywhere else the fx stem is the one without the step ({resid:.1f} dB of difference)")
    fo = mixqa.fx_over_voice(a["voice"][:n], fa, sr, words=words)
    rep["fx_over_voice"] = fo["worst"]
    h.check(not fo["events"], f"no effect over a word: {fo['events'][:2]}")

    # ── stems with headroom: one trim for all four ──
    got = {b_: p.eval("o => Reel.audio.bounce(o)", {"sampleRate": 48000, "stem": b_, "headroom": -20}) for b_ in ("music", "fx", "voice", "bed")}
    trims = {g["trimDb"] for g in got.values()}
    top = max(g["peakDb"] for g in got.values() if not g["silent"])
    rep["stems"] = {k: {"peak": g["peakDb"], "trim": g["trimDb"]} for k, g in got.items()}
    h.check(len(trims) == 1 and next(iter(trims)) < 0, f"one trim for all four stems: {trims}")
    h.check(top <= -20 + 0.02 and abs(top - (-20)) < 0.05 and all(g["clipped"] == 0 for g in got.values()), f"the loudest stem peaks at the headroom: {top} dBFS")
    plain = p.eval("o => Reel.audio.bounce(o)", {"sampleRate": 48000, "stem": "music"})
    h.near(got["music"]["peakDb"] - plain["peakDb"], next(iter(trims)), 0.05, "the trimmed music stem is the stem × the trim (dB)")
    real = {b_: p.eval("o => Reel.audio.bounce(o)", {"sampleRate": 48000, "stem": b_, "headroom": -1}) for b_ in ("music", "fx", "voice", "bed")}
    h.check(all(g["peakDb"] <= -1 + 0.02 and g["clipped"] == 0 for g in real.values()), f"record.py's stems never reach 0 dBFS: {[(k, g['peakDb'], g['trimDb']) for k, g in real.items()]}")
    h.out("report.json").write_text(json.dumps(rep, indent=1, default=float), encoding="utf-8")
