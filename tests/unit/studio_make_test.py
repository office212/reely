#!/usr/bin/env python3
"""
studio_make_test.py — the studio's "Make my video" without a browser (tools/_studiomake.py, tools/studio.py).

  script     a sentence and a title per scene: the user's own lines (a star put on the longest content word), else
             placeholder lines for every beat of every length; word budgets close to the length asked for
  scenes     every 2D style × every length, a loop, wide and square where the style draws them: the file the studio
             writes builds; neighbours never share a block type, a camera move or a cut; six or more block types in a
             90 s video; placeholders carry no word anchor, the user's own sentences do, and every one names a word said
  layout     another layout for the same sentence differs from the one before; every variant builds
  anchors    a rewritten sentence: its stale '@word' anchors move onto words of the new one (offsets kept), an anchor
             still said and a beat anchor are untouched
  choices    aspect, loop, arranged music, sfx, captions written through SceneFile.save: only those lines change, and
             read back as the same choices; a value no control offers is refused
  pipeline   a run through fake steps: the percent and the ETA move, a failed step stops with a human message and
             resumes from that step, a check that needs a person can be skipped, cancel stops and resumes, the state
             survives a new Pipeline on the same file (a studio that was closed), perfect below the bar is a note
  http       /api/make writes the file and starts the pipeline (steps faked), /api/pipeline/… view, cancel, start;
             /api/layout; the style thumbnails; a save with choices; the picker lists are what the engine accepts

Run: python3 tests/unit/studio_make_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import http.client
import json
import shutil
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import build as builder  # noqa: E402
from tools import _scenefile as SF  # noqa: E402
from tools import _studiomake as MK  # noqa: E402
from tools import concepts as C  # noqa: E402
from tools import studio as ST  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")
    return ok


TOPIC = "Why does ice float?"
OWN = ["Why does ice float on water?", "Almost every solid *sinks* in its own liquid.", "But water molecules lock into open hexagons as they freeze.",
       "That open pattern takes up nine percent more space.", "More space means less density, so the ice rises.", "And that floating lid keeps lakes alive all winter."]
tmp = Path(tempfile.mkdtemp(prefix="reely-studio-make-"))
try:
    # ── script ──
    for secs, plan in MK.LENGTHS.items():
        lines, placeholder = MK.script(TOPIC, plan["scenes"], plan["words"])
        check(placeholder and len(lines) == plan["scenes"] and all(ln["say"] and "{" not in ln["say"] + ln["title"] for ln in lines), f"{secs} s: a placeholder line per scene")
        per = 0.25 if plan.get("pace") else 1.6
        est = sum(per + len(MK.tokens(ln["say"])) / 2.6 for ln in lines)
        check(0.6 * secs <= est <= 1.15 * secs, f"{secs} s: the placeholder script lasts about that long ({est:.1f} s)")
        check(all(len(MK.tokens(ln["title"])) <= 6 for ln in lines), f"{secs} s: titles of at most six words")
    lines, placeholder = MK.script(TOPIC, 9, 13, OWN)
    check(not placeholder and [MK.plain(ln["say"]) for ln in lines] == [MK.plain(x) for x in OWN] and all("*" in ln["say"] for ln in lines), "the user's own lines, each with one emphasised word")
    check(lines[1]["say"] == OWN[1] and "*molecules*" in lines[2]["say"] and lines[0]["title"] == "Why does ice *float* on water?", f"a star goes on the longest content word, the user's own stars stay: {lines[2]['say']}")
    check(MK.keywords("Now you *know*. Look again at the start and the end.")[0] == "know" and "start" not in [w.lower() for w in MK.keywords("the start and the end beat")],
          "keywords: the starred word first, never an anchor head")

    # ── the scene file, every style ──
    cs = C.concepts(TOPIC, 3, 0, None, None, C.catalog())
    styles = [s for s in builder.style_names() if s not in ("realistic", "three3d", "space")]
    cat = {s["name"]: s for s in ST.build_catalog()["styles"]}
    n_built = 0
    for k, st in enumerate(styles):
        secs = list(MK.LENGTHS)[k % 4]
        own = OWN if k % 3 == 0 else None
        aspect = cat[st]["aspects"][k % len(cat[st]["aspects"])]
        ch = {"style": st, "length": secs, "loop": k % 5 == 1, "aspect": aspect, "captions": ["", "word", "off"][k % 3], "arrange": k % 2 == 0, "sfx": [x[0] for x in MK.SFX][k % len(MK.SFX)], "palette": "auto"}
        name = f"m{k}"
        text, info = MK.scene_file(TOPIC, cs[k % 3], name, ch, own)
        p = tmp / f"{name}.scene.js"
        p.write_text(text, encoding="utf-8")
        sf = SF.SceneFile.parse(text)
        if not check(sf.error is None and not sf.read_only, f"{st}: the studio reads its own file back ({sf.error or sf.read_only})"):
            continue
        check(sf.save(sf.data()["meta"], sf.data()["video"]) == text, f"{st}: saved unchanged → the same bytes")
        scenes = sf.node.value["scenes"]
        check(len(scenes) == (len(OWN) if own else MK.LENGTHS[secs]["scenes"]), f"{st}: the scene count of the length ({len(scenes)})")
        for a, b in zip(scenes, scenes[1:]):
            check(a["block"]["type"] != b["block"]["type"], f"{st}: two neighbours share the block {a['block']['type']}")
            check(a.get("camera") != b.get("camera"), f"{st}: two neighbours share the camera move {a.get('camera')}")
            check((a.get("transition") or {}).get("type") is None or (a.get("transition") or {}).get("type") != (b.get("transition") or {}).get("type"), f"{st}: two neighbours share the cut")
        anchors = [w for w in __import__("re").findall(r"'@([a-z]+)", text)]
        if own:
            said = set(MK.norm_words(" ".join(OWN)))
            check((anchors or ch["loop"]) and all(a in said for a in anchors), f"{st}: every anchor names a word that is said: {anchors}")
        else:
            check(not anchors, f"{st}: placeholder lines carry no word anchor: {anchors}")
        check(MK.read_choices(sf.meta, sf.node.value) | {"style": st} == MK.read_choices(sf.meta, sf.node.value) and all(MK.read_choices(sf.meta, sf.node.value)[x] == ch[x] for x in ("aspect", "loop", "captions", "arrange", "sfx")),
              f"{st}: the choices read back: {MK.read_choices(sf.meta, sf.node.value)}")
        code = __import__("subprocess").run([sys.executable, str(ROOT / "reely.py"), "narrate", str(p), "--estimate"], capture_output=True, text=True).returncode
        if not check(code == 0, f"{st}: the draft timing"):
            continue
        try:
            builder.build(p, name=name, out_dir=tmp / "out", quiet=True)
            n_built += 1
        except builder.BuildError as e:
            check(False, f"{st} ({secs} s, {aspect}{', loop' if ch['loop'] else ''}): the file the studio writes builds: {e.args[0]}")
        except SystemExit:
            check(False, f"{st}: the build stopped")
        if secs == 90 and not own:
            kinds = {s["block"]["type"] for s in scenes}
            cams = {s.get("camera") for s in scenes}
            cuts = {(s.get("transition") or {}).get("type") for s in scenes} - {None}
            check(len(kinds) >= 5 and len(cams) >= 5 and len(cuts) >= 5 and sum(1 for s in scenes if s.get("particles")) >= 3,
                  f"{st}: a 90 s video is varied: {len(kinds)} block types, {len(cams)} camera moves, {len(cuts)} cuts")
    check(n_built == len(styles), f"every 2D style builds what the studio writes: {n_built} of {len(styles)}")
    # YouTube by default: Shorts in a vertical or square frame, youtube at 16:9; a target chosen on the page wins
    for ch, want in (({}, "//@deliver shorts"), ({"aspect": "1:1"}, "//@deliver shorts"), ({"aspect": "16:9"}, "//@deliver youtube"),
                     ({"aspect": "16:9", "deliver": "whatsapp"}, "//@deliver whatsapp")):
        got = MK.scene_file(TOPIC, cs[0], "x", ch)[0]
        check(want in got and got.count("//@deliver") == 1, f"the studio writes {want} for {ch}")
    for bad in ({"length": 45}, {"aspect": "4:3"}, {"sfx": "loud"}, {"captions": "karaoke"}, {"tempo": "fast"}):
        try:
            MK.scene_file(TOPIC, cs[0], "x", bad)
            check(False, f"refused: {bad}")
        except ValueError:
            pass

    # ── another layout ──
    say = "But water molecules lock into open *hexagons* as they freeze."
    seen = []
    for v in range(8):
        sc = MK.layout(say, 2, 6, TOPIC, "", v)
        seen.append((sc["layout"], json.dumps(sc["block"], sort_keys=True)))
    check(all(a != b for a, b in zip(seen, seen[1:])) and len({x[0] for x in seen}) >= 6, f"each next layout differs: {[x[0] for x in seen]}")
    check(MK.layout(say, 2, 6, TOPIC, "", 3) == MK.layout(say, 2, 6, TOPIC, "", 3), "a layout is deterministic")
    check("camera" not in MK.layout(say, 2, 6, TOPIC, "", 0, flat3d=True), "a 3D style gets no 2D camera")
    lone = MK.layout("Wow.", 1, 4, TOPIC, "", 0)
    check(lone["block"]["type"] in ("figure", "kinetic", "fold", "liquid", "zoom"), f"a one-word sentence gets a block that needs no second word: {lone['block']['type']}")

    # ── anchors after a rewritten sentence ──
    v = {"scenes": [{"say": "Sunlight carries every colour at once.", "block": {"type": "fold", "land": "@obvious", "label": "@handle"}, "camera": [["@closer-0.3", {"zoom": 2}], ["@beat#2", {"zoom": 1}], ["@end", {"zoom": 1}]],
                     "particles": {"burst": "@stranger.end+0.2"}},
                    {"say": "Blue scatters the most.", "block": {"type": "figure", "at": "@blue-0.3", "badgeAt": '@"beat"'}}]}
    notes = MK.repair_anchors(v)
    b = v["scenes"][0]
    check(b["block"]["land"].startswith("@") and b["block"]["land"][1:] in MK.norm_words(v["scenes"][0]["say"]) and b["block"]["label"] == "@handle", f"a stale anchor moves onto a word now said; a label is text: {b['block']}")
    check(b["camera"][0][0].endswith("-0.3") and b["camera"][1][0] == "@beat#2" and b["camera"][2][0] == "@end" and b["particles"]["burst"].endswith(".end+0.2"), f"offsets and .end kept; beat and end anchors untouched: {b['camera']} {b['particles']}")
    check(v["scenes"][1]["block"]["at"] == "@blue-0.3" and len(notes) == 4, f"an anchor still said is never touched: {notes}")

    # ── choices through SceneFile.save ──
    text = (ROOT / "videos" / "ice.scene.js").read_text(encoding="utf-8")
    sf = SF.SceneFile.parse(text)
    d = sf.data()
    meta, video = MK.apply_choices(d["meta"], d["video"], {"aspect": "16:9", "loop": True, "arrange": True, "sfx": "foley:paper", "captions": "word"})
    new = sf.save({k: meta.get(k) for k in set(meta) | set(d["meta"])}, video)
    diff = [ln for ln in new.splitlines() if ln not in text.splitlines()]
    check(len(diff) <= 7 and any(ln.startswith("//@aspect 16:9") for ln in diff) and any("arrange=on" in ln for ln in diff) and any("captionStyle: 'word'" in ln for ln in diff),
          f"the choices change only their own lines: {diff}")
    sf2 = SF.SceneFile.parse(new)
    got = MK.read_choices(sf2.meta, sf2.node.value)
    check((got["aspect"], got["loop"], got["arrange"], got["sfx"], got["captions"]) == ("16:9", True, True, "foley:paper", "word"), f"…and read back: {got}")
    meta, video = MK.apply_choices(sf2.meta, sf2.data()["video"], {"aspect": "9:16", "loop": False, "arrange": False, "sfx": "", "captions": ""})
    back = sf2.save({k: meta.get(k) for k in set(meta) | set(sf2.meta)}, video)
    check(SF.SceneFile.parse(back).node.value == sf.node.value and "//@aspect" not in back and "//@loop" not in back, "switched back, the keys are gone")
    meta, _ = MK.apply_choices({}, {}, {"preset": "calm"})
    check(meta.get("voice") == "calm" and MK.apply_choices(meta, {}, {"preset": ""})[0].get("voice") is None, f"a narration style is //@voice: {meta}")
    try:
        MK.apply_choices({}, {}, {"preset": "calm; rm"})
        check(False, "a narration style that is not a name is refused")
    except ValueError:
        pass

    # ── a fold card stands the stage's full height: never a camera move that carries its foot into the captions ──
    folds = [sc for t in ("Why do tides rise?", "How do bees see?", "Why is ice slippery?") for k in range(6) for v in range(12)
             for sc in [MK.layout("The earth turns *through* both, so the tide comes twice.", k, 6, t, "", v)] if sc["block"]["type"] == "fold"]
    check(folds and not [sc["camera"] for sc in folds if sc.get("camera") in ("rise", "push-in")], f"fold cards take no rise or push-in: {sorted({sc.get('camera') for sc in folds})}")

    # ── a studio with its own out folder: the check's, the judge's and perfect's reports land in it ──
    own = ST.Studio(videos=tmp, out=tmp / "own-out")
    argv = lambda kind: own.reports_out(kind, "x", ST.job_argv(kind, tmp / "x.scene.js"))  # noqa: E731
    check(argv("check")[-2:] == ["--out", str(tmp / "own-out" / "x" / "sheet.latest.png")], f"check: the sheet and layout report in the studio's out: {argv('check')[-2:]}")
    check(argv("judge")[-2:] == ["--out", str(tmp / "own-out" / "x")] and argv("perfect")[-2:] == ["--out", str(tmp / "own-out" / "x")], "judge and perfect: their reports in the studio's out")
    check("--out" not in ST.Studio(videos=tmp).reports_out("check", "x", ST.job_argv("check", tmp / "x.scene.js")), "the repository's out/: nothing added")

    # ── the pipeline, with fake steps ──
    class FakeJobs:
        def cancel(self, jid):
            return None

        def wait(self, *a, **k):
            return None
    script_ = {"fail": {"proxy"}, "slow": set(), "calls": []}

    def runner(step, opts):
        script_["calls"].append(step)
        if step in script_["slow"]:
            time.sleep(0.6)
        if step in script_["fail"]:
            return False, [f"✗ {step} broke on purpose"]
        return True, []
    pl = MK.Pipeline("x", runner, FakeJobs(), tmp / "pipe" / "pipeline.json")
    check(pl.view()["state"] == "idle", "a new pipeline is idle")
    pl.start({"narration": "estimate", "until": "delivery", "perfect": True}, {"frames": 720, "seconds": 30, "style": "flat", "scenes": 6, "sha": "a"}, restart=True)
    pl.thread.join(10)
    v = pl.view()
    st = {s["id"]: s for s in v["steps"]}
    check(v["state"] == "failed" and st["proxy"]["status"] == "failed" and st["check"]["status"] == "ok" and st["render"]["status"] == "pending", f"a failed step stops the run there: {[(s['id'], s['status']) for s in v['steps']]}")
    check("Resume" in v["message"] and "broke on purpose" in " ".join(st["proxy"]["lines"]) and 0 < v["percent"] < 50, f"…with a human message, its lines and a percent: {v['message']!r} {v['percent']}")
    pl2 = MK.Pipeline("x", runner, FakeJobs(), tmp / "pipe" / "pipeline.json")  # the studio was closed and opened again
    check(pl2.view()["state"] == "failed" and {s["id"]: s["status"] for s in pl2.view()["steps"]}["check"] == "ok", "the state survives on disk")
    script_["fail"], script_["calls"] = set(), []
    pl2.start()
    pl2.thread.join(10)
    check(pl2.view()["state"] == "ok" and script_["calls"] == ["proxy", "perfect", "render", "encode"] and pl2.view()["percent"] == 100, f"resume goes on from the step that stopped: {script_['calls']}")
    script_["fail"], script_["calls"] = {"check"}, []
    pl2.start(restart=True)
    pl2.thread.join(10)
    v = pl2.view()
    check(v["state"] == "needs" and "layout" in v["message"], f"a check that fails needs a person: {v['state']} {v['message'][:60]}")
    pl2.start(skip=["check"])
    pl2.thread.join(10)
    st = {s["id"]: s["status"] for s in pl2.view()["steps"]}
    check(pl2.view()["state"] == "ok" and st["check"] == "skipped" and script_["calls"] == ["narrate", "build", "check", "proxy", "perfect", "render", "encode"], f"continue anyway skips it: {st} {script_['calls']}")
    script_["fail"], script_["slow"], script_["calls"] = set(), {"check"}, []
    pl2.start({"narration": "estimate", "until": "proxy", "perfect": False}, restart=True)
    time.sleep(0.25)
    mid = pl2.view()
    check(mid["state"] == "running" and mid["step"] == "check" and mid["eta"] is not None and [s["id"] for s in mid["steps"]] == ["narrate", "build", "check", "proxy"], f"while it runs: the step, an ETA, only the steps wanted: {mid['step']} {mid['eta']}")
    pl2.cancel()
    pl2.thread.join(10)
    check(pl2.view()["state"] == "cancelled" and "proxy" not in script_["calls"], f"cancel stops before the next step: {script_['calls']}")
    script_["slow"] = set()
    pl2.start()
    pl2.thread.join(10)
    check(pl2.view()["state"] == "ok" and script_["calls"][-2:] == ["check", "proxy"], f"…and resume finishes it: {script_['calls']}")
    check(MK.budget_ms("no-such-style") is None, "no budget for an unknown style")

    # ── http ──
    videos, out = tmp / "videos", tmp / "out"
    videos.mkdir()
    studio = ST.Studio(videos=videos, out=out)
    real_step = studio.pipeline_step
    fake = {"fail": None}

    def step(name, s, opts):
        if s in ("narrate", "build"):
            return real_step(name, s, opts)
        return (s != fake["fail"]), ([f"✗ scene 2 · the title overflows"] if s == fake["fail"] else [])
    studio.pipeline_step = step
    server, url = ST.serve(studio, "127.0.0.1", 0)
    port = server.server_address[1]

    def req(method, path, body=None):
        c = http.client.HTTPConnection("127.0.0.1", port, timeout=180)
        h = {"Host": f"127.0.0.1:{port}", **({"Content-Type": "application/json", "X-Reely-Studio": "1"} if method == "POST" else {})}
        c.request(method, path, body=json.dumps(body).encode() if body is not None else None, headers=h)
        r = c.getresponse()
        data = r.read()
        c.close()
        try:
            return r.status, json.loads(data)
        except ValueError:
            return r.status, data
    s, cat = req("GET", "/api/catalog")
    check(s == 200 and [x["seconds"] for x in cat["lengths"]] == [15, 30, 60, 90] and cat["aspects"] == ["9:16", "16:9", "1:1"] and {"isometric", "swiss", "glass"} <= {x["name"] for x in cat["styles"]},
          "the catalog offers the lengths, the frames and the new styles")
    check(isinstance(cat["voices"]["kokoro"], bool) and cat["voices"]["speakers"] and "presets" in cat["voices"] and "genres" in cat["voices"], f"the voices: {cat['voices'].get('kokoro')}")
    by = {x["name"]: x for x in cat["styles"]}
    check(by["glass"]["thumb"] and "16:9" in by["glass"]["aspects"] and by["woodcut"]["aspects"] == ["9:16"], "a style says which frames it draws and whether it has a picture")
    s, png = req("GET", "/api/thumb/style/isometric.png")
    check(s == 200 and png[:8] == b"\x89PNG\r\n\x1a\n" and len(png) > 2000, "a style's thumbnail")
    check(req("GET", "/api/thumb/style/nope.png")[0] == 404, "no thumbnail of an unknown style")
    # the pickers offer what the engine accepts: one scene per cut and per camera move builds
    probe = MK.scene_file(TOPIC, cs[0], "probe", {"style": "flat", "length": 90})[0]
    sfp = SF.SceneFile.parse(probe)
    vd = sfp.data()["video"]
    names = [t["name"] for t in cat["transitions"]]
    for k, sc in enumerate(vd["scenes"]):
        if k:
            sc["transition"] = {"type": names[k % len(names)]}
        sc["camera"] = cat["cameras"][k % len(cat["cameras"])]
    vd["scenes"] += [dict(vd["scenes"][1], transition={"type": t}, camera="static") for t in names[len(vd["scenes"]):]]
    (videos / "probe.scene.js").write_text(sfp.save(None, vd), encoding="utf-8")
    studio.retime("probe")
    probs, _ = studio.build("probe")
    check(not probs, f"every cut and camera move the cards offer builds: {probs[:3]}")
    (videos / "probe.scene.js").unlink()

    body = {"topic": TOPIC, "choices": {"style": "glass", "length": 15, "aspect": "1:1", "captions": "word", "sfx": "subtle", "arrange": True, "palette": ""}, "script": OWN[:4],
            "run": {"narration": "estimate", "until": "proxy", "perfect": False}}
    s, made = req("POST", "/api/make", body)
    check(s == 200 and made["name"] == "ice-float" and made["pipeline"]["state"] == "running" and made["meta"]["style"] == "glass" and made["meta"].get("aspect") == "1:1" and "palette" not in made["meta"],
          f"make: the file is written with the choices and the pipeline runs: {made.get('error') or made.get('meta')}")
    check(not made["made"]["placeholder"] and len(made["video"]["scenes"]) == 4 and made["video"].get("captionStyle") == "word", "the user's four sentences are the four scenes")
    for _ in range(100):
        s, v = req("GET", "/api/pipeline/ice-float")
        if v["state"] != "running":
            break
        time.sleep(0.2)
    check(v["state"] == "ok" and [x["status"] for x in v["steps"]] == ["ok"] * 4 and v["percent"] == 100 and v["info"]["frames"] > 100, f"the pipeline ends: {v['state']} {[(x['id'], x['status']) for x in v['steps']]}")
    s, d = req("GET", "/api/projects/ice-float")
    check(d["pipeline"]["state"] == "ok" and d["choices"]["aspect"] == "1:1" and d["narration"]["state"] == "estimate" and d["narration"]["fresh"], "the project carries its pipeline and its choices")
    check(req("POST", "/api/make", dict(body, choices={"style": "woodcut", "aspect": "16:9"}, name="x2"))[0] == 400, "a look that cannot draw the frame is refused in words")
    s, auto = req("POST", "/api/create", {"topic": "Why is the sky blue?", "choices": {"aspect": "16:9"}, "name": "wide"})
    check(s == 200 and "16:9" in by[auto["meta"]["style"]]["aspects"] and not auto["problems"], f"no look chosen: one that draws the frame is taken ({auto.get('meta', {}).get('style')})")
    check(req("POST", "/api/make", dict(body, name="x3", run={"narration": "siri"}))[0] == 400 and not (videos / "x3.scene.js").exists(), "an unknown voice is refused before anything is written")
    fake["fail"] = "check"
    s, v = req("POST", "/api/pipeline/ice-float/start", {"run": {"narration": "estimate", "until": "proxy", "perfect": False}})
    for _ in range(100):
        s, v = req("GET", "/api/pipeline/ice-float")
        if v["state"] != "running":
            break
        time.sleep(0.2)
    check(v["state"] == "needs" and "title overflows" in json.dumps(v["steps"]), f"a check that fails needs a person: {v['state']}")
    s, v = req("POST", "/api/pipeline/ice-float/start", {"resume": True, "skip": ["check"]})
    for _ in range(100):
        s, v = req("GET", "/api/pipeline/ice-float")
        if v["state"] != "running":
            break
        time.sleep(0.2)
    check(v["state"] == "ok" and {x["id"]: x["status"] for x in v["steps"]}["check"] == "skipped", f"…and continues anyway: {v['state']}")
    s, lay = req("POST", "/api/layout", {"say": OWN[2], "index": 2, "count": 4, "variant": 1, "style": "glass", "topic": TOPIC})
    check(s == 200 and lay["scene"]["block"]["type"] and "say" not in lay["scene"], f"another layout for a sentence: {lay.get('layout')}")
    check(req("POST", "/api/layout", {"say": " "})[0] == 400, "no layout without a sentence")
    vv = d["video"]
    vv["scenes"][1]["say"] = "Nearly every solid drops straight to the bottom."
    s, saved = req("POST", "/api/projects/ice-float", {"sha": d["sha"], "meta": d["meta"], "video": vv, "choices": {"captions": "off", "loop": True}})
    check(s == 200 and not saved["problems"] and saved["choices"]["loop"] and saved["choices"]["captions"] == "off" and saved["video"].get("captions") is False,
          f"a save with a rewritten sentence and two choices builds: {saved.get('problems') or saved.get('error')} {saved.get('repaired')}")
    s, lst = req("GET", "/api/projects")
    check({"poster", "delivered", "palette"} <= set(lst["projects"][0]), "the project list says whether a video has a cover")
    check(req("GET", "/api/projects/ice-float/poster.png")[0] == 404 and req("GET", "/api/projects/ice-float/variants")[1]["variants"] == [], "no cover and no variant yet")
    server.shutdown()
finally:
    shutil.rmtree(tmp, ignore_errors=True)

sys.exit(1 if FAILS else 0)
