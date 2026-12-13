#!/usr/bin/env python3
"""
mixqa_test.py — tools/mixqa.py on signals made here: the K-weighted loudness of a 1 kHz sine (−20 LUFS at 0.1 on two
channels), a dip in the short-term loudness and a declared one, a loop's seam that dips and one that does not, the
spectrum across a seam, the voice masked by a loud bed and a clear one, and the duck pumping.

Run: python3 tests/unit/mixqa_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import mixqa  # noqa: E402

FAILS = []


def check(ok, what):
    if not ok:
        FAILS.append(what)
        print(f"✗ {what}")


sr = 16000
rng = np.random.default_rng(7)

# loudness: BS.1770's reference — a 1 kHz sine at −20 dBFS peak on both channels reads −20 LUFS (± 0.1; the K-weighting is ~0 dB at 1 kHz)
t = np.arange(sr * 8) / sr
sine = 0.1 * np.sin(2 * np.pi * 1000 * t)
st = np.stack([sine, sine], 1)
ts, lu = mixqa.loudness_track(st, sr, mixqa.SHORT, 0.1)
mid = float(np.median(lu))
check(abs(mid - (-20.0)) < 0.15, f"loudness_track: 1 kHz at 0.1 on two channels is −20 LUFS, got {mid:.2f}")
ts2, lu2 = mixqa.loudness_track(st * 0.5, sr, mixqa.SHORT, 0.1)
check(abs((float(np.median(lu2)) - mid) - (-6.02)) < 0.1, "loudness_track: half the amplitude is −6 LU")
check(float(np.median(mixqa.loudness_track(0.1 * np.sin(2 * np.pi * 40 * t), sr, mixqa.SHORT, 0.1)[1])) < mid - 0.5, "k_weight: 40 Hz counts less than 1 kHz")

# dips: a 1.5 s hole 12 dB down in a 20 s noise bed is found; declared, it is not; the edges are never judged
n = rng.standard_normal(sr * 20) * 0.1
holed = n.copy()
holed[sr * 9:int(sr * 10.5)] *= 0.25
ts, lu = mixqa.loudness_track(holed, sr, mixqa.MOMENTARY, 0.1)
d = mixqa.dips(ts, lu, drop=6.0)
check(len(d) == 1 and 8.8 <= d[0]["t"] <= 10.8, f"dips: one hole near 9–10.5 s, got {d}")
check(not mixqa.dips(ts, lu, declared=[(9.0, 10.5)], drop=6.0), "dips: a declared silence is no dip")
ts, lu = mixqa.loudness_track(n, sr, mixqa.MOMENTARY, 0.1)
check(not mixqa.dips(ts, lu, drop=6.0), "dips: a steady bed has none")

# seam_level: a loop of steady noise has no dip at the wrap; one that fades out over its last second and in over its first does
loop = rng.standard_normal(sr * 16) * 0.1
s = mixqa.seam_level(loop, sr)
check(abs(s["st_dip"]) < 0.5 and abs(s["mom_dip"]) < 1.0, f"seam_level: steady noise closes, got st {s['st_dip']} mom {s['mom_dip']}")
faded = loop.copy()
faded[:sr] *= np.linspace(0, 1, sr)
faded[-sr:] *= np.linspace(1, 0, sr)
s2 = mixqa.seam_level(faded, sr)
check(s2["st_dip"] < -mixqa.SEAM_DIP_LU and s2["mom_dip"] < s2["st_dip"], f"seam_level: a fade-out + fade-in dips (momentary deeper), got st {s2['st_dip']} mom {s2['mom_dip']}")
check(len(s2["curve"]["t"]) == len(s2["curve"]["st"]) and min(s2["curve"]["t"]) < 0 < max(s2["curve"]["t"]), "seam_level: the curve runs either side of the wrap")

# spectrum_seam: a bed that is a low hum at the end and a hiss at the start jumps at the wrap
sp = mixqa.spectrum_seam(loop, sr)
check(sp["ok"], f"spectrum_seam: steady noise is ok, got {sp}")
tl = np.arange(sr * 16) / sr
jump = np.where(tl < 8, rng.standard_normal(len(tl)) * 0.1, 0.3 * np.sin(2 * np.pi * 110 * tl))
sj = mixqa.spectrum_seam(jump, sr)  # hiss first half, hum second: the wrap joins hum → hiss
check(not sj["ok"] and sj["wrap"] > sj["limit"], f"spectrum_seam: hum into hiss at the wrap is a jump, got {sj}")

# spectrum_seam on the beat lines: a kick on every beat (the wrap is one of them) is the groove, not a change of colour
kick = rng.standard_normal(len(tl)) * 0.01
for b in range(32):  # 120 BPM: a beat every 0.5 s
    k0 = b * sr // 2
    kick[k0:k0 + sr // 8] += 0.6 * np.sin(2 * np.pi * 60 * tl[:sr // 8]) * np.exp(-tl[:sr // 8] * 30)
sk = mixqa.spectrum_seam(kick, sr, at=[b * 0.5 for b in range(1, 32)])
check(sk["ok"], f"spectrum_seam: a kick on every beat, judged on the beat lines, is ok, got {sk}")

# band_jump: a band near silence on both sides (−80 → −50 dB under a loud mid) is not heard: no jump; a loud one is
mid = 0.3 * np.sin(2 * np.pi * 1000 * tl)
hiss = np.where(tl < 8, 1e-4, 3e-3) * rng.standard_normal(len(tl))
check(mixqa.band_jump(mid + hiss, sr, 8.0, loop=False) < 1.0, f"band_jump: a faint hiss growing under a loud tone is no jump, got {mixqa.band_jump(mid + hiss, sr, 8.0, loop=False):.1f}")
loudhi = np.where(tl < 8, 0.0, 0.3) * rng.standard_normal(len(tl))
check(mixqa.band_jump(mid + loudhi, sr, 8.0, loop=False) > 10.0, "band_jump: a loud hiss coming in is")

# masking: a voice (a 600 Hz buzz in syllables) over a quiet bed is clear; over a loud bed in its band it is masked
syl = (np.sin(2 * np.pi * 1.25 * t) > 0).astype(float)  # phrases of 0.4 s, breaths of 0.4 s
voice = 0.2 * np.sign(np.sin(2 * np.pi * 600 * t)) * syl
quiet = rng.standard_normal(len(t)) * 0.005
loud = rng.standard_normal(len(t)) * 0.3
mq, ml = mixqa.masking(voice, quiet, sr), mixqa.masking(voice, loud, sr)
check(mq["median"] > mixqa.MASK_DB and mq["low_share"] < 0.1, f"masking: a quiet bed leaves the voice clear, got {mq}")
check(ml["median"] < mixqa.MASK_DB and ml["low_share"] > mixqa.MASK_SHARE, f"masking: a loud bed masks it, got {ml}")
check(mixqa.masking(np.zeros(len(t)), quiet, sr)["frames"] == 0, "masking: no voice, no frames")

# pumping: a bed that surges 10 dB in each gap of the voice and ducks back pumps; a held duck does not
gaps = 1 - syl
bed = rng.standard_normal(len(t)) * 0.02
pumped = bed * (1 + 2.2 * gaps)
held = bed.copy()
hits = bed.copy()
for k in range(0, len(t), sr // 4):  # a drum hit every quarter second, in the breaths too: the groove, not a pump
    hits[k:k + sr // 20] *= 12
pp, ph = mixqa.pumping(voice, pumped, sr), mixqa.pumping(voice, held, sr)
check(pp["per_minute"] > mixqa.PUMP_PER_MIN, f"pumping: a surge in every gap pumps, got {pp['per_minute']}/min")
check(ph["events"] == 0, f"pumping: a held duck does not, got {ph}")
check(mixqa.pumping(voice, hits, sr)["events"] == 0, f"pumping: drum hits in the breaths are not a pump, got {mixqa.pumping(voice, hits, sr)}")

# an effect louder than the voice while a word is spoken: speech at ≈ −23 LUFS for 2 s, silence, speech again; an effect of
# 0.4 s at ≈ +10 LU (2.5× the amplitude, and K-weighting favours 1.5 kHz) inside the first phrase is found (once, where it is), the same effect in the silence is not, and one 1 LU over is not
tt = np.arange(sr * 6) / sr
speech = 0.07 * np.sin(2 * np.pi * 300 * tt) * (((tt > 0.5) & (tt < 2.5)) | ((tt > 4) & (tt < 5.5)))
def burst(at, amp):
    return amp * np.sin(2 * np.pi * 1500 * tt) * ((tt > at) & (tt < at + 0.4))
fo = mixqa.fx_over_voice(speech, burst(1.2, 0.07 * 2.5), sr)
check(len(fo["events"]) == 1 and 1.0 < fo["events"][0]["t"] < 1.8 and 6 < fo["events"][0]["over"] < 12, f"fx_over_voice: an effect ≈ 10 LU over a spoken word is found, got {fo}")
fq = mixqa.fx_over_voice(speech, burst(3.0, 0.07 * 2.5), sr)
check(fq["events"] == [] and fq["worst"] < 0, f"fx_over_voice: an effect in a pause is nobody's problem, got {fq}")
fs = mixqa.fx_over_voice(speech, burst(1.2, 0.07 * 1.1), sr)
check(fs["events"] == [] and 0 < fs["worst"] < mixqa.FX_OVER_LU, f"fx_over_voice: 1 LU over is under the bound, got {fs}")
# with the manifest's words: the first phrase opens on a breath (0.5–1.0 s, no word in it) and the words start at 1.0 s — an effect
# over the breath is not over a word; the same effect over a word still is
fb = mixqa.fx_over_voice(speech, burst(0.3, 0.07 * 2.5), sr, words=[(1.0, 2.5), (4.0, 5.5)])
check(fb["events"] == [], f"fx_over_voice: an effect over a breath before the words is not over a word, got {fb}")
fw = mixqa.fx_over_voice(speech, burst(1.4, 0.07 * 2.5), sr, words=[(1.0, 2.5), (4.0, 5.5)])
check(len(fw["events"]) == 1, f"fx_over_voice: with the words, an effect over a word is still found, got {fw}")
check(mixqa.fx_over_voice(np.zeros(sr), burst(0.2, 0.2)[:sr], sr) == {"events": [], "worst": None, "frames": 0}, "fx_over_voice: no speech, nothing to judge")

# the voice's margin at the peak: a voice in its band all the way through, the music well under it while the curve is calm and
# 10 dB nearer where the curve stands at 0.9 (6–9 s) — peak_margin splits the spoken frames by the curve and finds both
tp = np.arange(sr * 12) / sr
spk = 0.1 * np.sin(2 * np.pi * 800 * tp)
lift = (tp >= 6) & (tp < 9)
mus = rng.standard_normal(len(tp)) * 0.1 * np.where(lift, 10 ** (0 / 20), 10 ** (-10 / 20))
mus = np.convolve(mus, np.ones(4) / 4, mode="same")  # most of it in the voice's band at 16 kHz
curve = ([0.0, 5.9, 6.0, 9.0, 9.1, 12.0], [0.2, 0.2, 0.9, 0.9, 0.3, 0.3])
pmr = mixqa.peak_margin(spk, mus, sr, curve)
check(pmr["peak"] is not None and pmr["calm"] is not None and pmr["calm"] - pmr["peak"] > 7, f"peak_margin: 10 dB less margin at the peak than in the calm, got {pmr}")
check(pmr["peak"] < mixqa.PEAK_MARGIN_DB <= pmr["calm"], f"peak_margin: the peak under the bound, the calm over it, got {pmr}")
check(pmr["frames"]["peak"] > 50 and pmr["frames"]["mid"] < 10, f"peak_margin: the frames per band, got {pmr['frames']}")
pw = mixqa.peak_margin(spk, mus, sr, curve, words=[(0.5, 5.5)])
check(pw["peak"] is None and pw["calm"] is not None, f"peak_margin: no word at the peak, no peak margin, got {pw}")
pf = mixqa.peak_margin(spk, mus, sr, ([0, 12], [0.5, 0.5]))
check(pf["peak"] is None and pf["calm"] is None and pf["mid"] is not None, f"peak_margin: a level curve is all middle, got {pf}")
got = {"sr": sr, "mix": np.stack([spk + mus] * 2, 1), "voice": np.stack([spk] * 2, 1), "fx": None, "declared": [], "loop": False, "designed": False,
       "duration": 12.0, "words": [], "tension": curve}
fnd, fct = mixqa.analyse(got)
check(any(f["kind"] == "peak margin" for f in fnd) and fct["peak_margin"]["peak"] < mixqa.PEAK_MARGIN_DB, f"analyse: a warning for the margin at the peak, got {[f['kind'] for f in fnd]}")
got["tension"] = None
check(not any(f["kind"] == "peak margin" for f in mixqa.analyse(got)[0]), "analyse: no curve, no peak margin")

if FAILS:
    sys.exit(1)
print("✓ mixqa: loudness, dips, seam_level, spectrum_seam, masking, pumping, fx over voice, the margin at the peak")
