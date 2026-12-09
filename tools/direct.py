#!/usr/bin/env python3
"""
direct.py — `reely direct`: the whole pipeline, unattended, from a written scene file to a checked video.

    reely direct videos/x.scene.js                     narrate → build → check → perfect → render → qa → fingerprint
    reely direct videos/x.scene.js --proxy-only        …the 540×960 proxy instead of the full record (no full-size render)
    reely direct videos/x.scene.js --deliver whatsapp  …with //@deliver whatsapp written into the file when it has none
    reely direct videos/x.scene.js --loop              …a seamless loop: //@loop on and its seam written in, the seam measured

The steps, in order; each one either passes, is skipped with the reason, or STOPS the run and prints exactly what a
person (or the agent) must do — then nothing after it runs:
  deliver      --deliver: writes //@deliver <target> under //@style when the file has none (a diff, logged); a file that
               says another target stops here — the file and the option disagree, and only you know which is meant
  loop         (--loop only) makes the file a seamless loop the way `reely loopqa --fix` would — //@loop on under //@style,
               `loop: { seam: 'auto' }` next to `scenes` (when the video names no seam), //@music … fit=on (the generative
               score bends its tempo to whole bars; not with arrange=on, which fits by itself, or a music file), and
               scene 1's `transition: { intro: false }` out (in a loop it makes the wrap a hard cut) — each a diff, logged. A file that says //@loop off, or fades out with //@outro, stops here: only you know which is meant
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
  loopqa       (a //@loop on file only: --loop's, or its own) `reely loopqa` measures the seam — frame D against frame 0, the
               wrap's step and colour, the beat, the sound's level and bands across the wrap, the narration's room (or
               its run across the wrap: `loop: { narration: 'across' }`); a failed measurement stops here
  fingerprint  `reely fingerprint --check` against videos/.ledger.json: an equal layout to a delivered one stops here
Every step is logged in out/<name>/direct.latest.json (format reely-direct/1). direct never records the video in the
ledger: delivering is yours — `reely fingerprint x.scene.js --add`, then commit (the last line says so).

Exit codes: 0 every step passed · 2 cannot run (no such file, an unreadable option, a tool that would not start)
· 3 narrate · 4 build (or the //@deliver or //@loop conflict) · 5 check · 6 perfect (below the bar) · 7 render · 8 qa
· 9 fingerprint · 10 loopqa (the seam fails) — the step that needs a person.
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

HELP = "the whole pipeline unattended — narrate (when stale) → build → check → perfect → render (--proxy-only: the proxy) → qa → loopqa (a loop; --loop makes one) → fingerprint; stops where a person is needed (exit code per step)"

FORMAT = "reely-direct/1"
STEPS = ("deliver", "loop", "narrate", "build", "check", "perfect", "render", "qa", "loopqa", "fingerprint")
EXIT = {"deliver": 4, "loop": 4, "narrate": 3, "build": 4, "check": 5, "perfect": 6, "render": 7, "qa": 8, "loopqa": 10, "fingerprint": 9}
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


def loop_edits(src):
    """
    --loop: the scene file's text made a seamless loop, as `reely loopqa --fix` would → (new text or None when nothing
    changes, [what was done], None) or (None, [], the conflict). Pure (tests/unit/direct_test.py):
      //@loop on         under //@style (after the last meta line without one)
      loop: { seam: 'auto' }   next to `scenes`, when the video writes no `loop` key
      //@music … fit=on  the generative score bends its tempo to whole bars — not with a music file (its length is the
                         file's), not when it says fit=on already, nor with arrange=on (which fits unless fit=off)
      intro: false       out of scene 1's transition: in a loop it makes the wrap a hard cut (a jump at every pass)
    A file that says //@loop off (or anything but on) or fades out with //@outro is a conflict: only the author knows.
    """
    from tools import loopqa as LQ
    lines = src.split("\n")
    meta = [k for k, ln in enumerate(lines) if ln.startswith("//@")]
    if not meta:
        return None, [], "the file has no //@ meta block to add //@loop on to"
    done = []
    have = next((re.match(r"//@loop\s*(.*?)\s*$", lines[k]).group(1) for k in meta if re.match(r"//@loop\b", lines[k])), None)
    if have is not None and have != "on":
        return None, [], f"the file says //@loop {have or '(nothing)'} and --loop asks for a loop"
    if any(re.match(r"//@outro\b", lines[k]) for k in meta):
        return None, [], "the file fades its last frame out (//@outro), and a loop has no last frame — remove //@outro"
    if have is None:
        at = next((k for k in meta if lines[k].startswith("//@style")), meta[-1])
        lines.insert(at + 1, "//@loop on")
        done.append("//@loop on")
    out = "\n".join(lines)
    new, _ = LQ.fix_seam(out)
    if new is not None:
        out = new
        done.append("loop: { seam: 'auto' }")
    new = loop_intro(out)
    if new is not None:
        out = new
        done.append("scene 1's intro: false out (in a loop it makes the wrap a hard cut)")
    m = re.search(r"^//@music[ \t]+(.*)$", out, re.M)
    if m and not re.search(r"\bfile=", m.group(1)) and not re.search(r"\bfit=on\b", m.group(1)) \
            and not (re.search(r"\barrange=on\b", m.group(1)) and not re.search(r"\bfit=off\b", m.group(1))):
        new, _ = LQ.fix_fit(out)
        if new is not None:
            out = new
            done.append("//@music … fit=on")
    return (out if out != src else None), done, None


def loop_intro(src):
    """
    Scene 1's `transition: { intro: false }` taken out → new text, or None (nothing to take, or a file the text cannot be
    read from). Outside a loop it starts the video on the composed scene; in a loop it makes the wrap from the last scene
    a hard cut (frame 0 is a new picture), the seam a jump. A transition that names its `type` is the author's seam: kept.
    """
    from tools import _scenesrc as SS
    try:
        nodes, _ = SS.scene_nodes(src)
        first = nodes[0][0] if nodes else None
        tr = first.prop("transition") if first is not None else None
    except SS.SourceError:
        return None
    if tr is None or tr.value.kind != "object" or tr.value.prop("type") is not None:
        return None
    intro = tr.value.prop("intro")
    if intro is None or intro.value.kind != "bool" or intro.value.value is not False:
        return None
    if len(tr.value.props) == 1:
        return SS.remove_prop(src, first, "transition")
    return SS.remove_prop(src, tr.value, "intro")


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


def loop_summary(r):
    """The numbers of a loopqa report that direct.latest.json keeps (pure)."""
    pick = lambda d, *ks: {k: d.get(k) for k in ks} if isinstance(d, dict) else None  # noqa: E731
    return {"ok": r.get("ok"), "duration": r.get("duration"), "seam": pick(r.get("seam"), "mean", "max", "ok"),
            "step": pick(r.get("step"), "wrap", "limit", "ok"), "colour": pick(r.get("colour"), "luma", "chroma", "ok"),
            "beat": pick(r.get("beat"), "bars", "beats", "beat_ok", "bar_ok"), "level": pick(r.get("level"), "st_dip", "mom_dip", "ok"),
            "spectrum": pick(r.get("spectrum"), "wrap", "limit", "ok"), "voice": r.get("voice"), "audio": pick(r.get("audio"), "ok", "step", "near"),
            "errors": list(r.get("errors", [])), "warnings": list(r.get("warnings", []))}


def seam_line(r):
    """One line of a loopqa report's numbers (pure)."""
    parts = []
    if r.get("step"):
        parts.append(f"step {r['step']['wrap']:.3f} (limit {r['step']['limit']:.3f})")
    if r.get("beat"):
        parts.append(f"{r['beat']['bars']:g} bars")
    if r.get("level"):
        parts.append(f"level {r['level']['st_dip']:+.2f} LU at the wrap")
    if r.get("spectrum"):
        parts.append(f"bands {r['spectrum']['wrap']:.1f} dB")
    v = r.get("voice")
    if v:
        parts.append(f"voice across the wrap ({v['over']:.2f} s after it, {v['gap']:.2f} s before scene 1's first word)" if v.get("across")
                     else f"voice {v['tail']:.2f} s before the wrap")
    return " · ".join(parts)


# ── the run ────────────────────────────────────────────────────────────────
class Direct:
    def __init__(self, a, say=print):
        import build as builder
        self.a, self.say, self.builder = a, say, builder
        self.scene = Path(a.scene)
        self.name = re.sub(r"\.scene$", "", self.scene.stem)
        self.out = Path(a.out) if a.out else ROOT / "out" / self.name
        self.log = {"format": FORMAT, "scene": str(self.scene), "deliver": a.deliver, "proxyOnly": bool(a.proxy_only), "loop": bool(getattr(a, "loop", False)), "steps": [], "outcome": None, "exit": None}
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

    def s_loop(self):
        from tools import perfect
        src = self.scene.read_text(encoding="utf-8")
        new, done, conflict = loop_edits(src)
        if conflict:
            raise Stop([conflict], f"change {self.scene} or drop --loop — the file and the option must agree")
        if new is None:
            return "ok", ["the file is a loop already: //@loop on, its seam and its music as a loop needs them"]
        d = perfect.diff(src, new, self.scene.name)
        self.scene.write_text(new, encoding="utf-8")
        self.say(d.rstrip())
        return "ok", ["wrote " + " · ".join(done)]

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

    def s_loopqa(self):
        self.out.mkdir(parents=True, exist_ok=True)
        cmd = [sys.executable, str(ROOT / "tools" / "loopqa.py"), str(self.scene), "--out", str(self.out)] + (["--chrome", self.a.chrome] if self.a.chrome else [])
        code, text = run_cmd(cmd, timeout=1800)
        rep = {}
        try:
            rep = json.loads((self.out / "loopqa.latest.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            pass
        self.log["loopqa"] = loop_summary(rep) if rep else None
        if code == 2:
            raise Stop(text.strip().splitlines()[-4:], "loopqa could not measure the seam: read its lines; then `reely direct` again", code=CANNOT)
        if code != 0:
            raise Stop(marked(text) or text.strip().splitlines()[-6:],
                       f"`reely loopqa {self.scene} --fix` makes the safe repairs; the rest is the scenes' — look at {self.out / 'loopqa.seam.png'}; then `reely direct` again")
        return "ok", [f"the seam closes — {seam_line(rep)}" if rep else "the seam closes", f"look at {self.out / 'loopqa.seam.png'}"] + [f"! {w}" for w in rep.get("warnings", [])[:3]]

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
        self.say(f"direct · {self.scene} · " + ("proxy only (540×960)" if self.a.proxy_only else "full record") + (f" · deliver {self.a.deliver}" if self.a.deliver else "") + (" · a loop" if getattr(self.a, "loop", False) else ""))
        for name in STEPS:
            # a video that is not a loop runs (and logs) exactly the steps it always did
            if name == "loop" and not getattr(self.a, "loop", False):
                continue
            if name == "loopqa" and self.builder.parse_meta(self.scene.read_text(encoding="utf-8")).get("loop") != "on":
                continue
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
    ap.add_argument("--loop", action="store_true", help="make the video a seamless loop (//@loop on, loop: { seam: 'auto' }, fit=on) and measure its seam with `reely loopqa` after the render")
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
