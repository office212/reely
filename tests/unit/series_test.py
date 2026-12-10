#!/usr/bin/env python3
"""tools/series.py: a bible's checks, its meta laid under a scene file's (the file wins), the page part, a new bible, the
cast option parser, and an episode scaffold (numbered after the bible's episodes, recorded in it) — in a temporary root."""
import json
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import series as S  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


tmp = Path(tempfile.mkdtemp())
try:
    b = S.new_bible("demo", "Demo Show", "flat", "citrus", None, None, None, None, "16:9", None, 6)
    check(S.check(b, "demo") == [] and b["meta"]["aspect"] == "16:9" and "opening" in b["templates"] and b["episodes"] == [], f"a new bible is valid: {S.check(b)}")
    S.write(b, tmp)
    check(S.names(tmp) == ["demo"] and S.load("demo", tmp)["title"] == "Demo Show", "written and read back")
    m = S.meta_under({"title": "Ep", "series": "demo", "palette": "ocean"}, tmp)
    check(m["style"] == "flat" and m["palette"] == "ocean" and m["aspect"] == "16:9" and m["title"] == "Ep", f"the bible's meta under the file's (the file wins): {m}")
    check(S.meta_under({"title": "x"}, tmp) == {"title": "x"}, "no //@series: the meta as it is")
    part = S.page_part("demo", tmp)
    check(part["name"] == "demo" and "meta" not in part and "episodes" not in part and "templates" in part, f"the page part: {sorted(part)}")
    check(S.problems("demo", tmp) == [] and "no series/nope.json" in S.problems("nope", tmp)[0] and "have: demo" in S.problems("nope", tmp)[0], "problems: a missing bible names the ones there are")
    check("lower-case" in S.problems("Bad Name", tmp)[0], "a bad name")
    broken = dict(b, meta={"style": "flat", "colour": "red"}, zap=1)
    probs = S.check(broken, "x")
    check(any("unknown key 'zap'" in p for p in probs) and any("meta.colour" in p for p in probs), f"check: unknown keys ({probs})")
    check(S.parse_cast(["host=woman:tone=medium,hair=bob,age=40", "pet=dog"]) == {"host": {"object": "woman", "options": {"tone": "medium", "hair": "bob", "age": 40.0}}, "pet": {"object": "dog"}},
          "parse_cast")
    try:
        S.parse_cast(["host"])
        check(False, "parse_cast refuses a member without an object")
    except ValueError:
        pass
    vids = tmp / "videos"
    p, n, c, text = S.episode("demo", "Why does toast burn?", root=tmp, videos=vids)
    check(p == vids / "demo-01.scene.js" and n == 1 and p.is_file(), f"the first episode: {p}")
    check("//@series demo" in text and "//@narration demo-01.narration.json" in text and "{ series: 'opening'" in text and text.count("say:") == 5,
          "the scaffold: //@series, //@narration, the opening, the rest of the scenes")
    check("//@deliver youtube" in text, "a 16:9 bible without a target: the episode is written for YouTube (16:9 → youtube)")
    check("//@deliver" not in S.scaffold_episode(dict(S.load("demo", tmp), meta={"style": "flat", "deliver": "tiktok"}), "Toast", 3, "demo-03"),
          "a bible that names its target: the episode leaves it to the bible")
    check("//@deliver shorts" in S.scaffold_episode(dict(S.load("demo", tmp), meta={"style": "flat"}), "Toast", 3, "demo-03"), "a vertical bible: shorts")
    check(S.load("demo", tmp)["episodes"] == [{"n": 1, "topic": "Why does toast burn?", "file": str(p)}], f"recorded in the bible: {S.load('demo', tmp)['episodes']}")
    p2, n2, _, t2 = S.episode("demo", "Why does toast burn?", root=tmp, videos=vids, write_file=False, asked=["why toast?", "burnt toast pls"])
    check(n2 == 2 and p2.name == "demo-02.scene.js" and not p2.exists() and "//   · burnt toast pls" in t2, "the next is 2; a dry run writes nothing; the questions in the header")
    _, _, _, t3 = S.episode("demo", "Why does toast burn?", root=tmp, videos=vids, write_file=False)
    check(t3 == t2.replace("// viewers asked:\n//   · why toast?\n//   · burnt toast pls\n", ""), "deterministic")
    try:
        S.episode("demo", "  ", root=tmp, videos=vids)
        check(False, "an empty topic is refused")
    except S.SeriesError:
        pass
    real = S.new_bible("lab", "Lab", "realistic", None, None, "lab", "lab", {"host": {"object": "woman"}}, None, None, 4)
    check(real["set"] == "lab" and real["templates"]["opening"]["shot"]["subject"] == "host" and "block" not in real["templates"]["opening"], "a realistic bible: the host in the opening's shot")
    # the real series in the repository is valid
    for name in S.names():
        check(S.problems(name) == [], f"series/{name}.json: {S.problems(name)}")
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print(f"{'✓' if not bad else '✗'} series: {bad} failure(s)")
sys.exit(1 if bad else 0)
