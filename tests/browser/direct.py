"""
direct — where `reely direct` stops, and `reely fingerprint` against a ledger of its own (the green run end to end is
tests/browser/direct_green.py, SLOW).

  build        a scene file with an unknown key: direct stops at build (exit 4) with the build's own line; nothing after it runs
  deliver      --deliver whatsapp on a file that says //@deliver tiktok: stops before anything is built (exit 4), the file untouched
  check        a fixture whose camera carries a label out of the frame: stops at check (exit 5) with the ✗ layout lines
  fingerprint  the same layout under another name fails (exit 1) and names the delivered video and scene; --add refuses it,
               --force records it; a video is never compared with itself; the same blocks in other slots pass; two equal
               baseline videos are advisory (exit 0); the measurement is the same on a second run
Every run writes direct.latest.json with the steps and the outcome. No proxy and no full record is made here.
"""
import json
import subprocess
import sys


def reely(h, *args, timeout=600):
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), *map(str, args)], capture_output=True, text=True, encoding="utf-8", errors="replace",
                       cwd=str(h.root), timeout=timeout)
    return r.returncode, r.stdout + r.stderr


def direct(h, scene, out, *args):
    code, log = reely(h, "direct", scene, "--proxy-only", "--out", out, "--ledger", h.tmp / "ledger.json", *args)
    try:
        rep = json.loads((out / "direct.latest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        rep = None
    return code, log, rep


def run(h):
    green = (h.root / "tests/direct_green.scene.js").read_text(encoding="utf-8")

    # ── build ──
    scene = h.scene(green.replace("decor: false, title: { text: 'Then", "decor: false, camra: 'push-in', title: { text: 'Then"), "selftest_direct_build")
    code, log, rep = direct(h, scene, h.tmp / "build")
    h.check(code == 4 and rep and rep["outcome"] == "build" and rep["exit"] == 4, f"an unknown key stops at build with exit 4: {code} {log[-800:]}")
    if rep:
        h.equal([(s["step"], s["status"]) for s in rep["steps"]], [("deliver", "skipped"), ("narrate", "skipped"), ("build", "stopped")], "nothing after the build ran")
        h.check(any("did you mean 'camera'" in ln for ln in rep["steps"][-1]["lines"]), f"the build's own line is passed on: {rep['steps'][-1]['lines']}")
    h.check("→ fix these in" in log, f"it says what to do: {log[-600:]}")

    # ── deliver ──
    src = green.replace("//@texture static", "//@texture static\n//@deliver tiktok")
    scene = h.scene(src, "selftest_direct_deliver")
    code, log, rep = direct(h, scene, h.tmp / "deliver", "--deliver", "whatsapp")
    h.check(code == 4 and rep and rep["outcome"] == "deliver", f"a //@deliver conflict stops first: {code} {log[-600:]}")
    h.check("//@deliver tiktok" in log and "whatsapp" in log, f"the conflict names both targets: {log[-600:]}")
    h.equal(scene.read_text(encoding="utf-8"), src, "the file is untouched")

    # ── check ──
    scene = h.scene((h.root / "tests/camera_safe_bad.scene.js").read_text(encoding="utf-8"), "selftest_direct_check")
    code, log, rep = direct(h, scene, h.tmp / "check")
    h.check(code == 5 and rep and rep["outcome"] == "check", f"a layout error stops at check with exit 5: {code} {log[-800:]}")
    if rep:
        h.equal([s["step"] for s in rep["steps"]], ["deliver", "narrate", "build", "check"], "perfect, render, qa and fingerprint did not run")
        h.check(any(ln.startswith("✗ layout:") and "button column" in ln for ln in rep["steps"][-1]["lines"]), f"the ✗ layout lines are logged: {rep['steps'][-1]['lines']}")
    h.check(not (h.root / "out/selftest_direct_check/selftest_direct_check.proxy.mp4").exists(), "no proxy was rendered")

    # ── narrate: a missing manifest is made (--estimate), then the same layout error stops the check ──
    src = (h.root / "tests/camera_safe_bad.scene.js").read_text(encoding="utf-8")
    src = src.replace("//@durations 4.5, 3", "//@narration selftest_direct_narr.narration.json")
    src = src.replace("title: 'A *swing*',", "title: 'A *swing*',\n        say: 'The sun swings away to the left and then it comes back again.',")
    src = src.replace("title: 'No *swing*',", "title: 'No *swing*', say: 'Here it stays in the middle.',")
    scene = h.scene(src, "selftest_direct_narr")
    code, log, rep = direct(h, scene, h.tmp / "narr", "--estimate")
    h.check(code == 5 and rep and [(s["step"], s["status"]) for s in rep["steps"]][1:] == [("narrate", "ok"), ("build", "ok"), ("check", "stopped")],
            f"the missing manifest is narrated, then the check stops: {code} {log[-1200:]}")
    h.check((h.tmp / "selftest_direct_narr.narration.json").is_file() and "--estimate" in log, "narrated with --estimate")
    code, log, rep = direct(h, scene, h.tmp / "narr")
    h.check(code == 5 and rep and "matches the scene file" in rep["steps"][1]["lines"][0], f"a manifest that matches is left alone: {rep and rep['steps'][1]}")

    # ── fingerprint ──
    led = h.tmp / "fp.json"
    a = h.scene(green, "selftest_fp_a")
    b = h.scene(green, "selftest_fp_b")
    code, log = reely(h, "fingerprint", a, "--add", "--ledger", led)
    h.check(code == 0 and "added selftest_fp_a" in log, f"--add records a: {log[-400:]}")
    code, log = reely(h, "fingerprint", b, "--ledger", led)
    h.check(code == 1 and "scene 1's layout equals scene 1 of 'selftest_fp_a'" in log and "scene 2's layout equals scene 2 of 'selftest_fp_a'" in log,
            f"the same layout under another name fails, naming the video and scene: {log[-800:]}")
    code, log = reely(h, "fingerprint", b, "--add", "--ledger", led)
    h.check(code == 1 and "not recorded" in log and "selftest_fp_b" not in led.read_text(encoding="utf-8"), f"--add refuses it: {log[-400:]}")
    code, log = reely(h, "fingerprint", a, "--check", "--ledger", led)
    h.check(code == 0 and "✓ fingerprint" in log, f"a video is never compared with itself: {log[-400:]}")
    moved = h.scene(green.replace("slot: 'top'", "slot: 'left'").replace("slot: 'bottom'", "slot: 'right'").replace("block: { type: 'flow', steps: steps('ink', 'press', 'sheet', 'stack'), at: 0 }",
                                                                                                                   "block: { type: 'flow', direction: 'right', steps: steps('ink', 'press', 'dry'), at: 0, slot: 'top' }"), "selftest_fp_c")
    code, log = reely(h, "fingerprint", moved, "--ledger", led, "--json")
    res = json.loads(log[log.index("["):]) if "[" in log else []
    h.check(code == 0 and res and not [f for f in res[0]["findings"] if f["level"] == "error"], f"the same blocks in other slots are not equal: {log[-600:]}")
    code, log = reely(h, "fingerprint", b, "--add", "--force", "--ledger", led)
    h.check(code == 1 and "added selftest_fp_b" in log, f"--force records it (the exit still says it repeats): {log[-400:]}")
    base = h.tmp / "base.json"
    code, log = reely(h, "fingerprint", a, b, "--add", "--baseline", "--ledger", base)
    h.check(code == 0 and "advisory" in log, f"two equal baseline videos: advisory warnings, exit 0: {log[-600:]}")
    first = json.loads(base.read_text(encoding="utf-8"))
    code, _ = reely(h, "fingerprint", a, b, "--add", "--baseline", "--ledger", base)
    h.check(code == 0 and json.loads(base.read_text(encoding="utf-8")) == first, "measured again: the same ledger (re-adding replaces in place)")
