#!/usr/bin/env python3
"""
The complete guide to Reely, assembled from docs/guide/parts/*.html (in name order) into one self-contained page —
docs/reely-guide.html, every picture inlined — and a printable docs/reely-guide.pdf.

    python3 tools/guide.py            # the HTML and the PDF
    python3 tools/guide.py --no-pdf   # the HTML only

The table of contents is built from the parts' <h2> and <h3>. The PDF is printed by Playwright's Chromium
(REELY_CHROME, or /opt/pw-browsers/chromium when it exists). `page()` takes the body, the strings and the text
direction, so a translation kept elsewhere can be assembled by the same code. Python 3.10.
"""
import argparse
import base64
import html
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PARTS = ROOT / "docs" / "guide" / "parts"
OUT_HTML = ROOT / "docs" / "reely-guide.html"
OUT_PDF = ROOT / "docs" / "reely-guide.pdf"
IMG_DIRS = [ROOT / "docs" / "img", ROOT / "docs"]
MIME = {".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml"}

CSS = """
@page { size: A4; margin: 16mm 14mm; }
:root { --ink: #1c2230; --soft: #5b6476; --line: #dfe3ea; --accent: #e0457b; --code: #f4f5f8; --tip: #e9f7ef; --warn: #fff4e0; }
* { box-sizing: border-box; }
html[dir="rtl"] { direction: rtl; }
body { font-family: "Rubik", "Inter", "Assistant", "Noto Sans Hebrew", "Segoe UI", Arial, sans-serif; color: var(--ink);
  line-height: 1.65; font-size: 16px; margin: 0; background: #fff; }
main { max-width: 980px; margin: 0 auto; padding: 0 28px 80px; }
.cover { min-height: 92vh; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center;
  background: linear-gradient(160deg, #1b1f3a 0%, #3a1f4a 55%, #e0457b 130%); color: #fff; padding: 60px 30px; }
.cover h1 { font-size: 64px; margin: 0 0 6px; letter-spacing: 1px; }
.cover .sub { font-size: 24px; opacity: .92; margin: 0 0 28px; }
.cover .meta { opacity: .75; font-size: 15px; }
.cover code { background: rgba(255,255,255,.14); color: #fff; }
.cover img { width: min(860px, 100%); border-radius: 14px; margin: 26px 0; box-shadow: 0 18px 60px rgba(0,0,0,.45); }
nav.toc { margin: 40px 0; padding: 26px 30px; background: #fafbfc; border: 1px solid var(--line); border-radius: 14px; }
nav.toc h2 { margin-top: 0; border: 0; }
nav.toc ol { margin: 0; padding: 0; list-style: none; columns: 2; column-gap: 40px; }
nav.toc > ol > li > a { font-weight: 600; }
nav.toc li { break-inside: avoid; margin: 3px 0; }
nav.toc li ul { list-style: none; padding-inline-start: 12px; margin: 2px 0 8px; font-size: 13.5px; }
nav.toc a { color: var(--ink); text-decoration: none; }
nav.toc a:hover { color: var(--accent); }
section.chapter { margin-top: 56px; }
h2 { font-size: 30px; border-bottom: 3px solid var(--accent); padding-bottom: 6px; margin: 0 0 18px; break-after: avoid; }
h3 { font-size: 21px; margin: 30px 0 10px; color: #2a3350; break-after: avoid; }
h4 { font-size: 17px; margin: 22px 0 8px; break-after: avoid; }
p { margin: 8px 0 12px; }
code { font-family: "JetBrains Mono", "DejaVu Sans Mono", Consolas, monospace; font-size: .86em; background: var(--code);
  border-radius: 4px; padding: 1px 5px; direction: ltr; unicode-bidi: isolate; overflow-wrap: anywhere; }
td code, li code { white-space: normal; word-break: break-word; }
[dir="rtl"] { text-align: start; }
pre { direction: ltr; text-align: left; background: #151926; color: #e6e9f2; border-radius: 10px; padding: 14px 16px;
  overflow-x: auto; font-size: 13px; line-height: 1.5; break-inside: avoid; white-space: pre-wrap; word-break: break-word; }
pre code { background: none; color: inherit; padding: 0; font-size: inherit; white-space: inherit; }
table { width: 100%; border-collapse: collapse; margin: 12px 0 20px; font-size: 14px; break-inside: auto; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { border: 1px solid var(--line); padding: 6px 9px; vertical-align: top; text-align: start; }
th { background: #f1f3f7; font-weight: 600; }
tbody tr:nth-child(even) td { background: #fbfbfd; }
figure { margin: 18px 0 24px; text-align: center; break-inside: avoid; }
figure img { max-width: 100%; border-radius: 10px; box-shadow: 0 4px 22px rgba(20,25,40,.14); }
figcaption { color: var(--soft); font-size: 13.5px; margin-top: 6px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; margin: 14px 0 22px; }
.grid figure { margin: 0; }
.grid figcaption { font-size: 12.5px; }
.tip, .warn { border-radius: 10px; padding: 10px 14px; margin: 14px 0; break-inside: avoid; }
.tip { background: var(--tip); border-inline-start: 5px solid #2fae66; }
.warn { background: var(--warn); border-inline-start: 5px solid #f0a020; }
.tip::before { content: "💡 "; } .warn::before { content: "⚠️ "; }
a { color: #2c63d6; }
footer { text-align: center; color: var(--soft); font-size: 13px; margin-top: 60px; }
@media print {
  body { font-size: 12.5px; }
  .cover { min-height: 255mm; break-after: page; }
  nav.toc { break-after: page; }
  section.chapter { break-before: page; margin-top: 0; }
  pre { font-size: 10.5px; }
  table { font-size: 11px; }
  a { color: inherit; text-decoration: none; }
}
"""


def shrink(path, limit=150 * 1024, width=1400, jpeg=False):
    """A picture as inlined: small ones as they are, a large one re-encoded as WebP at most `width` px wide.
    For the PDF (`jpeg`) every raster picture becomes a JPEG: Chromium embeds a JPEG as it is but a WebP or a PNG
    as a decoded bitmap, which makes the PDF ten times larger."""
    raw = path.read_bytes()
    if path.suffix.lower() == ".svg" or (len(raw) <= limit and not jpeg):
        return raw, MIME.get(path.suffix.lower(), "application/octet-stream")
    import io
    from PIL import Image
    im = Image.open(path).convert("RGB")
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    buf = io.BytesIO()
    if jpeg:
        im.save(buf, "JPEG", quality=78, optimize=True, progressive=False)
        return buf.getvalue(), "image/jpeg"
    im.save(buf, "WEBP", quality=80, method=6)
    return buf.getvalue(), "image/webp"


def inline_images(text, missing, jpeg=False):
    def sub(m):
        src = m.group(2)
        if src.startswith(("data:", "http:", "https:")):
            return m.group(0)
        name = src.split("/", 1)[1] if src.startswith("img/") else src
        for d in IMG_DIRS:
            p = d / name
            if p.is_file():
                raw, mime = shrink(p, width=1100 if jpeg else 1400, jpeg=jpeg)
                data = base64.b64encode(raw).decode()
                return f'{m.group(1)}data:{mime};base64,{data}{m.group(3)}'
        missing.append(src)
        return m.group(0)
    return re.sub(r'(<img[^>]*?\ssrc=")([^"]+)(")', sub, text)


EN = {"lang": "en", "dir": "ltr", "title": "Reely — the complete guide", "toc": "Contents",
      "sub": "The complete guide — everything in the tool, from a topic to the finished video",
      "meta": "One scene file → a 1080×1920 vertical video · built from <code>docs/guide/parts/</code> by "
              "<code>python3 tools/guide.py</code>",
      "footer": "Reely · the complete guide · <code>docs/reely-guide.html</code>"}


def read_parts(folder=PARTS):
    parts = sorted(Path(folder).glob("*.html"))
    if not parts:
        raise SystemExit(f"✗ guide: no parts in {folder}")
    return parts, "\n\n".join(p.read_text(encoding="utf-8") for p in parts)


def toc(body, heading="Contents"):
    items, cur = [], None
    for m in re.finditer(r'<(h2|h3)([^>]*)>(.*?)</\1>', body, re.S):
        tag, attrs, inner = m.groups()
        ident = re.search(r'id="([^"]+)"', attrs)
        label = re.sub(r"<[^>]+>", "", inner).strip()
        if tag == "h2":
            cur = {"label": label, "id": None, "subs": []}
            items.append(cur)
        elif cur is not None and ident:
            cur["subs"].append((ident.group(1), label))
    # a chapter's anchor is its section's id
    ids = re.findall(r'<section class="chapter" id="([^"]+)"', body)
    for it, i in zip(items, ids):
        it["id"] = i
    out = [f'<nav class="toc"><h2>{html.escape(heading)}</h2><ol>']
    for it in items:
        subs = "".join(f'<li><a href="#{i}">{html.escape(l)}</a></li>' for i, l in it["subs"])
        label = re.sub(r"^0*(\d+)\.\s*", r"\1. ", it["label"])
        out.append(f'<li><a href="#{it["id"] or ""}">{html.escape(label)}</a>' + (f"<ul>{subs}</ul>" if subs else "") + "</li>")
    out.append("</ol></nav>")
    return "\n".join(out)


def page(body, strings=EN, jpeg=False, say=print):
    """The whole document around `body` (the parts' sections), in the language and direction of `strings`."""
    missing = []
    body = inline_images(body, missing, jpeg)
    cover_img = inline_images('<img src="img/readme-showreel.webp" alt="">', missing, jpeg)
    if missing and not jpeg:
        say("! guide: pictures not found: " + ", ".join(sorted(set(missing))))
    t = strings
    return f"""<!DOCTYPE html>
<html lang="{t['lang']}" dir="{t['dir']}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{t['title']}</title><style>{CSS}</style></head>
<body>
<header class="cover"><h1>Reely</h1><p class="sub">{t['sub']}</p>
{cover_img}<p class="meta">{t['meta']}</p></header>
<main>
{toc(body, t['toc'])}
{body}
<footer>{t['footer']}</footer>
</main></body></html>
"""


def build(body, out=OUT_HTML, strings=EN, say=print):
    out = Path(out)
    out.write_text(page(body, strings, say=say), encoding="utf-8")
    say(f"✓ {_show(out)} · {out.stat().st_size // 1024} KB")
    return out


def _show(path):
    path = Path(path).resolve()
    return path.relative_to(ROOT) if ROOT in path.parents else path


def pdf(body, out=OUT_PDF, strings=EN, say=print):
    out = Path(out)
    exe = os.environ.get("REELY_CHROME") or ("/opt/pw-browsers/chromium" if Path("/opt/pw-browsers/chromium").exists() else None)
    import tempfile
    text = page(body, strings, jpeg=True, say=say)
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "guide-print.html"
        src.write_text(text, encoding="utf-8")
        _print(src, out, exe)
    say(f"✓ {_show(out)} · {out.stat().st_size // 1024} KB")


def _print(src, out, exe):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=exe) if exe and Path(exe).is_file() else pw.chromium.launch()
        pg = b.new_page()
        pg.goto(src.as_uri(), wait_until="load")
        pg.pdf(path=str(out), format="A4", print_background=True, display_header_footer=True,
               header_template="<span></span>",
               footer_template='<div style="width:100%;text-align:center;font-size:9px;color:#888"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
               margin={"top": "14mm", "bottom": "16mm", "left": "12mm", "right": "12mm"})
        b.close()


def main(argv=None):
    ap = argparse.ArgumentParser(description="the complete guide → docs/reely-guide.html (+ .pdf)")
    ap.add_argument("--no-pdf", action="store_true", help="the HTML only")
    a = ap.parse_args(argv)
    parts, body = read_parts()
    print(f"· guide: {len(parts)} parts")
    build(body)
    if not a.no_pdf:
        pdf(body)
    return 0


if __name__ == "__main__":
    sys.exit(main())
