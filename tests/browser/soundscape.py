"""
Stage 10 of PROGRAM.md on tests/soundscape.scene.js: what a realistic shot sounds like (styles/_acoustics.js).

  plan       every scene's place, floor and room from its set (rain wets the street; `soundscape: false` silences a scene)
  sync       the cloth and the shuffles follow the body's own weight shifts: the planner's idle seed is the one the body
             drew (the probe's `idleSeed`), and the hips move in the window each rustle sounds
  onsets     the soundscape alone, bounced (the fx stem): every rustle, shuffle and footfall starts where its event says
  tone       the bed stem carries each place's room tone at its level: the rainy street loudest, the scene without a
             soundscape silent; the tone ducks under nothing it should not (the bed bus is the music's duck)
  room       a shuffle in the tiled lab rings longer than one in the living room (the set's RT60, baked into the buffer)
  stems      the soundscape's stems sum to its mix
The numbers are kept in out/selftest/soundscape/report.json.
"""
import json
import wave

import numpy as np

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night

SR = 16000
PLAN_JS = """() => ({ scape: Reel.audio.describe().soundscape, seed: Reel.seed,
  events: Reel.audio.session.events.filter(e => e.scape).map(e => ({ t: e.t, id: e.id_ || null, key: e.key, bus: e.bus, gain: e.gain })) })"""
SEEDS_JS = """i => Reel.real.acoustics ? [0, 1].map(n => Reel.real.acoustics.idleSeed(Reel.seed, i, n)) : null"""
# the soundscape alone on the timeline, bounced as one stem → [left, right] at SR
ALONE_JS = """async ([stem, only]) => { const A = Reel.audio; await A.renderOffline({ sampleRate: %d }); const S = A.session;
  S._all = S._all || S.events.slice(); S.events = S._all.filter(e => e.scape && e.bus === stem).filter(e => !only || only.some(w => String(e.key).includes(w)));
  const b = await A.renderOffline({ sampleRate: %d, stem }); return [Array.from(b.getChannelData(0)), Array.from(b.getChannelData(1))]; }""" % (SR, SR)
SUM_JS = """async () => {
  const A = Reel.audio, S = A.session; await A.renderOffline({ sampleRate: 16000 }); S._all = S._all || S.events.slice(); S.events = S._all.filter(e => e.scape); const get = b => [b.getChannelData(0), b.getChannelData(1)];
  const mix = get(await A.renderOffline({ sampleRate: 16000 })), sum = [new Float64Array(mix[0].length), new Float64Array(mix[0].length)];
  for (const stem of A.BUSES) { const s = get(await A.renderOffline({ sampleRate: 16000, stem })); for (let c = 0; c < 2; c++) for (let i = 0; i < s[c].length; i++) sum[c][i] += s[c][i]; }
  let e = 0, m = 0;
  for (let c = 0; c < 2; c++) for (let i = 0; i < mix[c].length; i++) { const d = sum[c][i] - mix[c][i]; e += d * d; m += mix[c][i] * mix[c][i]; }
  return 10 * Math.log10(e / m); }"""


def write_wav(path, chs):
    """Keep a bounced stem (16-bit stereo at SR) for a look or a listen: out/selftest/soundscape/<stem>.wav."""
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(np.round(np.clip(np.stack(chs, axis=1), -1, 1) * 32767).astype("<i2").tobytes())


def rms_db(x):
    return 20 * np.log10(np.sqrt(np.mean(np.square(x))) + 1e-12)


def run(h):
    p = h.open("tests/soundscape.scene.js")
    S = list(p.starts)
    S = S[:6]
    D = [(S[k + 1] if k + 1 < len(S) else p.duration) - S[k] for k in range(len(S))]
    plan = p.eval(PLAN_JS)
    sc = plan["scape"]
    report = {"scenes": sc}

    # 1 · the plan: each scene's place, floor and room
    want = [("room", "wood"), ("lab", "tile"), ("street", "wet"), ("studio", "hard"), ("wind", "snow"), ("street", "hard")]
    for i, (place, surface) in enumerate(want):
        h.check(sc[i]["place"] == place and sc[i]["surface"] == surface, f"scene {i + 1}: {place} on {surface}: {sc[i]['place']} on {sc[i]['surface']}")
    h.check(sc[1]["room"]["rt60"] > sc[0]["room"]["rt60"] > sc[2]["room"]["rt60"], "the lab rings longer than the room, the street least")
    h.check(sc[2]["room"].get("slap"), "the street answers from across the road (a slap)")
    h.check(sc[5]["tone"] == 0 and not sc[5]["cloth"] and not sc[5]["steps"], "soundscape: false — scene 6 makes no sound of its own")
    for i in (0, 1, 2, 4):
        h.check(len(sc[i]["cloth"]) >= 1, f"scene {i + 1}: the person's weight shifts rustle ({len(sc[i]['cloth'])})")
    steps = sc[3]["steps"]
    gaps = np.diff(steps)
    h.check(len(steps) >= 16 and np.allclose(gaps.mean(), 1.041667 / 4, atol=0.03), f"the walking dog: four footfalls a walk cycle ({len(steps)}, every {gaps.mean():.3f} s)")
    h.check(p.eval(PLAN_JS) == plan, "the plan is the same every time it is made")

    # 2 · sync: the planner's idle seed is the body's, and the hips move where the cloth sounds
    for i in (0, 1, 2, 4):
        p.pixels(S[i] + 0.5)
        probe = p.eval("() => Reel.real.probe()")
        seeds = p.eval(SEEDS_JS, i)
        for n, sub in enumerate(probe["subjects"]):
            if sub.get("person"):
                h.check(sub["idleSeed"] == seeds[n], f"scene {i + 1} subject {n + 1}: the planner's idle seed is the body's ({seeds[n]} vs {sub['idleSeed']})")
    i = 0
    times = [round(t * 0.1, 2) for t in range(int(D[i] * 10))]
    series = p.eval("t => Reel.real.probeSeries(t).map(q => q.subjects[0].body && q.subjects[0].body.hips)", [S[i] + t for t in times])
    hx = np.array([s[0] if s else np.nan for s in series])
    v = np.abs(np.gradient(hx, 0.1))
    quiet = np.nanmedian(v)
    for at in sc[i]["cloth"]:
        k0, k1 = int(at * 10), min(len(v) - 1, int((at + 1.2) * 10))
        h.check(np.nanmax(v[k0:k1 + 1]) > 3 * quiet, f"scene 1: the hips move while the cloth at {at:.2f} s rustles ({np.nanmax(v[k0:k1 + 1]):.4f} vs {quiet:.4f} m/s)")
    report["hips"] = {"quiet": float(quiet)}

    # 3 · onsets: each kind alone (a shuffle lands inside its own rustle) — each sound starts where its event says
    late, alone = [], {}
    for kind in ("rustle", "step"):
        L, Rr = (np.array(c) for c in p.eval(ALONE_JS, ["fx", ['"type":"%s"' % kind]]))
        x = alone[kind] = np.abs(L) + np.abs(Rr)
        evs = [e for e in plan["events"] if e["bus"] == "fx" and '"type":"%s"' % kind in str(e["key"])]
        bad = []
        for e in evs:
            a = int(e["t"] * SR)
            pre = x[max(0, a - int(0.02 * SR)):a].max(initial=0)
            post = x[a:a + int(0.08 * SR)]
            if not len(post):
                continue
            on = int(np.argmax(post > 0.3 * post.max()))
            late.append(on / SR)
            if not (post.max() > 1e-4 and pre < 0.5 * post.max()):
                bad.append(f"{e['t']:.3f} s (before {pre:.4f}, after {post.max():.4f})")
        h.check(evs and not bad, f"every {kind} ({len(evs)}) starts on its event: {bad[:4]}")
    h.check(late and max(late) <= 0.04, f"every soundscape sound lands within 40 ms of its event (latest {max(late) * 1000:.0f} ms)")
    report["late_ms"] = max(late) * 1000

    # 4 · the room tone, on the bed stem
    bl, br = (np.array(c) for c in p.eval(ALONE_JS, ["bed", None]))
    write_wav(h.out("bed.wav"), [bl, br])
    fl, fr = (np.array(c) for c in p.eval(ALONE_JS, ["fx", None]))
    write_wav(h.out("fx.wav"), [fl, fr])
    bed = (bl + br) / 2
    lv = []
    for k in range(6):
        a, b = int((S[k] + 0.6) * SR), int((S[k] + D[k] - 0.6) * SR)
        lv.append(float(rms_db(bed[a:b])))
    report["tone_db"] = lv
    h.check(lv[2] > lv[0] + 3 and lv[2] > lv[1], f"the rainy street is the loudest place, the room quiet: {[round(v, 1) for v in lv]}")
    h.check(lv[5] < min(lv[:5]) - 20, f"scene 6 (soundscape: false) has no room tone: {lv[5]:.1f} dB")
    h.check(all(-75 < v < -35 for v in lv[:5]), f"room tone sits far under the voice: {[round(v, 1) for v in lv[:5]]} dB")

    # 5 · the room: a shuffle's tail in the lab against one in the living room
    def tail(scene):
        evs = [e for e in plan["events"] if "step" in str(e["key"]) and S[scene] <= e["t"] < S[scene] + D[scene]]
        if not evs:
            return None
        x = alone["step"]
        t = evs[0]["t"]
        a = int(t * SR)
        seg = x[a:a + int(0.6 * SR)]
        pk = seg[: int(0.08 * SR)].max()
        late_e = np.sqrt(np.mean(np.square(seg[int(0.25 * SR):int(0.45 * SR)])))
        return 20 * np.log10(late_e / pk + 1e-12)

    lab, room = tail(1), tail(0)
    report["tail_db"] = {"lab": lab, "room": room}
    h.check(lab is not None and room is not None and lab > room + 6, f"the lab's tail outlasts the room's: {lab and round(lab, 1)} vs {room and round(room, 1)} dB under the peak 0.25–0.45 s on")

    # 6 · the soundscape's stems (room tone on bed, cloth and feet on fx) sum to its mix: linear all the way to the master
    err = p.eval(SUM_JS)
    h.check(err < -60, f"the soundscape's stems sum to its mix ({err:.1f} dB)")
    report["stems_err_db"] = err
    h.out("report.json").write_text(json.dumps(report, indent=1))
