#!/usr/bin/env python3
"""
shard_test.py — scenes rendered across machines (tools/shard.py, tools/cache.py, record.py --shard / --merge; stage 23 of
PROGRAM.md), without a browser.

  plan        longest processing time first: every scene in exactly one shard, the same plan for the same costs (any
              machine), balanced (no shard over the lightest by more than its largest scene), empty shards when N > scenes
  weights     a 2D style weighs its frames alike; a realistic shot by the subjects it names (not its word anchors), a
              subject written as an expression at the flat rate; measured seconds (render.latest.json) win
  cache       export → a tar with each segment's fingerprint and sha256; merge takes a segment only for the scene whose
              fingerprint this build gives it, skips what is already there, refuses a damaged bundle and a proxy's
              segments in a full record; a folder (out/<name>/ or the cache itself) is a source too
  record.py   --shard K/N with K out of range, --shard with --scenes, --merge with --no-cache: one line, before any build
Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import json
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
from tools import shard  # noqa: E402

FAILED = []


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


# ── plan ─────────────────────────────────────────────────────────────────
costs = [60, 72, 60, 60]
p2 = shard.plan(costs, 2)
check(p2 == [[1, 3], [0, 2]], f"four scenes on two shards: the longest first onto the lighter shard ({p2})")
check(p2 == shard.plan(list(costs), 2), "the same costs give the same plan")
for n in (1, 2, 3, 5, 7):
    import random
    rng = random.Random(n)
    cs = [rng.randint(10, 500) for _ in range(23)]
    pl = shard.plan(cs, n)
    flat = sorted(s for sh in pl for s in sh)
    check(flat == list(range(23)), f"n={n}: every scene in exactly one shard")
    loads = [sum(cs[s] for s in sh) for sh in pl]
    check(max(loads) - min(loads) <= max(cs), f"n={n}: balanced within the largest scene ({loads})")
check(shard.plan([5, 5], 4)[2:] == [[], []], "more shards than scenes: the rest are empty")
check(shard.parse_shard("2/4") == (2, 4) and shard.parse_shard(" 1 / 1 ") == (1, 1), "K/N is read")
for bad in ("0/2", "3/2", "2", "a/b", ""):
    try:
        shard.parse_shard(bad)
        check(False, f"{bad!r} is refused")
    except ValueError as e:
        check("K/N" in str(e), f"{bad!r}: the message names the form")

# ── weights ──────────────────────────────────────────────────────────────
check(shard.scene_weights("anything", "flat", 3) == [shard.WEIGHT_2D] * 3, "a 2D style: every frame weighs the same")
check(shard.scene_weights(None, "three3d", 2) == [shard.WEIGHT_GPU] * 2, "a GPU style")
REAL = """Reel.video({ scenes: [
  { say: 'a penguin', shot: 'snow, dawn, drift' },
  { say: 'b', shot: { subject: 'woman', set: 'studio', focus: [['@woman', 'subject'], ['@man', 'eye']] } },
  { say: 'c', shot: 'man and dog in the street, slow push-in, rack focus on @penguin' },
  { say: 'd', shot: { subject: crowd, set: 'snow' } },
  { say: 'e', title: 'no shot' },
] });"""
w = shard.scene_weights(REAL, "realistic", 5)
B = shard.WEIGHT_REAL
check(w[0] == B, f"a shot of a place: the base weight ({w[0]})")
check(w[1] == B + shard.SUBJECT_COST["woman"], f"an object shot: its subject only, not the focus track's anchors ({w[1]})")
check(w[2] == B + shard.SUBJECT_COST["man"] + shard.SUBJECT_COST["dog"], f"a sentence: the subjects it names, not its anchor @penguin ({w[2]})")
check(w[3] == B + shard.SUBJECT_EXPR, f"a subject written as an expression ({w[3]})")
check(w[4] == B, "a scene without a shot")
tmp = Path(tempfile.mkdtemp(prefix="reely-shard-test-"))
rep = tmp / "render.latest.json"
rep.write_text(json.dumps({"scenes": [{"scene": 1, "frames": 10, "seconds": 2.0}, {"scene": 2, "frames": 20, "seconds": None}, {"scene": 3, "frames": 10, "seconds": 1.0}]}))
m = shard.measured_costs([rep], [10, 20, 10])
check(m == [2000.0, 4000.0, 1000.0], f"measured: ms a frame × frames, the median where a scene was cached ({m})")
check(shard.measured_costs([tmp / "render.latest.json"], [10, 20, 10])[0] == 2000.0, "measured seconds are read")

# ── the cache: export, merge ─────────────────────────────────────────────
def cache(dirname, segs, settings=None):
    d = tmp / dirname
    d.mkdir(parents=True)
    keys = {}
    for idx, (key, data) in segs.items():
        (d / f"seg_{idx:02d}.mp4").write_bytes(data)
        if key:
            keys[str(idx)] = key
    (d / "manifest.json").write_text(json.dumps({"settings": settings or {"fps": 24}, "page": "p1", "keys": keys}))
    return d


a = cache("a/.record", {0: ("k0", b"zero"), 1: ("k1", b"one"), 3: (None, b"no key: half-written")})
b = cache("b", {2: ("k2", b"two"), 3: ("k3-old", b"three, another revision")})
tar = tmp / "b.tar"
idx = shard.export(b, tar, video="x")
check([e["index"] for e in idx["entries"]] == [2, 3] and idx["format"] == "reely-cache/1", "export: every segment with a fingerprint")
with tarfile.open(tar) as t:
    names = t.getnames()
check(names[0] == "reely-cache.json" and len(names) == 3, f"the tar: index first, then the segments ({names})")
check(shard.cached(a) and [e["index"] for e in shard.cached(a)] == [0, 1], "a segment without a fingerprint is not offered")
keys = ["k0", "k1", "k2", "k3"]
work = tmp / "m"
taken = shard.merge(work, [tmp / "a", tar], keys)
check(sorted(taken) == [0, 1, 2], f"merge: the matching segments (from out/<name>/ and a tar), not scene 4 of another revision ({taken})")
check((work / "seg_02.mp4").read_bytes() == b"two" and not (work / "seg_03.mp4").exists(), "the bytes arrive; the stale one stays out")
man = shard.read_manifest(work)
check(man["keys"] == {"0": "k0", "1": "k1", "2": "k2"} and man["settings"] == {"fps": 24}, "the manifest carries the fingerprints and the settings")
again = shard.merge(work, [tar], keys)
check(again == {2: str(tar)}, "a second merge finds the segment already there")
loose = shard.merge(tmp / "loose", [tar], None)
check(sorted(loose) == [2, 3], "without keys (reely cache import) every offered segment is taken")
bad = tmp / "bad.tar"
with tarfile.open(tar) as t, tarfile.open(bad, "w") as o:
    for mem in t.getmembers():
        data = t.extractfile(mem).read()
        if mem.name.endswith(".mp4") and mem.name.startswith("seg_02"):
            data = b"TWO"
        mem.size = len(data)
        import io
        o.addfile(mem, io.BytesIO(data))
try:
    shard.merge(tmp / "m2", [bad], keys)
    check(False, "a damaged bundle is refused")
except ValueError as e:
    check("sha256" in str(e), f"a damaged bundle: {e}")
check(not (tmp / "m2" / "seg_02.mp4").exists(), "nothing of a damaged segment is left behind")
ptar = tmp / "p.tar"
shard.export(b, ptar, proxy=True)
try:
    shard.merge(tmp / "m3", [ptar], keys)
    check(False, "a proxy bundle into a full record is refused")
except ValueError as e:
    check("proxy" in str(e), f"proxy vs full: {e}")
try:
    shard.merge(tmp / "m4", [tmp / "nowhere"], keys)
    check(False, "a folder without a cache is refused")
except ValueError as e:
    check("no scene cache" in str(e), f"no cache: {e}")

# ── the soundtrack travels with the cache ────────────────────────────────
snd = cache("snd", {0: ("k0", b"zero")})
(snd / "audio.wav").write_bytes(b"RIFF-bounce")
(snd / "audio.json").write_text('{"lufs": -16}')
man = shard.read_manifest(snd)
man["audio"] = {"page": "page-1", "sha256": shard.sha256(snd / "audio.wav")}
shard.write_manifest(snd, man)
star = tmp / "snd.tar"
check(shard.export(snd, star)["audio"]["page"] == "page-1", "export: the bounce goes with its page")
t1 = shard.merge(tmp / "s1", [star], ["k0"], page="page-1")
check(t1.get("audio") == str(star) and (tmp / "s1" / "audio.wav").read_bytes() == b"RIFF-bounce", "merge: the bounce of this page is taken")
check(shard.read_manifest(tmp / "s1")["audio"]["page"] == "page-1", "…and recorded in the manifest")
t2 = shard.merge(tmp / "s2", [star], ["k0"], page="page-2")
check("audio" not in t2 and not (tmp / "s2" / "audio.wav").exists(), "a bounce of another page (another build) is not taken")
(snd / "audio.wav").write_bytes(b"RIFF-changed")
check(shard.cached_audio(snd) is None and shard.export(snd, tmp / "snd2.tar")["audio"] is None, "a bounce whose bytes no longer match is not offered")

# ── reely cache (the tool) ───────────────────────────────────────────────
r = subprocess.run([sys.executable, str(ROOT / "reely.py"), "cache", "export", str(tmp / "a"), "--out", str(tmp / "a.tar")], capture_output=True, text=True, cwd=str(ROOT))
check(r.returncode == 0 and "2 segment(s)" in r.stdout, f"reely cache export: {r.stdout}{r.stderr}")
r = subprocess.run([sys.executable, str(ROOT / "reely.py"), "cache", "import", str(tmp / "c"), str(tmp / "a.tar"), "--cache-dir", str(tmp / "c")], capture_output=True, text=True, cwd=str(ROOT))
check(r.returncode == 0 and (tmp / "c" / "seg_01.mp4").read_bytes() == b"one", f"reely cache import: {r.stdout}{r.stderr}")
r = subprocess.run([sys.executable, str(ROOT / "reely.py"), "cache", "ls", str(tmp / "c")], capture_output=True, text=True, cwd=str(ROOT))
check(r.returncode == 0 and "2 cached segment(s)" in r.stdout, f"reely cache ls: {r.stdout}{r.stderr}")

# ── record.py refuses what cannot work, before any build ─────────────────
for args, want in ((["--shard", "3/2"], "1 ≤ K ≤ N"), (["--shard", "1/2", "--scenes", "1"], "--scenes / --shard"),
                   (["--merge", "x.tar", "--no-cache"], "drop --no-cache"), (["--costs", "r.json"], "give --shard")):
    r = subprocess.run([sys.executable, str(ROOT / "record.py"), str(ROOT / "tests/shard.scene.js"), *args], capture_output=True, text=True, cwd=str(ROOT), timeout=60)
    check(r.returncode != 0 and want in (r.stdout + r.stderr), f"record.py {' '.join(args)}: {(r.stdout + r.stderr).strip()[-200:]}")

import shutil  # noqa: E402
shutil.rmtree(tmp, ignore_errors=True)
print("✓ shard_test" if not FAILED else f"✗ shard_test: {len(FAILED)} failure(s)")
sys.exit(1 if FAILED else 0)
