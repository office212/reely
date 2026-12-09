#!/usr/bin/env python3
"""
tools/genome.py — visual styles as data: invent one, breed two, extract one from a hand-written style.

    reely style invent --seed 7 [--name ember]          a random genome within readable bounds → styles/genomes/ember.json
    reely style breed flat woodcut --seed 3 [--name x]  mix two genomes (or hand-written styles, read as approximations) and mutate
    reely style sheet ember                             styles.py's contact sheet of the genome → out/genome-ember.png
    reely style show ember | list | check [name…]       print one, list them, validate them
    reely style distance ember                          its distance to every style and genome by its genes (exit 1 when it is not new)
    reely style distance [--check] [--palettes]         how far apart every style LOOKS, measured on pixels (tools/stylediff.py)
    reely style contrast [--styles a,b] [--palettes x,y] every style × palette × mood keeps titles and labels at 4.5 : 1 (tools/palettecheck.py)
    reely style library                                 docs/styles-library.md: every style's traits, its nearest look
    reely style differ [--last 3]                       the styles and palettes most unlike the last delivered videos

A video paints with one as  //@style genome:ember . styles/_genome.js renders any genome through the interface every
style implements (brushes, background per mood, texture, character, decoration, title, captions, transition, sound,
motion signature), so a genome video uses every engine feature unchanged. A genome never changes a hand-written style.

The genome (format reely-genome/1):
    palette     { name?, paper, ink, accent, colors: [6] } — always explicit colours (a palettes.json name is resolved)
    fonts       { display, body, weight } — families from fonts/fonts.json, the weight one the display face ships
    brush       { width 6–24, jitter 0–6, grain 0–0.5, edge clean|rough|torn|pixel, shadow 0–0.35, outline 0–9 }
    shape       { round 0–1, wobble 0–1 }
    flair       optional { shade none|hatch|dots|split, ground none|rays|arcs|blobs|stripes, groundAlpha 0.08–0.35,
                title plain|block|underline }: shading inside every shape, a large structure on the ground, the title's plate
    background  { kind gradient|bands|paper|grid|dots|noise, scale 40–160, alpha 0.02–0.1, angle −0.6–0.6, count 3–14,
                  ground bool, drift 0–30, moods: { <mood>: { kind, … } } }
    texture     { kind none|paper|grain|halftone|scanline, amount 0–0.3, mode static|live }
    motion      a motion signature (modules/motion.js fields)
    decoration  { kind none|confetti|sparkles|birds|bubbles|corners, density 0–1 }
    transition  { type <an existing transition>, duration 0.5–1.2, ease }
    title       { effect pop|slide|blur|fade, size 92–116, stroke 0.06–0.16 }
    character   { body <a kit body>, color 0–5 }
    sound       playful|glossy|electric|paper|print|chalk|chip|dark
Contrast rules (checked on every write): the text colour of each mood (ink on a light ground, paper on a dark one)
reaches 4.5 : 1 on both ends of the mood's gradient; the accent reaches 3 : 1 on every light mood.
"""
import argparse
import json
import math
import random
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GENOMES = ROOT / "styles" / "genomes"
FORMAT = "reely-genome/1"

EDGES = ("clean", "rough", "torn", "pixel")
BACKGROUNDS = ("gradient", "bands", "paper", "grid", "dots", "noise")
TEXTURES = ("none", "paper", "grain", "halftone", "scanline")
DECORATIONS = ("none", "confetti", "sparkles", "birds", "bubbles", "corners")
TRANSITIONS = ("wipe", "iris", "dissolve", "brush", "tear", "push", "slide", "dots", "pixels", "blinds", "clock", "scan", "split", "diamonds")
TITLE_EFFECTS = ("pop", "slide", "blur", "fade")
BODIES = ("squircle", "egg", "drop", "box", "bean", "ghost", "hex", "tri", "dome", "cloud", "gem", "pear")
SOUNDS = ("playful", "glossy", "electric", "paper", "print", "chalk", "chip", "dark")
MOODS = ("day", "warm", "cool", "night", "soft", "vivid")
EASES = ("outQuad", "outCubic", "outQuart", "outQuint", "outExpo", "outSine", "ioSine", "ioCubic", "ioQuart")
CAM_EASES = ("ioSine", "ioCubic", "ioQuart", "ioQuad")
ENTRANCES = ("pop", "rise", "fade", "bloom", "stamp", "step", "flicker")
# the optional `flair` section: what gives a genome a face of its own (absent: none of it, the genome paints as before)
SHADES = ("none", "hatch", "dots", "split")
GROUND_SHAPES = ("none", "rays", "arcs", "blobs", "stripes")
TITLE_PLATES = ("plain", "block", "underline")
TEXT_MIN, ACCENT_MIN = 4.5, 3.0  # the contrast bounds (the layout QA fails text under 3 : 1; a genome keeps a margin)

# (lo, hi) of every number; the key path is section.field
NUM = {
    "brush.width": (6, 24), "brush.jitter": (0, 6), "brush.grain": (0, 0.5), "brush.shadow": (0, 0.35), "brush.outline": (0, 9),
    "shape.round": (0, 1), "shape.wobble": (0, 1),
    "background.scale": (40, 160), "background.alpha": (0.02, 0.1), "background.angle": (-0.6, 0.6), "background.count": (3, 14),
    "background.drift": (0, 30),
    "texture.amount": (0, 0.3), "decoration.density": (0, 1),
    "transition.duration": (0.5, 1.2), "title.size": (92, 116), "title.stroke": (0.06, 0.16),
    "motion.enter": (0.35, 1.0), "motion.exit": (0.2, 0.65), "motion.overshoot": (0, 0.26), "motion.anticipation": (0, 0.15),
    "motion.settle": (0, 0.5), "motion.follow": (0.05, 0.2), "motion.stagger": (0.8, 1.4),
}
INTS = {"background.count", "character.color"}


class GenomeError(Exception):
    pass


# ══════════════════════════ colour (the engine's OKLab, WCAG contrast) ══════
def rgb(c):
    c = c.lstrip("#")
    if len(c) == 3:
        c = "".join(ch * 2 for ch in c)
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))


def to_hex(t):
    return "#" + "".join(f"{max(0, min(255, round(v))):02x}" for v in t)


def _s2l(v):
    v /= 255
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def _l2s(v):
    v = max(0.0, min(1.0, v))
    return 255 * (v * 12.92 if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055)


def to_lab(c):
    r, g, b = (_s2l(v) for v in rgb(c))
    l = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) ** (1 / 3)
    m = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) ** (1 / 3)
    s = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) ** (1 / 3)
    return (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s)


def from_lab(L):
    l = (L[0] + 0.3963377774 * L[1] + 0.2158037573 * L[2]) ** 3
    m = (L[0] - 0.1055613458 * L[1] - 0.0638541728 * L[2]) ** 3
    s = (L[0] - 0.0894841775 * L[1] - 1.291485548 * L[2]) ** 3
    return to_hex((_l2s(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
                   _l2s(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
                   _l2s(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)))


def mix(a, b, k):
    """Reel.mix: a perceptual (OKLab) blend, as hex."""
    A, B = to_lab(a), to_lab(b)
    return from_lab(tuple(x + (y - x) * k for x, y in zip(A, B)))


def oklch(L, C, h):
    return from_lab((L, C * math.cos(math.radians(h)), C * math.sin(math.radians(h))))


def lightness(c):
    return to_lab(c)[0]


def with_lightness(c, L):
    v = to_lab(c)
    return from_lab((L, v[1], v[2]))


def luminance(c):
    r, g, b = (_s2l(v) for v in rgb(c))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    x, y = sorted((luminance(a), luminance(b)), reverse=True)
    return (x + 0.05) / (y + 0.05)


def moods_of(p):
    """The mood grounds the engine's resolvePalette builds from a palette: {mood: (top, bottom)} — same formulas."""
    c, paper, ink = p["colors"], p["paper"], p["ink"]
    return {
        "day": (mix(paper, c[1], 0.36), mix(paper, c[1], 0.1)),
        "warm": (mix(paper, c[0], 0.36), mix(paper, c[2], 0.24)),
        "cool": (mix(paper, c[3], 0.36), mix(paper, c[3], 0.1)),
        "night": (mix(ink, c[4], 0.3), mix(ink, "#000000", 0.3)),
        "soft": (mix(paper, c[5], 0.26), mix(paper, c[0], 0.1)),
        "vivid": (mix(c[2], paper, 0.12), mix(c[0], paper, 0.3)),
    }
MOOD_SOURCES = {"day": [1], "warm": [0, 2], "cool": [3], "night": [4], "soft": [5, 0], "vivid": [2, 0]}  # the colours a mood is mixed from


def contrast_report(p):
    """[(mood, what, ratio, needed)] of every pair the rules judge; a mood is dark as in the engine (OKLab L of its top < 0.5)."""
    out = []
    for m, (top, bottom) in moods_of(p).items():
        dark = lightness(top) < 0.5
        text = p["paper"] if dark else p["ink"]
        for end, bg in (("top", top), ("bottom", bottom)):
            out.append((m, f"{'paper' if dark else 'ink'} on the {end}", contrast(text, bg), TEXT_MIN))
            if not dark:
                out.append((m, f"accent on the {end}", contrast(p["accent"], bg), ACCENT_MIN))
    return out


def contrast_problems(p):
    return [f"palette: {what} of the {m} mood is {r:.2f} : 1 — needs {need:g} : 1" for m, what, r, need in contrast_report(p) if r < need]


def repair_contrast(p):
    """Nudge a palette until every rule holds (ink darker, paper lighter, the accent deeper, a mood's colours lighter). Deterministic."""
    p = dict(p, colors=list(p["colors"]))
    for _ in range(80):
        bad = [(m, what) for m, what, r, need in contrast_report(p) if r < need]
        if not bad:
            return p
        m, what = bad[0]
        if what.startswith("accent"):  # a deeper accent down to a mid tone, then a lighter ground: the accent keeps its colour
            if lightness(p["accent"]) > 0.56:
                p["accent"] = with_lightness(p["accent"], lightness(p["accent"]) - 0.04)
            elif any(lightness(p["colors"][i]) < 0.9 for i in MOOD_SOURCES[m]):
                for i in MOOD_SOURCES[m]:
                    p["colors"][i] = with_lightness(p["colors"][i], min(0.95, lightness(p["colors"][i]) + 0.04))
            else:
                p["accent"] = with_lightness(p["accent"], lightness(p["accent"]) - 0.04)
        elif what.startswith("ink"):
            if lightness(p["ink"]) > 0.2:
                p["ink"] = mix(p["ink"], "#000000", 0.25)
            else:
                for i in MOOD_SOURCES[m]:
                    p["colors"][i] = with_lightness(p["colors"][i], min(0.97, lightness(p["colors"][i]) + 0.05))
                p["paper"] = mix(p["paper"], "#ffffff", 0.3)
        else:  # paper on a dark mood
            if lightness(p["paper"]) < 0.95:
                p["paper"] = mix(p["paper"], "#ffffff", 0.35)
            elif m == "night":
                p["ink"] = mix(p["ink"], "#000000", 0.25)
                p["colors"][4] = with_lightness(p["colors"][4], max(0.1, lightness(p["colors"][4]) - 0.06))
            else:  # a light mood that came out mid-grey: lift its colours
                for i in MOOD_SOURCES[m]:
                    p["colors"][i] = with_lightness(p["colors"][i], min(0.97, lightness(p["colors"][i]) + 0.06))
    raise GenomeError("the palette could not be brought to the contrast bounds: " + "; ".join(contrast_problems(p)))


# ══════════════════════════ fonts, palettes ═════════════════════════════════
def font_weights():
    """{family: [weights]} of fonts/fonts.json."""
    man = json.loads((ROOT / "fonts" / "fonts.json").read_text(encoding="utf-8"))
    out = {}
    for fam, v in man.items():
        faces = v if isinstance(v, list) else v.get("faces", [v]) if isinstance(v, dict) else []
        out[fam] = sorted({int(f.get("weight", 400)) for f in faces if isinstance(f, dict)}) or [400]
    return out


# readable display faces (a script or condensed novelty face at title size is the risk the bounds keep out) and body faces
DISPLAY = ("Fredoka", "Rubik", "Bebas Neue", "DM Serif Display", "Baloo 2", "Space Grotesk", "Playpen Sans", "Bangers", "Playfair Display",
           "Alfa Slab One", "Cinzel", "Josefin Sans", "Abril Fatface", "Nunito", "Varela Round", "Pixelify Sans", "Orbitron")
BODY = ("Nunito", "Rubik", "Fredoka", "Space Grotesk", "Varela Round", "Josefin Sans", "Baloo 2", "Comic Neue", "Patrick Hand", "JetBrains Mono")


def named_palettes():
    return json.loads((ROOT / "palettes.json").read_text(encoding="utf-8"))


def palette_from_name(name):
    pals = named_palettes()
    if name not in pals:
        raise GenomeError(f"palette {name!r} is not in palettes.json (have: {', '.join(pals)})")
    p = pals[name]
    cols = [p["colors"][i % len(p["colors"])] for i in range(6)]
    return {"name": name, "paper": p["paper"], "ink": p["ink"], "accent": p.get("accent", cols[0]), "colors": cols}


# ══════════════════════════ validation ══════════════════════════════════════
def _get(g, path):
    a, b = path.split(".")
    return (g.get(a) or {}).get(b)


def validate(g):
    """Every problem with a genome, one line each ([] when it is sound)."""
    out = []
    if not isinstance(g, dict):
        return ["a genome is a JSON object"]
    if g.get("format") != FORMAT:
        out.append(f"format must be {FORMAT!r}")
    if not isinstance(g.get("name"), str) or not re.fullmatch(r"[a-z][a-z0-9-]{1,31}", g.get("name") or ""):
        out.append("name: 2–32 characters, lower-case letters, digits and '-', starting with a letter")
    for sec in ("palette", "fonts", "brush", "shape", "background", "texture", "motion", "decoration", "transition", "title", "character"):
        if not isinstance(g.get(sec), dict):
            out.append(f"{sec}: missing (an object)")
    if out:
        return out
    hexre = re.compile(r"#[0-9a-fA-F]{6}")
    p = g["palette"]
    cols = p.get("colors")
    if not all(isinstance(p.get(k), str) and hexre.fullmatch(p[k]) for k in ("paper", "ink", "accent")) or not (
            isinstance(cols, list) and len(cols) == 6 and all(isinstance(c, str) and hexre.fullmatch(c) for c in cols)):
        out.append("palette: paper, ink, accent as #rrggbb and colors as six #rrggbb")
    else:
        if lightness(p["paper"]) <= lightness(p["ink"]):
            out.append("palette: paper must be lighter than ink")
        out += contrast_problems(p)
    weights = font_weights()
    f = g["fonts"]
    for k in ("display", "body"):
        if f.get(k) not in weights:
            out.append(f"fonts.{k}: {f.get(k)!r} is not a family in fonts/fonts.json")
    if f.get("display") in weights and f.get("weight") not in weights[f["display"]]:
        out.append(f"fonts.weight: {f.get('weight')!r} — {f.get('display')} ships {', '.join(map(str, weights[f['display']]))}")
    for path, (lo, hi) in NUM.items():
        v = _get(g, path)
        if path == "background.drift" and v is None:
            continue
        if not isinstance(v, (int, float)) or isinstance(v, bool) or not lo <= v <= hi:
            out.append(f"{path}: a number {lo:g}–{hi:g} (got {v!r})")
    for path, allowed in (("brush.edge", EDGES), ("background.kind", BACKGROUNDS), ("texture.kind", TEXTURES), ("decoration.kind", DECORATIONS),
                          ("transition.type", TRANSITIONS), ("transition.ease", EASES), ("title.effect", TITLE_EFFECTS), ("character.body", BODIES),
                          ("motion.ease", EASES), ("motion.entrance", ENTRANCES)):
        if _get(g, path) not in allowed:
            out.append(f"{path}: one of {', '.join(allowed)} (got {_get(g, path)!r})")
    if g["texture"].get("mode") not in ("static", "live"):
        out.append(f"texture.mode: static or live (got {g['texture'].get('mode')!r})")
    if g["motion"].get("twos") not in (False, 2, 3):
        out.append(f"motion.twos: false, 2 or 3 (got {g['motion'].get('twos')!r})")
    cam = g["motion"].get("camera")
    if not (isinstance(cam, dict) and cam.get("ease") in CAM_EASES and isinstance(cam.get("amount"), (int, float)) and 0.03 <= cam["amount"] <= 0.12):
        out.append(f"motion.camera: {{ ease: {'|'.join(CAM_EASES)}, amount: 0.03–0.12 }} (got {cam!r})")
    if not isinstance(g["background"].get("ground"), bool):
        out.append("background.ground: true or false")
    for m, rec in (g["background"].get("moods") or {}).items():
        if m not in MOODS:
            out.append(f"background.moods: {m!r} is not a mood ({', '.join(MOODS)})")
        elif not isinstance(rec, dict) or rec.get("kind", g["background"]["kind"]) not in BACKGROUNDS:
            out.append(f"background.moods.{m}: {{ kind: {'|'.join(BACKGROUNDS)} }}")
    if not (isinstance(g["character"].get("color"), int) and 0 <= g["character"]["color"] <= 5):
        out.append("character.color: a palette slot 0–5")
    if g.get("sound") not in SOUNDS:
        out.append(f"sound: one of {', '.join(SOUNDS)} (got {g.get('sound')!r})")
    fl = g.get("flair")
    if fl is not None:
        if not isinstance(fl, dict):
            out.append("flair: an object { shade, ground, groundAlpha, title }")
        else:
            for k, allowed in (("shade", SHADES), ("ground", GROUND_SHAPES), ("title", TITLE_PLATES)):
                if fl.get(k, allowed[0]) not in allowed:
                    out.append(f"flair.{k}: one of {', '.join(allowed)} (got {fl.get(k)!r})")
            ga = fl.get("groundAlpha", 0.2)
            if not isinstance(ga, (int, float)) or isinstance(ga, bool) or not 0.08 <= ga <= 0.35:
                out.append(f"flair.groundAlpha: a number 0.08–0.35 (got {ga!r})")
            extra = sorted(set(fl) - {"shade", "ground", "groundAlpha", "title"})
            if extra:
                out.append(f"flair: unknown key {extra[0]!r} (shade, ground, groundAlpha, title)")
    return out


def check(g):
    bad = validate(g)
    if bad:
        raise GenomeError(f"genome {g.get('name', '?') if isinstance(g, dict) else '?'}: " + "; ".join(bad))
    return g


# ══════════════════════════ invent ══════════════════════════════════════════
SYLLABLES = ("ka", "lo", "mi", "ra", "zu", "ven", "tor", "sil", "ba", "nek", "ul", "fi", "dra", "mo", "es", "quin", "ta", "ro", "vi", "lum")


def name_for(seed):
    r = random.Random(f"name:{seed}")
    return "".join(r.choice(SYLLABLES) for _ in range(r.choice((2, 3))))


def _num(r, path, lo=None, hi=None):
    a, b = NUM[path]
    v = r.uniform(a if lo is None else lo, b if hi is None else hi)
    return int(round(v)) if path in INTS else round(v, 3)


def random_palette(r):
    """Six colours around a hue scheme, a near-white paper and a near-black ink, then the contrast repair."""
    h = r.uniform(0, 360)
    scheme = r.choice(((0, 30, 60, 180, 210, 330), (0, 120, 240, 60, 180, 300), (0, 25, 180, 200, 220, 340), (0, 40, 80, 160, 260, 300)))
    cols = [oklch(r.uniform(0.55, 0.8), r.uniform(0.09, 0.17), (h + d) % 360) for d in scheme]
    cols[4] = oklch(r.uniform(0.3, 0.45), r.uniform(0.06, 0.12), (h + scheme[4]) % 360)  # night leans on slot 4: keep it deep
    paper = oklch(r.uniform(0.95, 0.985), r.uniform(0.005, 0.025), (h + r.choice((0, 30, 60))) % 360)
    ink = oklch(r.uniform(0.18, 0.27), r.uniform(0.02, 0.06), (h + r.choice((180, 210, 240, 0))) % 360)
    ha = (h + r.choice((0, 150, 180, 210))) % 360
    if 60 <= ha <= 140:  # a deep yellow is olive: an accent leans to orange or green instead
        ha = 40 if ha < 100 else 150
    accent = oklch(r.uniform(0.52, 0.6), r.uniform(0.15, 0.2), ha)
    return {"paper": paper, "ink": ink, "accent": accent, "colors": cols}


def random_motion(r):
    entrance = r.choice(ENTRANCES)
    over = r.choice((0, 0, round(r.uniform(0.04, 0.26), 3)))
    return {"ease": r.choice(EASES), "enter": _num(r, "motion.enter"), "exit": _num(r, "motion.exit"), "overshoot": over,
            "anticipation": round(r.uniform(0, 0.12), 3) if over else 0, "settle": round(r.uniform(0.3, 0.5), 3) if over > 0.12 else 0,
            "follow": _num(r, "motion.follow"), "twos": r.choice((False, False, 2, 3)) if entrance != "flicker" else False,
            "stagger": _num(r, "motion.stagger"), "entrance": entrance, "camera": {"ease": r.choice(CAM_EASES), "amount": round(r.uniform(0.04, 0.1), 3)}}


def invent(seed, name=None):
    """A random genome within the bounds; the same seed gives the same genome."""
    r = random.Random(f"invent:{seed}")
    weights = font_weights()
    pal = palette_from_name(r.choice(sorted(named_palettes()))) if r.random() < 0.4 else random_palette(r)
    display = r.choice([f for f in DISPLAY if f in weights])
    body = r.choice([f for f in BODY if f in weights])
    edge = r.choice(EDGES)
    g = {
        "format": FORMAT, "name": name or name_for(seed), "origin": {"invented": {"seed": seed}},
        "palette": repair_contrast(pal),
        "fonts": {"display": display, "body": body, "weight": max(weights[display])},
        "brush": {"width": _num(r, "brush.width"), "jitter": 0 if edge in ("clean", "pixel") else _num(r, "brush.jitter", 1),
                  "grain": r.choice((0, _num(r, "brush.grain"))), "edge": edge, "shadow": r.choice((0, _num(r, "brush.shadow", 0.1))),
                  "outline": r.choice((0, 0, _num(r, "brush.outline", 3)))},
        "shape": {"round": 0 if edge == "pixel" else _num(r, "shape.round"), "wobble": 0 if edge == "pixel" else round(r.uniform(0, 0.6), 3)},
        "background": {"kind": r.choice(BACKGROUNDS), "scale": _num(r, "background.scale"), "alpha": _num(r, "background.alpha"),
                       "angle": r.choice((0, _num(r, "background.angle"))), "count": _num(r, "background.count"), "ground": r.random() < 0.5,
                       "drift": 0, "moods": {"night": {"kind": r.choice(BACKGROUNDS)}} if r.random() < 0.5 else {}},
        "texture": {"kind": r.choice(TEXTURES), "amount": round(r.uniform(0.06, 0.22), 3), "mode": "static"},
        "motion": random_motion(r),
        "decoration": {"kind": r.choice(DECORATIONS), "density": round(r.uniform(0.3, 0.9), 3)},
        "transition": {"type": r.choice(("wipe", "iris", "dissolve", "brush", "tear", "dots", "pixels", "blinds", "diamonds", "scan", "split")),
                       "duration": _num(r, "transition.duration", 0.7, 1.0), "ease": r.choice(("ioCubic", "ioQuart", "ioSine"))},
        "title": {"effect": r.choice(TITLE_EFFECTS), "size": int(_num(r, "title.size")), "stroke": _num(r, "title.stroke")},
        "character": {"body": r.choice(BODIES), "color": r.randint(0, 5)},
        "sound": r.choice(SOUNDS),
    }
    # the flair genes come from a stream of their own, so everything above is the genome the seed always gave
    f = random.Random(f"flair:{seed}")
    g["flair"] = {"shade": "none" if edge == "pixel" else f.choice(SHADES[1:]), "ground": f.choice(GROUND_SHAPES[1:]),
                  "groundAlpha": round(f.uniform(0.16, 0.32), 3), "title": f.choice(TITLE_PLATES[1:])}
    if edge == "pixel":
        g["motion"]["twos"] = 3
        g["transition"]["type"] = "pixels"
    return check(g)


# ══════════════════════════ extract (a hand-written style, approximated) ════
# What the source does not say in one line: the brush, shape, background, texture and decoration of each 2D style, read off
# the style by eye. Fonts, the transition, the title effect, the palette and the motion signature come from the code.
TRAITS = {
    "flat": dict(edge="clean", width=14, jitter=0, grain=0, shadow=0.17, outline=0, round=0.85, wobble=0.15, bg="dots", tex="none", deco="confetti", body="squircle", sound="playful"),
    "watercolor": dict(edge="rough", width=12, jitter=2.5, grain=0.3, shadow=0, outline=0, round=0.9, wobble=0.5, bg="paper", tex="paper", deco="bubbles", body="drop", sound="paper"),
    "papercut": dict(edge="torn", width=14, jitter=2, grain=0.12, shadow=0.3, outline=0, round=0.6, wobble=0.2, bg="paper", tex="paper", deco="confetti", body="bean", sound="paper"),
    "neon": dict(edge="clean", width=10, jitter=0, grain=0, shadow=0, outline=0, round=0.8, wobble=0, bg="grid", tex="scanline", deco="sparkles", body="dome", sound="electric"),
    "retro": dict(edge="rough", width=14, jitter=1, grain=0.2, shadow=0.1, outline=3, round=0.5, wobble=0.1, bg="dots", tex="halftone", deco="corners", body="egg", sound="print"),
    "glossy": dict(edge="clean", width=16, jitter=0, grain=0, shadow=0.2, outline=0, round=1, wobble=0.05, bg="gradient", tex="none", deco="sparkles", body="drop", sound="glossy"),
    "blueprint": dict(edge="clean", width=8, jitter=0, grain=0, shadow=0, outline=4, round=0.3, wobble=0, bg="grid", tex="paper", deco="corners", body="box", sound="print"),
    "halftone": dict(edge="clean", width=16, jitter=0, grain=0.25, shadow=0.15, outline=8, round=0.6, wobble=0.05, bg="dots", tex="halftone", deco="corners", body="squircle", sound="playful"),
    "dotmatrix": dict(edge="pixel", width=10, jitter=0, grain=0, shadow=0, outline=0, round=0, wobble=0, bg="dots", tex="scanline", deco="corners", body="hex", sound="electric"),
    "chalkboard": dict(edge="rough", width=12, jitter=3, grain=0.35, shadow=0, outline=0, round=0.6, wobble=0.3, bg="noise", tex="grain", deco="none", body="bean", sound="chalk"),
    "pixel": dict(edge="pixel", width=12, jitter=0, grain=0, shadow=0.15, outline=0, round=0, wobble=0, bg="bands", tex="none", deco="sparkles", body="box", sound="chip"),
    "woodcut": dict(edge="rough", width=14, jitter=2.6, grain=0.2, shadow=0, outline=7, round=0.2, wobble=0.15, bg="bands", tex="grain", deco="birds", body="pear", sound="print"),
    "stainedglass": dict(edge="clean", width=12, jitter=0, grain=0.1, shadow=0, outline=8, round=0.3, wobble=0, bg="bands", tex="grain", deco="sparkles", body="gem", sound="glossy"),
    "origami": dict(edge="clean", width=12, jitter=0, grain=0.05, shadow=0.25, outline=0, round=0, wobble=0, bg="gradient", tex="paper", deco="birds", body="tri", sound="paper"),
    "noir": dict(edge="clean", width=12, jitter=0, grain=0.1, shadow=0.2, outline=0, round=0.5, wobble=0, bg="gradient", tex="grain", deco="none", body="egg", sound="dark"),
}


def motion_signatures():
    """modules/motion.js's SIGNATURES table, read from its source (each row is one line of a JS object literal)."""
    src = (ROOT / "modules" / "motion.js").read_text(encoding="utf-8")
    out = {}
    for m in re.finditer(r"^\s{4}(\w+): (\{ ease: .*\}),$", src, re.M):
        js = re.sub(r"(\w+):", r'"\1":', m.group(2).replace("'", '"'))
        out[m.group(1)] = json.loads(js)
    return out


def extract(style):
    """A genome approximating a hand-written 2D style (its fonts, palette, transition, title effect and motion are read from its code)."""
    if style not in TRAITS:
        raise GenomeError(f"{style!r}: no genome is known for it — a hand-written 2D style ({', '.join(TRAITS)}) or a genome in styles/genomes/")
    src = (ROOT / "styles" / f"{style}.js").read_text(encoding="utf-8")
    t = TRAITS[style]
    fonts = re.search(r"fonts\s*:\s*\{\s*display\s*:\s*'([^']+)'\s*,\s*body\s*:\s*'([^']+)'", src)
    weights = font_weights()
    display, body = (fonts.group(1), fonts.group(2)) if fonts else ("Rubik", "Rubik")
    tw = re.search(r"titleStyle\s*:\s*\{[^}]*?weight\s*:\s*(\d+)", src, re.S)
    weight = int(tw.group(1)) if tw and int(tw.group(1)) in weights.get(display, []) else max(weights.get(display, [400]))
    effect = re.search(r"titleStyle\s*:\s*\{[^}]*?effect\s*:\s*'(\w+)'", src, re.S)
    tr = re.search(r"transition\s*:\s*\{\s*type\s*:\s*'(\w+)'\s*,\s*duration\s*:\s*([\d.]+)\s*,\s*ease\s*:\s*'(\w+)'", src)

    def colour(key):
        m = re.search(rf"\b{key}\s*:\s*'(#[0-9a-fA-F]{{6}})'", src)
        return m.group(1).lower() if m else None
    hexes = [h.lower() for h in re.findall(r"'(#[0-9a-fA-F]{6})'", src)]
    paper, ink = colour("paper") or "#f6f1e7", colour("ink") or "#1d1d24"
    if lightness(paper) < lightness(ink):
        paper, ink = ink, paper
    if lightness(paper) < 0.85:  # a dark style's "paper" is its board: the genome keeps a light paper and lets night be the dark mood
        paper = mix(paper, "#ffffff", 0.85)
    arr = re.search(r"colors\s*:\s*\[([^\]]+)\]", src)
    cols = [c.lower() for c in re.findall(r"#[0-9a-fA-F]{6}", arr.group(1))] if arr else []
    cols += [h for h in hexes if h not in cols and h not in (paper, ink) and 0.35 < lightness(h) < 0.9]
    cols = (cols or ["#e4572e", "#4c9fd0", "#f3c13a", "#5fb37a", "#3d3b8e", "#e08db5"])
    cols = [cols[i % len(cols)] for i in range(6)]
    pal = repair_contrast({"name": style, "paper": paper, "ink": ink, "accent": colour("accent") or cols[0], "colors": cols})
    sig = motion_signatures().get(style)
    if not sig:
        raise GenomeError(f"modules/motion.js has no motion signature for {style!r}")
    sig = dict(sig, twos=sig.get("twos") if sig.get("twos") in (2, 3) else False)
    for k, (lo, hi) in NUM.items():  # the genome's bounds are narrower than the engine's: clamp into them
        a, b = k.split(".")
        if a == "motion" and isinstance(sig.get(b), (int, float)) and not isinstance(sig.get(b), bool):
            sig[b] = round(min(hi, max(lo, sig[b])), 3)
    if sig.get("ease") not in EASES:
        sig["ease"] = "outCubic"
    sig["camera"] = {"ease": (sig.get("camera") or {}).get("ease", "ioSine") if (sig.get("camera") or {}).get("ease") in CAM_EASES else "ioSine",
                     "amount": round(min(0.12, max(0.03, (sig.get("camera") or {}).get("amount", 0.07))), 3)}
    g = {
        "format": FORMAT, "name": style, "origin": {"extracted": style},
        "palette": pal,
        "fonts": {"display": display if display in weights else "Rubik", "body": body if body in weights else "Rubik", "weight": weight},
        "brush": {"width": t["width"], "jitter": t["jitter"], "grain": t["grain"], "edge": t["edge"], "shadow": t["shadow"], "outline": t["outline"]},
        "shape": {"round": t["round"], "wobble": t["wobble"]},
        "background": {"kind": t["bg"], "scale": 90, "alpha": 0.06, "angle": 0, "count": 8, "ground": style in ("flat", "woodcut", "papercut", "glossy"), "drift": 0, "moods": {}},
        "texture": {"kind": t["tex"], "amount": 0.14, "mode": "static"},
        "motion": sig,
        "decoration": {"kind": t["deco"], "density": 0.6},
        "transition": {"type": tr.group(1) if tr and tr.group(1) in TRANSITIONS else "wipe",
                       "duration": round(min(1.2, max(0.5, float(tr.group(2)))), 3) if tr else 0.85,
                       "ease": tr.group(3) if tr and tr.group(3) in EASES else "ioCubic"},
        "title": {"effect": effect.group(1) if effect and effect.group(1) in TITLE_EFFECTS else "fade", "size": 104, "stroke": 0.12},
        "character": {"body": t["body"], "color": 0},
        "sound": t["sound"],
    }
    return check(g)


# ══════════════════════════ breed ═══════════════════════════════════════════
def load(name):
    """A genome by name (styles/genomes/<name>.json), or a hand-written 2D style read as one."""
    path = GENOMES / f"{name}.json"
    if path.is_file():
        try:
            return check(json.loads(path.read_text(encoding="utf-8")))
        except json.JSONDecodeError as e:
            raise GenomeError(f"{path}: not JSON — {e}")
    if name in TRAITS:
        return extract(name)
    have = sorted(p.stem for p in GENOMES.glob("*.json")) if GENOMES.is_dir() else []
    raise GenomeError(f"no genome {name!r} (genomes: {', '.join(have) or 'none yet'}; hand-written styles: {', '.join(TRAITS)})")


def _blend(r, a, b, path):
    lo, hi = NUM[path]
    v = a + (b - a) * r.random()
    if r.random() < 0.3:  # mutate: ±15 % of the range
        v += (hi - lo) * r.uniform(-0.15, 0.15)
    v = min(hi, max(lo, v))
    return int(round(v)) if path in INTS else round(v, 3)


def breed(a, b, seed=0, name=None):
    """A child of two genomes: each gene from one parent or between them, then mutated. The same parents and seed give the same child."""
    r = random.Random(f"breed:{a['name']}:{b['name']}:{seed}")
    pick = lambda x, y: x if r.random() < 0.5 else y  # noqa: E731
    child = {"format": FORMAT, "name": name or f"{a['name'][:12]}-{b['name'][:12]}-{seed}"[:32].strip("-"),
             "origin": {"bred": {"a": a["name"], "b": b["name"], "seed": seed}}}
    pa, pb = a["palette"], b["palette"]  # palette: the grounds of one parent, the colours crossed slot by slot
    base = pick(pa, pb)
    cols = [pick(x, y) for x, y in zip(pa["colors"], pb["colors"])]
    if r.random() < 0.2:  # mutation: the whole set turns on the hue wheel
        turn = r.uniform(-40, 40)
        cols = [oklch(to_lab(c)[0], math.hypot(*to_lab(c)[1:]), (math.degrees(math.atan2(to_lab(c)[2], to_lab(c)[1])) + turn) % 360) for c in cols]
    child["palette"] = repair_contrast({"paper": base["paper"], "ink": base["ink"], "accent": pick(pa["accent"], pb["accent"]), "colors": cols})
    child["fonts"] = dict(pick(a["fonts"], b["fonts"]))
    if r.random() < 0.5:  # the body face of the other parent
        child["fonts"]["body"] = pick(a["fonts"]["body"], b["fonts"]["body"])
    for sec in ("brush", "shape", "background", "texture", "motion", "decoration", "transition", "title", "character"):
        x, y = a[sec], b[sec]
        out = {}
        for k in list(dict.fromkeys(list(x) + list(y))):
            path = f"{sec}.{k}"
            vx, vy = x.get(k, y.get(k)), y.get(k, x.get(k))
            if path in NUM:
                out[k] = _blend(r, vx, vy, path)
            elif k == "camera":
                out[k] = {"ease": pick(vx["ease"], vy["ease"]), "amount": round(min(0.12, max(0.03, (vx["amount"] + vy["amount"]) / 2 + r.uniform(-0.01, 0.01))), 3)}
            else:
                out[k] = pick(vx, vy)
        child[sec] = out
    child["sound"] = pick(a["sound"], b["sound"])
    if a.get("flair") or b.get("flair"):  # a hand-written parent has none; two parents without it breed a child without it
        fa, fb = a.get("flair") or b["flair"], b.get("flair") or a["flair"]
        child["flair"] = {k: pick(fa.get(k, d), fb.get(k, d)) for k, d in (("shade", "none"), ("ground", "none"), ("groundAlpha", 0.2), ("title", "plain"))}
    for path, allowed in (("brush.edge", EDGES), ("background.kind", BACKGROUNDS), ("texture.kind", TEXTURES), ("decoration.kind", DECORATIONS),
                          ("title.effect", TITLE_EFFECTS), ("character.body", BODIES)):
        if r.random() < 0.1:  # mutation: a gene neither parent had
            s, k = path.split(".")
            child[s][k] = r.choice(allowed)
    if child["brush"]["edge"] == "pixel":
        child["shape"]["round"] = 0
    if child["motion"]["entrance"] == "flicker":
        child["motion"]["twos"] = False
    w = font_weights()
    if child["fonts"]["weight"] not in w.get(child["fonts"]["display"], []):
        child["fonts"]["weight"] = max(w.get(child["fonts"]["display"], [400]))
    return check(child)


# ══════════════════════════ files and the build ═════════════════════════════
def save(g, force=False):
    check(g)
    GENOMES.mkdir(parents=True, exist_ok=True)
    path = GENOMES / f"{g['name']}.json"
    if path.exists() and not force:
        raise GenomeError(f"{path.relative_to(ROOT)} exists — pick another --name or add --force")
    path.write_text(json.dumps(g, indent=2) + "\n", encoding="utf-8")
    return path


def style_script(name):
    """For build.py: the genome as the page script that styles/_genome.js reads (Reel.genome.spec). Raises GenomeError."""
    path = GENOMES / f"{name}.json"
    if not path.is_file():
        have = sorted(p.stem for p in GENOMES.glob("*.json")) if GENOMES.is_dir() else []
        raise GenomeError(f"//@style genome:{name}: no styles/genomes/{name}.json (have: {', '.join(have) or 'none — `reely style invent --seed 1` makes one'})")
    try:
        g = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise GenomeError(f"styles/genomes/{name}.json is not JSON — {e}")
    bad = validate(g)
    if g.get("name") != name:
        bad.insert(0, f"its name is {g.get('name')!r}, the file is {name}.json")
    if bad:
        raise GenomeError(f"styles/genomes/{name}.json: " + "; ".join(bad))
    spec = dict(g, fonts=dict(g["fonts"], bodyWeight=max(font_weights()[g["fonts"]["body"]])))  # the captions' weight: one the body face ships
    return g, "window.Reel.genome = { spec: " + json.dumps(spec, separators=(",", ":")) + " };"


# ══════════════════════════ distance ════════════════════════════════════════
def _col_d(a, b):
    return min(1.0, math.dist(to_lab(a), to_lab(b)) / 0.4)


def distance(a, b):
    """0…1 between two genomes: the mean of eleven gene distances (palette, fonts, brush, shape, ground, texture, motion, …)."""
    pa, pb = a["palette"], b["palette"]
    ca, cb = sorted(pa["colors"], key=lightness), sorted(pb["colors"], key=lightness)
    pal = (_col_d(pa["paper"], pb["paper"]) + _col_d(pa["ink"], pb["ink"]) + _col_d(pa["accent"], pb["accent"])
           + sum(_col_d(x, y) for x, y in zip(ca, cb)) / 6) / 4

    def nums(sec, keys):
        out = []
        for k in keys:
            lo, hi = NUM[f"{sec}.{k}"]
            out.append(abs(float(a[sec][k]) - float(b[sec][k])) / (hi - lo))
        return sum(out) / len(out)
    same = lambda x, y: 0.0 if x == y else 1.0  # noqa: E731
    fonts = (same(a["fonts"]["display"], b["fonts"]["display"]) + same(a["fonts"]["body"], b["fonts"]["body"])) / 2
    brush = (nums("brush", ("width", "jitter", "grain", "shadow", "outline")) + same(a["brush"]["edge"], b["brush"]["edge"])) / 2
    mo_a, mo_b = a["motion"], b["motion"]
    motion = (nums("motion", ("enter", "overshoot", "anticipation", "settle", "stagger")) + same(mo_a["entrance"], mo_b["entrance"])
              + same(mo_a.get("twos") or False, mo_b.get("twos") or False) + same(mo_a["ease"], mo_b["ease"])) / 4
    genes = {
        "palette": pal, "fonts": fonts, "brush": brush, "shape": nums("shape", ("round", "wobble")),
        "ground": same(a["background"]["kind"], b["background"]["kind"]), "texture": same(a["texture"]["kind"], b["texture"]["kind"]),
        "motion": motion, "decoration": same(a["decoration"]["kind"], b["decoration"]["kind"]),
        "transition": same(a["transition"]["type"], b["transition"]["type"]), "title": same(a["title"]["effect"], b["title"]["effect"]),
        "sound": same(a["sound"], b["sound"]),
    }
    return sum(genes.values()) / len(genes), genes


def distance_report(name):
    """→ (lines, ok): the genome against every hand-written 2D style and every other genome, nearest first. It is new when its
    nearest neighbour is at least as far as the closest two hand-written styles are from each other."""
    g = load(name)
    others = {s: extract(s) for s in TRAITS}
    hand = list(others.items())
    bar = min(distance(x, y)[0] for i, (_, x) in enumerate(hand) for _, y in hand[i + 1:])
    for f in sorted(GENOMES.glob("*.json")):
        if f.stem != name:
            try:
                others["genome:" + f.stem] = load(f.stem)
            except GenomeError:
                pass
    rows = sorted((distance(g, o) + (k,) for k, o in others.items() if k != name), key=lambda r: r[0])
    lines = [f"{name}: distance to every style (0 = the same genes, 1 = nothing shared); the bar is {bar:.3f}, the closest two hand-written styles"]
    for d, genes, k in rows[:6]:
        shared = [gk for gk, v in genes.items() if v < 0.15]
        lines.append(f"  {k:<20} {d:.3f}" + (f"   shares: {', '.join(shared)}" if shared else ""))
    ok = rows[0][0] >= bar
    lines.append(("✓ new" if ok else "✗ not new") + f": nearest is {rows[0][2]} at {rows[0][0]:.3f} (bar {bar:.3f})")
    return lines, ok


def describe(g):
    p = g["palette"]
    worst = min(r / need for _, _, r, need in contrast_report(p))
    return (f"{g['name']}: {g['brush']['edge']} {g['background']['kind']} ground, {g['texture']['kind']} texture, {g['decoration']['kind']} decoration, "
            f"{g['fonts']['display']} / {g['fonts']['body']}, {g['transition']['type']} cut, {g['motion']['entrance']} entrances · "
            f"palette {p.get('name') or 'invented'} ({p['paper']} / {p['ink']}, accent {p['accent']}) · contrast margin ×{worst:.2f}")


def main(argv):
    if argv and argv[0] == "contrast":
        from tools import palettecheck
        return palettecheck.main(argv[1:])
    if argv and argv[0] in ("distance", "library", "differ") and (argv[0] != "distance" or len(argv) == 1 or argv[1].startswith("-")):
        from tools import stylediff  # the perceptual measures: every style drawn on the same scene
        return {"distance": stylediff.main, "library": stylediff.library_main, "differ": stylediff.differ_main}[argv[0]](argv[1:])
    ap = argparse.ArgumentParser(prog="reely style", description="visual styles as data: invent, breed, sheet (styles/genomes/*.json)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("invent", help="a random genome within readable bounds → styles/genomes/<name>.json")
    p.add_argument("--seed", type=int, required=True)
    p.add_argument("--name")
    p.add_argument("--force", action="store_true")
    p.add_argument("--dry-run", action="store_true", help="print it, write nothing")
    p = sub.add_parser("breed", help="mix two genomes (or hand-written styles, read as approximations) and mutate the child")
    p.add_argument("a")
    p.add_argument("b")
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--name")
    p.add_argument("--force", action="store_true")
    p.add_argument("--dry-run", action="store_true")
    p = sub.add_parser("sheet", help="styles.py's contact sheet of a genome → out/genome-<name>.png")
    p.add_argument("name")
    p.add_argument("--scene", help="scene file (default videos/sky.scene.js)")
    p.add_argument("--times")
    p = sub.add_parser("show", help="print a genome (or a hand-written style read as one)")
    p.add_argument("name")
    sub.add_parser("list", help="the genomes in styles/genomes/")
    p = sub.add_parser("check", help="validate genomes (default: all)")
    p.add_argument("names", nargs="*")
    p = sub.add_parser("distance", help="NAME: how far a genome's genes are from every style and genome (exit 1 when it is not new); "
                       "without a name: how far apart every style looks, measured on pixels — --check, --palettes (tools/stylediff.py)")
    p.add_argument("name")
    sub.add_parser("library", help="docs/styles-library.md + its contact sheet: every style's traits (tools/stylediff.py)")
    sub.add_parser("differ", help="the styles and palettes most unlike the last delivered videos (--last N)")
    a = ap.parse_args(argv)
    try:
        if a.cmd in ("invent", "breed"):
            g = invent(a.seed, a.name) if a.cmd == "invent" else breed(load(a.a), load(a.b), a.seed, a.name)
            if a.dry_run:
                print(json.dumps(g, indent=2))
                return 0
            path = save(g, a.force)
            print(f"✓ {path.relative_to(ROOT)}\n  {describe(g)}\n  use it:  //@style genome:{g['name']}   ·   look at it:  reely style sheet {g['name']}")
            return 0
        if a.cmd == "show":
            print(json.dumps(load(a.name), indent=2))
            return 0
        if a.cmd == "distance":
            lines, ok = distance_report(a.name)
            print("\n".join(lines))
            return 0 if ok else 1
        if a.cmd == "list":
            for f in sorted(GENOMES.glob("*.json")) if GENOMES.is_dir() else []:
                try:
                    print("  " + describe(check(json.loads(f.read_text(encoding="utf-8")))))
                except (GenomeError, json.JSONDecodeError) as e:
                    print(f"  ✗ {f.stem}: {e}")
            return 0
        if a.cmd == "check":
            names = a.names or sorted(p.stem for p in GENOMES.glob("*.json"))
            bad = 0
            for n in names:
                try:
                    style_script(n)
                    print(f"  ✓ {n}")
                except GenomeError as e:
                    bad += 1
                    print(f"  ✗ {e}")
            return 1 if bad else 0
        if a.cmd == "sheet":
            style_script(a.name)
            cmd = [sys.executable, str(ROOT / "styles.py"), "--styles", f"genome:{a.name}", "--out", str(ROOT / "out" / f"genome-{a.name}.png"), "--cols", "1", "--workers", "1"]
            cmd += (["--scene", a.scene] if a.scene else []) + (["--times", a.times] if a.times else [])
            return subprocess.run(cmd).returncode
    except GenomeError as e:
        print(f"✗ {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
