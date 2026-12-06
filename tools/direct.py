#!/usr/bin/env python3
"""
direct.py — `reely direct`: the whole pipeline, unattended, from a written scene file to a checked video.

    reely direct videos/x.scene.js                     narrate → build → check → perfect → render → qa → fingerprint
    reely direct videos/x.scene.js --proxy-only        …the 540×960 proxy instead of the full record (no full-size render)
    reely direct videos/x.scene.js --deliver whatsapp  …with //@deliver whatsapp written into the file when it has none

The steps, in order; each one either passes, is skipped with the reason, or STOPS the run and prints exactly what a
person (or the agent) must do — then nothing after it runs:
  deliver      --deliver: writes //@deliver <target> under //@style when the file has none (a diff, logged); a file that
               says another target stops here — the file and the option disagree, and only you know which is meant
  narrate      the narration manifest when it is missing or stale: `reely narrate` the way the manifest was made (its
               voice, --estimate, a --tts-cmd, --lead / --tail / --grid); a missing one with the espeak draft voice, or
               --estimate. A finished recording cannot be re-cut unattended: it stops with the command to run
  build        build.py: every problem is printed (they name the scene and the key)
  check        `reely check` (sheet.py --no-live --bench 1): 0 ✗ — the layout QA, determinism, frames, console
  perfect      `reely perfect`: proxy → judge → the safe mechanical edits → judge again, until the bar clears; what it
               cannot fix is printed (it never changes an idea)
  render       --proxy-only: the proxy of this build (reused when `reely perfect` rendered it). Otherwise the full record
               (record.py; unchanged scenes are reused), then with //@deliver the delivery encode (`reely encode`:
               out/<name>/<name>.<target>.mp4 at its size budget)
  qa           the full record: `reely qa --no-sheet` on the delivery file when there is one (frames, loudness, size
               against //@deliver), else on the master. The proxy: the same
               frame and loudness checks on the proxy — its 540×960 picture and its crf-26 size are what a proxy is, so
               those two are notes, never failures
  fingerprint  `reely fingerprint --check` against videos/.ledger.json: an equal layout to a delivered one stops here
Every step is logged in out/<name>/direct.latest.json (format reely-direct/1). direct never records the video in the
ledger: delivering is yours — `reely fingerprint x.scene.js --add`, then commit (the last line says so).

Exit codes: 0 every step passed · 2 cannot run (no such file, an unreadable option, a tool that would not start)
· 3 narrate · 4 build (or the //@deliver conflict) · 5 check · 6 perfect (below the bar) · 7 render · 8 qa · 9 fingerprint
— the step that needs a person.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "the whole pipeline unattended — narrate (when stale) → build → check → perfect → render (--proxy-only: the proxy) → qa → fingerprint; stops where a person is needed (exit code per step)"

FORMAT = "reely-direct/1"
STEPS = ("deliver", "narrate", "build", "check", "perfect", "render", "qa", "fingerprint")
EXIT = {"deliver": 4, "narrate": 3, "build": 4, "check": 5, "perfect": 6, "render": 7, "qa": 8, "fingerprint": 9}
CANNOT = 2


class Stop(Exception):
    """A step needs a person: `lines` say what was found, `todo` what to do."""

    def __init__(self, lines, todo, code=None):
        super().__init__(lines[0] if lines else todo)
        self.lines, self.todo, self.code = list(lines), todo, code


class Cannot(Exception):
    """The run cannot go on for a reason that is not the video's (exit 2)."""


def run_cmd(cmd, timeout=None):
    """A tool of the pipeline as a subprocess (cwd: the repository) → (exit code, stdout + stderr)."""
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(ROOT), timeout=timeout)
    return r.returncode, (r.stdout or "") + (r.stderr or "")


def marked(text, marks=("✗",)):
    """The finding lines of a tool's output (those that start, after indentation, with one of `marks`)."""
    return [ln.strip() for ln in text.splitlines() if ln.strip()[:1] in marks]


# ── the deliver edit (pure: tests/unit/direct_test.py) ─────────────────────
def deliver_edit(src, target):
    """
    //@deliver <target> for the scene file's text → (new text or None when nothing changes, None) or (None, the conflict).
    The target is normalised as build.py reads it ('25 mb' → '25MB'); a file that already says it is left alone.
    """
    import build as builder
    want = builder.parse_deliver(target)["target"]
    lines = src.split("\n")
    meta = [k for k, ln in enumerate(lines) if ln.startswith("//@")]
    for k in meta:
        m = re.match(r"//@deliver\s+(.+?)\s*$", lines[k])
        if m:
            try:
                have = builder.parse_deliver(m.group(1))["target"]
            except ValueError:
                have = m.group(1)
            if have == want:
                return None, None
            return None, f"the file says //@deliver {have} and --deliver asks for {want}"
    if not meta:
        return None, "the file has no //@ meta block to add //@deliver to"
    at = next((k for k in meta if lines[k].startswith("//@style")), meta[-1])
    lines.insert(at + 1, f"//@deliver {want}")
    return "\n".join(lines), None


def proxy_qa(findings):
    """qa.check_video's findings on a PROXY → (errors, notes): its size (540×960) and its crf-26 bitrate are notes."""
    errors, notes = [], []
    for f in findings:
        size = f["kind"] == "file" and "expected 1080×1920" in f["message"]
        if size or f["kind"] in ("size", "bitrate", "budget") or f["level"] != "error":
            notes.append(f)
        else:
            errors.append(f)
    return errors, notes


def qa_line(f):
    at = (f"scene {f['scene']} · " if f.get("scene") else "") + (f"t={f['t']:.2f}s · " if f.get("t") is not None else "")
    return f"{f['kind']}: {at}{f['message']}"


# ── the run ────────────────────────────────────────────────────────────────
class Direct:
    def __init__(self, a, say=print):
        import build as builder
        self.a, self.say, self.builder = a, say, builder
        self.scene = Path(a.scene)
        self.name = re.sub(r"\.scene$", "", self.scene.stem)
        self.out = Path(a.out) if a.out else ROOT / "out" / self.name
        self.log = {"format": FORMAT, "scene": str(self.scene), "deliver": a.deliver, "proxyOnly": bool(a.proxy_only), "steps": [], "outcome": None, "exit": None}
        self.html = None
        self.mp4 = None

    # one step: its function returns (status, detail lines); Stop ends the run
    def step(self, name, fn):
        t0 = time.time()
        self.say(f"── {name} ──")
        entry = {"step": name}
        try:
            try:
                status, lines = fn()
            except subprocess.TimeoutExpired as e:
                raise Stop([f"{' '.join(map(str, e.cmd[1:3]))} did not finish in {e.timeout:.0f} s"], "run that step by hand to see where it hangs", code=CANNOT)
            except SystemExit as e:  # a tool imported in-process (sheet.py's player, the recorder) exits on a browser that will not start
                raise Stop([f"the {name} step stopped: {e.code}"], "read the line above; then `reely direct` again", code=CANNOT)
        except Stop as s:
            entry.update(status="stopped", lines=s.lines, todo=s.todo, seconds=round(time.time() - t0, 1))
            self.log["steps"].append(entry)
            for ln in s.lines[:20]:  # a tool's own finding line already carries its ✗
                self.say(f"  {ln}" if str(ln).lstrip().startswith("✗") else f"  ✗ {ln}")
            if len(s.lines) > 20:
                self.say(f"  … and {len(s.lines) - 20} more ({self.out / 'direct.latest.json'})")
            self.say(f"  → {s.todo}")
            raise
        entry.update(status=status, lines=lines, seconds=round(time.time() - t0, 1))
        self.log["steps"].append(entry)
        for ln in lines:
            self.say(f"  {'✓' if status == 'ok' else '·'} {ln}")
        return entry

    def build(self):
        """build.py → the page, or the problems."""
        try:
            self.html = Path(self.builder.build(self.scene, quiet=True))
            return []
        except self.builder.BuildError as e:
            return list(e.args[0]) if isinstance(e.args[0], list) else [str(e.args[0])]

    def s_deliver(self):
        if not self.a.deliver:
            return "skipped", ["no --deliver: the file's own //@deliver (or none) is the target"]
        src = self.scene.read_text(encoding="utf-8")
        new, conflict = deliver_edit(src, self.a.deliver)
        if conflict:
            raise Stop([conflict], f"change the //@deliver line of {self.scene} or drop --deliver — the file and the option must agree")
        if new is None:
            return "ok", [f"the file already says //@deliver {self.builder.parse_deliver(self.a.deliver)['target']}"]
        from tools import perfect
        d = perfect.diff(src, new, self.scene.name)
        self.scene.write_text(new, encoding="utf-8")
        return "ok", ["wrote " + next(ln[1:] for ln in d.splitlines() if ln.startswith("+//@deliver"))]

    def s_narrate(self):
        from tools import perfect
        meta = self.builder.parse_meta(self.scene.read_text(encoding="utf-8"))
        if not meta.get("narration"):
            return "skipped", ["no //@narration: the scenes are timed by //@durations (or the classic format)"]
        manifest = self.scene.parent / meta["narration"]
        cmd = None
        if not manifest.is_file():
            args = ["--estimate"] if self.a.estimate else []
            why = f"{manifest.name} does not exist yet"
        else:
            probs = self.build()
            if not (probs and perfect.stale_narration(probs)):
                return "ok", [f"{manifest.name} matches the scene file"]
            try:
                args, reason = perfect.narrate_args(json.loads(manifest.read_text(encoding="utf-8")))
            except ValueError:
                args, reason = None, f"{manifest.name} is not readable JSON"
            if args is None:
                raise Stop([probs[0], reason], f"narrate it yourself: `reely narrate {self.scene} …` with the options that make it, then `reely direct` again")
            why = "the build refuses the manifest: " + probs[0]
        cmd = [sys.executable, str(ROOT / "reely.py"), "narrate", str(self.scene), *args]
        shown = "reely narrate " + " ".join([str(self.scene), *args])
        self.say(f"  {why}\n  running: {shown}")
        code, text = run_cmd(cmd, timeout=1800)
        if code != 0:
            raise Stop([f"`{shown}` failed"] + text.strip().splitlines()[-4:], "fix what it says (a `say` line, the voice, the options) and run `reely direct` again")
        return "ok", [f"{shown} — " + (next((ln.strip() for ln in text.splitlines() if "revision" in ln or "total" in ln.lower()), "done"))]

    def s_build(self):
        probs = self.build()
        if probs:
            raise Stop(probs, f"fix these in {self.scene} (each line names the scene and the key), then `reely direct` again")
        meta = self.builder.parse_meta(self.scene.read_text(encoding="utf-8"))
        return "ok", [f"{self.html.relative_to(ROOT) if self.html.is_relative_to(ROOT) else self.html}" + (f" · //@deliver {meta['deliver']}" if meta.get("deliver") else "")]

    def s_check(self):
        cmd = [sys.executable, str(ROOT / "sheet.py"), str(self.html), "--no-live", "--bench", "1"] + (["--chrome", self.a.chrome] if self.a.chrome else [])
        code, text = run_cmd(cmd, timeout=1800)
        bad = marked(text)
        if code != 0:
            raise Stop(bad or text.strip().splitlines()[-6:], f"fix each ✗ line (it names the scene and the time) and look at {self.html.parent / 'sheet.latest.png'}; then `reely direct` again")
        warn = marked(text, ("!", "⚠"))
        return "ok", ["0 ✗ — layout, determinism, frames, console" + (f" · {len(warn)} note(s), e.g. {warn[0]}" if warn else ""), f"look at {self.html.parent / 'sheet.latest.png'}"]

    def s_perfect(self):
        from tools import judge as J
        from tools import perfect
        ns = argparse.Namespace(scene=str(self.scene), dry_run=False, passes=self.a.passes, bar=self.a.bar, workers=self.a.workers, out=self.a.out, chrome=self.a.chrome)
        lines = []
        try:
            code, rep = perfect.perfect(ns, say=lambda s: lines.append(s))
        except J.JudgeError as e:
            raise Stop(str(e).splitlines(), "make the video judgeable (the line says how), then `reely direct` again", code=CANNOT if "proxy could not be rendered" in str(e) else None)
        for ln in lines:
            self.say("    " + ln)
        edits = [e for e in rep["edits"] if e.get("written") and not e.get("reverted")]
        if code != 0:
            raise Stop(rep["human"] or ["below the bar"], f"only you can fix these (the judge's lines above say where); then `reely direct` again — {self.out / 'perfect.latest.json'}")
        probs = self.build()  # perfect may have edited the file (and narrated it again): the page of what is there now
        if probs:
            raise Stop(probs, f"the file no longer builds after `reely perfect` — `reely perfect {self.scene} --undo` puts it back")
        out = [f"clears the bar · score {rep['score']:.0f}/100 · {len(edits)} edit(s) by reely perfect" + (f" (undo: reely perfect {self.scene} --undo)" if edits else "")]
        out += [f"not required, yours to improve: {h.splitlines()[0]}" for h in rep["human"]]
        return "ok", out

    def s_render(self):
        from tools import judge as J
        if self.a.proxy_only:
            mp4, fresh = J.proxy_status(self.html)
            if fresh:
                self.mp4 = mp4
                return "ok", [f"{mp4} — the proxy of this build (rendered by the judge)"]
            try:
                self.mp4 = J.render_proxy(self.html, self.a.workers, self.a.chrome, say=lambda s: None)
            except J.JudgeError as e:
                raise Stop(str(e).splitlines(), "the recorder failed: read its lines; then `reely direct` again")
            return "ok", [f"{self.mp4} — rendered (540×960)"]
        cmd = [sys.executable, str(ROOT / "record.py"), str(self.scene), "--workers", str(self.a.workers)] + (["--chrome", self.a.chrome] if self.a.chrome else [])
        self.say(f"  recording the full video (record.py) — minutes per scene on a CPU")
        code, text = run_cmd(cmd)
        if code != 0:
            raise Stop(text.strip().splitlines()[-6:], "the recorder failed: read its lines; then `reely direct` again")
        self.mp4 = self.html.parent / f"{self.html.parent.name}.mp4"
        lines = [f"{self.mp4}"] + [ln.strip() for ln in text.splitlines() if ln.strip().startswith(("size", "duration", "loudness"))][:3]
        m = re.search(r"^//@deliver[ \t]+(.+?)\s*$", self.scene.read_text(encoding="utf-8"), re.M)
        if m:  # the delivery encode: out/<name>/<name>.<target>.mp4 at its size budget (tools/encode.py); the QA checks that file
            from tools import encode as E
            said = []
            try:
                code, rep = E.run(str(self.scene), mp4=str(self.mp4), say=said.append)
            except E.Cannot as e:
                raise Stop([str(e)], "the delivery encode could not run: read the line; then `reely direct` again")
            if code != 0:
                raise Stop(said[-3:], "the video does not fit its //@deliver budget: make it cheaper (`reely check` names the costly scenes) or shorter")
            self.deliverable = Path(rep["file"])
            lines.append(f"{self.deliverable} — {rep['MB']:.2f} MB ({rep['mode']})")
        return "ok", lines

    def s_qa(self):
        import qa
        if self.a.proxy_only:
            findings, facts = qa.check_video(self.mp4, self.html)
            errors, notes = proxy_qa(findings)
            if errors:
                raise Stop([qa_line(f) for f in errors], "fix what each line names (scene and time) — the frames or the loudness of the mix; then `reely direct` again")
            lufs = f" · {facts['lufs']:.1f} LUFS" if facts.get("lufs") is not None else ""
            return "ok", [f"the proxy: no broken frame, the loudness in range{lufs} · {len(notes)} note(s) (a proxy's size is not the deliverable's)"]
        cmd = [sys.executable, str(ROOT / "qa.py"), str(self.scene), "--no-sheet"] + (["--mp4", str(self.deliverable)] if getattr(self, "deliverable", None) else [])
        code, text = run_cmd(cmd, timeout=1800)
        if code != 0:
            raise Stop(marked(text) or text.strip().splitlines()[-6:], f"fix each ✗ line, then `reely direct` again — {self.html.parent / 'qa.latest.json'}")
        return "ok", ["QA passed: " + str(getattr(self, "deliverable", None) or self.mp4)]

    def s_fingerprint(self):
        from tools import fingerprint as F
        lines = []
        try:
            code, res = F.run([self.scene], self.a.ledger, chrome=self.a.chrome, say=lambda s: lines.append(s.strip()))
        except F.LedgerError as e:
            raise Stop(str(e).splitlines(), "fix the ledger or the scene file, then `reely direct` again")
        found = res[0]["findings"] if res else []
        if code != 0:
            raise Stop([f["message"] for f in found if f["level"] == "error"], "give those scenes their own composition, then `reely direct` again")
        warns = [f["message"] for f in found]
        return "ok", (["no layout repeats a delivered one"] if not warns else [f"{len(warns)} warning(s): " + warns[0]] + warns[1:])

    def go(self):
        if not self.scene.is_file():
            raise Cannot(f"no such file {self.scene}")
        if self.a.deliver:
            try:
                self.builder.parse_deliver(self.a.deliver)
            except ValueError as e:
                raise Cannot("--deliver: " + str(e).replace("//@deliver must be", "must be"))
        self.say(f"direct · {self.scene} · " + ("proxy only (540×960)" if self.a.proxy_only else "full record") + (f" · deliver {self.a.deliver}" if self.a.deliver else ""))
        for name in STEPS:
            self.step(name, getattr(self, f"s_{name}"))

    def finish(self, code, outcome):
        self.log.update(outcome=outcome, exit=code, file=str(self.mp4) if self.mp4 else None)
        self.out.mkdir(parents=True, exist_ok=True)
        path = self.out / "direct.latest.json"
        path.write_text(json.dumps(self.log, indent=1, ensure_ascii=False), encoding="utf-8")
        self.say("── result ──")
        if code == 0:
            self.say(f"  ✓ direct: every step passed — {self.mp4}")
            self.say(f"  next: " + (f"`reely direct {self.scene}` without --proxy-only for the full record, then deliver it: `reely fingerprint {self.scene} --add`" if self.a.proxy_only
                                    else f"deliver it: `reely fingerprint {self.scene} --add`, then commit the scene file, its manifests and audio"))
        else:
            self.say(f"  ✗ direct stopped at {outcome} (exit {code}) — what to do is above")
        self.say(f"  → {path}")
        return code


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely direct", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scene", help="a scene file")
    ap.add_argument("--deliver", help="the delivery target: whatsapp, tiktok, reels, shorts or <N>MB — written as //@deliver when the file has none")
    ap.add_argument("--proxy-only", action="store_true", help="render and check the 540×960 proxy, never the full-size record")
    ap.add_argument("--estimate", action="store_true", help="a missing narration manifest is timed at a reading pace (no audio) instead of the espeak voice")
    ap.add_argument("--passes", type=int, default=4, help="reely perfect's rounds at most (default 4)")
    ap.add_argument("--bar", help="the bar (default judge.bar.json)")
    ap.add_argument("--ledger", help="the delivered-layout ledger (default videos/.ledger.json)")
    ap.add_argument("--workers", type=int, default=2, help="browsers for the renders (default 2)")
    ap.add_argument("--out", help="where the reports go (default: out/<name>/)")
    ap.add_argument("--chrome", help="the Chromium to use (default: $REELY_CHROME, then the tools' search)")
    a = ap.parse_args(argv)
    try:
        import build as builder
        builder.console()
    except Exception:  # noqa: BLE001 - a console without colours is still a console
        pass
    a.chrome = a.chrome or os.environ.get("REELY_CHROME") or None
    if a.passes < 1 or a.workers < 1:
        print("reely direct: --passes and --workers must be 1 or more", file=sys.stderr)
        return CANNOT
    d = Direct(a)
    try:
        d.go()
    except Cannot as e:
        print(f"reely direct: {e}", file=sys.stderr)
        return d.finish(CANNOT, "cannot run")
    except Stop as s:
        name = d.log["steps"][-1]["step"]
        return d.finish(s.code or EXIT[name], name)
    return d.finish(0, "done")


if __name__ == "__main__":
    sys.exit(main())
