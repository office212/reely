"""The whole contrast matrix (SLOW: ≈ 10 min): every 2D style and genome × every palette of palettes.json × the six moods
of tests/palettes.scene.js — every title and label at 4.5 : 1 or more (tools/palettecheck.py). A style in its OWN colours
is held to the floor measured when the check was written (OWN_FLOOR: the looks that predate it and must not change —
never lower a floor to pass; a style not listed is held to 4.5)."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

SLOW = True
OWN_FLOOR = {"neon": 1.37, "retro": 2.76, "chalkboard": 4.29, "stainedglass": 1.69, "noir": 3.1, "swiss": 4.32, "glass": 2.65}  # measured on main's looks


def run(h):
    from tools import palettecheck as C
    styles, pals = C.styles_2d(), C.palettes()
    out = C.run(styles, pals, browser=h.browser, say=lambda s: None)
    for key, r in out.items():
        style, _, pal = key.partition("@")
        if pal:
            for f in r["findings"]:
                h.check(False, C.line(style, pal, f).lstrip("✗ "))
        else:
            floor = OWN_FLOOR.get(style, C.MIN)
            h.check(r["lowest"] is None or r["lowest"] >= floor - 0.05, f"{style} in its own colours: lowest {r['lowest']} : 1, its floor is {floor}")
