"""
cross_wave3_worlds_judge — a //@loop on video across two worlds (tests/cross_wave3_worlds_judge.scene.js): retro and
blueprint in a palette of its own, a scene `world` whose cut is a scan, a wrap that changes the world back, //@motion style,
an over track with a cycle.

  seam     frame(D) is frame(0): the wrap is a world change through the scan, whose beam is off the frame at both ends
  worlds   scene 2 is judged in blueprint@arctic, which wears arctic; frame 0 (the wrap's first frame) shows the last
           scene's world; scene 1 settled is the video's own style
  judge    the judge's loop measure on loopqa's report passes
"""
import numpy as np


def run(h):
    from tools import judge as J
    from tools import loopqa

    p = h.open("tests/cross_wave3_worlds_judge.scene.js")
    d = np.abs(p.pixels(p.duration)[..., :3].astype(int) - p.pixels(0)[..., :3].astype(int)).max(2)
    h.check(d.max() == 0, f"seam: frame(D) is frame(0) across the world change of the wrap (max {d.max()} in {(d > 0).sum()} px)")
    h.equal(p.layout("2:1.5").get("world"), "blueprint@arctic", "worlds: scene 2 is judged in blueprint (arctic)")
    h.equal(p.eval("() => Reel.styles['blueprint@arctic'].__palette.name"), "arctic", "worlds: the world wears its own palette")
    h.equal(p.layout(0).get("world"), "blueprint@arctic", "worlds: the wrap's first frame shows the last scene's world")
    h.equal(p.layout("1:3.0").get("world"), None, "worlds: scene 1 settled is retro, the video's own")
    rep = loopqa.measure(p, {}, pairs=16, no_audio=True)
    m = J.m_loop(rep, J.load_bar()["measures"]["loop"])
    h.check(m["pass"] is True, f"judge: the loop seam passes — {m['text']} {rep.get('errors')}")
