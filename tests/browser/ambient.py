"""
modules/ambient.js on tests/ambient.scene.js: ambient life is a pure function of time (a frame again after seeking away
is the same frame); a lone figure takes the default size (560 px: two thirds of the stage); the hero of scene 1 moves
after it has landed while the one of scene 2 (`ambient: false`) holds still; the scene with its own air gets no ambient
particles; the paper sun stays out of the blocks' place.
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
