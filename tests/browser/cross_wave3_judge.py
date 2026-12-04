"""
cross_wave3_judge — `reely judge` and `reely perfect --dry-run` on tests/cross_wave3.scene.js, a living-styles video:
the proxy renders its world changes, the judge clears the bar (every required measure passes, the score is at least the
bar's) and names each world's cost, and perfect has nothing to edit. SLOW: one proxy render and two judges (≈ 60 s).
"""
import json
import subprocess
import sys

SLOW = True
SCENE = "tests/cross_wave3.scene.js"


def run(h):
    src = (h.root / SCENE).read_text(encoding="utf-8")
    out = h.tmp / "judge"
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), "judge", str(h.root / SCENE), "--workers", "2", "--out", str(out), "--fresh"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=900)
    log = r.stdout + r.stderr
    rep = json.loads((out / "judge.latest.json").read_text(encoding="utf-8")) if (out / "judge.latest.json").is_file() else {}
    h.check(r.returncode == 0 and rep.get("pass"), f"judge: the video clears the bar: {log[-1500:]}")
    cost = next((m for m in rep.get("measures", []) if m["id"] == "cost"), {})
    h.equal(sorted(w["world"] for w in cost.get("worlds", [])), ["flat", "pixel", "watercolor"], "judge: the cost measure names each world")
    h.check((out / "cross_wave3.proxy.mp4").is_file() or any(out.glob("*.proxy.mp4")) or "proxy" in json.dumps(rep), "judge: a proxy was rendered")
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), "perfect", str(h.root / SCENE), "--dry-run", "--workers", "2", "--out", str(out)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=900)
    log = r.stdout + r.stderr
    h.check(r.returncode == 0 and "0 edit(s) written, 0 proposed" in log, f"perfect --dry-run: nothing to edit: {log[-1200:]}")
    h.equal((h.root / SCENE).read_text(encoding="utf-8"), src, "perfect --dry-run writes nothing")
