#!/usr/bin/env python3
"""
short_beats_test.py — the Python side of short scenes: build.py (the 1.5 s floor, the short-beat warning, //@durations,
per-scene lead / tail / pace against the manifest), reely.py narrate (per-scene pace, cuts of a finished recording on its
words) and sheet.py's sample times. Plain `python3 tests/unit/short_beats_test.py`: exit code 0 is a pass, every failure
is one line starting with ✗. The engine's side is tests/unit/short_beats.test.js; the pixels tests/browser/short_beats.py.
"""
import argparse
import contextlib
import io
import json
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
import build  # noqa: E402
import reely  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")
    return ok


def equal(got, want, what):
    return check(got == want, f"{what}: got {got!r}, expected {want!r}")


HEAD = """//@title T
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
"""


def scene_file(folder, name, meta, scenes):
    path = Path(folder) / f"{name}.scene.js"
    path.write_text(HEAD + meta + "\n(function () {\n  Reel.video({ scenes: [\n    " + ",\n    ".join(scenes) + ",\n  ] });\n})();\n", encoding="utf-8")
    return path


def problems(path, out):
    """The build problems of a scene file ([] when it builds), and what the build printed."""
    buf = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf):
            build.build(path, out_dir=out)
        return [], buf.getvalue()
    except build.BuildError as e:
        return (list(e.args[0]) if isinstance(e.args[0], list) else [str(e.args[0])]), buf.getvalue()


def narrate(path, *extra):
    """Run `reely narrate <path> --estimate …` in-process; returns (manifest or None, printed text, exit code)."""
    a = argparse.Namespace(scene=str(path), estimate=True, audio=None, words=None, tts_cmd=None, voice="en-us", rate=155, lead=build.LEAD, tail=build.TAIL)
    for k, v in zip(extra[::2], extra[1::2]):
        setattr(a, k, v)
    buf, code = io.StringIO(), 0
    try:
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
            reely.cmd_narrate(a)
    except SystemExit as e:
        code = e.code
    m = Path(str(path).replace(".scene.js", ".narration.json"))
    return (json.loads(m.read_text(encoding="utf-8")) if m.is_file() else None), buf.getvalue(), code


def main():
    tmp = Path(tempfile.mkdtemp(prefix="reely-short-beats-"))
    out = tmp / "out"
    try:
        # ── the limits ──
        equal(build.SCENE_SECONDS_RANGE, (1.5, 60), "a scene lasts 1.5–60 s")
        equal((reely.MIN_SCENE, reely.MAX_SCENE), (1.5, 60), "reely narrate uses the build's limits")
        equal(build.SHORT_BEAT, 2.5, "the short-beat warning starts under 2.5 s")

        # ── the short-beat warning ──
        equal(build.short_beat_warning([8, 3.5, 2.5, 60]), None, "no warning from 2.5 s up")
        equal(build.short_beat_warning([8, 2.1, 6]), "scene 2 lasts 2.1 s — intentional short beat? fine — otherwise merge it", "one short beat")
        w = build.short_beat_warning([1.5, 1.68, 2.08, 2.62, 4.81])
        check(w and w.startswith("scenes 1, 2, 3 last 1.5, 1.68, 2.08 s") and "intentional short beats? fine — otherwise merge them" in w, f"several short beats in one line: {w!r}")
        equal(build.short_beat_warning([2.0] * 6), "every scene lasts 2 s — intentional short beats? fine — otherwise merge them", "a uniform grid of short scenes")

        # ── //@durations ──
        bad = []
        equal(build.parse_durations("2.75, 4, 3.5, 6", bad), [2.75, 4.0, 3.5, 6.0], "//@durations 2.75, 4, 3.5, 6")
        equal(build.parse_durations("70/9 1.5,60", bad), [round(70 / 9, 6), 1.5, 60.0], "fractions, spaces or commas")
        equal(bad, [], "no problems for valid lists")
        for text, want in (("4, 1.2, 4", "scene 2 would last 1.2 s — a scene must last 1.5–60 s"), ("4, 61", "scene 2 would last 61 s"), ("4, x, 4", "cannot read 'x'"), (" , ", "lists the seconds of every scene")):
            bad = []
            build.parse_durations(text, bad)
            check(len(bad) == 1 and want in bad[0], f"//@durations {text!r}: expected one problem containing {want!r}, got {bad}")

        three = ["{ bg: 'day', title: 'A' }", "{ bg: 'day', title: 'B' }", "{ bg: 'day', title: 'C' }"]
        got, said = problems(scene_file(tmp, "d_ok", "//@durations 2, 4, 3", three), out)
        check(got == [] and "(//@durations) = 9 s" in said and "! scene 1 lasts 2 s — intentional short beat? fine — otherwise merge it" in said, f"//@durations builds and warns: {got} / {said!r}")
        meta = json.JSONDecoder().raw_decode((out / "d_ok" / "index.html").read_text(encoding="utf-8").split("window.__VIDEO_META__=", 1)[1])[0]
        equal((meta.get("scenes"), meta.get("sceneDurations"), "sceneDuration" in meta, "narration" in meta), (3, [2.0, 4.0, 3.0], False, False), "the page meta of a //@durations video")
        for name, head, want in (
            ("d_count", "//@durations 2, 4", "need exactly 2 scenes (//@durations), found 3"),
            ("d_scenes", "//@scenes 4\n//@durations 2, 4, 3", "//@scenes says 4 but //@durations lists 3 lengths"),
            ("d_both", "//@sceneDuration 4\n//@durations 2, 4, 3", "//@durations and //@sceneDuration cannot both set the timing"),
            ("d_short", "//@durations 2, 1.49, 3", "scene 2 would last 1.49 s — a scene must last 1.5–60 s"),
            ("u_short", "//@scenes 3\n//@sceneDuration 1.4", "//@sceneDuration must be 1.5–60 seconds"),
        ):
            got, _ = problems(scene_file(tmp, name, head, three), out)
            check(any(want in g for g in got), f"{head!r}: expected a problem containing {want!r}, got {got}")
        got, said = problems(scene_file(tmp, "u_ok", "//@scenes 3\n//@sceneDuration 1.5", three), out)
        check(got == [] and "! every scene lasts 1.5 s" in said, f"//@sceneDuration 1.5 builds (it was 2–60) and warns: {got} / {said!r}")
        got, _ = problems(scene_file(tmp, "d_pace", "//@durations 2, 4, 3", ["{ bg: 'day', title: 'A', pace: 'tight' }"] + three[1:]), out)
        check(any("scene 1: pace paces the narration, and this scene has no `say`" in g and "//@durations" in g for g in got), f"pace without say: {got}")
        got, _ = problems(scene_file(tmp, "empty", "//@durations 2, 4, 3", ["{ bg: 'day' }"] + three[1:]), out)
        check(any("scene 1 must be a function or an object with draw/actor/stage/shot/blocks (or just a title: a title card)" in g for g in got), f"a scene with nothing to show: {got}")

        # ── scene_pace: lead / tail / pace → seconds ──
        equal(build.scene_pace(None), (0.9, 0.45, []), "a scene that says nothing gets the defaults")
        equal(build.scene_pace({"pace": "tight"}), (0.15, 0.1, []), "pace: 'tight'")
        equal(build.scene_pace({"pace": "beat"}, 0.5, 0.4), (0.5, 0.4, []), "pace: 'beat' is the narration's own default")
        equal(build.scene_pace({"pace": "tight", "tail": 0.8}), (0.15, 0.8, []), "seconds win over the pace")
        equal(build.scene_pace({"lead": 0, "tail": 0}), (0.0, 0.0, []), "lead 0 / tail 0")
        for said_, want in (({"pace": "fast"}, "scene 4: pace must be 'beat' or 'tight' (got 'fast')"), ({"lead": -0.1}, "scene 4: lead must be seconds, 0 or more (got -0.1)"),
                            ({"tail": "0.5"}, "scene 4: tail must be seconds, 0 or more (got '0.5')"), ({"lead": True}, "scene 4: lead must be seconds")):
            bad = build.scene_pace(said_, where="scene 4")[2]
            check(len(bad) == 1 and want in bad[0], f"scene_pace({said_}): expected {want!r}, got {bad}")

        # ── reely narrate --estimate: per-scene pace, short beats, the manifest ──
        count = ["{ bg: 'night', title: 'Three', say: 'Three.', pace: 'tight' }", "{ bg: 'night', title: 'Two', say: 'Two.', lead: 0.3, tail: 0.9 }",
                 "{ bg: 'night', title: 'One', say: 'One.' }", "{ bg: 'day', title: 'Go', say: 'Now the picture has time to breathe again.' }"]
        path = scene_file(tmp, "count", "//@narration count.narration.json", count)
        m, said, code = narrate(path)
        if check(m is not None and code == 0, f"narrate failed: {said!r}"):
            equal([s["duration"] for s in m["scenes"]], [1.5, 1.68, 1.83, 4.56], "durations: held to 1.5 s, own lead/tail, default pace, a normal scene")
            equal([(s.get("lead"), s.get("tail")) for s in m["scenes"]], [(0.15, 0.1), (0.3, 0.9), (None, None), (None, None)], "per-scene lead / tail only where the scene sets its own")
            equal((m["format"], m["lead"], m["tail"]), ("reely-narration/1", 0.9, 0.45), "format and the manifest-wide defaults")
            equal(list(m["scenes"][2]), ["text", "start", "duration", "words"], "a scene at the default pace has exactly the old keys")
            equal(m["scenes"][0]["words"][0][1], 0.15, "tight: the word starts 0.15 s after the cut")
            equal(m["scenes"][1]["words"][0][1], round(1.5 + 0.3, 3), "lead 0.3")
            check("short beat (held 0.59 s to reach the 1.5 s minimum)" in said and said.count("· short beat") == 3, f"the table flags short beats: {said!r}")
            check(" 0.15  0.10 " in said and " 0.30  0.90 " in said and " 0.90  0.45 " in said, f"the table shows every scene's lead and tail: {said!r}")
            got, printed = problems(path, out)
            check(got == [] and "! scenes 1, 2, 3 last 1.5, 1.68, 1.83 s — intentional short beats? fine — otherwise merge them" in printed, f"the narrated countdown builds, with the warning: {got} / {printed!r}")
            meta = json.JSONDecoder().raw_decode((out / "count" / "index.html").read_text(encoding="utf-8").split("window.__VIDEO_META__=", 1)[1])[0]
            equal([s.get("lead") for s in meta["narration"]["scenes"]], [0.15, 0.3, None, None], "the page carries a scene's own lead, and only that")
            m2, said2, _ = narrate(path)
            check("already up to date" in said2 and m2["revision"] == m["revision"], f"narrating again changes nothing: {said2!r}")

            # the manifest must be the one made from the scene file's pace
            path.write_text(path.read_text(encoding="utf-8").replace("lead: 0.3, tail: 0.9", "lead: 0.3, tail: 0.5"), encoding="utf-8")
            got, _ = problems(path, out)
            check(any("scene 2: its pace changed since the manifest was written (scene file: lead 0.3 s, tail 0.5 s · manifest: lead 0.3 s, tail 0.9 s)" in g and "reely narrate count.scene.js" in g for g in got), f"a stale pace must fail the build: {got}")
            path.write_text(path.read_text(encoding="utf-8").replace(", pace: 'tight'", ""), encoding="utf-8")
            got, _ = problems(path, out)
            check(any("scene 1: its pace changed" in g and "manifest: lead 0.15 s, tail 0.1 s" in g for g in got), f"removing the pace is a change too: {got}")
            path.write_text(path.read_text(encoding="utf-8").replace("say: 'One.'", "say: 'One.', pace: 'slow'"), encoding="utf-8")
            _, said3, code3 = narrate(path)
            check(code3 == 2 and "scene 3: pace must be 'beat' or 'tight' (got 'slow')" in said3, f"narrate refuses an unknown pace: {code3} {said3!r}")

        # a manifest scene under 1.5 s fails the build, and the scenes after it are still judged where they are
        short = scene_file(tmp, "short", "//@narration short.narration.json", ["{ bg: 'day', title: 'A', say: 'One two three four five six seven.' }"] * 3)
        m, said, code = narrate(short)
        if check(m is not None, f"narrate failed: {said!r}"):
            mp = tmp / "short.narration.json"
            cut = m["scenes"][1]["duration"] - 1.2
            m["scenes"][1]["duration"] = 1.2
            m["scenes"][1]["words"] = []
            m["scenes"][2]["start"] = round(m["scenes"][2]["start"] - cut, 6)
            m["scenes"][2]["words"] = [[w, round(a - cut, 3), round(b - cut, 3)] for w, a, b in m["scenes"][2]["words"]]
            mp.write_text(json.dumps(m), encoding="utf-8")
            got, _ = problems(short, out)
            check(len(got) == 1 and "//@narration: scene 2 lasts 1.2 s — every scene must last 1.5–60 s" in got[0], f"a 1.2 s manifest scene: one problem, about that scene: {got}")
            m["scenes"][1]["duration"] = 1.5
            m["scenes"][2]["start"] = round(m["scenes"][2]["start"] + 0.3, 6)
            m["scenes"][2]["words"] = [[w, round(a + 0.3, 3), round(b + 0.3, 3)] for w, a, b in m["scenes"][2]["words"]]
            mp.write_text(json.dumps(m), encoding="utf-8")
            got, _ = problems(short, out)
            equal(got, [], "a 1.5 s manifest scene builds (the floor was 2 s in build.py and 3.5 s in reely narrate)")
            m["scenes"][0]["lead"] = -1
            mp.write_text(json.dumps(m), encoding="utf-8")
            got, _ = problems(short, out)
            check(any("//@narration: scene 1 has lead -1" in g for g in got), f"a negative per-scene lead in the manifest: {got}")

        # ── --grid's snap: onto the next line; a loop's last scene onto the next bar line (the wrap is a bar seam) ──
        beats, bars = [0.5 * k for k in range(40)], [2.0 * k for k in range(10)]
        sn = reely.grid_snap(beats, bars)
        equal(sn(0.0, 6.2), (6.5, 0.3), "a scene is held to the next beat")
        equal(sn(6.5, 6.2, last=True), (7.5, 1.3), "a loop's last scene is held to the next bar line")
        equal(reely.grid_snap(beats)(6.5, 6.2, last=True), (6.5, 0.3), "without a wrap grid the last scene is held to the next beat too")

        # ── a gridded narration that leaves dead air (reely narrate --grid warns; reely judge would fail it) ──
        g = [{"start": 0.0, "duration": 6.92, "words": [["a", 0.9, 5.3]]}, {"start": 6.92, "duration": 9.23, "words": [["b", 7.82, 13.2]]},
             {"start": 16.15, "duration": 5.0, "words": [["c", 17.05, 19.4]]}]
        equal(reely.grid_dead_air(g, (1.0, 1.5)), [(1, 1.62), (2, 2.95), (3, 1.75)], "the scenes a grid pad leaves silent after their last word")
        equal(reely.grid_dead_air(g, (3.0, 1.8)), [], "under the bar's limits: none (the last scene against endHold)")
        equal(reely.dead_air_limit(), (1.0, 1.5), "the judge's dead-air limits from judge.bar.json")

        # ── a finished recording cut on its words ──
        equal(reely.cut_between(2.0, 4.0, 0.9), 3.1, "default: the next scene's lead before its first word")
        equal(reely.cut_between(2.0, 2.5, 0.9), 2.1, "default, short gap: a breath after the last word")
        equal(reely.cut_between(2.0, 2.05, 0.9), 2.05, "default, no room for the breath: the cut stays in the gap")
        equal(reely.cut_between(2.0, 2.5, 0.0, asked=True), 2.5, "lead: 0 — the cut is on the word")
        equal(reely.cut_between(2.0, 2.5, 0.9, 0.0, asked=True), 2.0, "tail: 0 — the cut is where the last word ends")
        equal(reely.cut_between(2.0, 2.5, 0.9, 5.0, asked=True), 2.5, "a tail longer than the gap stops at the next word")
        rec = scene_file(tmp, "rec", "//@narration rec.narration.json", [
            "{ bg: 'night', title: 'Count', say: 'Three, two, one.' }", "{ bg: 'vivid', title: 'Stop', say: 'Stop.', lead: 0 }", "{ bg: 'day', title: 'Go', say: 'And now we go on.' }"])
        words = [["Three,", 0.5, 0.9], ["two,", 1.2, 1.5], ["one.", 1.8, 2.2], ["Stop.", 2.45, 2.9], ["And", 4.6, 4.8], ["now", 4.85, 5.0], ["we", 5.05, 5.2], ["go", 5.25, 5.4], ["on.", 5.45, 5.8]]
        (tmp / "words.json").write_text(json.dumps([{"word": w, "start": a, "end": b} for w, a, b in words]), encoding="utf-8")
        (tmp / "voice.wav").write_bytes(b"RIFF")  # never decoded by narrate: only copied and hashed
        # 'Stop.' would be cut at 2.45 s (on its word) and again 0.9 s before 'And' (3.7 s): 1.25 s is not a scene
        m, said, code = narrate(rec, "estimate", False, "audio", str(tmp / "voice.wav"), "words", str(tmp / "words.json"))
        check(m is None and code == 2 and "scene 2 would last 1.25 s — a scene must last 1.5–60 s" in said and "at: '@stop'" in said, f"a recording cannot be held: under 1.5 s is an error that says what to do: {code} {said!r}")
        # the same recording with a later third sentence: 'Stop.' gets room and the countdown is cut on its word
        words2 = words[:4] + [[w, a + 0.5, b + 0.5] for w, a, b in words[4:]]
        (tmp / "words.json").write_text(json.dumps([{"word": w, "start": a, "end": b} for w, a, b in words2]), encoding="utf-8")
        m, said, code = narrate(rec, "estimate", False, "audio", str(tmp / "voice.wav"), "words", str(tmp / "words.json"))
        if check(m is not None and code == 0, f"narrate --audio --words failed: {said!r}"):
            equal([(s["start"], s["duration"]) for s in m["scenes"]], [(0.0, 2.45), (2.45, 1.75), (4.2, 2.55)], "one recording cut on a word: 'Stop.' is a 1.75 s scene that starts on its word")
            equal(m["scenes"][1].get("lead"), 0.0, "the manifest records the lead the scene asked for")
            check("· short beat" in said, f"the table flags the short beat: {said!r}")

        # ── sheet.py: where a scene is looked at ──
        try:
            import sheet
        except SystemExit:  # Playwright or Pillow is not installed here: sheet.py cannot be imported at all
            sheet = None
        if sheet:
            for length in (3.5, 4, 8, 70 / 9, 12.3):
                equal(sheet.sample_offsets(length), sorted({0.5, min(1.5, length * 0.3), length * 0.375, length * 0.825}), f"sample times of a {length:g} s scene are the historic ones")
            for length in (1.5, 2.0, 2.75, 3.4):
                o = sheet.sample_offsets(length)
                check(len(o) == 4 and o == sorted(o) and 0 < o[0] < 0.5 and o[-1] < length - 0.2, f"sample times of a {length:g} s scene: {o}")
                check(o[0] <= 0.9 * length / 3.5 + 1e-9, f"the first look at a {length:g} s scene ({o[0]:.2f} s) should fall inside its shortened cut")
            equal((sheet.short_scale(3.5), sheet.short_scale(8), round(sheet.short_scale(1.75), 6)), (1.0, 1.0, 0.5), "sheet.short_scale follows Reel.shortScale")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    if not FAILS:
        print("short_beats_test.py: all checks passed")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
