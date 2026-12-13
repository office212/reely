#!/usr/bin/env python3
"""
variants.py — `reely variants x.scene.js`: the multiverse — one scene file, N meaningful variants, built (and judged).

    reely variants videos/ice.scene.js                        6 variants (--n 6) along every axis that applies
    reely variants videos/ice.scene.js --n 4 --axes style,hook --seed 2
    reely variants videos/ice.scene.js --judge                …each rendered as a proxy and judged: a ranked table
    reely variants videos/ice.scene.js --pick 3               copy variant 3 over the original (a backup is kept)
    reely variants videos/ice.scene.js --judge --pick best    judge, then copy the winner over the original

A variant is the original scene file plus a change along one or two named axes:

    style     another 2D style (or a genome from styles/genomes, as genome:<name>)       //@style
    palette   another palette from palettes.json                                          //@palette
    hook      scene 1's title as a question or a number, its block and title there on frame 0, and
              transition: { intro: false } — the video opens on the composed picture. A realistic video's hook
              also opens closer: scene 1's shot one size nearer (wide → full → medium → close, a person's
              close-up → headshot, portrait → headshot) on a push-in; its 'closer' form keeps the title and changes only the shot
    pace      every scene paced 'tight' (lead 0.15 s, tail 0.1 s); the narration is timed again
    music     another mood and tempo for the generative score (a music file: the mood only)  //@music
    tension   another named tension arc                                                    tension: '<arc>'
    time      //@style realistic only: another time of day — dawn, day, golden or night — on every shot's light rig
              (a sentence shot is read into its object form first: Reel.real.parse)

Files: out/<name>/variants/<name>.v1.scene.js … (each builds to out/<name>.vK/), and out/<name>/variants.latest.json (the
plan, the builds, the judge's numbers). Meta paths (//@narration, //@beats, //@analysis, //@music file=) are rewritten to
point at the original's files: a variant reuses the narration manifest. A pace variant is timed again beside itself —
with --estimate when the manifest has no audio, with espeak-ng when that spoke it, else cut from the same recording.
The scene-level edits are a short prelude that wraps Reel.video (delete it and the file is the original again).
Every variant is built; one that does not build tries the axis's next choice (three tries), and is reported if none does.
Deterministic: the same file, --n, --axes and --seed give the same variants, byte for byte.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HELP = "N variants of one scene file (style palette hook pace music tension), each built; --judge ranks their proxies, --pick K adopts one"

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

FORMAT = "reely-variants/1"
AXES = ("style", "palette", "hook", "pace", "music", "tension", "time")
TIMES = ("dawn", "day", "golden", "night")  # the time-of-day light rigs of the realistic style (its `light` catalog)
NO_VARIANT_STYLES = ("realistic", "three3d", "space")  # 3D / GPU: an hour on a CPU, and a scene file written for them
TEMPO = {"dreamy": (70, 84), "calm": (68, 82), "wonder": (88, 102), "playful": (108, 124), "tense": (118, 134)}
MOODS = ("dreamy", "playful", "tense", "wonder", "calm")
ARCS = ("rise-break-release", "slow-burn", "pulse", "hook-hold", "crescendo", "decay")
QUESTION_WORDS = {"why", "how", "what", "when", "where", "who", "which", "is", "are", "does", "do", "can", "could", "will", "would", "should", "did", "was", "were"}
TRIES = 3


class VariantError(Exception):
    pass


# ══════════════════════════ pure parts (tests/unit/variants_test.py) ═══════
def rng(name, seed):
    """A deterministic generator for a video name and a seed (the concepts' sha256 → xorshift)."""
    from tools import concepts
    return concepts.rng(f"variants|{name}", seed)


def shuffled(r, items):
    out = list(items)
    for i in range(len(out) - 1, 0, -1):
        j = int(r() * (i + 1))
        out[i], out[j] = out[j], out[i]
    return out


def plain(title):
    return re.sub(r"\s+", " ", str(title or "").replace("*", "")).strip()


NUMBER = re.compile(r"(?<![\w.])(\d+(?:[.,]\d+)?)(\s*(?:%|×|°C|°|x\b|times\b|percent\b|million\b|billion\b|thousand\b|degrees\b|km\b|metres\b|meters\b|years\b|seconds\b))?", re.I)


def first_number(texts):
    """The first number said or shown in the video, with its unit when one is glued to it: '38×', '4 °C', '70 percent' → '70%'."""
    for t in texts:
        m = NUMBER.search(str(t or "").replace("*", ""))
        if m:
            unit = (m.group(2) or "").strip()
            unit = {"percent": "%", "x": "×", "times": "×"}.get(unit.lower(), unit)
            return m.group(1) + (unit if unit in ("%", "×", "°", "°C") else (" " + unit if unit else ""))
    return None


def hook_forms(title, numbers, duration):
    """The hook titles a scene-1 title can take: {'question': …, 'number': …} (a form is absent when it would not change it)."""
    t = str(title or "").strip()
    p = plain(t)
    out = {}
    if p and not p.endswith("?"):
        head = p.split(" ")[0].lower()
        if head in QUESTION_WORDS:
            out["question"] = t.rstrip(".!") + "?"
        else:
            out["question"] = "Why " + (t[0].lower() + t[1:] if t[:1].isupper() and not t[1:2].isupper() else t).rstrip(".!") + "?"
    num = first_number(numbers)
    if not num and duration:
        num = f"{int(round(duration))} seconds"
    if num and p and num not in p:
        out["number"] = f"*{num}* — {p[0].lower() + p[1:] if p[:1].isupper() and not p[1:2].isupper() else p}"
    return out


def music_line(line, mood=None, tempo=None):
    """//@music's value with mood= and tempo= replaced (added when missing); every other key kept in place."""
    parts = str(line).split()
    have = {p.split("=", 1)[0] for p in parts if "=" in p}
    for key, val in (("mood", mood), ("tempo", tempo)):
        if val is None:
            continue
        if key in have:
            parts = [f"{key}={val}" if p.startswith(key + "=") else p for p in parts]
        else:
            parts.append(f"{key}={val}")
    return " ".join(parts)


def music_keys(line):
    return dict(p.split("=", 1) for p in str(line).split() if "=" in p)


def applicable(info):
    """The axes this video can vary along (a reason for each one it cannot)."""
    out, why = [], {}
    for ax in AXES:
        if ax == "pace" and not info.get("narrated"):
            why[ax] = "no //@narration manifest to time again"
        elif ax == "hook" and not info.get("scenes"):
            why[ax] = "no scenes"
        elif ax == "style" and info["meta"].get("style") in NO_VARIANT_STYLES:
            why[ax] = f"a {info['meta'].get('style')} video is written for its 3D style"
        elif ax == "time" and info["meta"].get("style") != "realistic":
            why[ax] = "a time of day is a realistic video's light rig (//@style realistic)"
        else:
            out.append(ax)
    return out, why


def pools(info, cat):
    """Every choice of every axis, the original's own left out, in a fixed order."""
    meta = info["meta"]
    mk = music_keys(meta.get("music", ""))
    styles = [s for s in cat["styles"] if s not in NO_VARIANT_STYLES and s != meta.get("style")]
    styles += [f"genome:{g}" for g in cat.get("genomes", []) if f"genome:{g}" != meta.get("style")]
    pal = [p for p in cat["palettes"] if p != meta.get("palette")]
    moods = [m for m in cat.get("moods") or MOODS if m != mk.get("mood")]
    arcs = [a for a in cat.get("arcs") or ARCS if a != "steady" and a != info.get("tension")]
    forms = pool_forms(info)
    times = [t for t in TIMES if t != info.get("light")]
    return {"style": styles, "palette": pal, "hook": sorted(forms), "pace": ["tight"], "music": moods, "tension": arcs, "time": times, "_forms": forms}


def choose(axis, r, pool, info, used, k=0):
    """The value of `axis` for one variant: the k-th try of a seeded draw that avoids what earlier variants used."""
    cand = [v for v in pool if v not in used] or list(pool)
    if not cand:
        return None
    order = shuffled(r, cand)
    v = order[k % len(order)]
    if axis == "hook":
        out = {"form": v, "title": pool_forms(info)[v]}
        if realistic(info):
            out["real"] = True  # the prelude also opens scene 1's shot closer, on a push-in
        return out
    if axis == "music":
        mk = music_keys(info["meta"].get("music", ""))
        lo, hi = TEMPO.get(v, (84, 112))
        tempo = None if ("file" in mk or info.get("gridLocked")) else lo + int(r() * (hi - lo + 1))
        return {"mood": v, "tempo": tempo}
    return v


def realistic(info):
    return (info.get("meta") or {}).get("style") == "realistic"


def pool_forms(info):
    """The hook forms of this video: hook_forms, and for a realistic video 'closer' (the title as written, the shot nearer)."""
    forms = hook_forms(info.get("title", ""), info.get("numbers", ()), info.get("duration"))
    if realistic(info) and info.get("title"):
        forms["closer"] = str(info["title"])
    return forms


# A realistic hook's shot, one size nearer (an unwritten size counts as medium; a person's close-up goes to the headshot,
# a thing's close-up stays: nearer, it would leave the frame).
CLOSER = {"wide": "full", "full": "medium", "medium": "close", "portrait": "headshot"}
PEOPLE = ("man", "woman", "elder", "child")


def combos(axes, n, r):
    """n axis sets: every axis alone first (in a seeded order), then pairs — each variant differs along one or two axes."""
    singles = [(a,) for a in shuffled(r, axes)]
    pairs = shuffled(r, [(a, b) for i, a in enumerate(axes) for b in axes[i + 1:]])
    seq = singles + pairs
    if not seq:
        return []
    out = []
    while len(out) < n:  # more than the singles and pairs: round again (each axis then draws a choice not used yet)
        out += seq[:n - len(out)]
    return [tuple(sorted(c, key=AXES.index)) for c in out]


def plan(info, n=6, axes=None, seed=0, cat=None):
    """
    The variants of a video, as data: [{ id: 'v1', axes: { style: 'pixel' } }, …]. Pure for its inputs: `info` (what the
    scene file says: meta, title of scene 1, numbers, duration, narrated, tension) and `cat` (the names that exist).
    """
    ok, why = applicable(info)
    asked = list(axes) if axes else list(AXES)
    bad = [a for a in asked if a not in AXES]
    if bad:
        raise VariantError(f"unknown axis {', '.join(bad)} — the axes are {', '.join(AXES)}")
    use = [a for a in asked if a in ok]
    P = pools(info, cat)
    use = [a for a in use if P.get(a)]
    if not use:
        raise VariantError("no axis applies to this video" + "".join(f"\n  {a}: {why.get(a, 'nothing to change it to')}" for a in asked))
    r = rng(info.get("name", ""), seed)
    used = {a: [] for a in AXES}
    out, seen = [], []
    for combo in combos(use, n * 4, r):  # a variant equal to an earlier one is skipped (pace has one choice): draw on
        spec = {}
        for a in combo:
            v = choose(a, r, P[a], info, used[a])
            if v is None:
                continue
            spec[a] = v
        if not spec or spec in seen:
            continue
        for a, v in spec.items():
            used[a].append(v["form"] if a == "hook" else v["mood"] if a == "music" else v)
        seen.append(spec)
        out.append({"id": f"v{len(out) + 1}", "axes": spec, "seed": seed})
        if len(out) == n:
            break
    return out


def retry(spec, info, cat, k):
    """The same variant with its axes' k-th other choice (when the first does not build)."""
    P = pools(info, cat)
    r = rng(info.get("name", "") + "|" + spec["id"], spec.get("seed", 0) * 1000 + k)
    out = dict(spec, axes={})
    for a in spec["axes"]:
        out["axes"][a] = choose(a, r, P[a], info, [], k)
    return out


def label(axes):
    """The variant in a few words: 'style pixel · hook question'."""
    def one(a, v):
        if a == "hook":
            return f"hook {v['form']}"
        if a == "music":
            return f"music {v['mood']}" + (f" {v['tempo']} bpm" if v.get("tempo") else "")
        return f"{a} {v}"
    return " · ".join(one(a, v) for a, v in axes.items())


def prelude(axes):
    """The JS that edits the video's definition for the scene-level axes (hook, pace, tension) — '' when none."""
    js = []
    if "hook" in axes:
        t = json.dumps(axes["hook"]["title"], ensure_ascii=False)
        js += [
            "  var s = def.scenes && def.scenes[0];",
            "  if (s && typeof s === 'object') {",
            f"    if (Array.isArray(def.titles)) def.titles[0] = {{ text: {t}, at: 0 }}; else s.title = {{ text: {t}, at: 0 }};",
            "    [].concat(s.block || [], s.blocks || []).forEach(function (b) { if (b && typeof b === 'object') { delete b.land; b.at = 0; } });",
            "    if (s.actor && typeof s.actor === 'object') s.actor.enter = 0;",
            "    s.transition = Object.assign({}, s.transition, { intro: false });",
        ]
        if axes["hook"].get("real"):  # a realistic shot opens nearer, on a push-in (the 3D camera; no 2D camera on it)
            js += [
                "    var sh = s.shot;",
                "    if (typeof sh === 'string' && Reel.real && Reel.real.parse) sh = Reel.real.parse(sh).shot;",
                "    if (sh && typeof sh === 'object') {",
                "      sh = Object.assign({}, sh);",
                "      var cam = typeof sh.camera === 'string' ? { move: sh.camera } : Object.assign({}, sh.camera);",
                f"      var near = {json.dumps(CLOSER)}, size = cam.size == null ? 'medium' : cam.size;",
                f"      var person = [].concat(sh.subject == null ? [] : sh.subject).some(function (x) {{ return {json.dumps(list(PEOPLE))}.indexOf(typeof x === 'string' ? x : x && x.object) >= 0; }});",
                "      if (typeof size === 'string') cam.size = size === 'close' && person ? 'headshot' : near[size] || size;",
                "      cam.move = 'push-in';",
                "      sh.camera = cam;",
                "      s.shot = sh;",
                "    }",
                "  }",
            ]
        else:
            js += [
                "    if (s.camera == null && def.camera == null) s.camera = { move: 'settle', amount: 0.1 };  // the composed frame still moves at once",
                "  }",
            ]
    if "pace" in axes:
        js += ["  (def.scenes || []).forEach(function (s) { if (s && typeof s === 'object') { delete s.lead; delete s.tail; s.pace = 'tight'; } });"]
    if "tension" in axes:
        js += [f"  def.tension = {json.dumps(axes['tension'])};"]
    if "time" in axes:  # every shot lit at another time of day (a sentence is read into its object form first)
        js += ["  (def.scenes || []).forEach(function (s) {",
               "    if (!s || typeof s !== 'object' || s.shot == null) return;",
               "    var sh = s.shot;",
               "    if (typeof sh === 'string') { if (!(Reel.real && Reel.real.parse)) return; sh = Reel.real.parse(sh).shot; }",
               f"    if (sh && typeof sh === 'object' && !Array.isArray(sh)) s.shot = Object.assign({{}}, sh, {{ light: {json.dumps(axes['time'])} }});",
               "  });"]
    if not js:
        return ""
    return "\n".join(["(function () {", "  var video = Reel.video;", "  Reel.video = function (def) {"]
                     + ["  " + x for x in js] + ["    return video(def);", "  };", "})();"]) + "\n"


def set_meta(src, key, value):
    """The scene file with //@key set to value: replaced in place, or added at the end of the meta block."""
    lines = src.split("\n")
    end = 0
    for i, ln in enumerate(lines):
        s = ln.strip()
        if s and not s.startswith("//"):
            break
        if s:
            end = i + 1
        m = re.match(r"^\s*//@(\w+)\b", ln)
        if m and m.group(1).lower() == key.lower():
            lines[i] = f"//@{m.group(1)} {value}"
            return "\n".join(lines)
    lines.insert(end, f"//@{key} {value}")
    return "\n".join(lines)


def meta_end(src):
    """Index (in characters) where the leading comment block ends."""
    pos = 0
    for ln in src.splitlines(keepends=True):
        s = ln.strip()
        if s and not s.startswith("//"):
            break
        pos += len(ln)
    return pos


def rebase(value, src_dir, dest_dir):
    """A meta path written beside the original, as seen from the variant's folder (posix separators)."""
    return Path(os.path.relpath(Path(src_dir) / value, dest_dir)).as_posix()


def render(src, meta, spec, src_dir, dest_dir, original, narration=None):
    """
    The variant's file text: the original with its meta set for the meta-level axes (style, palette, music), its meta
    paths rebased onto `dest_dir`, a header comment and the prelude for the scene-level axes. `narration`: the manifest
    name a pace variant was timed into (beside it), instead of the original's.
    """
    ax = spec["axes"]
    out = src
    for key in ("narration", "analysis", "beats"):
        v = meta.get(key)
        if not v or (key == "beats" and "=" in v):
            continue
        out = set_meta(out, key, narration if key == "narration" and narration else rebase(v, src_dir, dest_dir))
    mk = music_keys(meta.get("music", ""))
    line = meta.get("music", "")
    if "file" in mk:
        line = " ".join(f"file={rebase(mk['file'], src_dir, dest_dir)}" if p.startswith("file=") else p for p in line.split())
    if "music" in ax:
        line = music_line(line, ax["music"]["mood"], ax["music"].get("tempo"))
    if line != meta.get("music", ""):
        out = set_meta(out, "music", line)
    if "style" in ax:
        out = set_meta(out, "style", ax["style"])
    if "palette" in ax:
        out = set_meta(out, "palette", ax["palette"])
    head = (f"// ── reely variants {spec['id']} of {original} (seed {spec.get('seed', 0)}): {label(ax)}\n"
            + ("// the prelude below edits the video's definition; without it the file is the original\n" if prelude(ax) else ""))
    at = meta_end(out)
    return out[:at] + head + prelude(ax) + out[at:]


# ══════════════════════════ the scene file and the build ═══════════════════
def stem_of(scene):
    return re.sub(r"\.scene$", "", Path(scene).stem)


def read_info(scene, cat):
    """What the plan needs to know about a scene file (runs it in Node through build.read_script)."""
    import build as builder
    scene = Path(scene).resolve()
    src = scene.read_text(encoding="utf-8")
    meta = builder.parse_meta(src)
    try:
        script = builder.read_script(scene)
    except builder.BuildError as e:
        raise VariantError(str(e.args[0]))
    manifest = None
    if meta.get("narration"):
        try:
            manifest = json.loads((scene.parent / meta["narration"]).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            manifest = None
    titles = script.get("titles") or []
    title = titles[0] if titles and titles[0] else meta.get("title", "")
    duration = (manifest or {}).get("duration")
    if duration is None and meta.get("durations"):
        try:
            duration = sum(float(x) for x in re.split(r"[,\s]+", meta["durations"].strip()) if x)
        except ValueError:
            duration = None
    tension = re.search(r"\btension:\s*'([\w-]+)'", src)
    lights = re.findall(r"\blight:\s*'(\w+)'|\b(dawn|golden|night|day)\b(?=[^'\n]*')", src)  # the time of day the shots are lit at, most often
    counts = {}
    for a, b in lights:
        if (a or b) in TIMES:
            counts[a or b] = counts.get(a or b, 0) + 1
    return {"name": stem_of(scene), "meta": meta, "src": src, "scenes": len(script.get("say") or titles), "title": title,
            "numbers": [title] + [s or "" for s in (script.get("say") or [])] + list(titles[1:]), "duration": duration,
            "narrated": bool(manifest and meta.get("narration")), "manifest": manifest,
            "gridLocked": bool((manifest or {}).get("grid") or (manifest or {}).get("groove")),
            "tension": tension.group(1) if tension else None,
            "light": max(sorted(counts), key=lambda k: counts[k]) if counts else None}


def catalog():
    from tools import concepts
    cat = concepts.catalog()
    gdir = ROOT / "styles" / "genomes"
    cat["genomes"] = sorted(p.stem for p in gdir.glob("*.json")) if gdir.is_dir() else []
    return {"styles": cat["styles"], "palettes": list(cat["palettes"]), "moods": cat["moods"], "arcs": list(cat["arcs"]), "genomes": cat["genomes"]}


def narrate_args(manifest, scene_dir, work):
    """How a pace variant is timed again: the same voice as the manifest says it was made with."""
    rate = re.search(r"(\d+)\s*wpm", manifest.get("voice", ""))
    args = ["--lead", str(manifest.get("lead", 0.9)), "--tail", str(manifest.get("tail", 0.7))]
    if rate:
        args += ["--rate", rate.group(1)]
    if manifest.get("grid", {}).get("unit"):
        args += ["--grid", manifest["grid"]["unit"]]
    if not manifest.get("audio"):
        return args + ["--estimate"], "estimate"
    voice = manifest.get("voice", "")
    if voice.startswith("espeak"):
        v = voice.split()
        return args + (["--voice", v[1]] if len(v) > 1 else []), "espeak-ng"
    words = [[w, t0, t1] for sc in manifest["scenes"] for w, t0, t1 in sc["words"]]
    wf = Path(work) / "words.json"
    wf.write_text(json.dumps(words), encoding="utf-8")
    return args + ["--audio", str((scene_dir / manifest["audio"]).resolve()), "--words", str(wf)], "the recording, cut again"


def narrate(variant, manifest, scene_dir, say=print):
    with tempfile.TemporaryDirectory(prefix="reely-variants-") as tmp:
        args, how = narrate_args(manifest, scene_dir, tmp)
        r = subprocess.run([sys.executable, str(ROOT / "reely.py"), "narrate", str(variant)] + args, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise VariantError("reely narrate failed: " + ((r.stderr or r.stdout).strip().splitlines() or ["?"])[-1])
    return how


def build_one(path):
    import build as builder
    try:
        return Path(builder.build(path, quiet=True)), []
    except builder.BuildError as e:
        return None, e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]


def write_variant(scene, info, spec, vdir, say=print):
    """Write one variant (timed again for pace) and build it → (path, html or None, problems, how it was narrated)."""
    stem = f"{info['name']}.{spec['id']}"
    path = vdir / f"{stem}.scene.js"
    how = None
    nar = f"{stem}.narration.json" if "pace" in spec["axes"] else None
    text = render(info["src"], info["meta"], spec, scene.parent, vdir, scene.name, nar)
    path.write_text(text, encoding="utf-8")
    if nar:
        try:
            how = narrate(path, info["manifest"], scene.parent, say)
        except VariantError as e:
            return path, None, [str(e)], how
    html, problems = build_one(path)
    return path, html, problems, how


def generate(scene, n=6, axes=None, seed=0, say=print):
    """Plan, write and build the variants → the report (also out/<name>/variants.latest.json)."""
    scene = Path(scene).resolve()
    if not scene.is_file():
        raise VariantError(f"no such file {scene}")
    import build as builder
    html, problems = build_one(scene)
    if not html:
        raise VariantError("the original does not build:\n  " + "\n  ".join(problems))
    cat = catalog()
    info = read_info(scene, cat)
    specs = plan(info, n, axes, seed, cat)
    if len(specs) < n:
        say(f"  ! only {len(specs)} different variant(s) along {', '.join(axes) if axes else 'the axes that apply'} — writing those")
    vdir = ROOT / "out" / info["name"] / "variants"
    if vdir.is_dir():
        for old in vdir.glob(f"{info['name']}.v*"):
            if old.is_file():
                old.unlink()
    vdir.mkdir(parents=True, exist_ok=True)
    out = []
    for spec in specs:
        tried = []
        cur = spec
        for k in range(TRIES):
            path, h, probs, how = write_variant(scene, info, cur, vdir, say)
            if h:
                break
            tried.append({"axes": cur["axes"], "problems": probs[:3]})
            cur = retry(spec, info, cat, k + 1)
        rec = {"id": spec["id"], "file": str(path.relative_to(ROOT)) if path.is_relative_to(ROOT) else str(path), "axes": cur["axes"], "label": label(cur["axes"]),
               "seed": seed, "built": bool(h), "page": str(h) if h else None, "narrated": how, "tried": tried}
        mark = builder.tint(32, "✓") if h else builder.tint(31, "✗")
        say(f"  {mark} {spec['id']}  {rec['label']}" + (f"   (timed again: {how})" if how else "") + (f"   — {len(tried)} other choice(s) did not build" if tried and h else ""))
        if not h:
            for p in tried[-1]["problems"]:
                say(f"      {p}")
        out.append(rec)
    report = {"format": FORMAT, "scene": str(scene.relative_to(ROOT)) if scene.is_relative_to(ROOT) else str(scene), "seed": seed, "n": n,
              "axes": list(axes) if axes else None, "variants": out}
    save(info["name"], report)
    return report


def report_path(name):
    return ROOT / "out" / name / "variants.latest.json"


def save(name, report):
    p = report_path(name)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(report, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    report["path"] = str(p)


# ══════════════════════════ judge, rank, pick ══════════════════════════════
def measure(rep, key):
    m = next((m for m in rep.get("measures", []) if m["id"] == key), None)
    return None if not m else {"value": m.get("value"), "pass": m.get("pass"), "unit": m.get("unit", "")}


def rank(rows):
    """Rows {id, judge: {score, pass}} best first: clears the bar, then the score, then the id (stable)."""
    def key(r):
        j = r.get("judge") or {}
        return (0 if j.get("pass") else 1, -(j.get("score") if j.get("score") is not None else -1), r["id"])
    return sorted(rows, key=key)


def judge_all(report, workers=2, chrome=None, original=True, say=print):
    from tools import judge as J
    rows = []
    scene = ROOT / report["scene"] if not Path(report["scene"]).is_absolute() else Path(report["scene"])
    todo = ([{"id": "v0", "file": str(scene), "label": "the original", "built": True}] if original else []) + report["variants"]
    for v in todo:
        if not v.get("built"):
            continue
        say(f"  judging {v['id']} ({v['label']}) …")
        try:
            rep = J.judge(ROOT / v["file"] if not Path(v["file"]).is_absolute() else v["file"], render=True, workers=workers, chrome=chrome, say=lambda s: None, source="proxy")
            v["judge"] = {"score": rep["score"], "pass": rep["pass"], "failed": rep["failed"], "hook": measure(rep, "hook"), "motion": measure(rep, "motion"),
                          "cost": measure(rep, "cost"), "report": rep.get("path")}
        except J.JudgeError as e:
            v["judge"] = {"score": None, "pass": False, "error": str(e).splitlines()[0]}
        rows.append(v)
    report["original"] = next((r for r in rows if r["id"] == "v0"), None)
    report["ranking"] = [r["id"] for r in rank(rows)]
    return report


def fmt(m):
    if not m or m.get("value") is None:
        return "—"
    v = m["value"]
    v = f"{v:.2f}" if isinstance(v, float) else str(v)
    return ("✓ " if m.get("pass") else "✗ " if m.get("pass") is False else "  ") + v + (m.get("unit") or "")


def table(report, say=print):
    rows = {r["id"]: r for r in ([report["original"]] if report.get("original") else []) + report["variants"]}
    say(f"  {'#':>2}  {'variant':<4}  {'score':>5}  {'bar':<3}  {'hook':<10}  {'motion':<10}  {'cost':<12}  axes")
    for i, vid in enumerate(report.get("ranking", []), 1):
        r = rows[vid]
        j = r.get("judge") or {}
        sc = "—" if j.get("score") is None else f"{j['score']:.0f}"
        say(f"  {i:>2}  {vid:<4}  {sc:>5}  {'✓' if j.get('pass') else '✗':<3}  {fmt(j.get('hook')):<10}  {fmt(j.get('motion')):<10}  {fmt(j.get('cost')):<12}  {r['label']}"
            + (f"   ({j['error']})" if j.get("error") else ""))


def pick(scene, which, report=None, say=print):
    """Copy variant `which` ('3', 'v3' or 'best') over the original; the original (and its narration) go to out/<name>/variants/backup/."""
    import build as builder
    scene = Path(scene).resolve()
    name = stem_of(scene)
    if report is None:
        p = report_path(name)
        if not p.is_file():
            raise VariantError(f"no variants yet — `reely variants {scene.name}` first")
        report = json.loads(p.read_text(encoding="utf-8"))
    vs = {v["id"]: v for v in report["variants"]}
    if which == "best":
        best = [r for r in report.get("ranking", []) if r != "v0"]
        if not best:
            raise VariantError("--pick best needs judged variants (--judge)")
        if report["ranking"][0] == "v0":
            say("  ! the original ranks above every variant — keeping it (pick one by number to override)")
            return None
        which = best[0]
    vid = which if str(which).startswith("v") else f"v{which}"
    v = vs.get(vid)
    if not v or not v.get("built"):
        raise VariantError(f"no built variant {vid} (there are: {', '.join(k for k, x in vs.items() if x.get('built'))})")
    src = scene.read_text(encoding="utf-8")
    meta = builder.parse_meta(src)
    bdir = ROOT / "out" / name / "variants" / "backup"
    bdir.mkdir(parents=True, exist_ok=True)
    saved = [scene]
    shutil.copyfile(scene, bdir / scene.name)
    manifest = None
    if meta.get("narration"):
        mpath = scene.parent / meta["narration"]
        if mpath.is_file():
            manifest = json.loads(mpath.read_text(encoding="utf-8"))
            shutil.copyfile(mpath, bdir / mpath.name)
            saved.append(mpath)
            if manifest.get("audio") and (scene.parent / manifest["audio"]).is_file():
                shutil.copyfile(scene.parent / manifest["audio"], bdir / manifest["audio"])
                saved.append(scene.parent / manifest["audio"])
    spec = {"id": vid, "axes": v["axes"], "seed": v.get("seed", 0)}
    text = render(src, meta, spec, scene.parent, scene.parent, scene.name)
    scene.write_text(text, encoding="utf-8")
    how = None
    if "pace" in v["axes"] and manifest:
        how = narrate(scene, manifest, scene.parent, say)
    html, probs = build_one(scene)
    if not html:
        for f in saved:
            shutil.copyfile(bdir / f.name, f)
        raise VariantError(f"{vid} did not build in place — the original is back:\n  " + "\n  ".join(probs))
    say(f"{builder.tint(32, '✓')} {scene.name} is now {vid}: {v['label']}" + (f" (narration timed again: {how})" if how else ""))
    say(f"  the original: {bdir / scene.name}" + (" (and its narration)" if len(saved) > 1 else ""))
    return vid


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely variants", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scene", help="a scene file")
    ap.add_argument("--n", type=int, default=6, help="how many variants (default 6)")
    ap.add_argument("--axes", help=f"comma-separated, from {','.join(AXES)} (default: every one that applies)")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--judge", action="store_true", help="render each variant (and the original) as a proxy and judge it: a ranked table")
    ap.add_argument("--no-original", action="store_true", help="with --judge: leave the original out of the table")
    ap.add_argument("--pick", help="K (a variant's number) or 'best' (with --judge): copy it over the original, keeping a backup")
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--chrome")
    a = ap.parse_args(argv)
    try:
        import build as builder
        builder.console()
    except Exception:  # noqa: BLE001
        pass
    if a.n < 1 or a.n > 30:
        print("reely variants: --n must be 1–30", file=sys.stderr)
        return 2
    axes = [x.strip() for x in a.axes.split(",") if x.strip()] if a.axes else None
    try:
        if a.pick and not a.judge:
            pick(a.scene, a.pick)  # adopt one of the variants already written (variants.latest.json)
            return 0
        print(f"variants · {a.scene} · n {a.n} · seed {a.seed}" + (f" · axes {','.join(axes)}" if axes else ""))
        rep = generate(a.scene, a.n, axes, a.seed)
        if a.judge:
            judge_all(rep, a.workers, a.chrome, not a.no_original)
            save(stem_of(a.scene), rep)
            table(rep)
        print(f"  → {rep['path']}")
        if a.pick:
            pick(a.scene, a.pick, rep)
    except VariantError as e:
        print(f"reely variants: {e}", file=sys.stderr)
        return 2
    return 0 if all(v["built"] for v in rep["variants"]) else 1


if __name__ == "__main__":
    sys.exit(main())
