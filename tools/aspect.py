"""
aspect.py — the frame's aspect ratio: //@aspect 9:16 (the default) · 16:9 · 1:1, and `--aspect` on build / render / encode /
check / preview. One table, shared by the build (which writes `aspect` into the page meta), the recorder, the QA sheet,
qa.py, the poster and the judge (which size their pages and their checks from it).

    from tools import aspect
    aspect.parse("16x9")        → "16:9"          (ValueError with one line for anything else)
    aspect.size("1:1")          → (1080, 1080)
    aspect.of_meta(meta)        → "9:16" when the page meta says nothing
    aspect.frame_of(html)       → (w, h) of a built page (reads window.__VIDEO_META__)
    aspect.slug("16:9")         → "16x9"          (a folder / file name part)

A vertical video's page carries no `aspect` key at all: its build is byte-identical to one made before aspects existed.
"""
import json
from pathlib import Path

DEFAULT = "9:16"
SIZES = {"9:16": (1080, 1920), "16:9": (1920, 1080), "1:1": (1080, 1080)}
ALIASES = {"vertical": "9:16", "portrait": "9:16", "landscape": "16:9", "wide": "16:9", "widescreen": "16:9", "square": "1:1"}
# what each aspect is for (`reely encode --aspect` and the docs say so)
USES = {"9:16": "Shorts / Reels / TikTok", "16:9": "YouTube, a laptop, a TV", "1:1": "a feed post (Instagram, LinkedIn, X)"}


def parse(value):
    """'16:9', '16x9', '16/9', 'landscape' … → the canonical '16:9'. ValueError with the one-line problem otherwise."""
    v = str(value or "").strip().lower().replace("×", ":").replace("x", ":").replace("/", ":").replace(" ", "")
    v = ALIASES.get(v, v)
    if v in SIZES:
        return v
    raise ValueError(f"//@aspect must be {', '.join(SIZES)} (got {value!r}) — 9:16 for Shorts / Reels / TikTok, 16:9 for YouTube, 1:1 for a feed post")


def size(value=None):
    """(width, height) in px of an aspect (the default's when None)."""
    return SIZES[parse(value) if value else DEFAULT]


def slug(value):
    """'16:9' → '16x9': the part of a folder or file name that says the aspect."""
    return parse(value).replace(":", "x")


def of_meta(meta):
    """The aspect a page meta dict names ('9:16' when it names none)."""
    a = (meta or {}).get("aspect")
    try:
        return parse(a) if a else DEFAULT
    except ValueError:
        return DEFAULT


def page_meta(html):
    """window.__VIDEO_META__ of a built page ({} when there is none)."""
    try:
        text = Path(html).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return {}
    at = text.find("window.__VIDEO_META__=")
    if at >= 0:
        try:
            return json.JSONDecoder().raw_decode(text, at + len("window.__VIDEO_META__="))[0]
        except ValueError:
            pass
    return {}


def frame_of(html):
    """(width, height) of the frame a built page draws."""
    return SIZES[of_meta(page_meta(html))]


def own(scene_path):
    """The aspect a scene file writes (//@aspect, or its series' bible), the default when it writes none (or one that does not parse)."""
    try:
        text = Path(scene_path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return DEFAULT
    import build  # its meta reader: a series' bible (//@series) may set the aspect too
    a = build.parse_meta(text).get("aspect")
    try:
        return parse(a) if a else DEFAULT
    except ValueError:
        return DEFAULT


def folder(scene_path, value=None):
    """The build folder name of a scene file at an aspect: its stem, plus '-16x9' when that is not the file's own aspect."""
    import re
    stem = re.sub(r"\.scene$", "", Path(scene_path).stem)
    return stem + ("-" + slug(value) if value and parse(value) != own(scene_path) else "")
