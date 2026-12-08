#!/usr/bin/env python3
"""ci_scope.py — which of CI's optional checks a pull request needs, from the files it changes.

    git diff --name-only BASE HEAD | python3 tools/ci_scope.py        prints  cast=true|false  (and why, on stderr)
    python3 tools/ci_scope.py --all                                    cast=true (the nightly run, a manual run)

`cast`: the heavy realistic-character checks — the fixtures with `// tags: cast` and the browser tests with
`TAGS = ("cast",)` (see tools/selftest.py). A pull request runs them when it touches the realistic people, their
assets, the realism grade, one of the tagged tests themselves or CI; every night CI runs them whatever changed.
"""
import argparse
import fnmatch
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

# the files the cast checks exercise most directly (a tagged test file counts as well, found by its tag)
CAST_PATHS = (
    "styles/_cast.js", "styles/_skin.js", "styles/_models.js", "styles/realistic.js",
    "styles/_hair.js", "styles/_gltf.js", "styles/_sets.js", "styles/_grammar.js", "styles/_acoustics.js", "styles/_world.js",
    "assets/*",
    "tools/realism.py", "tools/frames.py", "tools/vitruvian.py", "tools/makehuman.py", "tools/stylized.py",
    "tools/animal_import.py", "tools/bake_scan.py", "tools/likeness.py", "tests/*.likeness.json",
    "modules/graphics.js",  # its pins, waveform and into cut on a realistic shot: tests/browser/graphics.py
    # CI itself: a change to how the checks are split runs every one of them once
    ".github/*", "tools/selftest.py", "tools/_harness.py", "tools/ci_scope.py", "tests/ci-timings.json",
)


def tagged(tag):
    """Repository paths of the tests that carry `tag`."""
    from selftest import tags_of
    found = []
    for p in sorted((ROOT / "tests").glob("*.scene.js")) + sorted((ROOT / "tests" / "browser").glob("*.py")):
        if tag in tags_of(p):
            found.append(p.relative_to(ROOT).as_posix())
    return found


def cast_reasons(changed):
    """The changed paths that make a pull request run the cast checks (empty: it does not need them)."""
    tests = set(tagged("cast"))
    hits = []
    for path in changed:
        path = path.strip()
        if path and (path in tests or any(fnmatch.fnmatch(path, pat) for pat in CAST_PATHS)):
            hits.append(path)
    return hits


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--all", action="store_true", help="every optional check (nightly, manual)")
    a = ap.parse_args(argv)
    if a.all:
        print("cast=true")
        print("ci_scope: every check (nightly or manual run)", file=sys.stderr)
        return 0
    hits = cast_reasons(sys.stdin.read().splitlines())
    print("cast=" + ("true" if hits else "false"))
    if hits:
        print("ci_scope: the cast checks run, for " + ", ".join(hits[:8]) + (" …" if len(hits) > 8 else ""), file=sys.stderr)
    else:
        print("ci_scope: no cast file changed — the cast checks wait for the nightly run", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
