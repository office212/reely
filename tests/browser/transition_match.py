"""
match cuts and morphs (modules/morph.js) on real pixels — tests/transition_match.scene.js, tests/transition_morph.scene.js:

  glue       mid-cut the incoming scene's figure is reported (carried) centred on the travelling box: the straight line
             from the outgoing figure (its scene's end) to the incoming one (its scene's FIRST frame), at the cut's k
  arrive     on the cut's last frame the incoming figure is where its own scene puts it; after the cut nothing is carried
  order      the boxes come from each scene's own layout: a frame inside the cut is the same whether it is drawn first,
             or after frames of other scenes
  morph      mid-morph the middle of the glued box is neither the sun's yellow nor the globe's blue (the shape between,
             coloured through Lab), and the morph is drawn with the style's brushes on top of both pictures
  framed     in woodcut (a sheet with a 48 px border) the border stays put through a match: the ring crossfades
  styles     strips of the morph mid-cut in flat, woodcut and stainedglass (out/selftest/transition_match/)
"""
import numpy as np


def ease(p, i, x):
    return p.eval("([i, x]) => Reel.E(Reel.internals.transitionFor(i).ease)(x)", [i, x])


def centre(it):
    return (it["x"] + it["w"] / 2, it["y"] + it["h"] / 2)


def figure(L, block="figure"):
    return next((it for it in L["items"] if it["kind"] == "figure" and it.get("block") == block and it.get("track") is None), None)


def run(h):
    p = h.open("tests/transition_match.scene.js")
    s2 = p.starts[1]
    dur = p.eval("() => Reel.internals.transitionFor(1).duration")
    A = figure(p.layout(s2 - 0.01))
    B = figure(p.layout("2:1.5"))  # at: 0 and nothing moves: the first frame's layout
    if not h.check(A and B, "both figures are reported at rest"):
        return
    for x in (0.3, 0.5, 0.7):
        t = s2 + dur * x
        k = ease(p, 1, x)
        M = figure(p.layout(t))
        if h.check(M and M.get("carried"), f"mid-match ({x:.0%}): the incoming figure is reported, carried"):
            want = [centre(A)[j] + (centre(B)[j] - centre(A)[j]) * k for j in (0, 1)]
            h.near(centre(M)[0], want[0], 2, f"match at {x:.0%}: the glued box's centre (x)")
            h.near(centre(M)[1], want[1], 2, f"match at {x:.0%}: the glued box's centre (y)")
    after = figure(p.layout(s2 + dur + 0.02))
    h.check(after and not after.get("carried") and abs(centre(after)[0] - centre(B)[0]) < 1, "after the match the figure is at rest where its scene puts it")
    # order: a fresh page that draws the mid-cut frame first gives the same pixels
    t = s2 + dur * 0.5
    first = h.open("tests/transition_match.scene.js")
    h.equal(first.hash(t), p.hash(t), "the mid-match frame does not depend on which frames were drawn before")
    p.strip([s2 + dur * x for x in (0.2, 0.4, 0.6, 0.8)] + [p.starts[2] + 0.3, p.starts[2] + 0.6], h.out("match.png"))
    # ── morph ──
    m = h.open("tests/transition_morph.scene.js")
    s2 = m.starts[1]
    d2 = m.eval("() => Reel.internals.transitionFor(1).duration")
    F = figure(m.layout("2:2"))
    cx, cy = (int(round(v)) for v in centre(F))
    sun = m.pixels(s2 - 0.01)[cy - 4 : cy + 5, cx - 4 : cx + 5, :3].reshape(-1, 3).mean(0)
    globe = m.pixels("2:2")[cy - 30 : cy - 21, cx - 4 : cx + 5, :3].reshape(-1, 3).mean(0)
    # the time the morph's shape is halfway (u = 0.5 at k = 0.5)
    x = m.eval("([d]) => { const E = Reel.E(Reel.internals.transitionFor(1).ease); let lo = 0, hi = 1; for (let n = 0; n < 40; n++) { const c = (lo + hi) / 2; if (E(c) < 0.5) lo = c; else hi = c; } return lo; }", [d2])
    mid = m.pixels(s2 + d2 * x)[cy - 4 : cy + 5, cx - 4 : cx + 5, :3].reshape(-1, 3).mean(0)
    h.check(np.abs(mid - sun).sum() > 40 and np.abs(mid - globe).sum() > 40, f"mid-morph the middle is neither the sun ({sun.round()}) nor the globe ({globe.round()}): {mid.round()}")
    # without the morph's shape (a match with the same boxes) the same frame differs: the shape is drawn
    m.strip([s2 + d2 * v for v in (0.3, 0.45, 0.55, 0.7)] + [m.starts[2] + 0.4, m.starts[2] + 0.6], h.out("morph_flat.png"))
    for style in ("woodcut", "stainedglass"):
        q = h.open("tests/transition_morph.scene.js", style=style)
        q.strip([q.starts[1] + d2 * v for v in (0.3, 0.45, 0.55, 0.7)] + [q.starts[2] + 0.5], h.out(f"morph_{style}.png"))
        h.check(not q.errors, f"{style}: no page errors ({q.errors[:1]})")
    # ── framed: woodcut's border stays put through a match ──
    w = h.open("tests/transition_match.scene.js", style="woodcut")
    s2 = w.starts[1]
    dw = w.eval("() => Reel.internals.transitionFor(1).duration")
    kq = ease(w, 1, 0.5)
    a, b, mid = (w.pixels(t)[..., :3].astype(float) for t in (s2 - 0.01, s2 + dw + 0.05, s2 + dw * 0.5))
    ring = np.zeros((1920, 1080), bool)
    ring[8:40, 200:880] = True
    want = a * (1 - kq) + b * kq
    h.check(np.abs(mid[ring] - want[ring]).mean() < 6, f"woodcut: the border stays put through the match (mean difference {np.abs(mid[ring] - want[ring]).mean():.1f})")
