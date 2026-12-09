"""
direct_loop — `reely direct --loop --proxy-only` on tests/direct_green.scene.js (not a loop), end to end, ends green: the
loop step writes //@loop on, `loop: { seam: 'auto' }`, //@music … fit=on and takes scene 1's `intro: false` out (in a loop
it would make the wrap a hard cut); the build, check, perfect, proxy and qa pass; the loopqa step measures the seam and
passes (its numbers in direct.latest.json); the fingerprint passes. Then a loop left as it was written (fit=off: 6 s is
2.25 bars, the sound dips at the wrap) stops at the loopqa step with exit 10, loopqa's finding passed on and logged.
SLOW: one proxy render, a judge, two layout checks, two loopqa runs (≈ 2–3 min).
"""
import json
import subprocess
import sys

SLOW = True


def direct(h, scene, out, *args):
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), "direct", str(scene), "--proxy-only", "--workers", "1", "--out", str(out),
                        "--ledger", str(h.tmp / "ledger.json"), *map(str, args)], capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=1200)
    return r.returncode, r.stdout + r.stderr, json.loads((out / "direct.latest.json").read_text(encoding="utf-8"))


def run(h):
    src = (h.root / "tests/direct_green.scene.js").read_text(encoding="utf-8")
    scene = h.scene(src, "selftest_direct_loop")
    code, log, rep = direct(h, scene, h.tmp / "loop", "--loop")
    if not h.check(code == 0 and rep["outcome"] == "done", f"the run ends green: {code} {log[-2500:]}"):
        return
    h.equal([(s["step"], s["status"]) for s in rep["steps"]],
            [("deliver", "skipped"), ("loop", "ok"), ("narrate", "skipped"), ("build", "ok"), ("check", "ok"), ("perfect", "ok"), ("render", "ok"), ("qa", "ok"),
             ("loopqa", "ok"), ("fingerprint", "ok")], "every step, the loop and its seam among them")
    text = scene.read_text(encoding="utf-8")
    h.check("//@loop on" in text and "loop: { seam: 'auto' }" in text and "fit=on" in text and "intro: false" not in text, f"the file is a loop now:\n{text[:900]}")
    lq = rep.get("loopqa") or {}
    h.check(lq.get("ok") and lq["step"]["ok"] and lq["beat"]["bar_ok"] and lq["level"]["ok"], f"loopqa's numbers are logged and pass: {lq}")
    h.check(rep["loop"] is True, "the log says it was asked for a loop")

    # a loop that does not close (no fit: 6 s is 2.25 bars, the music thins at the wrap): the loopqa step stops the run (exit 10), its numbers logged — run as main()
    # runs it, the step alone (the judge in `perfect` would stop this one earlier, on its own loop measure)
    import argparse
    from tools import direct as D
    off = src.replace("//@texture static", "//@texture static\n//@loop on").replace("tempo=90 arp=off sub=off", "tempo=90 arp=off sub=off fit=off")
    off = off.replace("transition: { intro: false }, ", "")
    bad = h.scene(off, "selftest_direct_loop_off")
    out = h.tmp / "off"
    d = D.Direct(argparse.Namespace(scene=str(bad), out=str(out), deliver=None, proxy_only=True, loop=False, chrome=None), say=lambda s: None)
    try:
        d.step("loopqa", d.s_loopqa)
        code = d.finish(0, "done")
    except D.Stop as e:
        code = d.finish(e.code or D.EXIT["loopqa"], "loopqa")
    rep = json.loads((out / "direct.latest.json").read_text(encoding="utf-8"))
    h.check(code == 10 and rep["outcome"] == "loopqa" and rep["exit"] == 10, f"an off-beat loop stops at loopqa with exit 10: {code} {rep['outcome']}")
    last = rep["steps"][-1]
    lq = rep.get("loopqa") or {}
    h.check(last["step"] == "loopqa" and lq.get("errors") and any(lq["errors"][0][:40] in ln for ln in last["lines"]), f"the step passes loopqa's finding on: {last}")
    h.check(lq.get("ok") is False and lq.get("beat") and lq["beat"]["bar_ok"] is False, f"the numbers are logged (the wrap off the bar line): {lq}")
