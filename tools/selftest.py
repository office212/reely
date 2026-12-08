#!/usr/bin/env python3
"""
selftest.py — `reely selftest`: the one command that says whether the toolchain still works. Run it after any change.

    reely selftest                 everything below
    reely selftest --quick         no browser: the unit tests and the builds only (a few seconds)
    reely selftest smoke engine    only the unit tests, fixtures and videos whose name contains one of these words
    reely selftest --slow          …and the browser tests that mark themselves SLOW (bounces, recordings: minutes)
    reely selftest --golden        …and finish with `reely golden check` (--quick with --quick) against the baseline

Splitting it (what CI does: .github/workflows/ci.yml)
    reely selftest --only unit,build               only these groups (unit build layout browser)
    reely selftest --only layout,browser --shard 2/4   the second of four shards of the layout checks and browser tests,
                                                   balanced by tests/ci-timings.json (longest first onto the lightest shard)
    reely selftest --skip-tag cast                 leave out the fixtures and browser tests tagged `cast`; --tag cast: only them
    reely selftest --plan                          print which shard runs what (with --shard N/N: every shard), run nothing
    reely selftest --timings tests/ci-timings.json   write the seconds each layout check and browser test took
The shards of one N, with and without a tag filter, cover every check exactly once: CI runs the untagged checks on
every pull request, the `cast` ones when a pull request touches the realistic people, and all of them every night.

What it runs
  unit     every tests/unit/*.test.js with `node --test`. tests/unit/_load.js loads the engine into a Node vm the way
           build.py's validation does, so pure functions (easing, the rng, word anchors, the director, DSP maths) are
           tested without a browser.
           every tests/unit/*_test.py with plain `python3 <file>`: exit code 0 is a pass, and every line it prints that
           starts with ✗ is shown. For the pure functions of the Python tools.
  build    every tests/*.scene.js and videos/*.scene.js is bundled — into a temporary folder; out/ is not touched.
  layout   every tests/*.scene.js goes through the layout QA (sheet.py --no-live --bench 0 --no-cost) and the outcome is compared
           with what the fixture says it expects. When that fails, the contact sheet and the layout report are kept in
           out/selftest/<fixture>/.

  browser  every tests/browser/*.py: `def run(h)` measures real pixels and the real audio bounce of a built video through
           tools/_harness.py (h.open(scene) → pixels(t), hash(t), layout(t), audio(), eval(js); h.check / h.near). A file
           that sets SLOW = True runs only with --slow. One shared browser; artefacts in out/selftest/<test>/.

Tags: a fixture carries `// tags: cast` in its leading comment, a browser test `TAGS = ("cast",)` at module level.
`cast` marks the heavy realistic-character checks (the Vitruvian / MakeHuman / sculpted / stylized people and the
licensed animals), which CI runs only when their files change (and every night).

A fixture is a small scene file in tests/ that pins one behaviour. It declares the outcome it expects in its leading
comment, in a plain comment line (not a //@ key: build.py rejects meta keys it does not know):

    // expect: ok                               it builds and the layout QA passes (the default)
    // expect: layout-error overflows its box   it builds; the layout QA fails with a `✗ layout:` line containing this text
    // expect: build-error unknown effect       the build fails with a problem containing this text

Several `// expect:` lines must all hold; the text is matched without regard to case, and may be left out (any layout
error, any build error). A fixture that expects a layout error still fails on anything else that is wrong with it:
a page error, a frame that is not deterministic, a black frame.

The last lines are a table of every check. Exit code 1 when any of them failed.
"""
import argparse
import concurrent.futures
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HELP = "run after any change: unit tests, every build, the fixtures' layout expectations, browser tests (--quick: no browser)"

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

KINDS = ("ok", "layout-error", "build-error")
EXPECT = re.compile(r"^//\s*expect:\s*(\S*)\s*(.*?)\s*$", re.I)
TAGS_LINE = re.compile(r"^//\s*tags:\s*(.+?)\s*$", re.I)
GROUPS = ("unit", "build", "layout", "browser")
TIMINGS = ROOT / "tests" / "ci-timings.json"
DEFAULT_SECS = 20.0  # a check tests/ci-timings.json does not know yet
MAX_BROWSERS = 3  # layout checks side by side: the machines this runs on have four cores


def say(msg=""):
    print(msg, flush=True)


def stem(path):
    return re.sub(r"\.scene$", "", Path(path).stem)


def expectations(path):
    """What a fixture expects: [(kind, text)] from the `// expect:` lines of its leading comment. Default: [("ok", "")]."""
    out = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        s = raw.strip()
        if not s:
            continue
        if not s.startswith("//"):
            break
        m = EXPECT.match(s)
        if m:
            kind = m.group(1).lower()
            out.append((kind, m.group(2)) if kind in KINDS else ("?", f"cannot read `{s}` — use  // expect: ok | layout-error <text> | build-error <text>"))
    return out or [("ok", "")]


# ── the three kinds of check: each returns rows (group, name, passed, detail) ──────────────────────────────────────
def run_unit(files):
    node = shutil.which("node")
    if not node:
        return [("unit", "node", False, "node is not installed, so the unit tests cannot run")]

    def one(f):
        try:
            r = subprocess.run([node, "--test", "--test-reporter=tap", str(f)], capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(ROOT), timeout=600)
        except subprocess.TimeoutExpired:
            return ("unit", f.name, False, "still running after 10 minutes")
        count = lambda k: int(m.group(1)) if (m := re.search(rf"^# {k} (\d+)", r.stdout, re.M)) else 0  # noqa: E731
        failed = [x for x in re.findall(r"^\s*not ok \d+ - (.+)$", r.stdout, re.M) if not x.endswith(f.name)]
        why = [x.strip().strip("'\"") for x in re.findall(r"^\s+error: \|?-?\s*\n?\s*(.+)$", r.stdout, re.M)]
        if r.returncode == 0 and count("tests") and not count("fail"):
            return ("unit", f.name, True, f"{count('pass')} tests")
        if not count("tests"):
            return ("unit", f.name, False, "no test ran" + (": " + (r.stderr.strip().splitlines() or r.stdout.strip().splitlines() or ["?"])[-1][:300] if r.returncode else ""))
        lines = [f"{count('fail')} of {count('tests')} tests failed"] + [f"✗ {name}" + (f" — {why[i][:200]}" if i < len(why) else "") for i, name in enumerate(failed[:12])]
        return ("unit", f.name, False, "\n".join(lines))

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        return list(pool.map(one, files))


def run_pyunit(files):
    """tests/unit/*_test.py: a plain script each. Exit code 0 passes; its ✗ lines (or its last lines) say what failed."""
    def one(f):
        try:
            r = subprocess.run([sys.executable, str(f)], capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(ROOT), timeout=900)
        except subprocess.TimeoutExpired:
            return ("unit", f.name, False, "still running after 15 minutes")
        out = [ln.rstrip() for ln in (r.stdout + r.stderr).splitlines() if ln.strip()]
        if r.returncode == 0:
            return ("unit", f.name, True, (out[-1].strip()[:110] if out else ""))
        marked = [ln.strip() for ln in out if ln.strip().startswith("✗")]
        return ("unit", f.name, False, "\n".join([f"exit code {r.returncode}"] + (marked[:12] or out[-8:])))

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        return list(pool.map(one, files))


def tags_of(path):
    """A fixture's `// tags: a b` (its leading comment) or a browser test's module-level `TAGS = ("a", "b")`."""
    text = path.read_text(encoding="utf-8")
    if path.suffix == ".py":
        m = re.search(r"^TAGS\s*=\s*[\(\[]([^\)\]]*)[\)\]]", text, re.M)
        return set(re.findall(r"[\"']([\w-]+)[\"']", m.group(1))) if m else set()
    out = set()
    for raw in text.splitlines():
        s = raw.strip()
        if not s:
            continue
        if not s.startswith("//"):
            break
        m = TAGS_LINE.match(s)
        if m:
            out |= set(re.split(r"[\s,]+", m.group(1).split("(")[0].lower())) - {""}  # a note in brackets may follow
    return out


def check_key(path):
    """The key a layout check or a browser test has in tests/ci-timings.json and in a plan."""
    return f"browser:{path.name}" if path.suffix == ".py" else f"layout:tests/{stem(path)}"


def load_timings():
    import json
    try:
        return {k: float(v) for k, v in json.loads(TIMINGS.read_text(encoding="utf-8")).get("seconds", {}).items()}
    except (OSError, ValueError):
        return {}


def shard_plan(paths, n, timings=None):
    """
    Split layout fixtures and browser tests into n shards of about equal time: the longest check first onto the shard
    with the least time so far (LPT). Deterministic: the same files and timings give the same plan. → [[paths], …]
    """
    t = load_timings() if timings is None else timings
    cost = lambda p: t.get(check_key(p), DEFAULT_SECS)  # noqa: E731
    shards, load = [[] for _ in range(n)], [0.0] * n
    for p in sorted(paths, key=lambda p: (-cost(p), check_key(p))):
        k = min(range(n), key=lambda i: (load[i], i))
        shards[k].append(p)
        load[k] += cost(p)
    return shards, load


def is_slow(path):
    """A browser test opts out of the default run with a module-level `SLOW = True`."""
    return bool(re.search(r"^SLOW\s*=\s*True\b", path.read_text(encoding="utf-8"), re.M))


def run_browser(files):
    """tests/browser/*.py through tools/_harness.py, in one browser, one after another (each measures timing-free facts)."""
    try:
        from tools import _harness
        return _harness.run_tests(files)
    except Exception as e:  # noqa: BLE001 - no browser, no Playwright: say so once instead of a traceback per test
        return [("browser", "harness", False, f"the browser tests could not start — {type(e).__name__}: {str(e).splitlines()[0][:300]}")]


def run_builds(builder, scenes, out_dir):
    """Bundle every scene file. → (rows, {fixture path: html} for the fixtures that built)."""
    rows, built = [], {}
    for scene in scenes:
        name = f"{scene.parent.name}/{stem(scene)}"
        fixture = scene.parent.name == "tests"
        want = expectations(scene) if fixture else [("ok", "")]
        errors = [text for kind, text in want if kind == "build-error"]
        bad = [text for kind, text in want if kind == "?"]
        if bad:
            rows.append(("build", name, False, bad[0]))
            continue
        try:
            html = builder.build(scene, name=name.replace("/", "_"), out_dir=out_dir, quiet=True)
        except builder.BuildError as e:
            probs = e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
            missing = [t for t in errors if t.lower() not in "\n".join(probs).lower()]
            if errors and not missing:
                rows.append(("build", name, True, "fails as expected: " + probs[0][:110]))
            else:
                head = f"expected a build error containing “{missing[0]}”, got:" if errors else "does not build:"
                rows.append(("build", name, False, "\n".join([head] + [f"✗ {p}" for p in probs[:8]])))
            continue
        if errors:
            rows.append(("build", name, False, f"expected a build error ({errors[0] or 'any'}), but it builds"))
            continue
        rows.append(("build", name, True, ""))
        if fixture:
            built[scene] = html
    return rows, built


def run_layout(built):
    """sheet.py on every built fixture, a few at a time, against the fixture's expectation."""
    def one(item):
        scene, html = item
        name = f"tests/{stem(scene)}"
        t0 = time.time()
        row = check(scene, html, name)
        return row + (time.time() - t0,)

    def check(scene, html, name):
        want = [text for kind, text in expectations(scene) if kind == "layout-error"]
        try:
            # --no-cost: the encoding-cost estimate has its own browser test; here it would only add seconds to every fixture
            # a heavy cast fixture (`// tags: cast`: twenty lit headshots and the like) gets 40 minutes, every other 20
            limit = 2400 if "cast" in tags_of(scene) else 1200
            r = subprocess.run([sys.executable, str(ROOT / "sheet.py"), str(html), "--no-live", "--bench", "0", "--no-cost"], capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(ROOT), timeout=limit)
        except subprocess.TimeoutExpired:
            return ("layout", name, False, f"sheet.py was still running after {limit // 60} minutes")
        found = [ln.strip()[2:] for ln in r.stdout.splitlines() if ln.strip().startswith("✗ ")]
        layout = [x for x in found if x.startswith("layout:")]
        other = [x for x in found if not x.startswith("layout:")]
        crashed = r.returncode not in (0, 1) or (r.returncode == 1 and not found)
        missing = [t for t in want if not any(t.lower() in x.lower() for x in layout)]
        if crashed:
            ok, detail = False, "sheet.py failed: " + ((r.stderr.strip() or r.stdout.strip()).splitlines() or ["?"])[-1][:300]
        elif want:
            ok = not missing and bool(layout) and not other
            what = "; ".join(f"“{t}”" if t else "any" for t in want)
            if ok:
                detail = f"fails as expected ({len(layout)} layout error(s)): {what}"
            else:
                head = "the expected layout error is there, but so is something else:" if not missing and layout else \
                    f"expected a layout error{' containing “' + missing[0] + '”' if missing and missing[0] else ''}, " + ("got:" if layout else "but the layout QA found none")
                detail = "\n".join([head] + [f"✗ {x}" for x in (layout if missing else []) + other][:10])
        else:
            ok = r.returncode == 0
            detail = "expect ok" if ok else "\n".join(["expected ok, got:"] + [f"✗ {x}" for x in found[:10]])
        if not ok:  # keep what a person needs to look at
            keep = ROOT / "out" / "selftest" / stem(scene)
            keep.mkdir(parents=True, exist_ok=True)
            for f in ("sheet.latest.png", "layout.latest.json"):
                if (html.parent / f).is_file():
                    shutil.copyfile(html.parent / f, keep / f)
            (keep / "sheet.log").write_text(r.stdout + r.stderr, encoding="utf-8")
            detail += f"\nsee {keep.relative_to(ROOT)}/sheet.latest.png and sheet.log"
        return ("layout", name, ok, detail)

    with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_BROWSERS) as pool:
        return list(pool.map(one, built.items()))


def run_golden(quick):
    r = subprocess.run([sys.executable, str(ROOT / "reely.py"), "golden", "check", "--brief"] + (["--quick"] if quick else []), capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(ROOT))
    out = (r.stdout + r.stderr).strip().splitlines() or ["no output"]
    if r.returncode == 0:
        return [("golden", "check" + (" --quick" if quick else ""), True, out[-1].lstrip("✓ ").strip())]
    return [("golden", "check" + (" --quick" if quick else ""), False, "\n".join(ln.strip() for ln in out if ln.strip().startswith(("✗", "GOLDEN")) or "no baseline" in ln)[:2000] or out[-1])]


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely selftest", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("names", nargs="*", help="only what has one of these words in its name: unit test files, fixtures, videos")
    ap.add_argument("--quick", action="store_true", help="no browser: unit tests and builds only")
    ap.add_argument("--slow", action="store_true", help="also the browser tests that set SLOW = True")
    ap.add_argument("--golden", action="store_true", help="also run `reely golden check` against the baseline (out/golden/baseline.json or $REELY_GOLDEN)")
    ap.add_argument("--only", help="only these groups, comma-separated: unit, build, layout, browser")
    ap.add_argument("--shard", help="K/N: only the K-th of N time-balanced shards of the layout checks and browser tests")
    ap.add_argument("--tag", action="append", default=[], help="only the layout checks and browser tests with this tag")
    ap.add_argument("--skip-tag", action="append", default=[], help="leave out the layout checks and browser tests with this tag")
    ap.add_argument("--plan", action="store_true", help="print the shards' layout checks and browser tests and their expected time; run nothing")
    ap.add_argument("--timings", help="write the seconds of every layout check and browser test that ran to this JSON file (merged into it)")
    a = ap.parse_args(argv)
    for stream in (sys.stdout, sys.stderr):  # UTF-8 output everywhere: a Windows pipe defaults to a legacy code page
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
    import build as builder
    t0 = time.time()
    groups = set(GROUPS)
    if a.only:
        groups = {g.strip() for g in a.only.split(",") if g.strip()}
        bad = groups - set(GROUPS)
        if bad:
            print(f"selftest: --only {', '.join(sorted(bad))}? the groups are {', '.join(GROUPS)}", file=sys.stderr)
            return 2
    if a.quick:
        groups -= {"layout", "browser"}
    shard = None
    if a.shard:
        m = re.match(r"^(\d+)/(\d+)$", a.shard)
        if not m or not 1 <= int(m.group(1)) <= int(m.group(2)):
            print(f"selftest: --shard {a.shard}? write K/N with 1 ≤ K ≤ N (2/4: the second of four)", file=sys.stderr)
            return 2
        shard = (int(m.group(1)), int(m.group(2)))
    pick = lambda name: not a.names or any(n.lower() in name.lower() for n in a.names)  # noqa: E731
    tagged = lambda f: (not a.tag or tags_of(f) & set(a.tag)) and not tags_of(f) & set(a.skip_tag)  # noqa: E731
    units = [f for f in sorted((ROOT / "tests" / "unit").glob("*.test.js")) if pick(f.name)] if "unit" in groups else []
    pyunits = [f for f in sorted((ROOT / "tests" / "unit").glob("*_test.py")) if pick(f.name)] if "unit" in groups else []
    browser_all = [f for f in sorted((ROOT / "tests" / "browser").glob("*.py")) if not f.name.startswith("_") and pick(f"browser/{f.name}")]
    browser = [f for f in browser_all if (a.slow or not is_slow(f)) and tagged(f)] if "browser" in groups else []
    scenes = [f for f in sorted((ROOT / "tests").glob("*.scene.js")) + sorted((ROOT / "videos").glob("*.scene.js")) if pick(f"{f.parent.name}/{f.name}")]
    if a.names and not units and not pyunits and not browser_all and not scenes:
        print(f"selftest: nothing is called {' or '.join(a.names)} (looked in tests/unit/*.test.js, tests/unit/*_test.py, tests/browser/*.py, tests/*.scene.js, videos/*.scene.js)", file=sys.stderr)
        return 2
    # the layout checks: every fixture that does not expect a build error (one that does is no layout check)
    layout_all = [f for f in scenes if f.parent.name == "tests" and not any(k == "build-error" for k, _ in expectations(f))] if "layout" in groups else []
    layout = [f for f in layout_all if tagged(f)]
    if shard or a.plan:
        n = shard[1] if shard else 1
        plan, load = shard_plan(layout + browser, n)
        if a.plan:
            for k, (ps, secs) in enumerate(zip(plan, load), 1):
                if shard and shard[0] != k and shard[0] != n:
                    continue
                say(f"shard {k}/{n} · {len(ps)} check(s) · ≈ {secs / 60:.1f} min")
                for p in ps:
                    say(f"  {check_key(p)}")
            return 0
        mine = set(plan[shard[0] - 1])
        layout = [f for f in layout if f in mine]
        browser = [f for f in browser if f in mine]
    want_layout = set(layout)
    rows = run_unit(units) + run_pyunit(pyunits)
    built = {}
    with tempfile.TemporaryDirectory(prefix="reely-selftest-") as tmp:
        if "build" in groups:
            built_rows, built = run_builds(builder, scenes, tmp)
            rows += built_rows
        elif layout:  # the layout checks need their fixtures built; the build group reports the builds
            _, built = run_builds(builder, layout, tmp)
        built = {k: v for k, v in built.items() if k in want_layout}
        if "layout" in groups:
            rows += run_layout(built)
    rows += run_browser(browser)
    if a.golden:
        rows += run_golden(a.quick)
    if a.timings:
        import json
        tf = Path(a.timings)
        try:
            old = json.loads(tf.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            old = {}
        secs = dict(old.get("seconds", {}))
        for r in rows:
            if len(r) > 4 and r[0] in ("layout", "browser"):
                secs[f"layout:{r[1]}" if r[0] == "layout" else f"browser:{r[1]}"] = round(r[4], 1)
        tf.parent.mkdir(parents=True, exist_ok=True)  # a shard of one layout check has made no out/ of its own
        tf.write_text(json.dumps({"format": "reely-ci-timings/1", "about": "seconds per layout check and browser test, measured by `reely selftest --timings`: how --shard balances CI", "seconds": dict(sorted(secs.items()))}, indent=1) + "\n", encoding="utf-8")

    wide = max([len(r[1]) for r in rows] + [10])
    say(f"selftest · {len(units) + len(pyunits)} unit file(s) · {len(scenes) if 'build' in groups else 0} build(s) · {len(built) if 'layout' in groups else 0} layout check(s) · {len(browser)} browser test(s)"
        + (" · golden" if a.golden else "") + (f" · shard {shard[0]}/{shard[1]}" if shard else "") + (f" · tags {'+'.join(a.tag)}" if a.tag else "") + (f" · without {'+'.join(a.skip_tag)}" if a.skip_tag else "")
        + (f"  (only: {' '.join(a.names)})" if a.names else ""))
    for group, name, ok, detail, *_ in rows:
        first, *more = (detail or "").split("\n")
        say(f"  {builder.tint(32, '✓') if ok else builder.tint(31, '✗')} {group:<7} {name:<{wide}}  {first}".rstrip())
        for ln in more:
            say(f"      {ln}")
    bad = [r for r in rows if not r[2]]
    held = len([f for f in browser_all if is_slow(f)]) if not a.slow and "browser" in groups else 0
    note = (" · no layout checks (--quick)" if a.quick else "") + (f" · {held} SLOW browser test(s) not run (add --slow)" if held else "")
    if bad:
        say(f"\n{builder.tint(31, '✗')} selftest: {len(bad)} of {len(rows)} checks failed ({', '.join(f'{r[0]} {r[1]}' for r in bad[:6])}{'…' if len(bad) > 6 else ''}){note} · {time.time() - t0:.1f}s")
        return 1
    say(f"\n{builder.tint(32, '✓')} selftest: all {len(rows)} checks passed{note} · {time.time() - t0:.1f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
