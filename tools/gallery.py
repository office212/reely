#!/usr/bin/env python3
"""
The README's pictures, made from the repository itself: every panel is a row (or rows) of frames that
`reely preview` draws from a scene file, labelled underneath, written as docs/img/readme-<panel>.webp.

    python3 tools/gallery.py                 # every panel
    python3 tools/gallery.py --only cast,blocks
    python3 tools/gallery.py --list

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


def frame(path, scene, at, quality, say):
    """One frame by `reely preview`, cached by the file's contents and the request."""
    src = ROOT / path
    key = hashlib.sha1(src.read_bytes() + repr((scene, at, quality)).encode()).hexdigest()[:16]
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


def main(argv=None):
    ap = argparse.ArgumentParser(description="the README's pictures → docs/img/readme-<panel>.webp")
    ap.add_argument("--only", help="comma-separated panels")
    ap.add_argument("--list", action="store_true")
    a = ap.parse_args(argv)
    names = list(PANELS) + list(TOOLS)
    if a.list:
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
    for n in want:
        panel(n, PANELS[n]) if n in PANELS else tool_image(n)
    return 0


if __name__ == "__main__":
    sys.exit(main())
