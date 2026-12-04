#!/usr/bin/env python3
"""
vitruvian_test.py — build.py's embedding of the Vitruvian cast (assets/vitruvian/) and tools/vitruvian.py's tables.

  names      a quoted member name or a shot sentence names a person; a word in prose does not
  embedding  each named member's GLB once, the shared maps once (normal_old only with the elder); MakeHuman only when the
             scene asks for it (options.base: 'makehuman'), gives an adult an age under 14, or a GLB is missing
  tables     the tool bakes exactly the ARKit 52 and 14 visemes, every source a Vitruvian FACS key (morphs/L3)

Run: python3 tests/unit/vitruvian_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import build as B  # noqa: E402
from tools import vitruvian as V  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


# names
check(B.names_person("shot: { subject: 'woman' }", "woman"), "a quoted name")
check(B.names_person("shot: 'woman on studio, portrait'", "woman"), "a shot sentence")
check(not B.names_person("say: 'a woman walks in'", "woman"), "prose is not a person")
check(not B.names_person("shot: { subject: 'woman' }", "man"), "'woman' does not name the man")

# embedding, on a fake asset tree
with tempfile.TemporaryDirectory() as d:
    root = Path(d)
    (root / "assets" / "vitruvian").mkdir(parents=True)
    for n in ("man", "woman"):
        (root / "assets" / "vitruvian" / f"{n}.glb").write_bytes(b"glTF" + bytes(16))
    for fn in B.VITRUVIAN_MAPS.values():
        (root / "assets" / "vitruvian" / fn).write_bytes(b"\xff\xd8jpeg")
    out, mh = B.vitruvian_assets("shot: { subject: 'woman' }", root)
    check(sorted(out) == ["vitruvian/maps", "vitruvian/woman.glb"], f"one member + the maps, got {sorted(out)}")
    check(out["vitruvian/maps"]["type"] == "maps" and "normal_old" not in out["vitruvian/maps"]["maps"], "maps entry without normal_old")
    check(set(out["vitruvian/maps"]["maps"]) == {"light", "dark", "rough", "normal", "mouth"}, "the five maps")
    check(not mh, "no MakeHuman for a Vitruvian woman")
    out, mh = B.vitruvian_assets("subjects: ['man', 'woman']", root)
    check(sorted(out) == ["vitruvian/man.glb", "vitruvian/maps", "vitruvian/woman.glb"], "two members, maps once")
    out, mh = B.vitruvian_assets("shot: { subject: { object: 'woman', options: { base: 'makehuman' } } }", root)
    check(mh, "base: 'makehuman' keeps MakeHuman")
    out, mh = B.vitruvian_assets("shot: { subject: { object: 'woman', options: { age: 9 } } }", root)
    check(mh, "an age under 14 keeps MakeHuman")
    out, mh = B.vitruvian_assets("shot: { subject: 'elder' }", root)
    check(out == {} and mh, "a missing GLB falls back to MakeHuman")
    out, mh = B.vitruvian_assets("shot: { subject: 'penguin' }", root)
    check(out == {} and not mh, "no person, nothing")
    (root / "assets" / "vitruvian" / "man.glb").write_bytes(b"nope")
    try:
        B.vitruvian_assets("shot: { subject: 'man' }", root)
        check(False, "a broken GLB fails the build")
    except B.BuildError as e:
        check("not a binary glTF" in str(e), f"the broken GLB's message: {e}")

# the tool's tables
check(len(V.ARKIT) == 52, f"ARKit has {len(V.ARKIT)} names")
check(len(V.VISEMES) == 14, f"{len(V.VISEMES)} visemes")
import os  # noqa: E402
l3 = Path(os.environ.get("REELY_VITRUVIAN", "/nonexistent")) / "morphs" / "L3"  # checked where a Vitruvian checkout is named
facs = {p.stem for p in l3.glob("*.npz")} if l3.is_dir() else None
for name, parts in list(V.ARKIT.items()) + list(V.VISEMES.items()):
    check(parts and all(isinstance(w, float) for _, w in parts), f"{name}: weighted sources")
    if facs:
        for src, _ in parts:
            check(src in facs, f"{name}: {src} is not a Vitruvian FACS key")
check(set(V.CAST) == {"man", "woman", "elder", "child"}, f"the cast: {sorted(V.CAST)}")
for n, spec in V.CAST.items():
    check(all(-1 <= v <= 1 for v in spec["morphs"].values()), f"{n}: morph values in −1…1")

if bad:
    sys.exit(1)
print("vitruvian_test: ok")
