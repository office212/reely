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
     10 titles, 10 scenes, every sound effect and pose actually exists
Anything missing or malformed stops the build with a non-zero exit code.
"""
import argparse
import base64
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CORE = ["engine.js", "audio.js", "director.js"]
REQUIRED = ["title", "bg", "ui", "style", "fonts", "music"]
OPTIONAL = ["seed", "narration", "loop", "autoplay", "outro", "sfx"]
MUSIC_KEYS = {"mood", "key", "scale", "tempo", "arp", "sub", "level", "lock", "progression"}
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


def parse_kv(s):
    """'mood=wonder key=D display=Caveat Brush' -> dict (values may contain spaces)."""
    return {k: v.strip() for k, v in re.findall(r"(\w+)=(.+?)(?=\s+\w+=|$)", s or "")}


def js_safe(src):
    """Make any script safe to inline inside <script>…</script>."""
    return src.replace("</script", "<\\/script").replace("<!--", "<\\!--")


def read(path, what):
    if not path.is_file():
        raise BuildError(f"missing {what}: {path.relative_to(ROOT) if path.is_relative_to(ROOT) else path}")
    return path.read_text(encoding="utf-8")


NODE_PROBE = r"""
const vm = require('vm'), fs = require('fs'), path = require('path');
const args = process.argv.slice(-2), files = JSON.parse(args[0]), styleId = args[1];   // `node -e` passes no script path
const noop = () => {};
const box = { console: { log: noop, warn: noop, error: noop, info: noop }, performance: { now: () => 0 }, setTimeout: noop, clearTimeout: noop,
  setInterval: noop, clearInterval: noop, requestAnimationFrame: noop, addEventListener: noop, location: { search: '', hash: '' }, navigator: { userAgent: 'node' } };
box.window = box.self = box.globalThis = box;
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
  out.style = { id: st.id, fonts: st.fonts, requires: st.requires || [], poses: Object.keys(st.character.poses), sfx: names, transition: st.transition && st.transition.type, mood: st.sfxPalette && st.sfxPalette.mood };
}
if (v) {
  const poses = [], trans = [];
  (v.scenes || []).forEach(s => { if (!s || typeof s !== 'object') return; const p = s.actor && s.actor.pose; if (typeof p === 'string') poses.push(p); else if (Array.isArray(p)) p.forEach(q => poses.push(q[1])); if (s.transition && s.transition.type) trans.push(s.transition.type); });
  out.video = { titles: Array.isArray(v.titles) ? v.titles.length : -1, scenes: Array.isArray(v.scenes) ? v.scenes.length : -1,
    sceneTypes: (v.scenes || []).map(s => typeof s === 'function' ? 'ok' : s && typeof s === 'object' && (typeof s.draw === 'function' || s.actor || s.stage) ? 'ok' : 'bad'),
    sfx: (v.sfx || []).map(e => ({ t: e && (e.scene != null ? e.scene * 8 + e.t : e.t), fx: e && e.fx })), captions: (v.captions || []).length, poses, trans,
    music: v.music || null, beats: Array.isArray(v.beats) ? v.beats.length : null };
}
out.audio = { fx: Object.keys(A.FX || {}), moods: Object.keys(A.MOODS || {}), scales: Object.keys(A.SCALES || {}), stingers: Object.keys(A.STINGERS || {}) };
out.transitions = Object.keys(R.transitions || {});
try { out.director = R.director ? R.director.plan('probe', v && v.beats, {}).length : 0; } catch (e) { out.errors.push('director.plan: ' + e.message); }
process.stdout.write(JSON.stringify(out));
"""


def node_probe(files, style_id):
    node = shutil.which("node")
    if not node:
        return None
    r = subprocess.run([node, "-e", NODE_PROBE, json.dumps([str(f) for f in files]), style_id], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
    if r.returncode != 0:
        raise BuildError("node validation crashed:\n" + (r.stderr.strip() or r.stdout.strip()))
    return json.loads(r.stdout)


def regex_probe(style_src):
    """Fallback when Node is not installed: read fonts/requires straight from the style source."""
    m = re.search(r"fonts\s*:\s*\{\s*display\s*:\s*['\"]([^'\"]+)['\"]\s*,\s*body\s*:\s*['\"]([^'\"]+)['\"]", style_src)
    if not m:
        raise BuildError("style must declare  fonts: { display: '…', body: '…' }")
    req = re.search(r"requires\s*:\s*\[([^\]]*)\]", style_src)
    return {"fonts": {"display": m.group(1), "body": m.group(2)}, "requires": re.findall(r"['\"](\w+)['\"]", req.group(1)) if req else []}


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


def build(scene_path, style_override=None, name=None, out_dir=None, validate=True, quiet=False):
    scene_path = Path(scene_path).resolve()
    problems = []
    scene_src = read(scene_path, "scene file")
    meta = parse_meta(scene_src)
    if style_override:
        meta["style"] = style_override

    # ── 1. meta ────────────────────────────────────────────────────────────
    for k in REQUIRED:
        if not meta.get(k):
            problems.append(f"//@{k} is required in {scene_path.name}")
    for k in ("bg", "ui"):
        if meta.get(k) and not HEX.match(meta[k]):
            problems.append(f"//@{k} must be a hex colour like #1a2b3c (got {meta[k]!r})")
    for k in meta:
        if k not in REQUIRED and k not in OPTIONAL:
            problems.append(f"unknown meta key //@{k} (known: {', '.join(REQUIRED + OPTIONAL)})")
    music = parse_kv(meta.get("music", ""))
    if meta.get("music") and not music:
        problems.append("//@music needs key=value pairs, e.g.  mood=wonder key=D tempo=90 arp=on sub=on")
    for k, v in music.items():
        if k not in MUSIC_KEYS:
            problems.append(f"//@music: unknown option {k!r} (known: {', '.join(sorted(MUSIC_KEYS))})")
        if k == "key" and v not in NOTES:
            problems.append(f"//@music key={v!r} is not a note name")
        if k == "tempo" and not (v.replace('.', '', 1).isdigit() and 40 <= float(v) <= 200):
            problems.append(f"//@music tempo={v!r} must be 40–200")
        if k in ("arp", "sub", "lock") and v not in ("on", "off"):
            problems.append(f"//@music {k}={v!r} must be on or off")
    for k in ("loop", "autoplay"):
        if meta.get(k) and meta[k] not in ("on", "off"):
            problems.append(f"//@{k} must be on or off")
    style_id = meta.get("style", "")
    style_path = ROOT / "styles" / f"{style_id}.js"
    if style_id and not style_path.is_file():
        have = ", ".join(sorted(p.stem for p in (ROOT / "styles").glob("*.js")))
        problems.append(f'style "{style_id}" not found in styles/ (have: {have})')
    for f in CORE:
        if not (ROOT / f).is_file():
            problems.append(f"missing core module {f}")
    if problems:
        raise BuildError(problems)

    # ── 2. probe the modules (fonts, dependencies, structure) ──────────────
    files = [ROOT / f for f in CORE] + [style_path, scene_path]
    style_src = read(style_path, "style module")
    probe = node_probe(files, style_id) if validate else None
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
        if v["titles"] != 10:
            problems.append(f"need exactly 10 titles, found {v['titles']}")
        if v["scenes"] != 10:
            problems.append(f"need exactly 10 scenes, found {v['scenes']}")
        for i, t in enumerate(v["sceneTypes"]):
            if t != "ok":
                problems.append(f"scene {i + 1} must be a function or an object with draw/actor/stage")
        fx = set(probe["audio"]["fx"])
        for e in v["sfx"]:
            if e["fx"] not in fx:
                problems.append(f"sfx at t={e['t']}: unknown effect {e['fx']!r}")
            if not isinstance(e["t"], (int, float)) or not 0 <= e["t"] < 80:
                problems.append(f"sfx {e['fx']!r}: time {e['t']!r} is outside 0–80 s")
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
        if v["beats"] not in (None, 10):
            problems.append(f"beats override must list 10 beats, found {v['beats']}")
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
        vendor = ROOT / "vendor" / f"{dep}.min.js"
        scripts.append((f"vendor/{dep}.min.js", read(vendor, f"vendored dependency for style \"{style_id}\"")))
    for f in CORE:
        scripts.append((f, read(ROOT / f, "core module")))
    scripts.append((f"styles/{style_id}.js", style_src))
    scripts.append((scene_path.name, scene_src))

    page_meta = {"title": meta["title"], "bg": meta["bg"], "ui": meta["ui"], "style": style_id, "fonts": fonts, "music": music}
    for k in ("seed", "loop", "autoplay", "outro", "sfx"):
        if meta.get(k):
            page_meta[k] = meta[k]
    head_js = "window.__VIDEO_META__=" + json.dumps(page_meta, ensure_ascii=False) + ";"
    if meta.get("narration"):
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

    name = name or re.sub(r"\.scene$", "", scene_path.stem) + (f"-{style_override}" if style_override else "")
    dest = Path(out_dir or ROOT / "out").resolve() / name
    dest.mkdir(parents=True, exist_ok=True)
    out = dest / "index.html"
    out.write_text(html, encoding="utf-8")
    if not quiet:
        kb = out.stat().st_size / 1024
        print(f"{tint(32, '✓')} {out}  ({kb:,.0f} KB)")
        print(f"  style {style_id} · fonts {', '.join(embedded)} · {len(scripts)} scripts inlined"
              + (" · narration embedded" if meta.get("narration") else "")
              + (" · validated in node" if probe else ""))
    return out


def main():
    ap = argparse.ArgumentParser(description="Bundle a Reel scene file into one offline index.html")
    ap.add_argument("scene", help="path to a *.scene.js file")
    ap.add_argument("--style", help="override //@style (render the same scenes in another style)")
    ap.add_argument("--name", help="output folder name (default: scene file name)")
    ap.add_argument("--out", help="output root (default: ./out)")
    ap.add_argument("--no-validate", action="store_true", help="skip the Node structural check")
    a = ap.parse_args()
    console()
    try:
        build(a.scene, a.style, a.name, a.out, validate=not a.no_validate)
    except BuildError as e:
        die(e.args[0])


if __name__ == "__main__":
    main()
