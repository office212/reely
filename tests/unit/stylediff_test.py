#!/usr/bin/env python3
"""
stylediff_test.py — tools/stylediff.py: the perceptual style signature and its distance, on synthetic pictures (no browser).

  colour      OKLab of white, black and grey; the transport cost of two colour sets (0 for the same set, the shift for a
              moved one); a recoloured picture moves the colour group and leaves texture and shape alone
  texture     a striped picture against a flat one: edges, high frequency; a noisy ground: grain
  shape       line drawings stroke, filled shapes fill; a grid of squares is axis-aligned, circles are not
  layout      the same blob top-left and bottom-right: the layout group sees it, colour hardly does
  type        light type on dark against dark type on light: the polarity
  distance    0 for the same picture, symmetric, the matrix's diagonal 0; the bar's check fails a close pair and passes a
              far one; a probe must land under the bar
  labels      parse_label, probe_base, patch_of
  differ      the styles farthest from the last delivered ones first; look_novelty 0…1, None without a signature
  cache       the key moves with the style file and the palette, not with another style

Run: python3 tests/unit/stylediff_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import stylediff as D  # noqa: E402

FAILS = []
H, W = 480, 270


def ok(cond, what):
    if not cond:
        FAILS.append(what)
        print(f"  ✗ {what}")


def canvas(bg):
    a = np.zeros((H, W, 3), np.uint8)
    a[:] = bg
    return a


def disc(a, cx, cy, r, col, ring=False):
    yy, xx = np.mgrid[:H, :W]
    d = np.hypot(xx - cx, yy - cy)
    a[(np.abs(d - r) < 1.0) if ring else (d < r)] = col
    return a


def title(a, ink):
    y0, y1 = int(D.TITLE_BAND[0] * H) + 10, int(D.TITLE_BAND[1] * H) - 10
    for x in range(40, W - 40, 18):  # bars of "type"
        a[y0:y1, x:x + 7] = ink
    return a


def sig(*frames):
    return D.signature(list(frames))


# ── colour ─────────────────────────────────────────────────────────────────
lab = D.srgb_to_oklab(np.array([[1.0, 1, 1], [0, 0, 0], [0.5, 0.5, 0.5]]))
ok(abs(lab[0, 0] - 1) < 1e-3 and abs(lab[0, 1]) < 1e-3 and abs(lab[0, 2]) < 1e-3, f"white is L 1, a b 0: {lab[0]}")
ok(abs(lab[1]).max() < 1e-6, f"black is 0: {lab[1]}")
ok(0.55 < lab[2, 0] < 0.65, f"mid grey is L ≈ 0.6: {lab[2, 0]}")
ok(D.oklab_to_hex(D.srgb_to_oklab(np.array([1.0, 0.2, 0.4]))) == "#ff3366", "OKLab → hex round trip")
A = np.array([[0.5, 0.0, 0.0], [0.8, 0.1, 0.0]])
ok(D.transport(A, [0.5, 0.5], A, [0.5, 0.5]) < 1e-4, "the same colour set costs nothing to move")
moved = D.transport(A, [0.5, 0.5], A + [0.05, 0, 0], [0.5, 0.5])
ok(abs(moved - 0.05) < 0.005, f"a set moved by 0.05 costs 0.05: {moved}")
ok(D.transport(A, [0.9, 0.1], A, [0.1, 0.9]) > 0.15, "the same colours in other amounts cost the difference")
ok(D.colour_transport(A, [0.5, 0.5], A, [0.5, 0.5]) == 0 and abs(D.colour_transport(A, [0.5, 0.5], A + 0.05, [0.5, 0.5]) - D.colour_transport(A + 0.05, [0.5, 0.5], A, [0.5, 0.5])) < 1e-12,
   "the debiased cost is 0 for the same set and symmetric")


def scene(bg, fg, kind="fill", where=(0.5, 0.55), ink=(30, 30, 40)):
    a = canvas(bg)
    cx, cy = where[0] * W, where[1] * H
    if kind == "fill":
        disc(a, cx, cy, 70, fg)
        disc(a, cx - 60, cy + 120, 30, fg)
    elif kind == "line":
        for r in (30, 50, 70, 90):
            disc(a, cx, cy, r, fg, ring=True)
    elif kind == "squares":
        for gy in range(int(cy - 90), int(cy + 90), 40):
            for gx in range(int(cx - 90), int(cx + 90), 40):
                a[gy:gy + 26, gx:gx + 26] = fg
    return title(a, ink)


base = scene((240, 232, 220), (220, 80, 60))
recol = scene((220, 236, 245), (60, 110, 220))
sb, sr = sig(base), sig(recol)
d, g = D.distance(sb, sr)
ok(g["colour"] > 2 * max(g["texture"], g["shape"]), f"a recoloured picture moves colour, not texture or shape: {g}")
ok(D.distance(sb, sb)[0] < 1e-9, "a picture is 0 from itself")
ok(abs(D.distance(sb, sr)[0] - D.distance(sr, sb)[0]) < 1e-9, "the distance is symmetric")

# ── texture and shape ──────────────────────────────────────────────────────
flat = sig(scene((240, 232, 220), (220, 80, 60)))
stripes = scene((240, 232, 220), (220, 80, 60))
stripes[::4] = (200, 190, 180)
st = sig(stripes)
ok(st["texture"]["edges"][0] > flat["texture"]["edges"][0] + 0.1, f"stripes have more edges: {st['texture']['edges']} vs {flat['texture']['edges']}")
ok(st["texture"]["hf"] > flat["texture"]["hf"], "stripes carry more high frequency")
noisy = scene((240, 232, 220), (220, 80, 60)).astype(int) + np.random.RandomState(1).randint(-6, 7, (H, W, 1))
sn = sig(np.clip(noisy, 0, 255).astype(np.uint8))
ok(sn["texture"]["grain"] > flat["texture"]["grain"] + 0.003, f"a noisy ground has grain: {sn['texture']['grain']} vs {flat['texture']['grain']}")
lines, fills = sig(scene((245, 245, 245), (20, 20, 20), "line")), sig(scene((245, 245, 245), (20, 20, 20), "fill"))
ok(lines["shape"]["stroke"] > fills["shape"]["stroke"], f"rings stroke more than discs: {lines['shape']['stroke']} vs {fills['shape']['stroke']}")
squares = sig(scene((245, 245, 245), (20, 20, 20), "squares"))
ok(squares["shape"]["axis"] > lines["shape"]["axis"] + 0.1, f"squares are axis-aligned, rings are not: {squares['shape']['axis']} vs {lines['shape']['axis']}")
ok(lines["shape"]["entropy"] > squares["shape"]["entropy"], "rings point every way")
ok(D.distance(lines, fills)[1]["shape"] > D.distance(fills, sig(scene((245, 245, 245), (30, 30, 30), "fill")))[1]["shape"], "line work against fills is a shape difference")

# ── layout and type ────────────────────────────────────────────────────────
tl, br = sig(scene((240, 240, 240), (200, 60, 60), where=(0.25, 0.35))), sig(scene((240, 240, 240), (200, 60, 60), where=(0.72, 0.8)))
d, g = D.distance(tl, br)
ok(g["layout"] > 1.0 and g["colour"] < 0.5, f"the same blob elsewhere is a layout difference: {g}")
dark = sig(scene((20, 20, 30), (200, 60, 60), ink=(245, 245, 245)))
ok(dark["type"]["polarity"] > 0.3 and sb["type"]["polarity"] < -0.3, f"light type on dark and dark type on light: {dark['type']['polarity']} {sb['type']['polarity']}")

# ── matrix, pairs, the check ───────────────────────────────────────────────
sigs = {"a": sb, "b": sr, "c": lines, "a2": sig(scene((240, 232, 220), (222, 82, 60)))}
L, M, G = D.matrix(sigs)
ok(all(M[i, i] == 0 for i in range(len(L))) and np.allclose(M, M.T), "the matrix is symmetric with a zero diagonal")
P = D.pairs(L, M, G)
ok(P[0][1:3] in (("a", "a2"), ("a2", "a")), f"the closest pair is the near-copy: {P[0][:3]}")
fails, notes = D.check(L, M, G, bar=D.BAR)
ok(any("a and a2" in f or "a2 and a" in f for f in fails) and not any(" c " in f for f in fails), f"the near-copy fails the bar, the others pass: {fails}")
sigs2 = {"a": sb, "a%x=#000": sigs["a2"], "c": lines}
L, M, G = D.matrix(sigs2)
fails, notes = D.check(L, M, G, bar=D.BAR, probes=["a%x=#000"])
ok(not fails and notes and notes[0].startswith("✓"), f"a probe under the bar is caught, and is not itself a failure: {fails} {notes}")
fails, notes = D.check(L, M, G, bar=0.0001, probes=["a%x=#000"])
ok(any("NOT caught" in f for f in fails), f"a probe over the bar fails the check: {fails}")

# ── labels ─────────────────────────────────────────────────────────────────
ok(D.parse_label("flat") == ("flat", None) and D.parse_label("genome:zuba") == ("genome:zuba", None), "plain labels")
ok(D.parse_label("flat@ocean accent=#ff0066") == ("flat", "ocean accent=#ff0066"), "a style in a palette")
ok(D.parse_label("flat%coral=#3a86ff") == ("flat", None) and D.patch_of("flat%coral=#3a86ff,accent=#111111") == {"coral": "#3a86ff", "accent": "#111111"}, "a patched style")
ok(D.probe_base("flat%coral=#3a86ff") == "flat" and D.probe_base("origami@candy accent=#3a86ff") == "origami@candy" and D.probe_base("origami@ocean") == "origami", "probe bases")
ok(D._style_exists("flat") and D._style_exists("genome:zuba") and not D._style_exists("genome:nosuch") and not D._style_exists("nosuch"), "a partial --update keeps the genomes' signatures")

# ── differ from the last videos ────────────────────────────────────────────
ledger = {"videos": [{"style": "c"}, {"style": "a", "palette": None}]}
out = D.differ(ledger, last=1, sigs={"a": sb, "b": sr, "c": lines})
ok(out["recent"] == [("a", None)], f"the newest delivered video first: {out['recent']}")
ok(out["styles"][0][0] == "c" and out["styles"][-1][0] == "a" and out["styles"][-1][1] == 0, f"the farthest look first, the last video's own last: {out['styles']}")
nov = D.look_novelty("c", ledger, last=1, sigs={"a": sb, "c": lines})
ok(nov is not None and 0 < nov <= 1 and D.look_novelty("a", ledger, last=1, sigs={"a": sb, "c": lines}) == 0, f"look novelty: {nov}")
ok(D.look_novelty("zzz", ledger, sigs={"a": sb}) is None, "no signature, no look novelty")

# ── the cache key ──────────────────────────────────────────────────────────
k1, k2 = D.cache_key("flat"), D.cache_key("flat@ocean")
ok(k1 != k2 and k1 == D.cache_key("flat") and k1 != D.cache_key("neon"), "the cache key: per style and palette, stable")
labels = D.all_styles()
ok("flat" in labels and "realistic" not in labels and any(x.startswith("genome:") for x in labels), f"every 2D style and genome, realistic only with --all: {labels}")
ok(set(D.WEIGHTS) == set(D.NORM), "a norm for every group")

print("stylediff: " + ("ok" if not FAILS else f"{len(FAILS)} failure(s)"))
sys.exit(1 if FAILS else 0)
