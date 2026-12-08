#!/usr/bin/env python3
"""
devedit_test.py — the live editor of `reely dev` (tools/_devedit.py, stage 23 of PROGRAM.md), without a browser.

  apply      an edit writes one value into the file (atomically, the rest byte for byte); a stale hash (the file changed
             on disk since the panel read it) is a 409, a refused edit a 422 with the reason, a dev server beyond the
             loopback a 403 — and the file is untouched each time
  payload    the timeline's scenes: start and length from the build, the title without its stars, the fields
  server     `reely dev` on a free port: / is the editor shell with its token, /__reely/stage the page, /__reely/scenes the
             data; an edit without the token is refused, one with it lands in the file and the server rebuilds
             (/__reely's version moves on, the new page carries the change); --no-editor serves the page at /
Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import json
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
from tools import _devedit as D  # noqa: E402

FAILED = []


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


SCENE = """//@title Editor Test
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 2.5, 3
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'One *star*', block: { type: 'figure', object: 'star', label: 'first', at: 0.4 } },
      { bg: 'cool', title: 'One *drop*', camera: [[0, { zoom: 1 }], [2, { zoom: 1.1 }]], block: { type: 'figure', object: 'drop', label: 'second', at: 0.4 } },
    ],
  });
})();
"""
tmp = Path(tempfile.mkdtemp(prefix="reely-devedit-test-"))
scene = tmp / "devedit_unit.scene.js"
scene.write_text(SCENE, encoding="utf-8")
text, sha = D.read_source(scene)

# ── apply ────────────────────────────────────────────────────────────────
code, r = D.apply(scene, {"scene": 1, "field": "bg", "value": "night", "sha": sha})
check(code == 200 and r["changed"], f"an edit lands: {code} {r}")
check(scene.read_text() == SCENE.replace("bg: 'cool'", "bg: 'night'"), "only that value changed")
code, r2 = D.apply(scene, {"scene": 1, "field": "bg", "value": "day", "sha": sha})
check(code == 409 and scene.read_text() == SCENE.replace("bg: 'cool'", "bg: 'night'"), f"a stale hash: 409, the file untouched ({code})")
code, r3 = D.apply(scene, {"scene": 1, "field": "camera.move", "value": "orbit", "sha": r["sha"]})
check(code == 422 and "keyframes" in r3["error"], f"a refused edit: 422 with the reason ({code} {r3})")
code, r4 = D.apply(scene, {"scene": 0, "field": "bg", "value": "warm", "sha": r["sha"]}, editable=False)
check(code == 403 and "warm" not in scene.read_text(), f"beyond the loopback: 403 ({code})")
code, r5 = D.apply(scene, {"scene": "0", "field": "bg"})
check(code == 400, "a malformed edit: 400")
code, r6 = D.apply(scene, {"scene": 0, "field": "bg", "value": "day", "sha": r["sha"]})
check(code == 200 and not r6["changed"], "the same value: unchanged, nothing written")
check(not list(tmp.glob(".*.reely-edit")), "no temp file is left")
check(D.is_loopback("127.0.0.1") and D.is_loopback("localhost") and not D.is_loopback("0.0.0.0") and not D.is_loopback("192.168.1.4"), "loopback hosts")
scene.write_text(SCENE, encoding="utf-8")

# ── payload ──────────────────────────────────────────────────────────────
import build as builder  # noqa: E402
html = builder.build(scene, out_dir=tmp / "out", quiet=True)
p = D.payload(scene, html, 3, "")
check([s["title"] for s in p["scenes"]] == ["One star", "One drop"], f"titles without their stars: {[s['title'] for s in p['scenes']]}")
check([s["start"] for s in p["scenes"]] == [0.0, 2.5] and [round(s["duration"], 3) for s in p["scenes"]] == [2.5, 3.0], f"start and length from the build: {[(s['start'], s['duration']) for s in p['scenes']]}")
check(p["sha"] == D.read_source(scene)[1] and p["version"] == 3 and p["editing"], "the hash and the version")
check(D.shell("x.scene.js", "abc123").count("abc123") == 1 and "__TOKEN__" not in D.shell("x", "t"), "the shell carries its token once")


# ── the server ───────────────────────────────────────────────────────────
def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def get(url):
    with urllib.request.urlopen(url, timeout=10) as r:
        return r.read().decode("utf-8")


def post(url, body, token=None):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST", headers={"Content-Type": "application/json", **({"X-Reely-Token": token} if token else {})})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def serve(*extra):
    port = free_port()
    proc = subprocess.Popen([sys.executable, str(ROOT / "reely.py"), "dev", str(scene), "--port", str(port), *extra], cwd=str(ROOT),
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    base = f"http://127.0.0.1:{port}"
    for _ in range(200):
        try:
            get(base + "/__reely")
            return proc, base
        except OSError:
            time.sleep(0.1)
    proc.kill()
    raise RuntimeError("reely dev did not start: " + (proc.stdout.read() if proc.stdout else ""))


proc, base = serve()
try:
    shell = get(base + "/")
    m = re.search(r"var TOKEN = '([0-9a-f]+)'", shell)
    check(m and '<iframe id="stage" src="/__reely/stage"' in shell, "/ is the editor shell, with a token and the preview frame")
    token = m.group(1) if m else ""
    stage = get(base + "/__reely/stage")
    check("__VIDEO_META__" in stage and "/__reely" in stage, "/__reely/stage is the built page with its reload script")
    data = json.loads(get(base + "/__reely/scenes"))
    check(len(data["scenes"]) == 2 and data["editing"], "/__reely/scenes: two scenes, editing on")
    v0 = json.loads(get(base + "/__reely"))["version"]
    code, r = post(base + "/__reely/edit", {"scene": 0, "field": "title", "value": "Two *stars*", "sha": data["sha"]})
    check(code == 403 and "One *star*" in scene.read_text(), f"an edit without the token: 403, nothing written ({code})")
    code, r = post(base + "/__reely/edit", {"scene": 0, "field": "title", "value": "Two *stars*", "sha": data["sha"]}, token)
    check(code == 200 and r.get("changed") and "title: 'Two *stars*'" in scene.read_text(), f"an edit with the token lands in the file ({code} {r})")
    t0, v1 = time.time(), v0
    while time.time() - t0 < 20 and v1 == v0:
        time.sleep(0.1)
        v1 = json.loads(get(base + "/__reely"))["version"]
    check(v1 != v0, "the server rebuilt after the edit (the version moved on)")
    check("Two *stars*" in get(base + "/__reely/stage"), "the rebuilt page carries the new title")
    data2 = json.loads(get(base + "/__reely/scenes"))
    check(data2["scenes"][0]["title"] == "Two stars" and data2["sha"] != data["sha"], "the panel's data follows the file")
finally:
    proc.terminate()
    proc.wait(timeout=10)

proc, base = serve("--no-editor")
try:
    check("__VIDEO_META__" in get(base + "/"), "--no-editor: / is the page itself")
    code, _ = post(base + "/__reely/edit", {"scene": 0, "field": "bg", "value": "warm"}, "x")
    check(code == 404, "--no-editor: no edit endpoint")
finally:
    proc.terminate()
    proc.wait(timeout=10)

shutil.rmtree(tmp, ignore_errors=True)
shutil.rmtree(ROOT / "out" / "devedit_unit", ignore_errors=True)
print("✓ devedit_test" if not FAILED else f"✗ devedit_test: {len(FAILED)} failure(s)")
sys.exit(1 if FAILED else 0)
