#!/usr/bin/env python3
"""
perfect_test.py — tools/perfect.py's edits on scene-file text (the loop itself is tests/browser/perfect.py, SLOW).

  scan            strings and comments are told from code; a quote inside a comment opens no string
  scene objects   every scene's object literal is found by its `say`, also with escaped quotes and a say in a comment
  //@texture      `live` becomes `static`; without the key it is added under //@style; already static: nothing
  pace            `pace: 'tight', ` goes in front of the scene's `say`; a scene that writes `tail:` or `pace:` is left alone
  land            the block's own `at:` becomes `land:` — not an item's, not a title's, not another scene's; two blocks
                  with the same anchor and type are refused
  narrate         the options that made a manifest come back (estimate, espeak, a tts command, lead / tail / grid);
                  a finished recording is refused with the reason
  plan            only failing measures' findings with a fix, once each
  renarrate       a pace edit is refused when the manifest cannot be made again (a finished recording, unreadable)

Run: python3 tests/unit/perfect_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import perfect as P  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


SRC = """//@title Test
//@bg #000000
//@ui #ffffff
//@style retro
//@texture live
//@fonts default
// a comment with a quote: don't say: 'Ice floats.' here
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: { text: 'Why does ice *float?*', at: '@ice' },
        say: 'Ice floats. It\\'s lighter.',
        block: { type: 'graph', data: [{ label: 'a', value: 1, at: '@ice' }], at: '@ice' },
      },
      { bg: 'cool', title: 'Two', say: "Water sinks.", tail: 0.4, block: { type: 'figure', object: 'drop', at: '@water' } },
      { bg: 'cool', title: 'Three', say: 'Ice and ice.', pace: 'beat', blocks: [{ type: 'figure', at: '@ice', slot: 'left' }, { type: 'figure', at: '@ice', slot: 'right' }] },
    ],
  });
})();
"""
SAYS = ["Ice floats. It's lighter.", "Water sinks.", "Ice and ice."]


def main():
    code, strings = P.scan(SRC)
    q = SRC.index("don't")
    check(not code[q] and not any(a <= q < b for a, (b, _) in strings.items()), "scan: a quote inside a comment opens no string")
    texts = [t for _, t in strings.values()]
    check("Ice floats. It's lighter." in texts, f"scan: an escaped quote inside a string: {texts[:6]}")
    objs = P.scene_objects(SRC, SAYS)
    check(all(objs) and SRC[objs[1][0]:objs[1][1]].startswith("{ bg: 'cool', title: 'Two'"), f"scene objects: {objs}")
    check(P.scene_objects(SRC, ["not said anywhere"]) == [None], "scene objects: a sentence nobody says")

    new, why = P.fix_texture(SRC)
    check(new and "//@texture static" in new and "//@texture live" not in new and new.count("\n") == SRC.count("\n"), f"texture: live → static ({why})")
    bare = SRC.replace("//@texture live\n", "")
    new, why = P.fix_texture(bare)
    check(new and new.split("\n")[4] == "//@texture static" and new.split("\n")[3] == "//@style retro", "texture: added under //@style")
    check(P.fix_texture(SRC.replace("live", "static", 1))[0] is None, "texture: already static")

    new, why = P.fix_pace(SRC, SAYS, 1)
    check(new and "pace: 'tight', say: 'Ice floats." in new and sum(1 for ln in P.diff(SRC, new, "x").splitlines() if ln.startswith("+") and not ln.startswith("+++")) == 1, f"pace: in front of the say ({why})")
    new, why = P.fix_pace(SRC, SAYS, 2)
    check(new is None and "tail" in why, f"pace: a scene that writes tail: is left alone ({why})")
    new, why = P.fix_pace(SRC, SAYS, 3)
    check(new is None and "already says pace" in why, f"pace: a scene with a pace ({why})")

    new, why = P.fix_land(SRC, SAYS, 1, "@ice", "graph")
    check(new and "}], land: '@ice' }" in new and "value: 1, at: '@ice'" in new and "text: 'Why does ice *float?*', at: '@ice'" in new, f"land: the block's own at ({why})")
    new, why = P.fix_land(SRC, SAYS, 2, "@water", "figure")
    check(new and "object: 'drop', land: '@water'" in new, f"land: scene 2 ({why})")
    new, why = P.fix_land(SRC, SAYS, 3, "@ice", "figure")
    check(new is None and "2 figure blocks" in why, f"land: two blocks with the same anchor are refused ({why})")
    new, why = P.fix_land(SRC, SAYS, 1, "@water", "graph")
    check(new is None and "no graph block" in why, f"land: an anchor the scene does not write ({why})")

    args, why = P.narrate_args({"voice": "estimate 155 wpm (no audio)", "lead": 0.9, "tail": 2.2})
    check(args == ["--estimate", "--rate", "155", "--lead", "0.9", "--tail", "2.2"], f"narrate: estimate {args}")
    args, why = P.narrate_args({"voice": "espeak-ng en-us 160 wpm", "lead": 0.9, "tail": 0.7, "grid": {"unit": "bar"}})
    check(args == ["--voice", "en-us", "--rate", "160", "--lead", "0.9", "--tail", "0.7", "--grid", "bar"], f"narrate: espeak + grid {args}")
    args, why = P.narrate_args({"voice": "custom: my-tts --text {text} --out {out}"})
    check(args == ["--tts-cmd", "my-tts --text {text} --out {out}"], f"narrate: a tts command {args}")
    args, why = P.narrate_args({"voice": "recording take3.mp3"})
    check(args is None and "--words" in why, f"narrate: a finished recording ({why})")
    check(P.stale_narration(["scene 2: its pace changed since the manifest was written (…) — run `reely narrate x.scene.js` to time it again"]), "stale: a pace change")
    check(not P.stale_narration(["scene 2: unknown key 'camra'", "scene 1: … run `reely narrate x`"]), "stale: not when something else is wrong too")

    rep = {"measures": [
        {"id": "cost", "pass": False, "findings": [{"fix": {"type": "texture", "scene": 1}}, {"fix": {"type": "texture", "scene": 2}}, {"kind": "motion"}]},
        {"id": "sync", "pass": True, "findings": [{"fix": {"type": "land", "scene": 1, "block": 1, "at": "@x", "blockType": "figure"}}]},
        {"id": "deadAir", "pass": False, "findings": [{"fix": {"type": "pace", "scene": 2}}, {"fix": {"type": "pace", "scene": 2}}]}]}
    got = [p["fix"] for p in P.plan(rep)]
    check(got == [{"type": "texture", "scene": 1}, {"type": "pace", "scene": 2}], f"plan: one texture fix serves every scene, each fix once: {got}")
    new, why = P.apply_fix(SRC, {"type": "texture", "scene": 2}, SAYS, [{}, {"texture": "live"}, {}])
    check(new is None and "own texture" in why, f"apply: a scene's own texture is the author's ({why})")
    with tempfile.TemporaryDirectory() as d:
        sc = Path(d) / "x.scene.js"
        sc.write_text(SRC.replace("//@fonts default", "//@fonts default\n//@narration x.narration.json"), encoding="utf-8")
        ok, why = P.can_renarrate(sc)
        check(not ok and "cannot be read" in why, f"renarrate: a missing manifest ({why})")
        (Path(d) / "x.narration.json").write_text(json.dumps({"voice": "recording take3.mp3"}), encoding="utf-8")
        ok, why = P.can_renarrate(sc)
        check(not ok and "finished recording" in why, f"renarrate: a finished recording cannot follow a pace edit ({why})")
        (Path(d) / "x.narration.json").write_text(json.dumps({"voice": "estimate 155 wpm (no audio)", "lead": 0.9, "tail": 0.7}), encoding="utf-8")
        check(P.can_renarrate(sc) == (True, None), "renarrate: an estimate can")
        sc.write_text(SRC, encoding="utf-8")
        check(P.can_renarrate(sc) == (True, None), "renarrate: no manifest at all (//@durations): nothing to follow")
    print(f"perfect_test: {'all passed' if not FAILS else f'{len(FAILS)} failed'}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
