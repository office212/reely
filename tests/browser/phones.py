"""
Stage 13 of PROGRAM.md: lip-sync from phonemes, on real pages. tests/phones.scene.js (a flat actor) and
tests/phones_real.scene.js (a realistic face) say "Maybe five blue moons, or maybe we see three." — espeak-ng's voice,
its phonemes aligned into the manifest. On each phoneme the mouth takes its shape: the lips close on m and b, the lower
lip meets the teeth on f and v, they round on u:, spread on i:; the actor's face is drawn differently on a closed and an
open moment; the realistic rig's channels follow the same phonemes (read from the probe, without rendering the series);
and a manifest without phonemes still moves the mouth by the voice, as before.
"""

TAGS = ("cast",)  # the realistic half is a heavy realistic-character check
FACE = (420, 1100, 660, 1300)  # the actor's head at x 540, y 1390, scale 0.6


def mids(p, name):
    """Scene-local midpoints of every phoneme `name` in scene 0."""
    return [round((x["t0"] + x["t1"]) / 2 - 0.03, 3) for x in p.eval("() => Reel.scenePhones(0)") if x["p"] == name]


def run(h):
    import numpy as np
    p = h.open("tests/phones.scene.js")
    ph = p.eval("() => Reel.scenePhones(0)")
    h.check(len(ph) >= 20 and ph[0]["p"] == "m", f"the page carries the phonemes: {len(ph)}, the first {ph[0]['p'] if ph else None}")
    mouth = lambda t: p.eval("t => Reel.kinetic.mouthOf(Reel.internals.scene(0))(t)", t)  # noqa: E731
    for name, want in (("m", ("shape", "closed")), ("b", ("shape", "closed")), ("f", ("cons", "fv")), ("v", ("cons", "fv")),
                       ("u:", ("shape", "round")), ("i:", ("shape", "wide")), ("s", ("cons", "teeth"))):
        got = [mouth(t) for t in mids(p, name)]
        ok = [g for g in got if g and g.get(want[0]) == want[1]]
        h.check(got and len(ok) >= 0.75 * len(got), f"on {name!r} the mouth is {want[1]}: {[g and (g.get('shape'), g.get('cons')) for g in got]}")
    m_t, a_t = mids(p, "m")[0], next(t for t in mids(p, "aI"))
    shut, wide = p.luma(p.starts[0] + m_t), p.luma(p.starts[0] + a_t)
    x0, y0, x1, y1 = FACE
    diff = float(np.abs(shut[y0:y1, x0:x1] - wide[y0:y1, x0:x1]).mean())
    h.check(diff > 0.5, f"the actor's face is drawn differently on m and on aI: {diff:.2f}")

    # without phonemes (an older manifest) the voice's level still moves the mouth
    old = p.eval("""() => { const S = Reel.internals.scene(0), f = Reel.kinetic.mouthOf({ start: S.start, words: S.words, phones: [] });
        return [1.0, 1.4, 1.9, 2.3].map(t => f(t)); }""")
    h.check(all(v for v in old), f"without phonemes the mouth still moves by the voice: {old}")

    # the realistic face: the rig follows the same phonemes
    r = h.open("tests/phones_real.scene.js", stage3d="draft")
    r.pixels(r.starts[0] + 1.0)  # one frame, so the probe has a scene
    for name, chan in (("m", "close"), ("f", "fv"), ("u:", "round")):
        ts = mids(r, name)
        ser = r.eval("ts => Reel.real.probeSeries(ts).map(q => ((q.subjects[0].face || {}).lips || {}))", ts)
        vals = [round(f.get(chan, 0), 2) for f in ser]
        h.check(vals and sum(1 for v in vals if v > 0.45) >= 0.6 * len(vals), f"on {name!r} the face's lips {chan} is up: {vals}")
