#!/usr/bin/env python3
"""
series.py — `reely series`: a run of videos that share a cast, a set, a light, a look and an opening (a bible).

    reely series new kitchen --title "Kitchen Science" --style flat --palette citrus --music "mood=playful key=G tempo=112"
    reely series new lab --title "Lab Notes" --style realistic --set lab --light lab --cast host=woman:tone=medium,hair=bob
    reely series show kitchen                     the bible, and its episodes
    reely series list                             every series in series/
    reely series episode kitchen --topic "Why does bread rise?"      the next episode: videos/kitchen-02.scene.js

The bible is series/<name>.json (`reely-series/1`):

    { "format": "reely-series/1", "name": "kitchen", "title": "Kitchen Science",
      "meta":  { "style": "flat", "palette": "citrus", "bg": "#10131f", "ui": "#ffffff", "fonts": "default",
                 "music": "mood=playful key=G tempo=112 arp=on sub=on", "deliver": "whatsapp", "aspect": "9:16" },
      "cast":  { "host": { "object": "woman", "options": { "tone": "medium", "hair": "bob" } } },   (realistic)
      "set": "room", "light": "window",                                                             (realistic)
      "actor": { "scale": 0.6, "y": 1390 },                                                         (2D: the style's host)
      "templates": { "opening": { "bg": "day", "title": "Kitchen *Science*", "say": "…", "block": { … } } },
      "video": { "tension": "rise-break-release" },
      "scenes": 8,
      "episodes": [ { "n": 1, "topic": "…", "file": "videos/kitchen-01.scene.js" } ] }

A scene file joins with //@series kitchen: build.py lays the bible's `meta` under the file's own //@ keys (the file wins),
and modules/series.js lays the rest under its scenes — `{ series: 'opening' }` is the opening template, a realistic shot's
subject 'host' is the cast member, a shot without a set or light takes the bible's. `episode` scaffolds the next video
(numbered after the bible's episodes) from the director's concept for the topic (tools/concepts.py: its arc, its rewind
moment) with the opening first, and records it in the bible. Deterministic; no network.
"""
import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools import _rhythm  # noqa: E402

HELP = "series: a bible (cast, set, light, look, music, an opening) in series/<name>.json under //@series <name> — new | show | list | episode <name> --topic"

FORMAT = "reely-series/1"
DIR = ROOT / "series"
META_KEYS = ("style", "palette", "bg", "ui", "fonts", "music", "deliver", "aspect", "texture", "motion", "loudness")
TOP_KEYS = ("format", "name", "title", "about", "meta", "cast", "set", "light", "actor", "templates", "video", "scenes", "episodes")
NAME = re.compile(r"^[a-z0-9][a-z0-9-]{0,40}$")


class SeriesError(Exception):
    pass


def path_of(name, root=None):
    return Path(root or DIR) / f"{name}.json"


def names(root=None):
    d = Path(root or DIR)
    return sorted(p.stem for p in d.glob("*.json")) if d.is_dir() else []


def check(b, name="?"):
    """Every problem of a bible as one line each (empty: it is fine). Pure."""
    out = []
    if not isinstance(b, dict):
        return [f"series/{name}.json must be a JSON object"]
    if b.get("format") != FORMAT:
        out.append(f"series/{name}.json: format must be {FORMAT!r} (got {b.get('format')!r})")
    for k in b:
        if k not in TOP_KEYS:
            out.append(f"series/{name}.json: unknown key {k!r} (keys: {', '.join(TOP_KEYS)})")
    meta = b.get("meta", {})
    if not isinstance(meta, dict):
        out.append(f"series/{name}.json: meta must be an object of //@ keys ({', '.join(META_KEYS)})")
        meta = {}
    for k, v in meta.items():
        if k not in META_KEYS:
            out.append(f"series/{name}.json: meta.{k} is not a key a series sets (have: {', '.join(META_KEYS)})")
        elif not isinstance(v, (str, int, float)) or isinstance(v, bool):
            out.append(f"series/{name}.json: meta.{k} must be the //@{k} value as text")
    for k in ("cast", "templates", "actor", "video"):
        if k in b and not isinstance(b[k], dict):
            out.append(f"series/{name}.json: {k} must be an object")
    for who, m in (b.get("cast") or {}).items() if isinstance(b.get("cast"), dict) else []:
        if not isinstance(m, dict) or not isinstance(m.get("object"), str):
            out.append(f"series/{name}.json: cast.{who} must be {{ \"object\": \"woman\", \"options\": {{ … }} }}")
    for t, v in (b.get("templates") or {}).items() if isinstance(b.get("templates"), dict) else []:
        if not isinstance(v, dict):
            out.append(f"series/{name}.json: templates.{t} must be a scene object")
    if "scenes" in b and not (isinstance(b["scenes"], int) and 2 <= b["scenes"] <= 20):
        out.append(f"series/{name}.json: scenes (an episode's scene count) must be 2…20")
    if not isinstance(b.get("episodes", []), list):
        out.append(f"series/{name}.json: episodes must be a list")
    return out


def load(name, root=None):
    """The bible of series `name` → dict. SeriesError with one line when it is missing or broken."""
    p = path_of(name, root)
    if not NAME.match(str(name)):
        raise SeriesError(f"//@series {name!r}: a series name is lower-case letters, digits and dashes")
    if not p.is_file():
        have = names(root)
        raise SeriesError(f"//@series {name}: no series/{name}.json (have: {', '.join(have) or 'none'}) — `reely series new {name}` writes one")
    try:
        b = json.loads(p.read_text(encoding="utf-8"))
    except ValueError as e:
        raise SeriesError(f"series/{name}.json is not JSON ({e})")
    probs = check(b, name)
    if probs:
        raise SeriesError("; ".join(probs))
    return b


def problems(name, root=None):
    """build.py: [] when //@series <name> can be read, else its one line."""
    try:
        load(name, root)
        return []
    except SeriesError as e:
        return [str(e)]


def meta_under(meta, root=None):
    """A scene file's //@ meta with its series' meta laid under it (the file's own keys win). Missing bible: as it is."""
    name = meta.get("series")
    if not name:
        return meta
    try:
        b = load(name, root)
    except SeriesError:
        return meta
    out = {k: str(v) for k, v in (b.get("meta") or {}).items() if k in META_KEYS}
    out.update(meta)
    return out


def page_part(name, root=None):
    """What modules/series.js reads (window.__SERIES__): the bible less its meta and its episode list. None when unreadable."""
    try:
        b = load(name, root)
    except SeriesError:
        return None
    return {k: b[k] for k in ("name", "cast", "set", "light", "actor", "templates", "video") if k in b} | {"name": b.get("name") or name}


# ── new ────────────────────────────────────────────────────────────────────
def parse_cast(items):
    """['host=woman:tone=medium,hair=bob', 'guest=man'] → {host: {object, options}}. ValueError on a bad one."""
    out = {}
    for it in items or []:
        who, _, rest = str(it).partition("=")
        obj, _, opts = rest.partition(":")
        if not who or not obj:
            raise ValueError(f"--cast {it!r}: write name=object[:key=value,key=value] (e.g. host=woman:tone=medium,hair=bob)")
        o = {}
        for kv in filter(None, opts.split(",")):
            k, _, v = kv.partition("=")
            if not k or not v:
                raise ValueError(f"--cast {it!r}: an option is key=value")
            o[k] = float(v) if re.fullmatch(r"-?\d+(\.\d+)?", v) else v
        out[who] = {"object": obj, **({"options": o} if o else {})}
    return out


def new_bible(name, title, style="flat", palette=None, music=None, set_=None, light=None, cast=None, aspect=None, deliver=None, scenes=8):
    """A fresh bible (dict). Pure."""
    meta = {"style": style, "bg": "#10131f", "ui": "#ffffff", "fonts": "default", "music": music or "mood=wonder key=D tempo=96 arp=on sub=on"}
    if palette:
        meta["palette"] = palette
    if aspect:
        meta["aspect"] = aspect
    if deliver:
        meta["deliver"] = deliver
    t = title or name.replace("-", " ").title()
    opening = {"bg": "day", "title": {"text": t, "at": 0}, "say": f"This is {t}.", "transition": {"intro": False},
               "block": {"type": "figure", "object": "star", "label": t, "at": 0}}
    if style == "realistic":
        opening.pop("block")
        opening["shot"] = {"subject": next(iter(cast)) if cast else "orb", "camera": {"move": "push-in", "size": "medium"}}
    b = {"format": FORMAT, "name": name, "title": t, "meta": meta}
    if cast:
        b["cast"] = cast
    if set_:
        b["set"] = set_
    if light:
        b["light"] = light
    b["templates"] = {"opening": opening}
    b["scenes"] = scenes
    b["episodes"] = []
    return b


def write(b, root=None):
    p = path_of(b["name"], root)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(b, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    return p


# ── episode ────────────────────────────────────────────────────────────────
def episode_name(b):
    """The next episode's file stem: <series>-NN, after the highest number the bible records."""
    n = max([int(e.get("n") or 0) for e in b.get("episodes", []) if isinstance(e, dict)] + [0]) + 1
    return n, f"{b['name']}-{n:02d}"


def js(v):
    from tools import concepts
    return concepts.js(v)


def scaffold_episode(b, topic, n, stem, concept=None, asked=None):
    """The episode's scene file text: //@series, //@narration, the opening template, a scene per beat, the closing if any. Pure."""
    count = int(b.get("scenes") or 8)
    tpl = b.get("templates") or {}
    real = (b.get("meta") or {}).get("style") == "realistic"
    host = next(iter(b.get("cast") or {}), None)
    blocks = ["{ type: 'figure', object: 'question', label: '<the question>' }", "{ type: 'comparison', left: { object: 'sun', label: '<what we expect>' }, "
              "right: { object: 'moon', label: '<what happens>' } }", "{ type: 'flow', steps: [{ label: '<first>' }, { label: '<then>' }, { label: '<so>' }] }",
              "{ type: 'counter', to: 100, suffix: '%', label: '<the surprising number>' }"]
    turn = concept["turn"] if concept and concept.get("turn") and not concept.get("loop") else max(2, round(count * 0.7))
    scenes = []
    first = 1 if "opening" in tpl else 0
    last = count - (1 if "closing" in tpl else 0)
    if first:
        own = topic[:1].upper() + topic[1:]
        scenes.append(f"      {{ series: 'opening', title: {{ text: {js(own)}, at: 0 }} }},   // the series' opening (series/{b['name']}.json → templates.opening), this episode's title over it")
    budget = _rhythm.spoken(count, 80.0)  # the director's arc as word budgets that fill ~80 s in the neural voice (tools/_rhythm.py)
    for i in range(first, last):
        mark = f"   // the turn — {concept['rewind']['moment']}" if concept and i + 1 == min(turn, last) else ""
        if real:
            show = f"shot: {{ subject: {js(host)}, camera: {{ move: 'push-in', size: 'medium' }} }}" if host else "shot: 'orb, void, studio, drift'"
        else:
            show = f"block: {blocks[(i - first) % len(blocks)]}"
        scenes.append(f"      // {i + 1}. say ≈ {budget[i]} words\n"
                      f"      {{ bg: 'day', title: {js(f'<scene {i + 1} title>')}, say: {js(f'Write the narration for scene {i + 1} here.')}, {show} }},{mark}")
    if "closing" in tpl:
        scenes.append("      { series: 'closing' },")
    video = [f"tension: {js(concept['tension'])},"] if concept and not (b.get("video") or {}).get("tension") else []
    if (bm_style := ((b.get("meta") or {}).get("style") or "")) not in ("realistic", "three3d", "space"):
        video.append("life: 'auto',")  # secondary motion: a settled scene re-frames on its phrases (modules/life.js)
    import build as builder
    bm = b.get("meta") or {}
    # YouTube (build.DEFAULT_DELIVER) unless the bible names a target: a //@deliver in the file would win over the bible's
    dl = [] if bm.get("deliver") else [f"//@deliver {builder.deliver_for(bm.get('aspect'))}"]
    head = [f"//@title {topic[:1].upper() + topic[1:]}", f"//@series {b['name']}", *dl, f"//@narration {stem}.narration.json", "//",
            f"// Episode {n} of “{b.get('title') or b['name']}” — scaffolded by `reely series episode`. The series' bible (series/{b['name']}.json)",
            "// gives the look, the music, the cast and the opening: write what this episode says. Then `reely narrate`, `reely direct`."]
    if concept:
        head += [f"// concept   {concept['angle']}: {concept['label']} (score {concept['score']})",
                 f"// rewind    {concept['rewind']['moment']} — on scene {min(turn, last)}"]
    if asked:
        head += ["// viewers asked:"] + [f"//   · {q}" for q in asked[:8]]
    body = "\n".join("    " + ln for ln in video)
    return "\n".join(head) + f"""
(function () {{
  'use strict';
  Reel.video({{
{body + chr(10) if body else ''}    scenes: [
{chr(10).join(scenes)}
    ],
  }});
}})();
"""


def episode(name, topic, root=None, videos=None, force=False, asked=None, write_file=True, seed=0):
    """Scaffold the next episode of series `name` on `topic` → (path, n, concept). Records it in the bible."""
    from tools import concepts, fingerprint
    b = load(name, root)
    topic = " ".join(str(topic or "").split())
    if not topic:
        raise SeriesError("the topic is empty — give the question the episode answers")
    n, stem = episode_name(b)
    vdir = Path(videos or ROOT / "videos")
    path = vdir / f"{stem}.scene.js"
    if path.exists() and not force:
        raise SeriesError(f"{path} already exists (--force overwrites it)")
    try:
        ledger = fingerprint.load_ledger(None)
    except Exception:  # noqa: BLE001 - no ledger: every choice is new
        ledger = None
    c = concepts.concepts(topic, 1, seed, ledger)[0]
    text = scaffold_episode(b, topic, n, stem, c, asked)
    if write_file:
        vdir.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        try:
            rel = path.resolve().relative_to(ROOT).as_posix()
        except ValueError:
            rel = str(path)
        b.setdefault("episodes", []).append({"n": n, "topic": topic, "file": rel})
        write(b, root)
    return path, n, c, text


# ── the command ────────────────────────────────────────────────────────────
def show(b, say=print):
    m = b.get("meta") or {}
    say(f"series {b['name']} — “{b.get('title', '')}”  ({path_of(b['name']).relative_to(ROOT) if path_of(b['name']).is_relative_to(ROOT) else path_of(b['name'])})")
    say("  look      " + " · ".join(f"{k} {m[k]}" for k in ("style", "palette", "aspect", "deliver") if m.get(k)))
    if m.get("music"):
        say(f"  music     {m['music']}")
    if b.get("cast"):
        say("  cast      " + " · ".join(f"{k} = {v['object']}" + (f" ({', '.join(f'{a}={x}' for a, x in (v.get('options') or {}).items())})" if v.get("options") else "") for k, v in b["cast"].items()))
    if b.get("set") or b.get("light"):
        say(f"  set       {b.get('set', '—')} · light {b.get('light', '—')}")
    say(f"  templates {', '.join(b.get('templates') or {}) or 'none'}   ({{ series: 'opening' }} in a scene)")
    eps = b.get("episodes") or []
    say(f"  episodes  {len(eps)}" + ("" if eps else " — `reely series episode " + b["name"] + " --topic \"…\"` scaffolds the first"))
    for e in eps:
        say(f"    {e.get('n', '?'):>2}. {e.get('topic', '')}  →  {e.get('file', '')}")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely series", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("new", help="write series/<name>.json")
    p.add_argument("name")
    p.add_argument("--title")
    p.add_argument("--style", default="flat")
    p.add_argument("--palette")
    p.add_argument("--music", help="the //@music line, e.g. 'mood=playful key=G tempo=112 arp=on sub=on'")
    p.add_argument("--set", dest="set_", help="realistic: the set every shot is on (room lab street studio snow …)")
    p.add_argument("--light", help="realistic: the light rig (window day golden night …)")
    p.add_argument("--cast", action="append", help="realistic: name=object[:key=value,…] — e.g. host=woman:tone=medium,hair=bob (repeat it)")
    p.add_argument("--aspect", help="9:16 (default), 16:9 or 1:1")
    p.add_argument("--deliver")
    p.add_argument("--scenes", type=int, default=8, help="scenes per episode (default 8)")
    p.add_argument("--force", action="store_true")
    p = sub.add_parser("show", help="the bible and its episodes")
    p.add_argument("name")
    p.add_argument("--json", action="store_true")
    sub.add_parser("list", help="every series")
    p = sub.add_parser("episode", help="scaffold the next episode: videos/<name>-NN.scene.js")
    p.add_argument("name")
    p.add_argument("--topic", required=True)
    p.add_argument("--seed", type=int, default=0, help="another draw of the concept")
    p.add_argument("--force", action="store_true")
    p.add_argument("--dry-run", action="store_true", help="print the file instead of writing it")
    a = ap.parse_args(argv)
    try:
        if a.cmd == "list":
            for n in names():
                b = load(n)
                print(f"  {n:<16} {b.get('title', '')} · {b['meta'].get('style', '?')} · {len(b.get('episodes') or [])} episode(s)")
            if not names():
                print("  no series yet — `reely series new <name> --title \"…\"`")
            return 0
        if a.cmd == "new":
            if not NAME.match(a.name):
                raise SeriesError("a series name is lower-case letters, digits and dashes")
            if path_of(a.name).exists() and not a.force:
                raise SeriesError(f"series/{a.name}.json already exists (--force overwrites it)")
            import build as builder
            if a.style not in builder.style_names() and not a.style.startswith("genome:"):
                raise SeriesError(f"--style {a.style!r} is not a style in styles/ (have: {', '.join(builder.style_names())})")
            if a.aspect:
                from tools import aspect as _aspect
                a.aspect = _aspect.parse(a.aspect)
            try:
                cast = parse_cast(a.cast)
            except ValueError as e:
                raise SeriesError(str(e))
            b = new_bible(a.name, a.title, a.style, a.palette, a.music, a.set_, a.light, cast, a.aspect, a.deliver, a.scenes)
            p = write(b)
            print(f"✓ {p.relative_to(ROOT)} — edit its opening (templates.opening), then `reely series episode {a.name} --topic \"…\"`")
            return 0
        if a.cmd == "show":
            b = load(a.name)
            if a.json:
                print(json.dumps(b, indent=1, ensure_ascii=False))
            else:
                show(b)
            return 0
        if a.cmd == "episode":
            path, n, c, text = episode(a.name, a.topic, force=a.force, write_file=not a.dry_run, seed=a.seed)
            if a.dry_run:
                print(text)
            else:
                print(f"✓ {path.relative_to(ROOT) if path.resolve().is_relative_to(ROOT) else path} — episode {n} of {a.name} ({c['angle']}: {c['label']}); "
                      f"next: write each scene's title / say, then `reely narrate {path.relative_to(ROOT) if path.resolve().is_relative_to(ROOT) else path}`")
            return 0
    except (SeriesError, ValueError) as e:
        print(f"reely series: {e}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
