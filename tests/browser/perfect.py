"""
perfect — `reely perfect`'s loop end to end on copies of two fixtures (proxy render → judge → edit → re-render).

  boil   tests/perfect_boil.scene.js fails the bar on one thing: //@texture live boils. --dry-run prints the edit and
         writes nothing; the run makes one edit (//@texture static), and the second judge passes. --undo puts the file back.
  tail   tests/texture_cost.scene.js narrated with --estimate --tail 2.2: 2.2 s of dead air after every scene's last word,
         and three blocks timed `at: '@word'` that arrive late. One pass: pace: 'tight' on the three scenes, `land:` on
         the three blocks, then `reely narrate` again with the options that made the manifest (the pace changed). The
         second judge passes dead air and sync; what is left (the opening wipe's flat frame 0) is listed for a person.
The narration text, the titles and the blocks' content are never touched. SLOW: four proxy renders and judges (≈ 90 s).
"""
import json
import re
import subprocess
import sys

SLOW = True


def perfect(h, scene, out, *args):
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), "perfect", str(scene), "--workers", "1", "--out", str(out), *args],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=900)
    return r.returncode, r.stdout + r.stderr


def says(src):
    """Everything perfect must not edit: the says, the titles and every label."""
    return sorted(re.findall(r"(?:say|title|text|label): ('[^']*'|\"[^\"]*\")", src))


def run(h):
    # ── boil ──
    src = (h.root / "tests/perfect_boil.scene.js").read_text(encoding="utf-8")
    scene = h.scene(src, "selftest_perfect_boil")
    out = h.tmp / "boil"
    code, log = perfect(h, scene, out, "--dry-run")
    h.check(code == 1 and "+//@texture static" in log and "-//@texture live" in log, f"--dry-run prints the diff: {log[-800:]}")
    h.equal(scene.read_text(encoding="utf-8"), src, "--dry-run writes nothing")
    code, log = perfect(h, scene, out)
    rep = json.loads((out / "perfect.latest.json").read_text(encoding="utf-8"))
    if not h.check(code == 0 and rep["pass"], f"the boil converges: {log[-1200:]}"):
        return
    h.equal([(e["pass"], e["measure"], e["fix"]) for e in rep["edits"]], [(1, "cost", {"type": "texture", "scene": 1})], "one edit, caused by the cost measure")
    h.equal(rep["passes"], 2, "in one pass: the second judge passes")
    now = scene.read_text(encoding="utf-8")
    changed = [(x, y) for x, y in zip(src.split("\n"), now.split("\n")) if x != y]
    h.equal((changed, now.count("\n")), ([("//@texture live", "//@texture static")], src.count("\n")), "the only change is the texture line")
    code, log = perfect(h, scene, out, "--undo")
    h.check(code == 0 and scene.read_text(encoding="utf-8") == src, f"--undo puts the file back: {log[-400:]}")

    # ── tail ──
    src = (h.root / "tests/texture_cost.scene.js").read_text(encoding="utf-8").replace("texture_cost.narration.json", "selftest_perfect_tail.narration.json")
    scene = h.scene(src, "selftest_perfect_tail")
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), "narrate", str(scene), "--estimate", "--tail", "2.2"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=300)
    if not h.check(r.returncode == 0, f"narrate --estimate --tail 2.2: {r.stdout[-400:]}{r.stderr[-400:]}"):
        return
    out = h.tmp / "tail"
    code, log = perfect(h, scene, out, "--passes", "2")
    rep = json.loads((out / "perfect.latest.json").read_text(encoding="utf-8"))
    kinds = [(e["pass"], e["fix"]["type"], e["fix"].get("scene")) for e in rep["edits"]]
    h.equal(kinds, [(1, "pace", 1), (1, "pace", 2), (1, "pace", 3), (1, "land", 1), (1, "land", 2), (1, "land", 3), (1, "narrate", None)],
            "pass 1: pace on the three tails, land on the three late blocks, then a re-narration")
    h.equal(rep["edits"][-1]["fix"]["args"], ["--estimate", "--rate", "155", "--lead", "0.9", "--tail", "2.2"], "narrated again the way the manifest was made")
    now = scene.read_text(encoding="utf-8")
    h.equal(says(now), says(src), "the says, titles and labels are untouched")
    h.check(now.count("pace: 'tight'") == 3 and "land: '@sunlight'" in now and "land: '@ten-0.3'" in now and "land: '@blue'" in now, "the edits are in the file")
    man = json.loads((h.tmp / "selftest_perfect_tail.narration.json").read_text(encoding="utf-8"))
    h.check(man["revision"] == 2 and all(abs(s.get("tail", 0) - 0.1) < 1e-6 for s in man["scenes"]), f"the manifest is timed for the tight pace: {[s.get('tail') for s in man['scenes']]}")
    h.equal(rep["passes"], 2, "two passes: the edits, then the judge that sees them")
    h.check(any(ln.startswith("  ✓ dead air") for ln in log.splitlines()) and any(ln.startswith("  ✓ sync") for ln in log.splitlines()),
            f"the second judge passes dead air and sync: {log[-1500:]}")
    h.check(any(x.startswith("hook:") for x in rep["human"]), f"the flat frame 0 of the opening wipe is a person's to fix: {rep['human']}")
