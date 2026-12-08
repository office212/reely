"""
Stage 23 of PROGRAM.md: a record split across machines (`reely render --shard K/N`, `reely cache export`, `--merge`),
on the cheap 2D fixture tests/shard.scene.js — every machine simulated by a scene cache folder of its own (--cache-dir).

  plan      `reely shard plan --n 2` deals the four scenes 2 + 2; each shard renders only its own (and shard 1 bounces
            the soundtrack for the merge)
  merge     the two exported caches assemble the mp4 without rendering a frame; a merge without shard 2 fails, naming
            its scenes
  same      every shard's segment is byte for byte the single-machine record's, and so is the merged video stream: the
            same frames. The soundtrack is Chromium's offline bounce, which is not bit-stable from one bounce to the next
            (tools/golden.py: a sample in a thousand a step away) — so the shards' bounce differs from the single
            record's by at most one step a sample, and a merge handed the single record's bounce is the single record's
            file, byte for byte.
"""
import hashlib
import json
import shutil
import subprocess
import sys
import wave

SLOW = True
SCENE = "tests/shard.scene.js"
FAST = ["--workers", "1", "--preset", "ultrafast"]  # the same encode for every run: what is compared is the cache, not x264's speed


def run_cmd(h, *args, timeout=900):
    r = subprocess.run([sys.executable, *map(str, args)], capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=timeout)
    return r.returncode, r.stdout + r.stderr


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def video_stream(path):
    """The H.264 stream of an mp4, copied out bit for bit → its sha256."""
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-map", "0:v", "-c", "copy", "-f", "h264", "-"], capture_output=True)
    return hashlib.sha256(r.stdout).hexdigest() if r.returncode == 0 and r.stdout else None


def samples(path):
    import numpy as np
    with wave.open(str(path)) as w:
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.int64)


def run(h):
    T = h.tmp
    record, reely = h.root / "record.py", h.root / "reely.py"
    code, log = run_cmd(h, reely, "shard", "plan", SCENE, "--n", "2", "--json")
    plan = json.loads(log[log.index("{"):]) if code == 0 else {}
    h.equal(plan.get("shards"), [[1, 3], [0, 2]], "the plan for two shards: scenes 2 + 4 and 1 + 3")

    code, log = run_cmd(h, record, SCENE, *FAST, "--cache-dir", T / "one", "--out", T / "one.mp4")
    if not h.check(code == 0, f"the single-machine record: {log[-800:]}"):
        return
    for k, cache in ((1, "a"), (2, "b")):
        code, log = run_cmd(h, record, SCENE, *FAST, "--cache-dir", T / cache, "--shard", f"{k}/2")
        if not h.check(code == 0 and f"shard {k}/2:" in log, f"shard {k}/2: {log[-800:]}"):
            return
        h.check("2 scene(s) to render" in log, f"shard {k}/2 renders its two scenes only")
        h.check(("♪ audio" in log) == (k == 1), f"shard {k}/2 {'bounces' if k == 1 else 'does not bounce'} the soundtrack")
        code, log = run_cmd(h, reely, "cache", "export", SCENE, "--cache-dir", T / cache, "--out", T / f"{cache}.tar")
        h.check(code == 0 and "2 segment(s)" in log, f"reely cache export of shard {k}: {log[-400:]}")
    mine = {0: "b", 1: "a", 2: "b", 3: "a"}
    for s, cache in mine.items():
        h.equal(sha(T / cache / f"seg_{s:02d}.mp4"), sha(T / "one" / f"seg_{s:02d}.mp4"), f"scene {s + 1}'s segment from shard {cache}: byte for byte the single record's")

    code, log = run_cmd(h, record, SCENE, *FAST, "--cache-dir", T / "half", "--merge", T / "a.tar", "--out", T / "half.mp4")
    h.check(code != 0 and "no source holds scene(s) 1, 3" in log, f"a merge without shard 2 fails and names its scenes: {log[-400:]}")

    code, log = run_cmd(h, record, SCENE, *FAST, "--cache-dir", T / "m", "--merge", T / "a.tar", T / "b.tar", "--out", T / "m.mp4")
    if not h.check(code == 0, f"the merge: {log[-800:]}"):
        return
    h.check("0 scene(s) to render" in log and "merged 4 segment(s)" in log and "this build's bounced soundtrack" in log,
            f"the merge renders no frame and takes the soundtrack shard 1 bounced: {log[:600]}")
    h.check("♪ audio" not in log, "the merge bounces nothing")
    one, merged = video_stream(T / "one.mp4"), video_stream(T / "m.mp4")
    h.check(one is not None and one == merged, "the merged video stream is the single record's, bit for bit (every frame the same)")
    a, b = samples(T / "one" / "audio.wav"), samples(T / "a" / "audio.wav")
    h.check(len(a) == len(b) and int(abs(a - b).max()) <= 1, f"the shards' bounce differs from the single record's by at most one step ({int(abs(a - b).max()) if len(a) == len(b) else 'lengths differ'})")

    # the single record's soundtrack alone, as a cache of its own: with it the merge is the single record's file
    snd = T / "sound"
    snd.mkdir()
    for f in ("audio.wav", "audio.json"):
        shutil.copyfile(T / "one" / f, snd / f)
    man = json.loads((T / "one" / "manifest.json").read_text(encoding="utf-8"))
    (snd / "manifest.json").write_text(json.dumps({"audio": man.get("audio")}), encoding="utf-8")
    code, log = run_cmd(h, record, SCENE, *FAST, "--cache-dir", T / "m2", "--merge", snd, T / "a.tar", T / "b.tar", "--out", T / "m2.mp4")
    h.check(code == 0, f"the merge with the single record's soundtrack: {log[-600:]}")
    h.equal(sha(T / "m2.mp4"), sha(T / "one.mp4"), "two shards + the same bounce, merged: the single-machine file byte for byte")

    code, log = run_cmd(h, record, SCENE, *FAST, "--cache-dir", T / "one", "--out", T / "again.mp4")
    h.check(code == 0 and "the soundtrack of this build is in the cache" in log, f"a record with every scene cached reuses the bounce too: {log[-400:]}")
    h.equal(sha(T / "again.mp4"), sha(T / "one.mp4"), "…and gives the same file again")
    shutil.rmtree(h.root / "out" / "shard", ignore_errors=True)
    return []
