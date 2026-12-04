"""
tests/cross_wave2.scene.js — wave 2 together, as a producer uses it on day one (morph, match, push + an over track, a
camera move, a tension arc, react on the analysed mix, pulse on the beat grid):

  sound      every cut that moves the pictures carries its whoosh in the page's soundtrack — the same list the build's
             node probe hashes into the audioSignature (director.js reads the scene's own transition, not the drawn cut)
  track      mid-push the over track is reported where its path puts it, not carried with either picture
  morph      mid-morph the frame is neither the last frame of scene 1 nor the first rest of scene 2
  react      the shake follows the analysed bass: the camera is off its authored framing somewhere in scene 1
"""
import numpy as np


def run(h):
    p = h.open("tests/cross_wave2.scene.js")
    h.check(not p.errors, f"no page errors ({p.errors[:1]})")
    starts = p.starts
    fx = p.eval("() => (Reel.audio.session.events || []).filter(e => e.type === 'fx' && e.fx === 'whoosh').map(e => e.t)")
    for i in (1, 2, 3):
        h.check(any(abs(t - (starts[i] + 0.02)) < 1e-6 for t in fx), f"the cut into scene {i + 1} (a {('morph', 'match', 'push')[i - 1]}) carries its whoosh")
    # the over track inside the push (scene 4's first 0.8 s)
    t = starts[3] + 0.4
    st = p.eval("([t]) => Reel.tracks.state('spark', t)", [t])
    marks = [it for it in p.layout(t)["items"] if it.get("track") == "spark"]
    if h.check(st and marks, "mid-push the spark is drawn and reported"):
        m = marks[0]
        h.near(m["x"] + m["w"] / 2, st["x"], 30, "mid-push: the spark's mark sits on its path, give or take the shake (x) — a carried one would be hundreds of px off")
        h.check(not m.get("carried"), "mid-push: the spark is not carried by either picture")
    # the morph is a shape between the two objects
    a, mid, b = (p.pixels(x)[..., :3].astype(float) for x in (starts[1] - 0.02, starts[1] + 0.55, starts[1] + 1.3))
    h.check(np.abs(mid - a).mean() > 4 and np.abs(mid - b).mean() > 4, f"mid-morph the frame is its own (vs scene 1 {np.abs(mid - a).mean():.1f}, vs scene 2 {np.abs(mid - b).mean():.1f})")
    shake = max(abs(p.eval("([T]) => { const c = Reel.camera.at(T); return (c.sx || 0) + (c.sy || 0); }", [x])) for x in np.arange(0.5, 3.5, 0.25))
    h.check(shake > 0.5, f"react: the camera shakes with the bass in scene 1 (largest offset {shake:.2f} px)")
    p.strip([starts[1] + x for x in (0.3, 0.55, 0.8)] + [starts[2] + x for x in (0.25, 0.5)] + [starts[3] + x for x in (0.2, 0.4, 0.6)], h.out("cuts.png"))
