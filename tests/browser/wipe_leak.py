"""The wipe leak: until a transition has revealed anything, the frame is the OUTGOING scene — the incoming one must not
flash up whole on the first frames of a cut. Path-built masks (retro's halftone screen, pixels, diamonds) were an empty
path at k ≈ 0, and an empty fill under 'destination-in' clears nothing in Chromium: the whole incoming scene showed for
1–3 frames before each wipe began (retro, pixel, dotmatrix, stainedglass).

A two-scene fixture: scene 1 is a full-frame green card, scene 2 a full-frame magenta one. On every frame of the cut the
share of magenta must start near 0 and never fall (a leak is a frame of magenta followed by one with almost none). Run
here: the four styles that leaked. Every 2D style's own cut, and every transition type (the engine's and the kit's) on
the pixel style, are tests/browser/wipe_leak_styles.py (--slow)."""
import numpy as np

FPS = 24
LEAKED = ("retro", "pixel", "dotmatrix", "stainedglass")
TYPES = ("wipe", "iris", "dissolve", "brush", "tear", "dots", "pixels", "blinds", "clock", "scan", "split", "diamonds")


def source(style, transition=None):
    tr = f", transition: {{ type: '{transition}', duration: 0.5 }}" if transition else ""
    return f"""//@title Wipe Leak
//@bg #000000
//@ui #ffffff
//@style {style}
//@fonts default
//@music mood=calm key=C tempo=90 arp=off sub=off
//@durations 2, 2
(function () {{
  'use strict';
  const card = c => (ctx, S) => {{ ctx.fillStyle = c; ctx.fillRect(-100, -100, S.W + 200, S.H + 200); }};
  Reel.video({{
    titles: ['', ''],
    scenes: [
      {{ bg: 'day', decor: false, draw: card('#00ff00'), transition: {{ intro: false }} }},
      {{ bg: 'day', decor: false, draw: card('#ff00ff'){tr} }},
    ],
  }});
}})();
"""


def magenta(px):
    """Share of the frame that is the incoming card: red and blue high, green low (a texture pass shifts colours a little)."""
    r, g, b = (px[..., n].astype(np.int16) for n in range(3))
    return float(((r > 150) & (b > 150) & (g < 110)).mean())


def check_cut(h, style, transition=None, strip=False):
    """Open the fixture and judge every frame of the cut into scene 2 → the magenta share per frame."""
    what = f"{style} with transition '{transition}'" if transition else f"{style} (its own cut)"
    p = h.open(h.scene(source(style, transition), f"leak_{style}_{transition or 'own'}"))
    cut, dur = p.starts[1], p.eval("Reel.internals.transitionFor(1).duration")
    shares = [magenta(p.pixels(cut + j / FPS)) for j in range(int(round(dur * FPS)) + 2)]
    seen = [round(s, 2) for s in shares]
    before = magenta(p.pixels(cut - 1 / FPS))
    h.check(before < 0.02, f"{what}: the frame before the cut already shows {before:.0%} of the incoming scene")
    h.check(shares[0] < 0.05, f"{what}: the first frame of the cut shows {shares[0]:.0%} of the incoming scene — the outgoing scene must stay until the wipe begins (per frame: {seen})")
    drops = [(j, a, b) for j, (a, b) in enumerate(zip(shares, shares[1:])) if b < a - 0.05]
    if drops:
        j, a, b = drops[0]
        h.check(False, f"{what}: the incoming scene shows, then is hidden again — frame {j} of the cut: {a:.0%} → {b:.0%} (per frame: {seen})")
    h.check(shares[-1] > 0.8, f"{what}: after the cut the incoming scene covers only {shares[-1]:.0%} of the frame")
    # the layout QA is told how far the cut has revealed the scene it judges (sheet.py measures no contrast at 0)
    cuts = [p.layout(T).get("cut") for T in (0.0, cut, cut + dur / 2, cut + dur + 0.05)]
    h.check(cuts[0] is None, f"{what}: scene 1 opens with intro: false — its first frame is no cut, but the layout says cut {cuts[0]}")
    h.check(cuts[1] == 0, f"{what}: the first frame of the cut should report cut 0 — got {cuts[1]}")
    h.check(cuts[2] is not None and 0 < cuts[2] < 1, f"{what}: half-way through the cut the layout should report 0 < cut < 1 — got {cuts[2]}")
    h.check(cuts[3] is None, f"{what}: after the cut the layout reports cut {cuts[3]}")
    if strip:
        p.strip([cut + j / FPS for j in range(-1, 4)], h.out(f"cut_{style}.png"), height=320)
    p.close()
    return shares


def run(h):
    for style in LEAKED:
        check_cut(h, style, strip=True)
