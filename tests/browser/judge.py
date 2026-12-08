"""
judge — `reely judge`'s page side on real pixels (tools/judge.py; the measures' arithmetic is tests/unit/judge_test.py).

tests/judge_dead.scene.js holds scene 2 still for its whole length (block, title and picture present, camera locked off,
retro's static grain) between two scenes that never stop moving. Drawn at the proxy's scale and measured pair by pair
with the texture held still, the motion measure must find exactly one dead stretch: in scene 2, from the end of the
cut into it to the cut out of it at 7 s. tests/texture_cost.scene.js gives the sync measure its three blocks timed
with `at: '@word'` (and how late each arrives by blocks.js's own timing), and the hook its title.
"""


def run(h):
    import record
    from tools import judge as J

    bar = J.load_bar()
    quiet = lambda s: None  # noqa: E731
    p = h.open("tests/judge_dead.scene.js")
    h.equal(tuple(p.eval(record.SCALE_JS, record.PROXY_SCALE)), (540, 960), "the stage drawn at the proxy's scale")
    n = round(p.duration * J.FPS)
    facts, diffs, loop = J.collect(p, bar, n, None, False, None, quiet)
    h.equal((len(diffs), loop), (n - 1, None), "every frame pair measured on the page (no file), no loop report")
    h.equal(p.eval("Reel.texture.forced"), None, "the measurement leaves the texture pass as it found it")
    h.equal(facts["starts"], [0, 3, 7, 10], "the scenes' starts and the end")
    m = J.m_motion(*J.samples(n, diffs), J.FPS, facts["starts"], bar["measures"]["motion"])
    h.check(m["pass"] is False and len(m["where"]) == 1, f"one dead stretch: {m['where']}")
    if m["where"]:
        w = m["where"][0]
        h.check(w["scene"] == 2 and 3.2 <= w["t"] <= 4.0 and 6.9 <= w["to"] <= 7.6, f"…in scene 2, from the end of the cut into it into the cut out of it at 7 s (retro's wipe uncovers little in its first frames): {w}")
    h.check(facts["title"] is True and facts["cuts"][0] == 0 and facts["cuts"][1] > 0.3, f"a title at the hook, no cut into scene 1 (intro: false), a cut into scene 2: {facts['cuts']}")
    # the other scenes never go still: the stillest window of scenes 1 and 3 is above the floor
    val, has = J.samples(n, diffs)
    wm = J.window_means(val, has, J.FPS)
    floor = bar["measures"]["motion"]["floor"]
    h.check(min(wm[1:72 - J.FPS]) > floor and min(wm[170:n - J.FPS]) > floor, f"scenes 1 and 3 move: stillest windows {min(wm[1:48]):.2f}, {min(wm[170:n - J.FPS]):.2f}")
    # every measure on the page's inputs: the motion measure fails, nothing that does not apply is judged
    frame0 = {"YAVG": 120, "YMIN": 0, "YMAX": 255, "YLOW": 30, "YHIGH": 220}
    ms = {x["id"]: x for x in J.measure_all(facts, diffs, n, frame0, None, {"errors": 0, "findings": [], "brokenFrames": []}, None, {}, bar)}
    h.equal({k: ms[k]["pass"] for k in ("motion", "deadAir", "loop", "tension", "sync", "layout")},
            {"motion": False, "deadAir": None, "loop": None, "tension": None, "sync": True, "layout": True}, "the verdicts")
    # stage 21: every scene's camera read for the taste measure (3, 4 and 3 s: a rhythm), a fix for the failed motion
    # measure, and the predicted-retention curve steepest in the dead stretch
    h.check(isinstance(facts.get("shots"), list) and len(facts["shots"]) == 3 and all("camera" in x for x in facts["shots"]), f"the shots: {facts.get('shots')}")
    h.check(ms["taste"]["pass"] is not None and "rhythm" in ms["taste"]["parts"], f"taste: {ms['taste']['text']}")
    J.fix_all(list(ms.values()), h.root / "tests/judge_dead.scene.js", facts, {"style": "retro"}, bar)
    fx = ms["motion"].get("fix") or {}
    h.check(fx.get("text") and "scene(s) 2" in fx["text"], f"the motion measure's fix names scene 2: {fx}")
    ret = J.predict_retention(facts, diffs, n, list(ms.values()), bar)
    h.check(ret["r"][0] == 1.0 and ret["end"] < ret["at3"] < 1.0 and any(4 <= d["t"] <= 6 and d["why"] == "still" for d in ret["drops"]),
            f"retention: steepest in the dead stretch of scene 2: {ret['drops']}")
    # no tension curve: no tension component — unless the bar's `arc` holds the video to the director's arc (its three
    # scenes' intensities), graded into the score
    arcbar = dict(bar, measures=dict(bar["measures"], tension=dict(bar["measures"]["tension"], arc=1)))
    t = next(x for x in J.measure_all(facts, diffs, n, frame0, None, {"errors": 0, "findings": [], "brokenFrames": []}, None, {}, arcbar) if x["id"] == "tension")
    h.check(t["pass"] is not None and t["curves"]["source"] == "arc" and 0 <= t["credit"] <= 1 and len(set(facts["tension"]["arc"])) > 1,
            f"tension against the director's arc (arc: 1): {t['text']} · arc levels {sorted(set(facts['tension']['arc']))}")

    # ── sync: blocks timed to a word, and when blocks.js lands them ──
    q = h.open("tests/texture_cost.scene.js")
    f2, _, _ = J.collect(q, bar, round(q.duration * J.FPS), {}, False, None, quiet)
    got = [(b["scene"], b["type"], b["at"], round(b["late"], 2)) for b in f2["sync"]]
    h.equal(got, [(1, "figure", "@sunlight", 0.85), (2, "counter", "@ten-0.3", 1.3), (3, "graph", "@blue", 0.85)], "the blocks timed to a word, and how late each arrives")
    m = J.m_sync(f2["sync"], f2["starts"], bar["measures"]["sync"])
    h.check(m["pass"] is False and [f["fix"]["type"] for f in m["findings"]] == ["land"] * 3, f"sync fails with three land fixes: {m['text']}")
    h.check(all(len(ws) > 3 for ws in f2["words"]) and abs(f2["words"][1][0][1] - (f2["starts"][1] + 0.9)) < 0.01, f"the words on the video's timeline: {f2['words'][1][:2]}")
