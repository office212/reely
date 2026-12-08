"""No two styles look alike: `reely style distance --check` inside the selftest. Every 2D style and genome draws
tests/variety.scene.js; its perceptual signature (tools/stylediff.py) comes from tests/variety.signatures.json while its
style file is unchanged, so only a new or edited style is drawn here (a few seconds each) — a style added to styles/ is in
the check by itself. Every pair must be at least stylediff.BAR apart, and the probe — flat with its coral repainted blue,
the near-duplicate a copied style file would be — must land under the bar (it is the same look)."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def run(h):
    from tools import stylediff as D
    labels = D.all_styles()
    probes = list(D.PROBES)
    every = list(dict.fromkeys(labels + probes + [D.probe_base(p) for p in probes]))
    sigs, drawn = D.measure(every, opener=lambda lab: D.shoot(h.browser, lab, h.tmp), say=lambda s: None)
    h.check(set(sigs) == set(every), f"a signature for every style: missing {sorted(set(every) - set(sigs))}")
    L, M, G = D.matrix({k: sigs[k] for k in every})
    fails, notes = D.check(L, M, G, D.BAR, probes)
    for f in fails:
        h.check(False, f.lstrip("✗ "))
    h.check(any(n.startswith("✓") for n in notes), f"the near-duplicate probe is caught: {notes}")
    stale = [lab for lab in drawn if lab in labels]
    if stale:  # not a failure: the check drew them; the committed cache is refreshed with `reely style distance --update`
        print(f"  variety: drawn now (not in tests/variety.signatures.json): {', '.join(stale)}")
    closest = D.pairs(*D.matrix({k: sigs[k] for k in labels})[:2])[0]
    h.check(closest[0] >= D.BAR, f"the closest two styles: {closest[1]} · {closest[2]} {closest[0]:.3f}")
