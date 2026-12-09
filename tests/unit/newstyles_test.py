#!/usr/bin/env python3
"""
newstyles_test.py — the three premium 2D styles (isometric, swiss, glass) are wired into every registry (no browser).

  style        styles/<id>.js names its id, a character, all three aspects, a static texture and two fonts in fonts.json
  registries   styles.json (look, character, topics), the motion signature, the camera decoration, the world's default via,
               the foley palette and the measured bitrate in tools/concepts.py all name it
  fixture      tests/style_<id>.scene.js uses it, with a narration manifest, a kinetic block and an actor
  pure         no Math.random or Date.now in the style

Run: python3 tests/unit/newstyles_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import concepts as C  # noqa: E402

FAILS = []
NEW = {"isometric": "Cubo", "swiss": "Otl", "glass": "Iri", "lineart": "Lin", "riso": "Duo"}


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


styles_json = json.loads(read("styles/styles.json"))
fonts = json.loads(read("fonts/fonts.json"))
families = {fam for fam, faces in fonts.items() if all((ROOT / "fonts" / f["file"]).exists() for f in faces)}
motion, camera, worlds, foley = read("modules/motion.js"), read("modules/camera.js"), read("modules/worlds.js"), read("modules/foley.js")

for sid, char in NEW.items():
    src = read(f"styles/{sid}.js")
    check(re.search(rf"\bid:\s*'{sid}'", src) is not None, f"{sid}: the style names its id")
    check(f"name: '{char}'" in src, f"{sid}: its character is {char}")
    check(re.search(r"aspects:\s*\[\s*'9:16',\s*'16:9',\s*'1:1'\s*\]", src) is not None, f"{sid}: draws 9:16, 16:9 and 1:1")
    check("textureMode: 'static'" in src, f"{sid}: a static texture (a cheap encode)")
    check("Math.random" not in src and "Date.now" not in src, f"{sid}: a pure function of time")
    m = re.search(r"fonts:\s*\{\s*display:\s*'([^']+)',\s*body:\s*'([^']+)'", src)
    check(m is not None, f"{sid}: fonts {{ display, body }}")
    if m:
        for fam in sorted(set(m.groups())):
            check(fam in families, f"{sid}: the font {fam} is in fonts/fonts.json")
    entry = styles_json.get(sid) or {}
    check(entry.get("character") == char and entry.get("look") and len(entry.get("topics", [])) >= 5,
          f"styles.json: {sid} has a look, {char} and topics")
    check(re.search(rf"^\s*{sid}:\s*\{{.*ease:", motion, re.M) is not None, f"modules/motion.js: a signature for {sid}")
    check(re.search(rf"^\s*{sid}:\s*\{{.*decorate:", camera, re.M) is not None, f"modules/camera.js: a decoration for {sid}")
    check(re.search(rf"^\s*{sid}:\s*'", worlds, re.M) is not None, f"modules/worlds.js: a default via for {sid}")
    check(re.search(rf"\b{sid}:\s*'(soft|paper|glass|wood|digital)'", foley) is not None, f"modules/foley.js: a foley palette for {sid}")
    check(isinstance(C.STYLE_KBPS.get(sid), (int, float)) and C.STYLE_KBPS[sid] > 0, f"tools/concepts.py: STYLE_KBPS measures {sid}")
    fx = ROOT / "tests" / f"style_{sid}.scene.js"
    check(fx.exists(), f"tests/style_{sid}.scene.js exists")
    if fx.exists():
        t = fx.read_text(encoding="utf-8")
        check(f"//@style {sid}" in t, f"style_{sid}: //@style {sid}")
        check("//@narration" in t and (ROOT / "tests" / f"style_{sid}.narration.json").exists(), f"style_{sid}: a narration manifest")
        check("kinetic" in t and "actor:" in t and "camera:" in t, f"style_{sid}: kinetic type, an actor and the camera")

if FAILS:
    print(f"✗ {len(FAILS)} failure(s)")
    sys.exit(1)
print("✓ newstyles: isometric, swiss and glass are in every registry")
