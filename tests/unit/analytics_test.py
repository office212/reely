#!/usr/bin/env python3
"""tools/analytics.py: the export formats (CSV long and wide, JSON), names, shares and percentages; the summary of a
retention curve; the merge with the judge's credits; the weights (Pearson r, n ≥ 3, the factor's bounds) and the
reweighted bar — nothing moves without data. Also the topics ranking and `reely episode next`'s clustering."""
import json
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import analytics as A  # noqa: E402
from tools import episode as E  # noqa: E402
from tools import judge as J  # noqa: E402
from tools import topics as T  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


# names and values
check(A.video_name("videos/ice.scene.js") == "ice" and A.video_name("out/ice/ice.whatsapp.mp4") == "ice" and A.video_name("Ice.mp4") == "ice"
      and A.video_name("sky.proxy.mp4") == "sky", "video names")
check(A.share("85%") == 0.85 and A.share("0.4") == 0.4 and A.share(70) == 0.7, "shares and percentages")
check(A.number("1,200") == 1200 and A.number("3.5k") == 3500 and A.number("") is None, "views")
check(A.curve_of([(0, 1), (2, 0.6), (4, 0.5)]) == [1.0, 0.8, 0.6, 0.55, 0.5], "a curve at whole seconds, interpolated")
# the formats
long = "video,second,retention,views\nice,0,1,900\nice,1,0.9,900\nice,2,0.8,900\nsky.mp4,0,100,50\nsky.mp4,1,50,50\n"
wide = "video,views,0,1,2\nice,900,1,0.9,0.8\nsky.mp4,50,100%,50%,\n"
js = json.dumps([{"video": "ice", "views": 900, "retention": [1, 0.9, 0.8]}, {"video": "sky.mp4", "views": 50, "retention": [[0, 1], [1, 0.5]]}])
a, b, c = A.parse_rows(long), A.parse_rows(wide), A.parse_rows(js)
check(a == b == c and a["ice"] == {"views": 900, "retention": [1.0, 0.9, 0.8]} and a["sky"]["retention"] == [1.0, 0.5], f"long = wide = JSON: {a} {b} {c}")
for text, what in (("", "empty"), ("foo,bar\n1,2\n", "no video column"), ("video,views\nice,1\n", "neither long nor wide"), ("[1]", "not an object")):
    try:
        A.parse_rows(text, "x.csv")
        check(False, f"refused: {what}")
    except A.AnalyticsError as e:
        check(str(e).startswith("x.csv") or "empty" in str(e), f"one line ({what}): {e}")
s = A.summary([1.0, 0.8, 0.6, 0.5])
check(s == {"mean": round((0.9 + 0.7 + 0.55) / 3, 4), "hold3": 0.5, "end": 0.5}, f"summary: {s}")

# merge with the judge's credits; weights
tmp = Path(tempfile.mkdtemp())
try:
    rets = {"a": 0.9, "b": 0.7, "c": 0.5, "d": 0.3}
    hooks = {"a": True, "b": True, "c": False, "d": False}          # the hook went with retention
    costs = {"a": False, "b": True, "c": True, "d": True}          # the cost went against it
    for v in rets:
        (tmp / v).mkdir()
        ms = [{"id": "hook", "pass": hooks[v], "credit": None}, {"id": "cost", "pass": costs[v]}, {"id": "loop", "pass": None},
              {"id": "tension", "pass": True, "credit": 0.5}]
        (tmp / v / "judge.latest.json").write_text(json.dumps({"score": 80, "page": "x", "measures": ms}), encoding="utf-8")
    rows = {v: {"views": 100, "retention": [1.0, r, r]} for v, r in rets.items()}
    data = A.merge(None, rows, "s.csv", out_root=tmp)
    check(data["videos"]["a"]["judge"]["measures"] == {"hook": 1.0, "cost": 0.0, "tension": 0.5}, f"the snapshot: credits of the measures that applied ({data['videos']['a']['judge']})")
    w = A.weights(data, ["hook", "cost", "loop", "tension", "layout"])
    check(w["hook"]["r"] > 0.8 and 1 < w["hook"]["factor"] <= 1 + 0.5 * 4 / 9 + 1e-9, f"hook went with retention: weighs more ({w['hook']})")
    check(w["cost"]["r"] < -0.5 and w["cost"]["factor"] < 1, f"cost went against it: weighs less ({w['cost']})")
    check(w["loop"] == {"r": None, "n": 0, "factor": 1.0} and w["tension"]["factor"] == 1.0 and w["layout"]["n"] == 0, f"no data or no variation: as written ({w['loop']}, {w['tension']})")
    check(A.factor(1, 10 ** 9) <= A.HI and A.factor(-1, 10 ** 9) >= A.LO and abs(A.factor(1, 10 ** 9) - 1.5) < 1e-6, "the factor is bounded to 0.5…1.5")
    bar = J.load_bar()
    nb, rep = A.reweight(bar, data)
    check(nb["measures"]["hook"]["weight"] > bar["measures"]["hook"]["weight"] and nb["measures"]["cost"]["weight"] < bar["measures"]["cost"]["weight"]
          and nb["measures"]["motion"]["weight"] == bar["measures"]["motion"]["weight"] and nb["score"] == bar["score"], "the reweighted bar: only the weights move")
    check(set(rep["moved"]) == {"hook", "cost"} and rep["moved"]["hook"]["from"] == 15, f"the report: {rep}")
    check(bar["measures"]["hook"]["weight"] == 15, "the bar itself is not changed")
    check(A.reweight(bar, None) == (bar, None), "no analytics: the bar as written")
    two = A.merge(None, {k: rows[k] for k in ("a", "b")}, "s.csv", out_root=tmp)
    check(A.reweight(bar, two)[0] is bar, "fewer than three videos: nothing moves")
    check(A.merge(None, rows, "s.csv", out_root=tmp) == data, "deterministic")
    p = A.save(data, tmp / "an.json")
    check(A.load(p) == data and A.load(tmp / "none.json") is None, "saved and loaded")
    # the judge's headline with moved weights
    ms = [{"id": "hook", "pass": True, "weight": 30}, {"id": "cost", "pass": False, "weight": 5}]
    check(abs(J.weighted(ms) - 100 * 30 / 35) < 1e-9, "the headline score uses the moved weights")
finally:
    shutil.rmtree(tmp, ignore_errors=True)

# topics: the built-in library, a delivered topic ranks low, deterministic
led = {"videos": [{"name": "ice", "file": "videos/ice.scene.js"}]}
r1 = T.rank(["Why does ice float?", "Why do cats purr?", "How do magnets work?"], led)
check(r1 == T.rank(["Why does ice float?", "Why do cats purr?", "How do magnets work?"], led), "topics: deterministic")
ice = next(r for r in r1 if r["topic"] == "Why does ice float?")
check(ice["parts"]["novelty"] == 0.0 and ice["rank"] == 3, f"a delivered topic has no novelty and ranks last: {ice}")
check(all(0 <= r["score"] <= 100 for r in r1) and [r["rank"] for r in r1] == [1, 2, 3], "scores and ranks")
check(T.hook("Why is the sky blue?")[0] == 0.75 and T.hook("The 10 fastest animals")[0] == 0.5, "the hook")
check(len(T.TOPICS) >= 20 and len(set(t.lower() for t in T.TOPICS)) == len(T.TOPICS), "the built-in library")
d, why = T.demand(T.content("Why does ice melt?"), [("Why Does Ice Float?", T.content("Why Does Ice Float?"))],
                  {"videos": {"ice": {"mean": 0.9}, "sky": {"mean": 0.5}}})
check(d > 0.5 and "ice 90%" in why, f"demand follows the retention of similar videos ({d}, {why})")
check(T.demand(T.content("x"), [], None) == (0.5, "no analytics"), "no analytics: neutral demand")

# episode next: clusters
qs = ["why does bread go stale so fast??", "How come stale bread gets hard?", "why do onions make you cry", "Why does my bread go stale in the fridge?",
      "onions sting my eyes, why?", "what makes popcorn pop"]
cl = E.clusters(qs)
check([c["word"] for c in cl][:2] == ["bread", "onion"] and cl[0]["questions"] == [0, 1, 3], f"clusters: the most shared word first ({[(c['word'], c['questions']) for c in cl]})")
check(cl[0]["topic"] == "Why does my bread go stale in the fridge?" or cl[0]["topic"].endswith("?"), f"the representative, cleaned: {cl[0]['topic']}")
check(E.clean("why  is it ?? lol") == "Why is it?", "clean")
rows = E.rank(qs, {"episodes": [{"topic": "Why do onions make you cry?"}]}, {"videos": []})
check(rows[0]["asked"] == 3 and not rows[0]["answered"] and rows[-1]["answered"] and rows[-1]["word"] == "onion", f"rank: most asked first, answered last ({rows})")
tmp = Path(tempfile.mkdtemp())
try:
    f = tmp / "q.csv"
    f.write_text("name,comment\nana,why is bread stale?\nbob,\"bread, why stale\"\n", encoding="utf-8")
    check(E.read_questions(f) == ["why is bread stale?", "bread, why stale"], "questions from a CSV")
    f.write_text("# c\nana: why A?\n- why B?\n\n", encoding="utf-8")
    check(E.read_questions(f) == ["why A?", "why B?"], "questions from text")
finally:
    shutil.rmtree(tmp, ignore_errors=True)

print(f"{'✓' if not bad else '✗'} analytics, topics, episode: {bad} failure(s)")
sys.exit(1 if bad else 0)
