#!/usr/bin/env python3
"""
tools/stylediff.py — how far apart the styles LOOK: every style draws the same reference scene, and a perceptual
signature measured on its pixels says how different two styles are to the eye. `reely style distance` runs it.

    reely style distance                       every 2D style and genome on tests/variety.scene.js → the distance matrix,
                                               the closest pairs, out/variety/variety.latest.json + variety.latest.png
    reely style distance --check               exit 1 when two styles are closer than the bar (--bar, default BAR): a
                                               style signature is taken from tests/variety.signatures.json when its
                                               style file is unchanged, so only a new or edited style is drawn
    reely style distance --palettes            the palette axis too: one style (--palette-style, origami) in every palette,
                                               and every style in //@palette electric (a style that ignores palettes is named)
    reely style distance --styles flat,neon --probe "origami@candy accent=#3a86ff"   a few styles, and a near-duplicate
    reely style distance --update              re-measure every style and write tests/variety.signatures.json
    reely style library                        docs/styles-library.md + docs/img/styles-library.webp: every style and
                                               genome with its traits (look, ground, palette, texture, motion, best for)
    reely style differ [--last 3]              the styles and palettes that look most unlike the last delivered videos
                                               (videos/.ledger.json)

The signature (all measured on the four contact frames, one per scene, drawn at the proxy's half size 540 × 960):
    colour      the eight dominant colours in OKLab (k-means, weighted) — compared by optimal transport — and the
                lightness / chroma spread, the share of dark, light and saturated pixels, a chroma-weighted hue histogram
    texture     edge density (soft and hard edges), the gradient-orientation histogram, the high-frequency share of the
                detail (grain, dither, hatching) and the noise floor of flat areas
    shape       stroke against fill (pixels a 5 × 5 median removes; pixels in flat regions), roundness (how evenly the
                edges point every way; how much of them is axis-aligned) and dark outlines
    layout      where the mass sits: the frame's difference from its own background on a 4 × 6 grid
    type        the title band: ink coverage, light-on-dark or dark-on-light, stroke width, the ink's chroma and spread
Each group's distance is divided by its typical size between the hand-written styles (NORM, calibrated once with
--calibrate), and the distance is the weighted mean (WEIGHTS): about 1 for two ordinary different styles, 0 for the same
pixels. A pair under BAR fails --check; the bar sits between the closest two hand-written styles and a style that only
changes a palette slot (tests/browser/variety.py proves both sides).
"""
import argparse
import hashlib
import io
import json
import math
import re
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

FIXTURE = ROOT / "tests" / "variety.scene.js"
CACHE = ROOT / "tests" / "variety.signatures.json"
OUT = ROOT / "out" / "variety"
LEDGER = ROOT / "videos" / ".ledger.json"
LIBRARY_MD = ROOT / "docs" / "styles-library.md"
LIBRARY_IMG = ROOT / "docs" / "img" / "styles-library.webp"
FORMAT = "reely-variety/1"
VERSION = 1  # bump when the signature's maths changes: every cached signature is measured again
SIZE = (540, 960)  # the proxy's frame: the engine draws at half scale
AT = 0.62  # where in each scene the contact frame is taken (everything in the fixture is there from its first frame)
TITLE_BAND = (215 / 1920, 500 / 1920)  # the title zone of the 9:16 frame, as shares of the height
GPU = {"realistic"}  # left out by default: a lit 3D shot needs a `shot`, the reference scene has none (--all draws it)
WEIGHTS = {"colour": 0.32, "texture": 0.2, "shape": 0.2, "layout": 0.1, "type": 0.18}
# The typical size of each group's raw distance between two different hand-written styles (the median over every pair
# of the 2D styles, `--calibrate` prints it again): dividing by it puts every group on the same footing.
NORM = {"colour": 0.6534, "texture": 0.2245, "shape": 0.333, "layout": 0.1694, "type": 0.4175}
BAR = 0.32  # two styles closer than this are one look. Calibrated on the 27 styles and genomes of the repository: the
#             closest two are flat · glass 0.41 and papercut · glossy 0.41 (genome:flatcut · genome:zuba 0.43); flat with
#             one slot repainted is 0.03, origami in candy with its accent changed 0.05 from origami in candy, and origami
#             in the whole candy palette 0.24 from origami in its own — the same style in other colours is one look
PALETTE_STYLE = "origami"  # the palette axis is drawn in it (it honours //@palette)
BLIND_PALETTE = "electric"  # --palettes draws every style in this palette too: a style that does not change ignores //@palette
PALETTE_BAR = 0.3  # two palettes whose colour distance (in NORM units) is under this read alike: a warning, never a failure
PROBES = ("flat%coral=#3a86ff,accent=#3a86ff", "origami@candy accent=#3a86ff", "origami@candy")  # near-duplicates the bar must
#   catch: flat with its coral repainted blue (a copied style file with one slot changed), a palette with one slot changed,
#   and a style that honours //@palette in another palette


# ══════════════════════════ colour ══════════════════════════════════════════
def srgb_to_oklab(rgb):
    """[..., 3] sRGB in 0…1 → OKLab [..., 3] (L 0…1, a and b about −0.4…0.4)."""
    c = np.asarray(rgb, dtype=np.float64)
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    m1 = np.array([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]])
    lms = np.cbrt(lin @ m1.T)
    m2 = np.array([[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099], [0.0259040371, 0.7827717662, -0.8086757660]])
    return lms @ m2.T


def oklab_to_hex(lab):
    lab = np.asarray(lab, dtype=np.float64)
    m2i = np.linalg.inv(np.array([[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099], [0.0259040371, 0.7827717662, -0.8086757660]]))
    m1i = np.linalg.inv(np.array([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]]))
    lin = ((lab @ m2i.T) ** 3) @ m1i.T
    s = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.clip(lin, 0, None) ** (1 / 2.4) - 0.055)
    r, g, b = (int(round(255 * float(np.clip(v, 0, 1)))) for v in s)
    return f"#{r:02x}{g:02x}{b:02x}"


def kmeans(points, k=8, iters=12):
    """Deterministic weighted k-means: the seeds are the centres of the k fullest cells of a coarse OKLab grid. → (centres, weights)."""
    q = np.floor(np.stack([points[:, 0] * 8, (points[:, 1] + 0.4) * 10, (points[:, 2] + 0.4) * 10], 1)).astype(np.int64)
    key = q[:, 0] * 10000 + q[:, 1] * 100 + q[:, 2]
    uniq, inv, counts = np.unique(key, return_inverse=True, return_counts=True)
    order = np.argsort(-counts, kind="stable")[:k]
    cent = np.array([points[inv == i].mean(0) for i in order])
    for _ in range(iters):
        lab = np.argmin(((points[:, None, :] - cent[None]) ** 2).sum(-1), 1)
        for j in range(len(cent)):
            m = lab == j
            if m.any():
                cent[j] = points[m].mean(0)
    lab = np.argmin(((points[:, None, :] - cent[None]) ** 2).sum(-1), 1)
    w = np.bincount(lab, minlength=len(cent)).astype(np.float64)
    w /= w.sum()
    keep = w > 0
    return cent[keep], w[keep]


def transport(a, wa, b, wb, eps=0.01, iters=300):
    """The optimal-transport cost (entropic, Sinkhorn) of moving colour set a onto b in OKLab — the earth mover's distance
    of two palettes: a colour that moved a little costs a little, a colour that is gone costs its weight × the way."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    wa, wb = np.asarray(wa, float) / np.sum(wa), np.asarray(wb, float) / np.sum(wb)
    C = np.sqrt(((a[:, None, :] - b[None, :, :]) ** 2).sum(-1))
    K = np.exp(-C / eps) + 1e-300
    u, v = np.ones(len(wa)), np.ones(len(wb))
    for _ in range(iters):
        u = wa / np.maximum(K @ v, 1e-300)
        v = wb / np.maximum(K.T @ u, 1e-300)
    P = u[:, None] * K * v[None, :]
    return float((P * C).sum())


def colour_transport(a, wa, b, wb):
    """The debiased transport cost (a Sinkhorn divergence): symmetric, and 0 for the same colour set."""
    d = 0.5 * (transport(a, wa, b, wb) + transport(b, wb, a, wa)) - 0.5 * (transport(a, wa, a, wa) + transport(b, wb, b, wb))
    return max(0.0, d)


# ══════════════════════════ the signature ═══════════════════════════════════
def _box(x, r):
    """Box blur of a 2D array with a (2r+1)² window (edges clamped), by cumulative sums."""
    p = np.pad(x, r, mode="edge")
    c = np.cumsum(np.cumsum(p, 0), 1)
    c = np.pad(c, ((1, 0), (1, 0)))
    n = 2 * r + 1
    return (c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]) / (n * n)


def _median5(x):
    from PIL import Image, ImageFilter
    im = Image.fromarray(np.clip(x * 255, 0, 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.MedianFilter(5)), dtype=np.float64) / 255


def _sobel(L):
    p = np.pad(L, 1, mode="edge")
    gx = (p[:-2, 2:] + 2 * p[1:-1, 2:] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[1:-1, :-2] + p[2:, :-2])
    gy = (p[2:, :-2] + 2 * p[2:, 1:-1] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[:-2, 1:-1] + p[:-2, 2:])
    return gx / 4, gy / 4


def frame_features(img):
    """One frame (H × W × 3 uint8) → its raw measures (the signature averages them over the frames)."""
    rgb = np.asarray(img, dtype=np.float64)[..., :3] / 255.0
    H, W = rgb.shape[:2]
    lab = srgb_to_oklab(rgb)
    L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    C = np.hypot(A, B)
    hue = np.arctan2(B, A)
    # colour statistics and a chroma-weighted hue histogram (12 bins)
    hbin = ((hue + math.pi) / (2 * math.pi) * 12).astype(int) % 12
    hist = np.bincount(hbin.ravel(), weights=np.clip(C - 0.02, 0, None).ravel(), minlength=12)
    hist = hist / hist.sum() if hist.sum() > 1e-9 else np.full(12, 1 / 12)
    stats = [L.mean(), L.std(), C.mean(), C.std(), (C > 0.1).mean(), (L < 0.35).mean(), (L > 0.85).mean()]
    # texture: gradients on the lightness
    gx, gy = _sobel(L)
    mag = np.hypot(gx, gy)
    ang = np.mod(np.arctan2(gy, gx), math.pi)
    obin = (ang / math.pi * 8).astype(int) % 8
    strong = mag > 0.04
    orient = np.bincount(obin[strong], weights=mag[strong], minlength=8)
    orient = orient / orient.sum() if orient.sum() > 1e-9 else np.full(8, 1 / 8)
    b1, b4 = _box(L, 1), _box(L, 4)
    hf, mf = np.abs(L - b1).mean(), np.abs(b1 - b4).mean()
    flat = mag < 0.02
    grain = float(np.median(np.abs(L - b1)[flat])) if flat.any() else 0.0
    edges = [(mag > 0.04).mean(), (mag > 0.2).mean()]
    # shape: stroke (thin features a 5 × 5 median removes) against fill (pixels in flat regions)
    stroke = (np.abs(L - _median5(L)) > 0.08).mean()
    local = _box(L * L, 2) - _box(L, 2) ** 2
    fill = (local < 0.0004).mean()
    ent = -(orient * np.log(orient + 1e-12)).sum() / math.log(8)
    axis = float(orient[[0, 3, 4, 7]].sum())  # the bins touching 0°, 90° and 180°: square-cut edges (0.5 when every way is as likely)
    hard = mag > 0.2
    outline = float((L[hard] < 0.3).mean()) if hard.any() else 0.0
    # layout: the difference of every pixel from the frame's own background (its median colour), on a 4 × 6 grid
    bg = np.median(lab.reshape(-1, 3), 0)
    dev = np.sqrt(((lab - bg) ** 2).sum(-1))
    gh, gw = H // 6, W // 4
    mass = dev[: gh * 6, : gw * 4].reshape(6, gh, 4, gw).mean((1, 3)).ravel()
    mass = mass / mass.sum() if mass.sum() > 1e-9 else np.full(24, 1 / 24)
    # type: the title band
    y0, y1 = int(TITLE_BAND[0] * H), int(TITLE_BAND[1] * H)
    band, bL, bC = lab[y0:y1, int(0.08 * W): int(0.92 * W)], L[y0:y1, int(0.08 * W): int(0.92 * W)], C[y0:y1, int(0.08 * W): int(0.92 * W)]
    bmed = np.median(band.reshape(-1, 3), 0)
    ink = np.sqrt(((band - bmed) ** 2).sum(-1)) > 0.15
    cover = float(ink.mean())
    if ink.sum() > 20:
        pol = float(bL[ink].mean() - bmed[0])
        ed = ink ^ (np.roll(ink, 1, 0) & np.roll(ink, -1, 0) & np.roll(ink, 1, 1) & np.roll(ink, -1, 1))
        width = float(2.0 * ink.sum() / max(1, ed.sum()))
        ichroma, ispread = float(bC[ink].mean()), float(np.sqrt(((band[ink] - band[ink].mean(0)) ** 2).sum(-1)).mean())
    else:
        pol, width, ichroma, ispread = 0.0, 0.0, 0.0, 0.0
    return {"lab": lab[::6, ::6].reshape(-1, 3), "stats": stats, "hue": hist, "orient": orient, "edges": edges, "hf": hf / (hf + mf + 1e-9),
            "grain": grain, "stroke": stroke, "fill": fill, "entropy": ent, "axis": axis, "outline": outline, "mass": mass,
            "type": [cover, pol, width, ichroma, ispread]}


def signature(frames):
    """The style's signature from its contact frames (H × W × 3 uint8 each) → a JSON-able dict."""
    ff = [frame_features(f) for f in frames]
    mean = lambda k: np.mean([f[k] for f in ff], 0)  # noqa: E731
    cent, w = kmeans(np.concatenate([f["lab"] for f in ff]), 8)
    r = lambda x, n=5: [round(float(v), n) for v in np.atleast_1d(x)]  # noqa: E731
    return {
        "colour": {"dominant": [r(c) + [round(float(x), 5)] for c, x in zip(cent, w)], "stats": r(mean("stats")), "hue": r(mean("hue"))},
        "texture": {"edges": r(mean("edges")), "orient": r(mean("orient")), "hf": r(mean("hf"))[0], "grain": r(mean("grain"))[0]},
        "shape": {"stroke": r(mean("stroke"))[0], "fill": r(mean("fill"))[0], "entropy": r(mean("entropy"))[0], "axis": r(mean("axis"))[0], "outline": r(mean("outline"))[0]},
        "layout": {"mass": r(mean("mass"))},
        "type": {"cover": r(mean("type"))[0], "polarity": r(mean("type"))[1], "width": r(mean("type"))[2], "chroma": r(mean("type"))[3], "spread": r(mean("type"))[4]},
    }


# ══════════════════════════ distance ════════════════════════════════════════
def _l1(a, b):
    return float(np.abs(np.asarray(a, float) - np.asarray(b, float)).sum())


GROUP_CAP = 3.0  # a group counts at most three typical differences
CAP = 2.0  # one feature's scaled difference counts at most this much: a scanline texture is far, not four styles far


def _d(x, y, scale):
    """A scalar's difference in units of its typical spread, capped at CAP."""
    return min(CAP, abs(float(x) - float(y)) / scale)


def raw_groups(sa, sb):
    """The five raw group distances of two signatures (each about 0…1, at most CAP)."""
    ca, cb = sa["colour"], sb["colour"]
    da, db = np.array(ca["dominant"]), np.array(cb["dominant"])
    ot = colour_transport(da[:, :3], da[:, 3], db[:, :3], db[:, 3])
    st = np.mean([_d(x, y, s) for x, y, s in zip(ca["stats"], cb["stats"], (0.5, 0.25, 0.15, 0.1, 0.5, 0.5, 0.5))])
    colour = 0.55 * min(CAP, ot / 0.25) + 0.25 * st + 0.2 * _l1(ca["hue"], cb["hue"]) / 2
    ta, tb = sa["texture"], sb["texture"]
    texture = (0.15 * _d(ta["edges"][0], tb["edges"][0], 0.3) + 0.15 * _d(ta["edges"][1], tb["edges"][1], 0.1) + 0.3 * _l1(ta["orient"], tb["orient"]) / 2
               + 0.2 * _d(ta["hf"], tb["hf"], 0.3) + 0.2 * _d(ta["grain"], tb["grain"], 0.02))
    ha, hb = sa["shape"], sb["shape"]
    shape = (0.3 * _d(ha["stroke"], hb["stroke"], 0.1) + 0.3 * _d(ha["fill"], hb["fill"], 0.5) + 0.15 * _d(ha["entropy"], hb["entropy"], 0.1)
             + 0.1 * _d(ha["axis"], hb["axis"], 0.3) + 0.15 * _d(ha["outline"], hb["outline"], 0.6))
    layout = _l1(sa["layout"]["mass"], sb["layout"]["mass"]) / 2
    ya, yb = sa["type"], sb["type"]
    typ = (0.2 * _d(ya["cover"], yb["cover"], 0.15) + 0.25 * _d(ya["polarity"], yb["polarity"], 0.8) + 0.25 * _d(ya["width"], yb["width"], 6)
           + 0.15 * _d(ya["chroma"], yb["chroma"], 0.15) + 0.15 * _d(ya["spread"], yb["spread"], 0.2))
    return {"colour": colour, "texture": texture, "shape": shape, "layout": layout, "type": typ}


def distance(sa, sb, norm=None):
    """→ (distance, {group: normalised distance}): 0 for the same pixels, about 1 for two ordinary different styles."""
    norm = norm or NORM
    g = {k: min(GROUP_CAP, v / norm[k]) for k, v in raw_groups(sa, sb).items()}
    return sum(WEIGHTS[k] * g[k] for k in WEIGHTS) / sum(WEIGHTS.values()), g


def colour_distance(sa, sb, norm=None):
    """The colour group alone, in NORM units: the palette axis."""
    return raw_groups(sa, sb)["colour"] / (norm or NORM)["colour"]


def matrix(sigs, fn=None):
    """{label: sig} → (labels, N × N distances, {(i, j): groups})."""
    fn = fn or distance
    labels = list(sigs)
    n = len(labels)
    M, G = np.zeros((n, n)), {}
    for i in range(n):
        for j in range(i + 1, n):
            out = fn(sigs[labels[i]], sigs[labels[j]])
            d, g = out if isinstance(out, tuple) else (out, {})
            M[i, j] = M[j, i] = d
            G[(i, j)] = g
    return labels, M, G


def pairs(labels, M, G=None):
    """Every pair, closest first → [(d, a, b, groups)]."""
    out = []
    for i in range(len(labels)):
        for j in range(i + 1, len(labels)):
            out.append((float(M[i, j]), labels[i], labels[j], (G or {}).get((i, j), {})))
    return sorted(out, key=lambda r: r[0])


def why_close(groups):
    """The groups two styles share (normalised distance under 0.5), the closest first."""
    return [k for k, v in sorted(groups.items(), key=lambda kv: kv[1]) if v < 0.5]


def calibrate(sigs):
    """The median raw group distance over every pair: the NORM these signatures would give."""
    labels = list(sigs)
    raw = {k: [] for k in WEIGHTS}
    for i in range(len(labels)):
        for j in range(i + 1, len(labels)):
            for k, v in raw_groups(sigs[labels[i]], sigs[labels[j]]).items():
                raw[k].append(v)
    return {k: round(float(np.median(v)), 4) for k, v in raw.items() if v}


# ══════════════════════════ what to draw ════════════════════════════════════
def probe_base(label):
    """What a probe is a near-duplicate of: 'flat%coral=#3a86ff' → 'flat'; 'origami@candy accent=#ff0066' →
    'origami@candy'; 'origami@ocean' → 'origami'."""
    if "%" in label:
        return label.split("%", 1)[0].strip()
    style, pal = parse_label(label)
    if pal and "=" in pal and "=" not in pal.split()[0]:
        return f"{style}@{pal.split()[0]}"
    return style


def _style_exists(style):
    """Whether a cached label's style is still in the repository: a style file, or a genome's JSON (a partial --update
    keeps every other style's signature, the genomes' included)."""
    if style.startswith("genome:"):
        return (ROOT / "styles" / "genomes" / f"{style.split(':', 1)[1]}.json").is_file()
    return (ROOT / "styles" / f"{style}.js").is_file()


def parse_label(label):
    """'flat' · 'genome:zuba' · 'flat@ocean' · 'flat@ocean accent=#ff0066' → (style, palette or None). A '%' part (a
    patched style, see patch_of) is not a palette."""
    style, _, pal = label.split("%", 1)[0].partition("@")
    return style.strip(), (pal.strip() or None)


def patch_of(label):
    """'flat%coral=#3a86ff,accent=#3a86ff' → {'coral': '#3a86ff', 'accent': '#3a86ff'}: the style's own palette object
    changed in the page before the first frame — the same style with one slot repainted, as a copied style file would be."""
    if "%" not in label:
        return {}
    return dict(kv.split("=", 1) for kv in label.split("%", 1)[1].split(",") if "=" in kv)


def style_files(style):
    """The files a style's look is read from: its own module (or its genome and the genome painter)."""
    if style.startswith("genome:"):
        return [ROOT / "styles" / "genomes" / f"{style[7:]}.json", ROOT / "styles" / "_genome.js"]
    return [ROOT / "styles" / f"{style}.js"]


def cache_key(label):
    """What a cached signature is valid for: the signature's version, the reference scene, the style's own files and the
    palette it is drawn in. A change to the engine does not move it (`--update` measures every style again)."""
    style, pal = parse_label(label)
    h = hashlib.sha256(f"v{VERSION}|{SIZE}|{AT}|{label}|".encode())
    for f in [FIXTURE, FIXTURE.with_name("variety.narration.json")] + style_files(style):
        h.update(f.read_bytes() if f.is_file() else b"-")
    if pal:
        named = json.loads((ROOT / "palettes.json").read_text(encoding="utf-8"))
        h.update(json.dumps(named.get(pal.split()[0]), sort_keys=True).encode())
    return h.hexdigest()[:20]


def all_styles(include_gpu=False):
    """Every hand-written style (the catalogue's order), then every genome — a new style file is in it by itself."""
    import build as builder
    names = builder.style_names()
    listed = ROOT / "styles" / "styles.json"
    if listed.is_file():
        order = list(json.loads(listed.read_text(encoding="utf-8")))
        names = [s for s in order if s in names] + [s for s in names if s not in order]
    names = [s for s in names if include_gpu or s not in GPU]
    gdir = ROOT / "styles" / "genomes"
    return names + [f"genome:{g.stem}" for g in sorted(gdir.glob("*.json"))] if gdir.is_dir() else names


def palette_names():
    return list(json.loads((ROOT / "palettes.json").read_text(encoding="utf-8")))


LOCAL = OUT / "measured.json"  # every signature drawn on this machine, so a second run draws nothing it has measured


def load_cache(path=None, local=False):
    """{label: {key, signature}} of the committed cache (and, with local, what this machine measured since)."""
    out = {}
    for f in ([path or CACHE] + ([LOCAL] if local else [])):
        try:
            data = json.loads(Path(f).read_text(encoding="utf-8"))
            out.update(data.get("entries", {}) if data.get("format") == FORMAT else {})
        except (OSError, json.JSONDecodeError):
            pass
    return out


def save_cache(entries, path=None):
    Path(path or CACHE).parent.mkdir(parents=True, exist_ok=True)
    Path(path or CACHE).write_text(json.dumps({"format": FORMAT, "about": "style signatures of tests/variety.scene.js — `reely style distance --update` writes it; "
                                 "a signature is used while its key (the style's files, the scene, the palette) is unchanged",
                                 "entries": {k: entries[k] for k in sorted(entries)}}, indent=1) + "\n", encoding="utf-8")


# ══════════════════════════ drawing the frames ══════════════════════════════
GRAB_JS = """t => { window.seek(t); const c = document.getElementById('rl-stage');
  const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = '';
  for (let k = 0; k < px.length; k += 0x8000) s += String.fromCharCode.apply(null, px.subarray(k, k + 0x8000));
  return { w: c.width, h: c.height, data: btoa(s) }; }"""


def contact_times(starts, duration):
    ends = list(starts[1:]) + [duration]
    return [s + AT * (e - s) for s, e in zip(starts, ends)]


def grab(page, t):
    import base64
    r = page.evaluate(GRAB_JS, t)
    a = np.frombuffer(base64.b64decode(r["data"]), dtype=np.uint8).reshape(r["h"], r["w"], 4)[..., :3]
    if (r["w"], r["h"]) != SIZE:
        from PIL import Image
        a = np.asarray(Image.fromarray(a).resize(SIZE, Image.LANCZOS))
    return a


def shoot(browser, label, tmp):
    """Build the reference scene in one style (and palette) and draw its contact frames → [H × W × 3 uint8]."""
    import build as builder
    import record
    style, pal = parse_label(label)
    html = builder.build(FIXTURE, style, name=re.sub(r"[^\w.-]+", "-", label)[:60], out_dir=tmp, quiet=True, palette_override=pal)
    page, errors = record.open_player(browser, html, size=SIZE)
    try:
        patch = patch_of(label)
        if patch:
            page.evaluate("p => Object.assign(player.scenes[0].style.palette, p)", patch)
        info = page.evaluate("({ starts: Array.from(player.sceneStarts), duration: player.duration })")
        n = len(json.loads(FIXTURE.with_name("variety.narration.json").read_text(encoding="utf-8"))["scenes"])  # the director's outro card is not the style's
        frames = [grab(page, t) for t in contact_times(info["starts"], info["duration"])[:n]]
    finally:
        page.close()
    if errors:
        raise RuntimeError(f"{label}: page error — {errors[0][:200]}")
    return frames


def frame_path(label, key, i):
    safe = re.sub(r"[^\w.-]+", "-", label)[:60]
    return OUT / "frames" / f"{safe}-{key[:10]}-{i}.png"


def save_frames(label, key, frames):
    from PIL import Image
    for i, f in enumerate(frames):
        p = frame_path(label, key, i)
        p.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(f).save(p, optimize=True)


def measure(labels, use_cache=True, browser=None, say=print, chrome=None, opener=None):
    """{label: signature} for every label: from the cache when its key matches, else drawn now (frames kept under
    out/variety/frames/). `opener(label) → frames` replaces the browser (the selftest's harness). → (sigs, fresh labels)."""
    cache = load_cache(local=True) if use_cache else {}
    sigs, drawn, todo = {}, [], []
    for lab in labels:
        key = cache_key(lab)
        hit = cache.get(lab)
        if hit and hit.get("key") == key:
            sigs[lab] = hit["signature"]
        else:
            todo.append((lab, key))
    if not todo:
        return sigs, drawn

    def run(shoot_one):
        for lab, key in todo:
            frames = shoot_one(lab)
            sigs[lab] = signature(frames)
            save_frames(lab, key, frames)
            mine = load_cache(LOCAL)
            mine[lab] = {"key": key, "signature": sigs[lab]}
            save_cache(mine, LOCAL)
            drawn.append(lab)
            say(f"  · {lab:<28} drawn and measured")
    if opener:
        run(opener)
    else:
        from playwright.sync_api import sync_playwright
        import record
        with sync_playwright() as pw, tempfile.TemporaryDirectory(prefix="reely-variety-") as tmp:
            b = browser or record.launch(pw, chrome)
            run(lambda lab: shoot(b, lab, Path(tmp)))
    return sigs, drawn


# ══════════════════════════ the report and the sheet ════════════════════════
def check(labels, M, G, bar=BAR, probes=()):
    """→ (failures, notes): a pair of styles (not probes) under the bar fails; a probe must land under it."""
    fails, notes = [], []
    for d, a, b, g in pairs(labels, M, G):
        if a in probes or b in probes or "@" in a or "@" in b:  # a style in another palette is the palette axis, not a new style
            continue
        if d < bar:
            fails.append(f"✗ {a} and {b} look alike: distance {d:.3f} under the bar {bar:.2f} — they share " + (", ".join(why_close(g)) or "everything"))
    for p in probes:
        if p not in labels:
            continue
        i = labels.index(p)
        base = probe_base(p)
        if base in labels:
            d = float(M[i, labels.index(base)])
            (notes if d < bar else fails).append(("✓" if d < bar else "✗") + f" the probe {p} is {d:.3f} from {base}: " + ("caught as the same look" if d < bar else f"NOT caught — the bar {bar:.2f} is too low"))
    return fails, notes


def _font(size):
    try:
        import sheet as qa
        return qa.font(size)
    except Exception:  # noqa: BLE001
        from PIL import ImageFont
        return ImageFont.load_default()


def _thumb(label, key, i, w, h):
    from PIL import Image, ImageDraw
    p = frame_path(label, key, i)
    if p.is_file():
        return Image.open(p).convert("RGB").resize((w, h), Image.LANCZOS)
    im = Image.new("RGB", (w, h), (40, 40, 52))
    ImageDraw.Draw(im).text((8, h // 2 - 8), "cached", font=_font(14), fill=(150, 150, 170))
    return im


def heat(v, lo=0.0, hi=1.6):
    """Distance → a colour: red under the bar, through amber, to a cool blue far away."""
    k = max(0.0, min(1.0, (v - lo) / (hi - lo)))
    stops = [(0.0, (200, 40, 50)), (BAR / hi, (235, 150, 40)), (0.45, (240, 225, 140)), (0.7, (90, 170, 160)), (1.0, (40, 70, 140))]
    for (k0, c0), (k1, c1) in zip(stops, stops[1:]):
        if k <= k1:
            f = (k - k0) / max(1e-9, k1 - k0)
            return tuple(int(c0[n] + (c1[n] - c0[n]) * f) for n in range(3))
    return stops[-1][1]


def draw_sheet(labels, M, G, keys, out, bar=BAR, title="Style distance", real=None):
    """A grid of every style's four contact frames, the matrix as a heatmap, and the closest pairs (of `real` styles:
    not the probes) side by side."""
    from PIL import Image, ImageDraw
    n = len(labels)
    tw, th, gap, pad = 96, 171, 4, 28
    tile = 4 * tw + 3 * gap
    cols = 4
    rows = -(-n // cols)
    grid_h = rows * (th + 46)
    cell = 34
    lab_w = 190
    hm = lab_w + n * cell
    close = [p for p in pairs(labels, M, G) if real is None or (p[1] in real and p[2] in real)][:6]
    pw, ph = 180, 320
    pair_h = 2 * ph // 2 + 70
    W = max(pad * 2 + cols * tile + (cols - 1) * pad, pad * 2 + hm + 40 + 3 * (2 * pw + 30))
    Hh = 110 + grid_h + 40 + lab_w // 2 + n * cell + 60 + 2 * (ph + 70) + 40
    im = Image.new("RGB", (W, Hh), (20, 20, 28))
    d = ImageDraw.Draw(im)
    d.text((pad, 20), title, font=_font(36), fill=(245, 245, 250))
    d.text((pad, 66), f"tests/variety.scene.js in every style · the same four frames · distance 0 = the same pixels, ≈ 1 = two ordinary different styles · the bar {bar:.2f}", font=_font(17), fill=(160, 160, 176))
    y = 110
    for i, lab in enumerate(labels):
        x0, y0 = pad + (i % cols) * (tile + pad), y + (i // cols) * (th + 46)
        for k in range(4):
            im.paste(_thumb(lab, keys[lab], k, tw, th), (x0 + k * (tw + gap), y0))
        others = [j for j in range(n) if j != i and (real is None or lab not in real or labels[j] in real)]
        nearest = min((M[i, j], labels[j]) for j in others) if others else (0, "")
        name = lab if len(lab) <= 24 else lab[:23] + "…"
        d.text((x0, y0 + th + 4), name, font=_font(17), fill=(245, 245, 250) if nearest[0] >= bar else (255, 120, 120))
        d.text((x0, y0 + th + 24), f"nearest {nearest[1][:22]} {nearest[0]:.2f}", font=_font(13), fill=(150, 160, 175))
    y += grid_h + 20
    d.text((pad, y), "The distance matrix", font=_font(24), fill=(245, 245, 250))
    y += 40
    hx = pad + lab_w
    for j, lab in enumerate(labels):  # column labels, rotated
        t = Image.new("RGBA", (lab_w - 20, 22), (0, 0, 0, 0))
        ImageDraw.Draw(t).text((0, 2), lab[:22], font=_font(14), fill=(200, 200, 215))
        t = t.rotate(60, expand=True)
        im.paste(t, (hx + j * cell + cell // 2 - t.width // 2 + 30, y), t)
    y += int(lab_w * 0.8) + 10
    for i, lab in enumerate(labels):
        d.text((pad, y + i * cell + 9), lab[:22], font=_font(14), fill=(200, 200, 215))
        for j in range(n):
            x = hx + j * cell
            if i == j:
                d.rectangle([x, y + i * cell, x + cell - 2, y + i * cell + cell - 2], fill=(50, 50, 62))
                continue
            v = float(M[i, j])
            d.rectangle([x, y + i * cell, x + cell - 2, y + i * cell + cell - 2], fill=heat(v))
            d.text((x + 4, y + i * cell + 10), f"{v:.2f}"[1:] if v < 0.995 else f"{v:.1f}", font=_font(12), fill=(20, 20, 28))
    # the closest pairs, beside the matrix
    px0 = hx + n * cell + 50
    d.text((px0, y - lab_w // 2 - 20), "The closest pairs", font=_font(24), fill=(245, 245, 250))
    for k, (dist, a, b, g) in enumerate(close):
        cx, cy = px0 + (k % 3) * (2 * pw // 2 * 2 // 2 + pw + 30), y - lab_w // 2 + 20 + (k // 3) * (ph // 2 + 90)
        for m, lab in enumerate((a, b)):
            im.paste(_thumb(lab, keys[lab], 0, pw // 2, ph // 2), (cx + m * (pw // 2 + 4), cy))
        d.text((cx, cy + ph // 2 + 6), f"{a} · {b}", font=_font(14), fill=(245, 245, 250))
        d.text((cx, cy + ph // 2 + 26), f"{dist:.3f}" + ("  ✗ under the bar" if dist < bar else ""), font=_font(14), fill=(255, 120, 120) if dist < bar else (150, 200, 160))
        d.text((cx, cy + ph // 2 + 46), "shares: " + (", ".join(why_close(g)[:3]) or "—"), font=_font(12), fill=(150, 160, 175))
    used_h = max(y + n * cell, y - lab_w // 2 + 20 + 2 * (ph // 2 + 90)) + pad
    im = im.crop((0, 0, W, min(Hh, used_h)))
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    im.save(out, optimize=True)
    return im.size


# ══════════════════════════ differ from the last video ══════════════════════
def ledger_recent(ledger, last=3):
    """The (style, palette) of the last `last` delivered videos, newest first (a realistic one has no 2D signature)."""
    vids = list((ledger or {}).get("videos", []))[::-1][:last]
    return [(v.get("style"), v.get("palette")) for v in vids if v.get("style")]


def differ(ledger=None, last=3, sigs=None):
    """The styles and palettes most unlike the last `last` delivered videos, from the cached signatures (nothing drawn).
    → {"recent": [...], "styles": [(label, distance to the nearest recent, nearest)], "palettes": [...]} far first."""
    if ledger is None:
        try:
            ledger = json.loads(LEDGER.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            ledger = {}
    sigs = sigs if sigs is not None else {k: v["signature"] for k, v in load_cache().items()}
    recent = ledger_recent(ledger, last)
    rs = [s for s, _ in recent if s in sigs]
    styles = []
    for lab, sig in sigs.items():
        if "@" in lab:
            continue
        if not rs:
            styles.append((lab, None, None))
            continue
        dn, near = min((distance(sig, sigs[r])[0], r) for r in rs)
        styles.append((lab, round(dn, 3), near))
    styles.sort(key=lambda r: (-(r[1] if r[1] is not None else 9), r[0]))
    # palettes: the colour axis, drawn in one style (origami@<palette>); a recent video without a palette is its style's own colours
    pals = [(lab.split("@", 1)[1], sig) for lab, sig in sigs.items() if lab.startswith(PALETTE_STYLE + "@") and lab.split("@", 1)[1] in palette_names()]
    rp = [p for _, p in recent if p]
    out_p = []
    for name, sig in pals:
        refs = [sigs[f"{PALETTE_STYLE}@{p}"] for p in rp if f"{PALETTE_STYLE}@{p}" in sigs]
        dn = min((colour_distance(sig, r) for r in refs), default=None)
        out_p.append((name, round(dn, 3) if dn is not None else None))
    out_p.sort(key=lambda r: (-(r[1] if r[1] is not None else 9), r[0]))
    return {"recent": recent, "styles": styles, "palettes": out_p}


def look_novelty(style, ledger, last=3, sigs=None):
    """0…1: how unlike the last delivered videos a style looks (its distance to the nearest of them, 1 from 1.2 up);
    None when either side has no cached signature. For `reely concepts`' choice of style."""
    sigs = sigs if sigs is not None else _cached_sigs()
    rs = [s for s, _ in ledger_recent(ledger, last) if s in sigs]
    if style not in sigs or not rs:
        return None
    return min(1.0, min(distance(sigs[style], sigs[r])[0] for r in rs) / 1.2)


_SIGS = None


def _cached_sigs():
    global _SIGS
    if _SIGS is None:
        _SIGS = {k: v["signature"] for k, v in load_cache().items()}
    return _SIGS


# ══════════════════════════ the library ═════════════════════════════════════
def traits(label, sig, hints, motions):
    """A style's traits in words, from its signature, styles.json and its motion signature."""
    style = label[7:] if label.startswith("genome:") else label
    h = hints.get(style, {})
    st, tx, sh, ty = sig["colour"]["stats"], sig["texture"], sig["shape"], sig["type"]
    dom = sorted(sig["colour"]["dominant"], key=lambda c: -c[3])
    swatch = [oklab_to_hex(c[:3]) for c in dom[:5]]
    ground = "dark" if st[0] < 0.45 else "light"
    chroma = "vivid" if st[4] > 0.25 else "colourful" if st[2] > 0.045 else "muted" if st[2] > 0.02 else "nearly monochrome"
    tex = []
    if tx["grain"] > 0.005:
        tex.append("grain")
    if tx["hf"] > 0.42:
        tex.append("fine detail (dots, dither, hatching)")
    if tx["edges"][0] > 0.25:
        tex.append("dense edges")
    tex.append("line work" if sh["stroke"] > 0.03 else ("solid fills" if sh["fill"] > 0.8 else "textured surfaces" if sh["fill"] < 0.5 else "shaded forms"))
    if sh["axis"] > 0.78:
        tex.append("square-cut")
    elif sh["entropy"] > 0.975:
        tex.append("soft, round forms")
    if sh["outline"] > 0.3:
        tex.append("dark outlines")
    title = ("light type on dark" if ty["polarity"] > 0.1 else "dark type on light" if ty["polarity"] < -0.1 else "type close to its ground") + (", heavy strokes" if ty["width"] > 9 else ", fine strokes" if ty["width"] < 5 else "")
    mo = motions.get(style)
    motion = f"{mo.get('entrance', '?')} entrances, {mo.get('ease', '?')}, {mo.get('cadence', 'ones')}" if isinstance(mo, dict) else "the classic pop"
    return {"look": h.get("look") or ("a style genome" if label.startswith("genome:") else ""), "ground": ground, "colour": chroma, "swatch": swatch,
            "texture": ", ".join(tex), "type": title, "motion": motion, "bestFor": ", ".join((h.get("topics") or [])[:8]) or "—"}


def _motions():
    try:
        from tools import genome
        return genome.motion_signatures()
    except Exception:  # noqa: BLE001
        return {}


def library(sigs, keys, M_labels=None, M=None):
    """docs/styles-library.md + its contact sheet: every style's traits and its nearest neighbour."""
    from PIL import Image, ImageDraw
    hints = json.loads((ROOT / "styles" / "styles.json").read_text(encoding="utf-8"))
    motions = _motions()
    labels = [lab for lab in sigs if "@" not in lab]
    labs, Mx, _ = matrix({k: sigs[k] for k in labels})
    lines = ["# The style library", "",
             "Every style and style genome, drawn on the same reference scene (`tests/variety.scene.js`) and described by what",
             "its pixels measure (`reely style library` writes this page; `reely style distance` the full matrix). Pick a look",
             "that differs from the last video: `reely style differ` names the styles farthest from the last ones delivered.", "",
             "![every style on the same four scenes](img/styles-library.webp)", "",
             "| style | look | ground · colour | palette | texture and shape | type | motion | nearest | best for |", "|---|---|---|---|---|---|---|---|---|"]
    for i, lab in enumerate(labs):
        t = traits(lab, sigs[lab], hints, motions)
        j = min((k for k in range(len(labs)) if k != i), key=lambda k: Mx[i, k]) if len(labs) > 1 else i
        sw = " ".join(f"`{c}`" for c in t["swatch"])
        lines.append(f"| `{lab}` | {t['look']} | {t['ground']} · {t['colour']} | {sw} | {t['texture']} | {t['type']} | {t['motion']} | {labs[j]} ({Mx[i, j]:.2f}) | {t['bestFor']} |")
    lines += ["", f"Distance: 0 is the same pixels, about 1 two ordinary different styles; `reely style distance --check` fails a pair under {BAR:.2f}.", ""]
    LIBRARY_MD.write_text("\n".join(lines), encoding="utf-8")
    # the contact sheet: one tile per style, scenes 1 and 3, the name and three swatches
    tw, th, cols, pad = 150, 267, 6, 18
    rows = -(-len(labs) // cols)
    sheet = Image.new("RGB", (pad + cols * (2 * tw + 4 + pad), 70 + rows * (th + 64)), (20, 20, 28))
    d = ImageDraw.Draw(sheet)
    d.text((pad, 18), "The style library — the same scene in every style", font=_font(28), fill=(245, 245, 250))
    for i, lab in enumerate(labs):
        x0, y0 = pad + (i % cols) * (2 * tw + 4 + pad), 70 + (i // cols) * (th + 64)
        for m, k in enumerate((0, 2)):
            sheet.paste(_thumb(lab, keys[lab], k, tw, th), (x0 + m * (tw + 4), y0))
        d.text((x0, y0 + th + 6), lab, font=_font(18), fill=(245, 245, 250))
        for m, c in enumerate(traits(lab, sigs[lab], hints, motions)["swatch"][:5]):
            d.rectangle([x0 + m * 22, y0 + th + 34, x0 + m * 22 + 18, y0 + th + 52], fill=c)
    LIBRARY_IMG.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(LIBRARY_IMG, "WEBP", quality=82, method=6)
    return LIBRARY_MD, LIBRARY_IMG


# ══════════════════════════ the command ═════════════════════════════════════
def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely style distance", description="how far apart the styles look, measured on their pixels (tools/stylediff.py)")
    ap.add_argument("--check", action="store_true", help="exit 1 when two styles are closer than --bar (cached signatures for unchanged styles)")
    ap.add_argument("--bar", type=float, default=BAR, help=f"the distance under which two styles are one look (default {BAR})")
    ap.add_argument("--styles", help="comma-separated labels (default: every 2D style and genome): flat · genome:zuba · flat@ocean")
    ap.add_argument("--probe", action="append", default=[], help="a near-duplicate to prove the bar with, e.g. 'flat@accent=#3a86ff' (it must land under it)")
    ap.add_argument("--palettes", action="store_true", help="the palette axis: --palette-style in every palette (colour distance)")
    ap.add_argument("--palette-style", default=PALETTE_STYLE, help="the style the palette axis is drawn in (default origami: it honours //@palette)")
    ap.add_argument("--all", action="store_true", help="the realistic style too (it has no shot on the reference scene)")
    ap.add_argument("--fresh", action="store_true", help="draw everything again (the cache is not read)")
    ap.add_argument("--update", action="store_true", help="draw everything again and write tests/variety.signatures.json")
    ap.add_argument("--calibrate", action="store_true", help="print the NORM these signatures give (the median raw group distances)")
    ap.add_argument("--no-sheet", action="store_true")
    ap.add_argument("--chrome")
    a = ap.parse_args(argv)
    labels = [x.strip() for x in a.styles.split(",") if x.strip()] if a.styles else all_styles(a.all)
    probes = list(a.probe) or (list(PROBES) if a.check or a.update else [])
    pal_labels = [f"{a.palette_style}@{p}" for p in palette_names()] if (a.palettes or a.update) else []
    blind_labels = [f"{s}@{BLIND_PALETTE}" for s in labels if "@" not in s and "%" not in s] if (a.palettes or a.update) else []
    pal_labels += [x for x in blind_labels if x not in pal_labels]
    every = list(dict.fromkeys(labels + probes + [probe_base(p) for p in probes] + pal_labels))
    print(f"style distance · {len(labels)} styles" + (f" · {len(probes)} probe(s)" if probes else "") + (f" · {len(pal_labels)} palettes in {a.palette_style}" if pal_labels else ""))
    try:
        sigs, drawn = measure(every, use_cache=not (a.fresh or a.update), chrome=a.chrome)
    except Exception as e:  # noqa: BLE001 - a build or a browser failure: one line, exit 2
        print(f"✗ cannot measure: {type(e).__name__}: {str(e).splitlines()[0] if str(e) else ''}", file=sys.stderr)
        return 2
    print(f"  {len(every) - len(drawn)} signature(s) from the cache, {len(drawn)} drawn now")
    if a.update:
        old = load_cache()
        old.update({lab: {"key": cache_key(lab), "signature": sigs[lab]} for lab in every})
        save_cache({k: v for k, v in old.items() if k in every or _style_exists(parse_label(k)[0])})
        print(f"✓ {CACHE.relative_to(ROOT)}  ({len(every)} signatures)")
    style_sigs = {k: sigs[k] for k in dict.fromkeys(labels + [x for p in probes for x in (probe_base(p), p)])}
    if a.calibrate:
        print("NORM = " + json.dumps(calibrate({k: sigs[k] for k in labels if "@" not in k and not k.startswith("genome:")})))
    L, M, G = matrix(style_sigs)
    keys = {lab: cache_key(lab) for lab in every}
    real = [lab for lab in L if "@" not in lab and "%" not in lab]
    style_pairs = [p for p in pairs(L, M, G) if p[1] in real and p[2] in real]
    print("\nthe closest pairs of styles")
    for d, x, y, g in style_pairs[:8]:
        print(f"  {d:6.3f}  {x} · {y}" + ("   ✗ under the bar" if d < a.bar else "") + f"   shares: {', '.join(why_close(g)) or '—'}")
    fails, notes = check(L, M, G, a.bar, probes)
    report = {"format": FORMAT, "bar": a.bar, "weights": WEIGHTS, "norm": NORM, "labels": L, "matrix": [[round(float(v), 4) for v in row] for row in M],
              "closest": [{"a": x, "b": y, "distance": round(d, 4), "groups": {k: round(v, 3) for k, v in g.items()}} for d, x, y, g in pairs(L, M, G)[:20]],
              "nearest": {lab: {"style": L[min((j for j in range(len(L)) if j != i), key=lambda j: M[i, j])], "distance": round(float(min(M[i, j] for j in range(len(L)) if j != i)), 4)} for i, lab in enumerate(L)} if len(L) > 1 else {},
              "failures": fails, "notes": notes, "drawn": drawn}
    if pal_labels:
        blind = [x.split("@", 1)[0] for x in blind_labels if x.split("@", 1)[0] in sigs and distance(sigs[x], sigs[x.split("@", 1)[0]])[0] < 0.02]
        report["paletteBlind"] = blind
        if blind:
            print(f"\n! {len(blind)} style(s) draw the same pixels in //@palette {BLIND_PALETTE} as in their own colours (they ignore //@palette): {', '.join(blind)}")
        axis = [f"{a.palette_style}@{p}" for p in palette_names()]
        PL, PM, _ = matrix({k: sigs[k] for k in axis}, fn=colour_distance)
        pp = pairs(PL, PM)
        print(f"\nthe palette axis ({a.palette_style}; colour distance, the bar {PALETTE_BAR})")
        for d, x, y, _ in pp[:5]:
            print(f"  {d:6.3f}  {x.split('@', 1)[1]} · {y.split('@', 1)[1]}" + ("   ! read alike" if d < PALETTE_BAR else ""))
        pal_fails = [f"! the palettes {x.split('@', 1)[1]} and {y.split('@', 1)[1]} read alike in {a.palette_style}: colour distance {d:.3f} under {PALETTE_BAR}" for d, x, y, _ in pp if d < PALETTE_BAR]
        notes += pal_fails
        report["palettes"] = {"style": a.palette_style, "labels": [x.split("@", 1)[1] for x in PL], "matrix": [[round(float(v), 4) for v in row] for row in PM],
                              "closest": [{"a": x.split("@", 1)[1], "b": y.split("@", 1)[1], "distance": round(d, 4)} for d, x, y, _ in pp[:10]], "warnings": pal_fails}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "variety.latest.json").write_text(json.dumps(report, indent=1) + "\n", encoding="utf-8")
    if not a.no_sheet:
        size = draw_sheet(L, M, G, keys, OUT / "variety.latest.png", a.bar, real=set(real))
        print(f"\nsheet  {(OUT / 'variety.latest.png').relative_to(ROOT)}  ({size[0]}×{size[1]})")
    print(f"report {(OUT / 'variety.latest.json').relative_to(ROOT)}")
    for line in notes + fails:
        print("  " + line)
    if not fails:
        print(f"✓ every two styles are at least {a.bar:.2f} apart" + (f" (closest {style_pairs[0][1]} · {style_pairs[0][2]} {style_pairs[0][0]:.3f})" if style_pairs else ""))
    return 1 if (fails and (a.check or a.update)) else 0


def library_main(argv=None):
    ap = argparse.ArgumentParser(prog="reely style library", description="docs/styles-library.md + docs/img/styles-library.webp: every style's traits")
    ap.add_argument("--fresh", action="store_true", help="draw every style again (default: cached signatures; frames drawn when missing)")
    ap.add_argument("--chrome")
    a = ap.parse_args(argv)
    labels = all_styles()
    keys = {lab: cache_key(lab) for lab in labels}
    missing = [lab for lab in labels if not frame_path(lab, keys[lab], 0).is_file()]
    sigs, _ = measure(labels, use_cache=not a.fresh, chrome=a.chrome)
    if missing and not a.fresh:  # the sheet needs the frames: draw the styles whose frames are not on disk
        more, _ = measure(missing, use_cache=False, chrome=a.chrome)
        sigs.update(more)
    md, img = library(sigs, keys)
    print(f"✓ {md.relative_to(ROOT)}\n✓ {img.relative_to(ROOT)}")
    return 0


def differ_main(argv=None):
    ap = argparse.ArgumentParser(prog="reely style differ", description="the styles and palettes that look most unlike the last delivered videos")
    ap.add_argument("--last", type=int, default=3, help="how many of the newest delivered videos to differ from (default 3)")
    ap.add_argument("--ledger", help="default videos/.ledger.json")
    ap.add_argument("--top", type=int, default=6)
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args(argv)
    ledger = None
    if a.ledger:
        ledger = json.loads(Path(a.ledger).read_text(encoding="utf-8"))
    out = differ(ledger, a.last)
    if a.json:
        print(json.dumps(out, indent=1))
        return 0
    rec = ", ".join(f"{s}" + (f" @{p}" if p else "") for s, p in out["recent"]) or "nothing delivered yet"
    print(f"the last {a.last} delivered: {rec}")
    print("styles that look most unlike them (distance to the nearest of them):")
    for lab, d, near in out["styles"][: a.top]:
        print(f"  {lab:<20} " + (f"{d:.2f}  (nearest: {near})" if d is not None else "—"))
    if out["palettes"]:
        print(f"palettes most unlike theirs (colour distance, drawn in {PALETTE_STYLE}):")
        for name, d in out["palettes"][: a.top]:
            print(f"  {name:<20} " + (f"{d:.2f}" if d is not None else "— (the last videos used their styles' own colours)"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
