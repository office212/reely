#!/usr/bin/env python3
"""tools/variants.py's pure parts: the plan's determinism and axes, the hook titles, the meta edits, the prelude, the ranking."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import variants as V  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


CAT = {"styles": ["flat", "pixel", "neon", "noir", "realistic", "watercolor"], "palettes": ["arctic", "sunset", "ocean", "candy"],
       "moods": ["dreamy", "playful", "tense", "wonder", "calm"], "arcs": ["steady", "pulse", "decay", "crescendo"], "genomes": ["zuba"]}
SRC = """//@title Ice
//@bg #000000
//@ui #ffffff
//@style flat
//@palette arctic
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on
//@narration ice.narration.json
//
// a comment
(function () {
  Reel.video({ scenes: [{ title: 'Ice *floats*', say: 'Ice floats by 9 percent.' }] });
})();
"""


def info(**kw):
    import build as builder
    meta = builder.parse_meta(SRC)
    base = {"name": "ice", "meta": meta, "src": SRC, "scenes": 1, "title": "Ice *floats*", "numbers": ["Ice *floats*", "Ice floats by 9 percent."],
            "duration": 12.0, "narrated": True, "manifest": {"lead": 0.9, "tail": 0.7, "audio": None, "voice": "estimate 155 wpm (no audio)"},
            "gridLocked": False, "tension": None}
    base.update(kw)
    return base


# ── the plan: deterministic, one or two axes each, every axis alone first ──
a = V.plan(info(), 6, None, 0, CAT)
b = V.plan(info(), 6, None, 0, CAT)
check(a == b, "the same seed gives the same plan")
check(V.plan(info(), 6, None, 1, CAT) != a, "another seed gives another plan")
check(len(a) == 6 and [v["id"] for v in a] == [f"v{i}" for i in range(1, 7)], f"six variants v1…v6: {[v['id'] for v in a]}")
check(all(1 <= len(v["axes"]) <= 2 for v in a), "each variant differs along one or two axes")
check(sorted(next(iter(v["axes"])) for v in a) == sorted(x for x in V.AXES if x != "time"), f"six variants of a 2D video: every axis alone once (time is a realistic video's) ({[list(v['axes']) for v in a]})")
eight = V.plan(info(), 8, None, 0, CAT)
check(all(len(v["axes"]) == 2 for v in eight[6:]), "after the singles come pairs")
for v in V.plan(info(), 20, None, 3, CAT):
    ax = v["axes"]
    check(ax.get("style") not in ("flat", "realistic", "three3d", "space"), f"style never the original's or a 3D one: {ax.get('style')}")
    check(ax.get("palette") != "arctic", "palette never the original's")
    check(ax.get("tension") not in ("steady", None) or "tension" not in ax, "tension never 'steady'")
    if "music" in ax:
        m = ax["music"]
        check(m["mood"] != "wonder" and m["mood"] in CAT["moods"], f"music: another mood ({m})")
        lo, hi = V.TEMPO[m["mood"]]
        check(lo <= m["tempo"] <= hi, f"music: tempo inside the mood's range ({m})")
styles = [v["axes"]["style"] for v in V.plan(info(), 30, ["style"], 0, CAT)]
check(len(styles) == len(set(styles)) == 5, f"one axis, many variants: each a different style, as many as there are ({styles})")
pp = [x["axes"] for x in V.plan(info(), 9, ["pace", "palette"], 0, CAT)]
check(len(pp) == 7 and all(a not in pp[:i] for i, a in enumerate(pp)), f"no two variants are the same: 1 pace + 3 palettes + 3 pairs ({pp})")
check("genome:zuba" in styles,f"a genome is one of the styles ({styles})")
only = V.plan(info(), 4, ["palette", "hook"], 0, CAT)
check(all(set(v["axes"]) <= {"palette", "hook"} for v in only), "--axes limits the axes")
check(not any("pace" in v["axes"] for v in V.plan(info(narrated=False), 10, None, 0, CAT)), "no pace variant without a narration manifest")
locked = V.plan(info(gridLocked=True), 10, ["music"], 0, CAT)
check(all(v["axes"]["music"]["tempo"] is None for v in locked), "a manifest cut on the grid keeps the tempo")
try:
    V.plan(info(), 3, ["colour"], 0, CAT)
    check(False, "an unknown axis fails")
except V.VariantError as e:
    check("unknown axis" in str(e), str(e))

# ── hook titles ────────────────────────────────────────────────────────────
f = V.hook_forms("Ice *floats*", ["Ice floats by 9 percent."], 12)
check(f.get("question") == "Why ice *floats*?", f"question: {f}")
check(f.get("number") == "*9%* — ice floats", f"number: {f}")
f = V.hook_forms("Why does ice *float?*", [], 71.6)
check("question" not in f and f.get("number") == "*72 seconds* — why does ice float?", f"a question already; the length as the number: {f}")
check(V.hook_forms("How it works", [], None) == {"question": "How it works?"}, "a wh- word just takes the question mark")
check(V.first_number(["no", "38× more air"]) == "38×", "the number keeps its unit")

# ── meta edits and the variant's text ──────────────────────────────────────
check(V.music_line("mood=wonder key=D tempo=96 arp=on", "tense", 124) == "mood=tense key=D tempo=124 arp=on", "music_line replaces in place")
check(V.music_line("mood=calm file=a.mp3", "tense", None) == "mood=tense file=a.mp3", "music_line: a file keeps its tempo")
check(V.music_line("mood=calm", None, 100) == "mood=calm tempo=100", "music_line adds a missing key")
s = V.set_meta(SRC, "style", "pixel")
check("//@style pixel" in s and "//@style flat" not in s, "set_meta replaces")
s = V.set_meta(SRC, "loudness", "-14")
check(s.split("\n").index("//@loudness -14") == 10, "set_meta adds at the end of the meta block")
import build as builder  # noqa: E402
meta = builder.parse_meta(SRC)
spec = {"id": "v2", "seed": 0, "axes": {"style": "pixel", "hook": {"form": "question", "title": "Why ice *floats*?"}, "tension": "pulse"}}
t = V.render(SRC, meta, spec, ROOT / "videos", ROOT / "out" / "ice" / "variants", "ice.scene.js")
tm = builder.parse_meta(t)
check(tm["style"] == "pixel" and tm["palette"] == "arctic", f"meta axes set, the rest kept: {tm}")
check(tm["narration"] == "../../../videos/ice.narration.json", f"the narration path rebased: {tm['narration']}")
check("intro: false" in t and "b.at = 0" in t and '"Why ice *floats*?"' in t and "def.tension = \"pulse\"" in t, "the prelude carries hook and tension")
check(t.index("Reel.video = function") < t.index("Reel.video({"), "the prelude comes before the video")
check(V.render(SRC, meta, spec, ROOT / "videos", ROOT / "out" / "ice" / "variants", "ice.scene.js") == t, "render is deterministic")
t2 = V.render(SRC, meta, {"id": "v1", "axes": {"palette": "ocean"}}, ROOT / "videos", ROOT / "videos", "ice.scene.js")
check("Reel.video = function" not in t2 and "//@palette ocean" in t2 and "//@narration ice.narration.json" in t2, "a meta-only variant has no prelude")
t3 = V.render(SRC, meta, {"id": "v3", "axes": {"pace": "tight"}}, ROOT / "videos", ROOT / "out", "ice.scene.js", narration="ice.v3.narration.json")
check("//@narration ice.v3.narration.json" in t3 and "s.pace = 'tight'" in t3, "pace: its own manifest, every scene tight")

# ── a realistic video's hook: it opens closer (the shot one size nearer, on a push-in) ─────────────
RSRC = SRC.replace("//@style flat", "//@style realistic").replace(
    "[{ title: 'Ice *floats*', say: 'Ice floats by 9 percent.' }]",
    "[{ title: 'Ice *floats*', say: 'Ice floats by 9 percent.', shot: 'woman in a room, window light, drift, medium' }]")
rinfo = info(meta=builder.parse_meta(RSRC), src=RSRC)
ok, why = V.applicable(rinfo)
check("hook" in ok and "style" not in ok, f"a realistic video varies its hook, never its style: {ok} {why}")
forms = V.pool_forms(rinfo)
check(forms.get("closer") == "Ice *floats*" and "question" in forms, f"a realistic hook adds the 'closer' form: {forms}")
check("closer" not in V.pool_forms(info()), "a 2D video has no 'closer' form")
rh = [v for v in V.plan(rinfo, 12, ["hook"], 0, CAT)]
check(rh and all(v["axes"]["hook"].get("real") for v in rh), f"every realistic hook opens closer: {rh}")
check(all("real" not in v["axes"].get("hook", {}) for v in V.plan(info(), 12, None, 0, CAT)), "a 2D hook spec is as before")
rt = V.render(RSRC, rinfo["meta"], {"id": "v1", "axes": {"hook": {"form": "closer", "title": "Ice *floats*", "real": True}}}, ROOT / "videos", ROOT / "videos", "ice.scene.js")
check("cam.move = 'push-in'" in rt and "Reel.real.parse" in rt and "move: 'settle'" not in rt, "the realistic prelude: the 3D shot nearer, no 2D settle camera")
# the prelude run on the definition (in Node, with a stand-in parse): medium → close on a push-in; a person's close → headshot
import subprocess  # noqa: E402
pre = V.prelude({"hook": {"form": "closer", "title": "Ice", "real": True}})
js = ("var Reel = { real: { parse: function (s) { return { shot: { subject: 'woman', set: 'room', camera: { move: 'drift', size: s.indexOf('close') >= 0 ? 'close' : 'medium' } } }; } },"
      " video: function (d) { console.log(JSON.stringify(d.scenes.map(function (s) { return [s.shot.camera, s.title, s.transition]; }))); } };\n" + pre
      + "Reel.video({ scenes: [{ title: 'Ice', shot: 'woman in a room, medium' }] });\n"
      + "Reel.video({ scenes: [{ title: 'Ice', shot: { subject: 'woman', camera: { size: 'close' } } }] });\n"
      + "Reel.video({ scenes: [{ title: 'Ice', shot: { subject: 'sphere', camera: 'orbit' } }] });\n")
outp = subprocess.run(["node", "-e", js], capture_output=True, text=True).stdout.split("\n")
check(outp[0] == '[[{"move":"push-in","size":"close"},{"text":"Ice","at":0},{"intro":false}]]', f"a sentence's medium opens close, on a push-in: {outp[0]}")
check(outp[1].startswith('[[{"size":"headshot","move":"push-in"}'), f"a person's close-up opens on the headshot: {outp[1]}")
check(outp[2].startswith('[[{"move":"push-in","size":"close"}'), f"an unwritten size counts as medium: {outp[2]}")

# ── how a pace variant is timed again ──────────────────────────────────────
args, how = V.narrate_args({"audio": None, "voice": "estimate 150 wpm (no audio)", "lead": 0.9, "tail": 0.7}, ROOT, "/tmp")
check(how == "estimate" and "--estimate" in args and args[args.index("--rate") + 1] == "150", f"no audio: --estimate at the same rate ({args})")
args, how = V.narrate_args({"audio": "x.mp3", "voice": "espeak-ng en-gb 140 wpm", "lead": 0.9, "tail": 0.7}, ROOT, "/tmp")
check(how == "espeak-ng" and "--voice" in args and "en-gb" in args and "--estimate" not in args, f"espeak: spoken again ({args})")

# ── ranking ────────────────────────────────────────────────────────────────
rows = [{"id": "v1", "judge": {"score": 90, "pass": False}}, {"id": "v2", "judge": {"score": 82, "pass": True}},
        {"id": "v3", "judge": {"score": None, "pass": False}}, {"id": "v0", "judge": {"score": 82, "pass": True}}]
check([r["id"] for r in V.rank(rows)] == ["v0", "v2", "v1", "v3"], f"rank: clears the bar, then score, then id ({[r['id'] for r in V.rank(rows)]})")

# ── the time axis: a realistic video's time of day ─────────────────────────
r = info(meta={"style": "realistic", "music": "mood=calm key=C tempo=80"}, light="night")
ok, why = V.applicable(r)
check("time" in ok and "style" not in ok, f"time applies to a realistic video, style does not ({ok})")
check("time" not in V.applicable(info())[0] and "realistic" in V.applicable(info())[1]["time"], "time is a realistic video's axis only")
tp = V.plan(r, 3, ["time"], 0, CAT)
check([v["axes"]["time"] for v in tp] and all(v["axes"]["time"] in V.TIMES and v["axes"]["time"] != "night" for v in tp)
      and len({v["axes"]["time"] for v in tp}) == 3, f"three times of day, none the video's own (night): {tp}")
pre = V.prelude({"time": "golden"})
check("light: \"golden\"" in pre and "Reel.real.parse(sh)" in pre, "the prelude lights every shot at that time (a sentence read first)")

sys.exit(1 if bad else 0)
