"""
Stage 19: music with a form, and the voice where it is — measured on real bounces of tests/musicform.scene.js
(Chromium's OfflineAudioContext, the graph record.py bounces).

  form      the score's form follows the tension curve (an intro, a build, a drop, a landing) and the drop sits where
            scene 4 pins it ('@everything', on the nearest bar line); '@drop' is that time; every section starts on a
            bar line; the silence before the drop is one beat of a silent music stem, declared to the judge (its own
            PAGE_JS line reads it); the drop is louder and brighter than the intro and the landing; the build's last bar
            is louder than the intro.
  voice     against the same file without `mic` and `voiceColor` (both stems scaled back by the mix gain the bounce
            normalised by): scene 1 is the same voice; scene 2's close mic lifts the lows; scene 3's voice is panned to
            the actor standing left, its mono sum within a decibel; scene 5 (inside) is warmer and rings in stereo;
            scene 6 (tape) loses its lows and highs. Two bounces are the same bytes.
  guardrail the file without any of the new keys has no form and no processed voice, and sounds the same as with them
            written as false; the record's scene cache: dropping mic / voiceColor moves no fingerprint, moving scene 4's
            drop to another word moves the fingerprint of the scene that reads '@drop'.
The numbers are kept in out/selftest/musicform/report.json.
"""
import json
import re
import shutil

import numpy as np

FIX = "tests/musicform.scene.js"
STRIP_MIC = [(", mic: { proximity: 1 }", ""), (", mic: { place: 'auto' }", ""), (", voiceColor: 'inside'", ""), (", voiceColor: 'tape'", "")]
STRIP_FORM = [("    music: { form: { sections: 'auto', silence: 'beat' } },\n", ""), ("        form: { section: 'drop', at: '@everything' },\n", "")]


def db(x):
    v = float(np.sqrt(np.mean(np.square(x, dtype=np.float64)))) if len(x) else 0.0
    return 20 * np.log10(v) if v > 0 else -200.0


def bands(x, sr, a, b, edges):
    """Energy (dB) of mono x in [a, b) s per frequency band [(lo, hi), …], averaged over 4096-sample frames."""
    seg = x[int(a * sr):int(b * sr)]
    n = 4096
    frames = [seg[i:i + n] * np.hanning(n) for i in range(0, len(seg) - n, n // 2)]
    if not frames:
        return [-200.0] * len(edges)
    spec = np.mean([np.abs(np.fft.rfft(f)) ** 2 for f in frames], axis=0)
    f = np.fft.rfftfreq(n, 1 / sr)
    return [10 * np.log10(spec[(f >= lo) & (f < hi)].sum() + 1e-20) for lo, hi in edges]


def centroid(x, sr, a, b):
    seg = x[int(a * sr):int(b * sr)]
    s = np.abs(np.fft.rfft(seg * np.hanning(len(seg))))
    f = np.fft.rfftfreq(len(seg), 1 / sr)
    return float((s * f).sum() / (s.sum() + 1e-20))


def variant(h, src, edits, name):
    for old, new in edits:
        if not h.check(src.count(old) == 1, f"the fixture has {old.strip()!r} once to change"):
            return None
        src = src.replace(old, new)
    for f in ("musicform.narration.json", "musicform.narration.mp3"):  # the variant is written beside its narration
        shutil.copy(h.root / "tests" / f, h.tmp / f)
    return h.scene(src, name)


def run(h):
    report = {}
    src = (h.root / FIX).read_text(encoding="utf-8")
    p = h.open(FIX)
    F = p.eval("() => Reel.audio.describe().form")
    info = p.eval("""() => ({ starts: Reel.SCENE_STARTS, D: Reel.DURATION, drop: Reel.timeAt('@drop'), word: Reel.timeAt('4:@everything'),
        beat: Reel.audio.session.beat, mutes: Reel.audio.session.mutes })""")
    starts, beat = info["starts"], info["beat"]
    bar = 4 * beat
    names = [s["name"] for s in F["sections"]]
    report["form"] = {"source": F["source"], "sections": F["sections"], "silences": F["silences"], "drop": info["drop"], "word": info["word"]}
    h.equal(names, ["intro", "build", "drop", "landing"], "the form's sections")
    h.check("tension" in F["source"] and "scenes" in F["source"], f"from the tension curve, scene 4 pinning its drop: {F['source']}")
    drop = next(s for s in F["sections"] if s["name"] == "drop")
    h.near(drop["t"], round(info["word"] / bar) * bar, 1e-6, "the drop is on the bar line nearest scene 4's '@everything' (s)")
    h.check(starts[3] <= drop["t"] < starts[4], f"the drop is inside scene 4 ({starts[3]}–{starts[4]} s): {drop['t']}")
    h.near(info["drop"], drop["t"], 1e-6, "'@drop' is the form's drop (s)")
    for s in F["sections"]:
        h.near(s["t"] / bar, round(s["t"] / bar), 1e-6, f"the {s['name']} starts on a bar line (bars)")
    hush = F["silences"][0] if F["silences"] else None
    if not h.check(hush is not None and len(F["silences"]) == 1, f"one declared silence before the drop: {F['silences']}"):
        return
    h.near(hush["t1"] - hush["t0"], beat - 0.005, 1e-5, "the silence is one beat (s)")
    h.near(hush["t1"], drop["t"] - 0.005, 1e-6, "it ends as the drop lands (s)")
    h.check(any(m.get("form") and m["bus"] == "music" for m in info["mutes"]), f"the silence is a mute of the music bus: {info['mutes']}")
    from tools import judge
    line = re.search(r"out\.mutes = (.+?);", judge.PAGE_JS)
    declared = p.eval(f"() => {line.group(1)}") if h.check(line, "the judge's page reads the declared mutes") else []
    h.check(any(abs(a - hush["t0"]) < 1e-9 and abs(b - hush["t1"]) < 1e-9 for a, b in declared), f"the judge counts the form's silence as declared: {declared}")

    # ── the music stem: the silence, the sections' energy and brightness ──
    sr, music = p.audio({"stem": "music"})
    h.check(p.audio_stats["clipped"] == 0, f"the music stem bounces unclipped: {p.audio_stats}")
    mm = music.mean(axis=1)
    seg = lambda x, a, b: x[int(a * sr):int(b * sr)]
    sec = {s["name"]: s for s in F["sections"]}
    silent = db(seg(mm, hush["t0"] + 0.02, hush["t1"] - 0.01))
    before = db(seg(mm, hush["t0"] - 0.6, hush["t0"] - 0.05))
    h.check(silent < -60, f"the music stem is silent in the declared beat: {silent:.1f} dBFS")
    h.check(before > silent + 30, f"and sounds right before it (the riser): {before:.1f} dBFS")
    lvl = {n: db(seg(mm, s["t"] + 0.1, min(s["end"], s["t"] + 2 * bar) - 0.1)) for n, s in sec.items()}
    last_build = db(seg(mm, sec["build"]["end"] - bar + 0.1, hush["t0"] - 0.05))
    bright = {n: centroid(mm, sr, s["t"] + 0.1, min(s["end"], s["t"] + 2 * bar) - 0.1) for n, s in sec.items()}
    report["music"] = {"silent": silent, "before": before, "level": lvl, "lastBuild": last_build, "centroid": bright}
    h.check(lvl["drop"] > lvl["intro"] + 3, f"the drop is louder than the intro: {lvl}")
    h.check(lvl["drop"] > lvl["landing"] + 1, f"and than the landing: {lvl}")
    h.check(last_build > lvl["intro"] + 2, f"the build's last bar is louder than the intro: {last_build:.1f} against {lvl['intro']:.1f} dBFS")
    h.check(bright["drop"] > 1.2 * bright["intro"], f"the drop is brighter than the intro (spectral centroid, Hz): {bright}")

    # ── the voice stem against the same file without mic and voiceColor ──
    sr, voice = p.audio({"stem": "voice"})
    _, again = p.audio({"stem": "voice"})
    h.check(np.array_equal(voice, again), "two bounces of the voice are the same samples")
    plain_path = variant(h, src, STRIP_MIC, "musicform_plain")
    if not plain_path:
        return
    q = h.open(plain_path)
    _, base = q.audio({"stem": "voice"})
    g_p, g_q = p.eval("() => Reel.audio.session.mixGainDb"), q.eval("() => Reel.audio.session.mixGainDb")
    v, b = voice / 10 ** (g_p / 20), base / 10 ** (g_q / 20)  # both at the take's own level
    h.check(q.eval("() => Reel.audio.session.mic") is None, "without the keys nothing is processed")
    win = lambda i: (starts[i] + 0.15, (starts[i + 1] if i + 1 < len(starts) else info["D"]) - 0.15)
    out = {}
    a, z = win(0)
    out["scene1"] = float(np.abs(seg(v, a, z) - seg(b, a, z)).max())
    h.check(out["scene1"] < 2e-4, f"scene 1 (no keys) is the same voice: max difference {out['scene1']:.6f}")
    low_mid = [(60, 250), (800, 2500)]
    vm, bm = v.mean(axis=1), b.mean(axis=1)
    a, z = win(1)
    pv, pb = bands(vm, sr, a, z, low_mid), bands(bm, sr, a, z, low_mid)
    out["proximity"] = (pv[0] - pv[1]) - (pb[0] - pb[1])
    h.check(out["proximity"] > 2, f"scene 2's close mic lifts the lows against the mids by {out['proximity']:.2f} dB")
    a, z = win(2)
    left, right = db(seg(v[:, 0], a, z)), db(seg(v[:, 1], a, z))
    power = 10 * np.log10((10 ** (left / 10) + 10 ** (right / 10)) / 2)  # the stereo pair's power, as one channel
    mono = db(seg(vm, a, z)) - power  # what folding to mono costs: the pan law alone
    level = power - db(seg(bm, a, z))  # the pair against the take (the peak guard and the bus compressor, which sees the louder side)
    out["place"] = {"left": left, "right": right, "monoFold": mono, "level": level}
    h.check(left - right > 2, f"scene 3's voice stands left with the actor: L {left:.1f} / R {right:.1f} dBFS")
    h.check(abs(mono) < 1, f"mono-compatible: folding the pair to mono costs {mono:+.2f} dB")
    h.check(abs(level) < 2, f"and the pair keeps the take's level: {level:+.2f} dB")
    a, z = win(4)
    edges = [(60, 300), (800, 2000), (3500, 8000)]
    iv, ib = bands(vm, sr, a, z, edges), bands(bm, sr, a, z, edges)
    out["inside"] = {"low": (iv[0] - iv[1]) - (ib[0] - ib[1]), "high": (iv[2] - iv[1]) - (ib[2] - ib[1]), "side": db(seg(v[:, 0] - v[:, 1], a, z)) - db(seg(vm, a, z))}
    h.check(out["inside"]["low"] > 3 and out["inside"]["high"] < -3, f"scene 5 (inside) is warmer and softer on top: {out['inside']}")
    h.check(out["inside"]["side"] > -50, f"and rings in a small room (L − R {out['inside']['side']:.1f} dB under the voice)")
    a, z = win(5)
    tv, tb = bands(vm, sr, a, z, edges), bands(bm, sr, a, z, edges)
    out["tape"] = {"low": (tv[0] - tv[1]) - (tb[0] - tb[1]), "high": (tv[2] - tv[1]) - (tb[2] - tb[1]), "level": db(seg(vm, a, z)) - db(seg(bm, a, z))}
    h.check(out["tape"]["low"] < -8 and out["tape"]["high"] < -8, f"scene 6 (tape) loses its lows and highs: {out['tape']}")
    h.check(out["tape"]["level"] > -6, f"and keeps most of its level: {out['tape']['level']:+.1f} dB")
    h.check(float(np.abs(voice).max()) <= 1.0 and p.audio_stats["clipped"] == 0, "the processed voice never clips")
    report["voice"] = out

    # ── the guardrail: no keys, no change ──
    # (the bolt is timed on its word instead of '@drop': a score without a form has no drop)
    bolt = [("at: '@drop-0.2'", "at: '@everything-0.2'")]
    none_path = variant(h, src, STRIP_MIC + STRIP_FORM + bolt, "musicform_none")
    off_path = variant(h, src, STRIP_MIC + bolt + [(STRIP_FORM[1][0], ""), (STRIP_FORM[0][0], "    music: { form: false }, mic: false, voiceColor: false,\n")], "musicform_off")
    if not (none_path and off_path):
        return
    n = h.open(none_path)
    o = h.open(off_path)
    h.check(n.eval("() => Reel.audio.session.form === null && Reel.audio.session.mic === null"), "without the keys there is no form and no processed voice")
    _, mix_n = n.audio()
    _, mix_o = o.audio()
    # Chromium's offline bounce is not bit-exact from one render to the next (a few hundred samples an LSB apart, the
    # same page twice): the two files must differ no more than one page's two bounces do
    _, mix_n2 = n.audio()
    noise = float(np.abs(mix_n2 - mix_n).max())
    diff = float(np.abs(mix_n - mix_o).max()) if mix_n.shape == mix_o.shape else None
    report["guardrail"] = {"diff": diff, "bounceNoise": noise}
    h.check(noise <= 1 / 32768 + 1e-9, f"one page bounced twice agrees to the last bit of the 16-bit file: {noise}")
    h.check(diff is not None and diff <= max(noise, 1 / 32768) + 1e-9, f"the keys written as false sound like no keys: max difference {diff} (one page twice: {noise})")
    ev_n = n.eval("() => Reel.audio.session.events")
    ev_o = o.eval("() => Reel.audio.session.events")
    h.check(json.dumps(ev_n) == json.dumps(ev_o), f"and compose the same score: {[k for k in range(min(len(ev_n), len(ev_o))) if ev_n[k] != ev_o[k]][:3]} differ ({len(ev_n)} / {len(ev_o)} events)")
    kinds = sorted({e.get("type") for e in ev_n if e.get("section") or e.get("type") in ("riser", "impact")})
    h.check(not kinds, f"a score without a form has no sections, no riser and no impact: {kinds}")

    # ── the record's scene cache ──
    import record
    fp = p.eval(record.FINGERPRINT_JS)["scenes"]
    fq = q.eval(record.FINGERPRINT_JS)["scenes"]
    h.equal([i + 1 for i in range(len(fp)) if fp[i] != fq[i]], [], "dropping mic and voiceColor re-renders no scene (sound only)")
    moved_path = variant(h, src, [("at: '@everything' },", "at: '@once' },")], "musicform_moved")
    if not moved_path:
        return
    m = h.open(moved_path)
    moved_drop = m.eval("() => Reel.timeAt('@drop')")
    fm = m.eval(record.FINGERPRINT_JS)["scenes"]
    moved = [i + 1 for i in range(len(fp)) if fp[i] != fm[i]]
    report["fingerprints"] = {"dropMoved": moved_drop, "moved": moved}
    h.check(abs(moved_drop - info["drop"]) > 1e-6, f"scene 4 pinning its drop on '@once' moves the form's drop: {info['drop']} → {moved_drop}")
    h.check(4 in moved, f"…and the scene whose bolt lands on '@drop' renders again: fingerprints of {moved} moved")

    out_path = h.out("report.json")
    out_path.write_text(json.dumps(report, indent=2, default=float), encoding="utf-8")
