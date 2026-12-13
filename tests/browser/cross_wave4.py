"""
cross_wave4 — wave 4's two halves on one narrated video (tests/cross_wave4.scene.js):
  concepts     `reely concepts "why do cats purr"` gives three concepts, the same bytes twice; the file follows concept 1
               (its style, palette, music line and arc)
  direct       `reely direct --proxy-only` runs every step green (the manifest is fresh: narrate passes without a take)
               and leaves the file and the ledger untouched
  reverse      its proxy carries the script: `reely reverse --out` writes the scene file and the manifest back byte for
               byte and names the narration audio as a reference; restored into tests/ it finds all three, unchanged
  fingerprint  no scene's layout equals a delivered one
SLOW: one proxy render, a judge, two layout checks (≈ 70 s).
"""
import json
import subprocess
import sys

SLOW = True
SCENE = "tests/cross_wave4.scene.js"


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
    manifest = (h.root / "tests/cross_wave4.narration.json").read_bytes()
    ledger = (h.root / "videos/.ledger.json").read_bytes()

    # ── concepts: three, deterministic, and this file is concept 1 ──
    c1, out1 = reely(h, "concepts", "why do cats purr", "--json", "--ledger", pinned_ledger(h))
    c2, out2 = reely(h, "concepts", "why do cats purr", "--json", "--ledger", pinned_ledger(h))
    h.check(c1 == 0 and out1 == out2, "concepts: the same output twice")
    try:
        got = json.loads(out1)
    except ValueError:
        got = None
    concepts = got if isinstance(got, list) else (got or {}).get("concepts", [])
    h.equal(len(concepts), 3, "concepts: three by default")
    if concepts:
        first = json.dumps(concepts[0])
        text = src.decode("utf-8")
        for want in ("blueprint", "candy", "crescendo", "mood=playful key=Eb tempo=117", "shorts"):
            h.check(want in first and want in text, f"the file follows concept 1: {want}")

    # ── direct: every step green ──
    out = h.tmp / "direct"
    code, log = reely(h, "direct", SCENE, "--proxy-only", "--workers", "2", "--out", out)
    rep = json.loads((out / "direct.latest.json").read_text(encoding="utf-8")) if (out / "direct.latest.json").is_file() else {}
    if not h.check(code == 0 and rep.get("outcome") == "done", f"direct: ends green: {code} {log[-2000:]}"):
        return
    h.equal([(s["step"], s["status"]) for s in rep["steps"]],
            [("deliver", "skipped"), ("narrate", "ok"), ("build", "ok"), ("check", "ok"), ("perfect", "ok"), ("render", "ok"), ("qa", "ok"), ("fingerprint", "ok")],
            "direct: every step, in order")
    h.check("0 edit(s) by reely perfect" in rep["steps"][4]["lines"][0], f"perfect had nothing to edit: {rep['steps'][4]['lines']}")
    h.check(not any("equals" in ln for ln in rep["steps"][7]["lines"]), f"fingerprint: no equal layout: {rep['steps'][7]['lines']}")
    h.equal(scene.read_bytes(), src, "direct: the scene file is untouched")
    h.equal((h.root / "videos/.ledger.json").read_bytes(), ledger, "direct: the ledger is untouched")

    # ── reverse: the proxy gives the file back byte for byte ──
    mp4 = rep.get("file")
    back = h.tmp / "back"
    code, log = reely(h, "reverse", mp4, "--out", f"{back}/")
    h.check(code == 0, f"reverse: exit 0: {log[-800:]}")
    h.check((back / "cross_wave4.scene.js").is_file() and (back / "cross_wave4.scene.js").read_bytes() == src, "reverse: the scene file, byte for byte")
    h.check((back / "cross_wave4.narration.json").is_file() and (back / "cross_wave4.narration.json").read_bytes() == manifest, "reverse: the manifest, byte for byte")
    h.check("narration-audio" in log and "not here" in log, f"reverse: the audio is named as a missing reference: {log[-600:]}")
    code, log = reely(h, "reverse", mp4)
    h.check(code == 0 and log.count("already there, byte for byte") == 2 and "found, sha256 matches" in log,
            f"reverse into tests/: the files and the audio are the ones recorded: {log[-800:]}")
