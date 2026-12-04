#!/usr/bin/env python3
"""
styles.py — every style on the same scenes, side by side, and a check that each one is sound.

    python styles.py                                   # all styles on videos/sky.scene.js -> out/styles.png
    python styles.py --styles blueprint,halftone       # a few of them
    python styles.py --palette ocean                   # the same sheet in one named palette
    python styles.py --style flat --palettes all       # one style in every named palette -> out/palettes-flat.png
    python styles.py --assign videos.txt               # one style (and palette) per video title, none repeated

For every style (or palette) it builds the scene file, loads the page in the same CPU-rasterised
Chromium that record.py uses, and
  · seeks to a few timestamps and keeps the clean frames
  · renders the same timestamps again in reverse order and compares pixel hashes (determinism)
  · collects console errors, warnings and page errors
  · times the frames
then writes one labelled sheet and prints a table. Exit code 1 if any style fails to build, logs an
error or is not deterministic.
"""
import argparse
import io
import json
import multiprocessing as mp
import re
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import build as builder  # noqa: E402
import sheet as qa  # noqa: E402  (browser set-up, hashing and label font are shared with sheet.py)
from PIL import Image, ImageDraw  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

W, H = qa.W, qa.H
DEFAULT_TIMES = "5.4,43.9,74.6"  # sky.scene.js: the title scene, a diagram scene (graph block), a night scene with the character


def palette_names():
    return list(json.loads((ROOT / "palettes.json").read_text(encoding="utf-8")))


def shoot(job):
    """Build one style/palette and return its frames, hashes, timings and log. Runs in a worker process."""
    label, scene, style, palette, times, out_root, chrome, gpu, thumb = job
    res = {"label": label, "style": style, "palette": palette, "frames": [], "errors": [], "deterministic": None, "ms": None, "gpu": False}
    try:
        html = builder.build(scene, style, name=label, out_dir=out_root, quiet=True, palette_override=palette)
    except builder.BuildError as e:
        res["errors"] = ["build: " + "; ".join(e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])])]
        return res
    log = []
    with sync_playwright() as p:
        browser = qa.launch(p, chrome, gpu)
        try:
            page = qa.open_player(browser, html, log)
            info = page.evaluate(qa.STYLE_JS)
            res["gpu"] = bool(info.get("gpu"))
            res["tier"] = info.get("tier")
            first, cost = [], []
            for t in times:
                first.append(page.evaluate(qa.HASH_JS, t))
                png = page.screenshot(type="png", clip={"x": 0, "y": 0, "width": W, "height": H})
                im = Image.open(io.BytesIO(png)).convert("RGB")
                im.thumbnail((thumb, thumb * 2), Image.LANCZOS)
                buf = io.BytesIO()
                im.save(buf, "PNG")
                res["frames"].append(buf.getvalue())
                cost.append(page.evaluate(qa.BENCH_JS, [t, 4])["warm"])
            again = [page.evaluate(qa.HASH_JS, t) for t in reversed(times)][::-1]
            res["deterministic"] = first == again
            res["ms"] = sum(cost) / len(cost)
        except SystemExit as e:  # open_player reports a boot failure this way
            res["errors"].append(str(e))
        except Exception as e:  # noqa: BLE001 - one broken style must not hide the others
            res["errors"].append(f"{type(e).__name__}: {str(e).splitlines()[0]}")
        finally:
            browser.close()
    res["errors"] += [f"{kind}: {text}" for kind, text in log]
    return res


def compose(results, times, title, sub, thumb, cols, out):
    f_big, f_lab, f_small = qa.font(34), qa.font(22), qa.font(15)
    tw, th = thumb, round(thumb * H / W)
    n = len(times)
    gap, pad, head, lab = 6, 26, 104, 54
    tile_w, tile_h = n * tw + (n - 1) * gap, th + lab
    cols = max(1, min(cols, len(results)))
    rows = -(-len(results) // cols)
    sheet = Image.new("RGB", (pad * 2 + cols * tile_w + (cols - 1) * pad, head + rows * (tile_h + pad) + pad // 2), (20, 20, 28))
    d = ImageDraw.Draw(sheet)
    d.text((pad, 18), title, font=f_big, fill=(245, 245, 250))
    d.text((pad, 64), sub, font=f_small, fill=(160, 160, 176))
    for i, r in enumerate(results):
        x0, y0 = pad + (i % cols) * (tile_w + pad), head + (i // cols) * (tile_h + pad)
        ok = not r["errors"] and r["deterministic"]
        for k in range(n):
            x = x0 + k * (tw + gap)
            if k < len(r["frames"]):
                sheet.paste(Image.open(io.BytesIO(r["frames"][k])), (x, y0))
            else:
                d.rectangle([x, y0, x + tw - 1, y0 + th - 1], fill=(58, 24, 30))
        d.text((x0, y0 + th + 6), f"{i + 1}. {r['label']}", font=f_lab, fill=(245, 245, 250) if ok else (255, 120, 120))
        note = ("GPU style · " if r["gpu"] else "") + (f"{r['ms']:.0f} ms/frame" if r["ms"] is not None else "") + ("" if ok else "  ✗ " + (r["errors"][0][:60] if r["errors"] else "not deterministic"))
        d.text((x0, y0 + th + 33), note, font=f_small, fill=(150, 200, 160) if ok else (255, 150, 150))
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out, optimize=True)
    return sheet.size


def stem(word):
    """plane / planes, leaf / leaves, galaxy / galaxies → one key."""
    for end, to in (("ves", "f"), ("ies", "y"), ("es", ""), ("s", "")):
        if word.endswith(end) and len(word) - len(end) >= 3:
            return word[: len(word) - len(end)] + to
    return word


def assign(path, styles, palettes):
    """One style and one palette per title: every title gets a different style; the palette changes with every title too."""
    titles = [ln.strip() for ln in Path(path).read_text(encoding="utf-8").splitlines() if ln.strip() and not ln.lstrip().startswith("#")]
    if len(titles) > len(styles):
        sys.exit(f"{len(titles)} videos but only {len(styles)} styles — a style would have to repeat")
    hints = json.loads((ROOT / "styles" / "styles.json").read_text(encoding="utf-8")) if (ROOT / "styles" / "styles.json").is_file() else {}
    free, picked = list(styles), []
    for title in titles:  # first pass: a style whose keywords match the title
        words = {stem(w) for w in re.findall(r"[a-z]+", title.lower().replace("wi-fi", "wifi"))}
        topics = lambda s: {stem(w) for w in hints.get(s, {}).get("topics", [])}  # noqa: E731
        best = max(free, key=lambda s: (len(words & topics(s)), -free.index(s)))
        picked.append(best if words & topics(best) else None)
        if picked[-1]:
            free.remove(best)
    gpu = lambda s: bool(hints.get(s, {}).get("gpu"))  # noqa: E731
    need = picked.count(None)  # second pass: spread the other titles evenly over the 2D styles; a GPU style is only given on a topic match
    plain = [s for s in free if not gpu(s)]
    spread = [plain[int(i * len(plain) / need)] for i in range(need)] if 0 < need <= len(plain) else plain + [s for s in free if gpu(s)]
    rest = iter(spread)
    rows = []
    for i, (title, st) in enumerate(zip(titles, picked)):
        st = st or next(rest)
        rows.append((title, st, palettes[i % len(palettes)], bool(hints.get(st, {}).get("gpu"))))
    return rows


def main():
    ap = argparse.ArgumentParser(description="Contact sheet and soundness check for every style (or every palette of one style)")
    ap.add_argument("--scene", default=str(ROOT / "videos" / "sky.scene.js"), help="scene file to render (default: videos/sky.scene.js, which is style-agnostic)")
    ap.add_argument("--styles", help="comma-separated style names (default: all)")
    ap.add_argument("--palette", help="render every style in this palette (a name from palettes.json or key=value pairs)")
    ap.add_argument("--style", help="with --palettes: the style to show")
    ap.add_argument("--palettes", help="'all' or comma-separated palette names: one style in each palette")
    ap.add_argument("--times", default=DEFAULT_TIMES, help=f"timestamps in seconds (default {DEFAULT_TIMES})")
    ap.add_argument("--thumb", type=int, default=216, help="thumbnail width in px")
    ap.add_argument("--cols", type=int, default=4, help="styles per row")
    ap.add_argument("--out", help="sheet path (default: out/styles.png, or out/palettes-<style>.png)")
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--chrome", help="path to a Chrome/Chromium binary")
    ap.add_argument("--gpu", action="store_true", help="render on the real GPU")
    ap.add_argument("--assign", help="a text file with one video title per line: print a different style for each (GPU styles only on a topic match)")
    ap.add_argument("--with-palettes", action="store_true", help="with --assign: also suggest a palette per video, cycling through palettes.json")
    a = ap.parse_args()
    qa.console() if hasattr(qa, "console") else None
    everything = builder.style_names()
    listed = ROOT / "styles" / "styles.json"  # the catalogue's order where there is one: the original styles, then each batch
    if listed.is_file():
        order = list(json.loads(listed.read_text(encoding="utf-8")))
        everything = [s for s in order if s in everything] + [s for s in everything if s not in order]

    if a.assign:
        rows = assign(a.assign, everything, palette_names())
        width = max(len(t) for t, *_ in rows)
        for i, (title, st, pal, gpu) in enumerate(rows, 1):
            print(f"{i:3d}. {title:<{width}}   //@style {st:<14}" + (f" //@palette {pal}" if a.with_palettes else "") + ("   (GPU style)" if gpu else ""))
        used = [st for _, st, *_ in rows]
        print(f"\n{len(rows)} videos · {len(set(used))} different styles · {'no style repeats' if len(set(used)) == len(used) else 'REPEATS'} · {len(everything) - len(used)} styles still unused")
        return

    times = [float(x) for x in a.times.split(",") if x.strip()]
    if a.palettes:
        style = a.style or "flat"
        names = palette_names() if a.palettes == "all" else [x.strip() for x in a.palettes.split(",") if x.strip()]
        jobs = [(f"{style} · no palette", style, "none")] + [(f"{style} · {n}", style, n) for n in names]
        out = a.out or str(ROOT / "out" / f"palettes-{style}.png")
        title = f"Style “{style}” in {len(names)} palettes"
    else:
        names = [x.strip() for x in a.styles.split(",") if x.strip()] if a.styles else everything
        genomes = {f"genome:{g.stem}" for g in (ROOT / "styles" / "genomes").glob("*.json")}  # a style genome: styles/_genome.js paints it
        unknown = [n for n in names if n not in everything and n not in genomes]
        if unknown:
            sys.exit(f"unknown style(s): {', '.join(unknown)} (have: {', '.join(everything)})")
        jobs = [(n, n, a.palette) for n in names]
        out = a.out or str(ROOT / "out" / "styles.png")
        title = f"{len(names)} style{'' if len(names) == 1 else 's'}, same scenes" + (f" · palette {a.palette}" if a.palette else "")
    t0 = time.time()
    with tempfile.TemporaryDirectory(prefix="reel-styles-") as tmp:
        work = [(re.sub(r"[^\w.-]+", "-", label), a.scene, style, pal, times, tmp, a.chrome, a.gpu, a.thumb) for label, style, pal in jobs]
        with mp.Pool(max(1, min(a.workers, len(work)))) as pool:
            results = []
            for r, (label, _, _) in zip(pool.imap(shoot, work), jobs):
                r["label"] = label
                ok = not r["errors"] and r["deterministic"]
                print(f"  {'✓' if ok else '✗'} {label:<26} " + (f"{r['ms']:6.1f} ms/frame · " if r["ms"] is not None else "") + ("deterministic · no console errors" if ok else "; ".join(r["errors"][:2]) or "NOT deterministic")
                      + (f" · GPU style ({r.get('tier') or 'full'} tier)" if r["gpu"] else ""), flush=True)
                results.append(r)
    scene_name = Path(a.scene).name
    size = compose(results, times, title, f"{scene_name} at t = {', '.join(f'{t:g}s' for t in times)} · rendered by the same CPU rasteriser record.py uses · each style checked for console errors and for identical pixels on a second pass", a.thumb, a.cols, out)
    bad = [r["label"] for r in results if r["errors"] or not r["deterministic"]]
    print(f"\ncontact sheet  {out}  ({size[0]}×{size[1]}) · {len(results)} rendered in {time.time() - t0:.0f}s")
    print(f"  {'✗ FAILED: ' + ', '.join(bad) if bad else '✓ every one builds, renders without console errors and is deterministic'}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
