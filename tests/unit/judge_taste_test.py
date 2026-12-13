#!/usr/bin/env python3
"""
judge_taste_test.py — stage 21's harder judge on synthetic inputs (tools/judge.py, tools/_fixes.py, tools/retention.py;
the page side is tests/browser/judge.py).

  taste       the cut rhythm (all one length earns nothing, varied lengths everything, a slope that only grows is
              halved), shot sizes (three closes in a row cost a quarter and the fix names the middle scene and a size its
              neighbours do not have), rigs (set · light · look three in a row; a 2D camera move three in a row), n/a
              under three scenes; graded into the score, not required
  realism     every scene with a person is reported per scene, with its weakest parts; a failing scene is placed
  fixes       every failed measure gets a fix: a diff for //@texture static, pace: 'tight', land:, the music lane from
              the tension curve, a title at 0 and transition intro false on the hook, a camera size and a light on a
              realistic shot, a camera move on a 2D scene; one instruction line where no edit can say it
  retention   the curve starts at 1 and never rises; a weak hook loses more in the first 3 s; a dead stretch and a silence
              are steeper where they are; a high tension holds viewers; deterministic

Run: python3 tests/unit/judge_taste_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import _fixes as F  # noqa: E402
from tools import judge as J  # noqa: E402
from tools import retention as RT  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


SRC = """//@title Taste
//@bg #000000
//@ui #ffffff
//@style realistic
//@texture live
//@fonts default
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'soft', title: 'Why?', say: 'One.', shot: { subject: 'man', set: 'room', light: 'loop', camera: { move: 'push-in', size: 'close' } } },
      { bg: 'soft', title: '', say: 'Two.', shot: { subject: 'woman', set: 'room', light: 'loop', camera: { move: 'static', size: 'close' } } },
      { bg: 'soft', title: '', say: 'Three.', shot: 'woman in the room, loop light, close, static' },
      { bg: 'soft', title: '', say: 'Four.', shot: 'lab, lab light, mist, drift', block: { type: 'figure', object: 'sun', at: '@four' } },
    ],
  });
})();
"""
SAYS = ["One.", "Two.", "Three.", "Four."]
SHOT = lambda size, light, people=True, set_="room": {"shot": True, "subjects": ["man"] if people else [], "people": [{"object": "man"}] if people else [],  # noqa: E731
                                                      "size": size, "light": light, "set": set_, "look": "natural", "move": "static", "camera": None}


def main():
    cfg = J.load_bar()["measures"]["taste"]
    check(cfg["required"] is False and cfg["weight"] > 0, f"judge.bar.json: taste is graded and not required: {cfg}")
    # ── the cut rhythm ──
    s, _, f = J.rhythm_part([4, 4, 4, 4, 4], cfg)
    check(s == 0 and f and "one length" in f[0]["advice"], f"rhythm: five equal scenes earn nothing ({s}, {f})")
    s, _, f = J.rhythm_part([5.2, 7.6, 5.1, 7.3, 7.7, 8.1, 6.8, 6.7, 7.6, 5.7, 5.2], cfg)
    check(s == 1 and not f, f"rhythm: the showcase's lengths earn everything ({s}, {f})")
    s, _, f = J.rhythm_part([3, 4, 5, 6, 7.5], cfg)
    check(abs(s - cfg["monotone"]) < 1e-9 and any(x.get("monotone") == "up" for x in f), f"rhythm: lengths that only grow are halved ({s}, {f})")
    check(J.rhythm_part([3, 4], cfg)[0] is None, "rhythm: n/a under three scenes")
    # ── runs ──
    check(J.runs_equal(["a", "a", "a", "b", None, None, None, "c", "c", "c", "c"], 3) == [(0, 3, "a"), (7, 11, "c")], f"runs: {J.runs_equal(['a', 'a', 'a', 'b', None, None, None, 'c', 'c', 'c', 'c'], 3)}")
    check(J.to_change(0, 3) == [1] and J.to_change(0, 6) == [1, 4], "runs: the second of a run, then every third, is changed")
    # ── sizes and rigs on a realistic video ──
    starts = [0, 4, 9, 13, 20]
    shots = [SHOT("close", "loop"), SHOT("close", "loop"), SHOT("close", "loop"), dict(SHOT("wide", "lab", False, "lab"), subjects=[], people=[])]
    m = J.m_taste(starts, shots, "realistic", cfg)
    sizes = [f for f in m["findings"] if f["kind"] == "size"]
    rigs = [f for f in m["findings"] if f["kind"] == "rig"]
    check(m["parts"]["sizes"] == 0.75 and len(sizes) == 1 and sizes[0]["change"] == 2 and sizes[0]["to"] == "medium", f"sizes: three closes in a row: {m['parts']}, {sizes}")
    check(m["parts"]["rigs"] == 0.75 and len(rigs) == 1 and rigs[0]["change"] == 2 and rigs[0]["to"] == "rembrandt" and rigs[0]["value"] == "room · loop · natural", f"rigs: one rig three times: {rigs}")
    check(m["pass"] is not None and m["required"] is False and abs(m["credit"] - sum(m["parts"].values()) / 3) < 1e-3, f"taste: graded, the mean of its parts: {m['credit']} {m['parts']}")
    # a person in the middle of non-person scenes breaks no rule; three different lights pass
    shots2 = [SHOT("close", "loop"), SHOT("medium", "window"), SHOT("close", "rembrandt"), SHOT("headshot", "loop")]
    m2 = J.m_taste([0, 5, 12, 16, 22], shots2, "realistic", cfg)
    check(m2["parts"] == {"rhythm": 1.0, "sizes": 1.0, "rigs": 1.0} and m2["pass"] is True, f"taste: varied sizes and rigs pass: {m2['parts']} {m2['text']}")
    # 2D: the named camera move
    moves = [{"camera": "push-in"}, {"camera": "push-in"}, {"camera": "push-in"}, {"camera": None}]
    m3 = J.m_taste([0, 4, 9, 13, 20], moves, "flat", cfg)
    mv = [f for f in m3["findings"] if f["kind"] == "move"]
    check(m3["parts"].get("rigs") == 0.75 and mv and mv[0]["change"] == 2 and mv[0]["to"] == "drift", f"2D: three push-ins in a row: {m3['parts']} {mv}")
    check(J.m_taste([0, 3, 7], [None, None], "flat", cfg)["pass"] is None, "taste: n/a under three scenes")
    # ── realism per scene ──
    rcfg = J.load_bar()["measures"]["realism"]
    frame = lambda sc, t, g, part: {"scene": sc, "t": t, "grade": g, "size": "close", "subject": "man", "text": f"man (close): {g:.0f}/100",  # noqa: E731
                                    "parts": {"lens": {"score": 1.0}, part: {"score": 0.4}}}
    rep = {"grade": 93.0, "frames": [frame(1, 2.0, 97.0, "flush"), frame(3, 11.0, 89.0, "modeling")], "scenes": [1, 3]}
    m = J.m_realism(rep, rcfg, starts)
    check([p["scene"] for p in m["scenes"]] == [1, 3] and m["scenes"][1]["weakest"] == ["modeling"] and "3 89" in m["text"], f"realism per scene: {m['scenes']} {m['text']}")
    check(m["pass"] is False and len(m["where"]) == 1 and m["where"][0]["scene"] == 3, f"realism: the failing scene is placed: {m['where']}")
    check(rcfg["frames"] == 0, "realism: every scene with a person (frames 0)")
    # ── fixes ──
    from tools import perfect as P
    ctx = {"src": SRC, "name": "taste.scene.js", "scene": "videos/taste.scene.js", "says": SAYS, "style": "realistic", "starts": starts,
           "lanes": P.lane_keys([0, 5, 10, 15], [0.2, 0.9, 0.4, 0.1], starts)}
    m = J.m_taste(starts, shots, "realistic", cfg)
    fx = F.suggest(m, ctx)
    check(fx["diff"] and "+      { bg: 'soft', title: '', say: 'Two.', shot: { subject: 'woman', set: 'room', light: 'rembrandt', camera: { move: 'static', size: 'medium' } } }," in fx["diff"],
          f"fix: the taste diff changes scene 2's size and light: {fx}")
    cost = {"id": "cost", "pass": False, "findings": [{"kind": "texture", "fix": {"type": "texture", "scene": 1}}], "where": [], "advice": "x"}
    fx = F.suggest(cost, ctx)
    check(fx["diff"] and "+//@texture static" in fx["diff"] and "-//@texture live" in fx["diff"], f"fix: cost → //@texture static: {fx}")
    dead = {"id": "deadAir", "pass": False, "findings": [{"kind": "tail", "scene": 2, "from": 6, "to": 9, "seconds": 3.0}, {"kind": "gap", "scene": 3, "from": 10, "to": 11.5, "seconds": 1.5, "after": "Three."}], "where": []}
    fx = F.suggest(dead, ctx)
    check(fx["diff"] and "pace: 'tight', say: 'Two.'" in fx["diff"] and "re-record scene 3" in fx["text"], f"fix: dead air → pace on the tail, an instruction for the gap: {fx}")
    sync = {"id": "sync", "pass": False, "where": [], "findings": [{"fix": {"type": "land", "scene": 4, "block": 1, "at": "@four", "blockType": "figure"}}]}
    fx = F.suggest(sync, ctx)
    check(fx["diff"] and "land: '@four'" in fx["diff"], f"fix: sync → land: {fx}")
    ten = {"id": "tension", "pass": False, "where": [], "findings": [{"kind": "lanes", "fix": {"type": "lanes", "bus": "music", "keys": ctx["lanes"]}}]}
    fx = F.suggest(ten, ctx)
    check(fx["diff"] and "+    mix: { lanes: { music: [['1:0', -5], ['2:1', 2, 'ioSine']" in fx["diff"] and "ioSine" in fx["diff"], f"fix: tension → the music lane: {fx}")
    hook = {"id": "hook", "pass": False, "where": [], "findings": [{"check": "frame 0", "pass": False}, {"check": "title", "pass": False}, {"check": "first word", "pass": True}]}
    fx = F.suggest(hook, ctx)
    check(fx["diff"] and "transition: { intro: false }, say: 'One.'" in fx["diff"] and "title: { text: 'Why?', at: 0 }" in fx["diff"], f"fix: the hook → intro: false and the title at 0: {fx}")
    # a still opening: no camera on scene 1 → the push-in edit; a move it already writes → the ease, never "add a push-in"
    still = {"id": "hook", "pass": False, "where": [], "findings": [{"check": "change", "pass": False}, {"check": "still", "pass": False}]}
    two = "//@title X\n//@bg #000000\n//@ui #ffffff\n//@style flat\n//@fonts default\n(function () {\n  Reel.video({\n    scenes: [\n      { bg: 'day', title: 'A', say: 'One.', camera: 'push-in', block: { type: 'figure', object: 'sun' } },\n      { bg: 'day', title: 'B', say: 'Two.', block: { type: 'figure', object: 'sun' } },\n    ],\n  });\n})();\n"
    fx = F.suggest(still, dict(ctx, src=two, says=["One.", "Two."], style="flat"))
    check("outCubic" in fx["text"] and not fx["diff"], f"fix: a still hook whose scene 1 already moves → an ease that starts at speed: {fx}")
    fx = F.suggest(still, dict(ctx, src=two.replace(" camera: 'push-in',", ""), says=["One.", "Two."], style="flat"))
    check(fx["diff"] and "camera: 'push-in'" in fx["diff"], f"fix: a still hook without a camera → camera: 'push-in': {fx}")
    lay = {"id": "layout", "pass": False, "where": [{"scene": 2, "t": 5, "local": 1, "what": "the label overflows"}], "findings": []}
    fx = F.suggest(lay, ctx)
    check(fx["diff"] is None and "reely check" in fx["text"] and "overflows" in fx["text"], f"fix: layout → an instruction line: {fx}")
    flat = dict(ctx, src=SRC.replace("//@style realistic", "//@style flat"), style="flat")
    fx = F.suggest(J.m_taste([0, 4, 9, 13, 20], moves, "flat", cfg), dict(flat, src=flat["src"].replace("say: 'Two.'", "camera: 'push-in', say: 'Two.'")))
    check(fx["diff"] and "camera: 'drift', say: 'Two.'" in fx["diff"], f"fix: 2D taste → another camera move: {fx}")
    ms = [cost, dead, {"id": "loop", "pass": False, "where": [], "findings": []}, {"id": "rewind", "pass": True}]
    F.attach(ms, ctx)
    check(all(m.get("fix", {}).get("text") for m in ms if m["pass"] is False) and "fix" not in ms[3], "attach: every failed measure, and only those, carries a fix")
    # ── retention ──
    D = 30.0
    starts = [0, 8, 16, 24, 30]
    moving = [2.0] * 30
    good = RT.model(D, starts, moving, 1.0)
    weak = RT.model(D, starts, moving, 0.0)
    check(good["r"][0] == 1.0 and all(b <= a + 1e-12 for a, b in zip(good["r"], good["r"][1:])) and len(good["t"]) == len(good["r"]) == 31, "retention: from 1, never rising, a point a second")
    check(weak["at3"] < good["at3"] - 0.05 and 0.8 < good["at3"] < 0.97, f"retention: a weak hook loses more by 3 s ({weak['at3']} vs {good['at3']})")
    dead = RT.model(D, starts, moving[:10] + [0.0] * 4 + moving[14:], 1.0)
    check(dead["hazard"][11] > good["hazard"][11] and dead["drops"][0]["why"] == "still" and 10 <= dead["drops"][0]["t"] <= 13, f"retention: a dead stretch is steeper where it is: {dead['drops']}")
    quiet = RT.model(D, starts, moving, 1.0, gaps=[(17.0, 19.0)])
    check(quiet["hazard"][17] > good["hazard"][17] and quiet["end"] < good["end"], "retention: a silence in the voice costs viewers there")
    tense = RT.model(D, starts, moving, 1.0, tension=[0.9] * 30)
    check(tense["end"] > good["end"], "retention: a high tension holds viewers")
    check(RT.model(D, starts, moving, 0.7) == RT.model(D, starts, moving, 0.7), "retention: deterministic")
    long = RT.model(40.0, [0, 40], [2.0] * 40, 1.0)
    check(long["hazard"][30] > long["hazard"][5], "retention: a shot that outstays its welcome")
    check(RT.hook_strength(5, 5, 3.0) == 1.0 and RT.hook_strength(0, 5, 0.0) == 0.0, "retention: the hook's strength")
    check(abs(sum(dead["causes"].values()) - sum(dead["hazard"])) < 0.01 and list(dead["causes"])[0] == "drift" and dead["causes"]["still"] > 0
          and "lost to: drift" in RT.summary(dead), f"retention: the causes add up to the hazard, largest first: {dead['causes']}")
    check("heuristic" in RT.summary(good) and "not trained on viewer data" in RT.ABOUT, "retention: says it is a heuristic")
    print(f"judge_taste_test: {'all passed' if not FAILS else f'{len(FAILS)} failed'}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
