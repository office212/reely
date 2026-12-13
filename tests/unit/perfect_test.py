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
  lanes           the designed tension curve → mix.lanes.music rows (−6 dB at the calm, +2 at the peak, a few keys, per
                  scene); written as a new `mix` above `scenes`, into a `mix` without lanes, into `lanes` without music;
                  an authored music lane is refused; a level curve gives none; the edit is a plan item of a failing tension
  scenes array    a scene without a `say` is found by its place in the `scenes` array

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
    # ── the music lane from the tension curve ──
    times = [k * 0.5 for k in range(41)]
    designed = [0.2 + 0.8 * min(1.0, t / 14.0) if t <= 14 else 0.25 for t in times]
    rows = P.lane_keys(times, designed, [0, 6, 12, 20])
    check(rows and rows[0] == ["1:0", -6.0] and any(r[1] == 2.0 for r in rows) and all(len(r) == 3 and r[2] == "ioSine" for r in rows[1:]) and len(rows) <= P.LANE_KEYS,
          f"lanes: from −6 dB at the calm to +2 at the peak, eased: {rows}")
    check(all(r[0].split(":")[0] in ("1", "2", "3") and float(r[0].split(":")[1]) < 8 for r in rows), f"lanes: per scene, inside it: {rows}")
    check(P.lane_keys(times, [0.5] * len(times), [0, 6, 12, 20]) is None, "lanes: a level curve has nothing to follow")
    new, why = P.fix_lanes(SRC, rows)
    check(new and "    mix: { lanes: { music: [['1:0', -6]" in new and new.index("mix: {") < new.index("scenes: ["), f"lanes: a new mix above scenes ({why})")
    with_mix = SRC.replace("  Reel.video({\n", "  Reel.video({\n    mix: { music: 0.4 },\n")
    new, why = P.fix_lanes(with_mix, rows)
    check(new and "mix: { lanes: { music: [['1:0', -6]" in new and "music: 0.4 }" in new, f"lanes: into a mix without lanes ({why})")
    with_lanes = SRC.replace("  Reel.video({\n", "  Reel.video({\n    mix: { lanes: { master: [['@end-2', 0], ['@end', -3]] } },\n")
    new, why = P.fix_lanes(with_lanes, rows)
    check(new and "lanes: { music: [['1:0', -6]" in new and "master: [['@end-2', 0]" in new, f"lanes: beside another lane ({why})")
    authored = SRC.replace("  Reel.video({\n", "  Reel.video({\n    mix: { lanes: { music: [['1:0', -3]] } },\n")
    new, why = P.fix_lanes(authored, rows)
    check(new and "mix: { breathe: { add: ['music'] }, lanes: { music: [['1:0', -3]] } }" in new, f"lanes: an authored music lane is kept, the curve's laid over it ({why})")
    again, why = P.fix_lanes(new, rows)
    check(again is None and "already added" in why, f"lanes: composed once, never twice ({why})")
    both, why = P.fix_lanes(new.replace("lanes: { music:", "lanes: { master: [['1:0', 8]], music:"), rows, "master")
    check(both and "breathe: { add: ['music', 'master'] }" in both and "master: [['1:0', 8]]" in both, f"lanes: a second bus joins the list ({why})")
    for written, word in (("breathe: false, ", "not an object"), ("breathe: { add: true }, ", "already added")):
        new, why = P.fix_lanes(authored.replace("mix: { lanes:", "mix: { " + written + "lanes:"), rows)
        check(new is None and word in why, f"lanes: mix.breathe written as {written.strip()} is the author's ({why})")
    new, why = P.fix_lanes(authored.replace("mix: { lanes:", "mix: { breathe: { depth: 0.5 }, lanes:"), rows)
    check(new and "breathe: { add: ['music'], depth: 0.5 }" in new, f"lanes: an add beside the author's depth ({why})")
    commented = SRC.replace("  Reel.video({\n", "  Reel.video({\n    tension: 'pulse',\n    // the score swells once a cycle\n    mix: { lanes: { music: [['1:0', -3]] } },\n")
    new, why = P.fix_lanes(commented, rows)
    check(new and new.count("mix: {") == 1 and "breathe: { add: ['music'] }" in new, f"lanes: a mix after a comment line is still the video's mix, never a second one ({why})")
    rep = {"measures": [{"id": "tension", "pass": False, "findings": [{"kind": "lanes", "r": 0.3, "fix": {"type": "lanes", "bus": "music", "keys": rows}}]}]}
    got = P.plan(rep)
    new, why = P.apply_fix(SRC, got[0]["fix"], SAYS, [{}, {}, {}]) if got else (None, "no plan")
    check(len(got) == 1 and new and "mix: { lanes:" in new and P.describe(got[0]["fix"]).startswith("mix.lanes.music"), f"lanes: a failing tension plans the edit ({why})")
    check("r = 0.30" in P.cause({"measure": "tension", "finding": got[0]["finding"], "fix": got[0]["fix"]}), "lanes: the cause names the fit")
    # --score: past the bar until the score is there too
    from types import SimpleNamespace as NS
    check(P.reached({"pass": True, "score": 82}, NS(score=None)) and not P.reached({"pass": True, "score": 82}, NS(score=95))
          and P.reached({"pass": True, "score": 95.0}, NS(score=95)) and not P.reached({"pass": False, "score": 99}, NS(score=95)), "--score: the aim past the bar")
    # a loudness wall in a video with a curve: the whole mix moves a little with it (mix.lanes.master), beside the music's lane
    from tools import judge as J
    wall = {"id": "loudness", "pass": False, "where": [{"what": "a wall: the short-term loudness moves only 2.2 LU"}], "findings": []}
    J.wall_lanes(wall, times, designed, [0, 6, 12, 20])
    fx = wall["findings"][0]["fix"] if wall["findings"] else {}
    check(fx.get("bus") == "master" and fx["keys"][0] == ["1:0", P.MASTER_LOW] and any(r[1] == P.MASTER_HIGH for r in fx["keys"]),
          f"lanes: a loudness wall plans the master lane ({fx})")
    new, why = P.fix_lanes(P.fix_lanes(SRC, rows)[0], fx["keys"], "master")
    check(new and "music: [['1:0', -6]" in new and "master: [['1:0', -3]" in new and P.describe(fx).startswith("mix.lanes.master"), f"lanes: the master lane beside the music's ({why})")
    hole = {"id": "loudness", "pass": False, "where": [{"what": "a hole: 2.0 s more than 20 LU under"}], "findings": []}
    nocurve = dict(wall, findings=[])
    passed = dict(wall, findings=[], **{"pass": True})
    for m, d in ((hole, designed), (nocurve, None), (passed, designed)):
        J.wall_lanes(m, times, d, [0, 6, 12, 20])
        check(not m["findings"], f"lanes: no master lane without a wall or a curve ({m})")
    # the edit written and undone: `reely perfect --undo` puts the file back as it was before the lane
    with tempfile.TemporaryDirectory() as d:
        sc = Path(d) / "x.scene.js"
        sc.write_text(SRC, encoding="utf-8")
        run = P.Run(sc, Path(d) / "out", False, lambda s: None)
        new, _ = P.fix_lanes(SRC, rows)
        run.edit(SRC, new, {"fix_text": "mix.lanes.music", "measure": "tension", "because": "r 0.3", "fix": {"type": "lanes", "keys": rows}}, 1)
        check("mix: { lanes: { music:" in sc.read_text(encoding="utf-8") and run.log[0]["diff"].count("+    mix:") == 1, "lanes: written, its diff logged")
        check(P.restore(run.undo, lambda s: None) == 1 and sc.read_text(encoding="utf-8") == SRC, "lanes: --undo puts the file back")
    both = {"measures": [{"id": "loudness", "pass": False, "findings": [{"fix": {"type": "lanes", "bus": "master", "keys": rows}}]},
                         {"id": "tension", "pass": False, "findings": [{"fix": {"type": "lanes", "bus": "music", "keys": rows}}]}]}
    check([p["fix"]["bus"] for p in P.plan(both)] == ["master"], "plan: the master lane first, the music's waits a pass")
    # an edit that costs the video a required measure it passed is taken back (the loop seam under a music lane)
    m = lambda i, ok, req=True: {"id": i, "name": i, "pass": ok, "required": req}  # noqa: E731
    before = {"measures": [m("loop", True), m("loudness", False, False), m("tension", False, False)]}
    after = {"measures": [m("loop", False), m("loudness", True, False), m("tension", True, False)]}
    check(P.broken(before, after) == ["loop"] and P.broken(after, before) == [] and P.broken(None, after) == [], "broken: a required measure lost, never one gained")
    # ── a scene without a say: its place in the array ──
    nosay = SRC.replace("say: \"Water sinks.\", ", "")
    objs = P.scene_objects(nosay, [SAYS[0], None, SAYS[2]])
    check(objs[1] and nosay[objs[1][0]:objs[1][1]].startswith("{ bg: 'cool', title: 'Two'"), f"scenes array: the second element ({objs})")
    print(f"perfect_test: {'all passed' if not FAILS else f'{len(FAILS)} failed'}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
