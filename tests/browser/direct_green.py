"""
direct_green — `reely direct --proxy-only --deliver whatsapp` on tests/direct_green.scene.js, end to end, ends green:
//@deliver whatsapp is written under //@style, the narration is skipped (//@durations), the build and the check pass,
`reely perfect` clears the bar on the first judge with no edit, the proxy is the judge's (no second render, never a
full-size record), its frames and loudness pass, and no delivered layout is repeated. Then the same file against a ledger
that holds its own layout under another name stops at the fingerprint (exit 9), with the proxy reused.
SLOW: one proxy render, two judges, two layout checks (≈ 60 s).
"""
import json
import subprocess
import sys

SLOW = True


def direct(h, scene, out, *args):
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), "direct", str(scene), "--proxy-only", "--workers", "1", "--out", str(out), *map(str, args)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=900)
    return r.returncode, r.stdout + r.stderr, json.loads((out / "direct.latest.json").read_text(encoding="utf-8"))


def run(h):
    src = (h.root / "tests/direct_green.scene.js").read_text(encoding="utf-8")
    scene = h.scene(src, "selftest_direct_green")
    led = h.tmp / "ledger.json"
    code, log, rep = direct(h, scene, h.tmp / "green", "--deliver", "whatsapp", "--ledger", led)
    if not h.check(code == 0 and rep["outcome"] == "done", f"the run ends green: {code} {log[-2000:]}"):
        return
    h.equal([(s["step"], s["status"]) for s in rep["steps"]],
            [("deliver", "ok"), ("narrate", "skipped"), ("build", "ok"), ("check", "ok"), ("perfect", "ok"), ("render", "ok"), ("qa", "ok"), ("fingerprint", "ok")],
            "every step, in order")
    now = scene.read_text(encoding="utf-8")
    h.equal([ln for ln in now.split("\n") if ln not in src.split("\n")], ["//@deliver whatsapp"], "the only edit: //@deliver under //@style")
    h.check(now.split("\n").index("//@deliver whatsapp") == now.split("\n").index("//@style retro") + 1, "under //@style")
    h.check(rep["file"].endswith("selftest_direct_green.proxy.mp4") and "rendered by the judge" in rep["steps"][5]["lines"][0], f"the judge's proxy is the render: {rep['steps'][5]}")
    h.check(not (h.root / "out/selftest_direct_green/selftest_direct_green.mp4").exists(), "no full-size record")
    h.check("0 edit(s) by reely perfect" in rep["steps"][4]["lines"][0], f"perfect had nothing to fix: {rep['steps'][4]['lines']}")
    h.check("✓ direct: every step passed" in log and "without --proxy-only" in log, f"the last lines say what is next: {log[-500:]}")

    # the same layout, delivered under another name: the fingerprint stops the run
    other = h.scene(src, "selftest_direct_twin")
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), "fingerprint", str(other), "--add", "--ledger", str(led)], capture_output=True, text=True,
                       encoding="utf-8", errors="replace", cwd=str(h.root), timeout=300)
    h.check(r.returncode == 0, f"the twin is recorded: {r.stdout[-400:]}{r.stderr[-400:]}")
    code, log, rep = direct(h, scene, h.tmp / "twin", "--ledger", led)
    h.check(code == 9 and rep["outcome"] == "fingerprint", f"an equal delivered layout stops at the fingerprint with exit 9: {code} {log[-1500:]}")
    h.check(any("selftest_direct_twin" in ln for ln in rep["steps"][-1]["lines"]), f"it names the delivered video: {rep['steps'][-1]['lines']}")
    h.check("rendered by the judge" in rep["steps"][5]["lines"][0] and "rendering the proxy" not in log, "the proxy of the unchanged build is reused")
