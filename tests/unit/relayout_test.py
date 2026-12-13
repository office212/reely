#!/usr/bin/env python3
"""
relayout_test.py — tools/relayout.py's pure parts (the measured proposal is tests/browser/relayout.py).

  choose       a composition before slots, slots before a centred box, a side box last; never one that shrinks the hero
               (its largest mark) under 97 %
  candidates   a single full block gets its compositions (compose:, those that fit it) and then seven boxes (left, right, lower; left and right wider; the whole width low or high); a counter with an icon also its icon as a figure
               above the number; two stacked blocks swap slots and turn into a row; nothing but the layout keys changes
               (title, say, object, label, numbers, times stay); a scene with no block, built by code, or a `blocks`
               expression is refused with a line; every candidate of trees s10 and moon s9 is a scene file that builds
  arrangements one per scene, never the same twice in a row, the ones the ledger used least first, by role; the same
               inputs give the same answer; every arrangement builds

Run: python3 tests/unit/relayout_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import re
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import relayout as R  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


def file_with(scenes):
    return ("//@title T\n//@bg #101010\n//@ui #ffffff\n//@style flat\n//@fonts default\n//@music mood=calm\n//@durations "
            + ", ".join("4" for _ in scenes) + "\n(function () {\n  Reel.video({\n    scenes: [\n"
            + "".join(f"      {s},\n" for s in scenes) + "    ],\n  });\n})();\n")


def changed(old, new):
    """The text that differs between two versions of a file, without the layout keys and their values."""
    strip = lambda t: re.sub(r"(slot: '\w+'|side: '\w+'|compose: '[\w-]+'|box: \{[^}]*\}|blocks: \[|block: |\]|,\s*|\s+)", "", t)  # noqa: E731
    return strip(old) != strip(new)


# ── candidates ──
fig = "{ bg: 'day', title: 'A *globe*', block: { type: 'figure', object: 'globe', label: 'the pump', at: 0.4 } }"
cnt = "{ bg: 'day', title: 'Days', block: { type: 'counter', to: 29.5, decimals: 1, unit: 'days', object: 'moon', land: 2 } }"
two = "{ bg: 'day', title: 'Two', blocks: [{ type: 'figure', object: 'sun', slot: 'top' }, { type: 'flow', steps: [{ label: 'a' }, { label: 'b' }], slot: 'bottom' }] }"
src = file_with([fig, cnt, two, "{ bg: 'day', title: 'Card' }"])
cf = R.candidates(src, 0)
check([lab for lab, _ in cf[:3]] == [f"the figure composed '{c}' (compose: '{c}')" for c in ("hero-left", "hero-right", "thirds")], f"a figure: its three compositions first — {[lab for lab, _ in cf]}")
check(len(cf) == 10 and all("box: {" in new for _, new in cf[3:]), f"a figure: then seven boxes — {[lab for lab, _ in cf]}")
check("compose: 'thirds' }" in cf[2][1], "a composition is one key on the block")
check(all("'the pump'" in new and "at: 0.4" in new and "'A *globe*'" in new for _, new in cf), "the figure keeps its label, its time and the title")
cc = R.candidates(src, 1)
split = [new for lab, new in cc if "figure above the counter" in lab]
check(len(cc) == 10 and split and "compose: 'number'" in cc[0][0] and "compose: 'hero-left'" in cc[1][0], f"a counter with an icon: two compositions, the split and seven boxes — {[lab for lab, _ in cc]}")
noicon = R.candidates(file_with(["{ bg: 'day', title: 'n', block: { type: 'counter', to: 3 } }"]), 0)
check([lab for lab, _ in noicon if "compose" in lab] == ["the counter composed 'number' (compose: 'number')"], f"a counter without an icon has no icon-led composition: {[lab for lab, _ in noicon]}")
cut = R.candidates(file_with(["{ bg: 'day', title: 'n', block: { type: 'cutaway', layers: [{ label: 'a' }, { label: 'b' }] } }"]), 0)
check(cut[0][0].startswith("the cutaway mirrored") and "side: 'left'" in cut[0][1] and R.rank(cut[0][0]) == 0, f"a cutaway is first offered its mirror: {cut[0][0]}")
across = R.candidates(file_with(["{ bg: 'day', title: 'n', block: { type: 'flow', direction: 'right', steps: [{ label: 'a' }, { label: 'b' }] } }"]), 0)
check(not any("compose" in lab for lab, _ in across), "a flow across the stage is no staircase")
had = R.candidates(file_with(["{ bg: 'day', title: 'n', block: { type: 'figure', object: 'sun', compose: 'thirds' } }"]), 0)
check([lab.split("'")[1] for lab, _ in had if "compose" in lab] == ["hero-left", "hero-right"] and all(new.count("compose:") == 1 for _, new in had if "compose" in _),
      f"a composed figure is offered the others, its own key replaced: {[lab for lab, _ in had]}")
check(split and "blocks: [{ type: 'figure', object: 'moon', slot: 'top', land: 2 }, { type: 'counter', to: 29.5, decimals: 1, unit: 'days', land: 2, slot: 'bottom' }]" in split[0],
      f"the split: {split and split[0].splitlines()[10]}")
ct = R.candidates(src, 2)
check([lab.split(" (")[0] for lab, _ in ct] == ["swap the two blocks' slots", "turn the stack into a row"], f"two blocks: {[lab for lab, _ in ct]}")
check("object: 'sun', slot: 'bottom'" in ct[0][1] and "slot: 'top' }]" in ct[0][1], "swap: top ↔ bottom")
check("object: 'sun', slot: 'left'" in ct[1][1] and "slot: 'right' }]" in ct[1][1], "a row: top → left, bottom → right")
for lab, new in cf + [c for c in cc if "compose" in c[0]] + ct:
    check(not changed(src, new), f"{lab}: only layout keys change")
for bad, why in ((3, "has no block"), (7, "there is no scene 8")):
    try:
        R.candidates(src, bad)
        check(False, f"scene {bad + 1} is refused")
    except R.RelayoutError as e:
        check(why in str(e), f"scene {bad + 1}: {e}")
try:
    R.candidates(file_with(["{ title: 'x', blocks: makeBlocks() }"]), 0)
    check(False, "a blocks expression is refused")
except R.RelayoutError as e:
    check("not a list of objects" in str(e), f"a blocks expression: {e}")

# the candidates of the two delivered scenes build (build.py's validation in Node: the box, the slots, the times)
import build as builder  # noqa: E402

for scene, index in (("videos/trees.scene.js", 9), ("videos/moon.scene.js", 8)):
    path = ROOT / scene
    text = path.read_text(encoding="utf-8")
    for lab, new in R.candidates(text, index):
        tmp = path.with_name(f".relayout-test-{path.stem}")
        tmp = tmp.with_name(tmp.name + ".scene.js")
        try:
            tmp.write_text(new, encoding="utf-8")
            with tempfile.TemporaryDirectory() as out:
                builder.build(tmp, out_dir=out, name="relayout-test", quiet=True)
        except builder.BuildError as e:
            check(False, f"{scene} s{index + 1} — {lab}: does not build: {e.args[0]}")
        finally:
            tmp.unlink(missing_ok=True)

# ── choose: a composition first, then slots, a centred box, a side box last; never one that shrinks the hero ──
row = lambda label, shared, errors=(), hero=None: ({"label": label, "shared": shared, "errors": list(errors), "hero": hero}, label)  # noqa: E731
rows = [row("the comparison to the right of the stage (box: …)", 0.62), row("the comparison lower and smaller (box: …)", 0.74),
        row("the comparison to the left of the stage (box: …)", 0.55, ["a label overflows"]), row("the comparison higher and smaller (box: …)", 0.86)]
check(R.choose(rows)[1] == "the comparison lower and smaller (box: …)", f"a centred re-layout under the bar wins over a side one: {R.choose(rows)}")
check(R.choose(rows[:1])[1].startswith("the comparison to the right"), "a side re-layout when nothing centred clears the bar")
check(R.choose([row("x lower and smaller", 0.70), row("y higher and smaller", 0.69)])[1] == "x lower and smaller", "a tie of 2 points goes to the earlier edit")
check(R.choose([row("x lower and smaller", 0.9), row("y", None)]) is None, "nothing under the bar: no proposal")
comp = row("the figure composed 'thirds' (compose: 'thirds')", 0.72, hero=330000)
check(R.choose(rows + [comp], 320000)[1] == comp[1], f"a composition under the bar wins over a box: {R.choose(rows + [comp], 320000)}")
small = [row("the figure lower and smaller (box: …)", 0.5, hero=200000), row("the figure composed 'hero-left' (compose: 'hero-left')", 0.6, hero=300000)]
check(R.choose(small, 320000) is None, "a re-layout that shrinks the hero under 97 % is never taken")
check(R.choose(small, 300000)[1] == small[1][1], "a hero kept at its size passes")
check([R.rank(x) for x in ("a (compose: 'x')", "swap the two blocks' slots", "the figure lower and smaller (box: …)", "the figure to the left of the stage (box: …)")] == [0, 1, 2, 3], "the ranks")

# ── arrangements ──
led = {"videos": [{"name": "a", "scenes": [{"scene": k + 1, "blocks": ["figure:full"]} for k in range(8)] + [{"scene": 9, "blocks": ["flow:full"]}]}]}
A = R.arrangements(10, led)
check(len(A) == 10 and all(A[k][0] != A[k + 1][0] for k in range(9)), f"one per scene, never the same twice in a row: {[a[0] for a in A]}")
check(("figure:full",) not in [a[0] for a in A[:8]], f"the ledger's most used arrangement comes last: {[a[0] for a in A]}")
check(R.arrangements(10, led) == A, "deterministic")
roles = ["hook", "curiosity", "explain-what", "explain-how", "turn", "payoff", "closer"]
B = R.arrangements(7, led, roles)
check(B[0][0] == ("figure:box",) and "at: 0" in B[0][1], f"the hook: a question there on the first frame, not the ledger's template: {B[0]}")
check("counter" in B[4][1], f"the turn: a number — {B[4]}")
check(R.role_of("explain-detail-2") == "middle" and R.role_of("turn") == "turn", "beat ids map to roles")
with tempfile.TemporaryDirectory() as out:
    scenes = ["{ bg: 'day', title: 'x', " + text + " }" for _, text, _ in R.ARRANGEMENTS]
    p = Path(out) / "arr.scene.js"
    p.write_text(file_with(scenes), encoding="utf-8")
    try:
        builder.build(p, out_dir=out, name="arr", quiet=True)
    except builder.BuildError as e:
        check(False, f"every arrangement builds: {e.args[0]}")

sys.exit(1 if FAILS else 0)
