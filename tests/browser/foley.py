"""
Automatic foley and spatial sound (modules/foley.js), measured on real bounces of tests/foley.scene.js.

  onsets     the foley alone (every other effect taken off the timeline, the fx stem bounced): each sound starts where its
             event says (never early; late by at most 10 ms, its own attack), and each event is where the picture puts it — a flow label within the frame it first
             shows in (the layout QA), a graph bar within the frame its pixels start to change, the counter with its number,
             the whip with the first frame the camera moves
  pan        the moon track's air, alone: its stereo balance in 0.2 s windows follows the track's x (Reel.tracks.state)
             through the pan law — continuously, left to right
  dedup      no foley sound within 0.1 s of a sound the video makes; the video's own pop (1:1.0) takes the pan of the
             flow node it lands on
  picture    listening renders nothing on screen: frames are the same before and after the bounce, and the same as the same
             video without foley
  stems      the four stems still sum to the mix (foley plays on the fx bus)
  off        mix: { spatial: false } — the same foley, all of it centred; a video without foley composes no foley at all,
             its describe() says so, and its picture is the foley video's
The numbers are kept in out/selftest/foley/report.json.
"""
import json
import re

import numpy as np

SCENE = "tests/foley.scene.js"
HEAR_JS = """async () => { await Reel.audio.renderOffline({ sampleRate: 8000 }); const L = Reel.foley.last;
  return { events: L.events.map(e => ({ t: e.t, key: e.key, what: e.foley, pan: e.pan, gain: e.gain, panAt: !!e.panAt, end: e.end || null })),
           heard: L.heard.map(e => ({ t: e.t, what: e.what, kind: e.kind, x: e.x })),
           others: Reel.audio.session.events.filter(e => (e.type === 'fx' || e.type === 'buffer') && !e.foley).map(e => ({ t: e.t, fx: e.fx || e.key, pan: e.pan })) }; }"""
# keep only the foley events (of these kinds) on the timeline: the fx stem is then the foley alone
ONLY_JS = """async whats => { await Reel.audio.renderOffline({ sampleRate: 8000 }); const S = Reel.audio.session;
  S.events = S.events.filter(e => (e.type !== 'fx' && e.type !== 'buffer') || (e.foley && (!whats || whats.includes(e.foley))));
  return S.events.filter(e => e.foley).length; }"""
SUM_JS = """async () => {
  const A = Reel.audio, S = A.session, get = b => [b.getChannelData(0), b.getChannelData(1)];
  const mix = get(await A.renderOffline({ sampleRate: 48000 })), sum = [new Float64Array(mix[0].length), new Float64Array(mix[0].length)];
  for (const stem of A.BUSES) { const s = get(await A.renderOffline({ sampleRate: 48000, stem })); for (let c = 0; c < 2; c++) for (let i = 0; i < s[c].length; i++) sum[c][i] += s[c][i]; }
  let e = 0, m = 0;
  for (let c = 0; c < 2; c++) for (let i = 0; i < mix[c].length; i++) { const d = sum[c][i] - mix[c][i]; e += d * d; m += mix[c][i] * mix[c][i]; }
  return 10 * Math.log10(e / m);
}"""
FPS = 24
# scene i painted alone at every frame of [a, b] (scene-local; frames on the video's 1/24 s grid): the largest change of any
# pixel of `box` against the first of those frames → [[local t, max |ΔR| + |ΔG| + |ΔB|], …]
BOX_JS = """([i, box, a, b]) => {
  const In = Reel.internals, ctx = In.buffer('test:foley'), s = ctx.canvas.width / 1080, st = player.sceneStarts[i];
  const grab = t => { Reel.qa.mute = true; In.renderScene(ctx, i, t, { hooks: false }); Reel.qa.mute = false;
    return ctx.getImageData(Math.round(box[0] * s), Math.round(box[1] * s), Math.round(box[2] * s), Math.round(box[3] * s)).data; };
  const out = []; let ref = null;
  for (let f = Math.ceil((st + a) * 24); f <= (st + b) * 24; f++) {
    const t = f / 24 - st, px = grab(t);
    if (!ref) { ref = px; continue; }
    let m = 0; for (let k = 0; k < px.length; k += 4) m = Math.max(m, Math.abs(px[k] - ref[k]) + Math.abs(px[k + 1] - ref[k + 1]) + Math.abs(px[k + 2] - ref[k + 2]));
    out.push([t, m]);
  }
  return out; }"""


def onset(x, sr, t, before=0.03, after=0.06, frac=0.2):
    """The first sample near t where |x| reaches frac of the peak of [t, t + after] → seconds (None: silence there)."""
    a, b = max(0, int((t - before) * sr)), int((t + after) * sr)
    seg = np.abs(x[a:b]).max(axis=1)
    peak = np.abs(x[int(t * sr):b]).max() if b > int(t * sr) else 0
    if peak < 1e-4:
        return None
    return (a + int(np.argmax(seg >= frac * peak))) / sr


def run(h):
    report = {}
    p = h.open(SCENE)
    starts = p.starts
    before = [p.hash(t) for t in (0.5, 3.4, 7.3, 11.0)]
    got = p.eval(HEAR_JS)
    ev, others = got["events"], got["others"]
    report["events"] = ev
    h.check(len(ev) >= 15, f"foley places at least 15 sounds on the fixture: {len(ev)}")
    after = [p.hash(t) for t in (0.5, 3.4, 7.3, 11.0)]
    h.equal(after, before, "listening to the picture leaves the frames as they were")

    # ── dedup: nothing within 0.1 s of a sound the video makes; the pop takes the node's pan ──
    for e in ev:
        if e["what"] == "track-move":
            continue  # the air of a moving track is continuous: it runs under everything
        clash = [o for o in others if abs(o["t"] - e["t"]) <= 0.1 - 1e-6]
        h.check(not clash, f"foley {e['what']} at {e['t']:.3f} s doubles {clash[:1]}")
    pop = next((o for o in others if o["fx"] == "pop"), None)
    node = p.eval("() => Reel.marks(0, { at: 1.3 }).filter(m => m.block === 'flow' && m.kind === 'text' && m.text === '2').map(m => m.x + m.w / 2)[0]")
    want = p.eval("x => Reel.foley.panOf(x)", node)
    h.check(pop is not None and pop["pan"] is not None and abs(pop["pan"] - want) < 0.02, f"the video's pop (1:1.0) takes the pan of the node it lands on ({want:.3f}): {pop}")
    h.check(not any(abs(e["t"] - 1.0) < 0.1 for e in ev), "and foley adds no sound of its own at 1.0 s")

    # ── the picture: when each event's cause shows ──
    labels = {e["t"]: e for e in got["heard"]}

    def first_frame(pred, a, b):
        for f in range(int(a * FPS), int(b * FPS) + 1):
            if pred(f / FPS):
                return f / FPS
        return None

    has_text = lambda s: (lambda t: any(i.get("kind") == "text" and i.get("text") == s for i in p.layout(t)["items"]))
    for word in ("listen", "place", "pan"):
        f = first_frame(has_text(word), 0, 3)
        e = next((e for e in got["heard"] if e["what"] in ("label", "block") and abs(e["t"] - (f or -9)) < 0.1), None)
        h.check(f is not None and e is not None and f - 1 / FPS - 1e-3 < e["t"] <= f + 1e-3, f"the tap of '{word}' lands within the frame it first shows ({f}): {e}")
    # a graph bar: the first frame its pixels (above its label) change
    marks = p.eval("() => Reel.marks(2, { at: 2.9 }).filter(m => m.block === 'graph' && m.kind === 'text' && /^[abc]$/.test(m.text)).map(m => [m.text, m.x + m.w / 2, m.y + m.h / 2])")
    bars = sorted([e for e in got["heard"] if e["what"] in ("bar", "block") and starts[2] <= e["t"] < starts[3]], key=lambda e: e["t"])
    h.check(len(bars) == 3, f"three bars knock: {bars}")
    # the scene alone (no cut over it), as the frame draws it: the box above each label, frame by frame
    for (name, cx, cy), e in zip(sorted(marks, key=lambda m: m[1]), bars):
        box = [cx - 30, cy - 48 - 120, 60, 110]
        frames = p.eval(BOX_JS, [2, box, e["t"] - starts[2] - 0.25, e["t"] - starts[2] + 0.25])
        f = next((starts[2] + t for t, d in frames if d > 60), None)
        h.check(f is not None and f - 1 / FPS - 1e-3 < e["t"] <= f + 1e-3, f"bar {name}'s knock ({e['t']:.3f} s) is within the frame its pixels start to change ({f})")
    report["bars"] = [b["t"] for b in bars]
    whip = next((e for e in got["heard"] if e["what"] == "whip"), None)
    moved = "T => { const a = Reel.camera.at(T), b = Reel.camera.at(T - 1 / 24); return Math.hypot(a.x - b.x + a.sx - b.sx, a.y - b.y + a.sy - b.sy); }"
    f = first_frame(lambda t: p.eval(moved, t) > 2, starts[1] + 0.1, starts[1] + 1)
    h.check(whip is not None and f is not None and f - 1 / FPS - 1e-3 < whip["t"] <= f + 1e-3, f"the whip's swish starts within the frame the camera first moves ({f}): {whip}")
    count = next((e for e in got["heard"] if e["what"] == "block" and starts[1] < e["t"] < starts[2]), None)
    f = first_frame(lambda t: any(i.get("block") == "counter" and i.get("kind") == "text" for i in p.layout(t)["items"]), starts[1], starts[2])
    h.check(count is not None and f is not None and f - 1 / FPS - 1e-3 < count["t"] <= f + 1e-3, f"the counter's knock is within the frame its number first shows ({f}): {count}")

    # ── onsets on the samples: the foley alone, the air left out (it runs under everything) ──
    q = h.open(SCENE)
    q.eval(ONLY_JS, [w for w in {e["what"] for e in ev} if w != "track-move"])
    sr, fx = q.audio({"stem": "fx"})
    hits = sorted([e for e in ev if e["what"] != "track-move"], key=lambda e: e["t"])
    errs = []
    span = lambda e: max(0.08, (e["end"] or 0) - e["t"], 0.45 if "swish" in e["key"] else 0)  # how long a sound rings
    for e in hits:
        lone = all(abs(o["t"] - e["t"]) > 0.08 and not (o["t"] < e["t"] < o["t"] + span(o)) for o in hits if o is not e)
        if not lone:
            continue
        o = onset(fx, sr, e["t"], frac=0.05 if "swish" in e["key"] else 0.2)  # a swish swells: its first audible part
        # never early; late by no more than the sound's own attack (a filtered noise burst rings up over a few ms)
        h.check(o is not None and -0.001 <= o - e["t"] <= 0.010, f"the {e['what']} at {e['t']:.3f} s is heard from {o} s")
        if o is not None:
            errs.append(o - e["t"])
    h.check(len(errs) >= 8, f"at least 8 lone foley sounds measured: {len(errs)}")
    report["onsetErrorsMs"] = [round(x * 1000, 2) for x in errs]

    # ── the pan of the moon's air follows its x, continuously ──
    q = h.open(SCENE)
    q.eval(ONLY_JS, ["track-move"])
    sr, air = q.audio({"stem": "fx"})
    rows = []
    for a in np.arange(3.8, 9.0, 0.2):
        seg = air[int(a * sr):int((a + 0.2) * sr)].astype(np.float64)
        L, R = float((seg[:, 0] ** 2).sum()), float((seg[:, 1] ** 2).sum())
        if L + R < 1e-6:
            continue
        x = q.eval("T => Reel.tracks.state('moon', T).x", float(a + 0.1))
        want = float(np.sin(q.eval("x => Reel.foley.panOf(x)", x) * np.pi / 2))
        rows.append((round(float(a), 2), round(x, 1), round((R - L) / (R + L), 4), round(want, 4)))
    report["pan"] = rows
    got_b, want_b = np.array([r[2] for r in rows]), np.array([r[3] for r in rows])
    h.check(len(rows) >= 20, f"the air is heard through the moon's crossing: {len(rows)} windows")
    h.check(len(rows) and np.abs(got_b - want_b).max() < 0.06, f"its balance follows the track's x through the pan law (max error {np.abs(got_b - want_b).max() if len(rows) else None:.3f})")
    h.check(len(rows) and np.all(np.diff(got_b) > -0.01) and got_b[-1] - got_b[0] > 0.8, f"left to right, step by step: {got_b[:3]} … {got_b[-3:]}")

    # ── stems ──
    r = p.eval(SUM_JS)
    h.check(r < -12, f"the stems sum to the mix before its limiter (residual {r:.1f} dB)")
    report["stemResidualDb"] = r

    # ── spatial off, and a video without foley ──
    src = (h.root / SCENE).read_text(encoding="utf-8")
    off = h.scene(src.replace("foley: { density: 0.8, palette: 'paper' },", "foley: { density: 0.8, palette: 'paper' }, mix: { spatial: false },"), "spatial_off")
    s = h.open(off)
    g2 = s.eval(HEAR_JS)
    h.check(len(g2["events"]) == len(ev) and all(e["pan"] == 0 and not e["panAt"] for e in g2["events"]), "mix: { spatial: false } — the same sounds, all centred")
    h.check(all(abs(a["t"] - b["t"]) < 1e-9 for a, b in zip(g2["events"], ev)), "…at the same times")
    plain_src = re.sub(r"\n\s*foley: \{[^}]*\},", "", src)
    n = h.open(h.scene(plain_src, "no_foley"))
    d = n.eval("async () => { await Reel.audio.renderOffline({ sampleRate: 8000 }); const S = Reel.audio.session; return { foley: Reel.audio.describe().foley, f: S.events.filter(e => typeof e.id === 'string' && e.id[0] === 'f').length, src: S.events.filter(e => 'src' in e || 'source' in e || 'panAt' in e).length }; }")
    h.equal(d, {"foley": None, "f": 0, "src": 0}, "a video without foley or spatial composes no foley and marks nothing")
    h.equal([n.hash(t) for t in (0.5, 3.4, 7.3, 11.0)], before, "and its frames are the foley video's: foley never touches the picture")
    out = h.out("report.json")
    out.write_text(json.dumps(report, indent=1), encoding="utf-8")
