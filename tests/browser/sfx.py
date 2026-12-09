"""
The designed effects library (modules/sfx.js) in a real bounce of tests/sfx.scene.js (//@sfx punchy; Chromium's
OfflineAudioContext, the graph record.py bounces) — the mix and its fx, voice and music stems, measured.

  placed    the palette placed a sound on every cut (by its type), the titles, the counter (ticks, then a landing
            chime), the liquid (pour, fizz, drop), the confetti burst, the slammed word and the flow's steps; the
            repeats are dealt as variations
  heard     every placed sound is in the fx stem where it was placed: the stem's level in the 0.3 s after each hit
            stands clear of its level when nothing plays
  tuned     the counter's landing chime rings on a note of the score's key (D major): the fx stem's strongest partial
            in its ring is within 25 cents of a scale note
  the mix   no effect is more than 3 LU louder than the voice while a word is spoken (tools/mixqa.fx_over_voice, the
            check `reely qa` runs), the voice is not masked, nothing clips (true peak ≤ −1 dBFS), the fx stem dips
            around 2 kHz under the voice (the same sound with the dip held open is brighter there)
  unchanged the same file without //@sfx punchy composes the style's own effects — no library sound, no dip, no glue
The stems are written to out/selftest/sfx/*.wav (what docs/quality/batch2-sfx shows) with report.json.
"""
import json
import math
import wave

import numpy as np

FIX = "tests/sfx.scene.js"
SCALE = [0, 2, 4, 5, 7, 9, 11]  # D major: //@music mood=playful key=D


def db(x):
    v = float(np.sqrt(np.mean(np.square(x, dtype=np.float64)))) if len(x) else 0.0
    return 20 * math.log10(v) if v > 0 else -200.0


def save(path, x, sr):
    pcm = np.clip(np.round(x * 32767.0), -32768, 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(pcm.shape[1])
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())


def run(h):
    from tools import mixqa
    report = {}
    p = h.open(FIX)
    D = p.eval("() => Reel.audio.describe().sfx")
    if not h.check(D is not None and D["palette"] == "punchy", f"the session is scored by the punchy palette: {D and D['palette']}"):
        return
    ev = D["events"]
    slots = {}
    for e in ev:
        slots.setdefault(e["slot"], []).append(e)
    report["events"] = ev
    cuts = [e["fx"] for e in slots.get("cut", [])]
    h.equal(cuts, ["paperFold", "waterSplash", "whooshSnap", "paperFlip"], "the cuts' own sounds (fold, liquid, panels, curl; the zoom cut gives way to the turn's impact on it)")
    h.check(len(slots.get("tick", [])) >= 6 and len(slots.get("countLand", [])) == 1, f"the counter: {len(slots.get('tick', []))} ticks and a landing chime")
    ticks = slots.get("tick", [])
    gaps = [b["hit"] - a["hit"] for a, b in zip(ticks, ticks[1:])]
    h.check(len(gaps) > 3 and gaps[-1] < gaps[0] and all(b["pitch"] > a["pitch"] for a, b in zip(ticks, ticks[1:])), f"its ticks accelerate ({gaps[0]:.2f} s → {gaps[-1]:.2f} s apart) and rise")
    for name in ("pour", "fizz", "drop", "burst", "slam", "title", "item", "riser", "turn"):
        h.check(len(slots.get(name, [])) >= 1, f"a sound on the {name}: {[e['fx'] for e in slots.get(name, [])]}")
    fxs = p.eval("() => Reel.audio.session.events.filter(e => e.type === 'fx').map(e => [e.fx, e.variation])")
    h.check(sorted({v for n, v in fxs if n == "countTick"}) == [0, 1, 2, 3, 4], f"the ticks are dealt five variations round-robin: {[v for n, v in fxs if n == 'countTick']}")

    sr, mix = p.audio()
    gain = p.audio_stats.get("gainDb", 0)
    stems = {}
    for name in ("fx", "voice", "music"):
        _, stems[name] = p.audio({"stem": name, "gainDb": gain})
    fx, voice = stems["fx"], stems["voice"]
    for name, x in [("mix", mix)] + list(stems.items()):
        save(h.out(f"sfx.{name}.wav"), x, sr)
    quiet = db(fx[int(3.2 * sr):int(5.6 * sr)].mean(axis=1))  # scene 1 after its block landed: no effect plays
    heard = []
    for e in ev:
        a = int(max(0, e["hit"] - 0.03) * sr)
        lvl = db(fx[a:a + int(0.3 * sr)].mean(axis=1))
        heard.append({"slot": e["slot"], "fx": e["fx"], "t": e["hit"], "db": round(lvl, 1)})
        h.check(lvl > max(quiet + 10, -75), f"the {e['slot']} sound {e['fx']} is in the fx stem at {e['hit']:.2f} s: {lvl:.1f} dB (nothing playing: {quiet:.1f} dB)")
    report["heard"], report["quiet"] = heard, round(quiet, 1)

    land = slots["countLand"][0]
    seg = fx[int((land["hit"] + 0.02) * sr):int((land["hit"] + 0.5) * sr)].mean(axis=1)
    n = 1 << 16
    spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), n))
    f = np.fft.rfftfreq(n, 1 / sr)
    k = int(np.argmax(np.where((f > 300) & (f < 4000), spec, 0)))
    midi = 69 + 12 * math.log2(f[k] / 440)
    near = min((2 + s + 12 * o for s in SCALE for o in range(11)), key=lambda v: abs(v - midi))
    report["chime"] = {"hz": round(float(f[k]), 1), "cents": round((midi - near) * 100, 1)}
    h.check(abs(midi - near) < 0.25, f"the landing chime rings on a note of D major: {f[k]:.1f} Hz, {(midi - near) * 100:+.0f} cents")

    got = {"sr": sr, "mix": mix, "voice": voice, "fx": fx, "declared": [], "loop": False, "designed": False, "duration": len(mix) / sr}
    found, facts = mixqa.analyse(got)
    report["mix"] = {k: v for k, v in facts.items() if k != "dips"}
    fo = facts["fx_over_voice"]
    h.check(not fo["events"], f"no effect is more than {mixqa.FX_OVER_LU:g} LU louder than the voice on a spoken word (the loudest stands {fo['worst']:+.1f} LU against it): {fo['events']}")
    h.check(not [x for x in found if x["kind"] in ("masking", "fx over voice")], f"the voice is not masked: {facts.get('masking')}")
    peak = 20 * math.log10(float(np.abs(mix).max()) or 1e-9)
    report["peak"] = round(peak, 2)
    h.check(peak <= -0.9, f"the mix's sample peak is under −1 dBFS: {peak:.2f}")

    # the dip under the voice: the same graph with the dip held open is brighter around 2 kHz while a word is spoken
    spoken = p.eval("() => Reel.audio.session.regions")
    _, flat = p.audio({"stem": "fx", "gainDb": gain, "fxDip": False})

    def band(x):
        tot = 0.0
        for r in spoken:
            s = x[int(r["t0"] * sr):int(r["t1"] * sr)].mean(axis=1)
            if len(s) < 2048:
                continue
            sp = np.abs(np.fft.rfft(s)) ** 2
            ff = np.fft.rfftfreq(len(s), 1 / sr)
            tot += float(sp[(ff >= 1400) & (ff <= 2800)].sum())
        return 10 * math.log10(tot + 1e-20)
    dip = band(flat) - band(fx)
    report["dip"] = round(dip, 2)
    h.check(2.0 < dip < 5.5, f"under the voice the effects are {dip:.1f} dB lower around 2 kHz than with the dip held open (3–5 dB)")

    # the same file without the palette: the style's own effects, the old graph
    src = (h.root / FIX).read_text(encoding="utf-8")
    import shutil
    for name in ("sfx.narration.json", "sfx.narration.mp3"):
        shutil.copy(h.root / "tests" / name, h.tmp / name)
    q = h.open(h.scene(src.replace("//@sfx punchy\n", ""), "sfx_classic"))
    old = q.eval("() => ({ sfx: Reel.audio.describe().sfx, lib: Reel.audio.session.events.filter(e => e.type === 'fx' && Reel.sfx.has(e.fx)).length, n: Reel.audio.session.events.filter(e => e.type === 'fx').length })")
    h.check(old["sfx"] is None and old["lib"] == 0 and old["n"] > 0, f"without //@sfx punchy: the style's own {old['n']} effects, no library sound")
    h.out("report.json").write_text(json.dumps(report, indent=1, default=float), encoding="utf-8")
