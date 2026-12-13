#!/usr/bin/env python3
"""
beatgrid_build_test.py — the beat grid through the Python tools: build.py's //@beats (a manifest `reely beats` wrote, or a
declared line) is validated against its track and embedded as window.__BEATS__; a video that asks for the beat without a
grid fails with the command that makes one; cuts off the bar grid in a video that moves to the beat are a warning, never
an error; `reely narrate --grid` pads every scene onto the music's bar lines and the build then plays the score at the
tempo as written (and refuses a grid that moved); `reely beats --snap` proposes the exact lines that land on the grid.
"""
import argparse
import contextlib
import hashlib
import io
import json
import re
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
import build as builder  # noqa: E402
import reely  # noqa: E402
from tools import beats as B  # noqa: E402

failures, passed = [], [0]
HEAD = """//@title Grid Test
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
"""
FIG = "{ bg: 'day', title: 'One', block: { type: 'figure', object: 'star', label: 'a star', at: %s } }"


def check(ok, message):
    if not ok:
        failures.append(message)
        print("✗ " + message)
    else:
        passed[0] += 1
    return ok


def scene(folder, name, meta, scenes, video=""):
    path = Path(folder) / f"{name}.scene.js"
    path.write_text(HEAD + meta + "\n(function () {\n  Reel.video({ " + video + "scenes: [\n    " + ",\n    ".join(scenes) + ",\n  ] });\n})();\n", encoding="utf-8")
    return path


def build(path, report=None):
    """→ (html text or None, [problems], printed text)."""
    buf = io.StringIO()
    try:
        with contextlib.redirect_stdout(buf):
            html = builder.build(path, out_dir=Path(path).parent / "out", report=report)
        return html.read_text(encoding="utf-8"), [], buf.getvalue()
    except builder.BuildError as e:
        return None, (list(e.args[0]) if isinstance(e.args[0], list) else [str(e.args[0])]), buf.getvalue()


def has(problems, text):
    return any(text in p for p in problems)


def embedded(html, key):
    m = re.search(r"window\." + key + r"=(\{.*?\});", html)
    return json.loads(m.group(1)) if m else None


def narrate(path, **opts):
    """`reely narrate <path> --estimate` in-process → (manifest or None, printed text, exit code)."""
    a = argparse.Namespace(scene=str(path), estimate=True, audio=None, words=None, tts_cmd=None, voice="en-us", rate=155, lead=builder.LEAD, tail=builder.TAIL, grid=None)
    for k, v in opts.items():
        setattr(a, k, v)
    buf, code = io.StringIO(), 0
    try:
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
            reely.cmd_narrate(a)
    except SystemExit as e:
        code = e.code
    m = Path(str(path).replace(".scene.js", ".narration.json"))
    return (json.loads(m.read_text(encoding="utf-8")) if m.is_file() else None), buf.getvalue(), code


def snap(path, *args):
    """`reely beats <path> --snap …` in-process → (exit code, printed text)."""
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
        code = B.main([str(path), "--snap", *args])
    return code, buf.getvalue()


def music_file(tmp):
    """The committed drum loop and its manifest, copied beside the test's scene files."""
    for f in ("beats_file.flac", "beats_file.beats.json"):
        shutil.copyfile(ROOT / "tests" / f, Path(tmp) / f)


def test_beats_meta(tmp):
    music_file(tmp)
    file_meta = "//@music mood=playful file=beats_file.flac\n//@scenes 3\n//@sceneDuration 4.8\n"
    scenes = [FIG % "'@beat#3'", FIG % "'@bar#2'", FIG % 1]
    # a manifest `reely beats` wrote: embedded (timing only), and the anchors read it
    html, probs, said = build(scene(tmp, "ok", file_meta + "//@beats beats_file.beats.json\n", scenes))
    check(not probs, f"a valid //@beats manifest builds: {probs}")
    if html:
        data = embedded(html, "__BEATS__")
        check(data and data["source"] == "manifest" and data["tempo"] == 99.995 and "analysis" not in data and "audioSha256" not in data,
              f"window.__BEATS__ carries the grid's timing only: {sorted(data or {})}")
        check("beat grid embedded" in said, f"the build's summary names the embedded grid: {said.strip().splitlines()[-1:]}")
    # the same video without //@beats: '@beat' cannot be read, and the build says how to make the grid
    html, probs, _ = build(scene(tmp, "none", file_meta, scenes))
    check(has(probs, "run `reely beats") and has(probs, "@beat#3"), f"a music file without //@beats and a '@beat' anchor: {probs}")
    # …while a video on a music file that never asks for the beat builds as it always did
    html, probs, _ = build(scene(tmp, "quiet", file_meta, [FIG % 1] * 3))
    check(not probs, f"a music file without //@beats and without '@beat': {probs}")
    # the wrong file, a broken shape, a replaced track
    bad = json.loads((Path(tmp) / "beats_file.beats.json").read_text(encoding="utf-8"))
    for name, change, want in (("fmt", {"format": "reely-beats/0"}, "is not a beat grid manifest (format"),
                               ("order", {"beats": [0.0, 1.2, 0.6]}, "its beats (seconds, in order) cannot be read"),
                               ("meter", {"meter": 0}, "its meter cannot be read"),
                               ("stale", {"audioSha256": "0" * 64}, "is not the track bad_stale.beats.json was measured on (sha256 differs)")):
        (Path(tmp) / f"bad_{name}.beats.json").write_text(json.dumps(dict(bad, **change)), encoding="utf-8")
        _, probs, _ = build(scene(tmp, f"bad_{name}", file_meta + f"//@beats bad_{name}.beats.json\n", scenes))
        check(has(probs, want) and has(probs, "reely beats"), f"//@beats {name}: want {want!r} and the command — got {probs}")
    # the generative score has its grid built in: //@beats belongs to a music file
    _, probs, _ = build(scene(tmp, "score_beats", "//@music mood=playful key=G tempo=120\n//@scenes 3\n//@sceneDuration 4\n//@beats beats_file.beats.json\n", scenes))
    check(has(probs, "a beat grid belongs to a music file"), f"//@beats with the generative score: {probs}")
    # a declared grid: tempo= offset= meter=
    html, probs, said = build(scene(tmp, "declared", "//@music mood=playful file=beats_file.flac\n//@beats tempo=100 offset=0 meter=4\n//@scenes 3\n//@sceneDuration 4.8\n", scenes))
    check(not probs, f"a declared //@beats grid builds: {probs}")
    if html:
        data = embedded(html, "__BEATS__")
        check(data and data["source"] == "meta" and data["tempo"] == 100 and abs(data["duration"] - 7.2) < 0.01, f"the declared grid, with the track's length as its loop: {data}")
        check("beat grid declared" in said, "the build's summary names the declared grid")
    for value, want in (("tempo=100 swing=2", "unknown option 'swing'"), ("tempo=fast", "tempo='fast' must be a number from 20 to 400"),
                        ("offset=0.1", "a declared grid needs tempo=")):
        _, probs, _ = build(scene(tmp, "declared_bad", f"//@music mood=playful file=beats_file.flac\n//@beats {value}\n//@scenes 3\n//@sceneDuration 4.8\n", scenes))
        check(has(probs, want), f"//@beats {value}: want {want!r} — got {probs}")


def test_off_grid(tmp):
    meta = "//@music mood=playful key=G tempo=120\n//@durations 2.75, 4, 3\n"
    rep = {}
    html, probs, said = build(scene(tmp, "off", meta, [FIG % "'@beat#2'", FIG % 1, FIG % 1]), rep)
    check(not probs, f"cuts off the bar grid are not an error: {probs}")
    warn = [ln for ln in said.splitlines() if "off the bar grid" in ln]
    check(len(warn) == 1 and "scenes 2, 3" in warn[0] and "'@beat'" in warn[0] and "reely beats" in warn[0] and "--snap bar" in warn[0],
          f"one warning line naming the cuts, the reason and the fix: {warn}")
    grid = rep.get("grid") or {}
    check([o["scene"] for o in grid.get("offGrid", [])] == [2, 3] and abs(grid["offGrid"][0]["off"] - 0.75) < 1e-6,
          f"the build's report has the off-grid cuts: {grid.get('offGrid')}")
    # the same cuts in a video that does not move to the beat: nothing to say
    _, probs, said = build(scene(tmp, "off_quiet", meta, [FIG % 1] * 3))
    check(not probs and "off the bar grid" not in said, f"no warning for a video that never asks for the beat: {said}")
    # motion its own code drives by the pulse moves to the beat as much as an anchor does
    pulsing = FIG[:-2] % 1 + ", draw(ctx, S) { S.paint.dot(ctx, 540, 1400, S.drive(30, 0.4), { color: S.pal.accent }); } }"
    _, probs, said = build(scene(tmp, "off_pulse", meta, [pulsing, FIG % 1, FIG % 1]))
    warn = [ln for ln in said.splitlines() if "off the bar grid" in ln]
    check(not probs and len(warn) == 1 and "(S.drive)" in warn[0], f"S.drive in the scene's code earns the off-grid warning: {probs or warn or said}")
    # a track whose cycle counts beats moves to the beat as well, even when nothing else in the video does
    _, probs, said = build(scene(tmp, "off_track", meta, [FIG % 1] * 3, "tracks: [{ id: 'star', object: 'star', cycle: { y: { amp: 20, beats: 2 } } }], "))
    warn = [ln for ln in said.splitlines() if "off the bar grid" in ln]
    check(not probs and len(warn) == 1 and "(track 'star' cycles in beats)" in warn[0], f"a track cycling in beats earns the off-grid warning: {probs or warn or said}")
    _, probs, said = build(scene(tmp, "off_track_period", meta, [FIG % 1] * 3, "tracks: [{ id: 'star', object: 'star', cycle: { y: { amp: 20, period: 1 } } }], "))
    check(not probs and "off the bar grid" not in said, f"…a track cycling in seconds does not: {probs or said}")
    # a loop: its wrap is a cut too — warned without any beat in it
    _, probs, said = build(scene(tmp, "off_loop", "//@music mood=playful key=G tempo=120\n//@loop on\n//@durations 2, 3.5, 3\n", [FIG % 1] * 3))
    warn = [ln for ln in said.splitlines() if "off the bar grid" in ln]
    check(not probs and len(warn) == 1 and "the cut into scene 3 and the loop's wrap" in warn[0] and "a loop's cuts belong on the bar" in warn[0],
          f"a loop off the bar grid: one line naming the cut and the wrap: {probs or warn or said}")

    # a narration across the wrap (tools/across.py) cannot be padded by `reely narrate --grid`: the line names the tails instead
    grid = {"loop": True, "offGrid": [{"scene": 3, "off": 0.4}]}
    plain = builder.grid_warnings(grid, Path("videos/x.scene.js"), True)
    across = builder.grid_warnings(grid, Path("videos/x.scene.js"), True, across=True)
    check(len(plain) == 1 and "--grid bar` pads" in plain[0], f"a narrated loop off the grid is told to pad onto it: {plain}")
    check(len(across) == 1 and "--snap bar` prints the `tail`" in across[0] and "pads each" not in across[0],
          f"…one narrated across its wrap is told the tails instead: {across}")


def test_narrate_grid(tmp):
    says = ["Every cut of this video waits for the next bar line of the music.", "The music keeps its tempo as written.", "So the last cut lands on the bar too."]
    scenes = [f"{{ bg: 'day', title: 'One', say: {json.dumps(s)}, block: {{ type: 'figure', object: 'star', label: 'a star', at: {at} }} }}"
              for s, at in zip(says, ("'@beat#2'", "'@beat#2'", "'@bar'"))]  # scene 3 says "bar" and asks for '@bar': the music's, with a warning
    path = scene(tmp, "nar", "//@music mood=calm key=C tempo=96\n//@narration nar.narration.json\n", scenes)
    m, said, code = narrate(path)
    check(code == 0 and m and "grid" not in m, f"narrate without --grid writes no grid: {said[-300:]}")
    rep = {}
    _, probs, said = build(path, rep)
    check(not probs and any("off the bar grid" in ln and "--grid bar" in ln for ln in said.splitlines()),
          f"a narrated video on '@beat' off the bar grid is told about narrate --grid: {probs or said}")
    locked = (rep.get("grid") or {}).get("tempo")
    check(locked == 90, f"lock on rounds 96 BPM so whole bars fill 8 s: {locked}")
    m, said, code = narrate(path, grid="bar")
    check(code == 0 and m and m.get("grid", {}).get("unit") == "bar" and m["grid"]["source"] == "score" and m["grid"]["tempo"] == 96,
          f"--grid bar records the grid it padded onto (the tempo as written): {(m or {}).get('grid')} {said[-300:]}")
    if m:
        bar = 4 * 60 / 96
        starts = [sc["start"] for sc in m["scenes"]] + [m["duration"]]
        check(all(abs(s / bar - round(s / bar)) < 1e-4 for s in starts), f"every cut on a bar line of 96 BPM ({bar} s): {starts}")
        check(all(0 <= sc.get("grid", 0) < bar for sc in m["scenes"]), f"each scene padded by less than a bar: {[sc.get('grid') for sc in m['scenes']]}")
        check("grid   every cut on a bar line of the score at 96 BPM" in said, f"narrate says what it did: {said[:400]}")
    html, probs, said = build(path, rep)
    check(not probs and "off the bar grid" not in said, f"a video padded by --grid builds without the warning: {probs or said}")
    check("scene 3: '@bar' is the music's bar grid, and this scene also says \"bar\" — '@\"bar\"' is the spoken word" in said,
          f"a head that the scene also says is a warning that names the quoted form: {said}")
    if html:
        meta = embedded(html, "__VIDEO_META__")
        check(meta and meta["music"].get("lock") == "off", f"the build plays the score as written (lock off): {(meta or {}).get('music')}")
        check(rep["grid"]["tempo"] == 96 and not rep["grid"]["offGrid"], f"the grid the page computes is the narration's: {rep['grid']['tempo']} {rep['grid']['offGrid']}")
    # the music moved: the build refuses the narration's grid; lock=on cannot be kept either
    src = path.read_text(encoding="utf-8")
    path.write_text(src.replace("tempo=96", "tempo=100"), encoding="utf-8")
    _, probs, _ = build(path)
    check(has(probs, "padded onto the bar grid of the score at 96") and has(probs, "--grid bar` again"), f"a grid that moved: {probs}")
    path.write_text(src.replace("tempo=96", "tempo=96 lock=on"), encoding="utf-8")
    _, probs, _ = build(path)
    check(has(probs, "lock=on, and the narration was padded"), f"lock=on with a --grid narration: {probs}")
    path.write_text(src, encoding="utf-8")
    # a music file without a grid: narrate --grid says how to make one
    music_file(tmp)
    path2 = scene(tmp, "nar_file", "//@music mood=calm file=beats_file.flac\n//@narration nar_file.narration.json\n", scenes)
    m, said, code = narrate(path2, grid="bar")
    check(code != 0 and "reely beats" in said, f"narrate --grid on a music file without //@beats: {said[-400:]}")


def test_narrate_external():
    """A finished recording cannot be stretched: --grid moves each cut to the line nearest it inside the pause."""
    words = [["One", 0.9, 1.2], ["two", 1.25, 1.6], ["three", 4.1, 4.5], ["four", 4.6, 5.0], ["five", 5.3, 5.6]]
    with tempfile.TemporaryDirectory() as tmp:
        wf = Path(tmp) / "w.json"
        wf.write_text(json.dumps(words), encoding="utf-8")
        a = argparse.Namespace(words=str(wf), audio=str(wf), lead=builder.LEAD, tail=builder.TAIL)
        paces = [{"lead": builder.LEAD, "tail": builder.TAIL, "asked": ()} for _ in range(3)]
        out, _, _ = reely.narrate_external(["One two", "three four", "five"], a, paces, [0.0, 3.0, 4.5, 6.5, 6.8, 8.0])
        cuts = [round(sum(o["duration"] for o in out[:i + 1]), 6) for i in range(3)]
        # the pause 1.6–4.1 s: the cut it would have had (3.2 s: the next scene's lead) moves to the nearest line in it, 3.0 s;
        # the pause 5.0–5.3 s holds no line: that cut stays (5.1 s) and says so; the last one waits for the first line after
        # its tail that leaves it 1.5 s (6.5 s would not)
        check(cuts == [3.0, 5.1, 6.8] and out[0]["grid"] == -0.2 and out[1]["grid"] is None and abs(out[2]["grid"] - 0.75) < 1e-6,
              f"--grid on a recording: cuts {cuts}, moved by {[o['grid'] for o in out]} — want [3.0, 5.1, 6.8], moved by [-0.2, None, 0.75]")
        out, _, _ = reely.narrate_external(["One two", "three four", "five"], a, paces, [0.0, 3.0, 5.2, 6.5])
        check(round(out[0]["duration"] + out[1]["duration"], 6) == 5.2, f"a line inside the second pause takes that cut: {[o['duration'] for o in out]}")
    sn = reely.grid_snap([0.0, 2.0, 4.0])
    check(sn(0.0, 1.7) == (2.0, 0.3) and sn(2.0, 2.0) == (2.0, 0.0) and sn(4.0, 1.0) == (1.0, 0.0), f"grid_snap: {sn(0.0, 1.7)} {sn(2.0, 2.0)} {sn(4.0, 1.0)}")


def test_snap(tmp):
    code, said = snap(ROOT / "tests" / "durations.scene.js")
    line = next((ln for ln in said.splitlines() if ln.startswith("//@durations")), None)
    check(code == 0 and line == "//@durations 2.666667, 5.333333, 2.666667, 3.5" and "// bars per scene: 1, 2, 1, 1.31  (the last scene keeps its length" in said,
          f"--snap on a //@durations video proposes the line that lands on the bar lines: {line} {said[-500:]}")
    if line:  # …and the build agrees: no cut is off the grid any more
        src = (ROOT / "tests" / "durations.scene.js").read_text(encoding="utf-8").replace("//@durations 2.75, 4, 1.5, 3.5", line)
        p = Path(tmp) / "snapped.scene.js"
        p.write_text(src, encoding="utf-8")
        rep = {}
        _, probs, _ = build(p, rep)
        check(not probs and rep.get("grid") and not rep["grid"]["offGrid"], f"the proposed //@durations is on the grid: {probs} {(rep.get('grid') or {}).get('offGrid')}")
    code, said = snap(ROOT / "tests" / "beats_grid.scene.js")
    check(code == 0 and "nothing to change" in said, f"--snap on a video already on the grid: {said[-300:]}")
    p = Path(tmp) / "unlocked.scene.js"
    p.write_text((ROOT / "tests" / "smoke.scene.js").read_text(encoding="utf-8").replace("tempo=90 arp=on", "tempo=100 lock=off arp=on"), encoding="utf-8")
    code, said = snap(p)
    check(code == 0 and "//@sceneDuration 4.8" in said, f"--snap on even scenes proposes an even length: {said[-300:]}")
    code, said = snap(p, "beat")
    check(code == 0 and "//@sceneDuration 4.2" in said, f"--snap beat: {said[-300:]}")
    code, said = snap(ROOT / "videos" / "sky.scene.js")
    check(code == 0 and said.count("tail: ") == 10 and "--grid bar" in said, f"--snap on a narrated video proposes tails and narrate --grid: {said[-600:]}")
    code, said = snap(ROOT / "tests" / "beats_file.flac")
    check(code == 2 and "--snap reads a scene file" in said, f"--snap on an audio file: {said}")


def test_music_grid(tmp):
    g = builder.music_grid(ROOT / "tests" / "beats_grid.scene.js", horizon=12)
    check(g["source"] == "score" and g["tempo"] == 120 and g["beats"][:3] == [0, 0.5, 1] and g["downbeats"][:2] == [0, 2], f"music_grid of the score: {g['source']} {g['tempo']} {g['beats'][:3]}")
    g = builder.music_grid(ROOT / "tests" / "beats_file.scene.js", horizon=15)
    m = json.loads((ROOT / "tests" / "beats_file.beats.json").read_text(encoding="utf-8"))
    second = [b for b in g["beats"] if 7.2 <= b < 14.4]
    check(g["source"] == "manifest" and len(second) == 12 and abs(second[0] - (7.2 + m["offset"])) < 1e-6,
          f"music_grid of a looping file repeats the grid every {m['duration']} s: {second[:3]}")
    try:
        p = scene(tmp, "nogrid", "//@music mood=playful file=beats_file.flac\n//@scenes 1\n//@sceneDuration 4\n", [FIG % 1])
        music_file(tmp)
        builder.music_grid(p)
        check(False, "music_grid of a music file without //@beats should fail")
    except builder.BuildError as e:
        check("run `reely beats" in str(e.args[0]), f"music_grid without //@beats: {e.args[0]}")
    # code that reads the pulse of a music file without a grid: every frame would throw — the build says so, with the command
    meta = "//@music mood=playful file=beats_file.flac\n//@scenes 3\n//@sceneDuration 4\n"
    pulsing = FIG[:-2] % 1 + ", draw(ctx, S) { S.paint.dot(ctx, 540, 1400, S.drive(30, 0.4), { color: S.pal.accent }); } }"
    _, probs, _ = build(scene(tmp, "nogrid_pulse", meta, [pulsing, FIG % 1, FIG % 1]))
    check(len(probs) == 1 and probs[0].startswith("S.drive: this video needs the beat grid of the music file") and "run `reely beats" in probs[0],
          f"S.drive on a music file without //@beats fails the build with the remedy: {probs}")
    # … a comment that names S.pulse is not code
    quiet = FIG[:-2] % 1 + ", draw(ctx, S) { /* no S.pulse here */ S.paint.dot(ctx, 540, 1400, 30, { color: S.pal.accent }); // nor S.drive\n } }"
    _, probs, _ = build(scene(tmp, "nogrid_comment", meta, [quiet, FIG % 1, FIG % 1]))
    check(not probs, f"a comment naming S.pulse is not a pulse reader: {probs}")
    # a track whose cycle counts beats reads the grid every frame (modules/tracks.js): the same, said at the track
    _, probs, _ = build(scene(tmp, "nogrid_track", meta, [FIG % 1] * 3, "tracks: [{ id: 'bob', object: 'sun', cycle: { y: { amp: 20, beats: 2 } } }], "))
    check(len(probs) == 1 and probs[0].startswith("tracks[0] 'bob'.cycle.y.beats: this video needs the beat grid of the music file") and probs[0].endswith("or write period: <seconds> instead"),
          f"a cycle in beats on a music file without //@beats fails the build at the track: {probs}")
    music_file(tmp)
    _, probs, _ = build(scene(tmp, "grid_track", meta + "//@beats beats_file.beats.json\n", [FIG % 1] * 3, "tracks: [{ id: 'bob', object: 'sun', cycle: { y: { amp: 20, beats: 2 } } }], "))
    check(not probs, f"…and builds once the grid is there: {probs}")


def main():
    tmp = Path(tempfile.mkdtemp(prefix="reely-beatgrid-"))
    try:
        for t in (test_beats_meta, test_off_grid, test_narrate_grid, test_snap, test_music_grid):
            d = tmp / t.__name__
            d.mkdir()
            t(d)
        test_narrate_external()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    if failures:
        print(f"beatgrid_build_test: {len(failures)} check(s) failed")
        return 1
    print(f"beatgrid_build_test: all {passed[0]} checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
