"""
The sound engine measured on real bounces (Chromium's OfflineAudioContext, the graph record.py bounces).

  design   tests/sound_design.scene.js: the Shepard bed is heard in its own stem and climbs the 12 dB its lane writes; the
           noise hit starts where its cue says (2:1 = 4.0 s); the mute 'all' is silence in the mix; the music lane dips the
           music stem; the voice stem of a video without narration is silent; the four stems sum to the mix before its
           limiter (at the mix's gain).
  samples  tests/sound_samples.scene.js: a cut of the narration plays three times in the fx stem, from its cue, each
           repeat as long as the cut — and the repeats are the same sound.
  loop     tests/loop_audio.scene.js: with //@loop on the bounce has no closing fade and its tail is folded onto the head:
           Reel.audio.seam() says ok, and the step across the wrap is no larger than the steps around it. The same file
           with //@loop off fades out, and the seam names that (a level jump); its head lacks the folded chime tail.
The numbers are kept in out/selftest/sound/report.json.
"""
import json
import re

import numpy as np

SUM_JS = """async () => {
  // the mix before its limiter and the four stems, each at the gain the bounce normalised the mix by
  const A = Reel.audio, S = A.session, k = Math.pow(10, S.mixGainDb / 20), get = b => [b.getChannelData(0), b.getChannelData(1)];
  const mix = get(await A.renderOffline({ sampleRate: 48000 })), sum = [new Float64Array(mix[0].length), new Float64Array(mix[0].length)];
  for (const stem of A.BUSES) { const s = get(await A.renderOffline({ sampleRate: 48000, stem })); for (let c = 0; c < 2; c++) for (let i = 0; i < s[c].length; i++) sum[c][i] += s[c][i]; }
  let e = 0, m = 0;
  for (let c = 0; c < 2; c++) for (let i = 0; i < mix[c].length; i++) { const d = sum[c][i] - mix[c][i]; e += d * d; m += mix[c][i] * mix[c][i]; }
  return { residualDb: 10 * Math.log10(e / m), gainDb: S.mixGainDb, k };
}"""
SEAM_JS = """async () => { const b = await Reel.audio.renderOffline({ sampleRate: 48000 });
  return Reel.audio.seam([b.getChannelData(0), b.getChannelData(1)], b.sampleRate); }"""


def db(x):
    v = float(np.sqrt(np.mean(np.square(x, dtype=np.float64)))) if len(x) else 0.0
    return 20 * np.log10(v) if v > 0 else -200.0


def run(h):
    report = {}
    # ── design: bed, cue, mute, lane, stems ──
    p = h.open("tests/sound_design.scene.js")
    sr, mix = p.audio()
    seg = lambda x, a, b: x[int(a * sr):int(b * sr)]
    stems = {}
    for stem in ("music", "fx", "voice", "bed"):
        _, stems[stem] = p.audio({"stem": stem})
        h.check(p.audio_stats["stem"] == stem and p.audio_stats["clipped"] == 0, f"the {stem} stem bounces unclipped: {p.audio_stats}")
    bed1, bed3 = db(seg(stems["bed"], 0.3, 2.7)), db(seg(stems["bed"], 6.3, 8.7))
    # what the lane writes, as the power a stationary bed would have in each window (its inQuad ramp is still low in scene 1)
    lane = p.eval("""() => { const A = Reel.audio, e = A.session.events.find(x => x.bed), at = (a, b) => { let s = 0; for (let i = 0; i < 240; i++) s += Math.pow(10, A.laneDb(e.lanes, a + (b - a) * (i + 0.5) / 240) / 10); return 10 * Math.log10(s / 240); }; return [at(0.3, 2.7), at(6.3, 8.7)]; }""")
    h.check(lane[1] - lane[0] > 10, f"the lane climbs over 10 dB from scene 1 to scene 3: {lane}")
    h.near(bed3 - bed1, lane[1] - lane[0], 1.5, "the bed stem climbs as its lane writes (dB)")
    h.check(bed1 > -45, f"the bed is heard in scene 1 ({bed1:.1f} dBFS)")
    fx = np.abs(stems["fx"]).max(axis=1)
    i0 = int(3.9 * sr)
    onset = (i0 + int(np.argmax(fx[i0:int(4.3 * sr)] > 0.1 * fx[i0:int(4.3 * sr)].max()))) / sr
    h.near(onset, 4.006, 0.006, "the noise hit starts at its cue, 2:1 (s; its band-pass rings up for a few ms)")
    h.check(db(seg(stems["fx"], 3.5, 3.98)) < db(seg(stems["fx"], 4.0, 4.15)) - 30, "nothing on the fx bus before the hit")
    muted = db(seg(mix, 4.9 + 0.02, 5.5 - 0.02))
    h.check(muted < -70, f"the mute 'all' (2:1.9 → 2:2.5) is silence in the mix: {muted:.1f} dBFS")
    h.check(db(seg(mix, 4.3, 4.85)) > -40, "and there is sound right before it")
    music_full, music_dip = db(seg(stems["music"], 0.5, 2.5)), db(seg(stems["music"], 3.6, 4.8))
    h.check(music_full - music_dip > 5, f"the music lane dips scene 2 by 9 dB: {music_full:.1f} → {music_dip:.1f} dBFS")
    h.check(db(stems["voice"]) < -90, "no narration: the voice stem is silent")
    sums = p.eval(SUM_JS)
    h.check(sums["residualDb"] < -12, f"the stems sum to the mix before its limiter (residual {sums['residualDb']:.1f} dB below the mix — the bus compressor sees each stem alone)")
    report["design"] = {"lane": lane, "bed1": bed1, "bed3": bed3, "onset": onset, "muted": muted, "musicFull": music_full, "musicDip": music_dip, "sum": sums}

    # ── samples: the narration cut, looped ──
    p = h.open("tests/sound_samples.scene.js")
    info = p.eval("""() => { const S = Reel.audio.session, e = S.events.find(x => x.type === 'buffer'); return { t: e.t, rc: S.recipes[e.key] }; }""")
    sr, fxs = p.audio({"stem": "fx"})
    mono = fxs.mean(axis=1)
    t, length = info["t"], info["rc"]["t1"] - info["rc"]["t0"]
    env = np.convolve(np.abs(mono), np.ones(480) / 480, mode="same")
    start = (int((t - 0.1) * sr) + int(np.argmax(env[int((t - 0.1) * sr):] > 0.02 * env.max()))) / sr
    h.check(start >= t - 0.005, f"nothing before the cue at {t:.3f} s (first sound at {start:.3f} s)")
    h.check(db(mono[:int((t - 0.05) * sr)]) < -80, "the fx stem is silent until the cue")
    h.check(db(seg(mono, t + 3 * length + 0.05, t + 3 * length + 0.5)) < db(seg(mono, t, t + 3 * length)) - 30, "and after its three repeats")
    # the period the loop actually repeats at: the cut snaps to zero crossings, so it is the written length ± a few ms
    i0, L = int(t * sr), int(round(length * sr))
    def match(lag):
        a, b = mono[i0:i0 + 2 * L], mono[i0 + lag:i0 + lag + 2 * L]
        return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-12))
    n = max(range(L - int(0.03 * sr), L + int(0.03 * sr)), key=match)
    h.near(n / sr, length, 0.03, "the loop repeats at the length of the cut (s)")
    reps = [mono[i0 + k * n:i0 + (k + 1) * n] for k in range(3)]
    corr = [float(np.corrcoef(reps[0], r)[0, 1]) for r in reps[1:]]
    h.check(all(c > 0.9 for c in corr), f"the three repeats are one sound (correlation {corr}; the reverb of the one before and the bus compressor tell them apart)")
    report["samples"] = {"cue": t, "length": length, "period": n / sr, "firstSound": start, "corr": corr}

    # ── loop: the seam ──
    p = h.open("tests/loop_audio.scene.js")
    sr, x = p.audio()
    st = p.audio_stats.get("loop") or {}
    seam = st.get("seam") or {}
    h.check(seam.get("ok") is True, f"Reel.audio.seam() of the loop is ok: {seam}")
    h.near(st.get("tail", 0), 4, 1e-9, "the bounce rendered 4 s past the end and folded them")
    steps = np.abs(np.diff(x, axis=0))
    w = int(0.05 * sr)
    wrap = float(np.abs(x[0] - x[-1]).max())
    around = float(max(steps[-w:].max(), steps[:w].max()))
    h.check(wrap <= around + 2 / 32768, f"the wrap step {wrap:.5f} is no larger than the steps within 50 ms ({around:.5f}) — in the 16-bit file")
    h.check(abs(db(x[-int(0.1 * sr):]) - db(x[:int(0.1 * sr)])) < 6, "the level runs through the wrap")
    seam_js = p.eval("() => Reel.audio.seam()")
    h.check(seam_js == seam, "Reel.audio.seam() returns what the last bounce measured")
    head_loop = db(x[:int(0.25 * sr)])
    src = (h.root / "tests/loop_audio.scene.js").read_text(encoding="utf-8")
    off = h.open(h.scene(re.sub(r"(?m)^//@loop on\n", "", src).replace("expect: ok", "expect: ok"), "loop_audio_off"))
    sr2, y = off.audio()
    h.check(not off.audio_stats.get("loop"), "without //@loop on there is no fold")
    open_seam = off.eval(SEAM_JS)
    h.check(not open_seam["ok"] and any("level jumps" in w for w in open_seam["why"]), f"without loop the 1.1 s fade breaks the wrap, and the seam says so: {open_seam['why']}")
    end_open = db(y[-int(0.05 * sr2):])
    h.check(end_open < db(y) - 25, f"the old ending: faded out ({end_open:.1f} dBFS in the last 50 ms, the file {db(y):.1f})")
    report["loop"] = {"seam": seam, "wrap": wrap, "around": around, "headLoop": head_loop, "headOpen": db(y[:int(0.25 * sr2)]), "openSeam": open_seam}
    h.check(head_loop > db(y[:int(0.25 * sr2)]) + 1, "the head of the loop carries the folded tail (louder than the open file's head)")

    # a mute at the head of a loop also silences what the tail folds onto it: the automation wraps with the picture
    muted_src = src.replace("Reel.video({", "Reel.video({ mix: { mute: [[0.3, 1.2, 'all']] },", 1)
    pm = h.open(h.scene(muted_src, "loop_audio_mute"))
    sr3, z = pm.audio()
    head_mute = db(z[int(0.35 * sr3):int(1.15 * sr3)])
    h.check(head_mute < -70, f"a mute 'all' at the head of a loop is silence, folded tail and all: {head_mute:.1f} dBFS")
    report["loop"]["headMute"] = head_mute

    out = h.out("report.json")
    out.write_text(json.dumps(report, indent=2, default=float), encoding="utf-8")
