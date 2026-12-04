"""
reverse — the round trip: `record.py --proxy` embeds tests/reverse.scene.js and its narration manifest in the mp4, and
`reely reverse` writes both back byte for byte.

  embed       the proxy carries one `reely_script` tag; record.py proved its streams unchanged by the remux (its report
              lists their hashes), and a --no-script record of the same build has the same picture packets
  restore     `reely reverse x.mp4 --out <dir>/` → the scene file and the manifest, identical to the originals; again →
              "already there"; a scene file there that differs is not overwritten (exit 1); --show writes nothing
  tamper      a tag whose digest does not match is refused (exit 1) and nothing is written
  re-encoded  a re-encode drops the tag: the same file is then measured as any other mp4 — the hard cut into scene 2
              is found on its frame (within one), the opening wipe as a soft cut, and the scaffold builds
"""
import json
import subprocess
import sys


def run(h):
    from tools import reverse as R

    src, nar = h.root / "tests" / "reverse.scene.js", h.root / "tests" / "reverse.narration.json"
    mp4, bare = h.tmp / "rt.proxy.mp4", h.tmp / "bare.proxy.mp4"
    rec = lambda *extra: subprocess.run([sys.executable, str(h.root / "record.py"), str(src), "--proxy", "--workers", "1", "--name", "reverse_roundtrip", *extra],  # noqa: E731
                                        capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=600)
    r = rec("--out", str(mp4))
    if not h.check(r.returncode == 0 and mp4.is_file(), f"record.py --proxy runs: {(r.stderr or r.stdout)[-800:]}"):
        return
    h.check("script reverse.scene.js in the file" in r.stdout and "streams copied unchanged" in r.stdout, f"record.py says the script is in the file: {r.stdout[-700:]}")
    rep = json.loads((h.root / "out" / "reverse_roundtrip" / "proxy.latest.json").read_text(encoding="utf-8"))
    script = rep.get("script") or {}
    h.check(script.get("scene") == "reverse.scene.js" and script.get("source") == "file" and len(script.get("streams") or []) == 2,
            f"proxy.latest.json: the script, from the file, both streams proven unchanged: {script}")
    tag = R.read_tag(mp4)
    payload, problem = R.unpack(tag or "")
    h.check(problem is None and payload["digest"] == script.get("digest") and payload["build"]["path"] == "tests/reverse.scene.js" and payload["record"]["proxy"] is True,
            f"the tag unpacks, its digest is the report's: {problem}")
    r2 = rec("--out", str(bare), "--no-script")
    if h.check(r2.returncode == 0 and bare.is_file(), f"record.py --no-script runs: {(r2.stderr or r2.stdout)[-600:]}"):
        h.check(R.read_tag(bare) is None and "script " not in r2.stdout, "--no-script: no tag")
        v = lambda f: [x for x in R.stream_hashes(f) if x[1] == "v"]  # noqa: E731
        h.equal(v(bare), v(mp4), "the picture packets are the same with and without the script")
        again = h.tmp / "again.mp4"  # the embed itself on the bare file: both streams unchanged, the tag the same
        R.embed(bare, again, tag)
        h.check(R.stream_hashes(again) == R.stream_hashes(bare) and R.read_tag(again) == tag, "embedding the same script into the bare file changes no stream")

    rv = lambda *args: subprocess.run([sys.executable, str(h.root / "reely.py"), "reverse", *map(str, args)], capture_output=True, text=True, encoding="utf-8",  # noqa: E731
                                      errors="replace", cwd=str(h.root), timeout=300)
    dest = h.tmp / "back"
    r = rv(mp4, "--out", str(dest) + "/")
    h.check(r.returncode == 0 and "a Reely file" in r.stdout, f"reely reverse on the proxy: {r.stdout[-600:]}{r.stderr[-300:]}")
    h.check((dest / "reverse.scene.js").read_bytes() == src.read_bytes() if (dest / "reverse.scene.js").is_file() else False, "the scene file comes back byte for byte")
    h.check((dest / "reverse.narration.json").read_bytes() == nar.read_bytes() if (dest / "reverse.narration.json").is_file() else False, "…and so does the narration manifest")
    r = rv(mp4, "--out", dest / "reverse.scene.js")
    h.check(r.returncode == 0 and r.stdout.count("already there, byte for byte") == 2, f"a second time: both already there: {r.stdout[-400:]}")
    (dest / "reverse.scene.js").write_text("// mine\n", encoding="utf-8")
    r = rv(mp4, "--out", dest / "reverse.scene.js")
    h.check(r.returncode == 1 and "differs" in r.stdout and (dest / "reverse.scene.js").read_text(encoding="utf-8") == "// mine\n", f"a different file there is kept (exit 1): {r.stdout[-300:]}")
    r = rv(mp4, "--show")
    h.check(r.returncode == 0 and "reverse.narration.json" in r.stdout and "proxy" in r.stdout, f"--show lists what the file carries: {r.stdout[-400:]}")
    rep = json.loads((h.root / "out" / "reverse" / "reverse.latest.json").read_text(encoding="utf-8"))
    h.check(rep.get("kind") == "reely" and rep.get("digest") == payload["digest"], "out/reverse/reverse.latest.json records the restore")

    # a tag that was changed after record.py wrote it
    raw = json.loads(__import__("zlib").decompress(__import__("base64").b64decode(tag[len(R.PREFIX):])))
    raw["scene"]["text"] = raw["scene"]["text"].replace("Round Trip", "Round Trap")
    forged = h.tmp / "forged.mp4"
    R.embed(mp4, forged, R.PREFIX + __import__("base64").b64encode(__import__("zlib").compress(R.canonical(raw).encode("utf-8"))).decode())
    r = rv(forged, "--out", h.tmp / "forged" / "x.scene.js")
    h.check(r.returncode == 1 and "digest" in r.stdout and not (h.tmp / "forged").exists(), f"a forged script is refused and nothing written: {r.stdout[-400:]}")

    # re-encoded: no tag any more → measured as any other mp4
    plain = h.tmp / "reencoded.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp4), "-c:v", "libx264", "-crf", "23", "-c:a", "aac", str(plain)], check=True, timeout=120)
    h.check(R.read_tag(plain) is None, "a re-encode drops the tag")
    out = h.tmp / "scaffold" / "reencoded.scene.js"
    r = rv(plain, "--out", out)
    h.check(r.returncode == 0 and out.is_file(), f"the re-encoded file is scaffolded: {r.stdout[-500:]}")
    meas = json.loads((h.root / "out" / "reencoded" / "reverse.latest.json").read_text(encoding="utf-8"))
    boundary = payload["meta"]["sceneDurations"][0]
    cuts = [c["t"] for c in meas["cuts"]]
    hard = [c for c in meas["cuts"] if c["kind"] == "hard"]
    h.check(len(hard) == 1 and abs(hard[0]["frame"] - round(boundary * 24)) <= 1, f"the hard cut into scene 2 is found on its frame {round(boundary * 24)} (within one): {meas['cuts']}")
    h.check(all(c["kind"] == "soft" and c["t"] < 1 for c in meas["cuts"] if c not in hard), f"…and the opening wipe is a soft cut: {cuts}")
    if out.is_file():
        h.equal(h.problems(out), [], "the scaffold of the re-encoded proxy builds")
