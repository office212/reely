#!/usr/bin/env python3
"""
judge_test.py — tools/judge.py's measures on synthetic inputs (the browser side is tests/browser/judge.py).

  bar            judge.bar.json loads; an unknown measure says did-you-mean; a negative threshold is refused
  window means   cumulative-sum windows agree with a plain mean; unmeasured frames are left out
  motion         a still stretch from 3 s to 7 s is one dead stretch in scene 2, with its times; a held ending is not
  dead air       a 2 s tail is found (with the pace fix), a 0.7 s tail is not, the last scene may hold endHold, a lead
                 counts from the end of the cut, a pause between words is a gap
  hook           a flat frame 0, a still opening, no title, a late first word each fail their check; a good opening is 5/5
  cost           a texture boil carries the //@texture fix; a projection over budget fails; no estimate is n/a
  loudness       a constant level is a wall; a 2 s drop of 40 LU is a hole, with its time; a lively arc passes
  layout · loop · tension · sync   their verdicts and where; a block 0.85 s late carries the land fix; an item landing
                 after 70 % of its scene is a warning under sync (tools/pacing.py), never a failure
  tension        graded: its credit rises with r from `zero` to `full`; designed is the curve, else the director's arc
                 (not a level one); the component of the score (points, the score without it, how far it moved it)
  verdict        a failed required measure fails the bar whatever the score; n/a measures are left out of the score;
                 a graded measure earns its credit's share of its weight
  the file       qa.frame_stats' YDIF on a synthesized mp4 (1 s moving, 1 s still) and qa.loudness_curve on a
                 synthesized tone with a gap — the two measurements judge reads off the proxy

Run: python3 tests/unit/judge_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import judge as J  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


def raises(fn, text):
    try:
        fn()
    except J.JudgeError as e:
        return text in str(e), str(e)
    return False, "no error"


def main():
    bar = J.load_bar()
    cfg = bar["measures"]
    check(set(cfg) == set(J.MEASURES) and bar["score"] == 80 and cfg["motion"]["floor"] == 0.15, f"judge.bar.json: {bar['score']} {sorted(cfg)}")
    with tempfile.TemporaryDirectory() as tmp:
        bad = Path(tmp) / "bar.json"
        bad.write_text(json.dumps({"format": "reely-bar/1", "score": 80, "measures": {"motoin": {}}}))
        ok, msg = raises(lambda: J.load_bar(bad), "did you mean 'motion'")
        check(ok, f"an unknown measure: {msg}")
        bad.write_text(json.dumps({"format": "reely-bar/1", "score": 80, "measures": {"motion": {"floor": -1}}}))
        ok, msg = raises(lambda: J.load_bar(bad), "measures.motion.floor must be a number, 0 or more")
        check(ok, f"a negative threshold: {msg}")
        bad.write_text(json.dumps({"format": "reely-bar/1", "score": 80, "measures": {"motion": {}}}))
        only = J.load_bar(bad)
        check(only["measures"]["hook"]["off"] and not only["measures"]["motion"]["off"], "a bar that leaves a measure out does not judge it")

    # ── windows ──
    val, has = J.samples(10, {1: 1.0, 2: 3.0, 4: 5.0})
    wm = J.window_means(val, has, 3)
    check(abs(wm[0] - 2.0) < 1e-9 and abs(wm[2] - 4.0) < 1e-9 and np.isnan(wm[5]), f"window means: {wm}")
    check(J.runs_of([0, 1, 1, 0, 1]) == [(1, 3), (4, 5)], "runs_of")

    # ── motion ──
    fps, starts = 24, [0.0, 3.0, 7.0, 10.0]
    n = 240
    d = {k: (0.0 if 72 <= k < 168 else 1.0) for k in range(1, n)}
    m = J.m_motion(*J.samples(n, d), fps, starts, cfg["motion"])
    check(m["pass"] is False and len(m["where"]) == 1, f"motion: one dead stretch expected: {m['where']}")
    w = m["where"][0] if m["where"] else {}
    check(w.get("scene") == 2 and abs(w.get("t", 0) - 3.0) < 0.05 and abs(w.get("to", 0) - 7.0) < 0.05 and abs(m["value"] - 4.0) < 0.05, f"motion: where {w}, value {m['value']}")
    d = {k: (0.0 if k >= 220 else 1.0) for k in range(1, n)}  # the last 0.8 s held: a held ending
    m = J.m_motion(*J.samples(n, d), fps, starts, cfg["motion"])
    check(m["pass"] is True, f"motion: a held ending is not a dead stretch: {m['where']}")
    d = {k: (0.0 if 72 <= k < 110 else 1.0) for k in range(1, n)}  # 1.6 s still: under the 2 s a dead stretch needs
    check(J.m_motion(*J.samples(n, d), fps, starts, cfg["motion"])["pass"] is True, "motion: a 1.6 s hold is a beat, not a dead stretch")
    # a declared hold (a `time` freeze, Reel.timewarp.holds()) is still on purpose: the 4 s stretch passes when a freeze covers it…
    d = {k: (0.0 if 72 <= k < 168 else 1.0) for k in range(1, n)}
    m = J.m_motion(*J.samples(n, d), fps, starts, cfg["motion"], [[3.0, 7.0]])
    check(m["pass"] is True and "held on purpose" in m["text"], f"motion: a `time` freeze is a declared hold: {m['text']} {m['where']}")
    # …but not when it covers only half of it: the 2 s left over are dead
    m = J.m_motion(*J.samples(n, d), fps, starts, cfg["motion"], [[3.0, 4.9]])
    check(m["pass"] is False, f"motion: a freeze over part of a dead stretch leaves the rest dead: {m['where']}")

    # a calm the tension curve designs (≤ the bar's `calm`) is a declared hold too
    tt = [0.5 * k for k in range(20)]
    des = [(0.1 if 3.0 <= x < 7.0 else 0.6) for x in tt]
    calm = J.calm_spans(tt, des, cfg["motion"]["calm"])
    check(calm == [[3.0, 7.0]], f"calm_spans: {calm}")
    check(J.calm_spans(tt, [(0.1 if x == 3.0 else 0.6) for x in tt], 0.15) == [], "calm_spans: under a second is no calm")
    check(J.calm_spans(tt, [], 0.15) == [] and J.calm_spans(tt, des, 0) == [], "calm_spans: no curve, no calm")
    m = J.m_motion(*J.samples(n, d), fps, starts, cfg["motion"], (), calm)
    check(m["pass"] is True, f"motion: a stillness the tension curve asks for is no dead stretch: {m['where']}")

    # ── dead air ──
    scenes = [{"start": 0.0, "end": 4.0, "cut": 0.8, "words": [["a", 0.9, 1.4], ["b", 1.5, 2.0]]},  # tail 2.0
              {"start": 4.0, "end": 7.0, "cut": 0.8, "words": [["c", 4.9, 5.2], ["d", 6.5, 6.3 + 0.0]]},  # a gap of 1.3 s
              {"start": 7.0, "end": 10.0, "cut": 0.8, "words": [["e", 7.9, 8.6]]}]  # the last tail 1.4 ≤ endHold 1.5
    scenes[1]["words"][1] = ["d", 6.5, 6.3]
    gaps = J.voice_gaps(scenes, cfg["deadAir"])
    kinds = [(g["kind"], g["scene"]) for g in gaps]
    check(("tail", 1) in kinds and ("gap", 2) in kinds and ("tail", 3) not in kinds and ("tail", 2) not in kinds, f"dead air: {gaps}")
    m = J.m_dead_air(scenes, [0.0, 4.0, 7.0, 10.0], cfg["deadAir"])
    fixes = [f.get("fix") for f in m["findings"]]
    check(m["pass"] is False and {"type": "pace", "scene": 1} in fixes and abs(m["value"] - 2.0) < 1e-6, f"dead air: {m['value']} {fixes}")
    m = J.m_dead_air(scenes, [0.0, 4.0, 7.0, 10.0], cfg["deadAir"], [[2.0, 4.0], [5.2, 6.0]])
    check(m["pass"] is True, f"dead air: silences covered by `time` freezes are declared: {m['where']}")
    lead = [{"start": 0.0, "end": 4.0, "cut": 0.5, "words": [["a", 2.0, 3.4]]}]
    check([g["kind"] for g in J.voice_gaps(lead, cfg["deadAir"])] == ["lead"], "dead air: a lead of 1.5 s after a 0.5 s cut is dead air")
    lead[0]["cut"] = 1.2
    check(not J.voice_gaps(lead, cfg["deadAir"]), "dead air: …and not after a 1.2 s cut")
    check(J.m_dead_air([{"start": 0, "end": 3, "cut": 0, "words": []}], [0, 3], cfg["deadAir"])["pass"] is None, "dead air: n/a without narration")

    # ── hook ──
    pic = {"YAVG": 120, "YMIN": 10, "YMAX": 240, "YLOW": 20, "YHIGH": 220}
    flat = {"YAVG": 25, "YMIN": 24, "YMAX": 27, "YLOW": 24, "YHIGH": 26}
    moving = J.samples(60, {k: 1.0 for k in range(1, 60)})
    m = J.m_hook(*moving, pic, True, 0.9, fps, cfg["hook"])
    check(m["pass"] is True and m["value"] == "5/5", f"hook: a good opening: {m['text']}")
    m = J.m_hook(*moving, flat, True, None, fps, cfg["hook"])
    check(m["pass"] is False and m["value"] == "3/4" and "intro: false" in m["advice"], f"hook: a flat frame 0 (no narration: 4 checks): {m['value']} {m['advice']}")
    still = J.samples(60, {k: (0.0 if 10 <= k < 20 else 1.0) for k in range(1, 60)})
    m = J.m_hook(*still, pic, False, 2.0, fps, cfg["hook"])
    names = {f["check"]: f["pass"] for f in m["findings"]}
    check(names == {"frame 0": True, "change": True, "still": False, "title": False, "first word": False}, f"hook: the failing checks: {names}")

    # ── cost ──
    cost = {"sizeMB": 30.0, "squeeze": 1.9, "budget": {"budgetMB": 16, "declared": True, "target": "whatsapp"},
            "findings": [{"level": "warning", "kind": "texture", "scene": 2, "message": "texture boils: 9× the bitrate for no directed motion (…) — use //@texture static"},
                         {"level": "note", "kind": "texture", "scene": 3, "message": "the price of the accent"}]}
    m = J.m_cost(cost, starts, cfg["cost"])
    check(m["pass"] is False and [f.get("fix") for f in m["findings"]] == [{"type": "texture", "scene": 2}] and m["threshold"] == 16, f"cost: {m['findings']}")
    cost.update(squeeze=0.5, findings=[], sizeMB=8.0)
    check(J.m_cost(cost, starts, cfg["cost"])["pass"] is True, "cost: fits, no warning")
    check(J.m_cost(None, starts, cfg["cost"])["pass"] is None, "cost: n/a without an estimate")
    # a platform target: the cap, not the 16 MB reference, is what the picture is held to
    plat = {"sizeMB": 40.0, "squeeze": 2.5, "videoKbps": 4300.0, "findings": [{"level": "note", "kind": "budget", "scene": None, "message": "projected 40.0 MB …"}],
            "budget": {"budgetMB": 16, "declared": False, "target": "shorts", "capKbps": 12000.0}}
    m = J.m_cost(plat, starts, cfg["cost"])
    check(m["pass"] is True and m["threshold"] == 12000.0 and "12,000 kbit/s cap of //@deliver shorts" in m["text"], f"cost: shorts holds the picture to its cap — {m['text']}")
    # an expensive stretch of motion in a scene under the cap is listed, not a failure; over the cap, or a boil, it fails
    stretch = {"level": "warning", "kind": "motion", "scene": 2, "message": "the picture changes by 9.9 levels a frame for about 1.8 s …"}
    plat.update(findings=[stretch], scenes=[{"scene": 1, "kbps": 3000.0}, {"scene": 2, "kbps": 7800.0}])
    m = J.m_cost(plat, starts, cfg["cost"])
    check(m["pass"] is True and "1 under the cap" in m["text"] and m["where"], f"cost: a motion stretch under the cap passes, listed — {m['text']}")
    plat["scenes"][1]["kbps"] = 13000.0
    check(J.m_cost(plat, starts, cfg["cost"])["pass"] is False, "cost: …a scene over the cap fails")
    plat.update(findings=[dict(stretch, kind="texture", message="texture boils: 6× the bitrate …")], scenes=[{"scene": 2, "kbps": 7800.0}])
    check(J.m_cost(plat, starts, cfg["cost"])["pass"] is False, "cost: …a boil fails under the cap too")
    plat.update(findings=[stretch], scenes=[{"scene": 2, "kbps": 7800.0}], budget=dict(plat["budget"], capKbps=None))
    check(J.m_cost(plat, starts, cfg["cost"])["pass"] is False, "cost: …and without a cap the stretch still fails")
    plat.update(findings=[], scenes=[], budget=dict(plat["budget"], capKbps=12000.0), videoKbps=14000.0)
    check(J.m_cost(plat, starts, cfg["cost"])["pass"] is False, "cost: …and fails over it")
    cost["worlds"] = [{"world": "flat", "seconds": 3.0, "kbps": 780.0, "sizeMB": 0.3, "scenes": [1]}, {"world": "pixel", "seconds": 5.0, "kbps": 2400.0, "sizeMB": 1.5, "scenes": [2, 3]}]
    m = J.m_cost(cost, starts, cfg["cost"])
    check("per world: flat 0.3 MB, pixel 1.5 MB (dearest: pixel" in m["text"] and m["worlds"] == cost["worlds"], f"cost: a living-styles video names each world's cost — {m['text']}")

    # ── loudness ──
    t = [round(0.1 * k, 1) for k in range(1, 101)]  # 10 s
    wall = {"t": t, "M": [-16.0] * 100, "S": [-16.0] * 100, "I": -16.0}
    m = J.m_loudness(wall, -16.0, 10.0, starts, cfg["loudness"])
    check(m["pass"] is False and m["value"] == 0 and "wall" in m["where"][0]["what"], f"loudness: a wall: {m['text']}")
    arc = {"t": t, "M": [-16 + 6 * np.sin(x) for x in t], "S": [-16 + 5 * np.sin(x / 2) for x in t], "I": -16.0}
    check(J.m_loudness(arc, -16.0, 10.0, starts, cfg["loudness"])["pass"] is True, "loudness: a lively arc passes")
    holed = dict(arc, M=[(-60.0 if 4.0 <= x < 6.0 else v) for x, v in zip(t, arc["M"])])
    m = J.m_loudness(holed, -16.0, 10.0, starts, cfg["loudness"])
    hole = [w for w in m["where"] if "hole" in w["what"]]
    check(m["pass"] is False and hole and abs(hole[0]["t"] - 3.9) < 0.15 and hole[0]["scene"] == 2, f"loudness: the hole and its time: {m['where']}")
    m = J.m_loudness(holed, -16.0, 10.0, starts, cfg["loudness"], [[4.0, 6.0]])
    check(not [w for w in m["where"] if "hole" in w["what"]], f"loudness: a hole a mix.mute declares is no hole: {m['where']}")
    m = J.m_loudness(dict(arc, I=-12.0), -16.0, 10.0, starts, cfg["loudness"])
    check(m["pass"] is False and "integrated" in m["where"][0]["what"], "loudness: 4 LU off the target")

    # ── rewind ──
    rc = cfg["rewind"]
    flatv, flath = J.samples(n, {k: 1.0 for k in range(1, n)})
    check(J.m_rewind(None, flatv, flath, None, (), (), starts, fps, rc)["pass"] is None, "rewind: n/a without a moment")
    mo = {"at": 5.0, "spec": "2:@x", "what": "the stop"}
    m = J.m_rewind(mo, flatv, flath, None, (), (), starts, fps, rc)
    check(m["pass"] is False and m["where"][0]["scene"] == 2, f"rewind: an unmarked moment: {m['text']}")
    pv, ph = J.samples(n, {k: (5.0 if k == 122 else 1.0) for k in range(1, n)})
    m = J.m_rewind(mo, pv, ph, None, (), (), starts, fps, rc)
    check(m["pass"] is True and "peaks" in m["text"] and "the stop" in m["text"], f"rewind: a picture peak marks it: {m['text']}")
    pv, ph = J.samples(n, {k: (5.0 if k == 200 else 1.0) for k in range(1, n)})
    check(J.m_rewind(mo, pv, ph, None, (), (), starts, fps, rc)["pass"] is False, "rewind: a peak 3 s later does not")
    swing = {"t": t, "M": [(-30.0 if 4.9 <= x <= 5.3 else -16.0) for x in t], "S": [-16.0] * 100, "I": -16.0}
    check(J.m_rewind(mo, flatv, flath, swing, (), (), starts, fps, rc)["pass"] is True, "rewind: a 14 LU swing marks it")
    check(J.m_rewind(mo, flatv, flath, None, [[5.1, 5.7]], (), starts, fps, rc)["pass"] is True, "rewind: a freeze starting there marks it")
    check(J.m_rewind(mo, flatv, flath, None, (), [[4.8, 5.2]], starts, fps, rc)["pass"] is True, "rewind: a mute starting there marks it")
    check(J.m_rewind(mo, flatv, flath, None, [[7.0, 8.0]], (), starts, fps, rc)["pass"] is False, "rewind: a freeze 2 s later does not")

    # ── layout, loop, tension, sync ──
    lay = {"errors": 1, "findings": [{"level": "error", "scene": 2, "t": 4.2, "local": 1.2, "message": "the figure label overflows"}], "brokenFrames": [], "failures": []}
    m = J.m_layout(lay, starts, cfg["layout"])
    check(m["pass"] is False and m["value"] == 1 and m["where"][0]["scene"] == 2, f"layout: {m}")
    check(J.m_layout(dict(lay, errors=0, findings=[]), starts, cfg["layout"])["pass"] is True, "layout: clean")
    check(J.m_loop(None, cfg["loop"])["pass"] is None and J.m_loop({"ok": False, "errors": ["seam: …"], "seam": {}, "step": {}}, cfg["loop"])["pass"] is False, "loop")
    times = [0.5 * k for k in range(20)]
    up = [k / 19 for k in range(20)]
    check(J.m_tension(times, up, up, starts, cfg["tension"])["pass"] is True, "tension: the same curve")
    check(J.m_tension(times, up, up[::-1], starts, cfg["tension"])["pass"] is False, "tension: the opposite curve")
    check(J.m_tension(times, None, None, starts, cfg["tension"])["pass"] is None, "tension: n/a without a curve")
    # the voice at the peak (tools/mixqa.peak_margin's report): passes from `margin` dB, n/a without a peak or a word there
    vm = {"peak": 9.2, "calm": 12.5, "mid": 10.0, "peak_p10": 4.0, "frames": {"peak": 200, "calm": 900, "mid": 400}}
    good = J.m_voice(vm, cfg["voice"])
    check(good["pass"] is True and good["value"] == 9.2 and good["threshold"] == 8.0 and not good["required"] and good["weight"] == 5, f"voice: 9.2 dB at the peak passes: {good}")
    low = J.m_voice(dict(vm, peak=3.7), cfg["voice"])
    check(low["pass"] is False and "3.7 dB" in low["text"] and low["advice"], f"voice: 3.7 dB fails: {low['text']}")
    from tools import _fixes
    fx = _fixes.suggest(low, {"src": None, "says": [], "scenes": [], "starts": [0, 1]})
    check("duckDb: 13.3" in fx["text"], f"voice: the fix names the deeper duck: {fx['text']}")
    check(J.m_voice(None, cfg["voice"])["pass"] is None and J.m_voice(dict(vm, peak=None), cfg["voice"])["pass"] is None, "voice: n/a without a peak or a word at it")
    # ── tension graded into the score: nothing at r `zero`, everything at r `full`, a line between ──
    tc = dict(cfg["tension"], zero=0.0, full=0.8, r=0.6, arc=1)
    got = [round(J.tension_credit(r, tc), 3) for r in (-0.5, 0.0, 0.4, 0.6, 0.8, 0.95)]
    check(got == [0.0, 0.0, 0.5, 0.75, 1.0, 1.0], f"tension credit along r: {got}")
    check(J.tension_credit(0.59, dict(tc, full=0.0)) == 0.0 and J.tension_credit(0.61, dict(tc, full=0.0)) == 1.0, "tension credit: full ≤ zero grades pass / fail at r")
    noisy = [u + (0.3 if k % 2 else -0.3) for k, u in enumerate(up)]
    m = J.m_tension(times, up, noisy, starts, tc, "arc")
    check(0 < m["credit"] < 1 and abs(m["credit"] - J.tension_credit(m["value"], tc)) < 1e-3 and m["curves"]["source"] == "arc"
          and "the director's arc" in m["text"] and len(m["curves"]["measured"]) == len(times), f"tension: a partial fit earns part of its weight: {m['value']} {m['credit']} {m['text']}")
    # the designed curve: the video's own, else the director's arc (when it is not level), else none
    facts = {"tension": {"active": False, "curve": [0.5] * 4, "arc": [0.74, 0.74, 0.6, 0.6]}}
    check(J.designed_curve(facts, tc) == ([0.74, 0.74, 0.6, 0.6], "arc"), "designed: the director's arc without a curve")
    check(J.designed_curve(dict(facts, tension=dict(facts["tension"], active=True, curve=[0.1, 0.9, 0.2, 0.1])), tc)[1] == "curve", "designed: the curve wins")
    check(J.designed_curve({"tension": {"active": False, "curve": [0.5] * 4, "arc": [0.5] * 4}}, tc) == (None, None), "designed: a level arc is no design")
    check(J.designed_curve(facts, dict(tc, arc=0)) == (None, None), "designed: arc 0 in the bar judges curves only")
    check(cfg["tension"]["arc"] == 0 and cfg["tension"]["weight"] == 15 and cfg["tension"]["full"] == 0.8, f"judge.bar.json: tension {cfg['tension']}")
    blocks = [{"scene": 2, "block": 1, "type": "figure", "at": "@ice", "word": "@ice", "wordT": 1.0, "arrives": 1.85, "late": 0.85},
              {"scene": 3, "block": 1, "type": "figure", "at": "@sun-0.6", "word": "@sun", "wordT": 1.0, "arrives": 1.25, "late": 0.25}]
    m = J.m_sync(blocks, starts, cfg["sync"])
    check(m["pass"] is False and m["value"] == 1 and m["findings"][0]["fix"] == {"type": "land", "scene": 2, "block": 1, "at": "@ice", "blockType": "figure"}
          and abs(m["where"][0]["t"] - 4.0) < 1e-9, f"sync: {m['findings']}")
    # a block item that lands after 70 % of its scene: a warning under sync, never a failure (tools/pacing.py)
    items = [{"scene": 2, "block": 1, "type": "flow", "item": 3, "label": "vapour flies", "lands": 5.9, "share": 0.756, "dur": 7.8, "own": True},
             {"scene": 2, "block": 1, "type": "flow", "item": 2, "label": "leaf sweats", "lands": 3.0, "share": 0.38, "dur": 7.8, "own": False}]
    m = J.m_sync([], starts, cfg["sync"], items)
    check(m["pass"] is True and m["credit"] == 1 and len(m.get("warnings") or []) == 1 and m["warnings"][0]["item"] == 3
          and "76 %" in m["warnings"][0]["what"] and "land: '@word'" in m["warnings"][0]["what"] and "after 70 %" in m["text"], f"sync: a late item warns: {m}")
    check(not J.m_sync([], starts, cfg["sync"], items[1:]).get("warnings"), "sync: an item in time does not warn")

    # ── the verdict ──
    ms = [J.result("hook", cfg["hook"], 1, 1, True, ""), J.result("loudness", cfg["loudness"], 0, 4, False, ""), J.skipped("loop", cfg["loop"], "n/a")]
    score, ok, failed = J.verdict(ms, bar)
    check(abs(score - 60.0) < 1e-6 and not ok and failed == [], f"verdict: an optional failure counts in the score only: {score} {ok} {failed}")
    ms[1] = J.result("motion", cfg["motion"], 3, 2, False, "")
    score, ok, failed = J.verdict(ms + [J.result("layout", cfg["layout"], 0, 0, True, "")] * 8, bar)
    check(score > 80 and not ok and failed == ["motion"], f"verdict: a required failure fails the bar whatever the score: {score} {ok} {failed}")
    # one headline: tension's credit is a share of its weight, and the component says how far it moved the score
    hook = J.result("hook", dict(cfg["hook"], weight=15), 1, 1, True, "")
    ten = J.m_tension(times, up, noisy, starts, dict(tc, weight=15))
    score, ok, failed = J.verdict([hook, ten], bar)
    check(abs(score - 100 * (15 + 15 * ten["credit"]) / 30) < 0.06, f"verdict: graded tension in the score: {score} (credit {ten['credit']})")
    tp = J.tension_part([hook, ten])
    check(tp["without"] == 100.0 and abs(tp["moved"] - (score - 100.0)) < 0.06 and abs(tp["of"] - 50.0) < 1e-6
          and abs(tp["points"] - 50 * ten["credit"]) < 0.06 and tp["source"] == "curve", f"the tension component: {tp}")
    check(J.tension_part([hook, J.m_tension(times, None, None, starts, tc)]) is None, "no component when tension does not apply")
    old = dict(J.result("tension", cfg["tension"], 0.4, 0.6, False, ""), credit=None)
    check(J.credit_of(old) == 0.0 and J.credit_of(dict(old, **{"pass": True})) == 1.0, "a report written before graded credit: pass is all, fail is nothing")

    # ── the file: the two measurements read off the proxy ──
    with tempfile.TemporaryDirectory() as tmp:
        mp4 = Path(tmp) / "m.mp4"
        r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=96x160:r=24:d=1", "-f", "lavfi", "-i", "color=c=gray:s=96x160:r=24:d=1",
                            "-filter_complex", "[0][1]concat=n=2:v=1", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "18", str(mp4)], capture_output=True, text=True)
        check(r.returncode == 0, f"ffmpeg could not make the test clip: {r.stderr[-300:]}")
        if r.returncode == 0:
            diffs, f0, nf, size, dur = J.file_motion(mp4)
            check(nf == 48 and size == (96, 160) and abs(dur - 2.0) < 0.05, f"file_motion: {nf} frames, {size}, {dur} s")
            moving_part = [diffs[k] for k in range(2, 24)]
            still_part = [diffs[k] for k in range(26, 48)]
            check(min(moving_part) > 0.5 and max(still_part) < 0.05, f"file_motion: YDIF moving {min(moving_part):.2f}…, still …{max(still_part):.3f}")
        wav = Path(tmp) / "a.m4a"
        r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=f=440:d=3:sample_rate=48000",
                            "-af", "volume=enable='between(t,1,2)':volume=0", "-c:a", "aac", str(wav)], capture_output=True, text=True)
        check(r.returncode == 0, f"ffmpeg could not make the test tone: {r.stderr[-300:]}")
        if r.returncode == 0:
            import qa
            c = qa.loudness_curve(wav)
            mid = [m for t_, m in zip(c["t"], c["M"]) if 1.5 <= t_ <= 2.0]
            late = [m for t_, m in zip(c["t"], c["M"]) if 2.6 <= t_ <= 2.9]
            check(len(c["t"]) >= 28 and c["I"] is not None and mid and max(mid) < -60 and late and min(late) > -30, f"loudness_curve: {len(c['t'])} readings, I {c['I']}, gap {mid[:2]}, after {late[:2]}")
    print(f"judge_test: {'all passed' if not FAILS else f'{len(FAILS)} failed'}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
