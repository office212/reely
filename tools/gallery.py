#!/usr/bin/env python3
"""
The README's pictures, made from the repository itself: every panel is a row (or rows) of frames that
`reely preview` draws from a scene file, labelled underneath, written as docs/img/readme-<panel>.webp.

    python3 tools/gallery.py                 # every panel
    python3 tools/gallery.py --only cast,blocks
    python3 tools/gallery.py --list
    python3 tools/gallery.py --only hero,reel,styles-wall

The front of the README is drawn here too: the hero banner (docs/img/hero-{dark,light}.svg, vector, animated), the
palettes as swatch cards (palettes.svg), the reel and the feature cards (animated WebP cut from the proxy records of
real videos, `reely render --proxy`, made when missing), and the style wall (videos/sky.scene.js in every 2D style).

Frames are cached in out/gallery/ by (file, scene, time, quality) and the file's hash, so a rerun only draws what changed.
A tool image (reely tension / colorscript / eyetrace) is taken from out/<name>/ after running the command when missing.
Python 3.10, Pillow; the browser is the one `reely preview` uses (REELY_CHROME).
"""
import argparse
import hashlib
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "img"
CACHE = ROOT / "out" / "gallery"

# A tile: (scene file, scene number or None, --at or None, caption, quality[, (zoom, centre x, centre y)])
# A panel: { "about", "cols", "tile": width of a tile in px, "tiles": [...] }
PANELS = {
    "blocks": {
        "about": "the nine blocks, from videos/ice.scene.js and tests/kinetic.scene.js",
        "cols": 5, "tile": 300,
        "tiles": [
            ("videos/ice.scene.js", 1, "@end-0.4", "figure", None),
            ("videos/ice.scene.js", 2, "@end-0.4", "comparison", None),
            ("videos/ice.scene.js", 8, "@end-0.4", "cutaway", None),
            ("videos/ice.scene.js", 4, "@end-0.4", "flow", None),
            ("videos/ice.scene.js", 7, "@end-0.4", "counter", None),
            ("videos/ice.scene.js", 9, "@end-0.4", "timeline", None),
            ("videos/ice.scene.js", 3, "@end-0.4", "zoom", None),
            ("videos/ice.scene.js", 5, "@end-0.4", "graph", None),
            ("tests/kinetic.scene.js", 2, None, "kinetic", None),
            ("videos/ice.scene.js", 10, "@end-0.4", "figure · the ending", None),
        ],
    },
    "videos": {
        "about": "the example videos in videos/",
        "cols": 4, "tile": 300,
        "tiles": [
            ("videos/yawn.scene.js", 7, None, "yawn · flat", None),
            ("videos/ice.scene.js", 9, "@end-0.4", "ice · flat", None),
            ("videos/sky.scene.js", 5, None, "sky · flat", None),
            ("videos/salt.scene.js", 3, None, "salt · flat", None),
            ("videos/seed.scene.js", 3, None, "seed · watercolor", None),
            ("videos/leaves.scene.js", 3, None, "leaves · papercut", None),
            ("videos/faceid.scene.js", 3, None, "faceid · dotmatrix", None),
            ("videos/penguin.scene.js", 1, None, "penguin · realistic", "draft"),
        ],
    },
    "showreel": {
        "about": "the ten reference productions in showreel/",
        "cols": 5, "tile": 270,
        "tiles": [
            ("showreel/01-lighthouse.scene.js", 1, None, "01 noir · loop", None),
            ("showreel/02-hit.scene.js", 2, None, "02 neon · hook", None),
            ("showreel/03-ascent.scene.js", 1, None, "03 flat · droste", None),
            ("showreel/04-stop.scene.js", 1, None, "04 halftone · kinetic", None),
            ("showreel/05-camera.scene.js", 3, None, "05 flat · camera", None),
            ("showreel/06-matchcut.scene.js", 2, None, "06 neon · match cut", None),
            ("showreel/07-pulse.scene.js", 1, None, "07 papercut · beat", None),
            ("showreel/08-twoworlds.scene.js", 3, None, "08 pixel · two worlds", None),
            ("showreel/09-invented.scene.js", 2, None, "09 thermal", None),
            ("showreel/10-director.scene.js", 2, None, "10 pixel · director", None),
        ],
    },
    "camera": {
        "about": "the 2D camera, tracks and the beat",
        "cols": 5, "tile": 270,
        "tiles": [
            ("tests/camera_keys.scene.js", 1, None, "keyframes: frame the figure", None),
            ("tests/camera_moves.scene.js", 1, None, "named moves", None),
            ("tests/camera_crop.scene.js", 1, None, "a crop on purpose", None),
            ("tests/tracks_across.scene.js", 2, None, "a track across the cut", None),
            ("tests/pulse_keys.scene.js", 1, None, "pulse on the beat", None),
        ],
    },
    "cast": {
        "about": "the realistic cast: the Vitruvian people, build as a body morph, the stylized bodies and the animals",
        "cols": 5, "tile": 270,
        "tiles": [
            ("tests/vitruvian.scene.js", 1, None, "woman", "draft"),
            ("tests/vitruvian.scene.js", 2, None, "man", "draft"),
            ("tests/vitruvian.scene.js", 3, None, "elder", "draft"),
            ("tests/vitruvian.scene.js", 4, None, "child", "draft"),
            ("tests/castbody.scene.js", 8, None, "dog", "draft"),
            ("tests/vitruvian.scene.js", 9, None, "build: heavy", "draft", (2.4, 0.5, 0.66)),
            ("tests/vitruvian.scene.js", 10, None, "build: slim", "draft", (2.4, 0.5, 0.66)),
            ("tests/stylized.scene.js", 3, None, "stylized · check", "draft", (2.5, 0.5, 0.63)),
            ("tests/stylized.scene.js", 4, None, "stylized · skirt", "draft", (2.5, 0.5, 0.63)),
            ("tests/castbody.scene.js", 10, None, "horse", "draft", (3.4, 0.5, 0.575)),
        ],
    },
    "world": {
        "about": "bodies in the set and the world alive (stages 16–18): walk, sit, lean, hold; sunset, rain, a lamp, a screen, the cold; a pin",
        "cols": 5, "tile": 270,
        "tiles": [
            ("tests/bodies.scene.js", 1, None, "walks in", "draft"),
            ("tests/bodies.scene.js", 2, None, "sits · holds a phone", "draft"),
            ("tests/bodies.scene.js", 3, None, "leans · a cup", "draft"),
            ("tests/bodies.scene.js", 4, None, "a microphone", "draft"),
            ("tests/graphics.scene.js", 1, "@end-0.3", "a pin on the head", "draft"),
            ("tests/world.scene.js", 1, "@end-0.3", "sunset → night", "draft"),
            ("tests/world.scene.js", 2, "@end-0.3", "rain starts", "draft"),
            ("tests/world.scene.js", 3, "@end-0.3", "a lamp on a word", "draft"),
            ("tests/world.scene.js", 4, "@end-0.3", "a screen's glow", "draft"),
            ("tests/world.scene.js", 6, None, "cold breath · a dog", "draft"),
        ],
    },
    "showcase": {
        "about": "the finish line: videos/voice.scene.js, every stage of PROGRAM.md in one realistic video",
        "cols": 5, "tile": 270,
        "tiles": [
            ("videos/voice.scene.js", 1, None, "1 · window light", "full"),
            ("videos/voice.scene.js", 3, "@roads", "3 · the street", "full"),
            ("videos/voice.scene.js", 5, None, "5 · the lab", "full"),
            ("videos/voice.scene.js", 8, "@thin", "8 · the stranger", "full"),
            ("videos/voice.scene.js", 11, None, "11 · to camera", "full"),
        ],
    },
    "studio": {
        "about": "finish line two: videos/rain.scene.js, made entirely in reely studio (tools/studio_showcase.py)",
        "cols": 5, "tile": 270,
        "tiles": [
            ("videos/rain.scene.js", 1, "@first", "1 · to camera", "full"),
            ("videos/rain.scene.js", 5, "@nose", "5 · rain starts · a pin", "full"),
            ("videos/rain.scene.js", 6, "@swimming", "6 · golden → twilight", "full"),
            ("videos/rain.scene.js", 8, "@food", "8 · on the sofa", "full"),
            ("videos/rain.scene.js", 10, "@exactly", "10 · the lamps on", "full"),
        ],
    },
    "type": {
        "about": "kinetic type, acting and style genomes",
        "cols": 5, "tile": 270,
        "tiles": [
            ("tests/kinetic.scene.js", 1, None, "kinetic: pop", None),
            ("tests/kinetic.scene.js", 3, "@end-0.2", "kinetic: type", None),
            ("tests/acting.scene.js", 1, None, "act: 'auto'", None),
            ("tests/genome.scene.js", 1, None, "genome: zuba", None),
            ("tests/genome_zutaul.scene.js", 1, None, "genome: zutaul", None),
        ],
    },
    "effects": {
        "about": "living styles, cuts that move, droste, multiplane and the colour script",
        "cols": 5, "tile": 270,
        "tiles": [
            ("tests/worlds.scene.js", 2, None, "a world change", None),
            ("tests/transition_morph.scene.js", 2, 0.7, "morph: sun → globe", None),
            ("tests/droste.scene.js", 1, None, "droste", None),
            ("tests/multiplane.scene.js", 1, None, "multiplane + lens", None),
            ("tests/colorscript.scene.js", 3, None, "colour script", None),
        ],
    },
}

TOOLS = {  # panel → (command words, the image it writes under out/<name>/, the height kept from the top or None)
    "tension": (["tension"], "tension.latest.png", None),
    "colorscript": (["colorscript"], "colorscript.latest.png", None),
    "eyetrace": (["eyetrace"], "eyetrace.latest.png", 1336),  # the header and the first three scenes
}
TOOL_VIDEO = "videos/yawn.scene.js"


def font(size, bold=False):
    from PIL import ImageFont
    names = (["Inter-SemiBold.otf", "DejaVuSans-Bold.ttf"] if bold else ["Inter-Regular.otf", "DejaVuSans.ttf"])
    for base in ("/usr/share/fonts/opentype/inter", "/usr/share/fonts/truetype/dejavu"):
        for n in names:
            p = Path(base) / n
            if p.is_file():
                return ImageFont.truetype(str(p), size)
    return ImageFont.load_default()


def frame(path, scene, at, quality, say, style=None):
    """One frame by `reely preview`, cached by the file's contents and the request (and the style it is drawn in)."""
    src = ROOT / path
    req = (scene, at, quality) if style is None else (scene, at, quality, style)
    key = hashlib.sha1(src.read_bytes() + repr(req).encode()).hexdigest()[:16]
    png = CACHE / f"{src.name.split('.')[0]}-{scene}-{key}.png"
    if png.is_file():
        return png
    CACHE.mkdir(parents=True, exist_ok=True)
    cmd = [sys.executable, str(ROOT / "reely.py"), "preview", str(src), "--out", str(png), "--no-validate"]
    if scene is not None:
        cmd += ["--scene", str(scene)]
    if at is not None:
        cmd += ["--at", str(at)]
    if quality:
        cmd += ["--quality", quality]
    if style:
        cmd += ["--style", style]
    say(f"  · {path} scene {scene}{'' if at is None else ' at ' + str(at)}")
    r = subprocess.run(cmd, cwd=str(ROOT), capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0 or not png.is_file():
        raise SystemExit(f"✗ gallery: {path} scene {scene} could not be drawn:\n  " + "\n  ".join((r.stderr or r.stdout).strip().splitlines()[-6:]))
    return png


def panel(name, spec, say=print):
    from PIL import Image, ImageDraw
    cols, w = spec["cols"], spec["tile"]
    h = round(w * 1920 / 1080)
    cap, gap, pad = 34, 12, 12
    tiles = spec["tiles"]
    rows = (len(tiles) + cols - 1) // cols
    W = pad * 2 + cols * w + (cols - 1) * gap
    H = pad * 2 + rows * (h + cap) + (rows - 1) * gap
    sheet = Image.new("RGB", (W, H), (16, 18, 24))
    d = ImageDraw.Draw(sheet)
    f = font(17, bold=True)
    for i, (path, scene, at, caption, quality, *zoom) in enumerate(tiles):
        im = Image.open(frame(path, scene, at, quality, say)).convert("RGB")
        if zoom:  # (factor, centre x, centre y): a closer crop of the same 9:16 frame
            z, cx, cy = zoom[0]
            cw, ch = im.width / z, im.height / z
            x0 = min(max(0, cx * im.width - cw / 2), im.width - cw)
            y0 = min(max(0, cy * im.height - ch / 2), im.height - ch)
            im = im.crop((round(x0), round(y0), round(x0 + cw), round(y0 + ch)))
        im = im.resize((w, h), Image.LANCZOS)
        x = pad + (i % cols) * (w + gap)
        y = pad + (i // cols) * (h + cap + gap)
        sheet.paste(im, (x, y))
        tw = d.textlength(caption, font=f)
        d.text((x + (w - tw) / 2, y + h + 8), caption, font=f, fill=(232, 234, 240))
    OUT.mkdir(parents=True, exist_ok=True)
    out = OUT / f"readme-{name}.webp"
    sheet.save(out, "WEBP", quality=82, method=6)
    say(f"✓ {out.relative_to(ROOT)} · {W}×{H} · {out.stat().st_size // 1024} KB")
    return out


def tool_image(name, say=print):
    """The picture a director tool writes for the yawn video, re-encoded for the README."""
    from PIL import Image
    words, img, keep = TOOLS[name]
    stem = Path(TOOL_VIDEO).name.split(".")[0]
    src = ROOT / "out" / stem / img
    if not src.is_file():
        say(f"  · reely {' '.join(words)} {TOOL_VIDEO}")
        subprocess.run([sys.executable, str(ROOT / "reely.py")] + words + [str(ROOT / TOOL_VIDEO)], cwd=str(ROOT),
                       capture_output=True, text=True)
    if not src.is_file():
        raise SystemExit(f"✗ gallery: reely {' '.join(words)} wrote no {src}")
    im = Image.open(src).convert("RGB")
    if keep and im.height > keep:
        im = im.crop((0, 0, im.width, keep))
    if im.width > 1600:
        im = im.resize((1600, round(im.height * 1600 / im.width)), Image.LANCZOS)
    out = OUT / f"readme-{name}.webp"
    im.save(out, "WEBP", quality=84, method=6)
    say(f"✓ {out.relative_to(ROOT)} · {im.width}×{im.height} · {out.stat().st_size // 1024} KB")
    return out


# ══════════════════════════ the hero and the swatches: vector, light and dark ══════════════════════════
THEMES = {
    "dark": {"bg0": "#0b0c14", "bg1": "#151729", "ink": "#f4f1ea", "muted": "#9aa0b4", "line": "#2a2d42",
             "card": "#171a2c", "code": "#c9cde0", "dim": "#5d6380", "blob": 0.55},
    "light": {"bg0": "#fffaf2", "bg1": "#f3ecff", "ink": "#16131f", "muted": "#5d5a6e", "line": "#e4dcd0",
              "card": "#ffffff", "code": "#2d2a3e", "dim": "#a39cb0", "blob": 0.38},
}
HERO_PALETTES = ["sunset", "electric", "forest", "candy", "ocean", "luxe", "citrus"]


def _esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _palettes():
    import json
    return json.loads((ROOT / "palettes.json").read_text(encoding="utf-8"))


def _mini_scene(pal, w, h, idx):
    """A 9:16 card in a palette: sky, a sun, a hill, a title, a caption chip — an abstract Reely frame."""
    c = pal["colors"]
    sky0, sky1 = (pal.get("moods") or {}).get("warm", [pal["paper"], c[5]])
    g = f"m{idx}"
    s = [f'<defs><linearGradient id="{g}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{sky0}"/>'
         f'<stop offset="1" stop-color="{sky1}"/></linearGradient>'
         f'<clipPath id="{g}c"><rect width="{w}" height="{h}" rx="{w * 0.11:.1f}"/></clipPath></defs>',
         f'<g clip-path="url(#{g}c)">',
         f'<rect width="{w}" height="{h}" fill="url(#{g}s)"/>',
         f'<circle cx="{w * 0.66:.1f}" cy="{h * 0.42:.1f}" r="{w * 0.2:.1f}" fill="{c[2]}">'
         f'<animate attributeName="cy" values="{h * 0.44:.1f};{h * 0.38:.1f};{h * 0.44:.1f}" dur="{6 + idx % 3}s" repeatCount="indefinite"/></circle>',
         f'<ellipse cx="{w * 0.2:.1f}" cy="{h * 0.86:.1f}" rx="{w * 0.85:.1f}" ry="{h * 0.2:.1f}" fill="{c[0]}"/>',
         f'<ellipse cx="{w * 0.95:.1f}" cy="{h * 0.93:.1f}" rx="{w * 0.7:.1f}" ry="{h * 0.17:.1f}" fill="{c[4]}"/>',
         f'<rect x="{w * 0.16:.1f}" y="{h * 0.12:.1f}" width="{w * 0.68:.1f}" height="{h * 0.045:.1f}" rx="{h * 0.022:.1f}" fill="{pal["ink"]}"/>',
         f'<rect x="{w * 0.26:.1f}" y="{h * 0.185:.1f}" width="{w * 0.48:.1f}" height="{h * 0.045:.1f}" rx="{h * 0.022:.1f}" fill="{pal["accent"]}"/>',
         f'<rect x="{w * 0.22:.1f}" y="{h * 0.7:.1f}" width="{w * 0.56:.1f}" height="{h * 0.06:.1f}" rx="{h * 0.03:.1f}" fill="#000" opacity=".55"/>',
         f'<rect x="{w * 0.28:.1f}" y="{h * 0.722:.1f}" width="{w * 0.26:.1f}" height="{h * 0.016:.1f}" rx="{h * 0.008:.1f}" fill="#fff"/>',
         f'<rect x="{w * 0.57:.1f}" y="{h * 0.722:.1f}" width="{w * 0.15:.1f}" height="{h * 0.016:.1f}" rx="{h * 0.008:.1f}" fill="{pal["accent"]}"/>',
         f'<rect x="0" y="{h - 5:.1f}" width="{w}" height="5" fill="#fff" opacity=".25"/>',
         f'<rect x="0" y="{h - 5:.1f}" width="{w}" height="5" fill="{pal["accent"]}">'
         f'<animate attributeName="width" values="0;{w}" dur="{5 + idx % 4}s" repeatCount="indefinite"/></rect>',
         '</g>']
    return "".join(s)


def hero_svg(theme, say=print):
    """docs/img/hero-<theme>.svg."""
    out = OUT / f"hero-{theme}.svg"
    out.write_text(hero_svg_text(theme), encoding="utf-8")
    say(f"✓ {out.relative_to(ROOT)} · {out.stat().st_size // 1024} KB")
    return out


def hero_svg_text(theme):
    """The hero: the wordmark, the pitch, a scene file's lines, a fan of frames in six palettes, a timeline with its playhead."""
    t = THEMES[theme]
    pals = _palettes()
    W, H = 1280, 500
    sans = "Inter,ui-sans-serif,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif"
    mono = "ui-monospace,SFMono-Regular,Menlo,Consolas,'DejaVu Sans Mono',monospace"
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" '
         f'aria-label="Reely: write a video as data, get a finished one back">',
         '<defs>',
         f'<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{t["bg0"]}"/><stop offset="1" stop-color="{t["bg1"]}"/></linearGradient>',
         '<linearGradient id="word" x1="0" y1="0" x2="1" y2="0" gradientUnits="objectBoundingBox">'
         '<stop offset="0" stop-color="#ffb347"/><stop offset=".35" stop-color="#ff5e8a"/><stop offset=".7" stop-color="#8a6cff"/><stop offset="1" stop-color="#3ec7ff"/>'
         '<animateTransform attributeName="gradientTransform" type="translate" values="-0.25 0;0.25 0;-0.25 0" dur="9s" repeatCount="indefinite"/>'
         '</linearGradient>']
    for i, (cx, cy, col) in enumerate(((180, 90, "#ff5e8a"), (620, 470, "#ffb347"), (1150, 120, "#3ec7ff"), (900, 420, "#8a6cff"))):
        o.append(f'<radialGradient id="b{i}"><stop offset="0" stop-color="{col}" stop-opacity="{t["blob"]}"/><stop offset="1" stop-color="{col}" stop-opacity="0"/></radialGradient>')
    o += ['<clipPath id="frame"><rect width="1280" height="500" rx="28"/></clipPath>',
          '<filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="14" stdDeviation="14" flood-color="#000" flood-opacity=".35"/></filter>',
          '<style>@media (prefers-reduced-motion:reduce){*{animation:none!important}}'
          '.bob{animation:bob 6s ease-in-out infinite}@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}'
          '.d1{animation-delay:-1s}.d2{animation-delay:-2s}.d3{animation-delay:-3s}.d4{animation-delay:-4s}.d5{animation-delay:-5s}.d6{animation-delay:-1.5s}'
          '.blink{animation:bl 1.1s steps(1) infinite}@keyframes bl{50%{opacity:0}}</style>',
          '</defs>',
          '<g clip-path="url(#frame)">',
          f'<rect width="{W}" height="{H}" fill="url(#bg)"/>']
    for i, (cx, cy, col) in enumerate(((180, 90, ""), (620, 470, ""), (1150, 120, ""), (900, 420, ""))):
        dx, dy = (60, 30) if i % 2 else (-50, 40)
        o.append(f'<circle cx="{cx}" cy="{cy}" r="330" fill="url(#b{i})"><animateTransform attributeName="transform" type="translate" '
                 f'values="0 0;{dx} {dy};0 0" dur="{14 + 3 * i}s" repeatCount="indefinite"/></circle>')
    # a fine dot grid
    o.append(f'<g fill="{t["muted"]}" opacity=".18">' + "".join(
        f'<circle cx="{x}" cy="{y}" r="1.2"/>' for x in range(40, W, 40) for y in range(40, H, 40)) + '</g>')
    # the words
    o += [f'<text x="76" y="112" font-family="{mono}" font-size="17" letter-spacing="3" fill="{t["muted"]}">SCENE FILE  →  VIDEO</text>',
          f'<text x="68" y="252" font-family="{sans}" font-weight="800" font-size="150" letter-spacing="-6" fill="url(#word)">Reely</text>',
          f'<text x="76" y="316" font-family="{sans}" font-weight="700" font-size="34" fill="{t["ink"]}">Write the video as data.</text>',
          f'<text x="76" y="358" font-family="{sans}" font-weight="700" font-size="34" fill="{t["ink"]}">Get a finished one back.</text>',
          f'<text x="76" y="404" font-family="{sans}" font-size="19" fill="{t["muted"]}">Narrated, scored, animated, cut, judged and delivered —</text>',
          f'<text x="76" y="430" font-family="{sans}" font-size="19" fill="{t["muted"]}">in 9:16, 16:9 or 1:1, in two dozen looks — or invent one.</text>']
    # the scene-file chip
    o += [f'<g transform="translate(548 46)"><rect width="300" height="112" rx="14" fill="{t["card"]}" stroke="{t["line"]}" opacity=".94" filter="url(#sh)"/>',
          f'<circle cx="20" cy="18" r="4.5" fill="#ff5f57"/><circle cx="34" cy="18" r="4.5" fill="#febc2e"/><circle cx="48" cy="18" r="4.5" fill="#28c840"/>',
          f'<text x="66" y="22" font-family="{mono}" font-size="11" fill="{t["dim"]}">fizz.scene.js</text>',
          f'<text font-family="{mono}" font-size="13" fill="{t["code"]}">'
          f'<tspan x="18" y="48"><tspan fill="#ff5e8a">title</tspan>: \'Why does soda <tspan fill="#ffb347">*fizz?*</tspan>\',</tspan>'
          f'<tspan x="18" y="68"><tspan fill="#ff5e8a">say</tspan>: \'Crack it open…\',</tspan>'
          f'<tspan x="18" y="88"><tspan fill="#ff5e8a">block</tspan>: {{ type: <tspan fill="#3ec7ff">\'liquid\'</tspan> }}</tspan></text>',
          f'<rect x="222" y="77" width="8" height="15" fill="{t["code"]}" class="blink"/></g>']
    # the fan of frames
    cw, ch = 132, 235
    xs = [640, 735, 830, 925, 1020, 1115]
    names = HERO_PALETTES[:6]
    for i, (x, n) in enumerate(zip(xs, names)):
        y = 200 - (i % 2) * 26
        rot = (i - 2.5) * 3.2
        o.append(f'<g transform="translate({x} {y}) rotate({rot:.1f} {cw / 2} {ch})"><g class="bob d{i % 6 + 1}" filter="url(#sh)">'
                 + _mini_scene(pals[n], cw, ch, i) + '</g></g>')
    # the timeline: scenes, a playhead, a waveform
    tx, ty, tw = 560, 472, 660
    widths = [0.11, 0.08, 0.15, 0.09, 0.13, 0.1, 0.12, 0.07, 0.15]
    o.append(f'<g transform="translate({tx} {ty})">')
    x = 0.0
    cols = ["#ff5e8a", "#ffb347", "#8a6cff", "#3ec7ff", "#28c8a0", "#ff5e8a", "#ffb347", "#8a6cff", "#3ec7ff"]
    for wv, col in zip(widths, cols):
        ww = wv * tw / sum(widths) * 1.0
        o.append(f'<rect x="{x + 2:.1f}" y="0" width="{ww - 4:.1f}" height="10" rx="5" fill="{col}" opacity=".85"/>')
        x += ww
    for k in range(66):
        hh = 2 + 7 * abs(((k * 37) % 23) / 23 - 0.5) * 2
        o.append(f'<rect x="{k * 10:.1f}" y="{-8 - hh:.1f}" width="5" height="{hh:.1f}" rx="2.5" fill="{t["muted"]}" opacity=".45">'
                 f'<animate attributeName="opacity" values=".25;.75;.25" dur="{1.2 + (k % 5) * 0.23:.2f}s" repeatCount="indefinite"/></rect>')
    o.append(f'<g><rect x="-1.5" y="-28" width="3" height="44" rx="1.5" fill="{t["ink"]}"/><circle cx="0" cy="-30" r="6" fill="{t["ink"]}"/>'
             f'<animateTransform attributeName="transform" type="translate" values="0 0;{tw} 0" dur="10s" repeatCount="indefinite"/></g>')
    o.append('</g>')
    o += ['</g>', f'<rect x=".5" y=".5" width="{W - 1}" height="{H - 1}" rx="28" fill="none" stroke="{t["line"]}"/>', '</svg>']
    return "\n".join(o) + "\n"


def palettes_svg(say=print):
    """docs/img/palettes.svg."""
    out = OUT / "palettes.svg"
    out.write_text(palettes_svg_text(), encoding="utf-8")
    say(f"✓ {out.relative_to(ROOT)} · {out.stat().st_size // 1024} KB")
    return out


def palettes_svg_text():
    """Every palette as a card in its own paper and ink (it reads on a light and a dark page alike)."""
    pals = _palettes()
    sans = "Inter,ui-sans-serif,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif"
    cols, cw, chh, gap = 3, 408, 92, 16
    names = list(pals)
    rows = (len(names) + cols - 1) // cols
    W, H = cols * cw + (cols - 1) * gap, rows * chh + (rows - 1) * gap
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="Every palette in palettes.json as a row of swatches">']
    for i, n in enumerate(names):
        p = pals[n]
        x, y = (i % cols) * (cw + gap), (i // cols) * (chh + gap)
        bg, ink = p["paper"], p["ink"]
        if p.get("moods"):  # a dark palette: its ground is dark
            bg, ink = p["moods"]["night"][0], p["paper"]
        o.append(f'<g transform="translate({x} {y})"><rect width="{cw}" height="{chh}" rx="16" fill="{bg}" stroke="#000" stroke-opacity=".08"/>')
        o.append(f'<text x="20" y="36" font-family="{sans}" font-weight="800" font-size="21" fill="{ink}">{_esc(n)}</text>')
        o.append(f'<text x="20" y="60" font-family="{sans}" font-size="12.5" fill="{ink}" opacity=".7">{_esc(p["about"][:44])}</text>')
        sw = 30
        for k, c in enumerate(p["colors"]):
            o.append(f'<rect x="{20 + k * (sw + 4)}" y="70" width="{sw}" height="10" rx="5" fill="{c}"/>')
        o.append(f'<circle cx="{cw - 46}" cy="46" r="26" fill="{p["accent"]}"/>'
                 f'<circle cx="{cw - 46}" cy="46" r="26" fill="none" stroke="{ink}" stroke-opacity=".12" stroke-width="2"/></g>')
    o.append('</svg>')
    return "\n".join(o) + "\n"


# ══════════════════════════ moving pictures: clips of real proxies, the style wall ══════════════════════════
# A clip: (scene file, start s, seconds, label or None). Every clip is cut from the file's proxy record
# (out/<name>/<name>.proxy.mp4, `reely render --proxy`, made when missing) at FPS, and the loop closes with a
# crossfade of its last LOOP_FADE frames into its first, so a tile never jumps.
FPS = 12
LOOP_FADE = 5
ANIMS = {
    "reel": {
        "about": "the hero reel: six stylised videos playing, cut from their proxy records",
        "cols": 6, "tile": (198, 352), "gap": 14, "dur": 4.0,
        "clips": [
            ("videos/fizz.scene.js", 27.5, "papercut"),
            ("videos/neuron.scene.js", 36.5, "neon"),
            ("videos/tap.scene.js", 0.4, "isometric"),
            ("showreel/08-twoworlds.scene.js", 4.0, "pixel"),
            ("videos/honey.scene.js", 23.5, "watercolor"),
            ("videos/faceid.scene.js", 10.0, "dotmatrix"),
        ],
    },
    "demo": {
        "about": "the scene beside its code: videos/fizz.scene.js, the glass that fills on a word",
        "cols": 1, "tile": (300, 533), "gap": 0, "dur": 5.0,
        "clips": [("videos/fizz.scene.js", 27.8, None)],
    },
    "card-camera": {
        "about": "a camera and cuts that move: a push on the storm, a paper fold, a zoom-through",
        "cols": 3, "tile": (150, 267), "gap": 10, "dur": 4.0,
        "clips": [("showreel/05-camera.scene.js", 0.0, None), ("tests/cuts.scene.js", 5.0, None), ("tests/cuts.scene.js", 26.5, None)],
    },
    "card-type": {
        "about": "kinetic type on the narration's words",
        "cols": 3, "tile": (150, 267), "gap": 10, "dur": 4.0,
        "clips": [("tests/kinetic.scene.js", 0.2, None), ("showreel/04-stop.scene.js", 13.0, None), ("showreel/02-hit.scene.js", 1.5, None)],
    },
    "card-fx": {
        "about": "particles, liquid and light: confetti on a counter, a lava lamp, petals in the wind",
        "cols": 3, "tile": (150, 267), "gap": 10, "dur": 4.0,
        "clips": [("tests/fx.scene.js", 0.5, None), ("tests/fx.scene.js", 26.0, None), ("tests/fx.scene.js", 32.0, None)],
    },
    "card-loop": {
        "about": "loops, droste and the beat: a seamless lighthouse, the video inside itself, hills that pulse",
        "cols": 3, "tile": (150, 267), "gap": 10, "dur": 4.0,
        "clips": [("showreel/01-lighthouse.scene.js", 0.0, None), ("tests/droste.scene.js", 0.0, None), ("showreel/07-pulse.scene.js", 14.0, None)],
    },
}
WALL_TIMES = (5.4, 43.9, 74.6)  # the three moments styles.py draws of videos/sky.scene.js
WALL_STYLES = ["flat", "watercolor", "papercut", "neon", "noir", "pixel", "halftone", "woodcut",
               "origami", "isometric", "blueprint", "chalkboard", "glossy", "glass", "stainedglass", "retro",
               "swiss", "thermal", "dotmatrix", "lineart", "riso", "space", "three3d", "genome:zuba"]


def proxy(path, say=print):
    """The proxy record of a scene file, rendered when missing."""
    stem = Path(path).name.split(".")[0]
    mp4 = ROOT / "out" / stem / f"{stem}.proxy.mp4"
    if not mp4.is_file():
        say(f"  · reely render {path} --proxy")
        r = subprocess.run([sys.executable, str(ROOT / "reely.py"), "render", str(ROOT / path), "--proxy"], cwd=str(ROOT),
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
        if r.returncode != 0 or not mp4.is_file():
            raise SystemExit(f"✗ gallery: {path} has no proxy record:\n  " + "\n  ".join((r.stderr or r.stdout).strip().splitlines()[-6:]))
    return mp4


def clip(path, t0, dur, size, say=print):
    """Frames of the proxy from t0, at FPS and size (w, h), LOOP_FADE more than the loop needs."""
    from PIL import Image
    w, h = size
    n = round(dur * FPS) + LOOP_FADE
    r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t0:.3f}", "-i", str(proxy(path, say)), "-frames:v", str(n),
                        "-vf", f"fps={FPS},scale={w}:{h}:flags=lanczos", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                       capture_output=True, check=True)
    k = w * h * 3
    frames = [Image.frombytes("RGB", (w, h), r.stdout[i * k:(i + 1) * k]) for i in range(len(r.stdout) // k)]
    if len(frames) < n:
        raise SystemExit(f"✗ gallery: {path} from {t0} s gave {len(frames)} of {n} frames")
    m = n - LOOP_FADE
    out = frames[:m]
    for i in range(LOOP_FADE):  # the loop's seam: the frames after the end fade into the first ones
        out[i] = Image.blend(frames[m + i], frames[i], (i + 1) / (LOOP_FADE + 1))
    return out


def _round_mask(size, r):
    from PIL import Image, ImageDraw
    s = 3
    m = Image.new("L", (size[0] * s, size[1] * s), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size[0] * s - 1, size[1] * s - 1), r * s, fill=255)
    return m.resize(size, Image.LANCZOS)


def _chip(im, text, x, y, size=15):
    """A dark pill with white words: it reads over any frame, on a light page or a dark one."""
    from PIL import Image, ImageDraw
    f = font(size, bold=True)
    d = ImageDraw.Draw(im)
    tw = d.textlength(text, font=f)
    ov = Image.new("RGBA", im.size, (0, 0, 0, 0))
    ImageDraw.Draw(ov).rounded_rectangle((x, y, x + tw + 20, y + size + 13), (size + 13) // 2, fill=(10, 10, 16, 190))
    im.alpha_composite(ov)
    ImageDraw.Draw(im).text((x + 10, y + 5), text, font=f, fill=(255, 255, 255, 255))


def _save_anim(frames, out, quality, say, fps=None):
    frames[0].save(out, "WEBP", save_all=True, append_images=frames[1:], duration=round(1000 / (fps or FPS)), loop=0,
                   quality=quality, method=6, minimize_size=True, allow_mixed=False)
    say(f"✓ {out.relative_to(ROOT)} · {frames[0].width}×{frames[0].height} · {len(frames)} frames · {out.stat().st_size // 1024} KB")
    return out


def anim(name, say=print):
    """docs/img/<name>.webp: clips side by side on a transparent ground, rounded, labelled in a chip."""
    from PIL import Image
    spec = ANIMS[name]
    (w, h), gap, cols = spec["tile"], spec["gap"], spec["cols"]
    rows = (len(spec["clips"]) + cols - 1) // cols
    W, H = cols * w + (cols - 1) * gap, rows * h + (rows - 1) * gap
    clips = [clip(p, t0, spec["dur"], (w, h), say) for p, t0, _ in spec["clips"]]
    mask = _round_mask((w, h), max(10, w // 14))
    out = []
    for i in range(len(clips[0])):
        im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for j, (c, (_, _, label)) in enumerate(zip(clips, spec["clips"])):
            x, y = (j % cols) * (w + gap), (j // cols) * (h + gap)
            tile = c[i].convert("RGBA")
            tile.putalpha(mask)
            im.alpha_composite(tile, (x, y))
            if label:
                _chip(im, label, x + 10, y + h - 40)
        out.append(im)
    OUT.mkdir(parents=True, exist_ok=True)
    return _save_anim(out, OUT / f"{name}.webp", spec.get("quality", 72), say)


def style_wall(say=print):
    """docs/img/styles-wall.webp: every 2D style drawing videos/sky.scene.js, each tile turning through its three
    moments, a wipe of cuts running across the wall between them."""
    from PIL import Image
    cols, w, gap = 8, 150, 10
    h = round(w * 1920 / 1080)
    rows = (len(WALL_STYLES) + cols - 1) // cols
    W, H = cols * w + (cols - 1) * gap, rows * h + (rows - 1) * gap
    hold = 20  # frames each moment holds; then a wipe of hard cuts runs across the wall, one column a frame
    stills = []
    for s in WALL_STYLES:
        stills.append([Image.open(frame("videos/sky.scene.js", None, t, "preview", say, style=s)).convert("RGB").resize((w, h), Image.LANCZOS)
                       for t in WALL_TIMES])
    mask = _round_mask((w, h), 12)
    tiles = {}

    def tile(j, k):
        if (j, k) not in tiles:
            t = stills[j][k].convert("RGBA")
            t.putalpha(mask)
            _chip(t, WALL_STYLES[j].replace("genome:", "genome: "), 8, h - 36, 13)
            tiles[j, k] = t
        return tiles[j, k]

    def picture(moment):  # moment(j): which of the three moments tile j shows
        im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for j in range(len(WALL_STYLES)):
            im.alpha_composite(tile(j, moment(j)), ((j % cols) * (w + gap), (j // cols) * (h + gap)))
        return im

    out = []
    for k in range(3):
        still = picture(lambda j: k)
        out += [still] * hold  # identical frames: the encoder merges them into one long one
        for c in range(cols):
            out.append(picture(lambda j: (k + 1) % 3 if j % cols <= c else k))
    return _save_anim(out, OUT / "styles-wall.webp", 80, say, fps=10)


# A still card: (a picture the gallery or a tool already wrote, the crop as fractions x0 y0 x1 y1), cover-fitted
# into a card the size of the moving ones at twice their resolution.
STILL_CARDS = {
    "card-blocks": ("docs/img/readme-blocks.webp", (0.0, 0.0, 0.6, 0.5)),
    "card-sound": ("docs/img/readme-tension.webp", (0.0, 0.0, 0.78, 1.0)),
    "card-studio": ("docs/img/studio.webp", (0.0, 0.0, 1.0, 0.62)),
    "card-judge": ("docs/img/sheet.webp", (0.0, 0.0, 1.0, 0.4)),
}
CARD = (940, 534)


def still_card(name, say=print):
    from PIL import Image, ImageOps
    src, (x0, y0, x1, y1) = STILL_CARDS[name]
    im = Image.open(ROOT / src).convert("RGB")
    im = im.crop((round(x0 * im.width), round(y0 * im.height), round(x1 * im.width), round(y1 * im.height)))
    im = ImageOps.fit(im, CARD, Image.LANCZOS, centering=(0.0, 0.0)).convert("RGBA")
    im.putalpha(_round_mask(CARD, 24))
    out = OUT / f"{name}.webp"
    im.save(out, "WEBP", quality=84, method=6)
    say(f"✓ {out.relative_to(ROOT)} · {CARD[0]}×{CARD[1]} · {out.stat().st_size // 1024} KB")
    return out


VECTORS = {"hero": "the hero banner, light and dark (vector, animated)", "palettes": "every palette as a swatch card (vector)"}


def main(argv=None):
    ap = argparse.ArgumentParser(description="the README's pictures → docs/img/")
    ap.add_argument("--only", help="comma-separated panels")
    ap.add_argument("--list", action="store_true")
    a = ap.parse_args(argv)
    names = list(VECTORS) + list(ANIMS) + ["styles-wall"] + list(STILL_CARDS) + list(PANELS) + list(TOOLS)
    if a.list:
        for n in VECTORS:
            print(f"{n:<12} {VECTORS[n]}")
        for n in ANIMS:
            print(f"{n:<12} {ANIMS[n]['about']} ({len(ANIMS[n]['clips'])} clips, animated)")
        print(f"{'styles-wall':<12} videos/sky.scene.js in {len(WALL_STYLES)} styles (animated)")
        for n in STILL_CARDS:
            print(f"{n:<12} a card cut from {STILL_CARDS[n][0]}")
        for n in PANELS:
            print(f"{n:<12} {PANELS[n]['about']} ({len(PANELS[n]['tiles'])} frames)")
        for n in TOOLS:
            print(f"{n:<12} reely {n} on {TOOL_VIDEO}")
        return 0
    want = [s.strip() for s in a.only.split(",")] if a.only else names
    bad = [n for n in want if n not in names]
    if bad:
        print(f"✗ gallery: no panel {', '.join(bad)} (have: {', '.join(names)})")
        return 2
    # the tool images and panels first: the still cards are cut from them
    for n in sorted(want, key=lambda n: n in STILL_CARDS):
        if n == "hero":
            hero_svg("dark"), hero_svg("light")
        elif n == "palettes":
            palettes_svg()
        elif n in ANIMS:
            anim(n)
        elif n == "styles-wall":
            style_wall()
        elif n in STILL_CARDS:
            still_card(n)
        elif n in PANELS:
            panel(n, PANELS[n])
        else:
            tool_image(n)
    return 0


if __name__ == "__main__":
    sys.exit(main())
