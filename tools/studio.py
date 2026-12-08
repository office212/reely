#!/usr/bin/env python3
"""
studio.py — `reely studio`: the no-code studio. A local web app on top of the pipeline, for people who never write code.

    reely studio                       http://127.0.0.1:4180 — open it in a browser (Chrome / Edge can install it as an app)
    reely studio --port 4190 --open    another port, and open the browser
    reely studio --videos DIR          the folder of scene files (default videos/)

The flow: a topic in → the director's three concepts (`reely concepts`) → pick one → the scene file is written
(videos/<name>.scene.js, timed at a reading pace with `reely narrate --estimate` so it builds at once) → the scenes as
cards: title, what the narrator says, the background mood, the block and its main fields, a realistic shot as a sentence
with the catalog's words offered as buttons, the music → Save writes the file back and builds it → a frame per card
(`reely preview`) and the whole video in the player → Narrate, Check, Judge, Render, Encode run the command line in the
background, one job at a time, with their log streamed into the page (Perfect: `reely perfect`, the judge's safe fixes) → the delivery file to download, with captions.

The studio writes ordinary scene files: the command line reads them unchanged, and a file written by hand opens in the
studio and saves back with only the edited values rewritten (tools/_scenefile.py: comments, formatting, expressions and
keys the studio does not edit stay as they were). A file with draw() / setup() code, or in the older shape, is shown
read-only and never rewritten.

Only on this machine: the server answers 127.0.0.1 / localhost only, a write needs the studio's own request header (a web
page elsewhere cannot send it), names are checked, and jobs run the CLI with an argument list (never a shell).

Exit codes: 0 · 2 cannot start (the port is taken, the folder is missing).
"""
import argparse
import http.server
import json
import os
import re
import subprocess
import sys
import threading
import time
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools import _scenefile as SF  # noqa: E402

HELP = "the no-code studio: a local web app (http://127.0.0.1:4180) — a topic in, the director's concepts, scenes edited as cards with a preview, narrate / check / judge / render / encode buttons, the delivery file out"

APP = ROOT / "studio"
PORT = 4180
NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")
MOODS_BG = ["day", "warm", "cool", "night", "soft", "vivid"]
TARGETS = ["whatsapp", "tiktok", "reels", "shorts"]
ENGINES = ["espeak", "kokoro"]
KINETIC = ["pop", "slam", "type", "wave", "stack", "split"]
OUTPUT = re.compile(r"^[\w.-]+\.(mp4|png|jpg|json|wav|webm)$")
HEADER = "X-Reely-Studio"
SCAFFOLD_TITLE = "Scene {n} *title*"


# ══════════════════════════ the catalog the forms offer ═════════════════════
def build_catalog():
    """What the forms can name, read from the code: styles, palettes, moods, keys, blocks (with their examples), objects, the realistic words."""
    import build as builder
    import reely
    from tools import concepts as C
    cat = reely.read_catalog()
    hints = json.loads((ROOT / "styles" / "styles.json").read_text(encoding="utf-8"))
    styles = [{"name": s, "look": (hints.get(s) or {}).get("look", ""), "gpu": bool((hints.get(s) or {}).get("gpu")) or s in ("realistic", "three3d", "space")}
              for s in builder.style_names()]
    styles += [{"name": f"genome:{g.stem}", "look": "a style written as data (styles/genomes)", "gpu": False} for g in sorted((ROOT / "styles" / "genomes").glob("*.json"))]
    palettes = json.loads((ROOT / "palettes.json").read_text(encoding="utf-8"))
    cc = C.catalog()
    real = cat.get("real", {})
    blocks = [{"name": b["name"], "about": b.get("about", ""), "params": b.get("params", {}), "example": b.get("example", "")} for b in cat["blocks"]]
    for b in blocks:  # the example as data (the default a new block of this type starts from), without the example's word anchors
        try:
            b["default"] = unanchored(SF.Parser(b["example"]).value(0).value)
        except (SF.ParseError, IndexError):
            b["default"] = {"type": b["name"]}
    return {
        "styles": styles,
        "palettes": [{"name": k, "about": v.get("about", ""), "colors": v.get("colors", []), "paper": v.get("paper"), "ink": v.get("ink")} for k, v in palettes.items() if isinstance(v, dict)],
        "moods": cc["moods"], "keys": sorted(builder.NOTES, key=lambda n: "C D E F G A B".split().index(n[0]) * 3 + (1 if n[1:] == "#" else -1 if n[1:] == "b" else 0)),
        "bg": MOODS_BG, "targets": TARGETS, "engines": ENGINES, "kinetic": KINETIC,
        "blocks": blocks,
        "objects": [{"name": o["name"], "about": o.get("about", "")} for o in cat["objects"]],
        "real": {k: [x["name"] if isinstance(x, dict) else x for x in v] for k, v in real.items() if isinstance(v, list)},
        "realAbout": {k: {x["name"]: x.get("about", "") for x in v if isinstance(x, dict)} for k, v in real.items() if isinstance(v, list)},
    }


def unanchored(v):
    """A value without its word anchors ('@sunlight' names a word of the catalog's example, not of the user's say)."""
    if isinstance(v, dict):
        return {k: unanchored(x) for k, x in v.items() if not (isinstance(x, str) and x.startswith("@")) and not (isinstance(x, list) and x and all(isinstance(y, str) and y.startswith("@") for y in x))}
    if isinstance(v, list):
        return [unanchored(x) for x in v if not (isinstance(x, str) and x.startswith("@"))]
    return v


# ══════════════════════════ the scaffold from a concept ═════════════════════
def slug(text):
    s = re.sub(r"[^a-z0-9]+", "-", str(text).lower()).strip("-")
    words = [w for w in s.split("-") if w not in ("why", "does", "do", "how", "what", "the", "a", "an", "is", "are", "of", "your", "you")]
    return ("-".join(words[:4]) or s[:40] or "video")[:48].strip("-") or "video"


def scaffold(topic, c, name, beats=None):
    """A scene file in the data shape from a concept: its //@ keys and video keys, one card per beat of the director's arc."""
    import reely
    from tools.concepts import js
    n = c["scenes"]
    beats = beats or reely.director(topic, n)
    topic = " ".join(str(topic).split())
    question = topic[:1].upper() + topic[1:]
    if not re.search(r"[.?!]$", question):
        question += "?" if re.match(r"(why|how|what|when|where|who|which|can|do|does|is|are)\b", topic, re.I) else "."
    scenes, mid = [], 0
    for b in beats[:n]:
        block = reely.SKELETON.get(b["id"])
        if not block:
            block = reely.MIDDLE[mid % len(reely.MIDDLE)]
            mid += 1
        i = b["i"]
        say = question if i == 0 else f"Write what the narrator says in scene {i + 1} here."
        title = js({"text": SCAFFOLD_TITLE.format(n=i + 1), "at": 0}) if i == 0 else js(SCAFFOLD_TITLE.format(n=i + 1))
        extra = "        transition: { intro: false },\n" if i == 0 and not c["loop"] else ""
        scenes.append(
            f"      // {i + 1}. {b['label']} — {b['brief']}\n"
            f"      //    about {b['words']} words · energy {b['intensity']:.1f}\n"
            f"      {{\n        bg: '{MOODS_BG[[0, 4, 2, 0, 1, 5, 2, 0, 4, 3][i % 10]]}',\n        title: {title},\n        say: {js(say)},\n{extra}"
            f"        block: {block},\n      }},")
    meta = [m for m in c["header"]["meta"]]
    video = "\n".join("    " + ln for ln in c["header"]["video"])
    return f"""//@title {question}
//@bg #10131f
//@ui #ffffff
{chr(10).join(meta)}
//@fonts default
//@narration {name}.narration.json
//
// Made in the studio (`reely studio`) from concept {c['rank']} ({c['angle']}: {c['label']}), score {c['score']}.
// thesis   {c['thesis']}
// rewind   {c['rewind']['moment']}
// Every scene is a card: its title, what the narrator says (say), the background (bg) and what it shows (block).
(function () {{
  'use strict';
  Reel.video({{
{video}
    scenes: [
{chr(10).join(scenes)}
    ],
  }});
}})();
"""


# ══════════════════════════ jobs ════════════════════════════════════════════
def job_argv(kind, scene, options=None, out_png=None, py=None):
    """
    The command line a job runs, as an argument list (never a shell) → [str]. Raises ValueError on a kind or an option
    the studio does not offer, so nothing a page sends reaches the command line unchecked.
    """
    o = options or {}
    base = [py or sys.executable, "-u", str(ROOT / "reely.py")]
    scene = str(scene)
    if kind == "narrate":
        argv = base + ["narrate", scene]
        if o.get("estimate"):
            argv.append("--estimate")
        else:
            eng = o.get("engine") or "espeak"
            if eng not in ENGINES:
                raise ValueError(f"narrate: the voice engine is one of {', '.join(ENGINES)} — got {eng!r}")
            if eng != "espeak":
                argv += ["--engine", eng]
            if o.get("voice"):
                if not re.fullmatch(r"[\w+-]{1,40}", str(o["voice"])):
                    raise ValueError(f"narrate: a voice is a name such as en-us or af_heart — got {o['voice']!r}")
                argv += ["--voice", str(o["voice"])]
        return argv
    if kind == "preview":
        try:
            n = int(o.get("scene"))
        except (TypeError, ValueError):
            raise ValueError("preview: which scene (a number from 1)")
        if not 1 <= n <= 60:
            raise ValueError("preview: the scene is a number from 1 to 60")
        argv = base + ["preview", scene, "--scene", str(n)]
        at = o.get("at")
        if at not in (None, ""):
            if not re.fullmatch(r"@?[\w .#+-]{1,40}", str(at)):
                raise ValueError(f"preview: 'at' is seconds or a word anchor such as @ice — got {at!r}")
            argv += ["--at", str(at)]
        if out_png:
            argv += ["--out", str(out_png)]
        return argv
    if kind == "perfect":
        argv = base + ["perfect", scene]
        aim = o.get("score")
        if aim not in (None, ""):
            if not (isinstance(aim, (int, float)) and not isinstance(aim, bool) and 50 <= aim <= 100):
                raise ValueError(f"perfect: the score to aim for is a number from 50 to 100 — got {aim!r}")
            argv += ["--score", f"{aim:g}"]
        return argv
    if kind in ("build", "check", "judge", "qa"):
        return base + [kind, scene]
    if kind == "render":
        argv = base + ["render", scene] + (["--proxy"] if o.get("proxy") else [])
        q = o.get("quality")
        if q not in (None, ""):
            if q not in ("draft", "full"):
                raise ValueError(f"render: the quality is draft or full — got {q!r}")
            argv += ["--quality", q]
        return argv
    if kind == "encode":
        argv = base + ["encode", scene]
        to = o.get("to")
        if to:
            if not (to in TARGETS or re.fullmatch(r"\d{1,4}(\.\d+)?MB", str(to))):
                raise ValueError(f"encode: the target is {', '.join(TARGETS)} or a size such as 25MB — got {to!r}")
            argv += ["--to", str(to)]
        return argv
    raise ValueError(f"unknown job {kind!r} (the studio runs narrate, preview, build, check, judge, perfect, qa, render, encode)")


class Job:
    def __init__(self, jid, kind, project, argv, label):
        self.id, self.kind, self.project, self.argv, self.label = jid, kind, project, argv, label
        self.status, self.code, self.lines = "queued", None, []
        self.created, self.started, self.ended = time.time(), None, None
        self.proc = None
        self.after = None  # a function called when it ends well

    def view(self, since=0):
        return {"id": self.id, "kind": self.kind, "project": self.project, "label": self.label, "status": self.status, "code": self.code,
                "command": "reely " + " ".join(self.argv[3:]), "lines": self.lines[since:], "next": len(self.lines),
                "seconds": round((self.ended or time.time()) - (self.started or time.time()), 1) if self.started else 0}


class Jobs:
    """One job at a time (the render machine's memory is shared): a queue, a worker thread, the log of each job."""

    def __init__(self, cwd=ROOT, env=None, keep=50):
        self.cwd, self.env, self.keep = Path(cwd), env, keep
        self.jobs, self.order, self.queue = {}, [], []
        self.cv = threading.Condition()
        self.n = 0
        threading.Thread(target=self.worker, daemon=True).start()

    def submit(self, kind, project, argv, label, after=None):
        with self.cv:
            self.n += 1
            j = Job(f"j{self.n}", kind, project, argv, label)
            j.after = after
            self.jobs[j.id] = j
            self.order.append(j.id)
            self.queue.append(j)
            while len(self.order) > self.keep:  # forget the oldest finished jobs
                old = self.jobs.get(self.order[0])
                if old and old.status in ("queued", "running"):
                    break
                self.jobs.pop(self.order.pop(0), None)
            self.cv.notify_all()
            return j

    def cancel(self, jid):
        with self.cv:
            j = self.jobs.get(jid)
            if not j:
                return None
            if j.status == "queued":
                j.status, j.ended = "cancelled", time.time()
                self.queue.remove(j)
            elif j.status == "running" and j.proc:
                j.lines.append("✗ cancelled from the studio")
                j.status = "cancelling"
                try:
                    j.proc.terminate()
                except OSError:
                    pass
            self.cv.notify_all()
            return j

    def worker(self):
        while True:
            with self.cv:
                while not self.queue:
                    self.cv.wait()
                j = self.queue.pop(0)
                j.status, j.started = "running", time.time()
                self.cv.notify_all()
            env = dict(os.environ, PYTHONUNBUFFERED="1", **(self.env or {}))
            try:
                j.proc = subprocess.Popen(j.argv, cwd=str(self.cwd), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                          encoding="utf-8", errors="replace", env=env, bufsize=1)
                for line in j.proc.stdout:
                    with self.cv:
                        j.lines.append(re.sub(r"\x1b\[[0-9;]*m", "", line.rstrip("\n")))
                        self.cv.notify_all()
                j.proc.wait()
                code = j.proc.returncode
            except OSError as e:
                with self.cv:
                    j.lines.append(f"✗ could not start: {e}")
                code = -1
            if j.after and code == 0:
                try:
                    j.after(j)
                except Exception as e:  # noqa: BLE001 - a follow-up that fails is reported in the job's log
                    with self.cv:
                        j.lines.append(f"✗ {type(e).__name__}: {e}")
            with self.cv:
                j.code, j.ended = code, time.time()
                j.status = "cancelled" if j.status == "cancelling" else ("ok" if code == 0 else "failed")
                self.cv.notify_all()

    def wait(self, jid, since, timeout=15.0):
        """Block until the job has lines past `since` or has ended → its view."""
        end = time.time() + timeout
        with self.cv:
            j = self.jobs.get(jid)
            while j and len(j.lines) <= since and j.status in ("queued", "running", "cancelling") and time.time() < end:
                self.cv.wait(timeout=max(0.05, end - time.time()))
            return j.view(since) if j else None

    def list(self):
        with self.cv:
            return [self.jobs[i].view(len(self.jobs[i].lines)) for i in self.order if i in self.jobs][::-1]


# ══════════════════════════ the studio ══════════════════════════════════════
class StudioError(Exception):
    def __init__(self, status, message, **extra):
        super().__init__(message)
        self.status, self.message, self.extra = status, message, extra


class Studio:
    def __init__(self, videos=None, out=None, jobs=None, narrate_estimate=None):
        self.videos = Path(videos or ROOT / "videos").resolve()
        self.out = Path(out or ROOT / "out").resolve()
        self.jobs = jobs or Jobs()
        self._catalog = None
        self.lock = threading.Lock()
        self.narrate_estimate = narrate_estimate or self._narrate_estimate

    # ── paths ──
    def path(self, name, must_exist=True):
        if not isinstance(name, str) or not NAME.match(name):
            raise StudioError(400, f"a video's name is letters, digits, - and _ (got {name!r})")
        p = self.videos / f"{name}.scene.js"
        if must_exist and not p.is_file():
            raise StudioError(404, f"there is no {p.name} in {self.videos}")
        return p

    def outdir(self, name):
        return self.out / name

    def catalog(self):
        if self._catalog is None:
            self._catalog = build_catalog()
        return self._catalog

    # ── projects ──
    def projects(self):
        out = []
        for p in sorted(self.videos.glob("*.scene.js")):
            name = p.name[:-len(".scene.js")]
            if not NAME.match(name):
                continue
            try:
                sf = SF.SceneFile.parse(p.read_text(encoding="utf-8"))
            except (OSError, UnicodeDecodeError):
                continue
            scenes = sf.node.value.get("scenes") if sf.node and isinstance(sf.node.value, dict) else None
            out.append({"name": name, "title": sf.meta.get("title", name), "style": sf.meta.get("style", ""),
                        "scenes": len(scenes) if isinstance(scenes, list) else None, "readOnly": sf.read_only, "modified": p.stat().st_mtime})
        return out

    def narration(self, name, sf=None):
        """The narration manifest's state: none | estimate | voice, and whether it still matches every say."""
        import build as builder
        p = self.path(name)
        sf = sf or SF.SceneFile.parse(p.read_text(encoding="utf-8"))
        ref = sf.meta.get("narration", "")
        if not ref.lower().endswith(".json"):
            return {"state": "none", "fresh": False, "file": ref or None}
        mp = (p.parent / ref).resolve()
        try:
            m = json.loads(mp.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {"state": "missing", "fresh": False, "file": ref}
        says = [sc.get("say") if isinstance(sc, dict) else None for sc in (sf.node.value.get("scenes") or [])] if sf.node else []
        texts = [sc.get("text") for sc in m.get("scenes", [])]
        fresh = len(says) == len(texts) and all(isinstance(s, str) and builder.tidy(s) == t for s, t in zip(says, texts))
        return {"state": "voice" if m.get("audio") else "estimate", "fresh": fresh, "file": ref, "voice": m.get("voice"),
                "duration": m.get("duration"), "revision": m.get("revision")}

    def outputs(self, name):
        d = self.outdir(name)
        files = []
        if d.is_dir():
            for f in sorted(d.iterdir()):
                if f.is_file() and OUTPUT.match(f.name) and (f.suffix in (".mp4", ".png", ".webm", ".wav") or f.name in ("judge.latest.json", "qa.latest.json")):
                    kind = ("delivery" if re.search(r"\.(whatsapp|tiktok|reels|shorts|[\d.]+MB)\.mp4$", f.name) else "proxy" if f.name.endswith(".proxy.mp4")
                            else "master" if f.name == f"{name}.mp4" else "poster" if f.name in ("poster.png", "thumb.png") else "sheet" if f.name.startswith("sheet") else "file")
                    files.append({"name": f.name, "kind": kind, "bytes": f.stat().st_size, "modified": f.stat().st_mtime})
        judge = None
        jp = d / "judge.latest.json"
        if jp.is_file():
            try:
                j = json.loads(jp.read_text(encoding="utf-8"))
                judge = {"score": j.get("score"), "clears": j.get("clears", j.get("pass"))}
            except ValueError:
                pass
        frames = sorted(int(m.group(1)) for f in (d / "studio").glob("scene-*.png") if (m := re.match(r"scene-(\d+)\.png$", f.name))) if (d / "studio").is_dir() else []
        return {"files": files, "judge": judge, "frames": frames}

    def load(self, name):
        p = self.path(name)
        text = p.read_text(encoding="utf-8")
        sf = SF.SceneFile.parse(text)
        data = sf.data() if sf.node else {"meta": dict(sf.meta), "video": {}, "notes": [], "readOnly": sf.read_only, "sha": sf.sha}
        data.update({"name": name, "file": str(p), "source": text if sf.read_only else None, "error": sf.error,
                     "narration": self.narration(name, sf) if sf.node else None, "outputs": self.outputs(name)})
        return data

    def save(self, name, body):
        p = self.path(name)
        with self.lock:
            text = p.read_text(encoding="utf-8")
            sf = SF.SceneFile.parse(text)
            if sf.read_only:
                raise StudioError(409, sf.read_only)
            if body.get("sha") and body["sha"] != sf.sha:
                raise StudioError(409, f"{p.name} was changed outside the studio since you opened it — reload it (your edits are still in the page)", conflict=True)
            meta = body.get("meta")
            video = body.get("video")
            if meta is not None and not isinstance(meta, dict) or video is not None and not isinstance(video, dict):
                raise StudioError(400, "meta and video are objects")
            if isinstance(video, dict) and not isinstance(video.get("scenes"), list):
                raise StudioError(400, "the video needs its scenes list")
            if isinstance(video, dict) and not video["scenes"]:
                raise StudioError(400, "a video needs at least one scene")
            meta = {k: (None if v is None else str(v)) for k, v in (meta or {}).items() if re.fullmatch(r"\w+", str(k))}
            for k, v in meta.items():
                if v is not None and ("\n" in v or "\r" in v):
                    raise StudioError(400, f"//@{k} is one line")
            for k in ("title", "bg", "ui", "style", "fonts", "music"):
                if k in meta and not (meta[k] or "").strip():
                    raise StudioError(400, f"//@{k} is required")
            try:
                new = sf.save(meta, video)
            except (TypeError, ValueError) as e:
                raise StudioError(400, f"cannot write this: {e}")
            check = SF.SceneFile.parse(new)  # never write a file the studio itself cannot read back
            if check.error:
                raise StudioError(500, f"the edit would make a file the studio cannot read ({check.error}) — nothing was written")
            changed = new != text
            if changed:
                tmp = p.with_name(p.name + ".studio-tmp")
                tmp.write_text(new, encoding="utf-8")
                os.replace(tmp, p)
        retimed = self.retime(name)
        problems, warnings = self.build(name)
        out = self.load(name)
        out.update({"saved": changed, "retimed": retimed, "problems": problems, "warnings": warnings})
        return out

    def retime(self, name):
        """A narration only estimated (no voice yet) is timed again whenever a say changed: the file keeps building."""
        n = self.narration(name)
        if n["state"] in ("estimate", "missing") and not n["fresh"]:
            code, log = self.narrate_estimate(self.path(name))
            if code != 0:
                raise StudioError(422, "the draft timing failed: " + (log.strip().splitlines() or ["?"])[-1])
            return True
        return False

    def _narrate_estimate(self, path):
        r = subprocess.run(job_argv("narrate", path, {"estimate": True}), cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
        return r.returncode, r.stdout + r.stderr

    def build(self, name):
        """Build the page for the player → (problems, warnings)."""
        import build as builder
        import contextlib
        import io
        err = io.StringIO()
        try:
            with contextlib.redirect_stderr(err), contextlib.redirect_stdout(io.StringIO()):
                builder.build(self.path(name), name=name, out_dir=self.out, quiet=True)
        except builder.BuildError as e:
            probs = e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
            return [str(x) for x in probs], []
        except SystemExit:
            return [ln.strip(" ✗") for ln in err.getvalue().splitlines() if ln.strip()] or ["the build stopped"], []
        warns = [ln.strip() for ln in err.getvalue().splitlines() if ln.strip().startswith("!")]
        return [], warns

    def player(self, name):
        html = self.outdir(name) / "index.html"
        scene = self.path(name)
        stem = scene.name[:-len(".scene.js")]
        inputs = [scene, *scene.parent.glob(f"{stem}.narration.*"), *scene.parent.glob(f"{stem}.beats.json"), *scene.parent.glob(f"{stem}.audio.json")]
        if not html.is_file() or html.stat().st_mtime < max(f.stat().st_mtime for f in inputs):
            problems, _ = self.build(name)
            if problems:
                raise StudioError(422, "the video does not build:\n" + "\n".join(problems))
        return html

    # ── concepts and a new video ──
    def concepts(self, body):
        from tools import concepts as C
        from tools import fingerprint as fpr
        topic = " ".join(str(body.get("topic") or "").split())
        if not topic:
            raise StudioError(400, "write the question the video answers, e.g. “Why does ice float?”")
        if len(topic) > 200:
            raise StudioError(400, "a topic is one question — 200 characters at most")
        seed = int(body.get("seed") or 0)
        try:
            ledger = fpr.load_ledger(str(self.videos / ".ledger.json")) if (self.videos / ".ledger.json").is_file() else None
        except fpr.LedgerError:
            ledger = None
        cs = C.concepts(topic, 3, seed, ledger, None, self.catalog_concepts())
        keep = ("rank", "angle", "label", "thesis", "style", "look", "worlds", "palette", "paletteAbout", "music", "tension", "tensionAbout",
                "loop", "seconds", "scenes", "rewind", "score", "parts", "reasons")
        return {"topic": topic, "seed": seed, "name": self.free_name(slug(topic)), "concepts": [{k: c[k] for k in keep} for c in cs]}

    def catalog_concepts(self):
        if not hasattr(self, "_cc"):
            from tools import concepts as C
            self._cc = C.catalog()
        return self._cc

    def free_name(self, base):
        name, k = base, 2
        while (self.videos / f"{name}.scene.js").exists():
            name, k = f"{base}-{k}", k + 1
        return name

    def create(self, body):
        from tools import concepts as C
        got = self.concepts(body)
        name = str(body.get("name") or got["name"]).strip().lower()
        name = re.sub(r"[^a-z0-9_-]+", "-", name).strip("-")
        p = self.path(name, must_exist=False)
        if p.exists():
            raise StudioError(409, f"{p.name} already exists — choose another name")
        pick = int(body.get("pick") or 1)
        from tools import fingerprint as fpr
        try:
            ledger = fpr.load_ledger(str(self.videos / ".ledger.json")) if (self.videos / ".ledger.json").is_file() else None
        except fpr.LedgerError:
            ledger = None
        cs = C.concepts(got["topic"], 3, got["seed"], ledger, None, self.catalog_concepts())
        if not 1 <= pick <= len(cs):
            raise StudioError(400, f"pick a concept from 1 to {len(cs)}")
        self.videos.mkdir(parents=True, exist_ok=True)
        p.write_text(scaffold(got["topic"], cs[pick - 1], name), encoding="utf-8")
        self.retime(name)
        problems, warnings = self.build(name)
        out = self.load(name)
        out.update({"created": True, "problems": problems, "warnings": warnings})
        return out

    # ── jobs ──
    def run(self, body):
        name = body.get("project")
        kind = body.get("kind")
        p = self.path(name)
        opts = body.get("options") or {}
        if not isinstance(opts, dict):
            raise StudioError(400, "options is an object")
        out_png = None
        if kind == "preview":
            out_png = self.outdir(name) / "studio" / f"scene-{int(opts.get('scene') or 0)}.png"
            out_png.parent.mkdir(parents=True, exist_ok=True)
        try:
            argv = job_argv(kind, p, opts, out_png)
        except ValueError as e:
            raise StudioError(400, str(e))
        label = {"narrate": "Narrate" + (" (draft timing)" if opts.get("estimate") else ""), "preview": f"Frame of scene {opts.get('scene')}",
                 "build": "Build", "check": "Check", "judge": "Judge", "perfect": "Perfect" + (f" (aim {opts['score']:g})" if isinstance(opts.get("score"), (int, float)) else ""), "qa": "QA", "render": "Render" + (" (proxy)" if opts.get("proxy") else "") + (" (draft)" if opts.get("quality") == "draft" else ""),
                 "encode": "Encode" + (f" for {opts['to']}" if opts.get("to") else "")}[kind]
        return self.jobs.submit(kind, name, argv, label).view()

    def captions(self, name):
        """WebVTT captions of the narration (the manifest's words in short cues) for the delivery file's <track>."""
        p = self.path(name)
        sf = SF.SceneFile.parse(p.read_text(encoding="utf-8"))
        ref = sf.meta.get("narration", "")
        try:
            m = json.loads((p.parent / ref).read_text(encoding="utf-8")) if ref.endswith(".json") else None
        except (OSError, ValueError):
            m = None
        lines = ["WEBVTT", ""]
        if not m:
            return "\n".join(lines) + "\n"

        def ts(t):
            t = max(0.0, float(t))
            return f"{int(t // 3600):02d}:{int(t % 3600 // 60):02d}:{t % 60:06.3f}"
        n = 0
        for sc in m.get("scenes", []):
            cue = []
            for w in sc.get("words") or []:
                cue.append(w)
                if len(cue) >= 7 or re.search(r"[.?!]$", str(w[0])) or (cue and w[2] - cue[0][1] > 3.0):
                    n += 1
                    lines += [str(n), f"{ts(cue[0][1])} --> {ts(cue[-1][2])}", " ".join(str(x[0]) for x in cue).replace("*", ""), ""]
                    cue = []
            if cue:
                n += 1
                lines += [str(n), f"{ts(cue[0][1])} --> {ts(cue[-1][2])}", " ".join(str(x[0]) for x in cue).replace("*", ""), ""]
        return "\n".join(lines) + "\n"


# ══════════════════════════ HTTP ════════════════════════════════════════════
STATIC = {"/": "index.html", "/index.html": "index.html", "/studio.css": "studio.css", "/studio.js": "studio.js", "/manifest.webmanifest": "manifest.webmanifest",
          "/sw.js": "sw.js", "/icons/icon.svg": "icons/icon.svg", "/icons/icon-192.png": "icons/icon-192.png", "/icons/icon-512.png": "icons/icon-512.png",
          "/icons/maskable-512.png": "icons/maskable-512.png"}
TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".webmanifest": "application/manifest+json",
         ".svg": "image/svg+xml", ".png": "image/png", ".mp4": "video/mp4", ".json": "application/json", ".wav": "audio/wav", ".webm": "video/webm", ".jpg": "image/jpeg"}


def make_handler(studio, port_ref):
    class Handler(http.server.BaseHTTPRequestHandler):
        server_version = "ReelyStudio/1"
        protocol_version = "HTTP/1.1"

        def log_message(self, *_):
            pass

        # ── plumbing ──
        def host_ok(self):
            host = (self.headers.get("Host") or "").lower()
            port = port_ref[0]
            return host in (f"127.0.0.1:{port}", f"localhost:{port}", f"[::1]:{port}", "127.0.0.1", "localhost")

        def send(self, status, body, kind="application/json", extra=None):
            if isinstance(body, (dict, list)):
                body = json.dumps(body, ensure_ascii=False).encode("utf-8")
            elif isinstance(body, str):
                body = body.encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", kind if kind != "application/json" else "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def error(self, status, message, **extra):
            self.send(status, {"error": message, **extra})

        def file(self, path, kind=None, download=None):
            path = Path(path)
            if not path.is_file():
                return self.error(404, "not found")
            size = path.stat().st_size
            kind = kind or TYPES.get(path.suffix.lower(), "application/octet-stream")
            extra = {"Accept-Ranges": "bytes"}
            if download:
                extra["Content-Disposition"] = f"attachment; filename=\"{download}\""
            rng = re.match(r"bytes=(\d*)-(\d*)$", self.headers.get("Range") or "")
            a, b = 0, size - 1
            status = 200
            if rng and size:
                a = int(rng.group(1)) if rng.group(1) else max(0, size - int(rng.group(2) or 0))
                b = int(rng.group(2)) if rng.group(1) and rng.group(2) else size - 1
                b = min(b, size - 1)
                if a > b:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return None
                status = 206
                extra["Content-Range"] = f"bytes {a}-{b}/{size}"
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(b - a + 1))
            self.send_header("Cache-Control", "no-cache")
            for k, v in extra.items():
                self.send_header(k, v)
            self.end_headers()
            if self.command == "HEAD":
                return None
            with path.open("rb") as f:
                f.seek(a)
                left = b - a + 1
                while left > 0:
                    chunk = f.read(min(1 << 16, left))
                    if not chunk:
                        break
                    try:
                        self.wfile.write(chunk)
                    except (BrokenPipeError, ConnectionResetError):
                        return None
                    left -= len(chunk)
            return None

        def read_raw(self):
            """Read the request body before anything else (an unread body would be taken for the next request)."""
            n = int(self.headers.get("Content-Length") or 0)
            if n > 4_000_000:
                self.close_connection = True
                self._raw = None
                return
            self._raw = self.rfile.read(n) if n else b"{}"

        def body(self):
            raw = getattr(self, "_raw", None)
            if raw is None:
                raise StudioError(413, "too large")
            try:
                v = json.loads(raw.decode("utf-8") or "{}")
            except ValueError:
                raise StudioError(400, "the request is not JSON")
            if not isinstance(v, dict):
                raise StudioError(400, "the request is a JSON object")
            return v

        # ── routes ──
        def do_HEAD(self):
            self.do_GET()

        def do_GET(self):
            if not self.host_ok():
                return self.error(403, "the studio answers on 127.0.0.1 / localhost only")
            u = urlparse(self.path)
            path, q = u.path, parse_qs(u.query)
            try:
                if path in STATIC:
                    f = APP / STATIC[path]
                    extra = {"Service-Worker-Allowed": "/"} if path == "/sw.js" else None
                    if not f.is_file():
                        return self.error(404, "not found")
                    return self.send(200, f.read_bytes(), TYPES.get(f.suffix, "application/octet-stream"), extra)
                if path == "/api/catalog":
                    return self.send(200, studio.catalog())
                if path == "/api/projects":
                    return self.send(200, {"projects": studio.projects(), "videos": str(studio.videos)})
                if path == "/api/jobs":
                    return self.send(200, {"jobs": studio.jobs.list()})
                m = re.fullmatch(r"/api/jobs/(j\d+)", path)
                if m:
                    since = int((q.get("since") or ["0"])[0])
                    v = studio.jobs.wait(m.group(1), since, timeout=float((q.get("wait") or ["0"])[0] or 0)) if q.get("wait") else None
                    j = studio.jobs.jobs.get(m.group(1))
                    if not j:
                        return self.error(404, "no such job")
                    return self.send(200, v or j.view(since))
                m = re.fullmatch(r"/api/jobs/(j\d+)/events", path)
                if m:
                    return self.events(m.group(1))
                m = re.fullmatch(r"/api/projects/([\w-]+)", path)
                if m:
                    return self.send(200, studio.load(m.group(1)))
                m = re.fullmatch(r"/api/projects/([\w-]+)/frame/(\d+)\.png", path)
                if m:
                    studio.path(m.group(1))
                    return self.file(studio.outdir(m.group(1)) / "studio" / f"scene-{int(m.group(2))}.png", "image/png")
                m = re.fullmatch(r"/api/projects/([\w-]+)/captions\.vtt", path)
                if m:
                    return self.send(200, studio.captions(m.group(1)), "text/vtt; charset=utf-8")
                m = re.fullmatch(r"/play/([\w-]+)/?", path)
                if m:
                    return self.file(studio.player(m.group(1)), "text/html; charset=utf-8")
                m = re.fullmatch(r"/files/([\w-]+)/([^/]+)", path)
                if m:
                    studio.path(m.group(1))
                    fname = m.group(2)
                    if not OUTPUT.match(fname):
                        return self.error(404, "not found")
                    return self.file(studio.outdir(m.group(1)) / fname, download=fname if q.get("download") else None)
                return self.error(404, "not found")
            except StudioError as e:
                return self.error(e.status, e.message, **e.extra)

        def do_POST(self):
            self.read_raw()
            if not self.host_ok():
                return self.error(403, "the studio answers on 127.0.0.1 / localhost only")
            if self.headers.get(HEADER) != "1":
                return self.error(403, f"a write needs the {HEADER} header: only the studio's own page can change files")
            path = urlparse(self.path).path
            try:
                body = self.body()
                if path == "/api/concepts":
                    return self.send(200, studio.concepts(body))
                if path == "/api/create":
                    return self.send(200, studio.create(body))
                if path == "/api/jobs":
                    return self.send(200, studio.run(body))
                m = re.fullmatch(r"/api/jobs/(j\d+)/cancel", path)
                if m:
                    j = studio.jobs.cancel(m.group(1))
                    return self.send(200, j.view()) if j else self.error(404, "no such job")
                m = re.fullmatch(r"/api/projects/([\w-]+)", path)
                if m:
                    return self.send(200, studio.save(m.group(1), body))
                return self.error(404, "not found")
            except StudioError as e:
                return self.error(e.status, e.message, **e.extra)

        def events(self, jid):
            """Server-sent events: every new log line of a job, then its end."""
            if jid not in studio.jobs.jobs:
                return self.error(404, "no such job")
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            since = 0
            try:
                while True:
                    v = studio.jobs.wait(jid, since, timeout=10)
                    if v is None:
                        break
                    for ln in v["lines"]:
                        self.wfile.write(f"data: {json.dumps({'line': ln}, ensure_ascii=False)}\n\n".encode("utf-8"))
                    since = v["next"]
                    if v["status"] not in ("queued", "running", "cancelling"):
                        self.wfile.write(f"event: end\ndata: {json.dumps(v, ensure_ascii=False)}\n\n".encode("utf-8"))
                        self.wfile.flush()
                        break
                    if not v["lines"]:
                        self.wfile.write(f"event: status\ndata: {json.dumps({'status': v['status']})}\n\n".encode("utf-8"))
                    self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError):
                pass
            return None

    return Handler


class _Server(http.server.ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        """A page that went away mid-request (a reload, a closed tab) is no error worth a traceback."""
        if isinstance(sys.exc_info()[1], (ConnectionResetError, BrokenPipeError)):
            return
        super().handle_error(request, client_address)


def serve(studio, host="127.0.0.1", port=PORT):
    """Start the server in a thread → (server, url)."""
    port_ref = [port]
    server = _Server((host, port), make_handler(studio, port_ref))
    server.daemon_threads = True
    port_ref[0] = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://{host}:{port_ref[0]}/"


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely studio", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=PORT, help=f"the port (default {PORT})")
    ap.add_argument("--host", default="127.0.0.1", help="127.0.0.1 (default) — the studio is for this machine only")
    ap.add_argument("--videos", help="the folder of scene files (default videos/)")
    ap.add_argument("--open", action="store_true", help="open the studio in the browser")
    a = ap.parse_args(argv)
    if a.host not in ("127.0.0.1", "localhost", "::1"):
        print("reely studio: the studio runs on this machine only (--host 127.0.0.1)", file=sys.stderr)
        return 2
    videos = Path(a.videos).resolve() if a.videos else None
    if videos and not videos.is_dir():
        print(f"reely studio: no folder {videos}", file=sys.stderr)
        return 2
    studio = Studio(videos=videos)
    try:
        server, url = serve(studio, a.host, a.port)
    except OSError as e:
        print(f"reely studio: cannot listen on {a.host}:{a.port} — {e.strerror or e} (another studio running? try --port {a.port + 1})", file=sys.stderr)
        return 2
    print(f"reely studio  {url}   scene files in {studio.videos} — Ctrl-C to stop", flush=True)
    if a.open:
        import webbrowser
        webbrowser.open(url)
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        pass
    server.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
