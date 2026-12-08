"""
modules/fx.js on tests/fx.scene.js: particles, liquid and light are pure functions of time in the page — a frame drawn
after seeking away (forwards and back) is the same frame; the spark burst reports its 'particles' mark and grows after
'@sparks'; the beaker fills between '@pour' and its end; the title shine passes over the title (the title band changes
while it sweeps and is back as it was afterwards).
"""
import numpy as np


def run(h):
    p = h.open("tests/fx.scene.js")
    S = list(p.starts)
    at = lambda i, a: S[i] + p.eval(f"() => Reel.internals.scene({i}).at('{a}')")  # noqa: E731

    # ── any frame alone: the same pixels after seeking away, in every scene ──
    for i in range(len(S)):
        end = S[i + 1] if i + 1 < len(S) else p.duration
        t = S[i] + 0.62 * (end - S[i])
        first = p.hash(t)
        p.hash(max(0.0, t - 3.1))
        p.hash(min(p.duration - 0.05, t + 2.3))
        h.equal(p.hash(t), first, f"scene {i + 1}: the frame at {t:.2f} s again after seeking away")

    # ── a particles block reports its live extent: the spark burst opens after its word (a layer is decoration: no mark) ──
    tb = at(1, "@sparks")
    marks = lambda t: [it for it in p.layout(t)["items"] if it.get("kind") == "particles"]  # noqa: E731
    before = [m["w"] * m["h"] for m in marks(tb - 0.4)]
    after = [m["w"] * m["h"] for m in marks(tb + 0.6)]
    h.check(after and max(after) > (max(before) if before else 0) * 1.5,
            f"the spark burst's particles mark opens after '@sparks': {before} → {after}")

    # ── the beaker fills: more liquid-coloured pixels in the stage after the fill than before ──
    tp = at(4, "@pour")
    def wet(t):
        px = p.pixels(t)[540:1330, 120:960, :3].astype(int)
        r, g, b = px[..., 0], px[..., 1], px[..., 2]
        return int(((g > r + 30) & (b > r + 30) & (g > 100)).sum())  # cyan: neither the navy night nor the violet ground
    w0, w1 = wet(tp - 0.2), wet(tp + 3.0)
    h.check(w1 > max(3 * w0, w0 + 20000), f"the beaker fills after '@pour': {w0} → {w1} liquid pixels")

    # ── the title shine sweeps and leaves the title as it was ──
    ts = at(0, "@million") + 0.2
    band = lambda t: p.pixels(t)[200:520, :, :3].astype(int)  # noqa: E731
    rest_a, mid, rest_b = band(ts - 0.15), band(ts + 0.3), band(ts + 2.2)
    moving = float(np.abs(mid - rest_a).mean())
    h.check(moving > 0.3, f"the shine changes the title band while it sweeps (mean diff {moving:.2f})")
    p.close()
    # the stars twinkle behind it, so 'as it was' is judged on the title's own bright pixels
    lit_a, lit_b = (rest_a.min(axis=2) > 235).sum(), (rest_b.min(axis=2) > 235).sum()
    h.check(abs(int(lit_a) - int(lit_b)) < 0.1 * max(lit_a, 1), f"the title is back as it was after the shine: {lit_a} vs {lit_b} white pixels")
