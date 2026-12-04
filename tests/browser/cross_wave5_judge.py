"""
cross_wave5_judge — `reely judge` on tests/cross_wave5.scene.js: the droste loop under a time map renders as a proxy and
clears the bar (the loop seam on the recorded file, the layout, the hook). SLOW: one proxy render and a judge (≈ 40 s).
"""
import json
import subprocess
import sys

SLOW = True
SCENE = "tests/cross_wave5.scene.js"


def run(h):
    out = h.tmp / "judge"
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), "judge", str(h.root / SCENE), "--workers", "2", "--out", str(out), "--fresh"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=900)
    log = r.stdout + r.stderr
    rep = json.loads((out / "judge.latest.json").read_text(encoding="utf-8")) if (out / "judge.latest.json").is_file() else {}
    h.check(r.returncode == 0 and rep.get("pass"), f"judge: the video clears the bar: {log[-1500:]}")
    loop = next((m for m in rep.get("measures", []) if m["id"] == "loop"), {})
    h.check(loop.get("pass") is True, f"judge: the loop seam passes on the proxy: {loop}")
