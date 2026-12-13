#!/usr/bin/env python3
"""
scenesrc_test.py — the source edit behind `reely dev`'s editor (tools/_scenesrc.py, stage 23 of PROGRAM.md), no browser.

  lexer       strings with escapes, templates with ${…}, regular expressions, comments with brackets in them: the
              scenes array is found past all of them
  shapes      a one-line scene, a multi-line scene, a title object, a shot sentence and a shot object, blocks with
              items, a scene built by a call, a spread, two `scenes:` arrays, a file with none (draw code)
  edits       exactly the value changes (the rest of the file is byte for byte the same, its quotes kept); a missing key
              is inserted where its neighbours sit (one line or one per line, a trailing comma or not); '' takes an
              optional key out; a nested `shot.camera` is created on the first angle
  refusals    an expression, a list (keyframes, a size range), a key written twice, a narrated say, a choice outside
              its list, a number that is not one, a scene past the end — the file untouched
  vocabulary  the choices match the engine's catalog (`reely real --json`, the camera moves) and every scene file of
              the repository parses
Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
from tools import _scenesrc as S  # noqa: E402

FAILED = []


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


def refused(fn, *args, contains=""):
    try:
        fn(*args)
    except S.SourceError as e:
        return contains.lower() in str(e).lower()
    return False


def diff_lines(a, b):
    """The lines that differ (a, b) — the rest must be identical."""
    la, lb = a.split("\n"), b.split("\n")
    i = 0
    while i < min(len(la), len(lb)) and la[i] == lb[i]:
        i += 1
    j = 0
    while j < min(len(la), len(lb)) - i and la[-1 - j] == lb[-1 - j]:
        j += 1
    return la[i:len(la) - j], lb[i:len(lb) - j]


MULTI = """//@title Test
//@style flat
(function () {
  'use strict';
  const re = /scenes: \\[ {/g, tricky = `a ${ { x: '}' }.x } b`, s = "say: \\"quoted\\" }";
  /* scenes: [ { bogus } ] in a comment */
  Reel.video({
    scenes: [
      {
        bg: "day",
        title: "Why does ice *float?*",   // a comment with a { brace
        say: 'Ice is just solid water.',
        block: { type: 'figure', object: 'ice', label: 'solid water', badge: '?', at: 1.2 },
      },
      { bg: 'cool', title: { text: 'Second', at: 0 }, say: "It's light.", camera: { move: 'drift', dir: 'left' },
        blocks: [{ type: 'flow', slot: 'top', steps: [{ label: 'one' }, { label: 'two', at: 0.5 }] }, { type: 'counter', to: 38, suffix: '×' }] },
      { title: 'Third', camera: [[0, { zoom: 1 }], [2, { zoom: 1.2 }]], draw(ctx, S) { if (S.t > 1) { ctx.fillRect(0, 0, 1, 1); } } },
      { title: 'Fourth', camera: 'push-in' }
    ],
  });
})();
"""

# ── lexer and shapes ─────────────────────────────────────────────────────
rows = S.scenes(MULTI)
check(len(rows) == 4 and all(r["editable"] for r in rows), f"four editable scenes past a regex, a template and a comment: {[(r['index'], r['why']) for r in rows]}")
f0 = {f["id"]: f for f in rows[0]["fields"]}
check(f0["title"]["value"] == "Why does ice *float?*" and f0["bg"]["value"] == "day", "scene 1: title and bg read")
check(f0["block.label"]["value"] == "solid water" and f0["block.at"]["kind"] == "number", "scene 1: the block's scalar fields")
check("block.type" not in f0, "the block's type is not offered (it is what the block is)")
f1 = {f["id"]: f for f in rows[1]["fields"]}
check(f1["title"]["value"] == "Second", "a title object: its text")
check(f1["camera.move"]["value"] == "drift", "a camera object: its move")
check(f1["blocks.0.steps.1.label"]["value"] == "two" and f1["blocks.1.to"]["value"] == 38, "blocks: their items and scalars")
f2 = {f["id"]: f for f in rows[2]["fields"]}
check(not f2["camera.move"]["editable"] and "keyframes" in f2["camera.move"]["why"], "keyframes: the camera move is read-only")
f3 = {f["id"]: f for f in rows[3]["fields"]}
check(f3["camera.move"]["value"] == "push-in", "a camera string")

# ── edits: exactly the value ─────────────────────────────────────────────
new = S.set_field(MULTI, 0, "bg", "night")
check(diff_lines(MULTI, new) == (['        bg: "day",'], ['        bg: "night",']), f"bg: one value, its double quotes kept: {diff_lines(MULTI, new)}")
new = S.set_field(MULTI, 0, "title", "It's *new*")
check(diff_lines(MULTI, new)[1] == ['        title: "It\'s *new*",   // a comment with a { brace'], f"title: the comment beside it stays: {diff_lines(MULTI, new)}")
new = S.set_field(MULTI, 1, "title", 'say "hi"')
check("title: { text: 'say \"hi\"', at: 0 }" in new, "a title object: only its text, in its own quotes")
new = S.set_field(MULTI, 0, "block.at", "2.5")
check("badge: '?', at: 2.5 }" in new, "a number field takes a number")
new = S.set_field(MULTI, 1, "blocks.0.steps.1.label", "two & a half")
check("{ label: 'two & a half', at: 0.5 }" in new, "an item's label")
new = S.set_field(MULTI, 1, "camera.move", "orbit")
check("camera: { move: 'orbit', dir: 'left' }" in new, "a camera object's move")
new = S.set_field(MULTI, 3, "camera.move", "")
check("{ title: 'Fourth' }" in new, f"'' takes a camera string out: {diff_lines(MULTI, new)}")
new = S.set_field(MULTI, 3, "bg", "soft")
check("{ title: 'Fourth', camera: 'push-in', bg: 'soft' }" in new, f"a key inserted into a one-line object without a trailing comma: {diff_lines(MULTI, new)}")
new = S.set_field(MULTI, 0, "camera.move", "settle")
d = diff_lines(MULTI, new)
check(d == ([], ['        camera: "settle",']), f"a key inserted on its own line, indented like its neighbours, in their quotes: {d}")
new = S.set_field(MULTI, 2, "bg", "warm")
check("draw(ctx, S) { if (S.t > 1) { ctx.fillRect(0, 0, 1, 1); } }, bg: 'warm' }" in new, "inserted after a method")
check(S.set_field(MULTI, 0, "bg", "day") == MULTI, "the same value: the file is byte for byte the same")
again = S.set_field(S.set_field(MULTI, 0, "bg", "night"), 0, "bg", "day")
check(again == MULTI, "an edit and its undo give the file back")
new = S.set_field(MULTI, 0, "bg", "")
check('bg: "day"' not in new and diff_lines(MULTI, new)[1] == [], "'' takes the bg line out, the whole line")

# ── refusals ─────────────────────────────────────────────────────────────
check(refused(S.set_field, MULTI, 2, "camera.move", "orbit", contains="keyframes"), "keyframes refused")
check(refused(S.set_field, MULTI, 0, "bg", "purple", contains="not one of"), "a choice outside its list refused")
check(refused(S.set_field, MULTI, 0, "block.at", "soon", contains="not a number"), "a number that is not one refused")
check(refused(S.set_field, MULTI, 7, "bg", "day", contains="no scene 8"), "a scene past the end refused")
check(refused(S.set_field, MULTI, 0, "block.draw", "x", contains="no field"), "an unknown field refused")
twice = MULTI.replace("say: 'Ice is just solid water.',", "say: 'a', bg: 'warm',")
check(refused(S.set_field, twice, 0, "bg", "night", contains="written 2 times"), "a key written twice refused")
narrated = "//@narration x.narration.json\n" + MULTI
check(refused(S.set_field, narrated, 0, "say", "new words", contains="reely narrate"), "a narrated say is read-only")
check(S.set_field(MULTI, 0, "say", "New words.").count("say: 'New words.'") == 1, "an unnarrated say is written")

# ── realistic shots ──────────────────────────────────────────────────────
REAL = """//@style realistic
(function () {
  const crowd = [{ object: 'man' }];
  Reel.video({ scenes: [
    { bg: 'cool', title: 'A', say: 'a', shot: 'penguin on snow at dawn, slow push-in' },
    { bg: 'cool', title: 'B', say: 'b', shot: { subject: 'woman', set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot' } } },
    { bg: 'cool', title: 'C', say: 'c', shot: { subject: crowd, set: 'room' } },
    { bg: 'cool', title: 'D', say: 'd', shot: { subject: 'man', camera: { size: ['wide', 'medium'] } } },
  ] });
})();
"""
r = S.scenes(REAL)
fr = [{f["id"]: f for f in row["fields"]} for row in r]
check(fr[0]["shot"]["value"].startswith("penguin") and "shot.light" not in fr[0], "a shot sentence: one text field")
check(fr[1]["shot.light"]["value"] == "loop" and fr[1]["shot.camera.size"]["value"] == "headshot", "a shot object: light and size")
new = S.set_field(REAL, 1, "shot.light", "rembrandt")
check("light: 'rembrandt'" in new and diff_lines(REAL, new)[0][0].replace("loop", "rembrandt") == diff_lines(REAL, new)[1][0], "the light rig: one word")
new = S.set_field(REAL, 1, "shot.camera.angle", "3/4")
check("camera: { move: 'static', size: 'headshot', angle: '3/4' }" in new, "an angle inserted into the shot's camera")
new = S.set_field(REAL, 2, "shot.camera.angle", "profile")
check("shot: { subject: crowd, set: 'room', camera: { angle: 'profile' } }" in new, f"a shot without a camera gets one: {diff_lines(REAL, new)}")
new = S.set_field(REAL, 2, "shot.camera.lens", "85")
check("camera: { lens: 85 }" in new, "a lens is a number")
check(refused(S.set_field, REAL, 3, "shot.camera.size", "close", contains="list"), "a size range is read-only")
new = S.set_field(REAL, 1, "shot.light", "")
check("light:" not in new.split("\n")[4], "'' takes the light out (the bg mood decides again)")
check(S.set_field(REAL, 0, "shot", "penguin on ice") != REAL, "a shot sentence is written as text")

# ── whole files ──────────────────────────────────────────────────────────
check(S.scenes("Reel.video({ titles: [] });") == [], "no scenes array: no editable scene")
check(refused(S.set_field, "Reel.video({ titles: [] });", 0, "bg", "day", contains="no `scenes"), "no scenes array: refused")
two = "Reel.video({ scenes: [{ bg: 'day' }] }); Reel.video({ scenes: [{ bg: 'day' }] });"
check(refused(S.set_field, two, 0, "bg", "night", contains="2 `scenes"), "two scenes arrays: refused")
calls = "Reel.video({ scenes: [shot('man'), { bg: 'day', title: 'x' }, ...more, { bg: 'day' }] });"
rc = S.scenes(calls)
check([x["editable"] for x in rc] == [False, True, False, False], f"a call is not editable, a spread ends the numbering: {[x['editable'] for x in rc]}")
check(S.set_field(calls, 1, "bg", "night").count("'night'") == 1, "the object after a call is still scene 2")
crlf = MULTI.replace("\n", "\r\n")
check(S.set_field(crlf, 0, "bg", "warm") == crlf.replace('bg: "day"', 'bg: "warm"'), "CRLF line ends are kept")
n_files = 0
for f in sorted(list((ROOT / "videos").glob("*.scene.js")) + list((ROOT / "tests").glob("*.scene.js"))):
    if f.name.startswith("."):
        continue   # another test's temporary copy (relayout_test's .relayout-test-*), there only while that test runs
    try:
        S.scenes(f.read_text(encoding="utf-8"))
        n_files += 1
    except S.SourceError as e:
        check(False, f"{f.name} cannot be read: {e}")
check(n_files > 50, f"every scene file of the repository is read ({n_files})")
ice = (ROOT / "videos/ice.scene.js").read_text(encoding="utf-8")
check(len(S.scenes(ice)) == 10 and S.titles(ice)[0], "videos/ice.scene.js: ten scenes with titles")

# ── vocabulary against the engine ────────────────────────────────────────
try:
    out = subprocess.run([sys.executable, str(ROOT / "reely.py"), "real", "--json"], capture_output=True, text=True, cwd=str(ROOT), timeout=120)
    cat = json.loads(out.stdout)
    names = lambda key: sorted(cat[key].keys() if isinstance(cat[key], dict) else [x if isinstance(x, str) else x.get("name") for x in cat[key]])  # noqa: E731
    for key, field in (("lights", "light"), ("sets", "set"), ("looks", "look")):
        if key in cat:
            check(sorted(S.REAL[field]) == names(key), f"the {field} choices are the catalog's: {names(key)}")
        else:
            check(False, f"`reely real --json` has no '{key}' (keys: {sorted(cat)})")
    if "sizes" in cat:
        check(sorted(S.REAL["camera.size"]) == names("sizes"), f"the shot sizes are the catalog's: {names('sizes')}")
    if "moves" in cat:
        check(sorted(S.REAL["camera.move"]) == names("moves"), f"the shot camera moves are the catalog's: {names('moves')}")
except (OSError, ValueError, subprocess.SubprocessError) as e:
    check(False, f"`reely real --json`: {e}")
cam = (ROOT / "modules/camera.js").read_text(encoding="utf-8")
for m in S.CAMERA_MOVES:
    check(m == "continue" or f"'{m}'" in cam or f"{m}:" in cam or f"'{m}':" in cam, f"camera move {m} is one modules/camera.js knows")

print("✓ scenesrc_test" if not FAILED else f"✗ scenesrc_test: {len(FAILED)} failure(s)")
sys.exit(1 if FAILED else 0)
