#!/usr/bin/env python3
"""
genome_test.py — tools/genome.py: style genomes as data (no browser).

  validation   every committed genome and every invented one is sound; a broken field is named; an unknown font, a bad
               enum, a number out of range and a wrong format are refused
  determinism  invent: the same seed → the same genome (bytes of the JSON), another seed → another; breed: the same parents
               and seed → the same child, another seed → another
  contrast     the engine's mood grounds are mirrored; every invented, extracted and bred palette meets the bounds (text 4.5,
               accent 3); a low-contrast palette is reported and repaired
  extract      every hand-written 2D style reads as a valid genome (its fonts and motion signature from its code)
  build        //@style genome:<name> builds; a missing genome fails with one line that names it

Run: python3 tests/unit/genome_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import build as builder  # noqa: E402
from tools import genome as G  # noqa: E402

FAILS = []


def ok(cond, what):
    if not cond:
        FAILS.append(what)
        print(f"  ✗ {what}")


def dump(g):
    return json.dumps(g, sort_keys=True)


# ── validation ─────────────────────────────────────────────────────────────
for f in sorted(G.GENOMES.glob("*.json")):
    g = json.loads(f.read_text(encoding="utf-8"))
    ok(G.validate(g) == [], f"committed genome {f.name} is valid: {G.validate(g)}")
    ok(g["name"] == f.stem, f"{f.name}: its name is its file name")
base = G.invent(5)
for path, bad, word in (("fonts.display", "Comic Sans", "fonts.display"), ("brush.edge", "fuzzy", "brush.edge"), ("brush.width", 99, "brush.width"),
                        ("texture.mode", "boil", "texture.mode"), ("transition.type", "spin", "transition.type"), ("motion.twos", 7, "motion.twos")):
    g = json.loads(json.dumps(base))
    a, b = path.split(".")
    g[a][b] = bad
    ok(any(word in p for p in G.validate(g)), f"validate names {path} = {bad!r}: {G.validate(g)}")
ok(G.validate(dict(base, format="x")) != [], "a wrong format is refused")
ok(G.validate(dict(base, name="Bad Name")) != [], "a bad name is refused")
ok(G.validate([]) != [], "a genome that is not an object is refused")

# ── determinism ────────────────────────────────────────────────────────────
ok(dump(G.invent(11)) == dump(G.invent(11)), "invent: the same seed gives the same genome")
ok(dump(G.invent(11)) != dump(G.invent(12)), "invent: another seed gives another genome")
flat, wood = G.extract("flat"), G.extract("woodcut")
c1, c2 = G.breed(flat, wood, 3), G.breed(flat, wood, 3)
ok(dump(c1) == dump(c2), "breed: the same parents and seed give the same child")
ok(dump(c1) != dump(G.breed(flat, wood, 4)), "breed: another seed gives another child")
ok(c1["origin"] == {"bred": {"a": "flat", "b": "woodcut", "seed": 3}}, f"breed records its parents: {c1['origin']}")
committed = G.GENOMES / "flatcut.json"
if committed.is_file():
    want = json.loads(committed.read_text(encoding="utf-8"))
    ok(dump(G.breed(flat, wood, 3, "flatcut")) == dump(want), "styles/genomes/flatcut.json is `reely style breed flat woodcut --seed 3 --name flatcut`")

# ── flair ──────────────────────────────────────────────────────────────────
g7 = G.invent(7)
fl = g7.get("flair") or {}
ok(fl.get("shade") in G.SHADES and fl.get("ground") in G.GROUND_SHAPES[1:] and fl.get("title") in G.TITLE_PLATES[1:] and 0.08 <= fl.get("groundAlpha", 0) <= 0.35,
   f"invent gives every genome a flair: {fl}")
bare = {k: v for k, v in g7.items() if k != "flair"}
ok(G.validate(bare) == [], "a genome without flair is valid (it paints as before)")
bad = dict(g7, flair=dict(fl, shade="plaid"))
ok(any("flair.shade" in m for m in G.validate(bad)), "an unknown flair.shade is named")
bad = dict(g7, flair=dict(fl, groundAlpha=0.9))
ok(any("flair.groundAlpha" in m for m in G.validate(bad)), "a flair.groundAlpha out of range is named")
ok("flair" not in c1, "two hand-written parents breed a child without flair")
ok("flair" in G.breed(g7, flat, 1), "a parent with flair passes it on")
zuba = json.loads((G.GENOMES / "zuba.json").read_text(encoding="utf-8"))
ok(G.validate(zuba) == [] and zuba.get("flair", {}).get("shade") == "hatch", "styles/genomes/zuba.json carries its flair")

# ── contrast ───────────────────────────────────────────────────────────────
ok(G.mix("#000000", "#ffffff", 0) == "#000000" and G.mix("#000000", "#ffffff", 1) == "#ffffff", "mix: the ends are the colours")
ok(abs(G.contrast("#000000", "#ffffff") - 21) < 1e-6, "contrast: black on white is 21 : 1")
for s in range(1, 120):
    g = G.invent(s)
    ok(G.contrast_problems(g["palette"]) == [], f"invent {s}: the palette meets the bounds")
for st in G.TRAITS:
    ok(G.contrast_problems(G.extract(st)["palette"]) == [], f"extract {st}: the palette meets the bounds")
for s in range(10):
    ok(G.contrast_problems(G.breed(flat, wood, s)["palette"]) == [], f"breed seed {s}: the palette meets the bounds")
grey = {"paper": "#9a9a9a", "ink": "#777777", "accent": "#aaaaaa", "colors": ["#888888"] * 6}
ok(G.contrast_problems(grey) != [], "a grey-on-grey palette is reported")
fixed = G.repair_contrast(grey)
ok(G.contrast_problems(fixed) == [], f"repair brings it inside the bounds: {G.contrast_problems(fixed)}")
for m, what, r, need in G.contrast_report(G.invent(3)["palette"]):
    ok(r >= need, f"invent 3: {what} of {m} is {r:.2f}")
moods = G.moods_of({"paper": "#ffffff", "ink": "#000000", "accent": "#ff0000", "colors": ["#ff0000"] * 6})
ok(set(moods) == set(G.MOODS) and moods["night"][1] == "#000000", "moods_of mirrors the engine's six mood grounds")

# ── build ──────────────────────────────────────────────────────────────────
scene = ROOT / "tests" / "genome.scene.js"
try:
    html = builder.build(scene, quiet=True, out_dir=str(ROOT / "out" / "_unit"), name="genome-unit")
    src = Path(html).read_text(encoding="utf-8")
    ok("window.Reel.genome = { spec:" in src and "styles/_genome.js" in src, "the page carries the genome ahead of styles/_genome.js")
except builder.BuildError as e:
    ok(False, f"tests/genome.scene.js builds: {e.args[0]}")
try:
    builder.build(scene, style_override="genome:nosuchgenome", quiet=True, out_dir=str(ROOT / "out" / "_unit"), name="genome-unit-bad")
    ok(False, "a missing genome fails the build")
except builder.BuildError as e:
    msg = " ".join(e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])])
    ok("genome:nosuchgenome" in msg and "styles/genomes" in msg, f"the missing genome is named: {msg}")

print(f"genome_test: {'ok' if not FAILS else f'{len(FAILS)} failure(s)'}")
sys.exit(1 if FAILS else 0)
