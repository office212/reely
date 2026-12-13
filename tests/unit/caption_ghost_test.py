"""sheet.py layout_findings: a ghost caption chip — a plate on screen whose words cannot be read — is a layout error.

engine.js reports every chip it paints with `plate` (the plate's opacity as drawn), `ink` (the faintest word's contrast
on it) and `shown` (the words inside it), and the layout QA measures `contrast` on the frame's pixels inside the chip
(darkest to lightest). A plate with no word in it, words faded with the plate below 3 : 1, or a chip whose pixels span
less than 3 : 1 is found; a whole chip, a chip that travels with a moving cut, and a chip faded below half (never in
the captions-over-content check) are not.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import sheet  # noqa: E402

ZONES = {"safe": {"x": 40, "y": 200, "w": 1000, "h": 1320}, "right": {"x": 960, "y": 1000}, "frame": {"x": 0, "y": 0, "w": 1080, "h": 1920}}
bad = 0


def check(ok, msg):
    global bad
    if not ok:
        bad += 1
        print("✗", msg)


def found(items):
    L = {"scene": 1, "local": 2.0, "safe": True, "zones": ZONES, "items": items, "cut": None}
    return [(k, lv, m) for k, lv, m, _ in sheet.layout_findings(L, 2.0)]


chip = {"kind": "caption", "scene": 0, "x": 240, "y": 1390, "w": 600, "h": 110, "text": "a slow ocean of", "alpha": 1, "plate": 0.86, "ink": 4.9, "shown": 4, "contrast": 9.1}
label = {"kind": "text", "text": "mantle", "x": 300, "y": 1420, "w": 200, "h": 60, "size": 48}

check(not [f for f in found([chip]) if f[0][0] == "ghost"], f"a whole chip is not a ghost: {found([chip])}")
ghosts = {
    "no word in it": dict(chip, shown=0),
    "words faded with the plate": dict(chip, alpha=0.3, plate=0.26, ink=1.3),
    "pixels that barely differ": dict(chip, contrast=1.4),
}
for why, it in ghosts.items():
    got = [f for f in found([it]) if f[0][0] == "ghost"]
    check(len(got) == 1 and got[0][1] == "error" and "ghost" in got[0][2], f"{why}: one ghost error, got {got}")
    print("  ", got[0][2] if got else "—")
check(not [f for f in found([dict(chip, shown=0, carried=True)]) if f[0][0] == "ghost"], "a chip carried by a moving cut is the cut's")
check(not [f for f in found([dict(chip, plate=0.05, ink=1.1, alpha=0.06)]) if f[0][0] == "ghost"], "a plate at 5 % opacity is not on screen")
# a faded chip is only the ghost check's: it never counts as the captions covering a label
faded = dict(chip, alpha=0.3, plate=0.26, ink=1.3)
check(not [f for f in found([faded, label]) if f[0][0] == "caption"], "a chip faded below half does not cover a label")
check([f for f in found([chip, label]) if f[0][0] == "caption"], "a whole chip over a label still does")
# an item from an older report (no plate, ink or shown; no contrast measured) is never a ghost
check(not [f for f in found([{"kind": "caption", "x": 240, "y": 1390, "w": 600, "h": 110, "text": "words"}]) if f[0][0] == "ghost"], "a bare caption report")

print("caption ghost:", "ok" if not bad else f"{bad} failing")
sys.exit(1 if bad else 0)
