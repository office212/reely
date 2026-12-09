"""
`reely bench --quick --check` (tools/bench.py): every style's draw time at 1080×1920 against its budget in
styles/budgets.json, normalised by the calibration loop measured in the same run, so a slower machine does not fail
falsely; CI machines get a tolerance of 1.4 on top of the budgets' own 1.5× headroom.

  runs      every style the bench measures is measured (a draw median > 0 ms each) and the calibration loop ran
  budgets   no style is over its budget and none is without one (a new style adds its own: `reely bench --write-budgets`)
"""
import json
import subprocess
import sys

TOLERANCE = "1.4"


def run(h):
    c = subprocess.run([sys.executable, str(h.root / "reely.py"), "bench", "--quick", "--check", "--tolerance", TOLERANCE],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=1200)
    h.out("bench.log").write_text(c.stdout + c.stderr, encoding="utf-8")
    rep_file = h.root / "out" / "bench" / "bench.quick.json"
    rep = json.loads(rep_file.read_text(encoding="utf-8")) if rep_file.is_file() else {}
    sys.path.insert(0, str(h.root))
    from tools import bench
    want = bench.styles_on_disk(h.root)
    got = rep.get("styles") or {}
    h.check(sorted(got) == sorted(want), f"every style measured: {sorted(got)} against {want}")
    h.check(all((got[s].get("draw") or {}).get("median", 0) > 0 for s in got), f"a draw time for each: {[(s, got[s].get('draw')) for s in got]}")
    h.check((rep.get("calibration") or 0) > 0, f"the calibration loop ran ({rep.get('calibration')})")
    h.check(c.returncode == 0, f"every style inside its budget × {TOLERANCE} (exit {c.returncode}):\n"
            + "\n".join(ln for ln in c.stdout.splitlines() if "✗" in ln)[:2000] + (c.stderr[-800:] if c.returncode == 2 else ""))
