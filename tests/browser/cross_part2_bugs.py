"""
The five Part 2 fixes together, as a producer uses them on day one (tests/cross_part2_bugs.scene.js, retro): a short
hook that is its own poster frame, anchors written in either order, a turned label reported where it lands, a one-word
punch beat whose counter lands before the hard cut, and retro's still grain with one accent window of live grain.
"""
import numpy as np

GROUND = (slice(1600, 1900), slice(0, 1080))  # under the captions: the background and the texture, nothing else


def texts(items):
    return {i.get("text"): i for i in items if i.get("kind") == "text"}


def run(h):
    p = h.open("tests/cross_part2_bugs.scene.js")
    starts, durs = p.starts, [round(b - a, 3) for a, b in zip(p.starts, p.starts[1:])]
    if not h.equal(durs, [1.5, 3.9, 1.5, 4.86], "scene lengths from the committed manifest"):
        return
    p.strip([0, "1:0.7", "2:0.3", "2:3.5", "3:0", "3:0.5", "3:1.4", "4:4.0"], h.out("strip.png"), height=420)  # for the eye

    # ── bug 1 + 3: frame 0 of the FILE is the composed hook (intro: false, title at 0, figure enter: 'none'), in a 1.5 s beat ──
    L = texts(p.layout(0.0)["items"])
    h.check("solid water" in L and L["solid water"].get("settled"), f"frame 0: the figure's label is not there and settled: {L.get('solid water')}")
    h.check(any(i.get("kind") == "title" for i in p.layout(0.0)["items"]), "frame 0: no title is reported (title: { at: 0 })")
    h.near(p.eval("Reel.timeScale(0)"), 0.25, 1e-6, "Reel.timeScale of the tight 1.5 s hook")

    # ── bug 5: '#n' and '.end' in either order are the same instant; the badge pops on it ──
    a, b = p.eval("() => [Reel.timeOf(0, '@floats.end#1'), Reel.timeOf(0, '@floats#1.end')]")
    h.equal(a, b, "'@floats.end#1' and '@floats#1.end'")
    h.check("?" not in texts(p.layout(a - 0.1)["items"]), "the badge is there before '@floats.end#1'")
    h.check("?" in texts(p.layout(min(a + 0.6, durs[0] - 0.05))["items"]), "the badge has not popped after '@floats.end#1'")

    # ── bug 1 + 5: the comparison's sides LAND on their words — the label is settled at the anchor, not 0.06 s before ──
    for side, spec in (("wax", "@sink#1.end"), ("ice", "@liquid")):
        t = starts[1] + p.eval("s => Reel.timeOf(1, s)", spec)
        h.check(texts(p.layout(t)["items"]).get(side, {}).get("settled"), f"comparison side “{side}” has not landed at {spec}")
        h.check(not texts(p.layout(t - 0.25)["items"]).get(side, {}).get("settled"), f"comparison side “{side}” landed long before {spec}")

    # ── bug 2: the label drawn under ctx.translate + ctx.rotate(-0.12) is reported where it lands, turned ──
    lab = texts(p.layout("2:3.5")["items"]).get("not ice!")
    if h.check(lab and lab.get("quad"), f"the turned label is not reported with a quad: {lab}"):
        h.near(lab["rot"], -0.12, 1e-3, "the turned label's rot")
        cx = sum(q[0] for q in lab["quad"]) / 4
        h.near(cx, 540, 2, "the turned label's centre x in the frame (drawn at translate(540, …))")

    # ── bug 3 (+ the integration repair): the punch beat's counter reaches 9% before its hard cut ──
    # its default start and its 1.6 s count both shrink with the beat (× 1.5 / 3.5): over by 1.0 s, a third of the beat before the cut
    by = starts[2] + 1.0
    nine = texts(p.layout(by)["items"]).get("9%")
    h.check(nine and nine.get("settled"), f"scene 3 (1.5 s): the counter has not reached 9% 1.0 s in: {list(texts(p.layout(by)['items']))}")
    first3, before3, late3 = p.pixels("3:0"), p.pixels(starts[2] - 1 / 24), p.pixels("3:1.4")
    d = lambda x, y: float(np.abs(x[GROUND][..., :3].astype(np.int16) - y[GROUND][..., :3].astype(np.int16)).mean())  # noqa: E731
    h.check(d(first3, late3) < 1.0, f"hard cut: the first frame of scene 3 is not scene 3 yet (ground differs by {d(first3, late3):.1f})")
    h.check(d(before3, late3) > 10, f"hard cut: the frame before scene 3 already looks like it (ground differs by {d(before3, late3):.1f})")

    # ── bug 4: retro's grain holds still — except inside scene 2's accent window ──
    h.equal(p.eval("Reel.texture.info().mode"), "static", "retro's default texture mode")
    step = 1 / 12
    still = d(p.pixels("4:2.0"), p.pixels(starts[3] + 2.0 + step))  # measured: ~0.1 (retro's background drifts); ~7.6 under live grain
    h.check(still < 0.5, f"scene 4: the grain moved between two frames 1/12 s apart (ground differs by {still:.3f}) — retro is static")
    w0, w1 = p.eval("() => [Reel.timeOf(1, '@sink'), Reel.timeOf(1, '@liquid.end')]")
    mid = starts[1] + (w0 + w1) / 2
    live = d(p.pixels(mid), p.pixels(mid + step))
    h.check(live > 1.0, f"scene 2's accent window: the grain should move inside it (ground differs by {live:.2f} between frames 1/12 s apart)")
    h.near(p.eval("() => Reel.texture.amount(1, 0.1)"), 0, 1e-9, "accent amount before the window")
