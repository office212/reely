#!/usr/bin/env python3
"""
studio_test.py — `reely studio` without a browser: the scene-file parser and writer, the job commands, the HTTP API.

  round trip  every scene file in the data shape (videos/, showreel/, tests/) parses and saves back byte for byte; its
              say lines are the ones build.py reads by running the file in Node
  edits       a say, a title, a key removed and added, a scene moved, added and removed, a //@ line changed: only those
              bytes change, the comments and the code the studio cannot read (Math.PI / 2, a const above the call) stay,
              and Node reads the edited file as the data that was saved
  refusal     a file with draw() / setup() code, or in the older shape, is read-only: saving it raises, the file is untouched
  jobs        the command line of every job (an argument list, no shell); an unknown kind or option is refused
  http        a studio on a temp folder: the page, the manifest and its icons, the catalog, the concepts, a new video from a
              concept (it builds), a save, a stale save (409), a job that streams its log, captions, the player page, and
              the guards (a foreign Host, a write without the studio's header, a bad name, a path out of out/)

Run: python3 tests/unit/studio_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import copy
import http.client
import json
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import build as builder  # noqa: E402
from tools import _scenefile as SF  # noqa: E402
from tools import studio as ST  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")
    return ok


def node_says(path):
    return builder.read_script(path)["say"]


# ── round trip ──
files = sorted(ROOT.glob("videos/*.scene.js")) + sorted(ROOT.glob("showreel/*.scene.js")) + sorted(ROOT.glob("tests/*.scene.js"))
editable = 0
for f in files:
    text = f.read_text(encoding="utf-8")
    sf = SF.SceneFile.parse(text)
    if sf.error and "Reel.video" in sf.error:
        continue
    check(sf.error is None, f"{f.name} parses: {sf.error}")
    if sf.read_only:
        continue
    editable += 1
    d = sf.data()
    check(sf.save(d["meta"], d["video"]) == text, f"{f.name}: saved unchanged → the same bytes")
check(editable >= 60, f"most scene files are in the data shape and editable: {editable}")
for name in ("ice", "voice", "penguin", "sky", "yawn"):
    p = ROOT / "videos" / f"{name}.scene.js"
    d = SF.SceneFile.parse(p.read_text(encoding="utf-8")).data()
    check([s.get("say") for s in d["video"]["scenes"]] == node_says(p), f"{name}: the parser's say lines are the ones Node reads")

# ── edits ──
with tempfile.TemporaryDirectory() as tmp:
    src = (ROOT / "videos" / "ice.scene.js").read_text(encoding="utf-8")
    sf = SF.SceneFile.parse(src)
    d = sf.data()
    v = copy.deepcopy(d["video"])
    v["scenes"][0]["say"] = "Ice is solid water. Why does it float?"
    v["scenes"][0]["title"] = "Why does *ice* float?"
    del v["scenes"][0]["actor"]
    v["scenes"][1]["block"]["vs"] = "or"
    v["scenes"][2]["block"]["label"] = "it's \"water\"\nmolecules"
    out = sf.save({"palette": "sunset", "deliver": "tiktok"}, v)
    check("Math.PI / 2" in out and "-Math.PI / 2" in out, "an expression the studio cannot read stays as written")
    check(out.count("\n//") == src.count("\n//") + 1, "every comment line stays (and one //@ line is added)")
    check("//@palette sunset" in out and "//@deliver tiktok" in out and "//@palette arctic" not in out, "//@ lines changed in place and added")
    check("actor:" not in out.split("scenes: [")[1].split("},")[0], "a removed key is gone")
    check("vs: 'or'" in out, "an added key is written in the house style")
    p = Path(tmp) / "ice.scene.js"
    p.write_text(out, encoding="utf-8")
    want = [s.get("say") for s in v["scenes"]]
    check(node_says(p) == want, "Node reads the edited file as the data that was saved")
    back = SF.SceneFile.parse(out).data()["video"]
    check(SF.strip_orig(back) == SF.strip_orig(v), "the edited file parses back to the saved data")
    changed = [ln for ln in out.splitlines() if ln not in src.splitlines()]
    check(len(changed) <= 6, f"only the edited lines changed: {changed}")

    # moved, added and removed scenes keep their own source (comments included)
    v = copy.deepcopy(d["video"])
    v["scenes"] = [v["scenes"][2], v["scenes"][0]] + v["scenes"][3:] + [{"bg": "day", "title": "New", "say": "A new scene.", "block": {"type": "figure", "object": "sun"}}]
    out = sf.save(None, v)
    check(SF.strip_orig(SF.SceneFile.parse(out).data()["video"]) == SF.strip_orig(v), "scenes moved, removed and added: the file says so")
    check("{ object: 'arrow', rot: Math.PI / 2" not in out, "the removed scene is gone")
    p.write_text(out, encoding="utf-8")
    check(node_says(p) == [s.get("say") for s in v["scenes"]], "Node reads the reordered file")

    # a file with consts above the call and comments between scenes
    vsrc = (ROOT / "videos" / "voice.scene.js").read_text(encoding="utf-8")
    vsf = SF.SceneFile.parse(vsrc)
    vd = vsf.data()
    vv = copy.deepcopy(vd["video"])
    vv["scenes"][2]["title"] = "Two *paths*"
    vv["scenes"] = [vv["scenes"][1], vv["scenes"][0]] + vv["scenes"][2:]
    vout = vsf.save(None, vv)
    check("const her = {" in vout and "subject: her" in vout, "a const above the call and a reference to it stay")
    check(vout.count("//") == vsrc.count("//"), "every comment of the moved scenes is kept")
    vp = (ROOT / "videos" / "studio-test-voice.scene.js")
    try:
        vp.write_text(vout, encoding="utf-8")
        check(node_says(vp) == [s.get("say") for s in vv["scenes"]], "Node reads the edited showcase")
    finally:
        vp.unlink()

    # removing and adding keys in every layout: inline, trailing commas, a comment after the key, the last key without a comma
    cases = [
        ("Reel.video({ scenes: [{ say: 'a', block: { type: 'figure', object: 'sun', at: '@a' } }] });", lambda w: w["scenes"][0].update(block={"type": "flow", "steps": [{"label": "x"}]})),
        ("Reel.video({ scenes: [{ say: 'a', b: 2 }] });", lambda w: (w["scenes"][0].pop("b"), w["scenes"][0].update(c=3))),
        ("Reel.video({ scenes: [{ say: 'a', b: 2, }] });", lambda w: (w["scenes"][0].pop("b"), w["scenes"][0].update(c=3))),
        ("Reel.video({\n  scenes: [\n    {\n      say: 'a',\n      b: 2, // note\n    },\n  ],\n});", lambda w: (w["scenes"][0].pop("b"), w["scenes"][0].update(c=3))),
        ("Reel.video({\n  scenes: [\n    {\n      say: 'a',\n      b: 2\n    }\n  ]\n});", lambda w: (w["scenes"][0].pop("b"), w["scenes"][0].update(c=3, d="x"))),
        ("Reel.video({ scenes: [{ say: 'a', block: { label: 'x' } }] });", lambda w: w["scenes"][0].update(block={"note": "y"})),
        ("Reel.video({ scenes: [{ say: 'a' }, { say: 'b' }, { say: 'c' }] });", lambda w: w.update(scenes=w["scenes"][:1])),
        ("Reel.video({ scenes: [{ say: 'a', steps: [{ label: 'x' }, { label: 'y' }] }] });", lambda w: w["scenes"][0]["steps"].append({"label": "z"})),
    ]
    for k, (text, edit) in enumerate(cases):
        csf = SF.SceneFile.parse(text)
        w = copy.deepcopy(csf.data()["video"])
        edit(w)
        try:
            got = csf.save(None, w)
            check(SF.strip_orig(SF.SceneFile.parse(got).data()["video"]) == SF.strip_orig(w), f"edit case {k}: {got!r}")
        except ValueError as e:
            check(False, f"edit case {k}: {e}")

    # random edits on real files (a fixed seed): whatever is changed, the file reads back as the data saved
    import random
    rnd = random.Random(25)

    def mutate(x, depth=0):
        if isinstance(x, dict) and "$expr" not in x and "$fn" not in x:  # code stays code (a scene may carry $orig beside it)
            for key in list(x):
                r = rnd.random()
                if r < 0.08 and key not in ("type", "$orig", "scenes"):
                    del x[key]
                elif r < 0.2 and isinstance(x[key], str):
                    x[key] = x[key] + " — it's \"new\""
                elif r < 0.25 and isinstance(x[key], (int, float)) and not isinstance(x[key], bool):
                    x[key] = x[key] + 1
                else:
                    mutate(x[key], depth + 1)
            if rnd.random() < 0.1:
                x[f"k{rnd.randint(0, 99)}"] = rnd.choice([1, "two", [3, {"four": 4}], {"five": None}])
        elif isinstance(x, list):
            for y in x:
                mutate(y, depth + 1)
            if x and rnd.random() < 0.1:
                x.pop()
    for name in ("ice", "voice", "penguin", "sky", "yawn"):
        fsrc = (ROOT / "videos" / f"{name}.scene.js").read_text(encoding="utf-8")
        fsf = SF.SceneFile.parse(fsrc)
        for trial in range(30):
            w = copy.deepcopy(fsf.data()["video"])
            mutate(w)
            if rnd.random() < 0.3 and len(w["scenes"]) > 2:
                rnd.shuffle(w["scenes"])
            try:
                got = fsf.save(None, w)
                ok = SF.strip_orig(SF.SceneFile.parse(got).data()["video"]) == SF.strip_orig(w)
            except ValueError as e:
                ok, got = False, str(e)
            check(ok, f"{name}, random edit {trial}: the file reads back as the data saved")
            if not ok:
                break

    # the house style for new values
    check(SF.js({"type": "flow", "steps": [{"label": "a"}]}) == "{ type: 'flow', steps: [{ label: 'a' }] }", "a new value is written inline")
    check(SF.js("it's") == "'it\\'s'" and SF.js(True) == "true" and SF.js(2.0) == "2" and SF.js({"$expr": "Math.PI"}) == "Math.PI", "strings, booleans, numbers, code")
    long = SF.js({"type": "graph", "data": [{"label": f"item number {k}", "value": k} for k in range(6)]}, "      ")
    check("\n" in long and SF.Parser(long).value(0).value["data"][5]["value"] == 5, "a long value is written over several lines and reads back")
    check(SF.same(1, 1.0) and not SF.same(True, 1) and not SF.same("1", 1), "equality keeps types apart")
    check(ST.unanchored({"type": "figure", "at": "@sun", "emphasis": ["@a"], "label": "x"}) == {"type": "figure", "label": "x"}, "a catalog example loses its word anchors")

# ── refusal ──
for name, why in (("salt", "draw"), ("leaves", "draw"), ("seed", "older shape")):
    text = (ROOT / "videos" / f"{name}.scene.js").read_text(encoding="utf-8")
    sf = SF.SceneFile.parse(text)
    check(sf.read_only and why in sf.read_only, f"{name}: read-only because of {why}: {sf.read_only}")
    try:
        sf.save({"title": "x"}, sf.node.value)
        check(False, f"{name}: saving a read-only file raises")
    except ValueError:
        pass
sf = SF.SceneFile.parse("//@title x\nconsole.log(1);\n")
check(sf.error and sf.read_only, "a file without Reel.video cannot be opened")
sf = SF.SceneFile.parse("//@title x\nReel.video({ scenes: [{ say: 'a' }, ");
check(sf.error and "cannot read" in sf.error, f"a broken file is reported, not guessed at: {sf.error}")

# ── jobs ──
py = "python3"
scene = "/v/x.scene.js"
A = lambda *a, **k: ST.job_argv(*a, py=py, **k)  # noqa: E731
check(A("narrate", scene) == [py, "-u", str(ROOT / "reely.py"), "narrate", scene], "narrate: the draft voice")
check(A("narrate", scene, {"estimate": True})[-1] == "--estimate", "narrate: timing only")
check(A("narrate", scene, {"engine": "kokoro", "voice": "af_heart"})[-4:] == ["--engine", "kokoro", "--voice", "af_heart"], "narrate: the neural voice")
check(A("preview", scene, {"scene": 3}, out_png="/o/s.png")[3:] == ["preview", scene, "--scene", "3", "--out", "/o/s.png"], "preview: one scene's frame into the studio's folder")
check(A("render", scene, {"proxy": True})[-1] == "--proxy" and A("render", scene)[-1] == scene, "render: the master or the proxy")
check(A("encode", scene, {"to": "tiktok"})[-2:] == ["--to", "tiktok"] and A("encode", scene, {"to": "25MB"})[-1] == "25MB", "encode: a target")
check(A("check", scene)[-2:] == ["check", scene] and A("judge", scene)[-2:] == ["judge", scene], "check and judge")
check(A("perfect", scene)[-2:] == ["perfect", scene], "perfect: the judge's safe fixes")
check(A("perfect", scene, {"score": 95})[-4:] == ["perfect", scene, "--score", "95"], "perfect: until the score is 95")
check(A("render", scene, {"quality": "draft"})[-2:] == ["--quality", "draft"], "render: a draft rehearsal")
for bad in (("rm", {}), ("narrate", {"engine": "say; rm -rf /"}), ("narrate", {"voice": "a b"}), ("encode", {"to": "--no-script"}),
            ("preview", {"scene": "x"}), ("preview", {"scene": 2, "at": "1; ls"}), ("render", {"quality": "--no-guard"}), ("perfect", {"score": "95; ls"}), ("perfect", {"score": 120})):
    try:
        A(bad[0], scene, bad[1])
        check(False, f"refused: {bad}")
    except ValueError:
        pass

# ── http ──
tmp = Path(tempfile.mkdtemp(prefix="reely-studio-test-"))
try:
    videos, out = tmp / "videos", tmp / "out"
    videos.mkdir()
    for f in ("ice.scene.js", "ice.narration.json", "ice.narration.mp3", "salt.scene.js"):
        shutil.copy(ROOT / "videos" / f, videos / f)
    studio = ST.Studio(videos=videos, out=out)
    server, url = ST.serve(studio, "127.0.0.1", 0)
    port = server.server_address[1]

    def req(method, path, body=None, headers=None):
        c = http.client.HTTPConnection("127.0.0.1", port, timeout=120)
        h = {"Host": f"127.0.0.1:{port}", **({"Content-Type": "application/json", "X-Reely-Studio": "1"} if method == "POST" else {}), **(headers or {})}
        c.request(method, path, body=json.dumps(body).encode() if body is not None else None, headers=h)
        r = c.getresponse()
        data = r.read()
        c.close()
        try:
            return r.status, json.loads(data), r
        except ValueError:
            return r.status, data, r

    s, page, r = req("GET", "/")
    check(s == 200 and b'<main id="main"' in page and b'rel="manifest"' in page and r.getheader("Content-Type").startswith("text/html"), "the page")
    s, man, _ = req("GET", "/manifest.webmanifest")
    check(s == 200 and man["display"] == "standalone" and {i["sizes"] for i in man["icons"]} >= {"192x192", "512x512"}, "the manifest: installable")
    for icon in man["icons"]:
        s, data, r = req("GET", icon["src"])
        check(s == 200 and len(data) > 100, f"the icon {icon['src']}")
    s, _, r = req("GET", "/sw.js")
    check(s == 200 and "javascript" in r.getheader("Content-Type"), "the service worker")
    s, cat, _ = req("GET", "/api/catalog")
    check(s == 200 and "figure" in [b["name"] for b in cat["blocks"]] and "penguin" in cat["real"]["subjects"] and "flat" in [x["name"] for x in cat["styles"]],
          "the catalog: blocks, the realistic words, the styles")
    check(all(not str(v).startswith("@") for b in cat["blocks"] for v in b["default"].values()), "a new block starts without the example's anchors")

    # the guards
    s, e, _ = req("GET", "/api/projects", headers={"Host": "evil.example:80"})
    check(s == 403, "a foreign Host is refused (DNS rebinding)")
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=30)
    c.request("POST", "/api/concepts", body=b'{"topic": "x"}', headers={"Host": f"127.0.0.1:{port}", "Content-Type": "application/json"})
    r = c.getresponse()
    check(r.status == 403, "a write without the studio's header is refused")
    r.read()
    c.close()
    check(req("GET", "/api/projects/..%2Fetc")[0] in (400, 404), "a bad name")
    check(req("GET", "/files/ice/..%2F..%2Fsecret.mp4")[0] == 404, "a file outside out/<name>/")
    check(req("POST", "/api/jobs", {"project": "ice", "kind": "shell", "options": {}})[0] == 400, "an unknown job")

    # projects
    s, lst, _ = req("GET", "/api/projects")
    byname = {p["name"]: p for p in lst["projects"]}
    check(s == 200 and set(byname) == {"ice", "salt"} and byname["salt"]["readOnly"] and not byname["ice"]["readOnly"], "the list: ice editable, salt read-only")
    s, ice, _ = req("GET", "/api/projects/ice")
    check(s == 200 and ice["narration"]["state"] == "voice" and ice["narration"]["fresh"] and len(ice["video"]["scenes"]) == 10, "ice opens: its narration is fresh")
    s, salt, _ = req("GET", "/api/projects/salt")
    check(s == 200 and salt["readOnly"] and salt["source"], "salt opens read-only, with its source")
    before = (videos / "salt.scene.js").read_bytes()
    s, e, _ = req("POST", "/api/projects/salt", {"sha": salt["sha"], "meta": salt["meta"], "video": salt["video"]})
    check(s == 409 and "read-only" in e["error"] and (videos / "salt.scene.js").read_bytes() == before, "saving a read-only file is refused; it is untouched")

    # save: one title edited
    src = (videos / "ice.scene.js").read_text(encoding="utf-8")
    v = copy.deepcopy(ice["video"])
    v["scenes"][3]["title"] = "Colder means *nearer.*"
    s, saved, _ = req("POST", "/api/projects/ice", {"sha": ice["sha"], "meta": ice["meta"], "video": v})
    new = (videos / "ice.scene.js").read_text(encoding="utf-8")
    diff = [(a, b) for a, b in zip(src.splitlines(), new.splitlines()) if a != b]
    check(s == 200 and saved["saved"] and not saved["problems"] and len(diff) == 1 and "nearer" in diff[0][1], f"a saved title changes one line and builds: {diff} {saved.get('problems')}")
    check((out / "ice" / "index.html").is_file(), "the save built the player page")
    s, e, _ = req("POST", "/api/projects/ice", {"sha": ice["sha"], "meta": ice["meta"], "video": v})
    check(s == 409 and e.get("conflict"), "a save against a file changed since it was opened is refused")
    s, data, r = req("GET", "/play/ice/")
    check(s == 200 and b"Reel" in data[:200000], "the player page")

    # concepts → a new video
    s, cs, _ = req("POST", "/api/concepts", {"topic": "Why is the sky blue?"})
    check(s == 200 and len(cs["concepts"]) == 3 and cs["name"] == "sky-blue", f"three concepts and a name: {cs.get('name')}")
    check(req("POST", "/api/concepts", {"topic": "  "})[0] == 400, "an empty topic")
    for pick in (1, 3):
        s, made, _ = req("POST", "/api/create", {"topic": "Why is the sky blue?", "pick": pick, "name": f"sky-{pick}"})
        check(s == 200 and made["name"] == f"sky-{pick}" and not made["problems"] and made["narration"]["state"] == "estimate" and made["narration"]["fresh"],
              f"concept {pick} becomes a video that builds, timed at a reading pace: {made.get('problems') or made.get('error')}")
    check(req("POST", "/api/create", {"topic": "Why is the sky blue?", "pick": 1, "name": "sky-1"})[0] == 409, "an existing name is never overwritten")
    s, sky, _ = req("GET", "/api/projects/sky-1")
    v = copy.deepcopy(sky["video"])
    v["scenes"][1]["say"] = "Sunlight looks white, but it is every colour at once."
    s, saved, _ = req("POST", "/api/projects/sky-1", {"sha": sky["sha"], "meta": sky["meta"], "video": v})
    check(s == 200 and saved["retimed"] and saved["narration"]["fresh"] and not saved["problems"], f"a new say is timed again and builds: {saved.get('problems') or saved.get('error')}")
    check("every colour at once" in (videos / "sky-1.scene.js").read_text(encoding="utf-8"), "the say is in the file")
    s, vtt, _ = req("GET", "/api/projects/ice/captions.vtt")
    check(s == 200 and vtt.startswith(b"WEBVTT") and b"-->" in vtt and b"Ice is just solid water." in vtt, "captions of the narration")

    # a job: its log streams, it ends
    s, job, _ = req("POST", "/api/jobs", {"project": "sky-1", "kind": "build", "options": {}})
    check(s == 200 and job["status"] in ("queued", "running") and job["command"].startswith("reely build"), f"a job starts: {job}")
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=120)
    c.request("GET", f"/api/jobs/{job['id']}/events", headers={"Host": f"127.0.0.1:{port}"})
    r = c.getresponse()
    events = r.read().decode("utf-8")
    c.close()
    check("event: end" in events and '"status": "ok"' in events and "data: {\"line\"" in events, f"the log streams as server-sent events: {events[-400:]}")
    s, j, _ = req("GET", f"/api/jobs/{job['id']}")
    check(j["status"] == "ok" and any("index.html" in ln for ln in j["lines"]), f"the job's log: {j['lines'][-3:]}")
    server.shutdown()
finally:
    shutil.rmtree(tmp, ignore_errors=True)
    shutil.rmtree(ROOT / "out" / "sky-1", ignore_errors=True)

sys.exit(1 if FAILS else 0)
