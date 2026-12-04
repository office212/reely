#!/usr/bin/env python3
"""
direct_test.py — tools/direct.py's pure parts (the pipeline itself is tests/browser/direct.py and direct_green.py).

  deliver    //@deliver goes under //@style when the file has none; the same target (in any spelling) changes nothing;
             another target is a conflict; a file without a meta block is refused; an unknown target raises
  proxy qa   on a proxy, its 540×960 picture and its size / bitrate findings are notes; a black frame or the loudness fail
  exits      every step has its own exit code, 2 is "cannot run", 0 is done
  cli        a missing scene file exits 2 and logs the outcome

Run: python3 tests/unit/direct_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import contextlib
import io
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import direct as D  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


SRC = "//@title T\n//@bg #000000\n//@ui #ffffff\n//@style flat\n//@fonts default\n(function () {})();\n"

# ── deliver ──
new, why = D.deliver_edit(SRC, "whatsapp")
check(why is None and new.split("\n")[4] == "//@deliver whatsapp" and new.count("\n") == SRC.count("\n") + 1, f"added under //@style: {new!r}")
again, why = D.deliver_edit(new, "WhatsApp")
check(again is None and why is None, "the same target: nothing to do")
mb, _ = D.deliver_edit(SRC, "25 mb")
check("//@deliver 25MB" in mb, f"normalised as build.py reads it: {mb!r}")
same, why = D.deliver_edit(mb, "25MB")
check(same is None and why is None, "25 mb and 25MB are the same target")
_, why = D.deliver_edit(new, "tiktok")
check(why and "//@deliver whatsapp" in why and "tiktok" in why, f"another target is a conflict that names both: {why}")
_, why = D.deliver_edit("(function () {})();\n", "whatsapp")
check(why and "no //@ meta block" in why, f"no meta block: {why}")
no_style = SRC.replace("//@style flat\n", "")
got, _ = D.deliver_edit(no_style, "shorts")
check(got.rstrip("\n").split("\n")[4] == "//@deliver shorts", f"without //@style: after the last meta line: {got!r}")
try:
    D.deliver_edit(SRC, "3GB")
    check(False, "an unknown target raises")
except ValueError as e:
    check("16MB" in str(e), f"an unknown target says what to write: {e}")

# ── proxy qa ──
F = [{"level": "error", "kind": "file", "message": "the picture is 540×960, expected 1080×1920", "scene": None, "t": None},
     {"level": "error", "kind": "size", "message": "the file is 30 MB", "scene": None, "t": None},
     {"level": "warning", "kind": "bitrate", "message": "scene 2 spends …", "scene": 2, "t": 3.0},
     {"level": "error", "kind": "black", "message": "the frame is black — frame 40", "scene": 1, "t": 1.667},
     {"level": "error", "kind": "loudness", "message": "integrated loudness is -22.0 LUFS", "scene": None, "t": None},
     {"level": "error", "kind": "file", "message": "the file lasts 4.00 s but the build is 6.00 s long — record it again", "scene": None, "t": None}]
errors, notes = D.proxy_qa(F)
check([f["kind"] for f in errors] == ["black", "loudness", "file"] and len(notes) == 3, f"proxy findings: {[f['kind'] for f in errors]} / {[f['kind'] for f in notes]}")
check(D.qa_line(errors[0]) == "black: scene 1 · t=1.67s · the frame is black — frame 40", D.qa_line(errors[0]))

# ── exit codes ──
check(set(D.EXIT) == set(D.STEPS), "every step has an exit code")
check(all(c not in (0, 1, D.CANNOT) for c in D.EXIT.values()), "a step's code is neither done, a generic failure nor cannot-run")
check(len({D.EXIT[s] for s in D.STEPS if s != "deliver"}) == len(D.STEPS) - 1, "every step but deliver (a build problem) has its own code")

# ── cli ──
with tempfile.TemporaryDirectory() as tmp:
    err, out = io.StringIO(), io.StringIO()
    with contextlib.redirect_stderr(err), contextlib.redirect_stdout(out):
        code = D.main([str(Path(tmp) / "nope.scene.js"), "--out", tmp])
    log = json.loads((Path(tmp) / "direct.latest.json").read_text(encoding="utf-8"))
    check(code == 2 and "no such file" in err.getvalue() and log["exit"] == 2 and log["outcome"] == "cannot run", f"a missing file: exit 2, logged ({err.getvalue()})")
    p = Path(tmp) / "x.scene.js"
    p.write_text(SRC, encoding="utf-8")
    err = io.StringIO()
    with contextlib.redirect_stderr(err), contextlib.redirect_stdout(io.StringIO()):
        code = D.main([str(p), "--deliver", "3GB", "--out", tmp])
    check(code == 2 and "--deliver: must be" in err.getvalue() and p.read_text(encoding="utf-8") == SRC, f"an unknown --deliver: exit 2, nothing written ({err.getvalue()})")

sys.exit(1 if FAILS else 0)
