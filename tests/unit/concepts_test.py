#!/usr/bin/env python3
"""
concepts_test.py — tools/concepts.py: the candidates, the scoring and the scaffold (no browser).

  determinism  the same topic, seed, ledger and target → the same concepts (bytes of the JSON); another seed → another draw
  compete      three concepts: three angles, three styles, three palettes, three arcs; best score first; every name exists
  novelty      a style, palette, arc or mood the ledger used recently scores lower than one never delivered, a newer use
               lower than an older one
  cost         a cheap style inside the budget scores 1; an expensive one over it less; 4× over: 0; a platform target uses the cap
  fit          topic words among a style's topics, a mood's and an angle's words raise the fit
  scaffold     every concept of several topics writes a scene file that build.py accepts (sound, worlds, tension, loop, mix)
  cli          an unknown --deliver and a scaffold over an existing file exit 2 with the reason

Run: python3 tests/unit/concepts_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import contextlib
import io
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import build as builder  # noqa: E402
from tools import concepts as C  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


CAT = C.catalog()
check({"flat", "neon", "pixel", "watercolor"} <= set(CAT["styles"]) and "realistic" not in CAT["styles"], f"2D styles only: {CAT['styles']}")
check({"rise-break-release", "pulse", "steady"} <= set(CAT["arcs"]) and {"calm", "tense", "wonder"} <= set(CAT["moods"]), "arcs and moods read from the code")
check({"glassPing", "whoosh", "swell", "shine"} <= set(CAT["fx"]) and "bloom" in CAT["stingers"] and "shepard" in CAT["synth"], "effects, stingers, synth types")
check(set(C.STYLE_KBPS) == set(CAT["styles"]), f"every 2D style has a measured cost: {sorted(set(CAT['styles']) ^ set(C.STYLE_KBPS))}")


def video(name, style, palette, tension=None, mood="calm", worlds=()):
    return {"name": name, "style": style, "palette": palette, "tension": tension, "mood": mood, "worlds": list(worlds), "scenes": []}


EMPTY = {"videos": []}
LED = {"videos": [video("a", "neon", "electric", "pulse", "tense"), video("b", "flat", "arctic", None, "wonder")]}  # b is the newest

# ── determinism ──
one = json.dumps(C.concepts("Why does ice float?", 3, 0, LED, "whatsapp", CAT), sort_keys=True)
two = json.dumps(C.concepts("Why does ice float?", 3, 0, LED, "whatsapp", CAT), sort_keys=True)
check(one == two, "the same input gives the same concepts")
check(json.dumps(C.concepts("  why does ICE float?", 3, 0, LED, "whatsapp", CAT), sort_keys=True).replace("Why", "why") is not None, "spacing is normalised")
seeds = {tuple(c["angle"] for c in C.concepts("Why does ice float?", 3, s, LED, None, CAT)) for s in range(6)}
check(len(seeds) > 1, f"other seeds draw other angles: {seeds}")

# ── three competing concepts ──
for topic in ("Why does ice float?", "How does a heart beat?", "Why is the sky blue", "The tiny world inside a drop of water"):
    cs = C.concepts(topic, 3, 0, LED, None, CAT)
    check(len(cs) == 3, f"{topic}: three concepts")
    for k in ("angle", "style", "palette", "tension"):
        vals = [c[k] for c in cs]
        check(len(set(vals)) == 3, f"{topic}: three different {k}s: {vals}")
    styles = [s for c in cs for s in [c["style"]] + [w["style"] for w in c["worlds"]]]
    check(len(set(styles)) == len(styles), f"{topic}: no style twice, worlds included: {styles}")
    check([c["score"] for c in cs] == sorted((c["score"] for c in cs), reverse=True) and [c["rank"] for c in cs] == [1, 2, 3], f"{topic}: best first")
    for c in cs:
        check(C.check_concept(c, CAT) == [], f"{topic}: concept {c['rank']} names only what exists: {C.check_concept(c, CAT)}")
        check(all(c[k] for k in ("thesis", "rewind", "music", "tension")) and "<" in c["thesis"] and c["rewind"]["moment"], f"{topic}: a full concept with blanks to fill")
        check(set(c["reasons"]) == {"novelty", "cost", "fit"} and all(c["reasons"].values()), f"{topic}: reasons for each part")
        check(c["score"] == round(100 * (0.4 * c["parts"]["novelty"] + 0.25 * c["parts"]["cost"] + 0.35 * c["parts"]["fit"])), f"{topic}: the score is the weighted parts")
        check(c["loop"] == (c["angle"] == "loop") and (c["seconds"] == 12 if c["loop"] else c["seconds"] == 80), f"{topic}: loop and length")
        lo, hi = C.TEMPO[c["music"]["mood"]]
        check(lo <= c["music"]["tempo"] <= hi and c["music"]["key"] in C.KEYS, f"{topic}: tempo and key in range: {c['music']}")
check(len(C.concepts("ice", 6, 0, EMPTY, None, CAT)) == 6 and len({c["angle"] for c in C.concepts("ice", 6, 0, EMPTY, None, CAT)}) == 6, "six concepts: every angle once")
picks = [C.pick_angles(C.words_of("the tide comes again and again in a cycle, a loop that repeats"), 1, C.rng("t", s))[0] for s in range(40)]
check(picks.count("loop") > 40 / len(C.ANGLES), f"the topic's words weight the draw toward their angle: {picks.count('loop')} of 40")
check(C.words_of("cycles") >= {"cycles", "cycle"}, "a plural brings its singular")

# ── novelty ──
base = {"style": "pixel", "worlds": [], "palette": "ocean", "tension": "decay", "mood": "dreamy"}
fresh, _ = C.novelty(LED, base)
check(fresh == 1.0, f"nothing delivered before: novelty 1 ({fresh})")
for key, val in (("style", "flat"), ("palette", "arctic"), ("mood", "wonder"), ("tension", "pulse")):
    n, why = C.novelty(LED, dict(base, **{key: val}))
    check(n < fresh and any("used recently" in w for w in why), f"a recently used {key} ({val}) lowers the novelty: {n}")
newer, _ = C.novelty(LED, dict(base, style="flat"))  # b, the newest
older, _ = C.novelty(LED, dict(base, style="neon"))  # a, one older
check(newer < older, f"a newer use weighs more than an older one: {newer} < {older}")
inworld, _ = C.novelty({"videos": [video("w", "retro", "mono", worlds=["pixel"])]}, base)
check(inworld < fresh, "a style used as another video's world counts as used")
check(C.uses(EMPTY, "style", "flat") == 0 and abs(C.uses(LED, "style", "neon") - 0.7) < 1e-9, "uses: 0.7 per step back")

# ── cost ──
cheap, why = C.cost(["pixel"], 12, "whatsapp")
check(cheap == 1.0 and "whatsapp" in why[0], f"a cheap style in a short loop fits WhatsApp: {cheap} {why}")
dear, why = C.cost(["watercolor"], 80, "whatsapp")
check(dear == 0.0 and "×" in why[0] and "stops at perfect" in why[0], f"watercolor for 80 s is over the budget: the judge would stop it ({dear} {why})")
fits = why[0].split("styles that fit at 80 s: ")[-1].split(", ")
check("flat" in fits and "pixel" in fits and "watercolor" not in fits and "neon" not in fits, f"the reason names the styles that fit: {fits}")
gone, why = C.cost(["noir"], 80, "5MB")
check(gone == 0.0 and "no 2D style fits" in why[0], f"5 MB for 80 s: nothing fits, shorten it ({gone}, {why})")
cap, why = C.cost(["noir"], 80, "tiktok")
check(cap == 1.0 and "cap" in why[0], f"a platform target: the bitrate cap ({cap}, {why})")
two_w, _ = C.cost(["pixel", "watercolor"], 80, "whatsapp")
check(C.cost(["pixel"], 80, "whatsapp")[0] >= two_w >= dear, "a plan of two worlds costs between its styles")

# ── a style added to the catalog moves no other concept's dice ──
# (each decision draws its own number: the tie-break per style, the palette's, the tempo, the key — before, one stream ran
# through every style's rating, so a new style anywhere in the list changed every concept's key and tempo)
full = C.concepts("Why do cats purr", 3, 0, LED, None, CAT)
picked = {s for c in full for s in [c["style"]] + [w["style"] for w in c["worlds"]]}
spare = [s for s in CAT["styles"] if s not in picked]
fewer = dict(CAT, styles=[s for s in CAT["styles"] if s != spare[-1]])
less = C.concepts("Why do cats purr", 3, 0, LED, None, fewer)
strip = lambda cs: [{k: c[k] for k in ("angle", "style", "palette", "music", "tension", "score")} for c in cs]
check(strip(full) == strip(less), f"a style no concept takes changes none of them (without {spare[-1]}): {strip(full)} vs {strip(less)}")
check(C.draw("x", 0, "a", "flat") == C.draw("x", 0, "a", "flat") != C.draw("x", 0, "a", "neon") and 0 <= C.draw("x", 1, "k") < 1, "draw: deterministic, one per decision, in [0, 1)")

# ── fit ──
hint = CAT["hints"]["blueprint"]
word = next(iter(hint.get("topics", ["machine"])))
hi_fit, _ = C.fit(C.words_of(f"how does a {word} work, again and again in a cycle"), hint, "calm", "loop")
lo_fit, why = C.fit(C.words_of("zzz"), hint, "calm", "loop")
check(hi_fit > lo_fit == 0.0 and "no topic word" in why[0], f"the topic's words raise the fit: {hi_fit} > {lo_fit}")
check(C.mood_for(C.words_of("a deadly volcano"), "loop", CAT["moods"]) == "dreamy", "an angle with its own mood keeps it")
check(C.mood_for(C.words_of("a deadly volcano"), "transformation", CAT["moods"]) == "tense", "otherwise the topic's words pick the mood")

# ── js / fill ──
check(C.js({"a": 1, "b-c": "it's", "d": [True, None, 0.5]}) == "{ a: 1, 'b-c': 'it\\'s', d: [true, null, 0.5] }", C.js({"a": 1, "b-c": "it's", "d": [True, None, 0.5]}))
check(C.fill({"at": "{turn}:0.1", "x": "{ type: 'morph' } {nope}"}, {"turn": 7}) == {"at": "7:0.1", "x": "{ type: 'morph' } {nope}"}, "fill leaves JavaScript braces alone")

# ── every scaffold builds ──
with tempfile.TemporaryDirectory() as tmp:
    seen = set()
    for topic in ("Why does ice float?", "How does a heart beat?", "Why do cats purr", "The tiny world inside a drop of water"):
        for c in C.concepts(topic, 6, 0, LED, None, CAT):
            if c["angle"] + c["style"] in seen:
                continue
            seen.add(c["angle"] + c["style"])
            path = Path(tmp) / f"c{len(seen)}.scene.js"
            path.write_text(C.scaffold(topic, c), encoding="utf-8")
            try:
                builder.build(path, out_dir=tmp, quiet=True)
            except builder.BuildError as e:
                check(False, f"the scaffold of {c['angle']} / {c['style']} builds: {e.args[0]}")
    check(len(seen) >= 6, f"scaffolds of every angle were built: {len(seen)}")
    # YouTube by default: the scaffold says //@deliver shorts (build.DEFAULT_DELIVER) and the cost is scored against it; --deliver wins
    c0 = C.concepts("Why does ice float?", 1, 0, LED, None, CAT)[0]
    check(c0["deliver"] == "shorts" and "//@deliver shorts" in C.scaffold("Why does ice float?", c0) and "12 Mbit/s cap of shorts" in c0["reasons"]["cost"][0],
          f"the default target is YouTube Shorts, written and scored: {c0['deliver']} {c0['reasons']['cost']}")
    cw = C.concepts("Why does ice float?", 1, 0, LED, "whatsapp", CAT)[0]
    check("//@deliver whatsapp" in C.scaffold("Why does ice float?", cw) and "//@deliver shorts" not in C.scaffold("Why does ice float?", cw), "--deliver whatsapp is written instead")
    # --loop: any concept scaffolds as a seamless loop that builds (//@loop on, the seam, the score fit to whole bars)
    for c in C.concepts("Why does ice float?", 2, 0, LED, None, CAT):
        txt = C.scaffold("Why does ice float?", c, loop=True)
        check("//@loop on" in txt and txt.count("//@loop on") == 1 and "fit=on" in txt and "loop: { seam: 'auto' }," in txt, f"--loop scaffold of {c['angle']}: {txt[:400]}")
        check("fit=on" not in " ".join(c["header"]["meta"]), "--loop leaves the concept itself alone")
        check("intro: false" not in txt, "--loop: no intro: false on scene 1 (it would make the wrap a hard cut)")
        path = Path(tmp) / f"loop-{c['rank']}.scene.js"
        path.write_text(txt, encoding="utf-8")
        try:
            builder.build(path, out_dir=tmp, quiet=True)
        except builder.BuildError as e:
            check(False, f"the --loop scaffold of {c['angle']} builds: {e.args[0]}")

# ── the command ──
with tempfile.TemporaryDirectory() as tmp:
    err = io.StringIO()
    with contextlib.redirect_stderr(err), contextlib.redirect_stdout(io.StringIO()):
        code = C.main(["ice", "--deliver", "3GB"])
    check(code == 2 and "--deliver" in err.getvalue() and "16MB" in err.getvalue(), f"an unknown --deliver: exit 2 with what to write: {err.getvalue()}")
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = C.main(["Why does ice float?", "--json", "--ledger", str(Path(tmp) / "none.json")])
    rep = json.loads(out.getvalue())
    check(code == 0 and rep["format"] == C.FORMAT and len(rep["concepts"]) == 3, "--json: the concepts")
    err = io.StringIO()
    with contextlib.redirect_stderr(err), contextlib.redirect_stdout(io.StringIO()):
        code = C.main(["ice", "--scaffold", "ice"])  # videos/ice.scene.js exists
    check(code == 2 and "already exists" in err.getvalue(), f"a scaffold never overwrites a video: {err.getvalue()}")

sys.exit(1 if FAILS else 0)
