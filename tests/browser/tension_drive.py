"""
The tension curve drives the picture and the sound by default (modules/tension.js, batch 4) — tests/tension_drive.scene.js
against the same file with `tension: 'steady'` (0.5 everywhere: everything as authored).

  peak      scene 3 writes no camera; at the peak it punches in on the beat (zoom > 1 just after a beat, back to 1 before the
            next) and sways in the hand (Reel.tension.peak) — 'steady' leaves its camera at rest
  calm      the snow of scene 1 thins: fewer snow pixels than as authored; the frames at the peak differ, any frame alone is
            the same after seeking away
  sound     the music and the effects ride the curve (Reel.audio.describe().tensionLanes): the score quieter in the calm, louder
            at the peak than as authored; a written mix.lanes.music wins; the effects step back from the curve's own peak
            (batch 7: +3 dB there, ≥ 10 dB under it in the calm)
  soft cut  the push into scene 2 sits in the calm (0.1): soft 1 — a dissolve, so the frame changes
            far less a frame over the cut than the same push as authored
"""
import numpy as np

SCENE = "tests/tension_drive.scene.js"


def rms_db(x):
    v = float(np.sqrt(np.mean(np.square(x, dtype=np.float64))))
    return 20 * np.log10(v) if v > 0 else -200.0


def run(h):
    src = (h.root / SCENE).read_text(encoding="utf-8")
    head = src[src.index("    tension:"):src.index("    scenes:")]
    p = h.open(SCENE)
    s = h.open(h.scene(src.replace(head, "    tension: 'steady',\n"), "steady"))
    S = list(p.starts)
    # ── the peak: a punch on the beat and a sway, in a scene without a camera ──
    beat = p.eval("() => Reel.beats.next(" + str(S[2] + 0.5) + ")")
    # the peak's hand is on the content alone (hz, hx, hy): the ground holds still under it
    zp = p.eval("T => { const c = Reel.camera.at(T, 2); return c.zoom * (c.hz || 1); }", beat + 0.04)
    zq = p.eval("T => { const c = Reel.camera.at(T, 2); return c.zoom * (c.hz || 1); }", beat + 0.45)
    h.check(zp > 1.03 and zp > zq + 0.02, f"the punch-in on the beat at {beat:.2f} s: zoom {zp:.4f} just after, {zq:.4f} before the next")
    pk = p.eval("T => Reel.tension.peak(T, 2)", S[2] + 2.0)
    cam = p.eval("T => Reel.camera.at(T, 2)", S[2] + 2.0)
    h.check(abs(pk["dx"]) + abs(pk["dy"]) > 2 and abs(cam["x"] + cam["hx"] - 540 - pk["dx"]) < 1e-6 and cam["x"] == 540 and cam["hz"] > 1 - 1e-9, f"the sway at the peak: {pk} · camera {cam}")
    st = s.eval("T => Reel.camera.at(T, 2)", beat + 0.04)
    h.check(abs(st["zoom"] * st.get("hz", 1) - 1) < 1e-9 and abs(st["x"] + st.get("hx", 0) - 540) < 1e-9, f"'steady' keeps scene 3 still: {st}")
    calm = p.eval("T => Reel.tension.peak(T, 0)", 1.5)
    h.check(calm == {"zoom": 1, "dx": 0, "dy": 0}, f"no energy of its own in the calm: {calm}")
    h.check(p.hash(S[2] + 2.0) != s.hash(S[2] + 2.0), "the peak's frame is the authored one")
    first = p.hash(S[2] + 1.3)
    p.hash(0.4)
    h.equal(p.hash(S[2] + 1.3), first, "the peak's frame after seeking away")
    # ── the calm: the snow thins ──
    def snow(pl, t):  # white pixels in the stage's margins, beside the figure (the title, the figure and its label left out)
        f = pl.pixels(t)[540:1500, :, :3].min(axis=2) > 225
        return int(f[:, 40:300].sum() + f[:, 780:1040].sum())
    a, b = snow(p, 2.0), snow(s, 2.0)
    h.check(a < 0.7 * b, f"the calm's snow: {a} white pixels with the curve, {b} as authored")
    # ── the sound: the score rides the curve ──
    lanes = p.eval("() => Reel.audio.describe().tensionLanes")
    h.check(sorted(lanes) == ["fx", "music"], f"the curve's bus lanes: {lanes}")
    h.check(sorted(s.eval("() => Reel.audio.describe().tensionLanes")) == ["fx", "music"], "'steady' has its (level) lanes too")
    sr, ma = p.audio({"stem": "music"})
    _, mb = s.audio({"stem": "music"})
    seg = lambda x, a0, a1: rms_db(x[int(a0 * sr):int(a1 * sr)])  # noqa: E731
    calm_d = seg(ma, 0.5, 3.5) - seg(mb, 0.5, 3.5)
    peak_d = seg(ma, S[2] + 0.5, S[2] + 3.5) - seg(mb, S[2] + 0.5, S[2] + 3.5)
    h.check(calm_d < -2.5 and peak_d > 1.0, f"the score against the authored one: {calm_d:+.1f} dB in the calm, {peak_d:+.1f} dB at the peak")
    w = h.open(h.scene(src.replace("    scenes: [", "    mix: { lanes: { music: [['@start', 0]] } },\n    scenes: ["), "written"))
    h.check(w.eval("() => Reel.audio.describe().tensionLanes") == ["fx"], "a written music lane wins")
    fx = p.eval("ts => ts.map(T => Reel.tension.fxAt(T))", [1.0, S[2] + 2.0])
    h.check(fx[1] == 3 and fx[0] < -10, f"the effects' lane: {fx[0]:+.1f} dB in the calm, {fx[1]:+.1f} dB at the peak")
    # ── a calm cut is soft: the push into scene 2 travels a little and dissolves ──
    tr = p.eval("() => Reel.internals.transitionFor(1)")
    h.check(abs(tr.get("soft", 0) - 1) < 1e-9 and "soft" not in s.eval("() => Reel.internals.transitionFor(1)"), f"the cut into the calm is soft: {tr.get('soft')}")
    def change(pl, a, b, n=16):  # the mean luma change a step over the whole cut, 16 steps (a moving picture changes far more than a dissolve)
        ts = [a + (b - a) * k / n for k in range(n + 1)]
        fr = [pl.luma(t) for t in ts]
        return float(np.mean([np.abs(fr[k + 1] - fr[k]).mean() for k in range(n)]))
    ca, cb = change(p, S[1], S[1] + tr["duration"]), change(s, S[1], S[1] + s.eval("() => Reel.internals.transitionFor(1).duration"))
    # measured 0.63 of the push as authored: the scene's own snow and camera move are in both, the travel only in the push
    h.check(ca < 0.75 * cb, f"over the cut (16 steps) the calm push changes the frame {ca:.2f} a step, as authored {cb:.2f}")
    p.strip([1.0, S[1] + 0.3, S[1] + 0.6, S[1] + 0.9, S[2] + 1.0, S[2] + 2.0, S[3] + 2.0], h.out("tension_drive.png"))
