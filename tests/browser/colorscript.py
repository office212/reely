"""
The colour script (modules/colorscript.js) on real pixels: tests/colorscript.scene.js ('auto' over 'rise-break-release'),
tests/colorscript_keys.scene.js (keys across ocean → sunset) and tests/colorscript_clamp.scene.js (a washed-out grade),
each against the same file without its script.

  neutral   a video without a colorscript draws exactly what a neutral script draws (byte-identical frames), installs
            nothing (no per-frame QA collection, no ink hook), and its S.ink is the style's own
  auto      calm (scene 1) is cooler and less saturated than drawn, the peak warmer, more saturated and more contrasty, the
            release warmer and lighter — measured on the frames' pixels
  captions  the caption chip is painted after the grade: the chip's box barely differs while the picture around it does
  order     the same frame whatever was drawn before (seek order)
  keys      at the end of the ocean → sunset move the on-screen slots sit far closer to sunset's than to ocean's
  clamp     the washed-out grade is held back over the labels (Reel.colorscript.clamps()), S.ink is re-derived darker,
            and no label is under 3 : 1 on the frame the layout QA measures
  worlds    a world's own palette is the base the script grades (describe().base is the arctic pixel world's inside it)
  tool      `reely colorscript` paints the strip and writes the data
"""
import json
import subprocess
import sys

import numpy as np

AUTO, KEYS, CLAMP = "tests/colorscript.scene.js", "tests/colorscript_keys.scene.js", "tests/colorscript_clamp.scene.js"


def strip_script(src):
    import re
    out = re.sub(r"    colorscript: (\[[\s\S]*?\n    \]|\[\[.*\]\]|'auto'),\n", "", src)
    assert out != src, "the fixture's colorscript line was not found"
    return out


def stats(px):
    """Mean R, G, B; mean chroma (max − min channel); the luma spread (95th − 5th percentile) of an RGBA frame."""
    rgb = px[..., :3].astype(np.float64)
    luma = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    return {"r": rgb[..., 0].mean(), "g": rgb[..., 1].mean(), "b": rgb[..., 2].mean(), "chroma": (rgb.max(axis=2) - rgb.min(axis=2)).mean(),
            "spread": float(np.percentile(luma, 95) - np.percentile(luma, 5)), "luma": luma.mean(), "lo": float(np.percentile(luma, 1))}


def run(h):
    src = (h.root / AUTO).read_text(encoding="utf-8")
    plain_src = strip_script(src)
    p = h.open(AUTO)
    n = h.open(h.scene(plain_src, "plain"))
    # ── neutral: a neutral script and no script draw the same bytes; nothing is installed without one ──
    z = h.open(h.scene(plain_src.replace("    tension: 'rise-break-release',\n", "    tension: 'rise-break-release',\n    colorscript: [[0, {}]],\n"), "neutral"))
    for t in (0.5, 4.2, 7.7, 11.5):
        h.equal(z.hash(t), n.hash(t), f"a neutral colorscript draws the frame at {t} s byte for byte as no script")
    h.equal(n.eval("() => [Reel.qa.always, Reel.colorHooks.ink === null, Reel.colorscript.active()]"), [False, True, False], "no script: no QA collection, no ink hook")
    h.equal(n.eval("() => { player.render(2); const S = Reel.internals.scene(0); return S.ink === (S.style.contrast ? S.style.contrast(S) : S.style.palette.ink); }"), True,
            "no script: S.ink is the style's own")
    # ── auto: calm cool and grey, peak hot and contrasty, release warm and light ──
    calm, peak, rel = 1.5, 7.6, 11.0
    sc, sp, sr = stats(p.pixels(calm)), stats(p.pixels(peak)), stats(p.pixels(rel))
    nc, np_, nr = stats(n.pixels(calm)), stats(n.pixels(peak)), stats(n.pixels(rel))
    warm = lambda s: s["r"] - s["b"]  # noqa: E731
    h.check(warm(sc) < warm(nc) - 3, f"calm is not cooler: R−B {warm(sc):.1f} against {warm(nc):.1f} as drawn")
    # (desaturation and softness are numbers of the look — tests/unit: on a light blue ground the cool shift itself adds blue
    # chroma and darkens the darkest pixels, so neither is measured on these pixels)
    h.check(warm(sp) > warm(np_) + 3, f"the peak is not warmer: R−B {warm(sp):.1f} against {warm(np_):.1f}")
    h.check(sp["chroma"] > np_["chroma"] * 1.05, f"the peak is not more saturated: chroma {sp['chroma']:.1f} against {np_['chroma']:.1f}")
    h.check(sp["spread"] > np_["spread"] * 1.03, f"the peak has no more contrast: luma spread {sp['spread']:.1f} against {np_['spread']:.1f}")
    tint = lambda s: s["b"] / s["r"]  # noqa: E731  (lower: warmer — a light frame has R at its ceiling)
    h.check(tint(sr) < tint(nr) - 0.01 and sr["luma"] > nr["luma"] + 2, f"the release is not warm and light: B/R {tint(sr):.3f} against {tint(nr):.3f}, luma {sr['luma']:.1f} against {nr['luma']:.1f}")
    p.strip([calm, 4.5, peak, rel], h.out("auto.png"))
    # ── captions: painted after the grade ──
    t = 6.9
    L = p.layout(t)
    cap = next((i for i in L["items"] if i["kind"] == "caption"), None)
    if h.check(cap is not None, "a caption on screen at 6.9 s"):
        a, b = p.pixels(t)[..., :3].astype(np.int16), n.pixels(t)[..., :3].astype(np.int16)
        x0, y0, x1, y1 = int(cap["x"]) + 12, int(cap["y"]) + 12, int(cap["x"] + cap["w"]) - 12, int(cap["y"] + cap["h"]) - 12
        inside = float(np.abs(a[y0:y1, x0:x1] - b[y0:y1, x0:x1]).mean())
        around = float(np.abs(a[y0 - 300:y0 - 100, x0:x1] - b[y0 - 300:y0 - 100, x0:x1]).mean())
        h.check(inside < 4 and around > inside * 4, f"the caption chip is graded: MAD {inside:.2f} inside it, {around:.2f} in the picture above it")
    # ── order: the same frame whatever was drawn before ──
    want = p.hash(peak)
    p.hash(0.2)
    p.hash(11.9)
    h.equal(p.hash(peak), want, "the graded frame at the peak after seeking elsewhere")
    # ── keys: the slots move from ocean onto sunset ──
    k = h.open(KEYS)
    d = k.eval("t => Reel.colorscript.describe(t)", 5.0)
    pals = json.loads((h.root / "palettes.json").read_text(encoding="utf-8"))
    hexrgb = lambda c: np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], dtype=np.float64)  # noqa: E731
    slots = lambda pal: pal["colors"][:6] + [pal["accent"], pal["ink"], pal["paper"]]  # noqa: E731
    to_sun = np.mean([np.abs(hexrgb(g) - hexrgb(s)).sum() for g, s in zip(d["target"], slots(pals["sunset"]))])
    h.check(to_sun < 1, f"the key's target slots are sunset's (mean |Δ| {to_sun:.1f})")
    # the base is the palette the style paints with (papercut keeps its own colours whatever //@palette says)
    base, own = k.eval("t => [Reel.colorscript.describe(t).base, Reel.colorscript.slotsOf(Reel.internals.baseStyle().palette).map(Reel.colorscript.hexOf)]", 0.2)
    h.check(base == own, f"the base is the style's palette: {base} against {own}")
    graded = k.eval("t => Reel.colorscript.describe(t).graded", 5.0)
    dist = lambda a, b: np.mean([np.abs(hexrgb(x) - hexrgb(y)).sum() for x, y in zip(a, b)])  # noqa: E731
    h.check(dist(graded, slots(pals["sunset"])) < dist(base, slots(pals["sunset"])) * 0.7,
            f"on screen the slots have moved toward sunset: mean |Δ| {dist(base, slots(pals['sunset'])):.0f} drawn → {dist(graded, slots(pals['sunset'])):.0f} graded")
    k.strip([0.5, 3.5, 4.5, 8.0], h.out("keys.png"))
    # ── clamp: held back, reported, readable ──
    c = h.open(CLAMP)
    import sheet
    for t in (1.2, 2.5, 3.6, 5.75):
        L = c.eval(sheet.LAYOUT_JS, t)
        clamps = c.eval("() => Reel.colorscript.clamps()")
        h.check(len(clamps) > 0, f"the washed-out grade at {t} s is held back somewhere (clamps: {clamps})")
        low = [(i.get("text") or i["kind"], i["contrast"]) for i in L["items"] if i["kind"] in ("text", "title") and i.get("contrast") is not None and i["contrast"] < 3]
        h.check(not low, f"labels under 3 : 1 at {t} s despite the clamp: {low}")
    ink = c.eval("() => { player.render(4.5); const S = Reel.internals.scene(1); return [S.ink, S.style.contrast ? S.style.contrast(S) : S.style.palette.ink]; }")
    h.check(ink[0] != ink[1], f"S.ink is re-derived under the lifting grade: {ink[0]} (the style's {ink[1]})")
    c.strip([0.5, 2.5, 3.6, 5.2], h.out("clamp.png"))
    # ── worlds: a world's palette is the base ──
    w = h.open(h.scene(plain_src.replace("    tension: 'rise-break-release',\n",
                                         "    tension: 'rise-break-release',\n    colorscript: 'auto',\n    worlds: [{ from: '2:0', to: '3:0', style: 'pixel', palette: 'arctic' }],\n"), "worlds"))
    inside = w.eval("t => { player.render(t); return Reel.colorscript.describe(t).base; }", 4.5)
    outside = w.eval("t => { player.render(t); return Reel.colorscript.describe(t).base; }", 1.0)
    h.check(inside == slots(pals["arctic"]), f"inside the pixel@arctic world the base is arctic's slots: {inside}")
    h.check(outside != inside, "outside the world the base is the video's own style's")
    # ── the tool ──
    out = h.tmp / "cs"
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), "colorscript", AUTO, "--frames", "6", "--out", str(out)], cwd=h.root, capture_output=True, text=True, timeout=300)
    h.check(r.returncode == 0, f"reely colorscript exits {r.returncode}: {r.stderr[-400:]}")
    if (out / "colorscript.latest.json").is_file():
        rep = json.loads((out / "colorscript.latest.json").read_text(encoding="utf-8"))
        h.check(len(rep["frames"]) == 6 and rep["script"] == "auto" and rep["tension"], "the strip's data: six frames, 'auto', the tension curve")
        h.check(all(len(f["graded"]) == 9 for f in rep["frames"]), "every frame carries its nine on-screen palette slots")
        h.check((out / "colorscript.latest.png").is_file(), "the strip's picture")
