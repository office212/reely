"""
cross_wave4_director_reverse — a loop scaffolded by `reely concepts`, filled by hand (tests/cross_wave4_director_reverse.scene.js):
  concepts  the file's meta is concept 1's scaffold for "the water cycle loops forever" (glossy, sunset, the dreamy line, //@loop on)
  direct    `reely direct --proxy-only` ends green: the judge runs loopqa on the seam, the fingerprint finds no equal layout
  reverse   the proxy restores the file byte for byte; re-encoded without its metadata (an upload) it is measured as any mp4:
            two hard cuts at 4.00 s and 8.00 s, //@durations 4, 4, 4, and the scaffold builds
SLOW: one proxy render, a judge, two layout checks (≈ 70 s).
"""
import json
import subprocess
import sys

SLOW = True
SCENE = "tests/cross_wave4_director_reverse.scene.js"


def reely(h, *args, timeout=900):
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), *map(str, args)], capture_output=True, text=True, encoding="utf-8", errors="replace",
                       cwd=str(h.root), timeout=timeout)
    return r.returncode, r.stdout + r.stderr


def pinned_ledger(h):
    """The ledger's baseline entries only (the videos delivered before it existed): the concepts this file was chosen from
    stay the same when a later video is delivered."""
    led = json.loads((h.root / "videos/.ledger.json").read_text(encoding="utf-8"))
    led["videos"] = [v for v in led["videos"] if v.get("baseline")]
    path = h.tmp / "baseline.ledger.json"
    path.write_text(json.dumps(led), encoding="utf-8")
    return path


def run(h):
    scene = h.root / SCENE
    src = scene.read_bytes()
    text = src.decode("utf-8")

    code, out = reely(h, "concepts", "the water cycle loops forever", "--json", "--ledger", pinned_ledger(h))
    first = json.loads(out)["concepts"][0] if code == 0 else {}
    h.check(first.get("angle") == "loop", f"concept 1 is the loop: {json.dumps(first)[:300]}")
    for line in ("//@style glossy", "//@palette sunset", "//@music mood=dreamy key=Eb tempo=63 arp=on sub=off", "//@loop on", "tension: 'pulse'"):
        h.check(line in text, f"the file keeps concept 1's {line}")

    out = h.tmp / "direct"
    code, log = reely(h, "direct", SCENE, "--proxy-only", "--workers", "2", "--out", out)
    rep = json.loads((out / "direct.latest.json").read_text(encoding="utf-8")) if (out / "direct.latest.json").is_file() else {}
    if not h.check(code == 0 and rep.get("outcome") == "done", f"direct: ends green: {code} {log[-2000:]}"):
        return
    h.check("no layout repeats" in " ".join(rep["steps"][-1]["lines"]), f"fingerprint: nothing delivered resembles it: {rep['steps'][-1]['lines']}")
    h.equal(scene.read_bytes(), src, "direct: the scene file is untouched")

    mp4 = rep["file"]
    back = h.tmp / "back"
    code, log = reely(h, "reverse", mp4, "--out", f"{back}/")
    h.check(code == 0 and (back / scene.name).is_file() and (back / scene.name).read_bytes() == src, f"reverse: byte for byte: {log[-600:]}")

    bare = h.tmp / "upload.mp4"
    r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", mp4, "-map_metadata", "-1", "-c:v", "libx264", "-crf", "30", "-c:a", "aac", str(bare)], capture_output=True, text=True)
    if not h.check(r.returncode == 0, f"re-encode: {r.stderr[-300:]}"):
        return
    guess = h.tmp / "upload.scene.js"
    code, log = reely(h, "reverse", bare, "--out", guess)
    h.check(code == 0 and "no Reely script" in log, f"reverse: a bare mp4 is measured: {log[-600:]}")
    rep = json.loads((h.root / "out/upload/reverse.latest.json").read_text(encoding="utf-8"))
    h.equal([(c["t"], c["kind"]) for c in rep["cuts"]], [(4.0, "hard"), (8.0, "hard")], "reverse: the two hard cuts, on their frames")
    h.check("//@durations 4, 4, 4" in guess.read_text(encoding="utf-8"), "reverse: three 4 s scenes")
    h.equal(h.problems(guess), [], "reverse: the scaffold builds")
