"""tools/golden.py compare(): a new target is 'new', never 'changed'; a build failure its fixture expects is no difference."""
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import golden  # noqa: E402

fails = []


def check(ok, msg):
    if not ok:
        fails.append(msg)
        print("✗", msg)


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    (root / "tests").mkdir()
    (root / "tests/bad.scene.js").write_text("// expect: build-error cannot read the anchor\n//@title x\n", encoding="utf-8")
    (root / "tests/ok.scene.js").write_text("//@title x\n", encoding="utf-8")
    golden.ROOT = root
    T = lambda name: {"name": f"tests/{name}", "scene": f"tests/{name}.scene.js", "audio": False}  # noqa: E731
    frame = {"hash": "h", "sig": "", "t": 0.0, "scene": 1}
    now = {
        "tests/bad": {"samples": {}, "error": "build: scene 1: cannot read the anchor \"@x+\" — …"},
        "tests/ok": {"samples": {"a": frame}},
        "tests/broken": {"samples": {}, "error": "build: scene 1: something unexpected"},
        "tests/old_bad": {"samples": {}, "error": "build: scene 1: cannot read the anchor \"@y+\" — new wording"},
    }
    (root / "tests/broken.scene.js").write_text("//@title x\n", encoding="utf-8")
    (root / "tests/old_bad.scene.js").write_text("// expect: build-error cannot read the anchor\n", encoding="utf-8")
    base = {"targets": {"tests/old_bad": {"samples": {}, "error": "build: scene 1: cannot read the anchor \"@y+\" — old wording"}}}
    targets = [T("bad"), T("ok"), T("broken"), T("old_bad")]
    rows, diffs = golden.compare(base, now, targets, lambda n, b: True)
    by = {}
    for d in diffs:
        by.setdefault(d["target"], []).append(d)
    check([d["kind"] for d in by.get("tests/bad", [])] == ["new"], f"a new fixture that fails as expected is one 'new' entry: {by.get('tests/bad')}")
    check(not any(d.get("fail") for d in by.get("tests/bad", [])), "an expected build failure does not fail the check")
    check([d["kind"] for d in by.get("tests/ok", [])] == ["new"], "a new target that renders is 'new'")
    check([d["kind"] for d in by.get("tests/broken", [])] == ["new"] and by["tests/broken"][0].get("fail"), "a new target that fails unexpectedly is 'new' and marked as failing")
    check("tests/old_bad" not in by and rows["tests/old_bad"][0] == 1, f"a fixture failing as expected with a reworded error is the same: {by.get('tests/old_bad')}")
    check(not any(d["kind"] == "changed" for d in diffs), "nothing is 'changed'")

print(f"golden_test: {len(fails)} failure(s)" if fails else "golden_test: ok")
sys.exit(1 if fails else 0)
