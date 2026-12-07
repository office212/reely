"""
Stage 8 of PROGRAM.md on tests/coverage.scene.js: the realistic camera's grammar (styles/_grammar.js). A two-shot of a
pair, then a single of each: a single looks just off the lens toward the side its partner stood on and the camera turns a
little to that side (the eyeline match; the 180° rule keeps the pair's screen sides); a moving shot of a person carries an
operator's hands (a breath, a sway, a roll — small and never periodic), a static one none, a handheld move the most; a
say with a *starred* word opens on the distance or the foreground and racks onto the person as the word is said.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "tools"))
import realism  # noqa: E402

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def run(h):
    p = h.open("tests/coverage.scene.js")
    S = list(p.starts)
    got, ser = {}, {}
    for i in range(4):
        p.pixels(S[i] + 1.6)
        got[i] = p.eval("() => Reel.real.probe()")
        ser[i] = p.eval("() => Reel.real.probeSeries(Array.from({ length: 40 }, (_, k) => k * 0.5))")  # 20 s, as the grade's series

    # 1 · the two-shot sets the screen sides: the man (laid out first) screen left, the woman right
    cv = got[0]["coverage"]
    h.check(cv and cv["screen"] == {"man": -1, "woman": 1}, f"the two-shot: the man screen left, the woman right: {cv}")
    mx = [s["box"]["x"] + s["box"]["w"] / 2 for s in got[0]["subjects"]]
    h.check(mx[0] < mx[1], f"…and so they stand on screen: centres {mx}")

    # 2 · the singles: the woman looks toward screen left (where the man stood), the camera turned that way; the man right
    for i, who, side in ((1, "woman", -1), (2, "man", 1), (3, "woman", -1)):
        c = got[i]["coverage"]
        h.check(c and c["eyeline"] == side and c["partner"] == ("man" if who == "woman" else "woman"), f"the {who}'s single: eyeline {side}: {c}")
        h.check(abs(got[i]["camera"]["angle"] - 18 * side) < 1e-6, f"the {who}'s single: the camera turned 18° toward the partner: {got[i]['camera']['angle']}")
        eyes = got[i]["subjects"][0]["eyes"]
        h.check(len(eyes) == 2, f"the {who}'s single: two eyes")
        dx = np.mean([e["dir"][0] for e in eyes])
        h.check(dx * side > 0.05, f"the {who} looks toward screen {'left' if side < 0 else 'right'}: eye dir x {dx:+.3f}")

    # 3 · the operator: a push-in and a drift of a person carry the subtle hold; static none; handheld the most
    hh = [got[i]["camera"]["handheld"] for i in range(4)]
    h.check(hh == [0.25, 0.25, 0, 0.6], f"the operator's hands per shot: {hh}")
    for i in (0, 1, 3):
        roll = [x["camera"]["roll"] for x in ser[i]]
        pan = [x["camera"]["pan"] for x in ser[i]]
        h.check(0.01 < max(map(abs, roll)) < 1.0 and np.std(roll) > 0.003, f"scene {i + 1}: the frame rolls a little, and lives: {roll}")
        h.check(max(map(abs, pan)) < 0.8, f"scene {i + 1}: the pan stays under a degree: {pan}")
    h.check(all(x["camera"]["roll"] == 0 and x["camera"]["pan"] == 0 for x in ser[2]), "the static shot is locked off")
    r = realism.p_operator(ser[1])
    h.check(r is not None and r["score"] >= 0.99, f"the realism part operator on the drift: {None if r is None else r['text']}")
    h.check(realism.p_operator(ser[2]) is None, "the realism part operator leaves a static shot alone")

    # 4 · the key word: scene 1's *street* — the lens opens on the foreground (the street's pillar) and racks to the people
    kw = got[0]["keyWord"]
    h.check(kw and kw["word"] == "street" and kw["at"] > 0.7, f"scene 1's key word: {kw}")
    early = p.eval("() => Reel.real.probeSeries([0.1])[0]")
    p.pixels(S[0] + kw["at"] + 0.8)
    late = p.eval("() => Reel.real.probe()")
    eye = min(e["dist"] for s in late["subjects"] for e in s["eyes"])
    h.check(abs(late["focus"] - eye) / eye < 0.15, f"after the word the lens is on the people: focus {late['focus']:.2f} m, the near eye {eye:.2f} m")
    h.check(abs(early["focus"] - eye) / eye > 0.3, f"before it, elsewhere: focus {early['focus']:.2f} m")
    h.check(got[1]["keyWord"] is None, "a say without a star: no opening rack")
