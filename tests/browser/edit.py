"""
Stage 20 of PROGRAM.md on tests/edit.scene.js: the edit inside a scene (modules/edit.js). A punch-in is a jump cut —
the camera is 1× before the word and ~1.2× on it, with no frame in between and no motion blur across it; coverage
alternates the 2D camera's angles on the phrases; an insert cuts away to its own picture while the narration and the
captions run on, and back. A frame outside every edit is the same pixels as the same video without the keys.
"""
import json
import shutil
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent.parent
FIXTURE = ROOT / "tests" / "edit.scene.js"


def stage(px):
    """The middle of the stage, away from the margins' confetti, the title and the captions."""
    return px[700:1150, 300:780, :3].astype(np.int16)


def labels(p, t):
    return [it.get("text") for it in p.layout(t)["items"] if it.get("text")]


def run(h):
    p = h.open(str(FIXTURE))
    S = list(p.starts)
    plans = p.eval("() => Array.from({ length: Reel.SCENES }, (_, i) => Reel.edit.plan(i))")
    h.check(all(plans), f"every scene has a plan: {[bool(x) for x in plans]}")
    if not all(plans):
        return

    # 1 · scene 1, punch 'auto': the starred word 'floats' gets the punch, a jump from 1× to 1.2× and back
    q = plans[0]["punches"]
    h.check(len(q) >= 1 and q[0]["word"] == "floats", f"scene 1 punches on its starred word: {q}")
    t0, t1 = S[0] + q[0]["t"], S[0] + q[0]["end"]
    z = lambda T: p.eval(f"() => Reel.camera.at({T}).zoom")  # noqa: E731
    h.near(z(t0 - 0.05), 1.0, 1e-6, "before the punch the camera is as authored")
    h.near(z(t0 + 0.02), 1.2, 1e-6, "on the word it is 1.2× closer at once (a jump, not a move)")
    h.near(z(t1 + 0.02), 1.0, 1e-6, "after the phrase it jumps back out")
    a, b, c = stage(p.pixels(t0 + 0.02)), stage(p.pixels(t0 + 0.3)), stage(p.pixels(t0 - 0.05))
    h.check(np.abs(a - c).mean() > 4, f"the punch changes the picture: {np.abs(a - c).mean():.2f}")
    # no smear across the jump: the first frame of the punch is the settled punch (the camera's blur reads no travel)
    h.check(np.abs(a - b).mean() < 1.0, f"the first frame of the punch is sharp, the same as 0.3 s later: {np.abs(a - b).mean():.2f}")

    # 2 · scene 2, coverage: shots alternate wide and medium on the phrases, the camera zooms 1.3× on the medium
    sh = plans[1]["shots"]
    h.check(len(sh) >= 3 and [s["angle"] for s in sh[:3]] == [0, 1, 0], f"scene 2 alternates its two angles: {sh}")
    man = json.loads((ROOT / "tests" / "edit.narration.json").read_text())
    starts = [w[1] - S[1] for w in man["scenes"][1]["words"]]
    for s in sh[1:]:
        h.check(any(0 < st - s["from"] <= 0.12 for st in starts), f"scene 2: the cut at {s['from']:.2f} s comes just before a word")
    mid = [S[1] + (s["from"] + s["to"]) / 2 for s in sh[:2]]
    h.near(z(mid[0]), 1.0, 1e-6, "the wide shot")
    h.near(z(mid[1]), 1.3, 1e-6, "the medium shot")

    # 3 · scene 3, the insert: the snowflake cutaway, the scene's figure away, the captions still running; a punch on 'hexagons'
    ins = plans[2]["inserts"]
    h.check(len(ins) == 1 and ins[0]["label"] == "snowflake", f"scene 3's insert: {ins}")
    mid = S[2] + (ins[0]["from"] + ins[0]["to"]) / 2
    got = labels(p, mid)
    h.check("a snowflake" in got and "water molecules" not in got, f"during the cutaway the insert's figure is on screen, not the scene's: {got}")
    h.near(z(mid), 1.0, 1e-6, "the cutaway is shot as written (no punch inside it)")
    cap = p.eval(f"() => player.layout({mid}).items.filter(x => x.kind === 'caption').length")
    h.check(cap >= 1, "the captions run on over the cutaway")
    after = S[2] + ins[0]["to"] + 0.3
    h.check("water molecules" in labels(p, after), "after it the scene is back")
    h.check([x["word"] for x in plans[2]["punches"]] == ["hexagons"], f"scene 3's written punch: {plans[2]['punches']}")

    # 4 · scene 4, a block insert: the counter, landed on the cut
    ins = plans[3]["inserts"]
    got = labels(p, S[3] + ins[0]["from"] + 0.05)
    h.check(any("9" in str(x) for x in got) and "liquid water" not in got, f"scene 4 cuts away to its counter: {got}")

    # 5 · the cuts inside scenes, on the video's timeline, and every frame deterministic
    cuts = p.eval("() => Reel.edit.cuts()")
    h.check(len(cuts) >= 8 and all(c["t"] > 0 for c in cuts), f"the edit's cuts: {cuts}")
    for T in (t0 + 0.02, mid, S[1] + sh[1]["from"] + 0.01):
        h.equal(p.hash(T), p.hash(T), f"a frame of the edit is deterministic at {T:.2f} s")

    # 6 · the same video without the keys: a frame outside every edit is the same pixels
    src = FIXTURE.read_text(encoding="utf-8")
    plain = "\n".join(line for line in src.splitlines() if not line.strip().startswith(("punch:", "coverage:", "insert:")))
    shutil.copy(ROOT / "tests" / "edit.narration.json", h.tmp / "edit.narration.json")
    q2 = h.open(str(h.scene(plain, "edit_plain")))
    for T in (S[0] + 0.8, S[2] + 1.0, S[3] + 1.0):
        h.equal(p.hash(T), q2.hash(T), f"outside the edit, {T:.2f} s is the same frame as without the keys")
    h.check(q2.eval("() => Reel.edit.plan(0)") is None, "without the keys there is no plan")
