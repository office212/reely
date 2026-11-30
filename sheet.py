#!/usr/bin/env python3
"""
sheet.py — QA pass for a built video: contact sheet, render timings, errors.

    python sheet.py out/seed/index.html
    python sheet.py videos/seed.scene.js                    # builds first, like record.py
    python sheet.py out/seed/index.html --times 0.5,4,12.3 --cols 4
    python sheet.py out/seed/index.html --every 2 --full out/seed/stills

For every timestamp it
  · measures the cold render (first visit: sprites are being painted) and the
    warm average over a few neighbouring frames, at full resolution (what
    record.py captures) and at half resolution (where the live player's
    governor settles on a machine that cannot hold 60 fps), and flags anything
    over the 16 ms / 60 fps budget
  · seeks through window.seek(t) and screenshots the clean frame
  · re-visits the frames in a different order and compares pixel hashes, so a
    non-deterministic scene is caught here, not in the final render
  · collects console errors, warnings and uncaught page errors
and writes one labelled contact sheet. The default timestamps are four per
scene: mid-transition, while the title animates, early and late. The sheet is
written next to the page as sheet.latest.png (a shipped sheet.png is never
overwritten) unless --out says otherwise. Exit code 1 on page errors or a
determinism failure (and on budget overruns with --strict).
"""
import argparse
import io
import json
import shutil
import sys
import time
from pathlib import Path

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sys.exit("sheet.py needs Playwright:  pip install playwright && playwright install chromium   (see README: use a venv on systems with a managed Python)")
try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    sys.exit("sheet.py needs Pillow:  pip install pillow")

W, H = 1080, 1920  # frame size; scene count and length come from the page (see read_format)
BUDGET_MS = 16.0
LIVE_SCALE = 0.5  # the lowest resolution step of the live player's frame-budget governor
# GPU off: Canvas 2D is rasterised by Skia on the CPU and WebGL by the SwiftShader that ships inside Chromium, with fixed
# colour and font settings. No GPU, driver or system GL is in the loop, so the same browser draws the same frame every run.
CHROME_ARGS = ["--disable-gpu", "--enable-unsafe-swiftshader", "--force-color-profile=srgb", "--font-render-hinting=none", "--disable-lcd-text",
               "--hide-scrollbars", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling",
               "--disable-renderer-backgrounding", "--allow-file-access-from-files"]
GPU_ARGS = [a for a in CHROME_ARGS if a != "--disable-gpu"] + ["--ignore-gpu-blocklist", "--enable-gpu-rasterization"]  # --gpu: use the real one


def read_format(html):
    """(scene count, seconds per scene) from the meta build.py wrote into the page; 10 × 8 s when it says nothing."""
    text = Path(html).read_text(encoding="utf-8", errors="replace")
    at = text.find("window.__VIDEO_META__=")
    meta = {}
    if at >= 0:
        try:
            meta, _ = json.JSONDecoder().raw_decode(text, at + len("window.__VIDEO_META__="))
        except ValueError:
            pass
    return int(meta.get("scenes") or 10), float(meta.get("sceneDuration") or 8)


def launch(p, chrome=None, gpu=False):
    """Playwright's Chromium if installed, else a system Chrome/Chromium. gpu=True lets Chrome use the real GPU."""
    args = GPU_ARGS if gpu else CHROME_ARGS
    tried = []
    if chrome:
        return p.chromium.launch(executable_path=chrome, headless=True, args=args)
    for kw in ({}, {"channel": "chrome"}, *({"executable_path": x} for x in filter(None, map(shutil.which, ["google-chrome", "chromium", "chromium-browser", "chrome"])))):
        try:
            return p.chromium.launch(headless=True, args=args, **kw)
        except Exception as e:  # noqa: BLE001 - try the next candidate
            tried.append(str(e).splitlines()[0])
    sys.exit("no usable Chromium found — run `playwright install chromium` or pass --chrome /path/to/chrome\n  " + "\n  ".join(tried))


def open_player(browser, html, log, stage3d="auto"):
    page = browser.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
    page.on("console", lambda m: log.append((m.type, m.text)) if m.type in ("error", "warning") and "willReadFrequently" not in m.text and "GL Driver Message" not in m.text else None)
    page.on("pageerror", lambda e: log.append(("pageerror", str(e))))
    page.goto(Path(html).resolve().as_uri() + "?capture=1" + ("" if stage3d == "auto" else f"&stage3d={stage3d}"))
    page.wait_for_function("window.__ready === true || !!window.__error", timeout=180_000)
    err = page.evaluate("window.__error || null")
    if err:
        sys.exit(f"player failed to boot:\n{err}")
    return page


HASH_JS = """async t => { await window.seek(t); const c = document.getElementById('rl-stage');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 2166136261;
  for (let i = 0; i < d.length; i += 4) { h = Math.imul(h ^ d[i], 16777619); h = Math.imul(h ^ d[i + 1], 16777619); h = Math.imul(h ^ d[i + 2], 16777619); }
  return h >>> 0; }"""
RENDERER_JS = """() => { try { const gl = document.createElement('canvas').getContext('webgl'), e = gl.getExtension('WEBGL_debug_renderer_info');
  return String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch (err) { return 'unknown'; } }"""
BENCH_JS = """([t, n]) => { const end = player.duration - 0.01, a = performance.now(); player.render(t); player.flush(); const cold = performance.now() - a; let sum = 0, max = 0;
  for (let i = 1; i <= n; i++) { const b = performance.now(); player.render(Math.min(end, t + i / 60)); player.flush(); const d = performance.now() - b; sum += d; if (d > max) max = d; }
  return { cold, warm: n ? sum / n : cold, max }; }"""
# Give the stage canvas another backing size, exactly as the live player's governor does (the style is told, so WebGL targets follow).
SCALE_JS = """s => { const c = document.getElementById('rl-stage'), st = Reel.styles[(window.__VIDEO_META__ || {}).style] || {};
  c.width = Math.round(player.width * s); c.height = Math.round(player.height * s); if (st.resize) st.resize(c.width, c.height); }"""
STYLE_JS = "(() => { const s = Reel.styles[(window.__VIDEO_META__ || {}).style] || {}; return { id: s.id || '', gpu: !!s.gpu, tier: s.tier || null }; })()"


def font(size):
    """A system sans for the labels: Linux, Windows and macOS names in turn, then Pillow's built-in face."""
    for name in ("DejaVuSans-Bold.ttf", "DejaVuSans.ttf", "LiberationSans-Bold.ttf", "arialbd.ttf", "arial.ttf", "segoeui.ttf", "Arial Bold.ttf", "Arial.ttf", "Helvetica.ttc"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    try:
        return ImageFont.load_default(size)  # Pillow >= 10.1 scales its built-in face
    except TypeError:
        return ImageFont.load_default()


def main():
    ap = argparse.ArgumentParser(description="Contact sheet + render-time audit for a built Reel video")
    ap.add_argument("html", help="out/<name>/index.html, or a *.scene.js file (built first)")
    ap.add_argument("--times", help="comma-separated timestamps in seconds")
    ap.add_argument("--every", type=float, help="one frame every N seconds instead of the default set")
    ap.add_argument("--cols", type=int, help="thumbnails per row (default: 8 for the default set — two scenes per row — else 6)")
    ap.add_argument("--thumb", type=int, default=270, help="thumbnail width in px")
    ap.add_argument("--bench", type=int, default=6, help="warm frames timed per timestamp")
    ap.add_argument("--no-live", action="store_true", help="skip the half-resolution (live governor) timings")
    ap.add_argument("--out", help="sheet path (default: sheet.latest.png next to the page)")
    ap.add_argument("--full", help="also save full-size PNG stills into this folder")
    ap.add_argument("--no-verify", action="store_true", help="skip the determinism re-check")
    ap.add_argument("--strict", action="store_true", help="exit 1 when any frame is over budget at full resolution")
    ap.add_argument("--chrome", help="path to a Chrome/Chromium binary")
    ap.add_argument("--gpu", action="store_true", help="time frames on the real GPU instead of the deterministic CPU rasteriser")
    ap.add_argument("--stage3d", choices=["auto", "full", "draft"], default="auto", help="three3d only — see record.py --help")
    ap.add_argument("--style", help="(scene file input) override //@style")
    ap.add_argument("--palette", help="(scene file input) override //@palette: a name from palettes.json, key=value pairs, or 'none'")
    a = ap.parse_args()
    for stream in (sys.stdout, sys.stderr):  # UTF-8 output everywhere: a Windows pipe defaults to a legacy code page
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")

    html = Path(a.html)
    if not html.is_file():
        sys.exit(f"not found: {html} — pass a built index.html or a scene file")
    if html.suffix == ".js":
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import build as builder
        try:
            html = builder.build(html, a.style, palette_override=a.palette)
        except builder.BuildError as e:
            builder.die(e.args[0])
    n_scenes, scene_dur = read_format(html)
    duration = round(n_scenes * scene_dur, 6)
    scene_of = lambda t: min(n_scenes - 1, int(t / scene_dur + 1e-9)) + 1  # noqa: E731
    default_set = not (a.times or a.every)
    if a.times:
        try:
            times = [float(x) for x in a.times.split(",") if x.strip()]
        except ValueError:
            sys.exit(f"--times must be comma-separated seconds, e.g. 0.5,4,12.3 (got {a.times!r})")
    elif a.every:
        times = [round(i * a.every, 3) for i in range(int(duration / a.every))] if a.every > 0 else []
    else:  # every scene: mid-transition, while the title animates, early and late
        times = [round(s * scene_dur + o, 2) for s in range(n_scenes) for o in sorted({0.5, min(1.5, scene_dur * 0.3), scene_dur * 0.375, scene_dur * 0.825})]
    times = [min(max(t, 0.0), duration - 1e-3) for t in times]
    if not times:
        sys.exit(f"no timestamps to check — pass --times 0.5,4,12.3 or --every with a step between 0 and {duration:g} seconds")
    out = Path(a.out) if a.out else html.parent / "sheet.latest.png"
    full = Path(a.full) if a.full else None
    if full:
        full.mkdir(parents=True, exist_ok=True)
    live = not a.no_live and a.bench > 0

    log, rows, thumbs = [], [], []
    th = round(a.thumb * H / W)
    t0 = time.time()
    with sync_playwright() as p:
        browser = launch(p, a.chrome, a.gpu)
        page = open_player(browser, html, log, a.stage3d)
        title = page.evaluate("(window.__VIDEO_META__ || {}).title || document.title")
        info = page.evaluate(STYLE_JS)
        for t in times:
            b = page.evaluate(BENCH_JS, [t, a.bench])
            page.evaluate("t => window.seek(t)", t)
            png = page.screenshot(type="png", clip={"x": 0, "y": 0, "width": W, "height": H})
            if full:
                (full / f"t{t:06.2f}.png").write_bytes(png)
            thumbs.append(Image.open(io.BytesIO(png)).convert("RGB").resize((a.thumb, th), Image.LANCZOS))
            rows.append({"t": t, **b})
            flag = "  OVER BUDGET" if b["warm"] > BUDGET_MS else ""
            print(f"  t={t:6.2f}s  scene {scene_of(t):2d}  cold {b['cold']:7.1f} ms   warm {b['warm']:6.1f} ms  (max {b['max']:6.1f}){flag}")
        mismatches = []
        if not a.no_verify:  # same frames, two different visiting orders → hashes must agree
            back = {t: page.evaluate(HASH_JS, t) for t in reversed(times)}
            fwd = {t: page.evaluate(HASH_JS, t) for t in times}
            mismatches = [t for t in times if back[t] != fwd[t]]
        if live:  # last, so resizing the stage cannot touch a frame that was captured or hashed
            page.evaluate(SCALE_JS, LIVE_SCALE)
            for r in rows:
                page.evaluate(BENCH_JS, [r["t"], 1])  # the caches for this size, kept out of the measurement
                r["live"] = page.evaluate(BENCH_JS, [r["t"], a.bench])["warm"]
        renderer = page.evaluate(RENDERER_JS)  # asked last, so the probe cannot touch a measured frame
        browser.close()

    # ── contact sheet ──────────────────────────────────────────────────────
    cols = max(1, min(a.cols or (8 if default_set else 6), len(thumbs)))
    n_rows = -(-len(thumbs) // cols)
    pad, lab, head = 14, 40, 92
    sheet = Image.new("RGB", (pad + cols * (a.thumb + pad), head + n_rows * (th + lab + pad) + pad), (24, 25, 32))
    d = ImageDraw.Draw(sheet)
    f_big, f_lab = font(30), font(19)
    warm = [r["warm"] for r in rows]
    avg, worst = sum(warm) / len(warm), max(warm)
    over = [r for r in rows if r["warm"] > BUDGET_MS]
    d.text((pad, 16), f"{title}", font=f_big, fill=(245, 245, 250))
    d.text((pad, 56), f"style {info['id']} · {n_scenes} scenes × {scene_dur:.4g} s · {len(rows)} frames · avg {avg:.1f} ms · worst {worst:.1f} ms · budget {BUDGET_MS:.0f} ms"
           + ("" if a.no_verify else f" · deterministic: {'NO' if mismatches else 'yes'}"), font=f_lab, fill=(170, 175, 190))
    for i, (im, r) in enumerate(zip(thumbs, rows)):
        x, y = pad + (i % cols) * (a.thumb + pad), head + (i // cols) * (th + lab + pad)
        sheet.paste(im, (x, y))
        hot = r["warm"] > BUDGET_MS
        d.rectangle([x, y + th, x + a.thumb, y + th + lab], fill=(92, 34, 34) if hot else (38, 40, 52))
        d.text((x + 8, y + th + 9), f"{r['t']:.2f}s  S{scene_of(r['t'])}", font=f_lab, fill=(240, 240, 245))
        txt = f"{r['warm']:.1f} ms"
        d.text((x + a.thumb - 8 - d.textlength(txt, font=f_lab), y + th + 9), txt, font=f_lab, fill=(255, 170, 160) if hot else (150, 220, 170))
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out)

    # ── report ─────────────────────────────────────────────────────────────
    soft = "swiftshader" in renderer.lower() or "llvmpipe" in renderer.lower()
    print(f"\ncontact sheet  {out}  ({sheet.width}×{sheet.height})")
    print(f"format         {n_scenes} scenes × {scene_dur:.4g} s = {duration:g} s")
    print(f"render time    avg {avg:.1f} ms · worst {worst:.1f} ms · cold worst {max(r['cold'] for r in rows):.0f} ms · {len(rows) - len(over)} of {len(rows)} frames inside {BUDGET_MS:.0f} ms"
          f"   (full resolution, {W}×{H}: what record.py captures)")
    if live:
        lv = [r["live"] for r in rows]
        print(f"live floor     avg {sum(lv) / len(lv):.1f} ms · worst {max(lv):.1f} ms · {sum(1 for v in lv if v <= BUDGET_MS)} of {len(lv)} frames inside {BUDGET_MS:.0f} ms"
              f"   ({round(W * LIVE_SCALE)}×{round(H * LIVE_SCALE)}: where the live player's governor settles when it cannot hold 60 fps)")
    print(f"               measured on {'the CPU rasteriser' if soft else 'the GPU'}: {renderer}  · {time.time() - t0:.0f}s total")
    if soft:
        print("               " + ("--gpu was requested, but this browser found no usable GPU" if a.gpu else "this is the recording path; pass --gpu to time the same frames on a real GPU"))
    if info["gpu"]:
        print(f"               {info['id']} is a GPU style: " + ("3D stage in draft quality (half resolution) because the renderer is software" if info["tier"] == "draft" else "3D stage at full quality"))
    for r in over:
        print(f"  ⚠ budget: t={r['t']:.2f}s renders in {r['warm']:.1f} ms (> {BUDGET_MS:.0f} ms)" + (f" · {r['live']:.1f} ms at the live floor" if live else ""))
    if not over:
        print(f"  ✓ every sampled frame is inside the {BUDGET_MS:.0f} ms budget")
    if not a.no_verify:
        print("  ✓ deterministic: identical pixels regardless of seek order" if not mismatches else f"  ✗ NOT deterministic at t={mismatches}")
    errors = [m for m in log if m[0] in ("error", "pageerror")]
    for kind, text in log:
        print(f"  {'✗' if kind != 'warning' else '!'} {kind}: {text}")
    if not log:
        print("  ✓ no console errors or warnings")
    sys.exit(1 if errors or mismatches or (a.strict and over) else 0)


if __name__ == "__main__":
    main()
