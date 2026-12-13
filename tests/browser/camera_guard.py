"""
The camera's safe guard (modules/camera.js, GUARD) on a real page: tests/camera_guard.scene.js.

  bites      with the guard off (Reel.camera.core.unguarded(true)) scene 1's push-in at the tension peak carries its label
             into the button column — the fixture fails without the guard
  safe       with it, at every sampled frame of scene 1 the QA's text boxes keep to the safe zone and out of the column,
             and the camera still pushes in (held at its limit, or reframed: the whole move, the picture panned)
  smooth     frame by frame (30 fps) the held zoom never steps faster than the free one, and never turns on a frame
  untouched  scene 2 (calm, its text in the middle) is the camera as written: the guard keeps all of it, the same pixels
             with the guard on and off
"""

SCENE = "tests/camera_guard.scene.js"


def in_column(it, z):
    s, r = z["safe"], z["right"]
    x1, y1 = it["x"] + it["w"], it["y"] + it["h"]
    return x1 > r["x"] + 2 and y1 > r["y"] + 2, it["y"] < s["y"] - 2 or y1 > s["y"] + s["h"] + 2 or it["x"] < s["x"] - 2 or x1 > s["x"] + s["w"] + 2


def texts(p, t):
    L = p.layout(t)
    return L["zones"], [it for it in L["items"] if it["kind"] == "text"]


def run(h):
    p = h.open(SCENE)
    s1, s2 = p.starts[0], p.starts[1]
    end1 = s2 + 0.3  # scene 1 is on screen into the cut
    times = [s1 + 0.3 + k * 0.2 for k in range(int((s2 - s1 - 0.4) / 0.2))]
    # ── bites: without the guard the label goes into the button column ──
    p.eval("() => Reel.camera.core.unguarded(true)")
    worst = 0
    for t in times:
        zones, items = texts(p, t)
        for it in items:
            col, _ = in_column(it, zones)
            if col:
                worst = max(worst, it["x"] + it["w"])
    free_end = p.eval("T => Reel.camera.at(T, 0).zoom", s2)
    free = [p.eval("T => Reel.camera.at(T, 0).zoom", s1 + k / 30) for k in range(int((end1 - s1) * 30))]
    h.check(worst > 962, f"without the guard the label must reach into the button column (it reaches x {worst:.0f}) — the fixture does not bite")
    still = {t: p.hash(t) for t in (s2 + 1.5, s2 + 3.0, s2 + 3.9)}
    p.save(s2 - 0.1, h.out("unguarded.png"))
    p.eval("() => Reel.camera.core.unguarded(false)")
    p.save(s2 - 0.1, h.out("guarded.png"))
    # ── safe ──
    held = 0
    for t in times:
        zones, items = texts(p, t)
        h.check(len(items) > 0, f"scene 1 reports its label at {t:.2f} s")
        for it in items:
            col, out = in_column(it, zones)
            h.check(not col and not out, f"at {t:.2f} s the label “{it.get('text')}” is at x {it['x']:.0f}–{it['x'] + it['w']:.0f}, y {it['y']:.0f}–{it['y'] + it['h']:.0f}: outside the safe zone or in the column")
        if p.eval("T => Reel.camera.core.guard(T, 0)", t) < 1:
            held += 1
    h.check(held > 0, "the guard held the camera back somewhere in scene 1")
    z_end = p.eval("T => Reel.camera.at(T, 0).zoom", s2)
    x_end = p.eval("T => Reel.camera.at(T, 0).x", s2)
    # held at the limit, or (since the guard reframes) the whole push-in with the picture panned away from the column
    h.check(1.05 < z_end < free_end - 1e-6 or (abs(z_end - free_end) < 1e-6 and x_end > 541), f"the push-in is held or reframed, not dropped: zoom {z_end:.3f} (free {free_end:.3f}), x {x_end:.1f}")
    # ── smooth ──
    held_z = [p.eval("T => Reel.camera.at(T, 0).zoom", s1 + k / 30) for k in range(int((end1 - s1) * 30))]
    import math
    fs = [abs(math.log(b / a)) for a, b in zip(free, free[1:])]
    hs = [math.log(b / a) for a, b in zip(held_z, held_z[1:])]
    big = max(fs)
    h.check(max(abs(x) for x in hs) <= big * 1.0001 + 1e-9, f"the held zoom steps at most as fast as the free one ({max(abs(x) for x in hs):.5f} vs {big:.5f})")
    turn = max(abs(b - a) for a, b in zip(hs, hs[1:]))
    h.check(turn < big, f"the held zoom never turns on a frame (largest change of a step {turn:.5f}, the free move's largest step {big:.5f})")
    # ── untouched ──
    for t, want in still.items():
        h.equal(p.eval("T => Reel.camera.core.guard(T, 1)", t), 1, f"scene 2 keeps all of its camera at {t:.2f} s")
        h.equal(p.hash(t), want, f"scene 2's frame at {t:.2f} s is the same with the guard as without it")
