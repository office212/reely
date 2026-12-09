#!/usr/bin/env python3
"""
tools/palettecheck.py — every style in every palette keeps its text readable (`reely style contrast`).

    reely style contrast                                   every 2D style × every palette of palettes.json (and its own colours)
    reely style contrast --styles flat,neon --palettes ocean,noir
    reely style contrast --min 4.5 --json out.json --frames DIR

tests/palettes.scene.js holds one scene per mood (day warm cool night soft vivid), each with a title, a block's labels and
twice the style's character, all there from the first frame. It is built in a style and a palette, each scene is drawn at
its middle, and the layout QA's own measure (sheet.LAYOUT_JS: a label's ink against the median of the pixels around its
glyphs; a title's or a plated label's lightest against its darkest pixels) is read for every title and label. One under
`MIN` (4.5 : 1) is a finding: `✗ flat @ ocean · night · the label “winter” 3.9 : 1`. Exit 1 on any finding, 2 when it
cannot run. `--changed` also names a style whose pixels are the same in a palette as in its own colours (it ignores
//@palette). Deterministic; ≈ 1.5 s a style × palette.
"""
import argparse
import hashlib
import json
import re
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

FIXTURE = ROOT / "tests" / "palettes.scene.js"
MOODS = ("day", "warm", "cool", "night", "soft", "vivid")
MIN = 4.5  # WCAG AA for body text
SIZE = (540, 960)
GPU = {"realistic", "three3d", "space"}
HASH_JS = """t => { window.seek(t); const c = document.getElementById('rl-stage'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let h = 2166136261; for (let i = 0; i < d.length; i += 4) { h = Math.imul(h ^ d[i], 16777619); h = Math.imul(h ^ d[i + 1], 16777619); h = Math.imul(h ^ d[i + 2], 16777619); }
  return (h >>> 0).toString(16); }"""


def styles_2d():
    from tools import stylediff
    return [s for s in stylediff.all_styles() if s not in GPU]


def palettes():
    return list(json.loads((ROOT / "palettes.json").read_text(encoding="utf-8")))


def findings_of(items, least=MIN):
    """The titles and labels of one frame's layout under `least` → [(kind, text, contrast)]."""
    out = []
    for it in items:
        c = it.get("contrast")
        if it.get("kind") in ("text", "title") and c is not None and c < least:
            out.append((it["kind"], str(it.get("text") or ""), float(c)))
    return out


def measure(browser, style, palette, tmp, least=MIN, frames=None, size=SIZE):
    """Build the fixture in `style` and `palette` (None: the style's own colours) and judge each mood's frame →
    { findings: [{mood, kind, text, contrast}], lowest, hash, texts }."""
    import build as builder
    import record
    import sheet
    label = style + ("@" + palette if palette else "")
    html = builder.build(FIXTURE, style, name=re.sub(r"[^\w.-]+", "-", label)[:60], out_dir=tmp, quiet=True, palette_override=palette or "none")
    page, errors = record.open_player(browser, html, size=size)
    found, lowest, texts, h = [], None, 0, hashlib.sha256()
    try:
        info = page.evaluate("({ starts: Array.from(player.sceneStarts), duration: player.duration })")
        starts = info["starts"][:len(MOODS)]
        ends = (info["starts"][1:] + [info["duration"]])[:len(MOODS)]
        for mood, a, b in zip(MOODS, starts, ends):
            t = a + 0.62 * (b - a)
            page.evaluate("t => window.seek(t)", t)
            L = page.evaluate(sheet.LAYOUT_JS, t)
            h.update(page.evaluate(HASH_JS, t).encode())
            for it in L["items"]:
                c = it.get("contrast")
                if it.get("kind") in ("text", "title") and c is not None:
                    texts += 1
                    lowest = c if lowest is None else min(lowest, c)
            found += [{"mood": mood, "kind": k, "text": x, "contrast": c} for k, x, c in findings_of(L["items"], least)]
            if frames:
                import base64
                from tools import stylediff
                from PIL import Image
                Path(frames).mkdir(parents=True, exist_ok=True)
                Image.fromarray(stylediff.grab(page, t)).save(Path(frames) / (re.sub(r"[^\w.-]+", "-", label) + f"-{mood}.png"))
    finally:
        page.close()
    if errors:
        raise RuntimeError(f"{label}: page error — {errors[0][:200]}")
    return {"findings": found, "lowest": lowest, "hash": h.hexdigest()[:16], "texts": texts}


def line(style, palette, f):
    what = "the title" if f["kind"] == "title" else "the label"
    return f"✗ {style} @ {palette or 'its own colours'} · {f['mood']} · {what} “{f['text']}” {f['contrast']:.1f} : 1"


def run(styles, pals, least=MIN, browser=None, say=print, frames=None, own=True, chrome=None):
    """→ { 'style@palette': result }. `own`: each style in its own colours too (the key 'style')."""
    out = {}

    def go(b, tmp):
        for s in styles:
            for p in ([None] if own else []) + list(pals):
                key = s + ("@" + p if p else "")
                out[key] = measure(b, s, p, tmp, least, frames)
                r = out[key]
                say(f"  {'✓' if not r['findings'] else '✗'} {key:<32} lowest {r['lowest'] if r['lowest'] is not None else '—'} : 1 over {r['texts']} texts")
    with tempfile.TemporaryDirectory(prefix="reely-contrast-") as tmp:
        if browser:
            go(browser, Path(tmp))
        else:
            from playwright.sync_api import sync_playwright
            import record
            with sync_playwright() as pw:
                go(record.launch(pw, chrome), Path(tmp))
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely style contrast", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--styles", help="comma-separated (default: every 2D style and genome)")
    ap.add_argument("--palettes", help="comma-separated (default: every palette of palettes.json)")
    ap.add_argument("--min", type=float, default=MIN, help=f"the least contrast of a title or label (default {MIN})")
    ap.add_argument("--no-own", action="store_true", help="skip each style's own colours")
    ap.add_argument("--changed", action="store_true", help="also fail a style whose frames are the same in a palette as in its own colours")
    ap.add_argument("--json", help="write every result here")
    ap.add_argument("--frames", help="keep each mood's frame (540 × 960 PNG) in this folder")
    ap.add_argument("--chrome")
    a = ap.parse_args(argv)
    styles = [s.strip() for s in a.styles.split(",")] if a.styles else styles_2d()
    pals = [p.strip() for p in a.palettes.split(",")] if a.palettes is not None and a.palettes != "" else ([] if a.palettes == "" else palettes())
    print(f"style contrast · {len(styles)} style(s) × {len(pals)} palette(s){'' if a.no_own else ' + own colours'} · {len(MOODS)} moods · at least {a.min:g} : 1")
    try:
        res = run(styles, pals, a.min, frames=a.frames, own=not a.no_own or a.changed, chrome=a.chrome)
    except Exception as e:  # noqa: BLE001 - a build or a browser that cannot run
        print(f"✗ cannot run: {e}")
        return 2
    bad = 0
    for key, r in res.items():
        s, _, p = key.partition("@")
        for f in r["findings"]:
            print(line(s, p or None, f))
            bad += 1
    if a.changed:
        for s in styles:
            same = [p for p in pals if res[s + "@" + p]["hash"] == res[s]["hash"]]
            if same:
                print(f"✗ {s} draws the same pixels in {', '.join(same)} as in its own colours: it ignores //@palette")
                bad += 1
    if a.json:
        Path(a.json).parent.mkdir(parents=True, exist_ok=True)
        Path(a.json).write_text(json.dumps({"format": "reely-contrast/1", "min": a.min, "results": res}, indent=1) + "\n", encoding="utf-8")
    low = min((r["lowest"] for r in res.values() if r["lowest"] is not None), default=None)
    print(("✓ every title and label reaches " if not bad else f"✗ {bad} finding(s); the bar is ") + f"{a.min:g} : 1" + (f" (lowest {low} : 1)" if low is not None else ""))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
