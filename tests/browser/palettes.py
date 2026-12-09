"""Every style wears every palette and its text still reads: `reely style contrast` inside the selftest. Each 2D style and
genome draws tests/palettes.scene.js (a scene per mood: day warm cool night soft vivid) in one palette of palettes.json —
the palettes dealt in turn, so every palette is worn by some style — and flat wears the six palettes added with this
check; every title and label must stand 4.5 : 1 on the pixels behind it (tools/palettecheck.py, the layout QA's own
measure), and the frames must differ from the style in its own colours (a style that ignores //@palette fails here).
tests/browser/palettes_all.py (SLOW) holds the whole matrix."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

NEW = ("jewel", "editorial", "pastel", "duotone", "luxe", "mintcoral")


def run(h):
    from tools import palettecheck as C
    styles, pals = C.styles_2d(), C.palettes()
    h.check(set(NEW) <= set(pals), f"palettes.json has the six new palettes: missing {sorted(set(NEW) - set(pals))}")
    jobs = [(s, pals[(i * 5 + 2) % len(pals)]) for i, s in enumerate(styles)] + [("flat", p) for p in NEW]
    seen = {}
    for style, pal in dict.fromkeys(jobs):
        r = C.measure(h.browser, style, pal, h.tmp)
        h.check(r["texts"] >= 12, f"{style} @ {pal}: the fixture's titles and labels are measured ({r['texts']})")
        for f in r["findings"]:
            h.check(False, C.line(style, pal, f).lstrip("✗ "))
        seen[(style, pal)] = r["hash"]
    for style in ("flat", "neon", "noir", "lineart", "riso"):
        own = C.measure(h.browser, style, None, h.tmp)["hash"]
        worn = [p for (s, p), x in seen.items() if s == style and x != own]
        h.check(bool(worn), f"{style} draws other pixels under a //@palette than in its own colours")
