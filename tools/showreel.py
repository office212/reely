#!/usr/bin/env python3
"""
showreel.py — `reely showreel`: the ten-production benchmark, run unattended.

    reely showreel                 every production in showreel/showreel.json
    reely showreel --only 03,07    only these (by number)
    reely showreel --list          the productions and whether their scene file exists; runs nothing

Per production, in order (a failing step stops that production; the next one runs):
  build    build.py on the scene file
  check    `reely check` (sheet.py --no-live --bench 1): 0 layout errors
  proxy    the 540×960 proxy (record.py --proxy; reused when it is of this build)
  judge    `reely judge --no-render`: clears judge.bar.json
  loopqa   `reely loopqa` — only when the entry says loop: true
A missing scene file is "not produced yet": a failure, named as such.

One line per step, a table at the end, out/showreel/showreel.latest.json (format reely-showreel-run/1).
Exit codes: 0 every selected production passes · 1 one or more fail · 2 cannot run (no or bad showreel.json, --only names none).
"""
import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "the ten-production benchmark: build → check → proxy → judge → loopqa per production of showreel/showreel.json; a table and out/showreel/showreel.latest.json (--only NN,NN · --list)"

MANIFEST = ROOT / "showreel" / "showreel.json"
OUT = ROOT / "out" / "showreel"
FORMAT = "reely-showreel-run/1"
NOT_PRODUCED = "not produced yet"


def load(path=MANIFEST):
    """showreel.json → the list of productions (each with id, slug, title, scene, loop, deliver). ValueError on a bad file."""
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise ValueError(f"{path}: cannot read it — {e}")
    prods = data.get("productions") if isinstance(data, dict) else None
    if not isinstance(prods, list) or not prods:
        raise ValueError(f"{path}: no 'productions' list")
    for i, p in enumerate(prods):
        miss = [k for k in ("id", "slug", "title", "scene", "loop", "deliver") if k not in p]
        if miss:
            raise ValueError(f"{path}: production {i + 1} lacks " + ", ".join(miss))
    return prods


def select(prods, only):
    """--only '3,07' → the productions with those numbers (in the manifest's order). ValueError when one is unknown."""
    if not only:
        return list(prods)
    want = {s.strip().zfill(2) for s in only.split(",") if s.strip()}
    have = {p["id"] for p in prods}
    bad = sorted(want - have)
    if bad:
        raise ValueError("--only: no production " + ", ".join(bad) + " (have " + ", ".join(sorted(have)) + ")")
    return [p for p in prods if p["id"] in want]


def run_cmd(cmd, timeout=None):
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(ROOT), timeout=timeout)
    except subprocess.TimeoutExpired:
        return 124, f"timed out after {timeout} s"
    return r.returncode, (r.stdout or "") + (r.stderr or "")


def first_bad(text, n=3):
    """The ✗ lines of a tool's output, or its last lines."""
    bad = [ln.strip() for ln in text.splitlines() if ln.strip()[:1] == "✗"]
    return bad[:n] or [ln.strip() for ln in text.strip().splitlines()[-n:]]


def steps_for(prod):
    return ["build", "check", "proxy", "judge"] + (["loopqa"] if prod["loop"] else [])


def produce(prod, chrome=None, workers=2, say=print):
    """Run one production's steps → its record { id, slug, status, steps: [{ step, ok, seconds, lines }] }."""
    scene = ROOT / prod["scene"]
    rec = {"id": prod["id"], "slug": prod["slug"], "title": prod["title"], "scene": prod["scene"], "loop": bool(prod["loop"]), "steps": []}
    if not scene.is_file():
        rec.update(status="fail", reason=NOT_PRODUCED)
        say(f"  ✗ {prod['id']} {prod['slug']}: {NOT_PRODUCED} — {prod['scene']} does not exist")
        return rec
    name = scene.name[:-len(".scene.js")] if scene.name.endswith(".scene.js") else scene.stem
    html = ROOT / "out" / name / "index.html"
    py = sys.executable
    ch = ["--chrome", chrome] if chrome else []
    cmds = {
        "build": [py, str(ROOT / "build.py"), str(scene)],
        "check": [py, str(ROOT / "sheet.py"), str(html), "--no-live", "--bench", "1"] + ch,
        "judge": [py, str(ROOT / "reely.py"), "judge", str(scene), "--no-render", "--workers", str(workers)] + ch,
        "loopqa": [py, str(ROOT / "reely.py"), "loopqa", str(scene)],
    }
    for step in steps_for(prod):
        t0 = time.time()
        if step == "proxy":
            from tools import judge as J
            try:
                mp4, fresh = J.proxy_status(html)
                if not fresh:
                    mp4 = J.render_proxy(html, workers, chrome, say=lambda s: None)
                ok, lines = True, [f"{Path(mp4).relative_to(ROOT) if Path(mp4).is_relative_to(ROOT) else mp4}" + (" (reused)" if fresh else "")]
            except Exception as e:  # noqa: BLE001 - the recorder's failure is this step's, not the run's
                ok, lines = False, str(e).strip().splitlines()[-3:] or [type(e).__name__]
        else:
            code, text = run_cmd(cmds[step], timeout=3600)
            ok = code == 0
            lines = [] if ok else first_bad(text)
            if ok and step == "judge":
                lines = [ln.strip() for ln in text.splitlines() if "score" in ln.lower()][-1:]
        secs = round(time.time() - t0, 1)
        rec["steps"].append({"step": step, "ok": ok, "seconds": secs, "lines": lines})
        say(f"  {'✓' if ok else '✗'} {prod['id']} {prod['slug']:<11} {step:<7} {secs:6.1f} s" + (f"  {lines[0]}" if lines else ""))
        for ln in lines[1:]:
            say(f"      {ln}")
        if not ok:
            rec.update(status="fail", reason=f"{step} failed")
            return rec
    rec["status"] = "pass"
    return rec


def table(recs, prods):
    cols = ["build", "check", "proxy", "judge", "loopqa"]
    out = [f"  {'#':<3}{'production':<12}" + "".join(f"{c:<8}" for c in cols) + "result"]
    loops = {p["id"]: p["loop"] for p in prods}
    for r in recs:
        done = {s["step"]: ("ok" if s["ok"] else "FAIL") for s in r["steps"]}
        cells = []
        for c in cols:
            cells.append(done.get(c, "n/a" if c == "loopqa" and not loops.get(r["id"]) else "·"))
        res = "pass" if r["status"] == "pass" else "FAIL — " + r.get("reason", "")
        out.append(f"  {r['id']:<3}{r['slug']:<12}" + "".join(f"{c:<8}" for c in cells) + res)
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely showreel", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", help="comma-separated production numbers, e.g. 03,07")
    ap.add_argument("--list", action="store_true", help="list the productions and whether each scene file exists; run nothing")
    ap.add_argument("--workers", type=int, default=2, help="browsers for a proxy render (default 2)")
    ap.add_argument("--chrome", help="the Chromium to use (default: $REELY_CHROME, then record.py's search)")
    a = ap.parse_args(argv)
    try:
        prods = select(load(), a.only)
    except ValueError as e:
        print(f"✗ {e}")
        return 2
    if a.list:
        for p in prods:
            have = (ROOT / p["scene"]).is_file()
            print(f"  {p['id']}  {p['slug']:<11} {p['title']:<20} {'loop ' if p['loop'] else '     '} {p['deliver']:<9} {p['scene']}" + ("" if have else f"  ({NOT_PRODUCED})"))
        n = sum((ROOT / p["scene"]).is_file() for p in prods)
        print(f"\n{n} of {len(prods)} produced")
        return 0
    t0 = time.time()
    recs = []
    for p in prods:
        print(f"── {p['id']} {p['title']} ({p['scene']})")
        recs.append(produce(p, chrome=a.chrome, workers=a.workers))
    passed = sum(r["status"] == "pass" for r in recs)
    print("")
    for ln in table(recs, prods):
        print(ln)
    print(f"\n{passed} of {len(recs)} production(s) pass · {time.time() - t0:.0f} s")
    OUT.mkdir(parents=True, exist_ok=True)
    rep = {"format": FORMAT, "time": time.strftime("%Y-%m-%dT%H:%M:%S"), "only": a.only, "passed": passed, "total": len(recs), "productions": recs}
    (OUT / "showreel.latest.json").write_text(json.dumps(rep, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"→ {(OUT / 'showreel.latest.json').relative_to(ROOT)}")
    return 0 if passed == len(recs) else 1


if __name__ == "__main__":
    sys.exit(main())
