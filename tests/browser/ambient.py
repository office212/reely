"""
modules/ambient.js on tests/ambient.scene.js: ambient life is a pure function of time (a frame again after seeking away
is the same frame); a lone figure takes the default size (560 px: two thirds of the stage); the hero of scene 1 moves
after it has landed while the one of scene 2 (`ambient: false`) holds still; the scene with its own air gets no ambient
particles; the paper sun stays out of the blocks' place. tests/ambient_wake.scene.js: a hero there from frame 0
(`enter: 'none'`) holds still through the opening and wakes 2.5 s in; with `ambient: false` it never does.
"""
import numpy as np


def run(h):
    p = h.open("tests/ambient.scene.js")
    S = list(p.starts)
    for i in range(len(S)):
        t = S[i] + 2.6
        first = p.hash(t)
        p.hash(max(0.0, t - 1.7))
        p.hash(min(p.duration - 0.05, t + 1.1))
        h.equal(p.hash(t), first, f"scene {i + 1}: the frame at {t:.2f} s again after seeking away")

    figs = [it for it in p.layout(S[0] + 3.0)["items"] if it.get("kind") == "figure"]
    h.check(figs and abs(figs[0]["w"] - 560) < 1, f"a lone figure takes the default size, 560 px: {[round(f['w']) for f in figs]}")

    on = p.eval("() => [0, 1, 2].map(i => { const a = Reel.ambient.of(Reel.internals.scene(i)); return a ? (a.particles ? 'particles' : 'idle') : 'off'; })")
    h.equal(list(on), ["particles", "off", "idle"], "ambient per scene: the defaults, switched off, its own air")
    keep = p.eval("() => Reel.blocks.keepout(Reel.internals.scene(0))")
    h.check(keep and keep["w"] == 840, f"the blocks' place of scene 1 is the stage: {keep}")

    # the heart of the hero, between two settled moments 0.9 s apart: scene 1 breathes, scene 2 does not
    heart = lambda t: p.pixels(t)[700:960, 400:680, :3].astype(int)  # noqa: E731
    live = float(np.abs(heart(S[0] + 2.4) - heart(S[0] + 3.3)).mean())
    still = float(np.abs(heart(S[1] + 2.4) - heart(S[1] + 3.3)).mean())
    h.check(live > 0.25, f"the hero of scene 1 moves once it has landed (mean diff {live:.2f})")
    h.check(still < 0.05, f"with ambient: false the hero holds still (mean diff {still:.2f})")
    h.check(live < 12, f"the idle motion is a breath, not a dance (mean diff {live:.2f})")
    p.close()

    # a hero there from its scene's first frame: still through the opening (frame 0 is the picture), awake from 2.5 s
    w = h.open("tests/ambient_wake.scene.js")
    W = list(w.starts)
    figs = [it for it in w.layout(W[0] + 0.5)["items"] if it.get("kind") == "figure"]
    if h.check(figs, "the waking hero reports its figure"):
        f = figs[0]
        x0, y0, x1, y1 = int(f["x"]), int(f["y"]), int(f["x"] + f["w"]), int(f["y"] + f["h"])
        # the flat style's background shapes drift: hold it at each scene's first instant, so only the content can differ
        w.eval("() => { const st = Reel.internals.scene(0).style, bg = st.background; st.background = (ctx, Z) => { const T = Z.T; Z.T = Z.start; try { bg(ctx, Z, 0); } finally { Z.T = T; } }; }")
        hero = lambda t: w.pixels(t)[y0:y1, x0:x1, :3].astype(int)  # noqa: E731
        d = lambda a, b: float(np.abs(hero(a) - hero(b)).mean())  # noqa: E731
        opening = d(W[0] + 0.0, W[0] + 2.4)
        awake = max(d(W[0] + 3.5, W[0] + t) for t in (4.4, 5.0, 5.6))
        off = max(d(W[1] + 0.3, W[1] + t) for t in (2.4, 3.6, 4.6))  # not the end: the last scene closes the video in a fade
        h.check(opening < 0.05, f"enter: 'none': the hero holds still through the opening, 0 → 2.4 s (mean diff {opening:.3f})")
        h.check(awake > 0.25, f"enter: 'none': the hero breathes once awake, after 2.5 s (mean diff {awake:.3f})")
        h.check(awake < 12, f"…a breath, not a dance (mean diff {awake:.3f})")
        h.check(off < 0.05, f"enter: 'none' with ambient: false: still all the way (mean diff {off:.3f})")
    w.close()
