"""
A narrated video with a tension curve breathes (audio.js, modules/tension.js) — measured on real bounces of
tests/breath.scene.js against the same file with `mix: { breathe: false }` (the mix as written) and without its curve.

  breath    the curve's master lane is laid (Reel.audio.describe().tensionLanes, .breath): the whole mix quieter in the
            calm, fuller at the peak; the mix's short-term loudness range (3 s, as `reely judge` reads it) opens past 4 LU
            and at least 1.5 LU wider than without; the loudness of what the curve shapes (the mix less its voice) follows
            the curve better (Pearson r); the record's −16 LUFS / −1 dBTP still met
  drop      the music and the beds stop for a beat before the cut into the peak's scene, after the last word before it:
            a silent music stem there, the music back after the cut; declared (a mute with `breath`, which the judge's
            PAGE_JS and mixqa read as on purpose): no dip, no masked voice, no pumping in mixqa's analysis
  voice     the voice keeps its place: in its band it stands as far over the rest (the median) as without the breath
  compose   a written master lane wins (no breath on master), `breathe: { add: ['master'] }` lays the breath over it
            (the lane at a calm time is the written value plus the breath's); a bad `breathe` fails the build
  guard     no curve: no breath, no lane, no mute; the lanes and the drop are the same on another page
The numbers are kept in out/selftest/breath/report.json.
"""
import hashlib
import json

import shutil

import numpy as np

FIX = "tests/breath.scene.js"


def db(x):
    v = float(np.sqrt(np.mean(np.square(x, dtype=np.float64)))) if len(x) else 0.0
    return 20 * np.log10(v) if v > 0 else -200.0


def st_range(mix, sr, D):
    from tools import mixqa
    ts, st = mixqa.loudness_track(mix, sr, mixqa.SHORT, 0.1)
    ts, st = np.asarray(ts), np.asarray(st)
    body = st[(ts >= 3.0) & (ts <= D) & (st > -70)]
    return float(np.percentile(body, 95) - np.percentile(body, 10))


def shaped_r(p, mix, voice, sr, mutes):
    from tools import tension as tn
    times = [k * 0.5 for k in range(int((p.duration - 0.05) / 0.5) + 1)]
    curve = p.eval("t => t.map(x => Reel.tension.at(x))", times)
    n = min(len(mix), len(voice))
    loud = tn.smooth(tn.spread(list(tn.bridge(times, tn.loudness(mix[:n] - voice[:n], sr, times), mutes))), 0.5)
    return float(np.corrcoef(np.array(curve), loud)[0, 1])


def bounce(p):
    from tools import mixqa
    from tools._harness import read_wav
    stats, data = p.audio_bytes()
    sr, mix = read_wav(data)
    _, v = p.audio_bytes({"stem": "voice", "gainDb": stats.get("gainDb", 0)})
    _, voice = read_wav(v)
    _, m = p.audio_bytes({"stem": "music", "gainDb": stats.get("gainDb", 0)})
    _, music = read_wav(m)
    n = min(len(mix), len(voice), len(music))
    mutes = [(m["t0"], m["t1"]) for m in p.eval("() => Reel.audio.session.mutes.filter(m => m.bus === 'master' || m.form || m.breath)")]
    words = p.eval("() => Reel.audio.session.words.map(w => [w.t0, w.t1])")
    got = {"sr": sr, "mix": mix[:n], "voice": voice[:n], "fx": None, "declared": mutes, "loop": False, "designed": False, "duration": p.duration, "words": words}
    findings, facts = mixqa.analyse(got)
    return {"sr": sr, "mix": mix[:n], "voice": voice[:n], "music": music[:n], "stats": stats, "mutes": mutes, "findings": findings, "facts": facts, "words": words}


def run(h):
    src = (h.root / FIX).read_text(encoding="utf-8")
    for f in ("breath.narration.json", "breath.narration.mp3"):  # the variants are written beside the narration
        shutil.copy(h.root / "tests" / f, h.tmp / f)
    p = h.open(FIX)
    off = h.open(h.scene(src.replace("    scenes: [", "    mix: { breathe: false },\n    scenes: [", 1), "breath_off"))
    rep = {}
    # ── the breath: the master lane, the range, the fit ──
    d = p.eval("() => Reel.audio.describe()")
    h.check(sorted(d["tensionLanes"]) == ["fx", "master", "music"], f"the curve's lanes: {d['tensionLanes']}")
    br = d["breath"]
    h.check(br and br["master"] and br["depth"] == 1 and br["drop"], f"the breath: {br}")
    h.check(off.eval("() => Reel.audio.describe().breath") is None and off.eval("() => Reel.audio.describe().tensionLanes") == [], "breathe: false keeps the mix as written")
    lane = lambda pl, T: pl.eval("T => { const r = Reel.audio.session.lanes.master || []; let v = 0; for (const x of r) if (x[0] <= T) v = x[1]; return v; }", T)  # noqa: E731
    S = list(p.starts)
    calm, peak = lane(p, 2.0), lane(p, S[3] + 1.5)
    h.check(calm < -2.5 and peak > 1.0, f"the master lane: {calm:+.1f} dB in the calm, {peak:+.1f} dB at the peak")
    a, b = bounce(p), bounce(off)
    sr, D = a["sr"], p.duration
    ra, rb = st_range(a["mix"], sr, D), st_range(b["mix"], sr, D)
    rep.update(range_on=round(ra, 2), range_off=round(rb, 2))
    h.check(ra >= 4.0 and ra >= rb + 1.5, f"the short-term loudness range: {ra:.1f} LU breathing, {rb:.1f} LU as written")
    fa, fb = shaped_r(p, a["mix"], a["voice"], sr, a["mutes"]), shaped_r(off, b["mix"], b["voice"], sr, b["mutes"])
    rep.update(r_on=round(fa, 3), r_off=round(fb, 3))
    h.check(fa > fb + 0.05 and fa > 0.6, f"the loudness of what the curve shapes follows it: r {fa:.2f} breathing, {fb:.2f} as written")
    st = a["stats"]
    rep.update(lufs=st.get("lufs"), truePeak=st.get("truePeakDb"))
    h.check(abs(st["lufs"] - (-16)) <= 0.5 and st["truePeakDb"] <= -1.0 + 0.05, f"the record's target still met: {st.get('lufs')} LUFS, {st.get('truePeakDb')} dBTP")
    # ── the drop: a beat of silence in the music before the peak's cut ──
    t0, t1 = br["drop"]
    last = max(w[1] for w in a["words"] if w[1] <= S[3] + 1e-6)
    h.check(abs(t1 - S[3]) < 1e-6 and t0 >= last + 0.08 - 1e-6 and 0.3 - 1e-6 <= t1 - t0 <= 0.6 + 1e-6, f"the drop {t0:.2f}–{t1:.2f} s: after the last word ({last:.2f} s), up to the cut ({S[3]:.2f} s)")
    m = a["music"]
    seg = lambda x, u, v: db(x[int(u * sr):int(v * sr)])  # noqa: E731
    inside, before, after = seg(m, t0 + 0.03, t1 - 0.03), seg(m, t0 - 0.6, t0 - 0.05), seg(m, t1 + 0.1, t1 + 0.8)
    rep.update(drop=[t0, t1], music_inside=round(inside, 1), music_before=round(before, 1), music_after=round(after, 1))
    h.check(inside < -60 and before > -45 and after > -45, f"the music in the drop: {inside:.0f} dB (before {before:.0f}, after {after:.0f})")
    h.check(any(abs(u - t0) < 1e-6 and abs(v - t1) < 1e-6 for u, v in a["mutes"]), f"the drop is declared to the judge: {a['mutes']}")
    js = (h.root / "tools/judge.py").read_text(encoding="utf-8")
    h.check("m.breath" in js, "the judge's PAGE_JS reads the breath's mutes as declared")
    bad = [f for f in a["findings"] if f["level"] == "error" or f["kind"] in ("dip", "pumping", "masking")]
    h.check(not bad, f"mixqa: no hole, no pumping, no masked voice — {[f['message'][:120] for f in bad]}")
    # ── the voice keeps its place ──
    ma, mb = a["facts"]["masking"]["median"], b["facts"]["masking"]["median"]
    rep.update(voice_over_rest_on=ma, voice_over_rest_off=mb)
    h.check(ma >= mb - 0.75, f"the voice over the rest in its band: {ma:.1f} dB breathing, {mb:.1f} dB as written")
    # ── compose: a written master lane wins, breathe.add lays the breath over it ──
    written = src.replace("    scenes: [", "    mix: { lanes: { master: [['@start', -1]] } },\n    scenes: [", 1)
    w = h.open(h.scene(written, "breath_written"))
    h.check("master" not in w.eval("() => Reel.audio.describe().tensionLanes") and lane(w, 2.0) == -1, "a written master lane wins")
    c = h.open(h.scene(written.replace("mix: { lanes:", "mix: { breathe: { add: ['master'] }, lanes:"), "breath_add"))
    h.check("master" in c.eval("() => Reel.audio.describe().tensionLanes") and abs(lane(c, 2.0) - (-1 + calm)) < 0.05, f"breathe.add: the written −1 dB plus the breath's {calm:+.1f} → {lane(c, 2.0):+.2f}")
    probs = h.problems(h.scene(src.replace("    scenes: [", "    mix: { breathe: { depth: 3 } },\n    scenes: [", 1), "breath_bad"))
    h.check(any("mix.breathe.depth" in x for x in probs), f"a bad breathe fails the build: {probs[:1]}")
    # ── guard: no curve, no breath ──
    flat = src[:src.index("    tension:")] + src[src.index("    scenes:"):]
    n = h.open(h.scene(flat, "breath_nocurve"))
    nd = n.eval("() => ({ b: Reel.audio.describe().breath, lanes: Object.keys(Reel.audio.session.lanes), mutes: Reel.audio.session.mutes.length })")
    h.check(nd == {"b": None, "lanes": [], "mutes": 0}, f"no curve: nothing laid ({nd})")
    # the plan is a pure function of the file (Chromium's bounce itself is not bit-stable: golden.py's tolerance)
    again = h.open(FIX)
    plan = "() => JSON.stringify([Reel.audio.session.lanes, Reel.audio.session.mutes, Reel.audio.describe().breath])"
    h.equal(hashlib.sha256(again.eval(plan).encode()).hexdigest(), hashlib.sha256(p.eval(plan).encode()).hexdigest(), "the breath is the same on another page")
    (h.out("report.json")).write_text(json.dumps(rep, indent=1), encoding="utf-8")
