#!/usr/bin/env python3
"""
build.py — bundle one scene file into a single self-contained, offline player.

    python build.py videos/seed.scene.js                 ->  out/seed/index.html
    python build.py videos/sky.scene.js --style neon      ->  out/sky-neon/index.html

What it does
  1. reads the //@ meta block of the scene file and validates every key
  2. resolves the style module and its fonts (or the fonts the scene asks for)
  3. base64-embeds the woff2 files, inlines engine + audio + director + style
     (+ Three.js when the style needs it) + the scene into one index.html
  4. loads the result in Node (when available) and checks the structure:
     one title and one scene per //@scenes (default 10), every sound effect
     inside the video's length, every effect and pose actually exists
Anything missing or malformed stops the build with a non-zero exit code.

Format: //@scenes N and //@sceneDuration S set the scene count and the seconds
per scene (default 10 and 8). S may be a decimal or a fraction, so nine scenes
of 70/9 s make a video of exactly 70 s.

Narration-driven timing: //@narration <name>.narration.json points at a narration
manifest (written by `reely narrate`): the audio file, the text of every scene and
the time of every word. Each scene then lasts as long as its sentence, captions come
from the manifest, and events can be anchored to words ('@gravity'). The build
refuses a manifest whose text or audio no longer matches, so a re-record is always
an explicit step. See "Narration manifest" in CLAUDE.md.
"""
import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CORE = ["engine.js", "audio.js", "director.js", "objects.js", "blocks.js"]
REQUIRED = ["title", "bg", "ui", "style", "fonts", "music"]
OPTIONAL = ["seed", "narration", "loop", "autoplay", "outro", "sfx", "scenes", "sceneduration", "palette", "loudness"]
LOUDNESS_RANGE = (-24.0, -9.0)  # //@loudness: the integrated loudness the mix is mastered to (LUFS); default −16
SPELLING = {"sceneduration": "sceneDuration"}  # keys are matched case-insensitively; this is how they are written
SCENES_RANGE, SCENE_SECONDS_RANGE = (3, 40), (2, 60)
MUSIC_KEYS = {"mood", "key", "scale", "tempo", "arp", "sub", "level", "lock", "progression", "file"}
MANIFEST_FORMAT = "reely-narration/1"
STYLE_HELPERS = {"kit", "models"}  # `requires` entries that are shared modules in styles/_<name>.js, not vendored libraries
NOTES = {"C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B"}
HEX = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")
MIME = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".webm": "audio/webm", ".flac": "audio/flac"}


class BuildError(Exception):
    pass


def console():
    """UTF-8 output on every platform — a Windows pipe or log file defaults to a legacy code page."""
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")


def tint(code, text):
    """ANSI colour on terminals that understand it; plain text in logs, pipes and the legacy Windows console."""
    ok = sys.stdout.isatty() and not os.environ.get("NO_COLOR") and (os.name != "nt" or os.environ.get("WT_SESSION") or os.environ.get("TERM"))
    return f"\033[{code}m{text}\033[0m" if ok else text


def die(problems):
    print("\n" + tint(31, "BUILD FAILED"), file=sys.stderr)
    for p in problems if isinstance(problems, list) else [problems]:
        print(f"  ✗ {p}", file=sys.stderr)
    sys.exit(2)


def parse_meta(text):
    """//@key value lines in the leading comment block of a file."""
    meta = {}
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        if not s.startswith("//"):
            break
        m = re.match(r"^//@(\w+)\s*(.*)$", s)
        if m:
            meta[m.group(1).lower()] = m.group(2).strip()
    return meta


def parse_format(meta, problems):
    """//@scenes and //@sceneDuration -> (scene count, seconds per scene as an exact Fraction). Defaults: 10 and 8."""
    n, dur = 10, Fraction(8)
    if meta.get("scenes"):
        lo, hi = SCENES_RANGE
        if meta["scenes"].isdigit() and lo <= int(meta["scenes"]) <= hi:
            n = int(meta["scenes"])
        else:
            problems.append(f"//@scenes must be a whole number from {lo} to {hi} (got {meta['scenes']!r})")
    if meta.get("sceneduration"):
        lo, hi = SCENE_SECONDS_RANGE
        try:
            dur = Fraction(meta["sceneduration"].replace(" ", ""))
            if not lo <= dur <= hi:
                raise ValueError
        except (ValueError, ZeroDivisionError):
            dur = Fraction(8)
            problems.append(f"//@sceneDuration must be {lo}–{hi} seconds, as a number or a fraction like 70/9 (got {meta['sceneduration']!r})")
    return n, dur


MOOD_NAMES = ("day", "warm", "cool", "night", "soft", "vivid")


def luma(hex_colour):
    h = hex_colour.lstrip("#")
    h = "".join(c * 2 for c in h) if len(h) == 3 else h
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def parse_palette(text, problems):
    """
    //@palette ocean                         a named palette from palettes.json
    //@palette ocean accent=#ff0066          …with single values replaced
    //@palette paper=#fff8ec ink=#1d1b2f accent=#e4572e colors=#e4572e,#3d7d86,#e3a72f,#6a8d73,#354f60,#b56576
    Optional mood backgrounds, top and bottom:  day=#cfe8ef,#f4fbff  (day warm cool night soft vivid).
    Returns { name, paper, ink, accent, colors[, moods] } or None.
    """
    text = (text or "").strip()
    if not text:
        return None
    named = json.loads(read(ROOT / "palettes.json", "palette list"))
    head = text.split()[0]
    pal, name = {}, "custom"
    if "=" not in head:
        if head not in named:
            problems.append(f"//@palette: no palette named {head!r} (have: {', '.join(named)}) — or give  paper=… ink=… colors=…")
            return None
        name, pal, text = head, dict(named[head]), text[len(head):]
    over = parse_kv(text)
    if text.strip() and not over:
        problems.append(f"//@palette: cannot read {text.strip()!r} — use key=value pairs such as accent=#ff0066")
    moods = {}
    for k, v in over.items():
        vals = [x.strip() for x in v.split(",") if x.strip()]
        bad = [x for x in vals if not HEX.match(x)]
        if bad:
            problems.append(f"//@palette {k}: {bad[0]!r} is not a hex colour like #1a2b3c")
        elif k in ("paper", "ink", "accent") and len(vals) == 1:
            pal[k] = vals[0]
        elif k == "colors" and 3 <= len(vals) <= 6:
            pal[k] = vals
        elif k in MOOD_NAMES and len(vals) == 2:
            moods[k] = vals
        elif k in ("paper", "ink", "accent"):
            problems.append(f"//@palette {k} takes one colour")
        elif k == "colors":
            problems.append("//@palette colors takes 3 to 6 colours separated by commas")
        elif k in MOOD_NAMES:
            problems.append(f"//@palette {k} takes two colours, top and bottom: {k}=#cfe8ef,#f4fbff")
        else:
            problems.append(f"//@palette: unknown key {k!r} (known: paper, ink, accent, colors, {', '.join(MOOD_NAMES)})")
    missing = [k for k in ("paper", "ink", "colors") if k not in pal]
    if missing:
        problems.append(f"//@palette needs {', '.join(missing)} (or start from a named palette: {', '.join(named)})")
        return None
    if all(HEX.match(pal[k]) for k in ("paper", "ink")) and luma(pal["paper"]) <= luma(pal["ink"]):
        problems.append("//@palette: paper must be lighter than ink — dark styles build their own dark grounds from ink")
    out = {"name": name if not over else (name + "+" if name != "custom" else name), "paper": pal["paper"], "ink": pal["ink"],
           "accent": pal.get("accent", pal["colors"][0]), "colors": list(pal["colors"])}
    if moods or pal.get("moods"):
        out["moods"] = {**pal.get("moods", {}), **moods}
    return out


def parse_kv(s):
    """'mood=wonder key=D display=Caveat Brush' -> dict (values may contain spaces)."""
    return {k: v.strip() for k, v in re.findall(r"(\w+)=(.+?)(?=\s+\w+=|$)", s or "")}


def js_safe(src):
    """Make any script safe to inline inside <script>…</script>."""
    return src.replace("</script", "<\\/script").replace("<!--", "<\\!--")


def style_names():
    """Every style module in styles/ (files starting with _ are shared helpers, not styles)."""
    return sorted(p.stem for p in (ROOT / "styles").glob("*.js") if not p.stem.startswith("_"))


def read(path, what):
    if not path.is_file():
        raise BuildError(f"missing {what}: {path.relative_to(ROOT) if path.is_relative_to(ROOT) else path}")
    return path.read_text(encoding="utf-8")


NODE_PROBE = r"""
const vm = require('vm'), fs = require('fs'), path = require('path');
const args = process.argv.slice(-3), files = JSON.parse(args[0]), styleId = args[1], format = JSON.parse(args[2]);   // `node -e` passes no script path
const noop = () => {};
const box = { console: { log: noop, warn: noop, error: noop, info: noop }, performance: { now: () => 0 }, setTimeout: noop, clearTimeout: noop,
  setInterval: noop, clearInterval: noop, requestAnimationFrame: noop, addEventListener: noop, location: { search: '', hash: '' }, navigator: { userAgent: 'node' } };
box.window = box.self = box.globalThis = box;
box.__VIDEO_META__ = format;   // the engine and the director size themselves from //@scenes and //@sceneDuration
vm.createContext(box);
const out = { errors: [] };
for (const f of files) {
  try { vm.runInContext(fs.readFileSync(f, 'utf8'), box, { filename: f }); }
  catch (e) { out.errors.push(path.basename(f) + ': ' + e.message + ' (' + String(e.stack || '').split('\n').slice(1, 2).join('').trim() + ')'); }
}
const R = box.Reel || {}, st = (R.styles || {})[styleId], v = R._video, A = R.audio || {};
if (st) {
  const names = [];
  const walk = x => { if (!x) return; if (typeof x === 'string') names.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (typeof x === 'object' && x.fx) names.push(x.fx); };
  for (const k of ['signature', 'transition', 'title', 'accent']) walk(st.sfxPalette && st.sfxPalette[k]);
  out.style = { id: st.id, fonts: st.fonts, requires: st.requires || [], gpu: !!st.gpu, poses: Object.keys(st.character.poses), sfx: names, transition: st.transition && st.transition.type, mood: st.sfxPalette && st.sfxPalette.mood };
}
if (v) {
  const poses = [], trans = [];
  (v.scenes || []).forEach(s => { if (!s || typeof s !== 'object') return; const p = s.actor && s.actor.pose; if (typeof p === 'string') poses.push(p); else if (Array.isArray(p)) p.forEach(q => poses.push(q[1])); if (s.transition && s.transition.type) trans.push(s.transition.type); });
  const when = e => { try { const t = R.anchors.sfxTime(e); return isFinite(t) ? t : null; } catch (err) { return null; } };   // null: the anchor audit below says why
  out.video = { titles: Array.isArray(v.titles) ? v.titles.length : -1, scenes: Array.isArray(v.scenes) ? v.scenes.length : -1,
    sceneTypes: (v.scenes || []).map(s => typeof s === 'function' ? 'ok' : s && typeof s === 'object' && (typeof s.draw === 'function' || s.actor || s.stage || s.shot || Array.isArray(s.blocks)) ? 'ok' : 'bad'),
    sfx: (v.sfx || []).map(e => ({ t: e && when(e), fx: e && e.fx })), captions: (v.captions || []).length, poses, trans,
    say: (v.scenes || []).map(s => s && typeof s === 'object' && s.say != null ? String(s.say) : null),
    blocks: (R.blocks ? R.blocks.validate(v) : []).concat(st && typeof st.validate === 'function' ? st.validate(v) : []),
    music: v.music || null, beats: Array.isArray(v.beats) ? v.beats.length : null };
  // every time written anywhere in the video — any key, the video level, anchor literals in draw() code — resolves now
  out.video.blocks = R.anchors.audit(v, out.video.blocks);
}
out.audio = { fx: Object.keys(A.FX || {}), moods: Object.keys(A.MOODS || {}), scales: Object.keys(A.SCALES || {}), stingers: Object.keys(A.STINGERS || {}) };
out.transitions = Object.keys(R.transitions || {});
try { out.director = R.director ? R.director.plan('probe', v && v.beats, {}).length : 0; } catch (e) { out.errors.push('director.plan: ' + e.message); }
process.stdout.write(JSON.stringify(out));
"""


def node_probe(files, style_id, fmt):
    node = shutil.which("node")
    if not node:
        return None
    r = subprocess.run([node, "-e", NODE_PROBE, json.dumps([str(f) for f in files]), style_id, json.dumps(fmt)], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
    if r.returncode != 0:
        raise BuildError("node validation crashed:\n" + (r.stderr.strip() or r.stdout.strip()))
    return json.loads(r.stdout)


SCRIPT_PROBE = r"""
const vm = require('vm'), fs = require('fs');
const files = JSON.parse(process.argv[process.argv.length - 1]), noop = () => {};
const box = { console: { log: noop, warn: noop, error: noop, info: noop }, performance: { now: () => 0 }, setTimeout: noop, clearTimeout: noop, setInterval: noop,
  clearInterval: noop, requestAnimationFrame: noop, addEventListener: noop, location: { search: '', hash: '' }, navigator: { userAgent: 'node' } };
box.window = box.self = box.globalThis = box; box.__VIDEO_META__ = {};
vm.createContext(box);
for (const f of files) vm.runInContext(fs.readFileSync(f, 'utf8'), box, { filename: f });
const v = (box.Reel || {})._video || {};
process.stdout.write(JSON.stringify({ titles: (v.titles || []).map(t => (t && t.text) || t || ''), say: (v.scenes || []).map(s => s && typeof s === 'object' && s.say != null ? String(s.say) : null) }));
"""


def read_script(scene_path):
    """The narration script of a scene file: one `say` string (or None) per scene, read by running the file in Node."""
    node = shutil.which("node")
    if not node:
        raise BuildError("node is needed to read the narration script from a scene file")
    files = [str(ROOT / f) for f in CORE] + [str(Path(scene_path).resolve())]
    r = subprocess.run([node, "-e", SCRIPT_PROBE, json.dumps(files)], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60)
    if r.returncode != 0:
        raise BuildError("could not read the scene file:\n" + (r.stderr.strip().splitlines() or ["node failed"])[-1])
    return json.loads(r.stdout)


def tidy(text):
    """Narration text as compared between the scene file and the manifest: whitespace does not count."""
    return " ".join(str(text or "").split())


def load_manifest(path, problems):
    """
    A narration manifest (see CLAUDE.md): returns (manifest, audio path or None). Checks its shape, that the audio file is
    the one it was made from (sha256) and that every scene has sane timings. Problems are appended; None on a fatal one.
    """
    try:
        m = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        problems.append(f"//@narration: cannot read {path.name}: {e}")
        return None, None
    if m.get("format") != MANIFEST_FORMAT or not isinstance(m.get("scenes"), list) or not m["scenes"]:
        problems.append(f"//@narration: {path.name} is not a narration manifest (format {MANIFEST_FORMAT!r} with a scenes list) — write one with `reely narrate`")
        return None, None
    audio = None
    if m.get("audio"):
        audio = (path.parent / m["audio"]).resolve()
        if not audio.is_file():
            problems.append(f"//@narration: the manifest names {m['audio']}, which is missing next to it — restore the file or run `reely narrate` again")
        elif MIME.get(audio.suffix.lower()) is None:
            problems.append(f"//@narration: unsupported audio type {audio.suffix} (use {', '.join(MIME)})")
        elif m.get("audioSha256") and hashlib.sha256(audio.read_bytes()).hexdigest() != m["audioSha256"]:
            problems.append(f"//@narration: {m['audio']} is not the recording {path.name} was timed against (sha256 differs). "
                            f"A new recording needs new word timings — run `reely narrate` again")
    lo, hi = SCENE_SECONDS_RANGE
    t = 0.0
    for i, sc in enumerate(m["scenes"]):
        d = sc.get("duration")
        if not isinstance(d, (int, float)) or not lo <= d <= hi:
            problems.append(f"//@narration: scene {i + 1} lasts {d!r} s — every scene must last {lo}–{hi} s (split or merge its sentence)")
            continue
        for w in sc.get("words") or []:
            if not (isinstance(w, list) and len(w) == 3 and t - 1e-6 <= w[1] <= w[2] <= t + d + 1e-6):
                problems.append(f"//@narration: scene {i + 1} has a word outside its own time window: {w!r}")
                break
        t += d
    return m, audio


def regex_probe(style_src):
    """Fallback when Node is not installed: read fonts/requires straight from the style source."""
    m = re.search(r"fonts\s*:\s*\{\s*display\s*:\s*['\"]([^'\"]+)['\"]\s*,\s*body\s*:\s*['\"]([^'\"]+)['\"]", style_src)
    if not m:
        raise BuildError("style must declare  fonts: { display: '…', body: '…' }")
    req = re.search(r"requires\s*:\s*\[([^\]]*)\]", style_src)
    return {"fonts": {"display": m.group(1), "body": m.group(2)}, "requires": re.findall(r"['\"](\w+)['\"]", req.group(1)) if req else [],
            "gpu": bool(re.search(r"^\s*gpu\s*:\s*true", style_src, re.M))}


def font_css(families, manifest, fonts_dir):
    css, embedded = [], []
    for fam in families:
        faces = manifest.get(fam)
        if not faces:
            raise BuildError(f'font "{fam}" is not in fonts/fonts.json (have: {", ".join(sorted(manifest))})')
        for face in faces:
            f = fonts_dir / face["file"]
            if not f.is_file():
                raise BuildError(f"font file missing: fonts/{face['file']}")
            b64 = base64.b64encode(f.read_bytes()).decode("ascii")
            rng = f"unicode-range:{face['unicodeRange']};" if face.get("unicodeRange") else ""
            css.append(f"@font-face{{font-family:\"{fam}\";font-style:{face.get('style', 'normal')};font-weight:{face['weight']};font-display:block;src:url(data:font/woff2;base64,{b64}) format(\"woff2\");{rng}}}")
            embedded.append(f"{fam} {face['weight']} {face.get('subset', '')}".strip())
    return "\n".join(css), embedded


def build(scene_path, style_override=None, name=None, out_dir=None, validate=True, quiet=False, palette_override=None):
    scene_path = Path(scene_path).resolve()
    problems = []
    scene_src = read(scene_path, "scene file")
    meta = parse_meta(scene_src)
    if style_override:
        meta["style"] = style_override
    if palette_override is not None:
        meta["palette"] = "" if palette_override in ("none", "off") else palette_override

    # ── 1. meta ────────────────────────────────────────────────────────────
    for k in REQUIRED:
        if not meta.get(k):
            problems.append(f"//@{k} is required in {scene_path.name}")
    for k in ("bg", "ui"):
        if meta.get(k) and not HEX.match(meta[k]):
            problems.append(f"//@{k} must be a hex colour like #1a2b3c (got {meta[k]!r})")
    for k in meta:
        if k not in REQUIRED and k not in OPTIONAL:
            problems.append(f"unknown meta key //@{k} (known: {', '.join(SPELLING.get(x, x) for x in REQUIRED + OPTIONAL)})")
    n_scenes, scene_dur = parse_format(meta, problems)
    total = float(n_scenes * scene_dur)
    fmt = {"scenes": n_scenes, "sceneDuration": float(scene_dur)}
    narr = nar_audio = None
    if meta.get("narration", "").lower().endswith(".json"):  # a narration manifest: per-scene durations and word timings
        narr, nar_audio = load_manifest((scene_path.parent / meta["narration"]).resolve(), problems)
        if narr:
            if meta.get("sceneduration"):
                problems.append("//@sceneDuration and a narration manifest cannot both set the timing — remove //@sceneDuration (each scene lasts as long as its sentence)")
            if meta.get("scenes") and n_scenes != len(narr["scenes"]):
                problems.append(f"//@scenes says {n_scenes} but the narration manifest has {len(narr['scenes'])} scenes — run `reely narrate` again")
            n_scenes = len(narr["scenes"])
            durs = [float(sc.get("duration") or 0) for sc in narr["scenes"]]
            total = round(sum(durs), 6)
            fmt = {"scenes": n_scenes, "sceneDurations": durs,
                   "narration": {"scenes": [{"duration": d, "words": sc.get("words") or []} for d, sc in zip(durs, narr["scenes"])]}}
    palette = parse_palette(meta.get("palette"), problems)
    music = parse_kv(meta.get("music", ""))
    if meta.get("music") and not music:
        problems.append("//@music needs key=value pairs, e.g.  mood=wonder key=D tempo=90 arp=on sub=on")
    for k, v in music.items():
        if k not in MUSIC_KEYS:
            problems.append(f"//@music: unknown option {k!r} (known: {', '.join(sorted(MUSIC_KEYS))})")
        if k == "key" and v not in NOTES:
            problems.append(f"//@music key={v!r} is not a note name")
        if k == "file":
            track = (scene_path.parent / v).resolve()
            if not track.is_file():
                problems.append(f"//@music file={v!r} not found next to the scene file")
            elif MIME.get(track.suffix.lower()) is None:
                problems.append(f"//@music file: unsupported audio type {track.suffix} (use {', '.join(MIME)})")
        if k == "tempo" and not (v.replace('.', '', 1).isdigit() and 40 <= float(v) <= 200):
            problems.append(f"//@music tempo={v!r} must be 40–200")
        if k in ("arp", "sub", "lock") and v not in ("on", "off"):
            problems.append(f"//@music {k}={v!r} must be on or off")
    if meta.get("loudness"):
        try:
            lu = float(meta["loudness"].replace("LUFS", "").replace("−", "-").strip())
            if not LOUDNESS_RANGE[0] <= lu <= LOUDNESS_RANGE[1]:
                raise ValueError
            meta["loudness"] = lu
        except ValueError:
            problems.append(f"//@loudness must be a loudness in LUFS from {LOUDNESS_RANGE[0]:g} to {LOUDNESS_RANGE[1]:g}, e.g. -14 (got {meta['loudness']!r})")
    for k in ("loop", "autoplay"):
        if meta.get(k) and meta[k] not in ("on", "off"):
            problems.append(f"//@{k} must be on or off")
    style_id = meta.get("style", "")
    style_path = ROOT / "styles" / f"{style_id}.js"
    if style_id and not style_path.is_file():
        have = ", ".join(style_names())
        problems.append(f'style "{style_id}" not found in styles/ (have: {have})')
    for f in CORE:
        if not (ROOT / f).is_file():
            problems.append(f"missing core module {f}")
    if problems:
        raise BuildError(problems)

    # ── 2. probe the modules (fonts, dependencies, structure) ──────────────
    style_src = read(style_path, "style module")
    needs = regex_probe(style_src)["requires"]
    kit = ROOT / "styles" / "_kit.js" if "kit" in needs else None  # shared painters for the kit-based styles
    helpers = [ROOT / "styles" / f"_{dep}.js" for dep in needs if dep in STYLE_HELPERS and dep != "kit"]  # e.g. the realistic object library
    files = [ROOT / f for f in CORE] + ([kit] if kit else []) + helpers + [style_path, scene_path]
    probe = node_probe(files, style_id, dict(fmt, palette=palette) if palette else fmt) if validate else None
    if probe is None:
        info = regex_probe(style_src)
        if validate and not quiet:
            print("  ! node not found — structural validation skipped (meta, fonts and files were still checked)")
    else:
        if probe["errors"]:
            raise BuildError(["script error — " + e for e in probe["errors"]])
        if not probe.get("style"):
            raise BuildError(f"styles/{style_id}.js did not register a style with id \"{style_id}\"")
        info = probe["style"]
        v = probe.get("video")
        if not v:
            raise BuildError(f"{scene_path.name} never calls Reel.video({{…}})")
        how = "the narration manifest" if narr else "//@scenes" if meta.get("scenes") else "the default; set //@scenes to change it"
        problems.extend(v.get("blocks") or [])
        said = [x for x in v.get("say") or [] if x is not None]
        if said and not narr:
            problems.append("the scenes have narration text (`say`) but there is no narration manifest — run `reely narrate " + scene_path.name
                            + "` and set  //@narration " + re.sub(r"\.scene$", "", scene_path.stem) + ".narration.json")
        if narr and len(v.get("say") or []) == n_scenes:
            for i, (txt, sc) in enumerate(zip(v["say"], narr["scenes"])):
                if tidy(txt) != tidy(sc.get("text")):
                    problems.append(f"scene {i + 1}: the narration text changed since the manifest was written (scene file: {tidy(txt)!r} · manifest: {tidy(sc.get('text'))!r}) "
                                    f"— run `reely narrate {scene_path.name}` to re-record it")
        if v["titles"] != n_scenes:
            problems.append(f"need exactly {n_scenes} titles ({how}), found {v['titles']}")
        if v["scenes"] != n_scenes:
            problems.append(f"need exactly {n_scenes} scenes ({how}), found {v['scenes']}")
        for i, t in enumerate(v["sceneTypes"]):
            if t != "ok":
                problems.append(f"scene {i + 1} must be a function or an object with draw/actor/stage/shot/blocks")
        fx = set(probe["audio"]["fx"])
        for e in v["sfx"]:
            if e["fx"] not in fx:
                problems.append(f"sfx at t={e['t']}: unknown effect {e['fx']!r}")
            if e["t"] is not None and not 0 <= e["t"] < total:  # None: its time could not be read — the anchor audit has said why
                problems.append(f"sfx {e['fx']!r}: time {e['t']!r} is outside 0–{total:g} s")
        for n in info["sfx"]:
            if n not in fx:
                problems.append(f"style sfxPalette names unknown effect {n!r}")
        for p in v["poses"]:
            if p not in info["poses"]:
                problems.append(f"actor pose {p!r} does not exist in style \"{style_id}\" (has: {', '.join(info['poses'])})")
        for t in v["trans"] + ([info["transition"]] if info.get("transition") else []):
            if t not in probe["transitions"]:
                problems.append(f"unknown transition type {t!r} (have: {', '.join(probe['transitions'])})")
        moods = set(probe["audio"]["moods"])
        m = v.get("music") or {}
        for mood in [music.get("mood"), m.get("mood")] + [s.get("mood") for s in (m.get("scenes") or {}).values() if isinstance(s, dict)]:
            if mood and mood not in moods:
                problems.append(f"music mood {mood!r} unknown (have: {', '.join(sorted(moods))})")
        if music.get("scale") and music["scale"] not in probe["audio"]["scales"]:
            problems.append(f"music scale {music['scale']!r} unknown (have: {', '.join(probe['audio']['scales'])})")
        for s in (m.get("stingers") or {}).values():
            if s not in probe["audio"]["stingers"]:
                problems.append(f"music stinger {s!r} unknown (have: {', '.join(probe['audio']['stingers'])})")
        for what in ("scenes", "stingers"):
            for k in (m.get(what) or {}):
                if not (str(k).isdigit() and int(k) < n_scenes):
                    problems.append(f"music.{what}: scene index {k!r} is outside 0–{n_scenes - 1}")
        if v["beats"] not in (None, n_scenes):
            problems.append(f"beats override must list {n_scenes} beats, found {v['beats']}")
        if problems:
            raise BuildError(problems)

    # ── 3. fonts ───────────────────────────────────────────────────────────
    fonts_dir = ROOT / "fonts"
    manifest = json.loads(read(fonts_dir / "fonts.json", "font manifest"))
    fonts = dict(info["fonts"])
    if meta["fonts"].lower() != "default":
        over = parse_kv(meta["fonts"])
        bad = [k for k in over if k not in ("display", "body")]
        if bad or not over:
            raise BuildError("//@fonts must be 'default' or  display=<family> body=<family>")
        fonts.update(over)
    css, embedded = font_css(list(dict.fromkeys([fonts["display"], fonts["body"]])), manifest, fonts_dir)

    # ── 4. assemble ────────────────────────────────────────────────────────
    scripts = []
    for dep in info.get("requires", []):
        if dep in STYLE_HELPERS:
            continue
        vendor = ROOT / "vendor" / f"{dep}.min.js"
        scripts.append((f"vendor/{dep}.min.js", read(vendor, f"vendored dependency for style \"{style_id}\"")))
    for f in CORE:
        scripts.append((f, read(ROOT / f, "core module")))
    if kit:
        scripts.append(("styles/_kit.js", read(kit, "style kit")))
    for h in helpers:
        scripts.append((f"styles/{h.name}", read(h, "style helper")))
    scripts.append((f"styles/{style_id}.js", style_src))
    scripts.append((scene_path.name, scene_src))

    page_meta = {"title": meta["title"], "bg": meta["bg"], "ui": meta["ui"], "style": style_id, "fonts": fonts, "music": music}
    for k in ("seed", "loop", "autoplay", "outro", "sfx", "loudness"):
        if meta.get(k):
            page_meta[k] = meta[k]
    if meta.get("scenes") or meta.get("sceneduration") or narr:  # the player, record.py and sheet.py all read the format from here
        page_meta.update(fmt)
    if palette:
        page_meta["palette"] = palette
    head_js = "window.__VIDEO_META__=" + json.dumps(page_meta, ensure_ascii=False) + ";"
    if music.get("file"):
        track = (scene_path.parent / music["file"]).resolve()
        head_js += "window.__MUSIC__=" + json.dumps(f"data:{MIME[track.suffix.lower()]};base64," + base64.b64encode(track.read_bytes()).decode("ascii")) + ";"
    if narr:
        if nar_audio:
            head_js += "window.__NARRATION__=" + json.dumps(f"data:{MIME[nar_audio.suffix.lower()]};base64," + base64.b64encode(nar_audio.read_bytes()).decode("ascii")) + ";"
    elif meta.get("narration"):
        nar = (scene_path.parent / meta["narration"]).resolve()
        if not nar.is_file():
            raise BuildError(f"//@narration file not found: {nar}")
        mime = MIME.get(nar.suffix.lower())
        if not mime:
            raise BuildError(f"//@narration: unsupported audio type {nar.suffix} (use {', '.join(MIME)})")
        head_js += "window.__NARRATION__=" + json.dumps(f"data:{mime};base64," + base64.b64encode(nar.read_bytes()).decode("ascii")) + ";"

    title = meta["title"].replace("&", "&amp;").replace("<", "&lt;")
    html = "\n".join([
        "<!doctype html>", '<html lang="en">', "<head>", '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
        f"<title>{title}</title>", '<meta name="generator" content="Reel build.py">',
        f"<style>html,body{{margin:0;height:100%;background:{meta['bg']}}}\n{css}</style>",
        "</head>", "<body>", f"<script>{js_safe(head_js)}</script>",
        *[f"<script>/* {n} */\n{js_safe(src)}\n</script>" for n, src in scripts],
        "<script>Reel.boot().catch(function(e){console.error('Reel boot failed: '+(e&&e.message||e))});</script>", "</body>", "</html>", ""])

    name = name or re.sub(r"\.scene$", "", scene_path.stem) + (f"-{style_override}" if style_override else "") + (
        "-" + re.sub(r"[^\w]+", "", palette["name"]) if palette and palette_override else "")
    dest = Path(out_dir or ROOT / "out").resolve() / name
    dest.mkdir(parents=True, exist_ok=True)
    out = dest / "index.html"
    out.write_text(html, encoding="utf-8")
    if not quiet:
        kb = out.stat().st_size / 1024
        print(f"{tint(32, '✓')} {out}  ({kb:,.0f} KB)")
        shape = f"{n_scenes} scenes, {min(durs):.3g}–{max(durs):.3g} s each (narration-timed) = {total:g} s" if narr else f"{n_scenes} scenes × {float(scene_dur):.4g} s = {total:g} s"
        print(f"  {shape} · style {style_id}{' · palette ' + palette['name'] if palette else ''} · fonts {', '.join(embedded)} · {len(scripts)} scripts inlined"
              + (" · narration embedded" if meta.get("narration") and (nar_audio or not narr) else " · narration timings only (no audio)" if narr else "")
              + (" · music file embedded" if music.get("file") else "")
              + (" · validated in node" if probe else ""))
        if style_id == "realistic":
            print("  ! realistic renders lit 3D shots. Without a GPU the player and the QA sheet use the draft tier; `reely render` records at full quality\n"
                  "    on the CPU at two to four seconds per frame, more on a slow CPU (`--gpu` uses a real GPU, `--quality draft` is two to three times faster). `reely preview` shows one frame.")
        elif info.get("gpu"):
            print(f"  ! {style_id} is a GPU style: full quality needs `record.py --gpu` on a machine with a GPU. On a CPU-only machine its 3D stage\n"
                  f"    is drawn in draft quality (half resolution) and frames take longer than in the 2D styles — see \"GPU styles\" in the README.")
    return out


def main():
    ap = argparse.ArgumentParser(description="Bundle a Reel scene file into one offline index.html")
    ap.add_argument("scene", help="path to a *.scene.js file")
    ap.add_argument("--style", help="override //@style (render the same scenes in another style)")
    ap.add_argument("--palette", help="override //@palette: a name from palettes.json, key=value pairs, or 'none' for the style's own colours")
    ap.add_argument("--name", help="output folder name (default: scene file name)")
    ap.add_argument("--out", help="output root (default: ./out)")
    ap.add_argument("--no-validate", action="store_true", help="skip the Node structural check")
    a = ap.parse_args()
    console()
    try:
        build(a.scene, a.style, a.name, a.out, validate=not a.no_validate, palette_override=a.palette)
    except BuildError as e:
        die(e.args[0])


if __name__ == "__main__":
    main()
