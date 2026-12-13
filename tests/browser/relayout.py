"""Template drift and its re-layout on real pages (tools/relayout.py, tools/fingerprint.py): videos/trees.scene.js scene 10
(a globe alone in the middle of the stage, as delivered) is ≥ 80 % like a delivered scene of another video in
videos/.ledger.json; relayout.propose measures every candidate exactly as `reely fingerprint` measures — the same frames,
the same 90 px cells — and the one it takes is under the bar with no layout error, changes only `box:` and builds. The
original file is never touched by the measurement (the candidate is written beside it under a hidden name, then removed)."""
import re
from pathlib import Path

from tools import fingerprint as F
from tools import relayout as R

ROOT = Path(__file__).resolve().parents[2]


def run(h):
    scene = ROOT / "videos" / "trees.scene.js"
    before = scene.read_bytes()
    led = F.load_ledger()
    p = R.propose(scene, 9, led, h.browser, say=lambda s: None)
    h.check(p["before"]["shared"] >= F.WARN and p["before"]["video"] != "trees",
            f"trees s10 as delivered is template drift: {p['before']}")
    h.check(p["best"] is not None and p["best"]["shared"] < F.WARN and not p["best"]["errors"],
            f"a re-layout under {F.WARN:.0%} with no layout error: {p['best']} (tried {[(t['label'][:40], t['shared'], len(t['errors'])) for t in p['tried']]})")
    if p["best"]:
        changed = [ln for ln in p["diff"].splitlines() if ln[:1] in "+-" and not ln.startswith(("+++", "---"))]
        h.check(len(changed) == 2 and "box: {" in changed[1] and re.sub(r", box: \{[^}]*\}", "", changed[1][1:]) == changed[0][1:],
                f"the diff adds a box and nothing else: {changed}")
        h.check(p["best"]["shared"] <= p["before"]["shared"] - 0.1, f"the likeness drops by 10 points or more: {p['before']['shared']} → {p['best']['shared']}")
    h.check(scene.read_bytes() == before and not list(scene.parent.glob(".relayout-*")), "the delivered file is untouched and no candidate is left beside it")
