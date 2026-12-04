"""
cross_wave3 — wave 3's halves together on tests/cross_wave3.scene.js (narrated, three worlds, a morph across a world
change, a bloom inside scene 3, the camera, an over track, tension points, mix lanes):

  cut         the cut into scene 2 changes the world flat → pixel, and it is the scene's own morph (the world's default
              mask does not replace a transition the scene writes)
  worlds      the frame names the world it shows: none in scene 1, pixel in scene 2 and early in the bloom, watercolor late
              in it and in scene 4; mid-morph the frame is neither the flat frame before the cut nor the settled pixel one
  proxy       the page drawn at the proxy's scale (record.SCALE_JS) is 540×960 and shows the same world change
The judge and `reely perfect --dry-run` on it: tests/browser/cross_wave3_judge.py (SLOW).
"""
import numpy as np

SCENE = "tests/cross_wave3.scene.js"


def run(h):
    import record

    p = h.open(SCENE)
    tr = p.eval("() => { const t = Reel.internals.transitionFor(1); return { type: t.type, world: !!t.world }; }")
    h.equal(tr, {"type": "morph", "world": False}, "cut: the cut into scene 2 is the scene's own morph")
    h.equal(p.eval("() => Reel.worlds.plan().changes.map(c => [c.from, c.to, c.cut, c.via.type])"),
            [["flat", "pixel", True, "morph"], ["pixel", "watercolor", False, "bloom"]], "cut: the two world changes")
    s2, s3 = p.starts[1], p.starts[2]
    T = p.eval("() => player.scenes[2].at('@blocks')") + s3
    h.equal(p.layout("1:2.0").get("world"), None, "worlds: scene 1 is the video's own style")
    h.equal(p.layout("2:2.5").get("world"), "pixel", "worlds: scene 2 is pixel")
    h.equal(p.layout(T + 0.3).get("world"), "pixel", "worlds: early in the bloom pixel dominates")
    h.equal(p.layout(T + 1.2).get("world"), "watercolor", "worlds: late in the bloom watercolor dominates")
    h.equal(p.layout("4:2.0").get("world"), "watercolor", "worlds: scene 4 is watercolor")
    pre, mid, settled = (p.pixels(x)[..., :3].astype(int) for x in (s2 - 0.05, s2 + 0.55, s2 + 1.6))
    h.check(np.abs(mid - pre).mean() > 4 and np.abs(mid - settled).mean() > 4, "worlds: mid-morph is neither the flat frame before it nor the settled pixel one")
    p.strip([s2 + 0.3, s2 + 0.6, T + 0.4, T + 0.8, "4:2.0"], h.out("cross_wave3.png"))
    q = h.open(SCENE)
    h.equal(tuple(q.eval(record.SCALE_JS, record.PROXY_SCALE)), (540, 960), "proxy: the stage drawn at the proxy's scale")
    a, b = q.pixels(T - 0.2)[..., :3].astype(int), q.pixels(T + 1.3)[..., :3].astype(int)
    h.check(a.shape == (960, 540, 3) and np.abs(a - b).mean() > 6, "proxy: at half scale the bloom still changes the world")
