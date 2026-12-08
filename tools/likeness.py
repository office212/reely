#!/usr/bin/env python3
"""
likeness.py — `reely likeness photo.jpg`: a realistic person who looks a little like you, from one photo of you.

    reely likeness me.jpg --out videos/me.likeness.json --consent "I am the person in this photo or have their permission"
    reely likeness me.jpg … --name "Ada Lovelace"     your name, only to compare with a name the photo's metadata carries
    reely likeness --check videos/me.likeness.json     is the file one this tool wrote, unchanged?

and in the scene file (//@style realistic):

    //@likeness me.likeness.json consent=yes
    shot: { subject: { object: 'woman', options: { likeness: true, lips: true } }, … }

WHAT IT MEASURES (offline, deterministic — numpy and Pillow, no network, no face recognition): on one frontal photo
(head and shoulders, eyes open, even light, a plain background) it finds the face (the largest skin-coloured region,
then the skin's own colour from its middle), the two eyes (the white of the eye and the dark of the iris inside the face),
and from them:

  tone      the median colour of two cheek patches in CIE Lab → the nearest of the cast's tones (porcelain … deep)
  hair      the colour above the forehead → the nearest of the cast's hair colours; the style from how the hair sits:
            none above the forehead → bald, a thin cap → buzz, ends above the ear → short, at the jaw → bob, past it → long
  eyes      the iris (the eye's pixels less the white, the pupil and the highlight) → brown blue green hazel grey amber
  shape     four ratios in eye distances (the face's width, the jaw against it, the nose's length, the eyes-to-chin length)
            against the anthropometric means the cast is built on → `shape: { width, jaw, nose, length }`, each −1…1:
            a slightly wider face, a squarer jaw, a longer nose, a longer chin on the Vitruvian head (styles/_cast.js)

It is an approximation: a photo's light shifts every colour, a fringe or a beard hides the outline, a turned head
misreads the ratios — whatever it cannot measure is left out (the note says what) and the cast's default stays. Curly
hair and a bun are not told apart; age and sex are not measured (you choose the person: man, woman, elder, child).
Anything the scene file writes beside `likeness: true` wins.

WHAT IT KEEPS: `reely-likeness/1` JSON — the derived parameters, the measured colours and ratios, the photo's sha256
and the consent statement. Never the pixels, never a name. A `digest` over the rest lets the build refuse a file this
tool did not write (or one edited by hand: write the change into the scene file's options instead).

CONSENT: the tool runs only with `--consent` and the statement above, word for word — the person in the photo agreed to
their likeness being used. The scene file must say it again (`consent=yes` on //@likeness), or the build refuses. It
refuses a photo whose metadata marks it as press / editorial / agency work, or names someone in it (XMP PersonInImage)
other than the `--name` you give. It must never be used for a named public figure, or anyone who has not agreed.

Exit codes: 0 written (or the check passed) · 2 refused or cannot measure (one line says why).
"""
import argparse
import hashlib
import json
import math
import re
import sys
from pathlib import Path

HELP = "a likeness from one photo of you, with --consent: tone, hair, eye colour and face shape → <name>.likeness.json for //@likeness"

ROOT = Path(__file__).resolve().parent.parent
FORMAT = "reely-likeness/1"
CONSENT = "I am the person in this photo or have their permission"
WORK = 480  # the photo is measured at this size (its longer side)
HAIR_STYLES = ("bald", "buzz", "short", "bob", "long")
SHAPE_KEYS = ("width", "jaw", "nose", "length")
# the anthropometric means the cast is built on (styles/_cast.js CANON, men and women averaged), in eye distances (IPD,
# 63 mm): the face's width (zygion 132 / 124 mm), the jaw against it (gonion 102 / 92), the nose's length (eye line to
# the nose base, 50 mm) and the eye line to the chin (115 mm) — and the share of a mean that is a whole step (shape 1)
NORMS = {"width": (2.03, 0.10), "jaw": (0.76, 0.10), "nose": (0.79, 0.12), "length": (1.825, 0.10)}
# the metadata of a photo that is not a private photo of the person: press, editorial, agency and stock words
PRESS = re.compile(r"\b(editorial|press|news|newswire|wire ?image|agency|reuters|associated press|ap photo|afp|epa|getty|shutterstock|alamy|"
                   r"istock|stock photo|paparazzi|red carpet|premiere|celebrity|public figure)\b", re.I)
TOP_KEYS = {"format", "tool", "photo", "consent", "measured", "options", "notes", "digest"}


class LikenessError(Exception):
    pass


# ══════════════════════════ the cast's palette, read from styles/_cast.js (one source of truth) ═════════
def cast_table(name):
    """TONES / HAIR / EYES of styles/_cast.js as {name: '#rrggbb'}."""
    src = (ROOT / "styles" / "_cast.js").read_text(encoding="utf-8")
    m = re.search(r"const " + name + r" = \{([^}]*)\}", src)
    if not m:
        raise LikenessError(f"styles/_cast.js has no {name} table")
    return {k: v.lower() for k, v in re.findall(r"(\w+):\s*'(#[0-9a-fA-F]{6})'", m.group(1))}


def hex_of(rgb):
    return "#" + "".join(f"{int(round(min(255, max(0, v)))):02x}" for v in rgb)


def rgb_of(hx):
    return [int(hx[i:i + 2], 16) for i in (1, 3, 5)]


def lab_of(rgb):
    """sRGB (0…255, …×3) → CIE Lab (D65), numpy."""
    import numpy as np
    c = np.asarray(rgb, dtype=np.float64) / 255.0
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]])
    xyz = c @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], axis=-1)


def nearest(lab, table, wl=1.0):
    """The name in a {name: hex} table nearest to a Lab colour (ΔE with the lightness weighted by wl)."""
    best, bd = None, 1e9
    for k, hx in table.items():
        t = lab_of(rgb_of(hx))
        d = math.sqrt((wl * (lab[0] - t[0])) ** 2 + (lab[1] - t[1]) ** 2 + (lab[2] - t[2]) ** 2)
        if d < bd - 1e-9:
            best, bd = k, d
    return best


# ══════════════════════════ consent and metadata ═════════
def norm_text(s):
    return " ".join(re.sub(r"[^\w ]+", " ", str(s or "")).lower().split())


def consent_ok(statement):
    return norm_text(statement) == norm_text(CONSENT)


def metadata_text(img):
    """The photo's descriptive metadata as {field: text}: EXIF, IPTC and XMP (what could name a person or an agency)."""
    out = {}
    try:
        ex = img.getexif()
        for tag, name in ((0x010E, "ImageDescription"), (0x013B, "Artist"), (0x8298, "Copyright"), (0x9C9B, "XPTitle"), (0x9C9C, "XPComment"),
                          (0x9C9D, "XPAuthor"), (0x9C9E, "XPKeywords"), (0x9C9F, "XPSubject")):
            v = ex.get(tag)
            if isinstance(v, (bytes, tuple, list)):
                v = bytes(v).decode("utf-16-le" if tag >= 0x9C9B else "utf-8", errors="ignore")
            if v:
                out["EXIF " + name] = str(v).strip("\x00 ")
        try:
            uc = ex.get_ifd(0x8769).get(0x9286)
            if uc:
                out["EXIF UserComment"] = uc[8:].decode("utf-8", errors="ignore") if isinstance(uc, bytes) else str(uc)  # 8 bytes name the charset
        except Exception:  # noqa: BLE001 - no Exif IFD
            pass
    except Exception:  # noqa: BLE001 - no EXIF at all
        pass
    try:
        from PIL import IptcImagePlugin
        iptc = IptcImagePlugin.getiptcinfo(img) or {}
        names = {(2, 5): "ObjectName", (2, 15): "Category", (2, 20): "SupplementalCategory", (2, 25): "Keywords", (2, 80): "Byline",
                 (2, 105): "Headline", (2, 110): "Credit", (2, 115): "Source", (2, 116): "Copyright", (2, 120): "Caption"}
        for k, name in names.items():
            v = iptc.get(k)
            if v:
                vs = v if isinstance(v, list) else [v]
                out["IPTC " + name] = "; ".join(x.decode("utf-8", errors="ignore") if isinstance(x, bytes) else str(x) for x in vs)
    except Exception:  # noqa: BLE001 - no IPTC block
        pass
    xmp = img.info.get("xmp") or img.info.get("XML:com.adobe.xmp") or b""
    if isinstance(xmp, bytes):
        xmp = xmp.decode("utf-8", errors="ignore")
    if xmp:
        out["XMP"] = xmp
    return out


def person_in_image(xmp):
    """The names XMP's Iptc4xmpExt:PersonInImage lists (as an attribute or as rdf:li items)."""
    names = []
    for m in re.finditer(r"PersonInImage\s*=\s*\"([^\"]*)\"", xmp):
        names.append(m.group(1))
    for m in re.finditer(r"<Iptc4xmpExt:PersonInImage>(.*?)</Iptc4xmpExt:PersonInImage>", xmp, re.S):
        names += re.findall(r"<rdf:li[^>]*>(.*?)</rdf:li>", m.group(1), re.S) or [m.group(1)]
    return [re.sub(r"<[^>]+>", "", n).strip() for n in names if re.sub(r"<[^>]+>", "", n).strip()]


def refusal(img, name=None):
    """Why this photo may not become a likeness (one line), or None. Pure on the image's metadata."""
    meta = metadata_text(img)
    for field, text in meta.items():
        body = text
        if field == "XMP":  # the text of the XMP, not its namespaces (a URL has 'news' or 'press' in it now and then)
            body = " ".join(re.findall(r">([^<>]+)<", text) + re.findall(r"=\"([^\"]*)\"", text))
            body = re.sub(r"https?://\S+", " ", body)
        m = PRESS.search(body)
        if m:
            return (f"the photo's metadata marks it as press / editorial / agency work ({field}: “{m.group(0)}”) — a likeness is made only "
                    f"from a photo of you (or of someone who agreed), never of a public figure")
    shown = person_in_image(meta.get("XMP", ""))
    for who in shown:
        if not name or norm_text(who) != norm_text(name):
            return (f"the photo's metadata names who is in it (PersonInImage: “{who}”)" + (f", not “{name}”" if name else "")
                    + " — a likeness is made only of the person who consents: give your own name with --name if it is you")
    return None


# ══════════════════════════ the measurement ═════════
def _grow(seed, mask, limit=4000):
    """The connected part of `mask` that holds the seed pixels (4-neighbour flood fill by repeated dilation)."""
    import numpy as np
    cur = seed & mask
    for _ in range(limit):
        n = cur.copy()
        n[1:] |= cur[:-1]
        n[:-1] |= cur[1:]
        n[:, 1:] |= cur[:, :-1]
        n[:, :-1] |= cur[:, 1:]
        n &= mask
        if (n == cur).all():
            break
        cur = n
    return cur


def _components(mask):
    """Connected components of a small boolean mask → [(size, [(y, x), …])], largest first. Pure Python BFS."""
    h, w = mask.shape
    seen = [[False] * w for _ in range(h)]
    out = []
    rows = mask.tolist()
    for y in range(h):
        for x in range(w):
            if rows[y][x] and not seen[y][x]:
                seen[y][x] = True
                stack, px = [(y, x)], []
                while stack:
                    cy, cx = stack.pop()
                    px.append((cy, cx))
                    for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                        if 0 <= ny < h and 0 <= nx < w and rows[ny][nx] and not seen[ny][nx]:
                            seen[ny][nx] = True
                            stack.append((ny, nx))
                out.append((len(px), px))
    out.sort(key=lambda c: (-c[0], c[1][0]))
    return out


def measure(img):
    """
    The derived appearance of the face in a PIL image → (measured, notes). measured: { skin, hair, iris (hex or None),
    ratios: { width, jaw, nose, length, eyes }, hairStyle, hairLength, hairTop, ipd } — no pixels. Raises LikenessError
    when there is no face to measure. Deterministic.
    """
    import numpy as np
    from PIL import Image, ImageOps
    notes = []
    im = ImageOps.exif_transpose(img).convert("RGB")
    sc = WORK / max(im.size)
    if sc < 1:
        im = im.resize((max(1, round(im.size[0] * sc)), max(1, round(im.size[1] * sc))), Image.BOX)
    rgb = np.asarray(im, dtype=np.float64)
    H, W = rgb.shape[:2]
    if min(H, W) < 64:
        raise LikenessError(f"the photo is too small to measure ({W}×{H} px) — use a head-and-shoulders photo of at least 200 px")
    lab = lab_of(rgb)
    L = lab[..., 0]
    ycc = np.asarray(im.convert("YCbCr"), dtype=np.float64)
    Y, Cb, Cr = ycc[..., 0], ycc[..., 1], ycc[..., 2]
    loose = (Cb >= 77) & (Cb <= 127) & (Cr >= 133) & (Cr <= 175) & (Y > 25)

    # 1 · the face's place: the largest skin-coloured region whose middle is in the upper three quarters (on a small copy)
    step = max(1, int(math.ceil(max(H, W) / 120)))
    small = loose[::step, ::step]
    comps = [c for c in _components(small) if sum(p[0] for p in c[1]) / c[0] < 0.75 * small.shape[0]]
    if not comps or comps[0][0] * step * step < 0.01 * H * W:
        raise LikenessError("no face found — use a frontal head-and-shoulders photo in even light (the face at least a tenth of the picture)")
    ys = [p[0] * step for p in comps[0][1]]
    xs = [p[1] * step for p in comps[0][1]]
    y0, y1, x0, x1 = min(ys), max(ys), min(xs), max(xs)
    bw, bh = x1 - x0 + 1, y1 - y0 + 1
    mid = np.zeros((H, W), bool)
    mid[int(y0 + 0.35 * bh):int(y0 + 0.65 * bh) + 1, int(x0 + 0.3 * bw):int(x0 + 0.7 * bw) + 1] = True
    core = mid & loose
    if core.sum() < 20:
        raise LikenessError("no face found — the middle of the skin-coloured region is not skin")
    skin0 = np.median(lab[core], axis=0)

    # 2 · the skin by its own colour (Lab, the lightness half-weighted: shading), the face as the part that holds the middle
    def dist(c, wl=0.5):
        return np.sqrt((wl * (lab[..., 0] - c[0])) ** 2 + (lab[..., 1] - c[1]) ** 2 + (lab[..., 2] - c[2]) ** 2)
    d0 = dist(skin0)
    spread = float(np.median(d0[core]))
    thr = min(14.0, max(8.0, 3.0 * spread + 4.0))
    skin = d0 < thr
    face = _grow(core & skin, skin)
    rows = np.where(face.any(axis=1))[0]
    if rows.size < 10:
        raise LikenessError("no face found — the skin region is too small")
    fy0, fy1 = int(rows[0]), int(rows[-1])
    left = np.full(H, -1)
    right = np.full(H, -1)
    for r in rows:
        xs_r = np.where(face[r])[0]
        left[r], right[r] = xs_r[0], xs_r[-1]
    inside = np.zeros((H, W), bool)
    for r in rows:
        inside[r, left[r]:right[r] + 1] = True
    widths = np.where(left >= 0, right - left + 1, 0)
    Ls = float(np.median(L[core & skin]))

    # 3 · the eyes: in the face's upper part, what is not skin — the white of the eye (bright, colourless) and the dark iris
    fh = min(fy1 - fy0 + 1, int(1.6 * np.percentile(widths[rows], 90)))
    ey0, ey1 = fy0 + int(0.12 * fh), fy0 + int(0.65 * fh)
    chroma = np.hypot(lab[..., 1], lab[..., 2])
    feat = inside & ~face
    margin = np.zeros((H, W), bool)
    for r in range(ey0, min(H, ey1)):
        if left[r] >= 0:
            m = int(0.08 * (right[r] - left[r] + 1))
            margin[r, left[r] + m:right[r] - m + 1] = True
    band = np.zeros((H, W), bool)
    band[ey0:ey1] = True
    feat &= margin & band
    sclera = feat & (chroma < 12) & (L > max(45.0, Ls - 25))
    dark = feat & ((L < Ls - 18) | ((d0 > thr + 6) & (L < Ls - 4)))
    cxf = float(np.median([(left[r] + right[r]) / 2 for r in range(ey0, min(H, ey1)) if left[r] >= 0]))
    eyes = []
    for side in (0, 1):
        half = np.zeros((H, W), bool)
        if side == 0:
            half[:, :int(cxf)] = True
        else:
            half[:, int(cxf) + 1:] = True
        fm = feat & half
        ry = np.where(fm.any(axis=1))[0]
        rx = np.where(fm.any(axis=0))[0]
        if ry.size == 0:
            break
        oy, ox = int(ry[0]), int(rx[0])
        crop = fm[oy:int(ry[-1]) + 1, ox:int(rx[-1]) + 1]
        best = None
        for size, px in _components(crop)[:6]:
            if size < 4:
                continue
            ws = sum(1 for (py, pxx) in px if sclera[oy + py, ox + pxx])
            cy = sum(p[0] for p in px) / size + oy
            score = (ws * 3 + size * 0.2, cy)  # the white of the eye decides; a brow has none (then: the lower one)
            if best is None or score > best[0]:
                best = (score, px)
        if best is None:
            break
        px = best[1]
        pts = [(oy + p[0], ox + p[1]) for p in px]
        drk = [p for p in pts if dark[p]]
        use = drk or pts
        eyes.append((sum(p[1] for p in use) / len(use), sum(p[0] for p in use) / len(use), pts))
    if len(eyes) < 2:
        raise LikenessError("could not find two open eyes — use a frontal photo, eyes open, no glasses that reflect")
    eyes.sort(key=lambda e: e[0])
    (lx, ly, lpts), (rx_, ry_, rpts) = eyes
    ipd = math.hypot(rx_ - lx, ry_ - ly)
    cx, ey = (lx + rx_) / 2, (ly + ry_) / 2
    fw_mid = widths[int(round(ey))] if 0 <= int(round(ey)) < H else 0
    if not ipd or not fw_mid or not 0.28 <= ipd / max(1, fw_mid) <= 0.75:
        raise LikenessError("could not find two eyes where a face has them — use a frontal photo, the head level")
    if abs(ry_ - ly) > 0.15 * ipd:
        notes.append("the head is tilted: the shape ratios are less sure")

    def at(f):
        return int(round(ey + f * ipd))

    def rowband(f0, f1):
        return [r for r in range(max(0, at(f0)), min(H, at(f1) + 1))]

    # 4 · the iris: the eyes' pixels less the white, the pupil (the darkest quarter) and the highlight
    iris_px = []
    for pts in (lpts, rpts):
        pp = [p for p in pts if not sclera[p] and d0[p] > thr]
        if len(pp) >= 4:
            lv = sorted(L[p] for p in pp)
            lo, hi = lv[len(lv) // 4], lv[int(len(lv) * 0.95) - 1] if len(lv) > 20 else lv[-1]
            iris_px += [p for p in pp if lo <= L[p] <= hi]
    iris = None
    if len(iris_px) >= 6:
        il = np.median(np.array([lab[p] for p in iris_px]), axis=0)
        iris = (hex_of(np.median(np.array([rgb[p] for p in iris_px]), axis=0)), il)
    else:
        notes.append("the iris is too small to read: the eye colour is left to the cast")

    # 5 · the skin's tone: two cheek patches under the eyes
    cheek = np.zeros((H, W), bool)
    yy, xx = np.mgrid[0:H, 0:W]
    for ex_ in (lx, rx_):
        cheek |= (xx - ex_) ** 2 + (yy - (ey + 0.65 * ipd)) ** 2 <= (0.17 * ipd) ** 2
    cheek &= face
    if cheek.sum() < 10:
        cheek = core & skin
        notes.append("the cheeks are hidden: the tone is read from the middle of the face")
    tone_lab = np.median(lab[cheek], axis=0)
    tone_hex = hex_of(np.median(rgb[cheek], axis=0))

    # 6 · the outline: the face's width at the cheekbones, the jaw, the nose's base, the chin
    def span(f0, f1):
        ws = [widths[r] for r in rowband(f0, f1) if widths[r] > 0]
        return float(np.median(ws)) if ws else None
    width = span(0.15, 0.55)
    jaw = span(0.95, 1.1)
    centre = np.abs(xx - cx) <= 0.3 * ipd
    nose = None
    nb = rowband(0.45, 0.95)
    if nb:
        darkc = centre & ~face & inside & ((L < min(Ls - 20, 0.6 * Ls)) | ((d0 > thr + 3) & (L < 0.75 * Ls)))
        counts = [int(darkc[r].sum()) for r in nb]
        peak = max(counts)
        if peak >= 2:
            k = counts.index(peak)
            while k + 1 < len(counts) and counts[k + 1] >= 0.5 * peak:
                k += 1
            nose = (nb[k] + 0.5 - ey) / ipd
    if nose is None:
        notes.append("the nostrils do not show: the nose's length is left as the cast has it")
    chin = None
    cb = rowband(1.35, 2.45)
    k = max(2, int(round(0.06 * ipd)))
    if len(cb) > 2 * k:
        mlab = [np.mean(lab[r][centre[r]], axis=0) if centre[r].any() else None for r in range(H)]
        best = None
        for r in cb:
            if r - k < 0 or r + 1 + k > H:
                continue
            above = [mlab[q] for q in range(r - k + 1, r + 1)]
            below = [mlab[q] for q in range(r + 1, r + 1 + k)]
            if any(v is None for v in above + below):
                continue
            jump = float(np.linalg.norm(np.mean(above, axis=0) - np.mean(below, axis=0)))
            if best is None or jump > best[0] + 1e-9:
                best = (jump, r)
        if best and best[0] > 4:
            chin = (best[1] + 0.5 - ey) / ipd
    if chin is None:
        notes.append("the chin's edge does not show (a beard, a scarf, the same colour below): the face's length is left as it is")

    # 7 · the hair: what is neither skin nor the background (the top corners), above the forehead and beside the face
    bgs = []
    pw, ph = max(2, int(0.08 * W)), max(2, int(0.08 * H))
    for sl in ((slice(0, ph), slice(0, pw)), (slice(0, ph), slice(W - pw, W))):
        bgs.append(np.median(lab[sl].reshape(-1, 3), axis=0))
    d_skin = dist(tone_lab, 0.7)
    d_bg = np.min(np.stack([dist(b, 1.0) for b in bgs]), axis=0)
    hairlike = (d_skin > thr + 2) & (d_bg > 14) & ~face
    crown = np.zeros((H, W), bool)
    crown[max(0, at(-2.5)):max(0, at(-1.25)), max(0, int(cx - 0.9 * ipd)):min(W, int(cx + 0.9 * ipd) + 1)] = True
    hair_px = hairlike & crown
    skin_px = (face | (d_skin < thr)) & crown
    n_hair, n_skin = int(hair_px.sum()), int(skin_px.sum())
    hair_hex, hair_lab, style, length, top = None, None, None, None, None
    if crown.sum() < 20:
        notes.append("the photo is cut off above the forehead: the hair is left to the cast")
    elif n_hair < 0.12 * crown.sum() and n_hair < 0.3 * (n_hair + n_skin + 1):
        style = "bald"
    else:
        hair_lab = np.median(lab[hair_px], axis=0)
        hair_hex = hex_of(np.median(rgb[hair_px], axis=0))
        cw = int(crown[max(0, at(-1.5))].sum()) or 1
        hr = [r for r in range(0, max(0, at(-1.25))) if (hair_px[r]).sum() >= 0.15 * cw]
        top = (ey - hr[0]) / ipd if hr else None
        like = hairlike & (dist(hair_lab, 0.7) < 18)
        cols = np.zeros(W, bool)
        for sgn in (-1, 1):
            a, b = sorted((int(cx + sgn * 1.15 * ipd), int(cx + sgn * 1.6 * ipd)))
            cols[max(0, a):min(W, b + 1)] = True
        ncol = int(cols.sum())
        end, gap = None, 0
        for r in range(max(0, int(ey)), H):
            share = like[r][cols].sum() / max(1, ncol)
            if share >= 0.3:
                end, gap = r, 0
            elif end is not None or r > ey + 0.3 * ipd:
                gap += 1
                if gap > 0.15 * ipd:
                    break
        length = ((end - ey) / ipd) if end is not None else 0.0
        if top is not None and top < 2.0:
            style = "buzz"
        elif length < 1.0:
            style = "short"
        elif length < 2.4:
            style = "bob"
        else:
            style = "long"
        if end is not None and end >= H - 2:
            notes.append("the hair runs out of the photo: it is at least as long as it looks")
    ratios = {
        "width": round(width / ipd, 4) if width else None,
        "jaw": round(jaw / width, 4) if jaw and width else None,
        "nose": round(nose, 4) if nose is not None else None,
        "length": round(chin, 4) if chin is not None else None,
        "eyes": round(ipd / width, 4) if width else None,
    }
    measured = {
        "size": [int(img.size[0]), int(img.size[1])],
        "ipd": round(ipd / W, 4),  # the eyes' distance as a share of the photo's width
        "skin": tone_hex,
        "skinLab": [round(float(v), 2) for v in tone_lab],
        "hair": hair_hex,
        "hairLab": [round(float(v), 2) for v in hair_lab] if hair_lab is not None else None,
        "hairStyle": style,
        "hairLength": round(length, 3) if length is not None else None,
        "hairTop": round(top, 3) if top is not None else None,
        "iris": iris[0] if iris else None,
        "irisLab": [round(float(v), 2) for v in iris[1]] if iris else None,
        "ratios": ratios,
    }
    return measured, notes


def options_of(measured):
    """The cast options a measurement gives: { tone, hair: { style, color }, eyes, shape } — what was not measured is left out."""
    o = {"tone": nearest(measured["skinLab"], cast_table("TONES"))}
    hair = {}
    if measured.get("hairStyle"):
        hair["style"] = measured["hairStyle"]
    if measured.get("hairLab"):
        hair["color"] = nearest(measured["hairLab"], cast_table("HAIR"))
    if hair:
        o["hair"] = hair
    if measured.get("irisLab"):
        o["eyes"] = nearest(measured["irisLab"], cast_table("EYES"), wl=0.5)
    shape = {}
    for k in SHAPE_KEYS:
        v = (measured.get("ratios") or {}).get(k)
        if v is not None:
            mean, unit = NORMS[k]
            shape[k] = round(max(-1.0, min(1.0, (v / mean - 1) / unit)), 2) + 0.0  # + 0.0: never −0
    if shape:
        o["shape"] = shape
    return o


def digest_of(doc):
    body = {k: v for k, v in doc.items() if k != "digest"}
    return hashlib.sha256(json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")).hexdigest()


def likeness(photo, consent, name=None):
    """A photo (path) → the reely-likeness/1 document. Raises LikenessError (refused, or nothing to measure)."""
    from PIL import Image
    if not consent_ok(consent):
        raise LikenessError(f"--consent: a likeness needs the consent of the person in the photo — run again with  --consent \"{CONSENT}\"  "
                            f"(word for word; only if it is true). Never for a public figure or anyone who has not agreed")
    p = Path(photo)
    try:
        data = p.read_bytes()
        img = Image.open(p)
        img.load()
    except (OSError, ValueError) as e:
        raise LikenessError(f"cannot read the photo {p.name}: {e}") from None
    why = refusal(img, name)
    if why:
        raise LikenessError(f"refused: {why}")
    measured, notes = measure(img)
    doc = {
        "format": FORMAT,
        "tool": "reely likeness",
        "photo": {"sha256": hashlib.sha256(data).hexdigest()},
        "consent": {"statement": CONSENT, "given": True},
        "measured": measured,
        "options": options_of(measured),
        "notes": notes,
    }
    doc["digest"] = digest_of(doc)
    return doc


def check_doc(doc, where="the likeness"):
    """Why a parsed likeness document may not be used (a list of lines; empty: it is one this tool wrote, unchanged)."""
    if not isinstance(doc, dict) or doc.get("format") != FORMAT:
        return [f"{where} is not a likeness `reely likeness` wrote (format {FORMAT!r} expected, got {doc.get('format') if isinstance(doc, dict) else type(doc).__name__!r})"]
    out = []
    named = [k for k in doc if k in ("name", "person", "who", "celebrity", "public")]
    if named:
        out.append(f"{where} carries a {named[0]!r} — a likeness never names anyone (and is never of a named public figure): it is measured from a photo of a person who consented, by `reely likeness`")
    extra = sorted(set(doc) - TOP_KEYS - set(named))
    if extra:
        out.append(f"{where}: unknown field(s) {', '.join(extra)} — not a file `reely likeness` wrote")
    c = doc.get("consent")
    if not (isinstance(c, dict) and c.get("given") is True and consent_ok(c.get("statement"))):
        out.append(f"{where} records no consent — measure it again with `reely likeness <photo> --consent \"{CONSENT}\"`")
    ph = doc.get("photo")
    if not (isinstance(ph, dict) and isinstance(ph.get("sha256"), str) and re.fullmatch(r"[0-9a-f]{64}", ph["sha256"])):
        out.append(f"{where} has no photo hash — not a file `reely likeness` wrote")
    if doc.get("digest") != digest_of(doc):
        out.append(f"{where} was changed after `reely likeness` wrote it (its digest does not match) — measure the photo again, "
                   f"and write what you want different into the person's options in the scene file (they win over the likeness)")
    o = doc.get("options")
    if not isinstance(o, dict):
        return out + [f"{where} has no options"]
    tones, hairs, eyes = cast_table("TONES"), cast_table("HAIR"), cast_table("EYES")
    for k in o:
        if k not in ("tone", "hair", "eyes", "shape"):
            out.append(f"{where}: options.{k} — a likeness sets tone, hair, eyes and shape only")
    if "tone" in o and o["tone"] not in tones:
        out.append(f"{where}: options.tone {o['tone']!r} — one of {' '.join(tones)}")
    if "eyes" in o and o["eyes"] not in eyes:
        out.append(f"{where}: options.eyes {o['eyes']!r} — one of {' '.join(eyes)}")
    h = o.get("hair")
    if h is not None and not (isinstance(h, dict) and set(h) <= {"style", "color"} and h.get("style", "short") in HAIR_STYLES and h.get("color", "black") in hairs):
        out.append(f"{where}: options.hair — {{ style: {' | '.join(HAIR_STYLES)}, color: {' | '.join(hairs)} }}")
    s = o.get("shape")
    if s is not None and not (isinstance(s, dict) and all(k in SHAPE_KEYS and isinstance(v, (int, float)) and -1 <= v <= 1 for k, v in s.items())):
        out.append(f"{where}: options.shape — {{ {', '.join(SHAPE_KEYS)} }}, each −1…1")
    return out


def load(path):
    """A likeness file → the document (raises LikenessError with every reason it may not be used)."""
    p = Path(path)
    try:
        doc = json.loads(p.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise LikenessError(f"{p.name}: no such file — `reely likeness <photo> --out {p.name} --consent …` writes it") from None
    except (OSError, ValueError) as e:
        raise LikenessError(f"{p.name} is not a likeness `reely likeness` wrote (not JSON: {e})") from None
    bad = check_doc(doc, p.name)
    if bad:
        raise LikenessError("; ".join(bad))
    return doc


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely likeness", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("photo", nargs="?", help="one frontal photo of you (jpg, png, webp)")
    ap.add_argument("--out", help="the likeness file to write (default: <photo>.likeness.json next to it); put it next to the scene file")
    ap.add_argument("--consent", help=f"the statement, word for word: \"{CONSENT}\"")
    ap.add_argument("--name", help="your name — only compared with a name in the photo's metadata (never stored)")
    ap.add_argument("--check", metavar="FILE", help="check a likeness file instead: written by this tool and unchanged?")
    a = ap.parse_args(argv)
    try:
        import build as builder
        builder.console()
    except Exception:  # noqa: BLE001
        pass
    try:
        if a.check:
            doc = load(a.check)
            print(f"✓ {a.check}: a likeness `reely likeness` wrote, unchanged · {json.dumps(doc['options'], ensure_ascii=False)}")
            return 0
        if not a.photo:
            ap.error("a photo (or --check FILE)")
        doc = likeness(a.photo, a.consent, a.name)
    except LikenessError as e:
        print(f"reely likeness: {e}", file=sys.stderr)
        return 2
    out = Path(a.out) if a.out else Path(a.photo).with_suffix("").with_suffix(".likeness.json")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    o = doc["options"]
    print(f"✓ {out}  ·  tone {o.get('tone')} ({doc['measured']['skin']}) · hair {json.dumps(o.get('hair'))} · eyes {o.get('eyes', '—')} · shape {json.dumps(o.get('shape'))}")
    for n in doc["notes"]:
        print(f"  ! {n}")
    print(f"  use it:  //@likeness {out.name} consent=yes   and   options: {{ likeness: true }} on the person (an approximation: anything you write beside it wins)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
