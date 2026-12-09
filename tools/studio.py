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

Make my video (tools/_studiomake.py): POST /api/make writes the file from the best concept — varied cards, the choices
of the start page as //@ lines and video keys — and runs ONE pipeline in the background (narrate → build → check → proxy →
perfect → render → encode) with a step, a percent and an ETA, stop, resume and a sentence when a step needs a person.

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
from tools import _studiomake as MK  # noqa: E402

HELP = "the no-code studio: a local web app (http://127.0.0.1:4180) — a topic in, the director's concepts, scenes edited as cards with a preview, narrate / check / judge / render / encode buttons, the delivery file out"

APP = ROOT / "studio"
PORT = 4180
NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")
MOODS_BG = ["day", "warm", "cool", "night", "soft", "vivid"]
TARGETS = ["whatsapp", "tiktok", "reels", "shorts", "youtube"]
ENGINES = ["espeak", "kokoro"]
KINETIC = ["pop", "slam", "type", "wave", "stack", "split"]
OUTPUT = re.compile(r"^[\w.-]+\.(mp4|png|jpg|json|wav|webm)$")
HEADER = "X-Reely-Studio"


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
    for s in styles:
        src = ROOT / "styles" / f"{s['name']}.js"
        m = re.search(r"aspects:\s*\[([^\]]*)\]", src.read_text(encoding="utf-8")) if src.is_file() else None
        s["aspects"] = re.findall(r"'([\d:]+)'", m.group(1)) if m else ["9:16"]
        s["thumb"] = s["name"] in thumb_order()
        s["budgetMs"] = MK.budget_ms(s["name"])
    return {
        "lengths": [{"seconds": k, **v} for k, v in MK.LENGTHS.items()], "aspects": MK.ASPECTS, "cameras": MK.CAMERAS,
        "transitions": [{"name": k, "about": v} for k, v in MK.TRANSITIONS], "sfx": [{"value": k, "about": v} for k, v in MK.SFX],
        "captions": [{"value": k, "about": v} for k, v in MK.CAPTIONS], "voices": voices(),
        "styles": styles,
        "palettes": [{"name": k, "about": v.get("about", ""), "colors": v.get("colors", []), "paper": v.get("paper"), "ink": v.get("ink")} for k, v in palettes.items() if isinstance(v, dict)],
        "moods": cc["moods"], "keys": sorted(builder.NOTES, key=lambda n: "C D E F G A B".split().index(n[0]) * 3 + (1 if n[1:] == "#" else -1 if n[1:] == "b" else 0)),
        "bg": MOODS_BG, "targets": TARGETS, "engines": ENGINES, "kinetic": KINETIC,
        "blocks": blocks,
        "objects": [{"name": o["name"], "about": o.get("about", "")} for o in cat["objects"]],
        "real": {k: [x["name"] if isinstance(x, dict) else x for x in v] for k, v in real.items() if isinstance(v, list)},
        "realAbout": {k: {x["name"]: x.get("about", "") for x in v if isinstance(x, dict)} for k, v in real.items() if isinstance(v, list)},
    }


def thumb_order():
    """The styles on docs/img/styles-library.webp, in the order of its tiles (docs/styles-library.md's table)."""
    if not hasattr(thumb_order, "v"):
        try:
            md = (ROOT / "docs" / "styles-library.md").read_text(encoding="utf-8")
            thumb_order.v = re.findall(r"^\| `([^`]+)` \|", md, re.M) if (ROOT / "docs" / "img" / "styles-library.webp").is_file() else []
        except OSError:
            thumb_order.v = []
    return thumb_order.v


THUMBS = {}


def style_thumb(style):
    """A style's tile of the library sheet (tools/stylediff.py lays it out: 150 × 267, two a style) as PNG bytes, or None."""
    order = thumb_order()
    if style not in order:
        return None
    if style not in THUMBS:
        import io
        from PIL import Image
        i = order.index(style)
        tw, th, cols, pad = 150, 267, 6, 18
        x0, y0 = pad + (i % cols) * (2 * tw + 4 + pad), 70 + (i // cols) * (th + 64)
        with Image.open(ROOT / "docs" / "img" / "styles-library.webp") as im:
            if x0 + tw > im.width or y0 + th > im.height:
                return None
            buf = io.BytesIO()
            im.crop((x0, y0, x0 + tw, y0 + th)).convert("RGB").save(buf, "PNG")
        THUMBS[style] = buf.getvalue()
    return THUMBS[style]


def cli_json(*args):
    """`reely <args> --json` when the command exists → its JSON, else None (a selector the page then hides)."""
    try:
        r = subprocess.run([sys.executable, str(ROOT / "reely.py"), *args, "--json"], cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=30)
        return json.loads(r.stdout) if r.returncode == 0 else None
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return None


def voices():
    """What can speak: the draft voice always, the neural one when its model is installed, presets / genres when the CLI has them."""
    from tools import tts
    import shutil
    try:
        kokoro = bool(tts.installed("kokoro"))
    except Exception:  # noqa: BLE001 - a broken cache folder is "not installed"
        kokoro = False
    names = {"a": "American", "b": "British"}
    return {"kokoro": kokoro, "espeak": bool(shutil.which("espeak-ng") or shutil.which("espeak")), "default": tts.DEFAULT_VOICE,
            "speakers": [{"name": v, "about": f"{names.get(v[0], '')} {'woman' if v[1:2] == 'f' else 'man'}".strip()} for v in tts.VOICES],
            "presets": cli_json("voices", "presets"), "genres": cli_json("music", "list")}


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
        self.after, self.always = None, False  # a function called when it ends well (always: also when it ends with exit 1)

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

    def submit(self, kind, project, argv, label, after=None, always=False):
        with self.cv:
            self.n += 1
            j = Job(f"j{self.n}", kind, project, argv, label)
            j.after, j.always = after, always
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
            if j.after and (code == 0 or (getattr(j, 'always', False) and code == 1 and j.status != 'cancelling')):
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
        self.pipelines = {}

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
                        "scenes": len(scenes) if isinstance(scenes, list) else None, "readOnly": sf.read_only, "modified": p.stat().st_mtime,
                        "palette": sf.meta.get("palette", ""), "poster": bool(self.poster(name)), "delivered": any(self.outdir(name).glob(f"{name}.*.mp4")) if self.outdir(name).is_dir() else False})
        return out

    def poster(self, name):
        """The picture that stands for a video in the project list: its cover, else a card's frame → Path or None."""
        d = self.outdir(name)
        for f in (d / "thumb.png", d / "poster.png", d / "studio" / "scene-1.png", d / "preview.png"):
            if f.is_file():
                return f
        frames = sorted((d / "studio").glob("scene-*.png")) if (d / "studio").is_dir() else []
        return frames[0] if frames else None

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
                    kind = ("delivery" if re.search(r"\.(whatsapp|tiktok|reels|shorts|youtube|[\d.]+MB)\.mp4$", f.name) else "proxy" if f.name.endswith(".proxy.mp4")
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
        if sf.node:
            data["choices"] = MK.read_choices(sf.meta, sf.node.value if isinstance(sf.node.value, dict) else {})
        data["pipeline"] = self.pipeline(name).view() if (name in self.pipelines or self.pipeline_file(name).is_file()) else None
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
            choices = body.get("choices")
            if choices is not None:
                if not isinstance(choices, dict):
                    raise StudioError(400, "choices is an object")
                try:
                    meta, v2 = MK.apply_choices({**sf.meta, **(meta or {})}, video if isinstance(video, dict) else json.loads(json.dumps(sf.data()["video"])), choices,
                                                {x["name"] for x in self.catalog()["styles"]})
                except ValueError as e:
                    raise StudioError(400, str(e))
                video = v2
            repaired = MK.repair_anchors(video) if isinstance(video, dict) else []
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
        out.update({"saved": changed, "retimed": retimed, "problems": problems, "warnings": warnings, "repaired": repaired})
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

    def _concepts(self, topic, seed):
        from tools import concepts as C
        from tools import fingerprint as fpr
        try:
            ledger = fpr.load_ledger(str(self.videos / ".ledger.json")) if (self.videos / ".ledger.json").is_file() else None
        except fpr.LedgerError:
            ledger = None
        return C.concepts(topic, 3, seed, ledger, None, self.catalog_concepts())

    def create(self, body):
        """Write videos/<name>.scene.js from a topic, a concept (pick; default the best) and the choices → the project."""
        got = self.concepts(body)
        name = str(body.get("name") or got["name"]).strip().lower()
        name = re.sub(r"[^a-z0-9_-]+", "-", name).strip("-")
        p = self.path(name, must_exist=False)
        if p.exists():
            raise StudioError(409, f"{p.name} already exists — choose another name")
        pick = int(body.get("pick") or 1)
        cs = self._concepts(got["topic"], got["seed"])
        if not 1 <= pick <= len(cs):
            raise StudioError(400, f"pick a concept from 1 to {len(cs)}")
        choices = body.get("choices") or {}
        lines = body.get("script") or []
        if not isinstance(choices, dict) or not isinstance(lines, (list, str)):
            raise StudioError(400, "choices is an object and script a list of sentences")
        if isinstance(lines, str):
            lines = lines.splitlines()
        lines = [" ".join(str(x).split())[:400] for x in lines if str(x).strip()][:12]
        known = {x["name"]: x for x in self.catalog()["styles"]}
        aspect = choices.get("aspect") or "9:16"
        if not choices.get("style") and aspect not in (known.get(cs[pick - 1]["style"]) or {}).get("aspects", []):  # the director's look cannot draw this frame: the nearest idea's that can
            choices = dict(choices, style=next((c["style"] for c in cs if aspect in (known.get(c["style"]) or {}).get("aspects", [])), "flat"))
        style = choices.get("style") or cs[pick - 1]["style"]
        if style not in known:
            raise StudioError(400, f"there is no style {style!r}")
        if choices.get("palette") not in (None, "", "auto") and choices["palette"] not in {x["name"] for x in self.catalog()["palettes"]}:
            raise StudioError(400, f"there is no palette {choices['palette']!r}")
        if aspect != "9:16" and aspect not in known[style]["aspects"]:
            fits = ", ".join(k for k, v in known.items() if aspect in v["aspects"])
            raise StudioError(400, f"the {style} style draws 9:16 only so far — styles that draw {aspect}: {fits}")
        try:
            text, info = MK.scene_file(got["topic"], cs[pick - 1], name, choices, lines)
        except ValueError as e:
            raise StudioError(400, str(e))
        self.videos.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
        self.retime(name)
        problems, warnings = self.build(name)
        out = self.load(name)
        out.update({"created": True, "problems": problems, "warnings": warnings, "made": info})
        return out

    # ── one pipeline: the whole video in the background ──
    def pipeline_file(self, name):
        return self.outdir(name) / "studio" / "pipeline.json"

    def pipeline(self, name):
        self.path(name)
        with self.lock:
            if name not in self.pipelines:
                self.pipelines[name] = MK.Pipeline(name, lambda step, opts, n=name: self.pipeline_step(n, step, opts), self.jobs, self.pipeline_file(name))
            return self.pipelines[name]

    def pipeline_opts(self, body):
        o = body.get("run") or {}
        if not isinstance(o, dict):
            raise StudioError(400, "run is an object")
        nar = o.get("narration") or "auto"
        if nar not in ("auto", "estimate", "espeak", "kokoro"):
            raise StudioError(400, f"the narration is auto, estimate, espeak or kokoro — got {nar!r}")
        v = self.catalog()["voices"]
        if nar == "auto":
            nar = "kokoro" if v["kokoro"] else "espeak" if v["espeak"] else "estimate"
        if nar == "kokoro" and not v["kokoro"]:
            raise StudioError(400, "the neural voice is not installed on this machine: choose the draft voice, or run `reely voices install kokoro` once")
        voice = str(o.get("voice") or "")
        if voice and not re.fullmatch(r"[\w+-]{1,40}", voice):
            raise StudioError(400, f"a voice is a name such as en-us or af_heart — got {voice!r}")
        until = o.get("until") or "delivery"
        if until not in ("proxy", "delivery"):
            raise StudioError(400, f"the run goes until proxy or delivery — got {until!r}")
        return {"narration": nar, "voice": voice if nar != "estimate" else "", "until": until, "perfect": o.get("perfect", True) is not False}

    def pipeline_info(self, name):
        p = self.path(name)
        sf = SF.SceneFile.parse(p.read_text(encoding="utf-8"))
        n = self.narration(name, sf) if sf.node else {}
        secs = float(n.get("duration") or 0)
        scenes = sf.node.value.get("scenes") if sf.node and isinstance(sf.node.value, dict) else []
        return {"style": sf.meta.get("style", ""), "seconds": round(secs, 2), "frames": int(round(secs * 24)), "scenes": len(scenes or []), "sha": sf.sha}

    def pipeline_step(self, name, step, opts):
        """Start one step of a video's pipeline → a job, (ok, lines, note) for a step done here, or None when there is nothing to do."""
        p = self.path(name)
        pl = self.pipelines[name]
        if step == "narrate":
            n = self.narration(name)
            kind = "estimate" if opts["narration"] == "estimate" else "voice"
            said = f"{opts['narration']}:{opts.get('voice') or ''}"
            if n["fresh"] and n["state"] == kind and (kind == "estimate" or pl.info.get("narrated") == said):
                return True, [], "the narration matches every card: kept"
            o = {"estimate": True} if kind == "estimate" else {"engine": opts["narration"], **({"voice": opts["voice"]} if opts.get("voice") else {})}
            pl.info["narrated"] = said
            return self.jobs.submit("narrate", name, job_argv("narrate", p, o), "Narrate" + (" (timing only)" if kind == "estimate" else f" ({opts['narration']})"))
        if step == "build":
            problems, warnings = self.build(name)
            pl.info.update(self.pipeline_info(name))
            return not problems, problems or warnings[:6]
        kind, o, label = {"check": ("check", {}, "Check"), "proxy": ("render", {"proxy": True}, "Render (proxy)"), "perfect": ("perfect", {}, "Perfect"),
                          "render": ("render", {}, "Render"), "encode": ("encode", {}, "Encode")}[step]
        argv = job_argv(kind, p, o)
        if self.own_out() and step in ("proxy", "render", "encode"):  # a studio with its own out folder: the files land there
            d = self.outdir(name)
            if step == "encode":
                m = re.search(r"^//@deliver[ \t]+(\S+)", Path(p).read_text(encoding="utf-8"), re.M)
                argv += ["--mp4", str(d / f"{name}.mp4"), "--out", str(d / f"{name}.{m.group(1) if m else 'whatsapp'}.mp4")]
            else:
                argv += ["--out", str(d / (f"{name}.proxy.mp4" if step == "proxy" else f"{name}.mp4"))]
        return self.jobs.submit(kind, name, self.reports_out(kind, name, argv), label)

    def own_out(self):
        """True when this studio keeps its files in an out folder of its own (not the repository's out/)."""
        return self.out != (ROOT / "out").resolve()

    def reports_out(self, kind, name, argv):
        """A studio with its own out folder: the check's sheet and layout report, the judge's and perfect's reports land in
        it too, beside the files the studio lists (its judge score, its sheet) → argv."""
        if not self.own_out():
            return argv
        d = self.outdir(name)
        d.mkdir(parents=True, exist_ok=True)
        if kind == "check":
            return argv + ["--out", str(d / "sheet.latest.png")]
        if kind in ("judge", "perfect"):
            return argv + ["--out", str(d)]
        return argv

    def make(self, body):
        """The primary flow: a topic (and choices) in → the scene file → the pipeline started → the project and its pipeline."""
        opts = self.pipeline_opts(body)
        d = self.create(body)
        if d["problems"]:
            raise StudioError(422, "the video the studio wrote does not build: " + "; ".join(d["problems"][:3]), project=d["name"])
        pl = self.pipeline(d["name"])
        pl.start(opts, self.pipeline_info(d["name"]), restart=True)
        d["pipeline"] = pl.view()
        return d

    def pipeline_start(self, name, body):
        """Make (again) an existing video, or resume a run that stopped: { run }, { resume: true }, { skip: ['check'] }."""
        pl = self.pipeline(name)
        if pl.state == "running":
            raise StudioError(409, "this video is being made right now")
        info = self.pipeline_info(name)
        resume = bool(body.get("resume")) and pl.state in ("failed", "needs", "cancelled") and pl.info.get("sha") == info["sha"]
        skip = [x for x in (body.get("skip") or []) if x in ("check", "perfect")] if resume else None
        opts = self.pipeline_opts(body) if body.get("run") or not pl.opts else pl.opts
        pl.start(opts, info, restart=not resume, skip=skip)
        return pl.view()

    def layout(self, body):
        """Another layout for one card's sentence → the scene's picture keys (block, camera, transition, particles)."""
        say = str(body.get("say") or "").strip()
        if not say:
            raise StudioError(400, "write what the narrator says first: the layout is made for the sentence")
        try:
            i, n, variant = int(body.get("index") or 0), int(body.get("count") or 1), int(body.get("variant") or 0)
        except (TypeError, ValueError):
            raise StudioError(400, "index, count and variant are numbers")
        style = str(body.get("style") or "")
        beat = "hook" if i == 0 else "closer" if i == n - 1 else ""
        avoid = [str(x) for x in (body.get("avoid") or []) if isinstance(x, str)][:4]
        sc = MK.layout(MK.with_star(say) if "*" not in say else say, i, n, str(body.get("topic") or ""), beat, variant, bool(body.get("loop")), avoid, style in ("realistic", "three3d", "space"))
        if i == 0 and not body.get("loop"):
            sc["transition"] = {"intro": False}
        return {"scene": sc, "layout": sc.pop("layout")}

    # ── variants: the same video, looking different ──
    def variants_start(self, name, body):
        p = self.path(name)
        try:
            seed = int(body.get("seed") or 0)
        except (TypeError, ValueError):
            raise StudioError(400, "the seed is a number")
        axes = [a for a in (body.get("axes") or ["style", "palette"]) if a in ("style", "palette", "music")] or ["style", "palette"]
        argv = [sys.executable, "-u", str(ROOT / "reely.py"), "variants", str(p), "--n", "3", "--axes", ",".join(axes), "--seed", str(seed)]
        thumbs = self.outdir(name) / "studio"
        thumbs.mkdir(parents=True, exist_ok=True)
        for f in thumbs.glob("variant-*.png"):
            f.unlink()

        def after(job):
            for v in self.variants(name)["variants"]:
                r = subprocess.run(job_argv("preview", v["file"], {"scene": 1}, thumbs / f"variant-{v['k']}.png"), cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=600)
                job.lines.append(f"  frame of variant {v['k']}: {'ok' if r.returncode == 0 else (r.stdout + r.stderr).strip().splitlines()[-1:]}")
            subprocess.run(job_argv("preview", p, {"scene": 1}, thumbs / "variant-0.png"), cwd=str(ROOT), capture_output=True, text=True, timeout=600)
        return self.jobs.submit("variants", name, argv, "Variants", after=after, always=True).view()

    def variants_report(self, name):
        return ROOT / "out" / name / "variants.latest.json"  # tools/variants.py writes under the repository's out/

    def variants(self, name):
        self.path(name)
        d = self.outdir(name)
        try:
            rep = json.loads(self.variants_report(name).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {"variants": [], "seed": None, "original": False}
        out = []
        for v in rep.get("variants", []):
            m = re.fullmatch(r"v(\d+)", str(v.get("id") or ""))
            f = Path(v.get("file") or "")
            f = f if f.is_absolute() else ROOT / f
            if not m or not f.is_file() or v.get("built") is False:
                continue
            k = int(m.group(1))
            out.append({"k": k, "file": str(f), "axes": sorted(v.get("axes") or []), "what": str(v.get("label") or ""), "thumb": (d / "studio" / f"variant-{k}.png").is_file()})
        return {"variants": out, "seed": rep.get("seed"), "original": (d / "studio" / "variant-0.png").is_file()}

    def variants_adopt(self, name, body):
        p = self.path(name)
        ks = {v["k"] for v in self.variants(name)["variants"]}
        try:
            k = int(body.get("pick"))
        except (TypeError, ValueError):
            raise StudioError(400, "pick a variant by its number")
        if k not in ks:
            raise StudioError(400, f"there is no variant {k} (have: {', '.join(map(str, sorted(ks))) or 'none'})")
        rep = json.loads(self.variants_report(name).read_text(encoding="utf-8"))
        argv = [sys.executable, str(ROOT / "reely.py"), "variants", str(p), "--n", str(rep.get("n", 3)), "--seed", str(rep.get("seed", 0)), "--pick", str(k)]
        if rep.get("axes"):
            argv += ["--axes", ",".join(rep["axes"])]
        r = subprocess.run(argv, cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=900)
        if r.returncode != 0:
            raise StudioError(422, "the variant could not be adopted: " + ((r.stdout + r.stderr).strip().splitlines() or ["?"])[-1])
        problems, warnings = self.build(name)
        out = self.load(name)
        out.update({"adopted": k, "problems": problems, "warnings": warnings})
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
        return self.jobs.submit(kind, name, self.reports_out(kind, name, argv), label).view()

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
                m = re.fullmatch(r"/api/thumb/style/([\w:.-]+)\.png", path)
                if m:
                    png = style_thumb(m.group(1))
                    return self.send(200, png, "image/png", {"Cache-Control": "max-age=3600"}) if png else self.error(404, "no picture of this style")
                m = re.fullmatch(r"/api/projects/([\w-]+)/poster\.png", path)
                if m:
                    f = studio.poster(m.group(1)) if studio.path(m.group(1)) else None
                    return self.file(f, "image/png") if f else self.error(404, "no picture yet")
                m = re.fullmatch(r"/api/projects/([\w-]+)/variant/(\d+)\.png", path)
                if m:
                    studio.path(m.group(1))
                    return self.file(studio.outdir(m.group(1)) / "studio" / f"variant-{int(m.group(2))}.png", "image/png")
                m = re.fullmatch(r"/api/projects/([\w-]+)/variants", path)
                if m:
                    return self.send(200, studio.variants(m.group(1)))
                m = re.fullmatch(r"/api/pipeline/([\w-]+)", path)
                if m:
                    return self.send(200, studio.pipeline(m.group(1)).view())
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
                if path == "/api/make":
                    return self.send(200, studio.make(body))
                if path == "/api/layout":
                    return self.send(200, studio.layout(body))
                m = re.fullmatch(r"/api/pipeline/([\w-]+)/(start|cancel)", path)
                if m:
                    if m.group(2) == "start":
                        return self.send(200, studio.pipeline_start(m.group(1), body))
                    pl = studio.pipeline(m.group(1))
                    pl.cancel()
                    return self.send(200, pl.view())
                m = re.fullmatch(r"/api/projects/([\w-]+)/variants", path)
                if m:
                    return self.send(200, studio.variants_start(m.group(1), body))
                m = re.fullmatch(r"/api/projects/([\w-]+)/adopt", path)
                if m:
                    return self.send(200, studio.variants_adopt(m.group(1), body))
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
