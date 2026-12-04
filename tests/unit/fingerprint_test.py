#!/usr/bin/env python3
"""
fingerprint_test.py — tools/fingerprint.py's pure parts (the browser measurement is tests/browser/direct.py).

  cells      a box takes the 90 px cells it covers; a mark grazing a cell by under 15 px does not take it; off-frame: none
  print      a scene print from blocks and layout items: marks / title / actor cells, captions and block boxes ignored
  likeness   equal prints → equal; 80 % of shared cells → a warning; less → nothing; other blocks on the same cells → not equal
  compare    a video is never compared with its own entry; a baseline video's equal layout is advisory; a scene with no
             block and no mark is not judged; the closest delivered scene is named
  ledger     a missing file is an empty ledger; a malformed one names the problem; save → load is the same; --add of a known
             name replaces it in place and keeps its baseline flag; the file has no clock time in it

Run: python3 tests/unit/fingerprint_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import fingerprint as F  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


def box(x, y, w, h, kind="figure", text=None):
    return {"kind": kind, "x": x, "y": y, "w": w, "h": h, "text": text}


# ── cells ──
check(F.cells_of(box(0, 0, 90, 90)) == {"0,0"}, f"one cell: {F.cells_of(box(0, 0, 90, 90))}")
check(F.cells_of(box(0, 0, 100, 90)) == {"0,0"}, "10 px into the next cell only grazes it")
check(F.cells_of(box(0, 0, 110, 90)) == {"0,0", "1,0"}, "20 px into the next cell takes it")
check(F.cells_of(box(80, 0, 100, 40)) == {"1,0"}, "a box that grazes its first cell by 10 px starts in the next")
check(len(F.cells_of(box(85, 0, 8, 8))) == 1, "a tiny box across a cell line (both ends grazing) keeps one cell")
check(F.cells_of(box(-500, -500, 100, 100)) == set(), "off the frame: no cell")
check(F.cells_of(box(1000, 1850, 500, 500)) == {"11,20", "11,21"}, f"clipped to the frame: {F.cells_of(box(1000, 1850, 500, 500))}")
check(F.cells_of(box(10, 10, 0, 50)) == set(), "an empty box: no cell")
check(len(F.cells_of(box(120, 540, 840, 790))) == 10 * 9, f"the stage is 10 × 9 cells: {len(F.cells_of(box(120, 540, 840, 790)))}")

# ── a scene print ──
items = [box(300, 600, 480, 480), box(360, 1100, 360, 60, "text", "red"), box(200, 250, 680, 150, "title", "Why *red*"),
         box(80, 1040, 160, 350, "actor"), box(100, 1400, 880, 80, "caption", "said"), box(120, 540, 840, 790, "block")]
sp = F.scene_print(0, [{"type": "figure", "slot": "full"}], [items, items])
check(sp["scene"] == 1 and sp["blocks"] == ["figure:full"], f"scene number and blocks: {sp['scene']} {sp['blocks']}")
check(sp["title"] and sp["actor"] and len(sp["marks"]) > 20, f"marks, title and actor: {len(sp['marks'])} {sp['title']} {sp['actor']}")
check(not any(c.endswith(",15") or c.endswith(",16") for c in sp["marks"]), "the caption (y 1400) and the block box are not marks")
check(F.scene_print(0, [{"type": "flow", "slot": "box"}], [[]])["blocks"] == ["flow:box"], "a `box:` block is type:box")
blank = F.scene_print(0, [], [[box(200, 250, 680, 150, "title", "A card")]])
check(not F.judged(blank) and F.judged(sp), "a title card has nothing to compose; a figure scene does")

# ── likeness ──
same, eq = F.likeness(sp, json.loads(json.dumps(sp)))
check(eq and same == 1.0, f"a copy is equal: {same} {eq}")
moved = F.scene_print(0, [{"type": "figure", "slot": "full"}], [[box(300 + 90, 600, 480, 480), *items[1:]]])
shared, eq = F.likeness(sp, moved)
check(not eq and shared >= F.WARN, f"the figure one cell over: ≥ 80 % shared, not equal ({shared:.2f})")
other = F.scene_print(0, [{"type": "zoom", "slot": "full"}], [items])
shared, eq = F.likeness(sp, other)
check(not eq and shared == 1.0, "another block type on the same cells is not equal (but 100 % shared)")
far = F.scene_print(0, [{"type": "graph", "slot": "top"}], [[box(120, 540, 840, 300)]])
check(F.likeness(sp, far)[0] < 0.5, f"a different composition shares little: {F.likeness(sp, far)[0]:.2f}")
check(F.likeness(blank, blank) == (1.0, True), "two title cards are equal by cells (compare() does not judge them)")


def video(name, scenes, baseline=False):
    return {"name": name, "file": f"videos/{name}.scene.js", "baseline": baseline, "style": "flat", "palette": None, "mood": "calm",
            "tension": None, "loop": False, "worlds": [], "duration": 10.0, "scenes": [dict(sc, scene=k + 1) for k, sc in enumerate(scenes)]}


# ── compare ──
led = {"format": F.FORMAT, "cell": F.CELL, "videos": [video("old", [far, sp, blank], baseline=True)]}
fs = F.compare({"name": "new", "scenes": [sp]}, led)
check(len(fs) == 1 and fs[0]["level"] == "error" and fs[0]["equal"] and fs[0]["video"] == "old" and fs[0]["otherScene"] == 2,
      f"an equal layout fails and names the delivered video and scene: {fs}")
check("scene 1's layout equals scene 2 of 'old'" in fs[0]["message"] and "give the scene its own composition" in fs[0]["message"], fs[0]["message"])
fs = F.compare({"name": "new", "scenes": [moved]}, led)
check(len(fs) == 1 and fs[0]["level"] == "warning" and not fs[0]["equal"] and "shares" in fs[0]["message"], f"80 %: a warning: {fs}")
fs = F.compare({"name": "new", "scenes": [F.scene_print(0, [{"type": "graph", "slot": "bottom"}], [[box(120, 1000, 300, 300)]])]}, led)
check(fs == [], f"a new composition: no finding ({fs})")
fs = F.compare({"name": "old", "scenes": [sp]}, led)
check(fs == [], "a video is never compared with its own entry")
led2 = {"format": F.FORMAT, "cell": F.CELL, "videos": [video("a", [sp], baseline=True), video("b", [sp], baseline=True)]}
fs = F.compare({"name": "a", "scenes": [sp]}, led2)
check(len(fs) == 1 and fs[0]["level"] == "warning" and fs[0]["advisory"] and "advisory" in fs[0]["message"],
      f"two baseline videos that are equal: advisory, not an error ({fs})")
fs = F.compare({"name": "new", "scenes": [sp]}, led, baseline=True)
check(len(fs) == 1 and fs[0]["level"] == "warning" and fs[0]["advisory"], f"a video being seeded as a baseline: advisory too ({fs})")
fs = F.compare({"name": "c", "scenes": [blank]}, led)
check(fs == [], "a title card is not judged")
fs = F.compare({"name": "c", "scenes": [moved, dict(sp, scene=2)]}, {"format": F.FORMAT, "cell": F.CELL, "videos": [video("x", [moved]), video("y", [far, sp])]})
check([(f["scene"], f["video"], f["level"]) for f in fs] == [(1, "x", "error"), (2, "y", "error")], f"each scene names its own closest match: {fs}")

# ── the ledger ──
with tempfile.TemporaryDirectory() as tmp:
    p = Path(tmp) / "led.json"
    check(F.load_ledger(p)["videos"] == [], "a missing ledger is empty")
    for bad, says in (("{", "not readable as JSON"), ('{"format": "x"}', "format must be"), ('{"format": "reely-ledger/1", "cell": 60, "videos": []}', "90 px"),
                      ('{"format": "reely-ledger/1", "videos": [{"name": 1}]}', "entry 1 needs")):
        p.write_text(bad, encoding="utf-8")
        try:
            F.load_ledger(p)
            check(False, f"a malformed ledger is refused: {bad}")
        except F.LedgerError as e:
            check(says in str(e), f"the ledger error names the problem ({says}): {e}")
    p.unlink()
    led = F.load_ledger(p)
    fp = {"name": "one", "file": "videos/one.scene.js", "style": "neon", "palette": "electric", "mood": "tense", "tension": "pulse", "loop": True,
          "worlds": [], "duration": 9.5, "scenes": [sp]}
    check(F.add_entry(led, fp, baseline=True) == "added", "added")
    check(F.add_entry(led, dict(fp, name="two"), baseline=False) == "added", "a second entry")
    check(F.add_entry(led, dict(fp, style="pixel"), baseline=False) == "replaced", "the same name again: replaced")
    F.save_ledger(led, p)
    back = F.load_ledger(p)
    check(back == led, "save → load is the same ledger")
    check([v["name"] for v in back["videos"]] == ["one", "two"] and back["videos"][0]["style"] == "pixel" and back["videos"][0]["baseline"] is True,
          f"replaced in place, the baseline flag kept: {[(v['name'], v['style'], v['baseline']) for v in back['videos']]}")
    text = p.read_text(encoding="utf-8")
    check(text.endswith("\n") and "2026" not in text and '"format": "reely-ledger/1"' in text, "a stable file with no clock time")
    F.save_ledger(back, p)
    check(p.read_text(encoding="utf-8") == text, "saving the same ledger again writes the same bytes")

# ── the look times ──
check(F.look_times([0.0, 4.0, 10.0]) == [2.4, 3.3, 3.75, 7.6, 8.95, 9.75], f"looks: {F.look_times([0.0, 4.0, 10.0])}")

# ── the shipped ledger is readable and holds the seeded videos as baseline entries ──
SEEDED = {"faceid", "ice", "leaves", "penguin", "salt", "seed", "sky"}  # videos/ when the ledger was made
shipped = {v["name"]: v for v in F.load_ledger()["videos"]}
check(SEEDED <= set(shipped), f"videos/.ledger.json holds the seeded videos (missing: {sorted(SEEDED - set(shipped))})")
check(all(shipped[n]["baseline"] for n in SEEDED & set(shipped)), "the seeded videos are baseline entries")

sys.exit(1 if FAILS else 0)
