#!/usr/bin/env python3
"""
build.py — bundle one scene file into a single self-contained, offline player.

    python build.py videos/seed.scene.js                 ->  out/seed/index.html
    python build.py videos/sky.scene.js --style neon      ->  out/sky-neon/index.html

What it does
  1. reads the //@ meta block of the scene file and validates every key
  2. resolves the style module and its fonts (or the fonts the scene asks for)
  3. base64-embeds the woff2 files, inlines engine + audio + director + objects +
     blocks + every engine module (modules/*.js, alphabetical) + style (+ Three.js
     when the style needs it) + the scene into one index.html
  4. loads the result in Node (when available) and checks the structure:
     one title and one scene per //@scenes (default 10), every sound effect
     inside the video's length, every effect and pose actually exists, and
     whatever the blocks and the engine modules check (Reel.validate)
Anything missing or malformed stops the build with a non-zero exit code.

Format: //@scenes N and //@sceneDuration S set the scene count and the seconds
per scene (default 10 and 8). S may be a decimal or a fraction, so nine scenes
of 70/9 s make a video of exactly 70 s. //@durations 2.75, 4, 3.5, 6 gives every
scene of a video without narration its own length instead.

A scene lasts 1.5–60 s. One under 2.5 s is a short beat: it builds, with a
one-line warning, so that a short scene is always a decision and never an accident.

Narration-driven timing: //@narration <name>.narration.json points at a narration
manifest (written by `reely narrate`): the audio file, the text of every scene and
the time of every word. Each scene then lasts as long as its sentence, captions come
from the manifest, and events can be anchored to words ('@gravity'). The build
refuses a manifest whose text or audio no longer matches, so a re-record is always
an explicit step. See "Narration manifest" in CLAUDE.md.
"""
import argparse
import base64
import difflib
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from fractions import Fraction
from pathlib import Path

from tools import aspect as _aspect  # //@aspect: the frame's size (tools/aspect.py)
from tools import _voice  # the narration's voice measured for lip-sync and stress (modules/kinetic.js)

ROOT = Path(__file__).resolve().parent
CORE = ["engine.js", "audio.js", "director.js", "objects.js", "blocks.js"]
MODULES = ROOT / "modules"  # engine modules: each registers itself with Reel.extend({...}); every one goes into every build, after CORE
REQUIRED = ["title", "bg", "ui", "style", "fonts", "music"]
OPTIONAL = ["seed", "narration", "loop", "autoplay", "outro", "sfx", "scenes", "sceneduration", "durations", "palette", "loudness", "texture", "deliver", "beats", "motion", "analysis", "aspect", "series", "likeness", "voice"]
PAGE_KEYS = ("seed", "loop", "autoplay", "outro", "sfx", "loudness", "texture", "deliver", "beats", "motion", "analysis", "series", "voice")  # optional meta keys the page (and Reel.validate) sees as written
# //@motion classic | style | <style id> is read and checked by modules/motion.js (Reel.validate)
# //@analysis <name>.audio.json: the soundtrack's per-frame analysis (`reely analyze`, tools/analyze.py), read by modules/reactive.js
# //@likeness <name>.likeness.json consent=yes: a person's appearance measured from a photo of them (`reely likeness`, tools/likeness.py)
# planned, not built yet (unknown keys until their modules land): //@fps
# several styles in one build: modules/worlds.js (`worlds`, a scene's `world`) names them through the styles hook; see world_styles
WORLDS_RE = re.compile(r"\bworlds?\s*:")  # a scene file that may name worlds (only then is the extra probe run: other builds stay as they were)
COLORSCRIPT_RE = re.compile(r"\bcolorscript\s*:")  # a scene file with a colour script: the page carries the named palettes (modules/colorscript.js)


def named_palettes():
    """palettes.json as the page carries it for a colour script: name → { paper, ink, accent, colors } (no prose)."""
    named = json.loads(read(ROOT / "palettes.json", "palette list"))
    return {k: {f: v[f] for f in ("paper", "ink", "accent", "colors") if f in v} for k, v in named.items() if isinstance(v, dict)}
THREE_D_STYLES = ("realistic", "three3d")  # 3D stages: never a world (a world change paints a scene twice through a mask)
LOUDNESS_RANGE = (-24.0, -9.0)  # //@loudness: the integrated loudness the mix is mastered to (LUFS); default −16
TEXTURE_MODES = ("static", "live", "off")  # //@texture: the style's texture held still, moving, or not drawn (default: the style's own)
# //@deliver: where the video is going. The size budget in MB (10⁶ bytes) the file must fit, or None where the platform takes
# any file a short video can be and re-encodes it anyway. `<N>MB` sets a budget of one's own. `reely check` projects the
# file size against it and `reely qa` measures the recorded file against it; the delivery encoder itself is a later tool.
DELIVER = {"whatsapp": 16.0, "tiktok": None, "reels": None, "shorts": None, "youtube": None}  # youtube: the 16:9 home (//@aspect 16:9)
DELIVER_MB = (1.0, 4000.0)
# What a NEW scene file is scaffolded for (`reely new`, `reely concepts --scaffold`, `reely topics --scaffold`, `reely series
# episode`, the studio): YouTube — `shorts` for a vertical or square frame, `youtube` for 16:9 (long-form). A file WITHOUT
# //@deliver is still measured against the 16 MB reference (`reely check`, `reely judge`'s cost measure, `reely qa`): the
# judge's cost measure is required, so changing that default would move every existing video's verdict; the scaffolds say
# their target out loud instead.
DEFAULT_DELIVER = "shorts"


def deliver_for(aspect=None):
    """The //@deliver a new scene file is written with: 'youtube' for a 16:9 frame, else 'shorts' (YouTube Shorts)."""
    return "youtube" if str(aspect or "").strip() == "16:9" else DEFAULT_DELIVER
SPELLING = {"sceneduration": "sceneDuration"}  # keys are matched case-insensitively; this is how they are written
SCENES_RANGE, SCENE_SECONDS_RANGE = (3, 40), (1.5, 60)
SHORT_BEAT = 2.5  # a scene shorter than this is a "short beat": it builds, with a warning — a decision, not an accident
LEAD, TAIL = 0.9, 0.45  # narration: seconds of picture before the first / after the last word of a scene (`reely narrate --lead / --tail`);
# the tail was 0.7 until batch 6: 0.7 s of a settled, silent picture before every cut (with the lead, 1.6 s without a word)
# is where a Short bleeds viewers — a manifest keeps the tail it was made with
HOOK_LEAD = 0.3  # scene 1 of a video that is not a loop: its first word by 0.3 s unless it writes `lead` or `pace` (the hook)
PACES = {"beat": None, "tight": (0.15, 0.1)}  # scene key `pace`: None = the narration's own lead and tail; else (lead, tail) in seconds
MUSIC_KEYS = {"mood", "key", "scale", "tempo", "arp", "sub", "level", "lock", "progression", "file", "arrange", "fit", "genre", "energy"}
MANIFEST_FORMAT = "reely-narration/1"
AUDIO_FORMAT = "reely-audio/1"  # //@analysis <name>.audio.json: written by `reely analyze` (tools/analyze.py), read by modules/reactive.js
AUDIO_STREAMS = ("mix", "music", "fx", "voice", "bed")
AUDIO_FEATURES = ("level", "bass", "mid", "high", "onset")
BEATS_FORMAT = "reely-beats/1"  # //@beats <name>.beats.json: written by `reely beats` (tools/beats.py), read by modules/beats.js
BEATS_DECLARED = {"tempo": (20.0, 400.0), "offset": (0.0, 60.0), "meter": (1, 12)}  # //@beats tempo=128 offset=0.05 meter=4: a grid the author declares
FRAME = 1 / 24  # a cut more than one frame off the bar grid is heard as off the beat
STYLE_HELPERS = {"kit", "models", "hair", "skin", "cast", "gltf", "sets", "grammar", "acoustics", "world"}  # `requires` entries that are shared modules in styles/_<name>.js, not vendored libraries
NOTES = {"C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B"}


def music_key(v):
    """//@music key=… → (note, minor) or None: 'D' → ('D', False), 'Am' / 'F#m' / 'Ebm' → (…, True) — a minor key plays the
    mood's scale in its natural-minor form (audio.js); anything else → None."""
    m = re.fullmatch(r"([A-G][#b]?)(m?)", str(v or "").strip())
    return (m.group(1), bool(m.group(2))) if m and m.group(1) in NOTES else None


def key_hint(v):
    """' — did you mean 'Am'?' for the spellings people write for a minor key (A minor, a, Amin, A-), else ''."""
    m = re.fullmatch(r"\s*([A-Ga-g])\s*([#b♯♭]?)\s*[-_ ]?\s*(m|min|minor|-|maj|major|M)?\s*", str(v or ""))
    if not m:
        return ""
    note = m.group(1).upper() + {"♯": "#", "♭": "b"}.get(m.group(2), m.group(2))
    if note not in NOTES:
        return ""
    minor = m.group(3) in ("m", "min", "minor", "-") or (m.group(3) is None and m.group(1).islower())
    return f" — did you mean {note + ('m' if minor else '')!r}?"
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
    if meta.get("series"):  # //@series <name>: the bible's //@ keys (series/<name>.json "meta") under the file's own
        from tools import series as _series
        meta = _series.meta_under(meta)
    return meta


def series_script(meta):
    """
    //@series <name> → ({"name", "code"} — the page script `window.__SERIES__=…;` modules/series.js reads — and the bible
    as JS-ish text for the asset scans (the cast it names), or (None, "") without a series (or with one that cannot be read).
    """
    if not meta.get("series"):
        return None, ""
    from tools import series as _series
    part = _series.page_part(meta["series"])
    if part is None:
        return None, ""
    text = json.dumps(part, ensure_ascii=False, separators=(",", ":"))
    return {"name": f"series/{meta['series']}.json", "code": "window.__SERIES__=" + text + ";"}, re.sub(r'"(\w+)":', r"\1: ", json.dumps(part, ensure_ascii=False))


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


def parse_durations(text, problems):
    """//@durations 2.75, 4, 3.5, 6 -> [seconds per scene] (numbers, or fractions like 70/9); None after saying what is wrong."""
    lo, hi = SCENE_SECONDS_RANGE
    out = []
    for k, x in enumerate([x for x in re.split(r"[,\s]+", text.strip()) if x]):
        try:
            d = float(Fraction(x))
        except (ValueError, ZeroDivisionError):
            problems.append(f"//@durations lists the seconds of every scene, separated by commas, e.g.  2.75, 4, 3.5, 6  (cannot read {x!r})")
            return None
        if not lo <= d <= hi:
            problems.append(f"//@durations: scene {k + 1} would last {d:g} s — a scene must last {lo:g}–{hi:g} s"
                            + (" (merge it into its neighbour, or time the moment inside one scene with `at`)" if d < lo else ""))
        out.append(round(d, 6))
    if not out:
        problems.append("//@durations lists the seconds of every scene, separated by commas, e.g.  2.75, 4, 3.5, 6")
    return out or None


def short_beat_warning(durs):
    """One line about the scenes shorter than SHORT_BEAT seconds (None when there are none): they build, but never unnoticed."""
    short = [(i + 1, d) for i, d in enumerate(durs) if d < SHORT_BEAT - 1e-9]
    if not short:
        return None
    if len(durs) > 1 and len(short) == len(durs) and max(durs) - min(durs) < 1e-9:
        return f"every scene lasts {durs[0]:g} s — intentional short beats? fine — otherwise merge them"
    if len(short) == 1:
        return f"scene {short[0][0]} lasts {short[0][1]:g} s — intentional short beat? fine — otherwise merge it"
    return (f"scenes {', '.join(str(i) for i, _ in short)} last {', '.join(f'{d:g}' for _, d in short)} s"
            " — intentional short beats? fine — otherwise merge them")


def hook_lead(i, said, loop=False):
    """True when scene i's lead is the hook's (HOOK_LEAD at most): scene 1 of a video that is not a loop, writing neither `lead` nor `pace`."""
    said = said or {}
    return i == 0 and not loop and said.get("lead") is None and said.get("pace") is None


def scene_pace(said, lead=LEAD, tail=TAIL, where="scene"):
    """
    The lead and tail a scene asks its narration for: (lead, tail, problems). `said` is what the scene file says —
    { lead, tail, pace }, each optional, or None for a scene that says nothing — and `lead` / `tail` are the narration's
    defaults. `pace` names a pair ('tight' = 0.15 / 0.1, 'beat' = the defaults); seconds written out win over it.
    """
    problems = []
    said = said or {}
    pace = said.get("pace")
    if pace is not None:
        if not isinstance(pace, str) or pace not in PACES:
            problems.append(f"{where}: pace must be {' or '.join(repr(p) for p in PACES)} (got {pace!r}) — or set lead / tail in seconds")
        elif PACES[pace]:
            lead, tail = PACES[pace]
    for key in ("lead", "tail"):
        x = said.get(key)
        if x is None:
            continue
        if isinstance(x, bool) or not isinstance(x, (int, float)) or not 0 <= x <= SCENE_SECONDS_RANGE[1]:
            problems.append(f"{where}: {key} must be seconds, 0 or more (got {x!r}) — the picture before the first word (lead) or after the last (tail)")
        elif key == "lead":
            lead = float(x)
        else:
            tail = float(x)
    return lead, tail, problems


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


def module_files():
    """Every engine module (modules/*.js), alphabetically — the order they are bundled in. The folder is optional."""
    return sorted(MODULES.glob("*.js")) if MODULES.is_dir() else []


def parse_deliver(value):
    """
    //@deliver as data: {"target": 'whatsapp' | 'tiktok' | 'reels' | 'shorts' | '<N>MB', "budgetMB": float or None}.
    Raises ValueError with the one-line problem. The target is normalised ('25 mb' → '25MB'); budgetMB is None for a
    platform without a size limit a short video can reach.
    """
    v = str(value or "").strip()
    if v.lower() in DELIVER:
        return {"target": v.lower(), "budgetMB": DELIVER[v.lower()]}
    m = re.fullmatch(r"(\d+(?:\.\d+)?)\s*MB", v, re.I)
    if m and DELIVER_MB[0] <= float(m.group(1)) <= DELIVER_MB[1]:
        return {"target": f"{float(m.group(1)):g}MB", "budgetMB": float(m.group(1))}
    raise ValueError(f"//@deliver must be {', '.join(DELIVER)} or a size budget such as 16MB ({DELIVER_MB[0]:g}–{DELIVER_MB[1]:g} MB) — got {value!r}")


def read(path, what):
    if not path.is_file():
        raise BuildError(f"missing {what}: {path.relative_to(ROOT) if path.is_relative_to(ROOT) else path}")
    return path.read_text(encoding="utf-8")


# What a scene says about its narration pace — { lead, tail, pace } as written, or null. Shared by both probes below.
PACE_JS = r"""
const paceOf = s => s && typeof s === 'object' && (s.lead != null || s.tail != null || s.pace != null)
  ? { lead: s.lead == null ? null : s.lead, tail: s.tail == null ? null : s.tail, pace: s.pace == null ? null : s.pace } : null;
"""

NODE_PROBE = PACE_JS + r"""
const vm = require('vm'), fs = require('fs'), path = require('path');
const args = process.argv.slice(-4), files = JSON.parse(args[0]), styleId = args[1], format = JSON.parse(args[2]), pageMeta = JSON.parse(args[3]);   // `node -e` passes no script path
let extra = {}; try { extra = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch (e) { /* no stdin: nothing extra */ }
const noop = () => {};
const box = { console: { log: noop, warn: noop, error: noop, info: noop }, performance: { now: () => 0 }, setTimeout: noop, clearTimeout: noop,
  setInterval: noop, clearInterval: noop, requestAnimationFrame: noop, addEventListener: noop, location: { search: '', hash: '' }, navigator: { userAgent: 'node' } };
box.window = box.self = box.globalThis = box;
box.__VIDEO_META__ = format;   // the engine and the director size themselves from //@scenes and //@sceneDuration
box.__PAGE_META__ = pageMeta;  // the page's own //@ keys (music, beats, loop) for the modules that read them before validate runs (modules/beats.js)
if (extra.beats) box.__BEATS__ = extra.beats;   // the beat grid the page embeds (//@beats)
if (extra.file) box.__SCENE_FILE__ = extra.file;   // for the messages: `reely beats <this file>`
if (extra.likeness) box.__LIKENESS__ = extra.likeness;   // //@likeness: the derived parameters the page embeds (styles/_cast.js)
vm.createContext(box);
const out = { errors: [] };
for (const f of files) {
  const name = typeof f === 'string' ? f : f.name;   // { name, code }: a line build.py writes into the page itself (a world's palette)
  try { vm.runInContext(typeof f === 'string' ? fs.readFileSync(f, 'utf8') : f.code, box, { filename: name }); }
  catch (e) { out.errors.push(path.basename(name) + ': ' + e.message + ' (' + String(e.stack || '').split('\n').slice(1, 2).join('').trim() + ')'); }
}
const R = box.Reel || {}, st = (R.styles || {})[styleId], v = R._video, A = R.audio || {};
// living styles: every other style the page registers (a world's), as build.py needs to embed its fonts
out.worlds = Object.keys(R.styles || {}).filter(k => k !== styleId).map(k => { const w = R.styles[k]; return { key: k, id: w.id, fonts: w.fonts, poses: Object.keys((w.character || {}).poses || {}), aspects: Array.isArray(w.aspects) ? w.aspects : ['9:16'] }; });
if (st) {
  const names = [];
  const walk = x => { if (!x) return; if (typeof x === 'string') names.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (typeof x === 'object' && x.fx) names.push(x.fx); };
  for (const k of ['signature', 'transition', 'title', 'accent']) walk(st.sfxPalette && st.sfxPalette[k]);
  out.style = { id: st.id, fonts: st.fonts, requires: st.requires || [], gpu: !!st.gpu, poses: Object.keys(st.character.poses), sfx: names, transition: st.transition && st.transition.type, mood: st.sfxPalette && st.sfxPalette.mood, aspects: Array.isArray(st.aspects) ? st.aspects : ['9:16'] };
}
if (v) {
  const poses = [], trans = [];
  (v.scenes || []).forEach(s => { if (!s || typeof s !== 'object') return; const p = s.actor && s.actor.pose; if (typeof p === 'string') poses.push(p); else if (Array.isArray(p)) p.forEach(q => poses.push(q[1])); if (s.transition && s.transition.type) trans.push(s.transition.type); });
  const when = e => { try { const t = R.anchors.sfxTime(e); return isFinite(t) ? t : null; } catch (err) { return null; } };   // null: the anchor audit below says why
  out.video = { titles: Array.isArray(v.titles) ? v.titles.length : -1, scenes: Array.isArray(v.scenes) ? v.scenes.length : -1,
    // a scene draws something: code, an actor, blocks, a shot — or it is a title card (a title on the style's background: the classic short beat)
    sceneTypes: (v.scenes || []).map((s, i) => typeof s === 'function' ? 'ok' : s && typeof s === 'object' && (typeof s.draw === 'function' || s.actor || s.stage || s.shot || Array.isArray(s.blocks)
      || (Array.isArray(v.titles) && v.titles[i] && String(v.titles[i].text != null ? v.titles[i].text : v.titles[i]).trim())) ? 'ok' : 'bad'),
    sfx: (v.sfx || []).map(e => ({ t: e && when(e), fx: e && e.fx })), captions: (v.captions || []).length, poses, trans,
    say: (v.scenes || []).map(s => s && typeof s === 'object' && s.say != null ? String(s.say) : null), pace: (v.scenes || []).map(paceOf),
    // the blocks' checks and every engine module's (Reel.validate: an extension that throws is one problem line, not a crash)
    blocks: (R.validate ? R.validate(v, { style: st || null, meta: pageMeta }) : R.blocks ? R.blocks.validate(v) : [])
      .concat(st && typeof st.validate === 'function' ? st.validate(v) : [], R.texture && R.texture.validate ? R.texture.validate(v) : []),
    // the style's warnings: findings that do not stop the build (the realistic camera's 180° rule, styles/_grammar.js)
    warnings: (() => { try { return st && typeof st.warnings === 'function' ? st.warnings(v) || [] : []; } catch (e) { return ['style warnings: ' + e.message]; } })(),
    music: v.music || null, beats: Array.isArray(v.beats) ? v.beats.length : null,
    loopNarration: v.loop && typeof v.loop === 'object' && v.loop.narration != null ? v.loop.narration : null,   // tools/across.py
    // the realistic shots' subjects as written (build.py embeds the cast files they need): { object, model, base } or { sentence }
    // (a scene's own shot, and its B-roll inserts' shots: modules/edit.js)
    subjects: (v.scenes || []).flatMap(s => !s || typeof s !== 'object' ? [] : [s.shot].concat((Array.isArray(s.insert) ? s.insert : [s.insert]).map(x => x && typeof x === 'object' ? x.shot : null))).flatMap(sh => {
      if (!sh) return [];
      if (typeof sh === 'string') return [{ sentence: sh }];
      const sub = typeof sh === 'object' ? sh.subject : null, list = Array.isArray(sub) ? sub : sub != null ? [sub] : [];
      return list.map(x => typeof x === 'string' ? { object: x } : x && typeof x === 'object'
        ? { object: typeof x.object === 'string' ? x.object : null, model: x.model ? String(x.model) : null, base: x.options && typeof x.options === 'object' ? (x.options.base || x.options.body || null) : null } : {});
    }) };
  // every time written anywhere in the video — any key, the video level, anchor literals in draw() code — resolves now
  out.video.blocks = R.anchors.audit(v, out.video.blocks);
  // the beat grid's view, after the audit has resolved every anchor (which heads the video uses, the cuts off the bar grid)
  try { out.beatgrid = R.beats && typeof R.beats.report === 'function' ? R.beats.report('bar') : null; } catch (e) { out.errors.push('beat grid: ' + e.message); }
  // tracks whose cycle counts beats (modules/tracks.js reads Reel.beats.at every frame): they move to the beat too
  const beatCycle = c => c && typeof c === 'object' && Object.keys(c).some(k => c[k] && typeof c[k] === 'object' && c[k].beats != null);
  if (out.beatgrid) out.beatgrid.cycles = (Array.isArray(v.tracks) ? v.tracks : []).filter(t => t && typeof t === 'object' && beatCycle(t.cycle)).map(t => String(t.id));
}
// The soundtrack as the page composes it (Reel.audio.init on the same inputs boot hands it), hashed — what an audio
// analysis (`reely analyze`, //@analysis) was measured on. Only when asked: composing costs a few milliseconds.
if (extra.signature && v && A.init) {
  try {
    const crypto = require('crypto'), meta = Object.assign({}, format, pageMeta), N = format.narration && Array.isArray(format.narration.scenes) ? format.narration : null;
    const seed = meta.seed != null ? +meta.seed || R.hashStr(String(meta.seed)) : R.hashStr(String(meta.title || 'reel'));
    const variable = !!(N || Array.isArray(format.sceneDurations));
    const beats = R.director ? R.director.plan(meta.title, v.beats, { seed, scenes: R.SCENES, sceneDuration: R.SCENE_DUR, durations: variable ? R.SCENE_DURS : null })
      : Array.from({ length: R.SCENES }, (_, i) => ({ i, id: 'beat' + i, intensity: 0.5 }));
    const words = R.type.words(v.captions || (v.captions !== false && N ? N.scenes.flatMap(s => s.words || []) : null));
    const video = Object.assign({}, v, { sfx: Array.isArray(v.sfx) ? v.sfx.map(e => (!e || (e.scene == null && e.at == null && typeof e.t === 'number') ? e : Object.assign({}, e, { t: R.anchors.sfxTime(e), scene: null }))) : v.sfx });
    A.init({ meta, style: st || { sfxPalette: {}, transition: {} }, video, beats, duration: R.DURATION, sceneDuration: R.SCENE_DUR, sceneStarts: R.SCENE_STARTS, words, seed, capture: true });
    const S = A.session, hash = b => crypto.createHash('sha256').update(b).digest('hex');
    const canon = (k, x) => typeof x === 'number' ? (isFinite(x) ? Math.round(x * 1e6) / 1e6 : String(x))
      : ArrayBuffer.isView(x) ? 'bytes:' + hash(Buffer.from(x.buffer, x.byteOffset, x.byteLength)) : typeof x === 'function' ? 'fn' : x;
    const what = { events: S.events, mix: S.mix, lanes: S.lanes, mutes: S.mutes, duck: S.duckP, recipes: S.recipes, target: S.target, loop: S.loop,
      tempo: S.tempo, key: S.key, starts: S.starts, duration: S.duration, narrationAt: S.narrationAt, regions: S.regions, music: !!(pageMeta.music && pageMeta.music.file) };
    // foley (modules/foley.js) is heard off the picture in the page: what it hears follows from these (only with foley or spatial)
    if (S.foley) what.foley = { cfg: S.foley.cfg, spatial: S.spatial, style: styleId, picture: [v.scenes, v.tracks, v.camera, v.worlds, v.planes, v.time, v.droste] };
    out.audioSignature = hash(JSON.stringify(what, canon));
  } catch (e) { out.errors.push('audio signature: ' + e.message); }
}
out.audio = { fx: Object.keys(A.FX || {}), moods: Object.keys(A.MOODS || {}), scales: Object.keys(A.SCALES || {}), stingers: Object.keys(A.STINGERS || {}) };
out.transitions = Object.keys(R.transitions || {});
try { out.director = R.director ? R.director.plan('probe', v && v.beats, {}).length : 0; } catch (e) { out.errors.push('director.plan: ' + e.message); }
process.stdout.write(JSON.stringify(out));
"""


def node_probe(files, style_id, fmt, page_meta=None, beats=None, scene_file=None, signature=False, likeness=None):
    node = shutil.which("node")
    if not node:
        return None
    r = subprocess.run([node, "-e", NODE_PROBE, json.dumps([f if isinstance(f, dict) else str(f) for f in files]), style_id, json.dumps(fmt), json.dumps(page_meta or {})],
                       input=json.dumps({"beats": beats, "file": scene_file, "signature": signature, "likeness": likeness}), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
    if r.returncode != 0:
        raise BuildError("node validation crashed:\n" + (r.stderr.strip() or r.stdout.strip()))
    return json.loads(r.stdout)


# The styles a video's worlds name (modules/worlds.js answers through the engine's styles hook: Reel.validate.styles), read
# before the page is put together — build.py must bundle them. Only run for a scene file that mentions worlds.
WORLDS_PROBE = r"""
const vm = require('vm'), fs = require('fs'), a = JSON.parse(fs.readFileSync(0, 'utf8')), noop = () => {};
const box = { console: { log: noop, warn: noop, error: noop, info: noop }, performance: { now: () => 0 }, setTimeout: noop, clearTimeout: noop, setInterval: noop,
  clearInterval: noop, requestAnimationFrame: noop, addEventListener: noop, location: { search: '', hash: '' }, navigator: { userAgent: 'node' } };
box.window = box.self = box.globalThis = box;
box.__VIDEO_META__ = a.format; box.__PAGE_META__ = a.page;
vm.createContext(box);
let failed = null;
for (const f of a.files) { try { vm.runInContext(typeof f === 'string' ? fs.readFileSync(f, 'utf8') : f.code, box, { filename: typeof f === 'string' ? f : f.name }); } catch (e) { failed = e.message; break; } }
const R = box.Reel || {}, problems = [];
const got = !failed && R.validate && R.validate.styles && R._video ? R.validate.styles(R._video, problems) : [];
process.stdout.write(JSON.stringify({ styles: got, problems, failed }));
"""


def world_styles(scene_path, fmt, page, problems):
    """
    The other styles a video's worlds name (modules/worlds.js): [{"key", "style", "palette" (resolved, or None for the style's
    own colours), "instance" (True: the style is loaded once more under `key`, made with that palette), "path"}]. Problems
    (an unknown style, a 3D style, a palette that cannot be read) go into `problems`. A scene file that the probe cannot run
    gives [] here: the main probe says why.
    """
    node = shutil.which("node")
    if not node:
        return []
    ser = series_script(page)[0] if page.get("series") else None
    files = [str(ROOT / f) for f in CORE] + [str(f) for f in module_files()] + ([ser] if ser else []) + [str(Path(scene_path).resolve())]
    r = subprocess.run([node, "-e", WORLDS_PROBE], input=json.dumps({"files": files, "format": fmt, "page": page}), capture_output=True, text=True,
                       encoding="utf-8", errors="replace", timeout=60)
    if r.returncode != 0:
        return []
    got = json.loads(r.stdout)
    out, seen, have = [], set(), style_names()
    for w in got.get("styles") or []:
        sid, key, raw = w.get("style"), w.get("key") or w.get("style"), w.get("palette")
        where = w.get("where") or "worlds"
        if key in seen or (key == page.get("style") and raw is None):
            continue  # the video's own style, as it is: nothing to add
        seen.add(key)
        if sid not in have:
            near = difflib.get_close_matches(str(sid), have, n=1)
            problems.append(f"{where}: style {sid!r} not found in styles/{' — did you mean ' + repr(near[0]) + '?' if near else ''} (have: {', '.join(have)})")
            continue
        path = ROOT / "styles" / f"{sid}.js"
        if sid in THREE_D_STYLES or regex_probe(read(path, "style module"))["gpu"]:
            flat = [x for x in have if x not in THREE_D_STYLES and not regex_probe(read(ROOT / "styles" / f"{x}.js", "style module"))["gpu"]]
            problems.append(f"{where}: style {sid!r} {'is a 3D stage (lit WebGL shots)' if sid in THREE_D_STYLES else 'draws on the GPU (WebGL)'}, and a world change paints a scene twice through a mask — a world must be a 2D style "
                            f"({', '.join(flat)})")
            continue
        pal = None
        if raw is not None and str(raw).strip().lower() not in ("none", "off"):
            sub = []
            pal = parse_palette(str(raw), sub)
            problems.extend(f"{where}: {p.replace('//@palette', 'palette').lstrip(': ')}" for p in sub)
        out.append({"key": key, "style": sid, "palette": pal, "instance": raw is not None, "path": path})
    return out


def world_scripts(worlds):
    """The page scripts of the worlds' styles, in order: a style as it is, or wrapped in Reel.styleInstance(key, palette) … (null)."""
    out = []
    for w in worlds:
        src = read(w["path"], "style module")
        if w["instance"]:
            out.append((f"world:{w['key']}", f"Reel.styleInstance({json.dumps(w['key'])}, {json.dumps(w['palette'])});"))
            out.append((f"styles/{w['style']}.js", src))
            out.append((f"world:{w['key']}:end", "Reel.styleInstance(null);"))
        else:
            out.append((f"styles/{w['style']}.js", src))
    return out


SCRIPT_PROBE = PACE_JS + r"""
const vm = require('vm'), fs = require('fs');
const files = JSON.parse(process.argv[process.argv.length - 1]), noop = () => {};
const box = { console: { log: noop, warn: noop, error: noop, info: noop }, performance: { now: () => 0 }, setTimeout: noop, clearTimeout: noop, setInterval: noop,
  clearInterval: noop, requestAnimationFrame: noop, addEventListener: noop, location: { search: '', hash: '' }, navigator: { userAgent: 'node' } };
box.window = box.self = box.globalThis = box; box.__VIDEO_META__ = {};
vm.createContext(box);
for (const f of files) vm.runInContext(typeof f === 'string' ? fs.readFileSync(f, 'utf8') : f.code, box, { filename: typeof f === 'string' ? f : f.name });
const v = (box.Reel || {})._video || {};
process.stdout.write(JSON.stringify({ titles: (v.titles || []).map(t => (t && t.text) || t || ''), say: (v.scenes || []).map(s => s && typeof s === 'object' && s.say != null ? String(s.say) : null), pace: (v.scenes || []).map(paceOf),
  voice: (v.scenes || []).map(s => s && typeof s === 'object' && (typeof s.voice === 'string' || (s.voice && typeof s.voice === 'object' && !Array.isArray(s.voice))) ? s.voice : null),
  dialog: (v.scenes || []).map(s => s && typeof s === 'object' && Array.isArray(s.dialog) ? s.dialog.map(p => ({ who: p && p.who, text: String((p && p.text) || '') })) : null),
  voices: v.voices && typeof v.voices === 'object' && !Array.isArray(v.voices) ? v.voices : null,
  voicescore: v.voicescore && typeof v.voicescore === 'object' ? { groove: typeof v.voicescore.groove === 'string' ? v.voicescore.groove : null } : null,
  // a loop's narration across the wrap (tools/across.py): loop: { narration } as written
  loopNarration: v.loop && typeof v.loop === 'object' && v.loop.narration != null ? v.loop.narration : null }));
"""


def read_script(scene_path):
    """The narration script of a scene file — one `say` string (or None) per scene, and what each says about its pace — read by running the file in Node."""
    node = shutil.which("node")
    if not node:
        raise BuildError("node is needed to read the narration script from a scene file")
    ser = series_script(parse_meta(read(Path(scene_path), "scene file")))[0]  # //@series: the bible's templates carry says too
    files = [str(ROOT / f) for f in CORE] + [str(f) for f in module_files()] + ([ser] if ser else []) + [str(Path(scene_path).resolve())]  # what the page loads before the scene file (minus the style)
    r = subprocess.run([node, "-e", SCRIPT_PROBE, json.dumps(files)], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60)
    if r.returncode != 0:
        raise BuildError("could not read the scene file:\n" + (r.stderr.strip().splitlines() or ["node failed"])[-1])
    return json.loads(r.stdout)


# The beat grid as modules/beats.js computes it — for the tools that need it before a video can be built (`reely narrate
# --grid` times the scenes the build will read). One scene as long as `horizon`: the grid covers that much music.
GRID_PROBE = r"""
const vm = require('vm'), fs = require('fs'), a = JSON.parse(fs.readFileSync(0, 'utf8')), noop = () => {};
const box = { console: { log: noop, warn: noop, error: noop, info: noop }, performance: { now: () => 0 }, setTimeout: noop, clearTimeout: noop, setInterval: noop,
  clearInterval: noop, requestAnimationFrame: noop, addEventListener: noop, location: { search: '', hash: '' }, navigator: { userAgent: 'node' } };
box.window = box.self = box.globalThis = box;
box.__VIDEO_META__ = a.format; box.__PAGE_META__ = a.page; box.__SCENE_FILE__ = a.file;
if (a.beats) box.__BEATS__ = a.beats;
vm.createContext(box);
for (const f of a.files) vm.runInContext(fs.readFileSync(f, 'utf8'), box, { filename: f });
const R = box.Reel, B = R.beats, g = B && B.grid;
process.stdout.write(JSON.stringify(!B ? { none: 'modules/beats.js is not in this build' } : !g ? { none: B.report().none }
  : { source: g.source, tempo: g.tempo, beat: g.beat, bar: g.bar, meter: g.meter, beats: g.beats, downbeats: g.downbeats, halves: g.halves }));
"""


def music_grid(scene_path, horizon=600.0):
    """
    The beat grid of a scene file's music over `horizon` seconds, computed by modules/beats.js itself: { source, tempo, beat, bar,
    meter, beats, downbeats, halves }. The score plays its tempo as written (lock off: what `reely narrate --grid` records, and
    the build then plays).
    Raises BuildError with the author's remedy when there is none (a music file without //@beats).
    """
    scene_path = Path(scene_path).resolve()
    node = shutil.which("node")
    if not node:
        raise BuildError("node is needed to compute the beat grid")
    meta = parse_meta(read(scene_path, "scene file"))
    music, problems = parse_kv(meta.get("music", "")), []
    if not music.get("file"):
        music["lock"] = "off"
    beats = load_beats(scene_path, meta["beats"], music, problems) if meta.get("beats") else None
    if problems:
        raise BuildError(problems)
    style_id = meta.get("style", "")
    style_path = ROOT / "styles" / f"{style_id}.js"
    needs = regex_probe(read(style_path, "style module"))["requires"]
    files = ([ROOT / f for f in CORE] + module_files() + ([ROOT / "styles" / "_kit.js"] if "kit" in needs else [])
             + [ROOT / "styles" / f"_{d}.js" for d in needs if d in STYLE_HELPERS and d != "kit"] + [style_path, scene_path])
    page = {"title": meta.get("title", ""), "style": style_id, "music": music, **({"beats": meta["beats"]} if meta.get("beats") else {})}
    arg = {"files": [str(f) for f in files], "format": {"scenes": 1, "sceneDuration": float(horizon)}, "page": page, "beats": beats, "file": scene_label(scene_path)}
    r = subprocess.run([node, "-e", GRID_PROBE], input=json.dumps(arg), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60)
    if r.returncode != 0:
        raise BuildError("could not compute the beat grid:\n" + (r.stderr.strip().splitlines() or ["node failed"])[-1])
    g = json.loads(r.stdout)
    if g.get("none"):
        raise BuildError(f"{scene_path.name}: this video {g['none']}")
    return g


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
    # loop: { narration: 'across' } (tools/across.py): the last scene's words run this far past the video's end (heard after the wrap)
    lp = m.get("loop")
    over = lp.get("across") if isinstance(lp, dict) else None
    if lp is not None and not (isinstance(over, (int, float)) and not isinstance(over, bool) and 0 < over <= 4):
        problems.append(f"//@narration: the manifest's loop {lp!r} must say how many seconds the narration runs across the wrap (0–4) — run `reely narrate` again")
        over = None
    for key in ("lead", "tail"):  # optional per scene (a short beat sets its own); the manifest-wide ones are the defaults
        for i, sc in enumerate([m] + m["scenes"]):
            x = sc.get(key) if isinstance(sc, dict) else None
            if x is not None and (isinstance(x, bool) or not isinstance(x, (int, float)) or x < 0):
                problems.append(f"//@narration: {'the manifest' if i == 0 else f'scene {i}'} has {key} {x!r} — it must be seconds, 0 or more (run `reely narrate` again)")
    for i, sc in enumerate(m["scenes"]):
        d = sc.get("duration")
        if isinstance(d, bool) or not isinstance(d, (int, float)) or not lo <= d <= hi:
            problems.append(f"//@narration: scene {i + 1} lasts {d!r} s — every scene must last {lo:g}–{hi:g} s"
                            + (" (merge its sentence into a neighbour, or give it more lead / tail)" if isinstance(d, (int, float)) and d < lo else " (split its sentence)"))
            t += d if isinstance(d, (int, float)) and not isinstance(d, bool) and d > 0 else 0  # the scenes after it still sit where the manifest says
            continue
        past = over if over and i == len(m["scenes"]) - 1 else 0
        for w in sc.get("words") or []:
            if not (isinstance(w, list) and len(w) == 3 and t - 1e-6 <= w[1] <= w[2] <= t + d + past + 1e-6):
                problems.append(f"//@narration: scene {i + 1} has a word outside its own time window: {w!r}")
                break
        t += d
    return m, audio


def scene_label(scene_path):
    """How a scene file is named in a command the author is told to run: relative to the working directory where it can be."""
    p = Path(scene_path).resolve()
    try:
        return str(p.relative_to(Path.cwd()))
    except ValueError:
        return str(p)


def track_seconds(path):
    """The length of an audio file in seconds (ffprobe), or None when it cannot be measured."""
    exe = shutil.which("ffprobe")
    if not exe:
        return None
    r = subprocess.run([exe, "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(path)], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return None


def load_beats(scene_path, value, music, problems):
    """
    //@beats as the beat grid modules/beats.js reads (window.__BEATS__: timing data only), or None after saying what is wrong.
      //@beats x.beats.json                    a manifest `reely beats` wrote (reely-beats/1) for the //@music file= track:
                                              refused when the track changed since (sha256), like a narration manifest
      //@beats tempo=128 offset=0.05 meter=4  a grid the author declares: the line from the first downbeat (`offset`, s)
    Either belongs to a music file: the generative score has its grid built in.
    """
    scene_path = Path(scene_path)
    run = f"`reely beats {scene_label(scene_path)}`"
    track = (scene_path.parent / music["file"]).resolve() if music.get("file") else None
    if not track:
        problems.append(f"//@beats {value}: a beat grid belongs to a music file, and //@music plays the generative score (no file=) — the score's grid is built in "
                        "('@beat' and S.pulse work without //@beats): remove the line, or add file=<track> to //@music")
        return None
    if "=" in value:  # declared: tempo=… offset=… meter=…
        kv, data = parse_kv(value), {"source": "meta", "audio": music["file"]}
        for k, v in kv.items():
            if k not in BEATS_DECLARED:
                problems.append(f"//@beats: unknown option {k!r} — a declared grid is  tempo=<bpm> offset=<seconds to the first downbeat> meter=<beats to the bar>")
                continue
            lo, hi = BEATS_DECLARED[k]
            try:
                x = int(v) if k == "meter" else float(v)
                if not lo <= x <= hi:
                    raise ValueError
            except ValueError:
                problems.append(f"//@beats {k}={v!r} must be {'a whole number' if k == 'meter' else 'a number'} from {lo:g} to {hi:g}"
                                + (" (beats per minute)" if k == "tempo" else " (seconds from the start of the track to its first downbeat)" if k == "offset" else ""))
                continue
            data[k] = x
        if "tempo" not in data:
            if not any(k == "tempo" for k in kv):
                problems.append(f"//@beats {value}: a declared grid needs tempo=<bpm> (and offset=<s> when the first downbeat is not at 0) — or measure it: {run}")
            return None
        data.setdefault("offset", 0.0)
        data.setdefault("meter", 4)
        if track.is_file():
            data["duration"] = track_seconds(track)  # the loop period, when the track is shorter than the video
        return data
    path = (scene_path.parent / value).resolve()
    if not path.is_file():
        return None  # said by the caller: no such file
    try:
        m = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        problems.append(f"//@beats: cannot read {path.name}: {e} — write it again with {run}")
        return None
    if not isinstance(m, dict) or m.get("format") != BEATS_FORMAT:
        problems.append(f"//@beats: {path.name} is not a beat grid manifest (format {BEATS_FORMAT!r}) — write one with {run}")
        return None
    num = lambda x: isinstance(x, (int, float)) and not isinstance(x, bool)  # noqa: E731
    times = lambda xs: isinstance(xs, list) and all(num(x) and x >= 0 for x in xs) and all(a <= b for a, b in zip(xs, xs[1:]))  # noqa: E731
    bad = next((why for ok, why in (
        (num(m.get("duration")) and m["duration"] > 0, "its duration"),
        (m.get("tempo") is None or (num(m["tempo"]) and m["tempo"] > 0), "its tempo"),
        (isinstance(m.get("meter"), int) and not isinstance(m.get("meter"), bool) and 1 <= m["meter"] <= 12, "its meter"),
        (num(m.get("offset")), "its offset"),
        (times(m.get("beats")), "its beats (seconds, in order)"),
        (times(m.get("downbeats")), "its downbeats (seconds, in order)"),
        (isinstance(m.get("onsets"), list) and all(isinstance(o, list) and len(o) == 2 and num(o[0]) and num(o[1]) for o in m["onsets"]), "its onsets ([t, strength] pairs)"),
        (isinstance(m.get("sections"), list) and all(isinstance(x, dict) and num(x.get("t")) and isinstance(x.get("label"), str) for x in m["sections"]), "its sections ({ t, label })"),
    ) if not ok), None)
    if bad:
        problems.append(f"//@beats: {path.name} is not a beat grid manifest ({bad} cannot be read) — write it again with {run}")
        return None
    if track.is_file() and m.get("audioSha256") != hashlib.sha256(track.read_bytes()).hexdigest():
        was = f" (it was measured on {m['audio']})" if m.get("audio") and m["audio"] != music["file"] else ""
        problems.append(f"//@beats: {music['file']} is not the track {path.name} was measured on (sha256 differs){was}. A new track needs a new beat grid — run {run} again")
        return None
    data = {"source": "manifest", "audio": m.get("audio") or music["file"]}
    data.update({k: m[k] for k in ("duration", "tempo", "steady", "offset", "meter", "beats", "downbeats", "onsets", "sections")})
    why = (m.get("analysis") or {}).get("why")
    if why:
        data["why"] = why
    return data


def audio_signature(probe_signature, scene_path, narration_audio=None, music=None):
    """
    The soundtrack an audio analysis belongs to, as one hash: the event list the page composes (the node probe's
    audioSignature: notes, effects, cues, mix, lanes, duck, scene timings) and the bytes of the narration recording and
    the music file it plays. `reely analyze` stores it; build.py refuses an analysis whose signature is not this one.
    """
    h = hashlib.sha256(f"{AUDIO_FORMAT}|{probe_signature}".encode("utf-8"))
    for f in (narration_audio, (Path(scene_path).parent / music["file"]).resolve() if music and music.get("file") else None):
        h.update(b"|" + (hashlib.sha256(Path(f).read_bytes()).hexdigest().encode("ascii") if f and Path(f).is_file() else b"-"))
    return h.hexdigest()


def load_likeness(scene_path, value, style_id, problems):
    """
    //@likeness me.likeness.json consent=yes — the appearance `reely likeness` measured from one photo of a person who
    agreed (tools/likeness.py, reely-likeness/1), as styles/_cast.js reads it (window.__LIKENESS__: { file, digest,
    options } — the derived parameters only), or None after saying what is wrong. Refused: without consent=yes, a name
    on the line (a likeness is never of a named person), a file the tool did not write or one changed since.
    """
    from tools import likeness as _likeness
    words = (value or "").split()
    files = [w for w in words if "=" not in w]
    kv = parse_kv(" ".join(w for w in words if "=" in w))
    stem = re.sub(r"\.scene$", "", Path(scene_path).stem)
    if len(files) != 1 or not files[0].endswith(".likeness.json"):
        problems.append(f"//@likeness needs the likeness file next to the scene file and the consent flag, e.g.  //@likeness {stem}.likeness.json consent=yes  "
                        f"(`reely likeness <photo> --out videos/{stem}.likeness.json --consent …` writes it)")
        return None
    named = [k for k in kv if k in ("name", "person", "who", "of", "celebrity", "public")]
    if named:
        problems.append(f"//@likeness {files[0]}: {named[0]}= — a likeness is never named, and never of a named public figure: it is measured from a photo of "
                        f"a person who agreed to their likeness being used, and it carries no name")
        return None
    for k in kv:
        if k != "consent":
            problems.append(f"//@likeness: unknown option {k}= (only consent=yes)")
    if kv.get("consent", "").lower() != "yes":
        problems.append(f"//@likeness {files[0]}: add consent=yes — it says the person in the photo agreed to their likeness being used in this video "
                        f"(`reely likeness` asked for that consent when it measured the photo; the scene file must say it too). Never for a public figure "
                        f"or anyone who has not agreed")
        return None
    if style_id != "realistic":
        problems.append(f"//@likeness: a likeness dresses a realistic person — it needs //@style realistic (this video's style is {style_id!r})")
        return None
    path = (Path(scene_path).parent / files[0]).resolve()
    try:
        doc = _likeness.load(path)
    except _likeness.LikenessError as e:
        problems.append(f"//@likeness: {e}")
        return None
    return {"file": files[0], "digest": doc["digest"], "options": doc["options"]}


def load_audio(scene_path, value, problems):
    """
    //@analysis x.audio.json — `reely analyze`'s per-frame analysis of the soundtrack (reely-audio/1) as modules/reactive.js
    reads it (window.__AUDIO__), or None after saying what is wrong. Whether it is the analysis of THIS soundtrack is
    checked once the probe has composed the soundtrack (audio_signature).
    """
    scene_path = Path(scene_path)
    run = f"`reely analyze {scene_label(scene_path)}`"
    stem = re.sub(r"\.scene$", "", scene_path.stem)
    if not value or "=" in value:
        problems.append(f"//@analysis needs the name of an audio analysis next to the scene file, e.g. //@analysis {stem}.audio.json — {run} writes it")
        return None
    path = (scene_path.parent / value).resolve()
    if not path.is_file():
        problems.append(f"//@analysis {value}: no such file next to {scene_path.name} — {run} bounces the soundtrack and writes it")
        return None
    try:
        m = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        problems.append(f"//@analysis: cannot read {path.name}: {e} — write it again with {run}")
        return None
    if not isinstance(m, dict) or m.get("format") != AUDIO_FORMAT:
        problems.append(f"//@analysis: {path.name} is not an audio analysis (format {AUDIO_FORMAT!r}) — write one with {run}")
        return None
    num = lambda x: isinstance(x, (int, float)) and not isinstance(x, bool)  # noqa: E731
    fps, frames, cols = m.get("fps"), m.get("frames"), m.get("columns")
    streams = m.get("streams")

    def b64len(x, n):
        try:
            return isinstance(x, str) and len(base64.b64decode(x, validate=True)) == n
        except ValueError:
            return False
    bad = next((why for ok, why in (
        (num(fps) and fps > 0, "its fps"),
        (isinstance(frames, int) and not isinstance(frames, bool) and frames > 0, "its frame count"),
        (isinstance(cols, int) and not isinstance(cols, bool) and 1 <= cols <= 64, "its waveform columns"),
        (num(m.get("duration")) and m["duration"] > 0, "its duration"),
        (isinstance(m.get("audioSignature"), str) and len(m["audioSignature"]) == 64, "its audioSignature"),
        (isinstance(streams, dict) and "mix" in streams and set(streams) <= set(AUDIO_STREAMS), f"its streams ({', '.join(AUDIO_STREAMS)})"),
    ) if not ok), None)
    if not bad:
        for name, st in streams.items():
            if not isinstance(st, dict):
                bad = f"the {name} stream"
            elif st.get("silent") is True:
                continue
            elif not (isinstance(st.get("scale"), dict) and all(num(st["scale"].get(f)) for f in AUDIO_FEATURES + ("wave",))):
                bad = f"the {name} stream's scale"
            elif not all(b64len(st.get(f), frames) for f in AUDIO_FEATURES):
                bad = f"the {name} stream's features ({frames} bytes each, base64)"
            elif not b64len(st.get("wave"), frames * cols * 2):
                bad = f"the {name} stream's waveform ({frames} × {cols} min/max pairs, base64)"
            if bad:
                break
    if bad:
        problems.append(f"//@analysis: {path.name} is not an audio analysis ({bad} cannot be read) — write it again with {run}")
        return None
    return {k: m[k] for k in ("format", "audioSignature", "fps", "frames", "columns", "duration", "streams")}


# what reads the soundtrack's analysis in a scene file's own code (modules/reactive.js)
AUDIO_READERS = re.compile(r"\bS\.audio\.(level|band|onset|wave|silent|db)\b|\bReel\.reactive\.(level|band|onset|wave|silent|db|at|feature)\b")


def audio_readers(src):
    """The audio-analysis readers a scene file's code calls, comments left out: ['S.audio.level', …], sorted."""
    return sorted({("S.audio." + m.group(1)) if m.group(1) else ("Reel.reactive." + m.group(2)) for m in AUDIO_READERS.finditer(COMMENTS.sub(" ", src or ""))})


# motion driven by the music's pulse in a scene file's own code (modules/beats.js): it moves to the beat as much as an anchor does
BEAT_DRIVERS = re.compile(r"\bS\.(pulse|beatPhase|barPhase|drive)\b|\bReel\.beats\.(at|pulse|drive|next|prev|nearest|snap|count)\b")
COMMENTS = re.compile(r"/\*.*?\*/|//[^\n]*", re.S)


def beat_drivers(src):
    """The pulse readers a scene file's code calls, comments left out: ['S.drive', 'Reel.beats.at', …], sorted."""
    return sorted({("S." if m.group(1) else "Reel.beats.") + (m.group(1) or m.group(2)) for m in BEAT_DRIVERS.finditer(COMMENTS.sub(" ", src or ""))})


def grid_warnings(grid, scene_path, narrated, padded=None, src="", across=False):
    """
    The build's lines about the beat grid (printed with '!', never fatal): cuts off the bar grid in a video that moves to the
    beat (a beat anchor, motion its code drives by the pulse: S.pulse, S.drive, Reel.beats.at …, or a track whose cycle counts
    beats) or loops; words that are
    also heads. `across`: the narration runs across a loop's wrap (tools/across.py), which `--grid` refuses — the fix
    named is then the tails `reely beats --snap bar` prints.
    """
    if not grid:
        return []
    out = list(grid.get("warnings") or [])
    off = grid.get("offGrid") or []
    drivers = beat_drivers(src) + [f"track '{t}' cycles in beats" for t in grid.get("cycles") or []]
    uses = [f"'@{u}'" for u in grid.get("uses") or []] + drivers
    if off and (uses or grid.get("loop")) and not grid.get("none"):
        cuts = [o for o in off if o["scene"] != "wrap"]
        wrap = next((o for o in off if o["scene"] == "wrap"), None)
        what = []
        if cuts:
            what.append(f"the cut{'s' if len(cuts) > 1 else ''} into scene{'s' if len(cuts) > 1 else ''} {', '.join(str(o['scene']) for o in cuts)}")
        if wrap:
            what.append("the loop's wrap (its last frame → its first)")
        by = ", ".join("no bar line near" if o["off"] is None else f"{o['off']:+.2f} s" for o in off)
        why = f"this video times motion to the beat ({', '.join(uses)})" if uses else "a loop's cuts belong on the bar"
        fix = (f"`reely narrate {scene_label(scene_path)} --grid bar` pads each scene's tail onto the next bar line"
               + (" (--grid beat put them on beats)" if padded == "beat" else "") if narrated and not across
               else f"`reely beats {scene_label(scene_path)} --snap bar` prints the `tail` of each scene that lands its cut on one (`--grid` cannot pad a narration that runs across the wrap)" if across
               else f"`reely beats {scene_label(scene_path)} --snap bar` proposes the scene lengths that land on it")
        out.append(f"{' and '.join(what)} {'are' if len(off) > 1 else 'is'} off the bar grid ({by}; a frame is {FRAME:.3f} s) — {why}: {fix}")
    return out


GENOME_PREFIX = "genome:"


# model files (styles/_gltf.js): `subject: { model: 'woman.glb' }` in a realistic shot. The .glb / .gltf (with the buffers and
# images a .gltf names) sits beside the scene file and is embedded in the page as base64: offline, no fetch.
MODEL_RE = re.compile(r"""\bmodel\s*:\s*['"]([^'"]+?\.(?:glb|gltf))['"]""", re.I)
MODEL_LIMIT_MB = 48.0  # all model files of one video together (base64 adds a third on top in the page)
MODEL_MIME = {".bin": "application/octet-stream", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ktx2": "image/ktx2"}


def model_assets(scene_path, scene_src, limit_mb=MODEL_LIMIT_MB):
    """The model files a scene file names → ({ name: { type, data, files } }, problems). `data` is the .glb's bytes (or
    the .gltf's JSON text) in base64; `files` maps each relative uri the .gltf names to a data: URL. Over `limit_mb` in
    all is a problem with the sizes. A pure function of the files on disk."""
    scene_path = Path(scene_path)
    out, problems, total, sizes = {}, [], 0, []
    for name in dict.fromkeys(MODEL_RE.findall(scene_src)):
        f = (scene_path.parent / name)
        where = f"model {name!r}"
        if "/" in name.replace("\\", "/").strip("./") or ".." in name:
            problems.append(f"{where}: name a file next to {scene_path.name} (no folders)")
            continue
        if not f.is_file():
            problems.append(f"{where}: no such file next to {scene_path.name}")
            continue
        raw = f.read_bytes()
        entry = {"type": f.suffix.lower()[1:], "data": base64.b64encode(raw).decode("ascii")}
        total += len(raw)
        sizes.append((name, len(raw)))
        if entry["type"] == "glb":
            if raw[:4] != b"glTF":
                problems.append(f"{where}: not a binary glTF (the file does not start with 'glTF')")
                continue
        else:
            try:
                doc = json.loads(raw.decode("utf-8"))
            except (UnicodeDecodeError, ValueError) as e:
                problems.append(f"{where}: not a glTF JSON file ({e})")
                continue
            files = {}
            for item in (doc.get("buffers") or []) + (doc.get("images") or []):
                uri = item.get("uri") if isinstance(item, dict) else None
                if not uri or uri.startswith("data:"):
                    continue
                g = scene_path.parent / uri
                if ".." in uri or not g.is_file():
                    problems.append(f"{where}: names {uri!r}, which is not a file next to {scene_path.name}")
                    continue
                data = g.read_bytes()
                total += len(data)
                sizes.append((uri, len(data)))
                files[uri] = f"data:{MODEL_MIME.get(g.suffix.lower(), 'application/octet-stream')};base64," + base64.b64encode(data).decode("ascii")
            entry["files"] = files
        out[name] = entry
    if total > limit_mb * 1e6:
        big = ", ".join(f"{n} {b / 1e6:.1f} MB" for n, b in sorted(sizes, key=lambda x: -x[1])[:4])
        problems.append(f"model files: {total / 1e6:.1f} MB in all, over the {limit_mb:g} MB a video embeds ({big}) — "
                        "compress them (gltfpack -cc, or meshopt / smaller textures) or use fewer")
    return out, problems


# the realistic cast's people (styles/_cast.js) stand on the MakeHuman CC0 base mesh: assets/makehuman/human.glb (made by
# tools/makehuman.py), plus the skin detail maps assets/makehuman/skin_*.jpg when they are there. Part of the build, not
# beside the scene file: a realistic shot that names man / woman / elder / child gets it.
CAST_HUMANS = ("man", "woman", "elder", "child")
CAST_RE = re.compile(r"""(?:['"`](?:man|woman|elder|child)['"`])|(?:\bshot\s*:\s*['"`][^'"`]*\b(?:man|woman|elder|child)\b)""")  # a quoted name, or a shot sentence
MAKEHUMAN_NAME = "makehuman/human.glb"  # the key styles/_cast.js looks for in window.__MODELS__
SKIN_MAP_KEYS = {"albedo": "albedo", "diffuse": "albedo", "color": "albedo", "basecolor": "albedo", "normal": "normal", "nrm": "normal", "roughness": "roughness", "rough": "roughness"}


def makehuman_asset(scene_src, root=None):
    """The MakeHuman asset when a realistic scene names a cast person → ({ MAKEHUMAN_NAME: { type, data, maps } } or {}, problems)."""
    if not CAST_RE.search(scene_src):
        return {}, []
    d = Path(root or ROOT) / "assets" / "makehuman"
    glb = d / "human.glb"
    if not glb.is_file():
        return {}, []  # the cast falls back to its sculpted people
    raw = glb.read_bytes()
    if raw[:4] != b"glTF":
        return {}, [f"assets/makehuman/human.glb: not a binary glTF — run tools/makehuman.py again"]
    maps = {}
    for f in sorted(d.glob("skin_*.jpg")):
        key = f.stem[len("skin_"):].lower()
        if key not in SKIN_MAP_KEYS:
            continue  # the scan bake's maps (SKIN_MAP_FILES) go in window.__SKIN_MAPS__, not here
        maps[SKIN_MAP_KEYS.get(key, key)] = "data:image/jpeg;base64," + base64.b64encode(f.read_bytes()).decode("ascii")
    return {MAKEHUMAN_NAME: {"type": "glb", "data": base64.b64encode(raw).decode("ascii"), "maps": maps}}, []


# the Vitruvian cast (tools/vitruvian.py → assets/vitruvian/: man.glb woman.glb elder.glb and the shared skin atlas
# skin_light / skin_dark / skin_rough / skin_normal[_old] / mouth .jpg): a realistic shot that names one of those people
# embeds that person's GLB and, once, the maps (window.__MODELS__['vitruvian/maps'], a maps-only entry). The MakeHuman
# body then stays out unless the scene asks for it (options.base: 'makehuman') or gives an age under 14.
VITRUVIAN_MEMBERS = ("man", "woman", "elder", "child")
VITRUVIAN_MAPS = {"light": "skin_light.jpg", "dark": "skin_dark.jpg", "rough": "skin_rough.jpg", "normal": "skin_normal.jpg",
                  "normal_old": "skin_normal_old.jpg", "mouth": "mouth.jpg"}


def names_person(scene_src, name):
    """Whether a scene names a cast person: a quoted name, or the word in a shot sentence."""
    q = "['\"`]"
    return bool(re.search(q + name + q + r"|\bshot\s*:\s*" + q + "[^'\"`]*\\b" + name + r"\b", scene_src))


SUBJECT_RE = re.compile(r"""\bobject\s*:\s*['"`](man|woman|elder|child)['"`]""")


def subject_span(src, at):
    """The text of the { … } object around position `at` (brace-matched, strings skipped), or the rest of its line."""
    depth, i = 0, at
    while i > 0:  # back to the opening brace of the object that holds `at`
        i -= 1
        c = src[i]
        if c == "}":
            depth += 1
        elif c == "{":
            if depth == 0:
                break
            depth -= 1
    if src[i] != "{":
        return src[at:src.find("\n", at) if "\n" in src[at:] else len(src)]
    depth, j, quote = 0, i, None
    while j < len(src):
        c = src[j]
        if quote:
            if c == "\\":
                j += 1
            elif c == quote:
                quote = None
        elif c in "'\"`":
            quote = c
        elif c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                return src[i:j + 1]
        j += 1
    return src[i:]


def person_bases(scene_src, subjects=None):
    """{ name: {'stylized' | 'other'} } — how a realistic scene uses each cast person: a subject object whose own braces
    say base: 'stylized' is the stylized body, every other mention (another object, a shot sentence, a bare name) the
    Vitruvian / MakeHuman one. So a video of stylized people only embeds no Vitruvian or MakeHuman file. `subjects` (the
    node probe's: every shot's subjects as the scene file built them) is exact and wins; the text is the fallback."""
    if subjects is not None:
        out = {}
        for x in subjects:
            if x.get("sentence"):
                for name in CAST_HUMANS:
                    if re.search(r"\b" + name + r"\b", x["sentence"]):
                        out.setdefault(name, set()).add("other")
            elif x.get("object") in CAST_HUMANS:
                out.setdefault(x["object"], set()).add("stylized" if x.get("base") == "stylized" else "other")
        return out
    out = {}
    stylized_spans = []
    for m in SUBJECT_RE.finditer(scene_src):
        span = subject_span(scene_src, m.start())
        base = "stylized" if STYLIZED_RE.search(span) else "other"
        out.setdefault(m.group(1), set()).add(base)
        if base == "stylized":
            stylized_spans.append((m.start(), m.end()))
    for name in CAST_HUMANS:  # every other mention of the name: a shot sentence, a list, a bare 'man'
        for m in re.finditer(r"['\"`]" + name + r"['\"`]|\bshot\s*:\s*['\"`][^'\"`]*\b" + name + r"\b", scene_src):
            if not any(a <= m.start() < b or a <= m.end() - 1 < b for a, b in stylized_spans):
                out.setdefault(name, set()).add("other")
    return out


def vitruvian_assets(scene_src, root=None, subjects=None):
    """The Vitruvian people a realistic scene names → ({ 'vitruvian/<name>.glb': …, 'vitruvian/maps': … }, MakeHuman still needed)."""
    if not CAST_RE.search(scene_src):
        return {}, False
    d = Path(root or ROOT) / "assets" / "vitruvian"
    out = {}
    uses = person_bases(scene_src, subjects)
    adults = [n for n in VITRUVIAN_MEMBERS if "other" in uses.get(n, ())]
    if not adults:
        return {}, False  # only stylized people: neither the Vitruvian nor the MakeHuman body
    for name in adults:
        f = d / f"{name}.glb"
        if f.is_file():
            raw = f.read_bytes()
            if raw[:4] != b"glTF":
                raise BuildError(f"assets/vitruvian/{name}.glb: not a binary glTF — run tools/vitruvian.py again")
            out[f"vitruvian/{name}.glb"] = {"type": "glb", "data": base64.b64encode(raw).decode("ascii")}
    if out:
        maps = {}
        for k, fn in VITRUVIAN_MAPS.items():
            if k == "normal_old" and "vitruvian/elder.glb" not in out:
                continue
            if (d / fn).is_file():
                maps[k] = "data:image/jpeg;base64," + base64.b64encode((d / fn).read_bytes()).decode("ascii")
        out["vitruvian/maps"] = {"type": "maps", "maps": maps}
    young = any(int(a) < 14 for a in re.findall(r"\bage\s*:\s*(\d+)", scene_src))
    need_mh = (not out or young or bool(re.search(r"makehuman", scene_src, re.I))
               or any(f"vitruvian/{n}.glb" not in out for n in adults))
    return out, need_mh


# the cast's animals (styles/_cast.js): assets/animals/<name>.glb + <name>.json, written by tools/animal_import.py from a
# licensed model. A realistic shot that names the dog, the cat or the horse gets its file when it is there (and keeps the
# sculpted animal when not); `options: { model: 'fox' }` on one of them names another file of that folder.
ANIMAL_KINDS = ("dog", "cat", "horse")
ANIMAL_RE = re.compile(r"""(?:['"`](dog|cat|horse)['"`])|(?:\bshot\s*:\s*['"`][^'"`]*\b(dog|cat|horse)\b)""")
ANIMAL_MODEL_RE = re.compile(r"""\bmodel\s*:\s*['"`]([a-z][a-z0-9_-]*)['"`]""")  # a bare name: a .glb beside the scene is MODEL_RE's


def animal_assets(scene_src, root=None):
    """The animal models a realistic scene can use → ({ 'animals/<name>.glb': { type, data, animal } }, problems). `animal`
    is the sidecar (reely-animal/1). A name with no file is left out: the cast falls back to its sculpture."""
    kinds = {a or b for a, b in ANIMAL_RE.findall(scene_src)}
    if not kinds:
        return {}, []
    d = Path(root or ROOT) / "assets" / "animals"
    names = sorted(kinds | set(ANIMAL_MODEL_RE.findall(scene_src)))
    out, problems = {}, []
    for n in names:
        glb, side = d / f"{n}.glb", d / f"{n}.json"
        if not glb.is_file():
            if n not in ANIMAL_KINDS:
                have = sorted(f.stem for f in d.glob("*.glb")) if d.is_dir() else []
                problems.append(f"options.model {n!r}: no assets/animals/{n}.glb (have: {', '.join(have) or 'none'}) — import one with tools/animal_import.py")
            continue
        raw = glb.read_bytes()
        if raw[:4] != b"glTF":
            problems.append(f"assets/animals/{n}.glb: not a binary glTF — run tools/animal_import.py again")
            continue
        try:
            meta = json.loads(side.read_text(encoding="utf-8"))
        except (OSError, ValueError) as e:
            problems.append(f"assets/animals/{n}.json: missing or unreadable ({e}) — run tools/animal_import.py again")
            continue
        if meta.get("format") != "reely-animal/1":
            problems.append(f"assets/animals/{n}.json: format {meta.get('format')!r}, not 'reely-animal/1' — run tools/animal_import.py again")
            continue
        out[f"animals/{n}.glb"] = {"type": "glb", "data": base64.b64encode(raw).decode("ascii"), "animal": meta}
    return out, problems


# the stylized people (tools/stylized.py → assets/stylized/: man.glb woman.glb hair.glb, the Quaternius Universal Base
# Characters, CC0): a realistic scene that says `stylized` (options.base: 'stylized') embeds the man and / or the woman it
# names, and the hair set once.
STYLIZED_RE = re.compile(r"""\bbase\s*:\s*['"`]stylized['"`]""")


def stylized_assets(scene_src, root=None, subjects=None):
    """The stylized people a realistic scene asks for → ({ 'stylized/<name>.glb': … }, problems)."""
    if not STYLIZED_RE.search(scene_src):
        return {}, []
    d = Path(root or ROOT) / "assets" / "stylized"
    out, problems = {}, []
    uses = person_bases(scene_src, subjects)
    names = [n for n in ("man", "woman") if "stylized" in uses.get(n, ())] or [n for n in ("man", "woman") if names_person(scene_src, n)]
    if not names:
        problems.append("options.base 'stylized': the stylized body is a man or a woman — name one of them as the subject")
    for n in names + ["hair"]:
        f = d / f"{n}.glb"
        if not f.is_file():
            problems.append(f"options.base 'stylized': no assets/stylized/{n}.glb — run tools/stylized.py")
            continue
        raw = f.read_bytes()
        if raw[:4] != b"glTF":
            problems.append(f"assets/stylized/{n}.glb: not a binary glTF — run tools/stylized.py again")
            continue
        out[f"stylized/{n}.glb"] = {"type": "glb", "data": base64.b64encode(raw).decode("ascii")}
    return out, problems


# the scan-baked skin detail in MakeHuman UV space (tools/bake_scan.py → assets/makehuman/skin_*.jpg): a realistic video
# whose scene file names MakeHuman (`maps: 'makehuman'` on a skin, a MakeHuman cast) embeds them as data: URLs
# (window.__SKIN_MAPS__); styles/_skin.js decodes them before the first frame. Without the files nothing is embedded
# and the skin keeps its procedural detail.
SKIN_MAPS_RE = re.compile(r"makehuman", re.I)
SKIN_MAP_FILES = {"normal": "skin_detail_normal.jpg", "cavity": "skin_cavity.jpg", "albedo": "skin_albedo_var.jpg", "spec": "skin_spec.jpg"}


def skin_maps():
    """{ role: data URL } of assets/makehuman/skin_*.jpg, or {} when they are not all there. A pure read of the files."""
    d = ROOT / "assets" / "makehuman"
    if not all((d / f).is_file() for f in SKIN_MAP_FILES.values()):
        return {}
    return {k: "data:image/jpeg;base64," + base64.b64encode((d / f).read_bytes()).decode("ascii") for k, f in SKIN_MAP_FILES.items()}


def genome_style(name):
    """//@style genome:<name> → (script name, the page script that sets Reel.genome.spec, the fonts / requires a regex probe would give)."""
    from tools import genome as _genome  # only a genome video loads it
    g, code = _genome.style_script(name)
    return (f"styles/genomes/{name}.json", code, {"fonts": {"display": g["fonts"]["display"], "body": g["fonts"]["body"]}, "requires": ["kit"], "gpu": False})


def aspect_styles(aspect):
    """The styles whose module says it draws this aspect (`aspects: ['9:16', '16:9', '1:1']`)."""
    out = []
    for n in style_names():
        src = (ROOT / "styles" / f"{n}.js").read_text(encoding="utf-8", errors="replace")
        m = re.search(r"\baspects\s*:\s*\[([^\]]*)\]", src)
        if (m and f"'{aspect}'" in m.group(1)) or (not m and aspect == _aspect.DEFAULT):
            out.append(n)
    return out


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


def build(scene_path, style_override=None, name=None, out_dir=None, validate=True, quiet=False, palette_override=None, report=None, signature=False, analysis_pass=False,
          aspect_override=None):
    """
    Bundle a scene file → the path of its index.html. `report`, a dict, receives what the probe learnt: report["grid"]
    (modules/beats.js) and, with `signature` (or //@analysis), report["audioSignature"]: the soundtrack an analysis belongs to.
    `aspect_override` ('16:9', '1:1', '9:16'): the same scene file in another frame (`--aspect`); the build folder then
    says so (out/<name>-16x9/) unless the file's own //@aspect is that one.
    `analysis_pass`: the build `reely analyze` bounces — //@analysis is not read (it may be missing or stale: it is what is
    about to be written) and every audio reader on the page reads silence.
    """
    scene_path = Path(scene_path).resolve()
    problems = []
    scene_src = read(scene_path, "scene file")
    meta = parse_meta(scene_src)
    series_js, series_text = series_script(meta)  # //@series: the bible's page script, and its text for the scans below
    scan_src = scene_src + ("\n" + series_text if series_text else "")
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
    narr = nar_audio = durs = None
    if meta.get("durations"):  # a video without narration whose scenes have their own lengths
        if meta.get("sceneduration"):
            problems.append("//@durations and //@sceneDuration cannot both set the timing — keep one (//@durations gives every scene its own length)")
        durs = parse_durations(meta["durations"], problems)
        if durs:
            if meta.get("scenes") and n_scenes != len(durs):
                problems.append(f"//@scenes says {n_scenes} but //@durations lists {len(durs)} lengths — make them agree (or remove //@scenes)")
            n_scenes, total = len(durs), round(sum(durs), 6)
            fmt = {"scenes": n_scenes, "sceneDurations": durs}
    if meta.get("narration", "").lower().endswith(".json"):  # a narration manifest: per-scene durations and word timings
        narr, nar_audio = load_manifest((scene_path.parent / meta["narration"]).resolve(), problems)
        if narr:
            for k in ("sceneduration", "durations"):
                if meta.get(k):
                    problems.append(f"//@{SPELLING.get(k, k)} and a narration manifest cannot both set the timing — remove //@{SPELLING.get(k, k)} (each scene lasts as long as its sentence)")
            if meta.get("scenes") and not meta.get("durations") and n_scenes != len(narr["scenes"]):
                problems.append(f"//@scenes says {n_scenes} but the narration manifest has {len(narr['scenes'])} scenes — run `reely narrate` again")
            n_scenes = len(narr["scenes"])
            # //@voice <preset>: the manifest was read in a preset (`reely narrate` records it); a voice changed since is narrated again
            want = (meta.get("voice") or "").split()[:1]
            if want and narr.get("audio") and narr.get("preset") != want[0]:
                problems.append(f"//@voice {want[0]}: {Path(meta['narration']).name} was narrated " + (f"in the {narr['preset']} voice" if narr.get("preset") else "without a preset")
                                + f" — run `reely narrate {scene_label(scene_path)}" + (" --engine kokoro" if "kokoro" in str(narr.get("voice", "")) else "") + "` again")
            durs = [float(sc.get("duration") or 0) for sc in narr["scenes"]]
            total = round(sum(durs), 6)
            fmt = {"scenes": n_scenes, "sceneDurations": durs,
                   # a scene's own lead goes along (only where the manifest has one): the player brings a tightly paced scene in sooner
                   "narration": {"scenes": [{"duration": d, "words": sc.get("words") or [], **({"phones": sc["phones"]} if isinstance(sc.get("phones"), list) and sc["phones"] else {}), **({"lead": sc["lead"]} if isinstance(sc.get("lead"), (int, float)) else {})}
                                            for d, sc in zip(durs, narr["scenes"])],
                                 **({"audio": True} if nar_audio else {}),  # modules/sound.js: a sample cut from the narration needs its audio
                                 # loop: { narration: 'across' }: seconds of the last sentence heard after the wrap (engine.js, audio.js)
                                 **({"across": narr["loop"]["across"]} if isinstance(narr.get("loop"), dict) and narr["loop"].get("across") else {})}}
    palette = parse_palette(meta.get("palette"), problems)
    music = parse_kv(meta.get("music", ""))
    if meta.get("music") and not music:
        problems.append("//@music needs key=value pairs, e.g.  mood=wonder key=D tempo=90 arp=on sub=on")
    for k, v in music.items():
        if k not in MUSIC_KEYS:
            problems.append(f"//@music: unknown option {k!r} (known: {', '.join(sorted(MUSIC_KEYS))})")
        if k == "key" and not music_key(v):
            problems.append(f"//@music key={v!r} is not a key — a note name (C, F#, Bb) or a minor key (Am, F#m, Ebm)" + key_hint(v))
        if k == "file":
            track = (scene_path.parent / v).resolve()
            if not track.is_file():
                problems.append(f"//@music file={v!r} not found next to the scene file")
            elif MIME.get(track.suffix.lower()) is None:
                problems.append(f"//@music file: unsupported audio type {track.suffix} (use {', '.join(MIME)})")
        if k == "tempo" and not (v.replace('.', '', 1).isdigit() and 40 <= float(v) <= 200):
            problems.append(f"//@music tempo={v!r} must be 40–200")
        if k == "energy" and not (v.replace('.', '', 1).isdigit() and 0 <= float(v) <= 1):
            problems.append(f"//@music energy={v!r} must be 0–1")
        if k in ("arp", "sub", "lock", "arrange", "fit") and v not in ("on", "off"):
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
    if "texture" in meta:
        meta["texture"] = meta["texture"].lower()
        if meta["texture"] not in TEXTURE_MODES:
            problems.append(f"//@texture must be static, live or off (got {meta['texture']!r}) — static holds the style's grain still, live lets it move, "
                            f"off draws none; leave the key out for the style's own default")
    if "deliver" in meta:
        try:
            meta["deliver"] = parse_deliver(meta["deliver"])["target"]
        except ValueError as e:
            problems.append(str(e))
    own_aspect = aspect = _aspect.DEFAULT
    try:  # //@aspect 9:16 | 16:9 | 1:1 — the frame (engine.js derives its zones from it); --aspect renders the same file in another
        own_aspect = aspect = _aspect.parse(meta["aspect"]) if meta.get("aspect") else _aspect.DEFAULT
        if aspect_override:
            aspect = _aspect.parse(aspect_override)
    except ValueError as e:
        problems.append(str(e))
    meta.pop("aspect", None)
    if meta.get("series"):  # //@series <name>: the bible was merged in by series_source(); only a missing one reaches here
        from tools import series as _series
        problems.extend(_series.problems(meta["series"]))
    beats = None
    if "beats" in meta:  # the music's beat grid (modules/beats.js reads it): a manifest next to the scene file, or a declared line
        grid, stem = meta["beats"], re.sub(r"\.scene$", "", scene_path.stem)
        if not grid:
            problems.append(f"//@beats needs the name of a beat grid manifest next to the scene file, e.g. //@beats {stem}.beats.json")
        elif "=" not in grid and not (scene_path.parent / grid).is_file():
            problems.append(f"//@beats {grid}: no such file next to {scene_path.name} — `reely beats {scene_path.name}` measures the //@music file= track and writes it")
        else:
            beats = load_beats(scene_path, grid, music, problems)
    likeness = load_likeness(scene_path, meta["likeness"], meta.get("style", ""), problems) if "likeness" in meta else None
    analysis = None
    if "analysis" in meta and not analysis_pass:  # the soundtrack's per-frame analysis (modules/reactive.js reads it)
        analysis = load_audio(scene_path, meta["analysis"], problems)
    for how in ("grid", "groove"):
        if narr and isinstance(narr.get(how), dict) and narr[how].get("source") == "score":
            # `reely narrate --grid` padded the scenes onto the bar lines of the tempo as written (--groove put the stressed
            # syllables on its beats): the composer plays that tempo
            if music.get("lock") == "on":
                problems.append(f"//@music lock=on, and the narration was {'padded onto the bar grid' if how == 'grid' else 'grooved onto the beats'} of the tempo as written "
                                f"(`reely narrate --{how}`) — remove lock=on (the narration's grid is the music's), or run `reely narrate {scene_path.name}` without --{how}")
            music["lock"] = "off"
    style_id = meta.get("style", "")
    style_path = ROOT / "styles" / f"{style_id}.js"
    genome = None  # //@style genome:<name>: styles/_genome.js paints styles/genomes/<name>.json (tools/genome.py)
    if style_id.startswith(GENOME_PREFIX):
        style_path = ROOT / "styles" / "_genome.js"
        try:
            genome = genome_style(style_id[len(GENOME_PREFIX):])
        except Exception as e:  # tools.genome.GenomeError: one line that says what to fix
            problems.append(str(e))
    elif style_id and not style_path.is_file():
        have = ", ".join(style_names())
        problems.append(f'style "{style_id}" not found in styles/ (have: {have}; a genome: //@style genome:<name>)')
    for f in CORE:
        if not (ROOT / f).is_file():
            problems.append(f"missing core module {f}")
    if aspect != _aspect.DEFAULT:
        fmt = dict(fmt, aspect=aspect)  # the engine sizes its frame from __VIDEO_META__.aspect (absent at 9:16: the page is as it always was)
    probe_meta = dict({"title": meta["title"], "bg": meta["bg"], "ui": meta["ui"], "style": style_id, "music": music}, **{k: meta[k] for k in PAGE_KEYS if meta.get(k)})
    if COLORSCRIPT_RE.search(scan_src):
        probe_meta["palettes"] = named_palettes()  # a key's `palette: 'ocean'` (modules/colorscript.js)
    # living styles (modules/worlds.js): the other styles the video's worlds name are bundled after its own
    worlds = world_styles(scene_path, dict(fmt, palette=palette) if palette else fmt, probe_meta, problems) if WORLDS_RE.search(scan_src) and not problems else []
    if worlds and style_id in THREE_D_STYLES:
        problems.append(f"worlds: the video's own style {style_id!r} is a 3D stage, and a world change paints a scene twice through a mask — living styles need a 2D //@style")
    if problems:
        raise BuildError(problems)

    # ── 2. probe the modules (fonts, dependencies, structure) ──────────────
    style_src = read(style_path, "style module")
    needs = ["kit"] if genome else regex_probe(style_src)["requires"]
    for w in worlds:  # a world's style may need the kit (or a helper) the video's own does not
        needs = needs + [d for d in regex_probe(read(w["path"], "style module"))["requires"] if d not in needs]
    kit = ROOT / "styles" / "_kit.js" if "kit" in needs else None  # shared painters for the kit-based styles
    helpers = [ROOT / "styles" / f"_{dep}.js" for dep in needs if dep in STYLE_HELPERS and dep != "kit"]  # e.g. the realistic object library
    modules = module_files()
    extra = world_scripts(worlds)
    files = [ROOT / f for f in CORE] + modules + ([kit] if kit else []) + helpers + ([{"name": genome[0], "code": genome[1]}] if genome else []) + [style_path] + [
        ROOT / n if n.startswith("styles/") else {"name": n, "code": c} for n, c in extra] + ([series_js] if series_js else []) + [scene_path]
    if analysis_pass:
        probe_meta["analysis"] = meta.get("analysis") or "(being analysed)"
    sign = signature or "analysis" in meta  # the soundtrack's signature: an analysis must be the one of this soundtrack
    probe = node_probe(files, style_id, dict(fmt, palette=palette) if palette else fmt, probe_meta, beats, scene_label(scene_path), sign, likeness) if validate or sign else None
    if probe is None:
        info = genome[2] if genome else regex_probe(style_src)
        if validate and not quiet:
            print("  ! node not found — structural validation skipped (meta, fonts and files were still checked)")
    else:
        if probe["errors"]:
            raise BuildError(["script error — " + e for e in probe["errors"]])
        if not probe.get("style"):
            raise BuildError(f"styles/{style_id}.js did not register a style with id \"{style_id}\"")
        info = probe["style"]
        if aspect not in (info.get("aspects") or [_aspect.DEFAULT]):
            raise BuildError(f"//@aspect {aspect}: the {style_id} style draws {', '.join(info.get('aspects') or [_aspect.DEFAULT])} only so far — "
                             f"styles that draw {aspect}: {', '.join(aspect_styles(aspect)) or 'none'} (render it with --style <one of them>, or keep 9:16)")
        for w in probe.get("worlds") or []:  # a world's style draws the frame too
            if aspect not in (w.get("aspects") or [_aspect.DEFAULT]):
                raise BuildError(f"//@aspect {aspect}: the world {w.get('key')!r} is painted in the {w.get('id')} style, which draws {', '.join(w.get('aspects') or [_aspect.DEFAULT])} only so far — "
                                 f"styles that draw {aspect}: {', '.join(aspect_styles(aspect)) or 'none'}")
        v = probe.get("video")
        if not v:
            raise BuildError(f"{scene_path.name} never calls Reel.video({{…}})")
        how = "the narration manifest" if narr else "//@durations" if durs else "//@scenes" if meta.get("scenes") else "the default; set //@scenes to change it"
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
        # loop: { narration } is an input of `reely narrate` too (tools/across.py): the manifest must be laid out as the file asks
        if narr:
            from tools import across as _across
            try:
                ask = _across.ask_of(v.get("loopNarration"))
            except _across.AcrossError as e:
                ask = None
                problems.append(str(e))
            made = narr.get("loop") if isinstance(narr.get("loop"), dict) else None
            if ask is not None and meta.get("loop") != "on":
                problems.append("loop: { narration: 'across' } runs the last sentence across a loop's wrap, and this video has no //@loop on — add it")
            elif ask is not None and (made is None or made.get("ask") != ask["at"]):
                problems.append(f"loop: {{ narration: {'across' if ask['at'] is None else repr({'across': ask['at']})} }} — the narration manifest was "
                                + ("not laid out across the wrap" if made is None else f"laid out across the wrap {'before ' + repr(made.get('ask')) if made.get('ask') else 'at its last phrase'}")
                                + f" — run `reely narrate {scene_path.name}` again")
            elif ask is None and made is not None and not any("loop.narration" in x for x in problems):
                problems.append(f"the narration manifest runs the last sentence across the loop's wrap, and the scene file no longer asks for it (loop: {{ narration: 'across' }}) "
                                f"— run `reely narrate {scene_path.name}` again")
        # A scene's pace (lead / tail / pace) is an input of `reely narrate`, like its text: the manifest must be the one made from it.
        says = v.get("say") or []
        for i, ask in enumerate(v.get("pace") or []):
            spoken = i < len(says) and says[i] is not None
            sc = narr["scenes"][i] if narr and i < len(narr["scenes"]) else None
            if ask and not spoken:
                problems.append(f"scene {i + 1}: {' / '.join(k for k in ('lead', 'tail', 'pace') if ask.get(k) is not None)} paces the narration, and this scene has no `say`"
                                " — in a video without narration, //@durations sets every scene's length")
            elif spoken and sc is not None:
                num = lambda x, d: float(x) if isinstance(x, (int, float)) and not isinstance(x, bool) else d  # noqa: E731
                base = (num(narr.get("lead"), LEAD), num(narr.get("tail"), TAIL))
                lead, tail, bad = scene_pace(ask, *base, where=f"scene {i + 1}")
                have = (num(sc.get("lead"), base[0]), num(sc.get("tail"), base[1]))
                problems.extend(bad)
                if hook_lead(i, ask, meta.get("loop") == "on") and abs(have[0] - min(lead, HOOK_LEAD)) <= 1e-6:
                    lead = have[0]  # the hook's lead (`reely narrate` gives scene 1 its first word by 0.3 s); a manifest made before it keeps the old one
                if not bad and (abs(lead - have[0]) > 1e-6 or abs(tail - have[1]) > 1e-6):
                    problems.append(f"scene {i + 1}: its pace changed since the manifest was written (scene file: lead {lead:g} s, tail {tail:g} s · manifest: lead {have[0]:g} s, "
                                    f"tail {have[1]:g} s) — run `reely narrate {scene_path.name}` to time it again")
        if v["titles"] != n_scenes:
            problems.append(f"need exactly {n_scenes} titles ({how}), found {v['titles']}")
        if v["scenes"] != n_scenes:
            problems.append(f"need exactly {n_scenes} scenes ({how}), found {v['scenes']}")
        for i, t in enumerate(v["sceneTypes"]):
            if t != "ok":
                problems.append(f"scene {i + 1} must be a function or an object with draw/actor/stage/shot/blocks (or just a title: a title card)")
        fx = set(probe["audio"]["fx"])
        for e in v["sfx"]:
            if e["fx"] not in fx:
                problems.append(f"sfx at t={e['t']}: unknown effect {e['fx']!r}")
            if e["t"] is not None and not 0 <= e["t"] < total:  # None: its time could not be read — the anchor audit has said why
                problems.append(f"sfx {e['fx']!r}: time {e['t']!r} is outside 0–{total:g} s")
        for n in info["sfx"]:
            if n not in fx:
                problems.append(f"style sfxPalette names unknown effect {n!r}")
        for p in ([] if worlds else v["poses"]):  # with worlds, modules/worlds.js checks each pose against every world the scene is in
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
        if music.get("scale") and music["scale"] not in probe["audio"]["scales"] and not music.get("genre"):  # a genre checks its own scales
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
        grid, was = probe.get("beatgrid") or {}, (narr or {}).get("grid") or (narr or {}).get("groove")
        drivers = beat_drivers(scan_src)
        if grid.get("none") and drivers:  # every frame that reads the pulse would throw: say it now, with the command that makes a grid
            problems.append(f"{', '.join(drivers)}: this video {grid['none']}")
        if isinstance(was, dict) and grid and not grid.get("none"):  # the grid `reely narrate --grid` padded the scenes onto is still the music's
            now, then = grid.get("tempo"), was.get("tempo")
            real = lambda x: isinstance(x, (int, float)) and not isinstance(x, bool)  # noqa: E731 — a hand-edited manifest is refused, not a crash
            if was.get("source") != grid.get("source") or not real(now) or not real(then) or abs(then - now) > 1e-3:
                how = "grid" if isinstance((narr or {}).get("grid"), dict) else "groove"
                problems.append(f"the narration was {'padded' if how == 'grid' else 'grooved'} onto the {was.get('unit', 'bar')} grid of {'the score' if was.get('source') == 'score' else 'a music file'} at "
                                f"{then} BPM, and the music now plays {'the score' if grid.get('source') == 'score' else 'a music file'} at {format(now, 'g') if real(now) else now} BPM — "
                                f"run `reely narrate {scene_path.name} --{how} {was.get('unit', 'bar')}` again")
        if report is not None:
            report["grid"] = grid
        readers, stem = audio_readers(scan_src), re.sub(r"\.scene$", "", scene_path.stem)
        if readers and "analysis" not in meta and not analysis_pass:  # every frame that reads the analysis would throw: say it now, with the command that makes it
            problems.append(f"{', '.join(readers)}: this video has no audio analysis — run `reely analyze {scene_label(scene_path)}` (it bounces the soundtrack "
                            f"once and writes {stem}.audio.json) and add //@analysis {stem}.audio.json to the scene file")
        if sign and probe.get("audioSignature"):
            spoken = nar_audio if narr else (scene_path.parent / meta["narration"]).resolve() if meta.get("narration") else None
            now = audio_signature(probe["audioSignature"], scene_path, spoken, music)
            if report is not None:
                report["audioSignature"] = now
            if analysis and analysis["audioSignature"] != now:
                problems.append(f"//@analysis: {meta['analysis']} was measured on another soundtrack (its audioSignature differs: the music, the sound effects, the mix, "
                                f"the narration or the scene timings changed since). A new soundtrack needs a new analysis — run `reely analyze {scene_label(scene_path)}` again")
        if problems:
            raise BuildError(problems)

    # ── 3. fonts ───────────────────────────────────────────────────────────
    fonts_dir = ROOT / "fonts"
    manifest = json.loads(read(fonts_dir / "fonts.json", "font manifest"))
    fonts = dict(info["fonts"])
    own_fonts = meta["fonts"].lower() != "default"
    if own_fonts:
        over = parse_kv(meta["fonts"])
        bad = [k for k in over if k not in ("display", "body")]
        if bad or not over:
            raise BuildError("//@fonts must be 'default' or  display=<family> body=<family>")
        fonts.update(over)
    families = [fonts["display"], fonts["body"]]
    if not own_fonts:  # every world speaks in its own style's fonts (with //@fonts named, all of them in those)
        for w in (probe or {}).get("worlds") or []:
            families += [f for f in ((w.get("fonts") or {}).get("display"), (w.get("fonts") or {}).get("body")) if f]
    css, embedded = font_css(list(dict.fromkeys(families)), manifest, fonts_dir)

    # ── 4. assemble ────────────────────────────────────────────────────────
    scripts = []
    for dep in list(dict.fromkeys(info.get("requires", []) + [d for d in needs if d not in STYLE_HELPERS])):
        if dep in STYLE_HELPERS:
            continue
        vendor = ROOT / "vendor" / f"{dep}.min.js"
        scripts.append((f"vendor/{dep}.min.js", read(vendor, f"vendored dependency for style \"{style_id}\"")))
    models = {}
    if style_id == "realistic" and MODEL_RE.search(scan_src):
        models, bad = model_assets(scene_path, scan_src)
        if bad:
            raise BuildError(bad)
    if style_id == "realistic":
        subjects = ((probe or {}).get("video") or {}).get("subjects")
        vit, need_mh = vitruvian_assets(scan_src, subjects=subjects)
        models.update(vit)
        if need_mh:
            mh, bad = makehuman_asset(scan_src)
            if bad:
                raise BuildError(bad)
            models.update(mh)
        an, bad = animal_assets(scan_src)
        if bad:
            raise BuildError(bad)
        models.update(an)
        st, bad = stylized_assets(scan_src, subjects=subjects)
        if bad:
            raise BuildError(bad)
        models.update(st)
    if models:
        scripts.append(("vendor/gltf.min.js", read(ROOT / "vendor" / "gltf.min.js", "vendored glTF loader")))
    for f in CORE:
        scripts.append((f, read(ROOT / f, "core module")))
    for m in modules:
        scripts.append((f"modules/{m.name}", read(m, "engine module")))
    if kit:
        scripts.append(("styles/_kit.js", read(kit, "style kit")))
    for h in helpers:
        scripts.append((f"styles/{h.name}", read(h, "style helper")))
    if genome:
        scripts.append(genome[:2])
    scripts.append((f"styles/{style_path.stem if genome else style_id}.js", style_src))
    scripts.extend(extra)  # the worlds' styles (modules/worlds.js)
    if series_js:
        scripts.append((series_js["name"], series_js["code"]))  # modules/series.js lays the bible under Reel.video
    scripts.append((scene_path.name, scene_src))

    page_meta = {"title": meta["title"], "bg": meta["bg"], "ui": meta["ui"], "style": style_id, "fonts": fonts, "music": music}
    for k in PAGE_KEYS:
        if meta.get(k):
            page_meta[k] = meta[k]
    if meta.get("scenes") or meta.get("sceneduration") or narr or durs:  # the player, record.py and sheet.py all read the format from here
        page_meta.update(fmt)
    if palette:
        page_meta["palette"] = palette
    if aspect != _aspect.DEFAULT:
        page_meta["aspect"] = aspect
    if "palettes" in probe_meta:
        page_meta["palettes"] = probe_meta["palettes"]
    if worlds and own_fonts:
        page_meta["fontsOwn"] = True
    if likeness:
        page_meta["likeness"] = likeness["digest"]  # record.py: a scene's frames depend on it (the scene cache)  # //@fonts names the fonts: every world speaks in them
    head_js = "window.__VIDEO_META__=" + json.dumps(page_meta, ensure_ascii=False) + ";"
    if analysis_pass:
        head_js += "window.__AUDIO_PENDING__=1;"  # reely analyze: the readers read silence while the soundtrack is bounced
    if analysis:
        head_js += "window.__AUDIO__=" + json.dumps(analysis, separators=(",", ":")) + ";"  # features per frame only (modules/reactive.js)
    if likeness:
        head_js += "window.__LIKENESS__=" + json.dumps(likeness, separators=(",", ":"), ensure_ascii=False) + ";"  # derived parameters only, never the photo (styles/_cast.js)
    if beats:
        head_js += "window.__BEATS__=" + json.dumps(beats, separators=(",", ":")) + ";"  # timing data only (modules/beats.js)
    if style_id == "realistic" and (SKIN_MAPS_RE.search(scan_src) or MAKEHUMAN_NAME in models):  # a MakeHuman cast wears the scan too
        maps = skin_maps()
        if maps:
            head_js += "window.__SKIN_MAPS__=" + json.dumps(maps, separators=(",", ":")) + ";"  # styles/_skin.js decodes them at init
    if models:
        head_js += "window.__MODELS__=" + json.dumps(models, separators=(",", ":")) + ";"  # styles/_gltf.js parses them at init
    if music.get("file"):
        track = (scene_path.parent / music["file"]).resolve()
        head_js += "window.__MUSIC__=" + json.dumps(f"data:{MIME[track.suffix.lower()]};base64," + base64.b64encode(track.read_bytes()).decode("ascii")) + ";"
    if narr:
        if nar_audio:
            head_js += "window.__NARRATION__=" + json.dumps(f"data:{MIME[nar_audio.suffix.lower()]};base64," + base64.b64encode(nar_audio.read_bytes()).decode("ascii")) + ";"
            if _voice.VOICE_READERS.search(scan_src):  # modules/kinetic.js: the voice's level and colour per 10 ms, for lip-sync and stress
                try:
                    # modules/voicescore.js: the score follows the voice's pitch contour as well
                    head_js += "window.__VOICE__=" + json.dumps(_voice.voice_of(nar_audio, pitch=bool(_voice.PITCH_READERS.search(scan_src))), separators=(",", ":")) + ";"
                except _voice.VoiceError as e:
                    raise BuildError(f"//@narration: {e}")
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

    name = name or re.sub(r"\.scene$", "", scene_path.stem) + ("-" + re.sub(r"[^\w.-]+", "-", style_override) if style_override else "") + (
        "-" + re.sub(r"[^\w]+", "", palette["name"]) if palette and palette_override else "") + (
        "-" + _aspect.slug(aspect) if aspect != own_aspect else "")
    dest = Path(out_dir or ROOT / "out").resolve() / name
    dest.mkdir(parents=True, exist_ok=True)
    out = dest / "index.html"
    out.write_text(html, encoding="utf-8")
    if not quiet:
        kb = out.stat().st_size / 1024
        print(f"{tint(32, '✓')} {out}  ({kb:,.0f} KB)")
        shape = (f"{n_scenes} scenes, {min(durs):.3g}–{max(durs):.3g} s each ({'narration-timed' if narr else '//@durations'}) = {total:g} s" if durs
                 else f"{n_scenes} scenes × {float(scene_dur):.4g} s = {total:g} s")
        print(f"  {shape}{' · ' + aspect + ' (' + str(_aspect.SIZES[aspect][0]) + '×' + str(_aspect.SIZES[aspect][1]) + ')' if aspect != _aspect.DEFAULT else ''} · style {style_id}{' · palette ' + palette['name'] if palette else ''}{' · worlds ' + ', '.join(w['key'] for w in worlds) if worlds else ''} · fonts {', '.join(embedded)} · {len(scripts)} scripts inlined"
              + (" · narration embedded" if meta.get("narration") and (nar_audio or not narr) else " · narration timings only (no audio)" if narr else "")
              + (" · music file embedded" if music.get("file") else "")
              + (f" · beat grid {'embedded' if beats.get('source') == 'manifest' else 'declared'}" if beats else "")
              + (f" · audio analysis embedded ({len(json.dumps(analysis)) / 1024:,.0f} KB)" if analysis else "")
              + (" · validated in node" if probe else ""))
        short = short_beat_warning(durs or [float(scene_dur)] * n_scenes)
        if short:
            print(f"  ! {short}")
        for line in ((probe or {}).get("video") or {}).get("warnings") or []:
            print(f"  ! {line}")
        for line in grid_warnings((probe or {}).get("beatgrid"), scene_path, bool(narr), (narr or {}).get("grid", {}).get("unit") if isinstance((narr or {}).get("grid"), dict) else None,
                                 scan_src, across=bool(isinstance((narr or {}).get("loop"), dict) and (narr or {})["loop"].get("across"))):
            print(f"  ! {line}")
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
    ap.add_argument("--aspect", help="override //@aspect: 9:16 (default), 16:9 or 1:1 — the same scenes in another frame (folder <name>-16x9)")
    ap.add_argument("--no-validate", action="store_true", help="skip the Node structural check")
    a = ap.parse_args()
    console()
    try:
        build(a.scene, a.style, a.name, a.out, validate=not a.no_validate, palette_override=a.palette, aspect_override=a.aspect)
    except BuildError as e:
        die(e.args[0])


if __name__ == "__main__":
    main()
