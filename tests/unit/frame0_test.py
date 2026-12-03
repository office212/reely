#!/usr/bin/env python3
"""frame0_test.py — `//@loop on` changes what a scene draws (a block, a title and an actor are present from the scene's
first frame instead of entering), so record.py's scene cache must not reuse a scene across it: the part of the cache key
that every scene shares has to change with the meta key. Plain `python3 tests/unit/frame0_test.py`; exit code 0 = pass."""
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import build  # noqa: E402
import record  # noqa: E402

source = (ROOT / "tests" / "frame0.scene.js").read_text(encoding="utf-8")
assert "//@scenes 4" in source, "tests/frame0.scene.js changed: this test adds //@loop on before its //@scenes line"
keys = {}
with tempfile.TemporaryDirectory(prefix="reely-frame0-") as tmp:
    for name, text in (("plain", source), ("loop", source.replace("//@scenes 4", "//@loop on\n//@scenes 4"))):
        scene = Path(tmp) / f"{name}.scene.js"
        scene.write_text(text, encoding="utf-8")
        keys[name] = record.page_scripts(build.build(scene, None, name=name, out_dir=Path(tmp), quiet=True))[0]

if keys["plain"] == keys["loop"]:
    print("✗ record.page_scripts: the scene cache key is the same with and without //@loop on — a render after switching it would reuse scenes whose blocks still enter")
    sys.exit(1)
