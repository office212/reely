"""
Pacing on real pixels (tests/pacing.scene.js): a short scene's untimed items have all landed by 55 % of it — the flow's
last step is drawn and does not change after that — a step lands on the word that names it, an item the file times
late is what tools/pacing.py warns of, and the hook's defaults: scene 1's title on frame 0, its push-in moving between
frame 0 and frame 1, its first word by 0.4 s. (tests/unit/pacing.test.js has the maths.)
"""
import json
from pathlib import Path

import numpy as np

from tools import pacing

ROOT = Path(__file__).resolve().parents[2]
STAGE = (slice(540, 1330), slice(120, 960))


def diff(a, b, zone):
    return float(np.abs(a[zone][..., :3].astype(np.int16) - b[zone][..., :3].astype(np.int16)).mean())


def run(h):
    p = h.open("tests/pacing.scene.js")
    rows = p.eval(pacing.LATE_JS)
    flow = [r for r in rows if r["scene"] == 2]
    h.check(len(flow) == 3 and all(r["share"] <= 0.55 + 1e-3 for r in flow), f"scene 2: every flow step lands by 55 % — {[(r['label'], r['share']) for r in flow]}")
    words = p.eval("() => Reel.sceneWords(1).map(w => [w.key, w.t0])")
    wind = dict(words)["wind"]
    h.near(flow[1]["lands"], wind, 0.01, "scene 2: the step “wind” lands on the word “wind”")
    # the pixels: from 55 % on, the stage holds the finished flow (the flat style's backdrop drifts a little: measured
    # under 1.5 once settled, 20+ while a step is arriving)
    dur = p.starts[2] - p.starts[1]
    a, b = p.pixels(f"2:{dur * 0.56:.3f}"), p.pixels(f"2:{dur * 0.9:.3f}")
    h.check(diff(a, b, STAGE) < 2.0, f"scene 2: the flow still changes after 56 % (stage differs by {diff(a, b, STAGE):.1f})")
    before = p.pixels(f"2:{max(0.0, flow[2]['start'] - 0.05):.3f}")
    h.check(diff(before, b, STAGE) > 2.0, "scene 2: the last step is not arriving before its time (nothing to compare: is the flow drawn?)")
    # scene 3: its last event is timed on a late word by the file — the warning
    late = pacing.findings(rows)
    h.check([(f["scene"], f["item"]) for f in late] == [(3, 3)], f"the late items warned of: {[(f['scene'], f['item'], f['share']) for f in late]}")
    h.check("land: '@word'" in late[0]["message"] if late else False, "the warning carries its fix")
    # the hook: the title is there on frame 0, the camera already moving, the first word by 0.4 s
    items = p.layout(0.0)["items"]
    h.check(any(i.get("kind") == "title" and i.get("settled", True) for i in items), "scene 1: the title is on frame 0")
    z0, z1, z2 = (p.eval("t => Reel.camera.at(t).zoom", t) for t in (0.0, 1 / 24, 2.0))
    h.check(z1 - z0 > 1e-4, f"scene 1: the push-in is moving on frame 0 (zoom {z0:.5f} → {z1:.5f})")
    h.check((z1 - z0) * 24 > (z2 - p.eval("t => Reel.camera.at(t).zoom", 2.0 - 1 / 24)) * 24, "scene 1: the push-in starts at speed and settles (outSine), not from rest")
    manifest = json.loads((ROOT / "tests" / "pacing.narration.json").read_text(encoding="utf-8"))
    h.check(manifest["scenes"][0]["words"][0][1] <= 0.4, f"scene 1: the first word at {manifest['scenes'][0]['words'][0][1]} s (by 0.4)")
