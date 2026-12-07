"""tools/ci_scope.py and the CI split in tools/selftest.py: the cast path filter, the tags, and the shard plan
covering every check exactly once (with and without the tag filter)."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))

import ci_scope  # noqa: E402
import selftest  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print("✗ " + what)


# the path filter
check(ci_scope.cast_reasons(["styles/_cast.js"]) == ["styles/_cast.js"], "a change to _cast.js runs the cast checks")
for f in ("styles/_skin.js", "styles/_models.js", "styles/realistic.js", "assets/vitruvian/man.glb"):
    check(ci_scope.cast_reasons([f]) == [f], f + " runs the cast checks")
check(ci_scope.cast_reasons(["tests/cast.scene.js"]) == ["tests/cast.scene.js"], "a tagged fixture runs the cast checks")
check(ci_scope.cast_reasons(["tests/browser/realism.py"]) == ["tests/browser/realism.py"], "a tagged browser test runs them")
check(ci_scope.cast_reasons(["blocks.js", "README.md", "tests/sky.scene.js", ""]) == [],
      "a change elsewhere leaves the cast checks to the nightly run")

# the tags: the heavy people are tagged, the plain fixtures are not
tagged = set(ci_scope.tagged("cast"))
for f in ("tests/cast.scene.js", "tests/vitruvian.scene.js", "tests/quality.scene.js", "tests/browser/realism.py"):
    check(f in tagged, f + " is tagged cast")
check("tests/penguin.scene.js" not in tagged and "tests/browser/engine.py" not in tagged, "untagged tests stay untagged")
check(selftest.tags_of(ROOT / "tests" / "cast.scene.js") == {"cast"}, "a fixture's tag line ignores its parenthesis")

# the shard plan: every check in exactly one shard, balanced by the timings
paths = [Path("tests/browser/a.py"), Path("tests/browser/b.py"), Path("tests/c.scene.js"), Path("tests/d.scene.js"),
         Path("tests/e.scene.js"), Path("tests/browser/f.py")]
secs = {"browser:a.py": 100, "browser:b.py": 50, "layout:tests/c": 40, "layout:tests/d": 30, "layout:tests/e": 20}
for n in (1, 2, 3, 6, 8):
    shards, load = selftest.shard_plan(paths, n, secs)
    flat = [p for s in shards for p in s]
    check(sorted(flat) == sorted(paths), "%d shards cover every check exactly once" % n)
    check(len(shards) == n, "%d shards are %d lists" % (n, n))
shards, load = selftest.shard_plan(paths, 2, secs)
check(max(load) - min(load) <= 40, "two shards are balanced (loads %s)" % (load,))
check(selftest.shard_plan(paths, 3, secs) == selftest.shard_plan(list(reversed(paths)), 3, secs),
      "the plan does not depend on the order the checks are found in")

if bad:
    sys.exit(1)
print("ci_scope: ok")
