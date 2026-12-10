"""README.md's pictures and links: every local file it names exists, every #anchor it links to is a heading (GitHub's
slugs) or an explicit id, every animated picture stays under 2.5 MB, and the gallery's vector panels are what
tools/gallery.py writes today (they are text: a stale one is a diff)."""
import re
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print("✗ " + what)


def slug(h):
    """GitHub's heading anchor: lower case, markup and punctuation out, spaces to hyphens."""
    h = re.sub(r"`|\*\*|\*|_(?=\w)|(?<=\w)_", "", h.strip()).lower()
    h = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", h)
    h = re.sub(r"[^\w\- ]", "", h, flags=re.UNICODE)
    return h.replace(" ", "-")


text = (ROOT / "README.md").read_text(encoding="utf-8")
body = re.sub(r"```.*?```", "", text, flags=re.S)  # code is not markup
anchors = set()
seen = {}
for h in re.findall(r"^#{1,6} (.+)$", body, flags=re.M):
    s = slug(h)
    n = seen.get(s, 0)
    seen[s] = n + 1
    anchors.add(s if n == 0 else f"{s}-{n}")
anchors |= set(re.findall(r'(?:id|name)="([^"]+)"', body))

targets = re.findall(r'\]\(([^)\s]+)\)', body) + re.findall(r'(?:src|href|srcset)="([^"]+)"', body)
local = 0
for t in targets:
    if re.match(r"[a-z]+:", t):
        continue
    if t.startswith("#"):
        check(t[1:] in anchors, f"README links to #{t[1:]}, which is no heading")
        continue
    path = unquote(t.split("#")[0])
    if path:
        local += 1
        check((ROOT / path).exists(), f"README names {path}, which does not exist")
check(local > 20, f"README names {local} local files (the hero, the reel, the wall, the cards …)")

for name in ("hero-dark.svg", "hero-light.svg", "reel.webp", "styles-wall.webp", "palettes.svg", "demo.webp"):
    check(f"docs/img/{name}" in text, f"README shows docs/img/{name}")
for f in (ROOT / "docs" / "img").glob("*.webp"):
    if f.name.startswith(("reel", "styles-wall", "demo", "card-")):
        check(f.stat().st_size < 2.5 * 1024 * 1024, f"{f.name} is {f.stat().st_size // 1024} KB (keep an animated picture under 2.5 MB)")

import gallery  # noqa: E402
for theme in ("dark", "light"):
    p = ROOT / "docs" / "img" / f"hero-{theme}.svg"
    check(p.is_file() and p.read_text(encoding="utf-8") == gallery.hero_svg_text(theme),
          f"docs/img/hero-{theme}.svg is stale: python3 tools/gallery.py --only hero")
p = ROOT / "docs" / "img" / "palettes.svg"
check(p.is_file() and p.read_text(encoding="utf-8") == gallery.palettes_svg_text(),
      "docs/img/palettes.svg is stale (palettes.json changed?): python3 tools/gallery.py --only palettes")

print(f"{'✓' if not bad else '✗'} readme links: {local} local files, {len(anchors)} anchors" + (f", {bad} problem(s)" if bad else ""))
sys.exit(1 if bad else 0)
