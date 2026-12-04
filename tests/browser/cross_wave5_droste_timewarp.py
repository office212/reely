"""
cross_wave5_droste_timewarp — a droste under the time warp (tests/cross_wave5_droste_timewarp.scene.js against the same
video without `time` and `rewind`): every droste level reads the WORLD time, so the warped frame at clock c is the plain
frame at world(c) — through the 0.4× ramp over a lagged droste (each level the world at its own earlier world time),
the catch-up over the cut, the zooming droste of scene 2 and the replay after its rewind. The rewind's own frames carry
the VHS streak over the whole recursion.
"""

SCENE = "tests/cross_wave5_droste_timewarp.scene.js"


def run(h):
    import numpy as np

    src = (h.root / SCENE).read_text(encoding="utf-8")
    a, b = src.index("    time: ["), src.index("    scenes: [")
    plain = (src[:a] + src[b:]).replace("        rewind: { at: 2.2, back: 1.5, dur: 0.5 },\n", "")
    h.check("rewind:" not in plain and "time:" not in plain, "the plain variant has neither time nor rewind")
    p, q = h.open(SCENE), h.open(h.scene(plain, "cross_wave5_droste_timewarp_plain"))
    world = lambda c: p.eval("t => Reel.internals.worldTime(t)", c)
    s2 = p.starts[1]
    h.near(world(2.5), 2.2, 1e-9, "0.4×: half a second into the ramp the world is 0.2 s on")
    probes = {"ramp (lagged levels)": 2.5, "catch-up": 3.2, "the cut": s2 + 0.3, "zoom": s2 + 1.5, "replay": s2 + 3.0}
    for what, c in probes.items():
        w = world(c)
        d = float(np.abs(p.pixels(c).astype(int) - q.pixels(w).astype(int)).max())
        h.check(d == 0, f"{what}: the warped frame at clock {c:.3f} s is the plain frame at world {w:.3f} s, every droste level included (max difference {d})")
    mid = s2 + 2.45
    h.check(world(mid) < s2 + 1.6, f"the rewind runs the zooming droste back: world({mid:.2f}) = {world(mid):.3f}")
    d = float(np.abs(p.pixels(mid).astype(int) - q.pixels(world(mid)).astype(int)).mean())
    h.check(d > 4, f"the rewind's frames carry the VHS streak (mean difference {d:.1f} against the clean frame)")
    h.near(world(p.duration - 1e-3), p.duration - 1e-3 - 2.0, 1e-6, "the replay runs 2 s late to the video's end (the next cut)")
    p.strip([2.0, 2.5, 3.2, s2 + 1.5, mid, s2 + 3.0], h.out("cross_wave5_droste_timewarp.png"))
