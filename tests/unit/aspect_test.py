#!/usr/bin/env python3
"""tools/aspect.py and the build's //@aspect: parsing, sizes, folders; a 9:16 page carries no aspect key; another aspect
names its build folder; a style that cannot draw an aspect fails the build with one line."""
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import build as builder  # noqa: E402
from tools import aspect as A  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


check(A.parse("16x9") == "16:9" and A.parse("16/9") == "16:9" and A.parse(" Landscape ") == "16:9" and A.parse("square") == "1:1"
      and A.parse("9:16") == "9:16" and A.parse("vertical") == "9:16", "parse: spellings and names")
for bad_value in ("4:3", "", "wide-ish"):
    try:
        A.parse(bad_value)
        check(False, f"parse refuses {bad_value!r}")
    except ValueError as e:
        check("//@aspect must be" in str(e), f"one line: {e}")
check(A.size("16:9") == (1920, 1080) and A.size("1:1") == (1080, 1080) and A.size() == (1080, 1920), "sizes")
check(A.slug("16:9") == "16x9" and A.of_meta({}) == "9:16" and A.of_meta({"aspect": "1:1"}) == "1:1", "slug, of_meta")

tmp = Path(tempfile.mkdtemp())
try:
    src = (ROOT / "tests" / "frame0.scene.js").read_text(encoding="utf-8")
    plain = tmp / "plain.scene.js"
    plain.write_text(src, encoding="utf-8")
    wide = tmp / "wide.scene.js"
    wide.write_text(src.replace("//@title", "//@aspect 16:9\n//@title", 1), encoding="utf-8")
    check(A.own(plain) == "9:16" and A.own(wide) == "16:9", "own: the file's //@aspect")
    check(A.folder(plain) == "plain" and A.folder(plain, "16:9") == "plain-16x9" and A.folder(wide, "16:9") == "wide"
          and A.folder(wide, "9:16") == "wide-9x16", "folder: a suffix only when not the file's own aspect")
    h = Path(builder.build(plain, quiet=True))
    check(h.parent.name == "plain" and A.page_meta(h).get("aspect") is None and A.frame_of(h) == (1080, 1920), "9:16: no aspect key in the page")
    h2 = Path(builder.build(plain, quiet=True, aspect_override="1:1"))
    check(h2.parent.name == "plain-1x1" and A.frame_of(h2) == (1080, 1080), f"--aspect 1:1: its own folder ({h2.parent.name}) and frame")
    h3 = Path(builder.build(wide, quiet=True))
    check(h3.parent.name == "wide" and A.frame_of(h3) == (1920, 1080), "//@aspect 16:9: the file's own folder, a 1920×1080 frame")
    shutil.rmtree(h.parent, ignore_errors=True)
    shutil.rmtree(h2.parent, ignore_errors=True)
    shutil.rmtree(h3.parent, ignore_errors=True)
    nope = tmp / "nope.scene.js"
    nope.write_text(src.replace("//@style flat", "//@style woodcut").replace("//@title", "//@aspect 16:9\n//@title", 1), encoding="utf-8")
    try:
        builder.build(nope, quiet=True)
        check(False, "woodcut at 16:9 fails the build")
    except builder.BuildError as e:
        msg = " ".join(e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])])
        check("//@aspect 16:9" in msg and "woodcut" in msg and "flat" in msg, f"one line naming the styles that can: {msg}")
    bogus = tmp / "bogus.scene.js"
    bogus.write_text(src.replace("//@title", "//@aspect 4:3\n//@title", 1), encoding="utf-8")
    try:
        builder.build(bogus, quiet=True)
        check(False, "//@aspect 4:3 fails the build")
    except builder.BuildError as e:
        check("//@aspect must be" in str(e.args[0]), f"{e.args[0]}")
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print(f"{'✓' if not bad else '✗'} aspect: {bad} failure(s)")
sys.exit(1 if bad else 0)
