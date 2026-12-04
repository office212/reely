#!/usr/bin/env python3
"""
reverse_test.py — tools/reverse.py without a browser (the round trip through a real proxy record is tests/browser/reverse.py).

  pack            a payload with CRLF, tabs, quotes and non-ASCII comes back exactly; a changed byte fails the digest;
                  another format, garbage and a missing scene are refused with a reason
  embed           ffmpeg writes the tag into an mp4 by a -c copy remux: every stream's packet hash is unchanged, the tag
                  (with = ; # \\ and newlines in it, 200 KB of it) reads back exactly
  restore         the files come back byte for byte; a different file there is not overwritten without force; refs report
                  found / match; a page build finds its scene file (find_source), an unknown one falls back to the page
  measure         a foreign mp4 made by ffmpeg (lavfi colour sources and moving patterns, hard cuts at 2.5 / 5.5 / 7.5 s,
                  30 fps; a tone pulsed at 110 BPM) → the cuts within one frame, the tempo within 2 BPM, a palette per shot,
                  motion and loudness curves; the scaffold builds (node validation included) with those durations
  hostile         no audio (tempo None, a placeholder, builds); a 1 s clip (one 1.5 s scene, builds); shots under 1.5 s merge
                  and a 130 s shot splits (plan_durations); the median cut is deterministic

Run: python3 tests/unit/reverse_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import base64
import json
import shutil
import subprocess
import sys
import tempfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import build as builder  # noqa: E402
from tools import reverse as R  # noqa: E402

FAILS = []
FPS = 30


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")
    return ok


def ffmpeg(*args):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y", *args], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stderr)


def foreign(path, audio=True):
    """Four shots — flat navy 2.5 s, testsrc2 3 s (moving), mandelbrot 2 s (zooming), flat amber 3.5 s — at 30 fps, 360×640."""
    ins = ["-f", "lavfi", "-i", f"color=c=#203040:s=360x640:r={FPS}:d=2.5", "-f", "lavfi", "-i", f"testsrc2=s=360x640:r={FPS}:d=3",
           "-f", "lavfi", "-i", f"mandelbrot=s=360x640:r={FPS},trim=duration=2", "-f", "lavfi", "-i", f"color=c=#e0a040:s=360x640:r={FPS}:d=3.5"]
    fc = "[0:v]setsar=1[a];[1:v]setsar=1[b];[2:v]setsar=1,format=yuv420p[c];[3:v]setsar=1[d];[a][b][c][d]concat=n=4:v=1:a=0,format=yuv420p[v]"
    if audio:  # a 440 Hz ping and a 70 Hz thump on every beat of 110 BPM
        ins += ["-f", "lavfi", "-i", "aevalsrc='0.6*sin(2*PI*440*t)*exp(-25*mod(t\\,60/110))+0.4*sin(2*PI*70*t)*exp(-12*mod(t\\,60/110))':s=44100:d=11"]
    ffmpeg(*ins, "-filter_complex", fc, "-map", "[v]", *(["-map", "4:a", "-c:a", "aac", "-shortest"] if audio else []), "-c:v", "libx264", "-crf", "20", str(path))


def builds(text, tmp, name):
    scene = tmp / f"{name}.scene.js"
    scene.write_text(text, encoding="utf-8")
    try:
        builder.build(scene, out_dir=tmp / "out", quiet=True)
        return []
    except builder.BuildError as e:
        return e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]


def main():
    if not shutil.which("ffmpeg"):
        print("✗ ffmpeg is needed for this test")
        return 1
    tmp = Path(tempfile.mkdtemp(prefix="reely-reverse-test-"))
    try:
        run(tmp)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return 1 if FAILS else 0


def run(tmp):
    # ── pack / unpack ──
    text = "//@title Odd\r\n//@bg #000000\r\n\t“quoted” — naïve ✓ \\ = ; #\n"
    payload = {"scene": {"file": "odd.scene.js", "sha256": R.sha256_bytes(text.encode("utf-8")), "text": text}, "narration": None, "refs": [], "meta": {"title": "Odd"}}
    tag = R.pack(payload)
    back, problem = R.unpack(tag)
    check(problem is None and back["scene"]["text"] == text and back["format"] == R.FORMAT and back["digest"] == R.digest_of(back), f"pack → unpack is exact: {problem}")
    check(R.pack(payload) == tag, "pack is deterministic: the same payload gives the same tag")
    raw = json.loads(zlib.decompress(base64.b64decode(tag[len(R.PREFIX):])))
    raw["scene"]["text"] = raw["scene"]["text"].replace("Odd", "Odf")
    bad = R.PREFIX + base64.b64encode(zlib.compress(R.canonical(raw).encode("utf-8"))).decode()
    check("digest" in (R.unpack(bad)[1] or ""), f"a changed byte fails the digest: {R.unpack(bad)[1]}")
    raw["digest"] = R.digest_of(raw)  # a forger who fixes the digest still trips the file's own sha256
    bad = R.PREFIX + base64.b64encode(zlib.compress(R.canonical(raw).encode("utf-8"))).decode()
    check("sha256" in (R.unpack(bad)[1] or ""), f"…and with the digest redone, the scene's own sha256: {R.unpack(bad)[1]}")
    for bad_names in ({"scene": "../../evil.scene.js"}, {"scene": "/etc/x.scene.js"}, {"narration": "../../.bashrc"}, {"narration": "/tmp/x.json"},
                      {"path": "/etc/cron.d/x.scene.js"}, {"path": "videos/../../x.scene.js"}, {"scene": "x.js"}, {"ref": "..\\..\\x.mp3"}, {"narration": "C:/x.json"}):
        evil = json.loads(json.dumps(payload))
        if "scene" in bad_names:
            evil["scene"]["file"] = bad_names["scene"]
        if "narration" in bad_names:
            evil["narration"] = {"file": bad_names["narration"], "text": "{}", "sha256": R.sha256_bytes(b"{}")}
        if "path" in bad_names:
            evil["build"] = {"path": bad_names["path"]}
        if "ref" in bad_names:
            evil["refs"] = [{"role": "music", "file": bad_names["ref"], "sha256": None}]
        problem = R.unpack(R.pack(evil))[1]
        check(problem and "refused" in problem, f"a crafted name is refused (a valid digest does not make it safe): {bad_names} → {problem}")
    ok_names = json.loads(json.dumps(payload))
    ok_names["narration"] = {"file": "voice/odd.narration.json", "text": "{}", "sha256": R.sha256_bytes(b"{}")}
    ok_names["build"] = {"path": "videos/odd.scene.js"}
    check(R.unpack(R.pack(ok_names))[1] is None, "a manifest in a subfolder and a repository path are fine")
    check("reely-script/9" in (R.unpack("reely-script/9:abc")[1] or ""), "another format is refused, naming it")
    check("cannot be read" in (R.unpack(R.PREFIX + "!!!")[1] or ""), "garbage is refused")

    # ── embed: the streams do not change, the tag reads back ──
    clip = tmp / "clip.mp4"
    ffmpeg("-f", "lavfi", "-i", "testsrc2=s=160x284:r=24:d=2", "-f", "lavfi", "-i", "sine=f=330:d=2", "-c:v", "libx264", "-c:a", "aac", "-shortest", "-movflags", "+faststart", str(clip))
    big = R.pack(dict(payload, scene=dict(payload["scene"], text=text), meta={"pad": base64.b64encode(__import__("random").Random(3).randbytes(150_000)).decode()}))
    check(len(big) > 128 * 1024, f"the long tag is longer than one command-line argument may be ({len(big)} bytes)")
    tagged = tmp / "tagged.mp4"
    info = R.embed(clip, tagged, big)
    check(R.read_tag(tagged) == big, "the tag reads back exactly (ffprobe format_tags)")
    check(R.stream_hashes(clip) == R.stream_hashes(tagged) and len(R.stream_hashes(clip)) == 2, f"every packet of both streams is the same: {R.stream_hashes(clip)} / {R.stream_hashes(tagged)}")
    check(len(info["streams"]) == 2 and info["bytes"] == len(big), f"embed reports the streams and the size: {info}")
    check(R.read_tag(clip) is None, "a file without the tag reads as None")
    special = R.PREFIX + "a=b;c#d\\e\nf"
    R.embed(clip, tmp / "special.mp4", special)
    check(R.read_tag(tmp / "special.mp4") == special, "= ; # \\ and a newline survive the ffmetadata file")

    # ── restore ──
    nar = '{"format": "reely-narration/1"}\n'
    p2 = {"scene": payload["scene"], "narration": {"file": "odd.narration.json", "sha256": R.sha256_bytes(nar.encode()), "text": nar},
          "refs": [{"role": "music", "file": "odd.mp3", "sha256": R.sha256_bytes(b"MUSIC")}, {"role": "analysis", "file": "odd.audio.json", "sha256": "0" * 64}]}
    p2, _ = R.unpack(R.pack(p2))
    dest = tmp / "back" / "odd.scene.js"
    dest.parent.mkdir()
    (dest.parent / "odd.mp3").write_bytes(b"MUSIC")
    (dest.parent / "odd.audio.json").write_bytes(b"{}")
    rep = R.restore(p2, dest)
    check(dest.read_bytes() == text.encode("utf-8") and (dest.parent / "odd.narration.json").read_bytes() == nar.encode(), "restore writes both files byte for byte (CRLF kept)")
    check([f["state"] for f in rep["files"]] == ["written", "written"] and all(f["ok"] for f in rep["files"]), f"…and says so: {rep['files']}")
    check([(r["found"], r["match"]) for r in rep["refs"]] == [(True, True), (True, False)], f"refs: the music matches, the analysis is another file: {rep['refs']}")
    check([f["state"] for f in R.restore(p2, dest)["files"]] == ["unchanged", "unchanged"], "a second restore finds them unchanged")
    dest.write_text("mine", encoding="utf-8")
    rep = R.restore(p2, dest)
    check(rep["files"][0]["state"] == "differs" and not rep["files"][0]["ok"] and dest.read_text() == "mine", "a different file there is not overwritten")
    check(R.restore(p2, dest, force=True)["files"][0]["state"] == "written" and dest.read_bytes() == text.encode("utf-8"), "…unless forced")

    # a built page names its scene file; payload_for finds it (or falls back to the page's own text)
    html = builder.build(ROOT / "tests" / "reverse.scene.js", out_dir=tmp / "pages", quiet=True, validate=False)
    found, src = R.find_source(html)
    check(found == (ROOT / "tests" / "reverse.scene.js").resolve() and src == found.read_text(encoding="utf-8"), f"find_source: the page's scene file is tests/reverse.scene.js ({found})")
    pl = R.payload_for(html, record={"fps": 24})
    check(pl["build"]["source"] == "file" and pl["build"]["path"] == "tests/reverse.scene.js" and pl["narration"]["file"] == "reverse.narration.json"
          and pl["narration"]["text"] == (ROOT / "tests" / "reverse.narration.json").read_text(encoding="utf-8"), f"payload_for an html: the file, its path, the manifest: {pl['build']}")
    check(pl["meta"].get("title") == "Reverse Round Trip" and pl["meta"].get("scenes") == 2, f"…and the page meta: {pl['meta'].get('title')}, {pl['meta'].get('scenes')}")
    page = tmp / "fake.html"  # a page whose scene file is nowhere to be found: the page's text stands in
    page.write_text('<script>window.__VIDEO_META__={"title":"F"};</script>\n<script>/* lost.scene.js */\n//@title F\nvar a = "<\\/script>";\n</script>\n', encoding="utf-8")
    pl = R.payload_for(page)
    check(pl["build"]["source"] == "page" and pl["scene"]["text"] == '//@title F\nvar a = "</script>";' and pl["build"]["path"] is None, f"a lost scene file: the page's text, unescaped: {pl['scene']['text']!r}")

    # ── a foreign mp4: cuts, tempo, palette, curves → a scaffold that builds ──
    mp4 = tmp / "foreign.mp4"
    foreign(mp4)
    m = R.measure(mp4)
    want = [2.5, 5.5, 7.5]
    got = [c["t"] for c in m["cuts"]]
    check(len(got) == 3 and all(abs(g - w) <= 1 / FPS + 1e-6 for g, w in zip(got, want)), f"the cuts within one frame of {want}: {got}")
    check([c["kind"] for c in m["cuts"]] == ["hard"] * 3, f"hard cuts are `hard`: {m['cuts']}")
    check(R.cut_info([0, 0, 1, 5, 20, 40, 20, 5, 1, 0, 0], 5, 24) == {"frame": 5, "t": 0.208, "diff": 40.0, "kind": "soft", "span": [0.125, 0.292]},
          f"a dissolve is a soft cut with its span: {R.cut_info([0, 0, 1, 5, 20, 40, 20, 5, 1, 0, 0], 5, 24)}")
    check(m["fps"] == 30 and m["frames"] == 330 and abs(m["duration"] - 11) < 1e-6, f"30 fps, 330 frames, 11 s: {m['fps']}, {m['frames']}, {m['duration']}")
    t = m["tempo"]["tempo"]
    check(t is not None and abs(t - 110) <= 2, f"the tempo within 2 BPM of 110: {m['tempo']}")
    navy, amber = m["shots"][0]["palette"][0]["color"], m["shots"][3]["palette"][0]["color"]
    check(sum(abs(a - b) for a, b in zip(R.rgb_of(navy), (0x20, 0x30, 0x40))) <= 15 and sum(abs(a - b) for a, b in zip(R.rgb_of(amber), (0xE0, 0xA0, 0x40))) <= 15,
          f"the flat shots' colours are theirs: {navy} (≈ #203040), {amber} (≈ #e0a040)")
    check(len(m["shots"][1]["palette"]) >= 4, f"the test pattern has many colours: {m['shots'][1]['palette']}")
    check(m["shots"][0]["mood"] == "night" and m["shots"][1]["motion"] > 1 and m["shots"][0]["motion"] < 0.2, f"moods and motion per shot: {[(s['mood'], s['motion']) for s in m['shots']]}")
    check(len(m["motion"]["values"]) == 22 and m["loudness"] and len(m["loudness"]["values"]) == 22, "a motion and a loudness value every 0.5 s")
    check(R.measure(mp4) == m, "measure is deterministic")
    sc = R.scaffold(m, "Foreign")
    check("//@durations 2.5, 3, 2, 3.5\n" in sc and "tempo=110 lock=off" in sc and sc.count("TODO scene") == 4 and "tension: [[0.0," in sc, "the scaffold: durations, tempo, one TODO scene per shot, a tension curve")
    problems = builds(sc, tmp, "foreign")
    check(not problems, f"the scaffold builds: {problems}")

    # ── hostile ──
    mute = tmp / "mute.mp4"
    foreign(mute, audio=False)
    mm = R.measure(mute)
    check(mm["tempo"]["tempo"] is None and mm["loudness"] is None and len(mm["cuts"]) == 3, f"no audio: no tempo, no loudness, the same cuts: {mm['tempo']}")
    sc = R.scaffold(mm, "Mute")
    check("tempo=100 lock=off" in sc and "placeholder" in sc and not builds(sc, tmp, "mute"), "…a placeholder tempo, and it builds")
    short = tmp / "short.mp4"
    ffmpeg("-f", "lavfi", "-i", "color=c=white:s=180x320:r=24:d=1", "-c:v", "libx264", str(short))
    ms = R.measure(short)
    sc = R.scaffold(ms, "Short")
    check(ms["cuts"] == [] and "//@durations 1.5\n" in sc and not builds(sc, tmp, "short"), f"a 1 s white clip: one 1.5 s scene that builds (paper ≠ ink): {builds(sc, tmp, 'short')}")
    plan = R.plan_durations([(0, 24), (24, 48 + 24 * 60), (48 + 24 * 60, 48 + 24 * 130), (48 + 24 * 130, 72 + 24 * 130), (72 + 24 * 130, 80 + 24 * 130)], 24)
    durs = [round(d, 3) for d, _ in plan]  # shots of 1, 61, 70, 1 and 0.33 s
    check(durs == [31.0, 31.0, 35.667, 35.667] and [s for _, s in plan] == [[0, 1], [0, 1], [2, 3, 4], [2, 3, 4]],
          f"short shots join the scene before (the first the one after), long ones split evenly: {plan}")
    import numpy as np
    px = np.random.default_rng(7).integers(0, 256, size=(5000, 3))
    check(R.median_cut(px) == R.median_cut(px.copy()) and len(R.median_cut(px)) <= R.PALETTE_K, "the median cut is deterministic and keeps at most six colours")
    check(R.median_cut(np.full((100, 3), 9)) == [((9, 9, 9), 1.0)], "one colour is one colour")
    try:
        R.target("x.mp4", "a.scene.js")
        check(False, "--out must name a scene file")
    except R.ReverseError as e:
        check("<name>.scene.js" in str(e), f"--out names what to write instead: {e}")


if __name__ == "__main__":
    sys.exit(main())
