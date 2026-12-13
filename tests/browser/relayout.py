"""Template drift and its re-layout on real pages (tools/relayout.py, tools/fingerprint.py): videos/trees.scene.js scene 10
(a globe alone in the middle of the stage, as delivered) is ≥ 80 % like a delivered scene of another video in
videos/.ledger.json; `reely fingerprint --propose` (relayout.propose) measures every candidate exactly as `reely fingerprint` measures — the same frames,
the same 90 px cells — and the one it takes is a composition (`compose:`) under the bar with no layout error and the hero
kept at its size, changes only that key and builds. The
original file is never touched by the measurement (the candidate is written beside it under a hidden name, then removed)."""
import json
import re
import subprocess
import sys
from pathlib import Path

from tools import fingerprint as F

ROOT = Path(__file__).resolve().parents[2]


def run(h):
    scene = ROOT / "videos" / "trees.scene.js"
    before = scene.read_bytes()
    # measured the way a person runs it: `reely fingerprint --propose --json` in its own process and browser (sheet.launch)
    r = subprocess.run([sys.executable, str(ROOT / "reely.py"), "fingerprint", str(scene), "--propose", "--json"], cwd=ROOT, capture_output=True, text=True, timeout=900)
    h.check(r.returncode == 0, f"reely fingerprint --propose ran: {r.returncode} {r.stderr[-400:]}")
    props = {q["scene"]: q for q in json.loads(r.stdout)[0]["fingerprint"].get("proposals", [])} if r.returncode == 0 else {}
    p = props.get(10) or {"before": {"shared": 0, "video": None}, "best": None, "tried": [], "diff": None}
    h.check(p["before"]["shared"] >= F.WARN and p["before"]["video"] != "trees",
            f"trees s10 as delivered is template drift: {p['before']}")
    h.check(p["best"] is not None and p["best"]["shared"] < F.WARN and not p["best"]["errors"],
            f"a re-layout under {F.WARN:.0%} with no layout error: {p['best']} (tried {[(t['label'][:40], t['shared'], t['errors'][:1]) for t in p['tried']]})")
    if p["best"]:
        changed = [ln for ln in p["diff"].splitlines() if ln[:1] in "+-" and not ln.startswith(("+++", "---"))]
        h.check(len(changed) == 2 and ("compose: '" in changed[1] or "box: {" in changed[1]) and re.sub(r", (box: \{[^}]*\}|compose: '[\w-]+')", "", changed[1][1:]) == changed[0][1:],
                f"the diff adds a composition (or a box) and nothing else: {changed}")
        h.check("(compose: " in p["best"]["label"], f"a composition is taken first: {p['best']['label']}")
        h.check(p["best"]["hero"] >= p["before"]["hero"] * 0.97, f"the hero keeps its size: {p['before']['hero']} → {p['best']['hero']} px²")
        h.check(p["best"]["shared"] <= p["before"]["shared"] - 0.1, f"the likeness drops by 10 points or more: {p['before']['shared']} → {p['best']['shared']}")
    h.check(scene.read_bytes() == before and not list(scene.parent.glob(".relayout-*")), "the delivered file is untouched and no candidate is left beside it")
