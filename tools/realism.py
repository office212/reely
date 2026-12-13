#!/usr/bin/env python3
"""
realism.py — the "character realism" grade: how real a person in a realistic frame reads, 0–100, from the rendered
pixels and what the renderer says it drew (`Reel.real.probe()`: the lens, the focus distance, the key light, every eye's
centre and radius in frame px, each subject's box).

    grade_frame(rgb, probe, cfg, later=None)   one frame (numpy uint8 [1920, 1080, 3]) → { grade, size, parts, … }
    grade_player(player, times, cfg)           frames of an open page (tools/_harness.Player) → { grade, frames }
    python3 tools/realism.py frame.png probe.json        grade one saved frame (the probe as JSON)

A frame is graded on its largest person (the largest eyes on screen) — never a stylized cast member (base: 'stylized'
stays stylized; the probe marks it). Its SIZE decides what can be judged:
  close   an eye at least `closeEye` px across (a face close-up)   every part
  mid     an eye `midEye`…`closeEye` px                            all but the lens and the eyes' size
  far     smaller                                                  exposure and presence only
A video's grade is the mean of its close and mid frames (far frames count only when there is nothing nearer).

THE PARTS (each 0…1; the grade is the weighted mean of the parts that apply, × 100; weights in judge.bar.json → realism)
  lens        close: a portrait lens — 50–135 mm is 1, 35 mm 0.3, wider 0 ("never a wide lens on a face")
  focus       close, mid: the focus distance on the near eye — within 2 % is 1, 20 % off is 0
  modeling    close, mid: the key / fill ratio across the face — the mean linear luminance of the skin on the bright
              side of the facial midline over the dark side: 2…6 (one to two and a half stops) is 1, 1 (flat) is 0
  catchlight  close, mid: every front eye shows the light source — a bright reflection in the iris (0.4), as large as a
              softbox or window would be (+0.2), and shaped like one, not a dot (+0.4)
  skin        close, mid: the face's pixels have a skin hue (CIELab hue 15°…80°, no green or purple cast) at a skin
              chroma (8…38), and its colour varies as a living face's does (the spread of a* over the lit skin: 3.5 is
              full marks, 1.2 — one flat colour — halves the part)
  flush       close: the blood under the skin — the nose and the cheeks redder (CIELab a*) than the face's median skin by
              2.5 (1; 0.5 or less is 0), and the skin under the eyes darker (L*) than the cheek below it by 2.5 (1;
              0.3 or less is 0): a face of one even colour reads as a mannequin; flush counts 0.65, under-eye 0.35
  flyaway     close: the top of the head against the background is not a helmet — thin strands stand off the
              silhouette (what a morphological opening of radius 0.022 × the eyes' distance removes, outside the head's
              hull), per column of the silhouette and per 100 px of eye distance: 2.2 or less is 0, 4 is 1; a head
              against a busy background, or with no hair above the eyes, is not measured
  texture     close: the skin's fine relief on the lit cheeks (luma less its local mean): an sd of 1.2…6 levels —
              wax under 0.5, noise over 9
  eyes        close: the eyeball's radius against the distance between the eyes is a person's (0.19 adult, 0.22 child)
  asymmetry   close, mid: the eyes' places in the head (the probe's `local`) are 1–3 % off a mirror image — a perfect
              mirror reads as CG
  pupils      close: the two pupils differ by 1–10 % (the probe's `pupil`)
  clean       close, mid: no dithered speckle on the head — the share of pixels more than 28 levels off their 3×3
              median: 0.15 % is 1, 1.5 % is 0 (stippled brows, sparkling hair)
  — behaviour, from a probe series (Reel.real.probeSeries: the scene posed, not rendered, over 20 s at 10 fps) —
  life        close, mid: the head wanders (sd of the eyes' midpoint) 1…25 % of the eyes' distance — a statue is 0
  drift       close, mid: the head's motion is not a loop — its autocorrelation, once it has crossed zero, never comes
              back over 0.55 (1); 0.9 — one sine — is 0
  blinks      close, mid: blinks every 2.5–7 s, the intervals varying by 20 % or more (the rig's lids)
  saccades    close: the eyes jump (0.4° or more between samples) at least once every 3 s
  micro       close, mid: the face is never frozen between blinks — the rig's smile, brows and squint drift (sd ≥ 0.012)
              and not on one sine
  idle        close, mid: the body stands like a body (the probe's `body` joints) — it breathes (the shoulders over the
              hips, 0.12–0.6 Hz, sd ≥ 0.6 mm), its weight moves (the hips travel ≥ 1.5 cm, not on one sine), the fingers
              rest curled (12°–75°: a flat paddle is 0) and alive (the fingertip wanders ≥ 0.4 mm about the wrist)
  cloth       close, mid: the clothes are worn, not painted on (the probe's `cloth`) — the garments fold at the joints (a crease
              band at the elbows, knees, ankles), a long-sleeved outfit has its sleeves to the wrist, and a skirt's hem
              moves with the body under it (sd ≥ 0.3 mm over the series, or a turning skirt's flare)
  feet        every size, a person who walks (stage 16; the probe's `walk`): a planted foot stays where it landed (it
              slides ≤ 1 cm in a run of planted samples), each foot steps, and the walk arrives where it goes
  grip        every size, a thing held in the hand (the probe's `hold`): it keeps to the palm and the fingertips close
              around it (1–2 cm off its surface)
  exposure    every size: under 0.5 % of the frame clipped and the subject not crushed into black
  presence    every size: the subject reads against what is around it — a linear luminance ratio of 1.5 is 1, 1.0 is 0

Every part is returned with its value and a line of text, so a grade always says why.
"""
import json
import math
import sys
from pathlib import Path

DEFAULTS = {
    "closeEye": 18.0, "midEye": 4.0,
    "weights": {"lens": 10, "focus": 10, "modeling": 12, "catchlight": 12, "skin": 12, "eyes": 4, "texture": 8, "asymmetry": 8, "pupils": 4, "clean": 10, "life": 6,
                "drift": 5, "blinks": 5, "saccades": 5, "exposure": 5, "presence": 5, "key": 6, "flush": 6, "flyaway": 6, "idle": 6, "micro": 5, "cloth": 5, "ground": 5, "operator": 4, "gamut": 4, "gesture": 5, "feet": 5, "grip": 4},
    "series": {"seconds": 20.0, "fps": 10},
}
PARTS = ("lens", "focus", "key", "modeling", "catchlight", "skin", "flush", "flyaway", "texture", "eyes", "asymmetry", "pupils", "clean", "life", "drift", "blinks", "saccades", "micro", "idle", "cloth", "ground", "operator", "gesture", "feet", "grip", "gamut", "exposure", "presence")
APPLIES = {
    "lens": ("close",), "focus": ("close", "mid"), "key": ("close", "mid"), "modeling": ("close", "mid"), "catchlight": ("close", "mid"), "skin": ("close", "mid"),
    "flush": ("close",), "flyaway": ("close",), "texture": ("close",), "eyes": ("close",), "asymmetry": ("close", "mid"), "pupils": ("close",), "clean": ("close", "mid"), "life": ("close", "mid"),
    "drift": ("close", "mid"), "blinks": ("close", "mid"), "saccades": ("close",), "micro": ("close", "mid"), "idle": ("close", "mid"), "cloth": ("close", "mid"), "ground": ("mid",), "operator": ("close", "mid"), "gesture": ("close", "mid"), "feet": ("close", "mid", "far"), "grip": ("close", "mid", "far"), "gamut": ("close", "mid", "far"),
    "exposure": ("close", "mid", "far"), "presence": ("close", "mid", "far"),
}
NATURAL_EYE = {"adult": 0.19, "child": 0.22}  # eyeball radius / interpupillary distance: 12 / 63 mm, 11.5 / 52 mm


def clamp(v, a=0.0, b=1.0):
    return a if v < a else b if v > b else v


def ramp(v, lo, hi):
    """0 at lo, 1 at hi (either direction)."""
    return clamp((v - lo) / (hi - lo)) if hi != lo else float(v >= hi)


def config(cfg=None):
    out = json.loads(json.dumps(DEFAULTS))
    for k, v in (cfg or {}).items():
        if k == "weights" and isinstance(v, dict):
            out["weights"].update(v)
        elif k in out:
            out[k] = v
    return out


# ── colour ──────────────────────────────────────────────────────────────────
def linear(rgb):
    """sRGB uint8 → linear float 0…1."""
    import numpy as np
    c = rgb.astype(np.float32) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lum(lin):
    return 0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2]


def lab(rgb):
    """sRGB uint8 → CIELab (D65) float arrays L, a, b."""
    import numpy as np
    c = linear(rgb)
    X = (0.4124 * c[..., 0] + 0.3576 * c[..., 1] + 0.1805 * c[..., 2]) / 0.95047
    Y = 0.2126 * c[..., 0] + 0.7152 * c[..., 1] + 0.0722 * c[..., 2]
    Z = (0.0193 * c[..., 0] + 0.1192 * c[..., 1] + 0.9505 * c[..., 2]) / 1.08883
    f = lambda t: np.where(t > 0.008856, np.cbrt(t), 7.787 * t + 16 / 116)  # noqa: E731
    fx, fy, fz = f(X), f(Y), f(Z)
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)


def luma8(rgb):
    return 0.2126 * rgb[..., 0].astype("float32") + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]


# ── geometry of a face from the probe ───────────────────────────────────────
def hero(probe):
    """The person to grade: the one whose eyes are largest on screen → (subject, front eyes) or (None, [])."""
    best, eyes_best, size = None, [], -1.0
    for s in (probe or {}).get("subjects") or []:
        if not s.get("person"):
            continue
        eyes = [e for e in s.get("eyes") or [] if e.get("front")]
        r = max([e["r"] for e in eyes] or [0.0])
        if not eyes and s.get("box"):
            r = 0.0
        if r > size:
            best, eyes_best, size = s, eyes, r
    return best, eyes_best


def face_geometry(eyes, r):
    """Centre between the eyes, the eyes' distance (estimated from the eye's radius when only one is visible)."""
    if len(eyes) >= 2:
        a, b = sorted(eyes, key=lambda e: e["x"])[:2]
        io = math.hypot(b["x"] - a["x"], b["y"] - a["y"])
        cx, cy = (a["x"] + b["x"]) / 2, (a["y"] + b["y"]) / 2
        return cx, cy, max(io, 2 * r)
    e = eyes[0]
    return e["x"], e["y"], r / NATURAL_EYE["adult"]


def crop(arr, x0, y0, x1, y1):
    H, W = arr.shape[:2]
    x0, y0, x1, y1 = max(0, int(x0)), max(0, int(y0)), min(W, int(math.ceil(x1))), min(H, int(math.ceil(y1)))
    return arr[y0:y1, x0:x1], (x0, y0)


def ellipse_mask(h, w, cx, cy, rx, ry):
    import numpy as np
    yy, xx = np.mgrid[0:h, 0:w]
    return ((xx + 0.5 - cx) / max(rx, 1e-6)) ** 2 + ((yy + 0.5 - cy) / max(ry, 1e-6)) ** 2 <= 1.0


def skin_mask(rgb):
    """Pixels whose colour could be skin: CIELab hue 0°…95°, some chroma, not black or blown."""
    import numpy as np
    L, a, b = lab(rgb)
    C = np.hypot(a, b)
    h = np.degrees(np.arctan2(b, a))
    return (L > 12) & (L < 97) & (C > 5) & (h > 0) & (h < 95), (L, a, b, C, h)


# ── the parts ───────────────────────────────────────────────────────────────
def part(score, value, text):
    return {"score": round(float(score), 3), "value": value, "text": text}


def p_lens(probe):
    f = float(probe.get("lens") or 0)
    s = 1.0 if 50 <= f <= 135 else 0.8 if f > 135 else 0.0 if f < 35 else 0.3 + 0.7 * ramp(f, 35, 50)
    return part(s, f, f"{f:g} mm on a face" + ("" if s >= 1 else " — a portrait wants 50–135 mm" if f < 50 else " — very long"))


def p_focus(probe, eyes):
    near = min(e["dist"] for e in eyes)
    foc = float(probe.get("focus") or 0)
    err = abs(foc - near) / max(near, 1e-6)
    s = 1.0 - ramp(err, 0.02, 0.2)
    return part(s, round(err, 4), f"focus {foc:.2f} m, the near eye {near:.2f} m ({err * 100:.1f} % off)")


def p_key(probe):
    """
    Where the key light stands, seen from the face: off the lens axis by 25–85° (loop, Rembrandt, a window, butterfly
    from above) and above the eyes. Flat on the axis the face loses its shape; behind the subject it is a silhouette.
    """
    k = probe.get("key") or {}
    a, el = k.get("angle"), k.get("elevation")
    if a is None or el is None:
        return None
    a, el = float(a), float(el)
    s = (0.3 + 0.7 * ramp(a, 8, 25)) if a < 25 else 1.0 if a <= 85 else 0.8 if a <= 130 else 0.6
    if el < 0:
        s *= 0.6
    why = "" if s >= 1 else " — flat on the lens axis" if a < 25 else " — a side light" if a <= 130 else " — behind the face"
    return part(s, round(a, 1), f"the key {a:.0f}° off the lens, {el:.0f}° up ({k.get('side', '?')})" + why + (" — from below" if el < 0 else ""))


def p_modeling(rgb, cx, cy, io):
    import numpy as np
    x0, y0 = cx - 1.0 * io, cy - 0.35 * io
    box, (ox, oy) = crop(rgb, x0, y0, cx + 1.0 * io, cy + 1.45 * io)
    if box.size == 0:
        return None
    h, w = box.shape[:2]
    m = ellipse_mask(h, w, cx - ox, cy + 0.5 * io - oy, 0.9 * io, 0.95 * io)
    sk, _ = skin_mask(box)
    m &= sk
    Y = lum(linear(box))
    xs = np.arange(w)[None, :] + ox
    left, right = m & (xs < cx - 0.08 * io), m & (xs > cx + 0.08 * io)
    nl, nr = int(left.sum()), int(right.sum())
    if min(nl, nr) < max(40, 0.04 * m.size / 2):
        return part(0.5, None, f"one side of the face is hidden ({nl} / {nr} skin px): the lighting ratio cannot be read")
    yl, yr = float(np.median(Y[left])), float(np.median(Y[right]))
    ratio = max(yl, yr) / max(min(yl, yr), 1e-5)
    s = ramp(ratio, 1.0, 2.0) if ratio < 2 else 1.0 - ramp(ratio, 6.0, 16.0)
    stops = math.log2(ratio)
    return part(s, round(ratio, 2), f"key / fill {ratio:.1f} : 1 ({stops:.1f} stops) across the face" + ("" if s >= 1 else " — flat: a portrait wants 2–6 : 1" if ratio < 2 else " — the fill side is lost"))


def catch_one(rgb, e):
    """One eye's catchlight → (score 0…1, description)."""
    import numpy as np
    r = e["r"]
    box, (ox, oy) = crop(rgb, e["x"] - 0.8 * r, e["y"] - 0.8 * r, e["x"] + 0.8 * r, e["y"] + 0.8 * r)
    if box.size == 0:
        return 0.0, "off frame"
    h, w = box.shape[:2]
    # the cornea over the iris (the iris is half the eyeball's radius): a lit sclera beside it is no catchlight
    disc = ellipse_mask(h, w, e["x"] - ox, e["y"] - oy, 0.56 * r, 0.56 * r)
    Y = luma8(box)
    vals = Y[disc]
    if vals.size < 9:
        return 0.0, "too small"
    top, med = float(vals.max()), float(np.median(vals))
    if top < 185 or top - med < 70:
        return 0.0, f"no catchlight (brightest {top:.0f}, the eye's median {med:.0f})"
    # the bright components (flood fills on the 4-neighbourhood) seeded in the middle of the iris, at a few thresholds
    # from near the top down: a catchlight beside a lit white of the eye merges with it at a low threshold, and the white
    # itself can be the brightest thing in the eye — so the cleanest shape wins, else the brightest blob at the widest
    inner = ellipse_mask(h, w, e["x"] - ox, e["y"] - oy, 0.42 * r, 0.42 * r)
    best = None
    for frac in (0.12, 0.2, 0.28, 0.35):
        hot = (Y >= top - frac * (top - med)) & disc
        seen = np.zeros_like(hot)
        seeds = np.argwhere(hot & inner)
        if not len(seeds):
            continue
        order = np.argsort(-Y[hot & inner])
        for iy, ix in seeds[order]:
            if seen[iy, ix]:
                continue
            stack = [(iy, ix)]
            seen[iy, ix] = True
            pts = []
            while stack:
                y, x = stack.pop()
                pts.append((y, x))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    yy, xx = y + dy, x + dx
                    if 0 <= yy < h and 0 <= xx < w and hot[yy, xx] and not seen[yy, xx]:
                        seen[yy, xx] = True
                        stack.append((yy, xx))
            area = len(pts)
            ys, xs = [p[0] for p in pts], [p[1] for p in pts]
            bw, bh = max(xs) - min(xs) + 1, max(ys) - min(ys) + 1
            fill = area / float(bw * bh)
            ok = fill >= 0.86 and area >= 12 and max(bw, bh) >= 4
            key = (ok, area if ok or frac == 0.35 else -1)
            if best is None or key > best[0]:
                best = (key, area, bw, bh, fill)
    if best is None:
        return 0.0, f"no catchlight on the iris (brightest {top:.0f}, the eye's median {med:.0f})"
    _, area, bw, bh, fill = best
    iris = math.pi * (0.5 * r) ** 2
    share = area / iris
    shaped = fill >= 0.86 and area >= 12 and max(bw, bh) >= 4
    s = 0.4 + (0.2 if share >= 0.025 else 0.2 * share / 0.025) + (0.4 if shaped else 0.0)
    shape = "a shape (fill %.2f)" % fill if fill >= 0.86 and area >= 12 else "a dot" if area < 12 or fill < 0.86 else "?"
    return s, f"{area} px ({share * 100:.1f} % of the iris), {shape}"


def p_catch(rgb, eyes):
    rows = [catch_one(rgb, e) for e in eyes]
    s = sum(r[0] for r in rows) / len(rows)
    return part(s, round(s, 3), "; ".join(f"eye {i + 1}: {t}" for i, (_, t) in enumerate(rows)))


def p_skin(rgb, cx, cy, io):
    import numpy as np
    box, (ox, oy) = crop(rgb, cx - 0.9 * io, cy - 0.2 * io, cx + 0.9 * io, cy + 1.4 * io)
    if box.size == 0:
        return None
    h, w = box.shape[:2]
    m = ellipse_mask(h, w, cx - ox, cy + 0.55 * io - oy, 0.75 * io, 0.8 * io)
    L, a, b = lab(box)
    C = np.hypot(a, b)
    hue = np.degrees(np.arctan2(b, a)) % 360
    use = m & (L > 15) & (L < 96) & (C > 4)
    n = int(use.sum())
    if n < 40:
        return part(0.5, None, "too little of the face is visible to read its colour")
    hs, cs = hue[use], C[use]
    good = ((hs >= 15) & (hs <= 80)).mean()
    green = ((hs > 95) & (hs < 200)).mean()
    purple = ((hs > 260) & (hs < 345)).mean()
    cm = float(np.median(cs))
    s_hue = ramp(float(good), 0.55, 0.9)
    s_chroma = 1.0 if 8 <= cm <= 38 else ramp(cm, 3, 8) if cm < 8 else 1.0 - ramp(cm, 38, 55)
    # a living face is not one colour: redder cheeks, nose, ears and lips, darker under the eyes — the spread of a*
    # (red–green) over the lit skin, the shadows left out (their chroma falls with the light)
    lit = use & (L > np.percentile(L[use], 35))
    spread = float(np.std(a[lit])) if lit.sum() > 30 else 0.0
    s_var = ramp(spread, 1.2, 3.5)
    s = s_hue * s_chroma * (0.5 + 0.5 * s_var)
    hm = float(np.degrees(np.arctan2(np.median(b[use]), np.median(a[use]))) % 360)
    return part(s, round(float(good), 3), f"{good * 100:.0f} % of the face in skin hues (median hue {hm:.0f}°, chroma {cm:.0f}); "
                f"its redness varies by {spread:.1f} (a person: 3.5 or more)"
                + (f"; {green * 100:.0f} % green" if green > 0.03 else "") + (f"; {purple * 100:.0f} % purple" if purple > 0.03 else ""))


def p_flush(rgb, cx, cy, io):
    """
    A living face is not one colour (close): the nose's tip and the cheeks' apples redder than the face's median skin, and
    a darker band under the eyes. Patches hidden by hair (little skin in them) are left out.
    """
    import numpy as np
    box, (ox, oy) = crop(rgb, cx - 1.0 * io, cy - 0.3 * io, cx + 1.0 * io, cy + 1.4 * io)
    if box.size == 0:
        return None
    h, w = box.shape[:2]
    skin, (L, a, b, C, hue) = skin_mask(box)
    face = ellipse_mask(h, w, cx - ox, cy + 0.55 * io - oy, 0.75 * io, 0.8 * io) & skin
    if face.sum() < 60:
        return part(0.5, None, "too little of the face is visible to read its blood")
    lit = face & (L > np.percentile(L[face], 25))
    med = float(np.median(a[lit])) if lit.sum() > 30 else float(np.median(a[face]))

    def patch(px, py, rx, ry):
        m = ellipse_mask(h, w, px - ox, py - oy, rx, ry)
        inside = m & skin
        return inside if m.sum() and inside.sum() >= 0.6 * m.sum() and inside.sum() >= 12 else None

    reds = []
    for (px, py, r) in ((cx, cy + 0.42 * io, 0.08 * io), (cx - 0.58 * io, cy + 0.45 * io, 0.13 * io), (cx + 0.58 * io, cy + 0.45 * io, 0.13 * io)):
        m = patch(px, py, r, r)
        if m is not None:
            reds.append(float(np.mean(a[m])) - med)
    darks = []
    for sx in (-1, 1):
        ue = patch(cx + sx * 0.5 * io, cy + 0.2 * io, 0.15 * io, 0.045 * io)
        ch = patch(cx + sx * 0.52 * io, cy + 0.42 * io, 0.15 * io, 0.07 * io)
        if ue is not None and ch is not None:
            darks.append(float(np.mean(L[ch])) - float(np.mean(L[ue])))
    if not reds and not darks:
        return part(0.5, None, "the nose, the cheeks and the under-eyes are hidden")
    red = max(reds) if reds else None
    dark = max(darks) if darks else None
    s_red = ramp(red, 0.5, 2.5) if red is not None else 0.5
    s_dark = ramp(dark, 0.3, 2.5) if dark is not None else 0.5
    txt = (f"the nose and cheeks {red:+.1f} a* over the face's median" if red is not None else "nose and cheeks hidden") + "; " + (
        f"under the eyes {dark:+.1f} L* darker than the cheek" if dark is not None else "under-eyes hidden")
    return part(0.65 * s_red + 0.35 * s_dark, None if red is None else round(red, 2), txt)


def box_blur(Y, k):
    """A k × k box mean (k odd), edges clamped."""
    import numpy as np
    P = np.pad(Y, k // 2, mode="edge")
    c = P.cumsum(0).cumsum(1)
    c = np.pad(c, ((1, 0), (1, 0)))
    h, w = Y.shape
    return (c[k:k + h, k:k + w] - c[:h, k:k + w] - c[k:k + h, :w] + c[:h, :w]) / (k * k)


def _opening(m, r):
    """A morphological opening of a boolean mask by a (2r+1)² square: what is thinner than that goes."""
    import numpy as np
    from numpy.lib.stride_tricks import sliding_window_view as sw
    k = 2 * r + 1
    er = sw(np.pad(m, r, constant_values=False), (k, k)).all(axis=(2, 3))
    return sw(np.pad(er, r, constant_values=False), (k, k)).any(axis=(2, 3))


def p_flyaway(rgb, cx, cy, io):
    import numpy as np
    box, _ = crop(rgb, cx - 2.4 * io, cy - 2.8 * io, cx + 2.4 * io, cy - 0.2 * io)
    H, W = box.shape[:2]
    if H < 24 or W < 24:
        return None
    a = box[..., :3].astype("float32")
    q = max(4, int(min(H, W) * 0.08))
    corners = np.concatenate([a[:q, :q].reshape(-1, 3), a[:q, -q:].reshape(-1, 3)])
    if float(corners.std(axis=0).max()) > 12:
        return part(0.5, None, "the background behind the head is busy — the hair's edge is not measured")
    d = np.sqrt(((a - np.median(corners, axis=0)) ** 2).sum(-1))
    m = d > 30  # a strand, not the background's own gradient
    if m.mean() < 0.05 or m[:q].mean() > 0.5:
        return part(0.5, None, "no head of hair against the background above the eyes — not measured")
    o = _opening(m, max(2, int(round(0.022 * io))))
    hull = np.maximum.accumulate(o, axis=1) & np.maximum.accumulate(o[:, ::-1], axis=1)[:, ::-1] & np.maximum.accumulate(o, axis=0)
    ext = m & ~o & ~hull
    cols = max(1, int(o.any(axis=0).sum()))
    rate = float(ext.sum()) / cols / max(io / 100.0, 0.2)
    s = ramp(rate, 2.2, 4.0)
    return part(s, round(rate, 2), f"{rate:.2f} px of stray strands per column off the hair's silhouette" + ("" if s >= 1 else " — the hair ends in a clean shell (a helmet)"))


def p_texture(rgb, cx, cy, io):
    """
    Skin is not plastic: on the lit cheeks the fine relief (pores, fine lines, vellus) — the luma's departure from its own
    local mean over ~1.5 % of the eyes' distance — has an sd of 1.2…6 levels at a close-up; under 0.5 it is wax, over 9 noise.
    """
    import numpy as np
    box, (ox, oy) = crop(rgb, cx - 0.9 * io, cy + 0.15 * io, cx + 0.9 * io, cy + 1.0 * io)
    if box.shape[0] < 12 or box.shape[1] < 12:
        return None
    h, w = box.shape[:2]
    sk, (L, a, b, C, hue) = skin_mask(box)
    yy, xx = np.mgrid[0:h, 0:w]
    gx = xx + ox
    cheeks = (np.abs(gx - cx) > 0.18 * io) & (np.abs(gx - cx) < 0.8 * io)  # the nose and the face's edge left out
    use = sk & cheeks & (L > np.percentile(L[sk], 40) if sk.sum() > 30 else sk)
    if use.sum() < 60:
        return None
    Y = luma8(box)
    k = max(3, int(round(0.015 * io)) | 1)
    hf = Y - box_blur(Y, k)
    # each cheek on its own, the calmer one counts: a strand of hair across one cheek is not the skin's relief
    sides = [use & (gx < cx), use & (gx > cx)]
    sds = [float(np.std(hf[m])) for m in sides if m.sum() >= 40]
    sd = min(sds) if sds else float(np.std(hf[use]))
    s = ramp(sd, 0.5, 1.2) * (1.0 - ramp(sd, 6.0, 9.0))
    return part(s, round(sd, 2), f"the skin's fine relief {sd:.1f} levels (sd)" + ("" if s >= 1 else " — wax: no pores, no fine lines" if sd < 1.2 else " — noisy"))


def p_eyes(subject, eyes, io):
    r = max(e["r"] for e in eyes)
    want = NATURAL_EYE["child" if subject.get("object") == "child" else "adult"]
    ratio = r / max(io, 1e-6)
    dev = abs(ratio / want - 1)
    s = 1.0 - ramp(dev, 0.06, 0.35)
    return part(s, round(ratio, 3), f"eyeball {ratio:.3f} of the eyes' distance (a person: {want:.2f})" + ("" if s >= 1 else " — enlarged" if ratio > want else " — small"))


def p_asymmetry(eyes):
    """No face is a mirror: the two eyes' places in the head (the probe's `local`, in eye radii) differ by 1–3 %."""
    if len(eyes) < 2 or not all(e.get("local") for e in eyes):
        return None
    a, b = sorted(eyes, key=lambda e: e["local"][0])[:2]
    la, lb = a["local"], b["local"]
    span = abs(la[0]) + abs(lb[0])
    if span <= 0:
        return None
    dev = math.sqrt((abs(la[0]) - abs(lb[0])) ** 2 + (la[1] - lb[1]) ** 2 + (la[2] - lb[2]) ** 2) / span
    dr = abs(a["r"] - b["r"]) / max(a["r"], b["r"])
    asym = max(dev, dr)
    s = ramp(asym, 0.003, 0.02) * (1.0 - ramp(asym, 0.08, 0.16))
    return part(s, round(asym, 4), f"the eyes sit {asym * 100:.1f} % off a mirror image" + ("" if s >= 1 else " — a perfect mirror reads as CG (a person: 1–3 %)" if asym < 0.02 else " — lopsided"))


def p_pupils(eyes):
    """Two pupils are never exactly the same size (anisocoria under 1 mm is common): 1–10 % apart."""
    ps = [e.get("pupil") for e in eyes if e.get("pupil")]
    if len(ps) < 2:
        return None
    d = abs(ps[0] - ps[1]) / (sum(ps) / len(ps))
    s = ramp(d, 0.004, 0.025) * (1.0 - ramp(d, 0.2, 0.4))
    return part(s, round(d, 4), f"the pupils differ by {d * 100:.1f} %" + ("" if s >= 1 else " — identical pupils (a person: 1–10 %)" if d < 0.025 else " — unequal"))


def p_clean(rgb, cx, cy, io):
    import numpy as np
    box, _ = crop(rgb, cx - 1.6 * io, cy - 1.7 * io, cx + 1.6 * io, cy + 2.0 * io)
    if box.shape[0] < 6 or box.shape[1] < 6:
        return None
    Y = luma8(box)
    P = np.pad(Y, 1, mode="edge")
    st = np.stack([P[dy:dy + Y.shape[0], dx:dx + Y.shape[1]] for dy in range(3) for dx in range(3)])
    med = np.median(st, axis=0)
    rate = float((np.abs(Y - med) > 28).mean())
    s = 1.0 - ramp(rate, 0.0015, 0.015)
    return part(s, round(rate, 5), f"{rate * 100:.2f} % speckled pixels on the head" + ("" if s >= 1 else " — dithered strands or brows sparkle"))


# ── behaviour: a probe series (Reel.real.probeSeries: the world posed at each time, nothing rendered) ─────────
def track(series, index=None):
    """The hero's eyes through a series → [(t, cx, cy, io, eyes, face)] (frames where its eyes are hidden are left out)."""
    out = []
    for pr in series or []:
        sub, eyes = hero(pr)
        if sub is None or len(eyes) < 2:
            continue
        r = max(e["r"] for e in eyes)
        cx, cy, io = face_geometry(eyes, r)
        out.append((pr.get("t", 0.0), cx, cy, io, eyes, sub.get("face")))
    return out


def p_life(tr):
    """The head is never still: the spread (sd) of the eyes' midpoint over the series, in eyes' distances — 1…25 %."""
    import numpy as np
    if len(tr) < 8:
        return None
    io = float(np.median([x[3] for x in tr]))
    xy = np.array([[x[1], x[2]] for x in tr]) / max(io, 1e-6)
    sd = float(np.sqrt(((xy - xy.mean(axis=0)) ** 2).sum(axis=1).mean()))
    s = ramp(sd, 0.002, 0.01) * (1.0 - ramp(sd, 0.25, 0.5))
    return part(s, round(sd, 4), f"the head wanders {sd * 100:.1f} % of the eyes' distance (sd over {tr[-1][0] - tr[0][0]:.0f} s)"
                + ("" if s >= 1 else " — a statue" if sd < 0.002 else " — barely alive" if sd < 0.01 else " — restless"))


def periodicity(x, dt, lo=0.8):
    """
    How much a detrended series repeats itself: a loop comes back twice — the highest min(ac(L), ac(2L)) of the
    normalised autocorrelation over lags L past its first zero crossing (and past `lo` s), with 2L inside two thirds of
    the span (a 20 s series sees periods up to ≈ 6.5 s). A pure sine scores ≈ 1; smooth noise that happens to come back
    once in a short window does not count (one return alone reads 0.6 on one random series in ten; two returns, on one
    in two hundred); a series that never decorrelates in the span is a slow drift: 0.
    """
    import numpy as np
    x = np.asarray(x, dtype=np.float64)
    n = len(x)
    if n < 12:
        return None
    t = np.arange(n)
    x = x - np.polyval(np.polyfit(t, x, 1), t)
    v = float((x * x).sum())
    if v <= 1e-12:
        return None
    ac = [1.0] + [float((x[:-lag] * x[lag:]).sum()) / v * n / (n - lag) for lag in range(1, (2 * n) // 3)]
    zero = next((k for k, a in enumerate(ac) if k and a < 0), None)
    if zero is None:
        return 0.0
    pairs = [min(ac[L], ac[2 * L]) for L in range(max(zero, int(round(lo / dt))), (len(ac) - 1) // 2 + 1)]
    return max(0.0, max(pairs)) if pairs else 0.0


def p_drift(tr):
    """The idle drifts like a body, not a metronome: the head's motion repeats itself (autocorrelation) under 0.6."""
    if len(tr) < 24:
        return None
    dt = (tr[-1][0] - tr[0][0]) / max(1, len(tr) - 1)
    pv = [periodicity([x[k] for x in tr], dt) for k in (1, 2)]
    pv = [v for v in pv if v is not None]
    if not pv:
        return None
    per = max(pv)
    s = 1.0 - ramp(per, 0.55, 0.9)
    return part(s, round(per, 3), f"the head's motion repeats itself at {per:.2f} (1: one sine)" + ("" if s >= 1 else " — a loop the eye catches: layer non-periodic noise"))


def p_blinks(tr):
    """Blinks come every 2.5–7 s on average and irregularly (intervals vary by 20 % or more): from the rig's lids."""
    import numpy as np
    vals = [(x[0], x[5]["blink"]) for x in tr if x[5] and "blink" in x[5]]
    if len(vals) < 24:
        return None
    t = np.array([v[0] for v in vals])
    b = np.array([v[1] for v in vals])
    shut = b >= 0.5
    starts = [float(t[k]) for k in range(1, len(shut)) if shut[k] and not shut[k - 1]]
    span = float(t[-1] - t[0])
    if len(starts) < 2:
        return part(0.0 if not starts else 0.3, len(starts), f"{len(starts)} blink(s) in {span:.0f} s — a stare (a person: every 2.5–7 s)")
    iv = np.diff(starts)
    mean, cv = float(iv.mean()), float(iv.std() / iv.mean()) if iv.mean() > 0 else 0.0
    s_rate = 1.0 if 2.5 <= mean <= 7 else ramp(mean, 1.0, 2.5) if mean < 2.5 else 1.0 - ramp(mean, 7, 12)
    s_var = ramp(cv, 0.08, 0.2)
    s = s_rate * (0.6 + 0.4 * s_var)
    return part(s, round(mean, 2), f"{len(starts)} blinks in {span:.0f} s, every {mean:.1f} s ± {cv * 100:.0f} %"
                + ("" if s >= 1 else " — too regular" if s_var < 1 and s_rate >= 1 else ""))


def p_saccades(tr):
    """
    The eyes are never locked: small jumps (saccades, 0.4° or more between samples) at least every 3 s — and never on a
    clock: the gaps between them vary (coefficient of variation 0.35 or more; a metronome's is 0).
    """
    import numpy as np
    if len(tr) < 24:
        return None
    dirs = []
    for x in tr:
        ds = [e.get("dir") for e in x[4] if e.get("dir")]
        if not ds:
            return None
        d = np.mean(np.array(ds, dtype=np.float64), axis=0)
        dirs.append(d / max(np.linalg.norm(d), 1e-9))
    dirs = np.array(dirs)
    ang = np.degrees(np.arccos(np.clip((dirs[1:] * dirs[:-1]).sum(axis=1), -1, 1)))
    starts = (ang >= 0.4) & (np.concatenate([[0], ang[:-1]]) < 0.4)
    jumps = int(starts.sum())
    span = tr[-1][0] - tr[0][0]
    rate = jumps / max(span, 1e-6) * 3
    ts = np.array([tr[i + 1][0] for i in np.nonzero(starts)[0]])
    gaps = np.diff(ts)
    cv = float(gaps.std() / gaps.mean()) if len(gaps) >= 3 and gaps.mean() > 0 else None
    s = ramp(rate, 0.0, 1.0) * (1.0 if cv is None else 0.5 + 0.5 * ramp(cv, 0.15, 0.35))
    return part(s, jumps, f"{jumps} saccade(s) in {span:.0f} s" + ("" if cv is None else f", gaps vary {cv * 100:.0f} %")
                + ("" if s >= 1 else " — a fixed stare" if rate < 1 else " — on a clock"))


def p_micro(tr):
    """
    The face is never frozen between blinks (stage 5): the rig's smile, brows and squint (the probe's `face`) drift
    by an sd of 0.012 or more over the series (0.002 — a mask — is 0), and not on one sine (periodicity under 0.6).
    """
    import numpy as np
    rows = [(x[0], x[5]) for x in tr if x[5] and "brow" in x[5]]
    if len(rows) < 24:
        return None
    dt = (rows[-1][0] - rows[0][0]) / max(1, len(rows) - 1)
    ch = {k: np.array([r[1].get(k, 0.0) for r in rows], dtype=np.float64) for k in ("smile", "brow", "squint")}
    sd = float(np.sqrt(sum(v.var() for v in ch.values())))
    pv = [periodicity(v, dt) for v in ch.values() if v.std() > 1e-4]
    per = max([v for v in pv if v is not None] or [0.0])
    s = ramp(sd, 0.002, 0.012) * (1.0 - 0.7 * ramp(per, 0.6, 0.9))
    return part(s, round(sd, 4), f"smile, brows and squint drift by {sd:.3f}" + (f" (repeats {per:.2f})" if per > 0 else "")
                + ("" if s >= 1 else " — a mask" if sd < 0.006 else " — on a loop" if per >= 0.6 else ""))


def cloth_track(series):
    """The hero's cloth through a series (the probe's `cloth`) → [(t, cloth)]."""
    out = []
    for pr in series or []:
        sub, _ = hero(pr)
        c = sub.get("cloth") if sub else None
        if c:
            out.append((pr.get("t", 0.0), c))
    return out


def p_cloth(ct):
    """
    The clothes are worn, not painted on (stage 6): the garments that cover a joint carry a crease band there (0.4),
    a long-sleeved outfit wears its sleeves (0.35), and a skirt's hem swings with the body (0.25: the sd of its sideways
    swing over the series, 0.05 mm is 0, 0.3 mm or a turning skirt's flare is 1). Parts that do not apply are left out.
    """
    import numpy as np
    if len(ct) < 12:
        return None
    last = ct[-1][1]
    garments = last.get("garments") or []
    if not garments and not last.get("skirt"):
        return None
    # the folds count where a garment covers a joint (sleeves, trousers): a short-sleeved dress over tights has none
    folds = 1.0 if any(g.get("creased", 0) > 0 for g in garments) and any(x > 0 for x in (last.get("crease") or [])) else 0.0
    parts = [(0.4, folds)] if garments else []
    want = last.get("want") or 0
    if want:
        parts.append((0.35, 1.0 if (last.get("sleeves") or 0) >= want else 0.0))
    sk = [c.get("skirt") for _, c in ct if c.get("skirt")]
    sd = None
    if sk:
        sd = float(np.std([x["x"] for x in sk]))
        flare = max(abs(x.get("flare", 0.0)) for x in sk)
        parts.append((0.25, 1.0 if flare > 0.002 else ramp(sd, 0.00005, 0.0003)))
    if not parts:
        return None
    s = sum(w * v for w, v in parts) / sum(w for w, _ in parts)
    bits = [] if not garments else [f"creased at the joints ({sum(g.get('creased', 0) for g in garments)} points)" if folds else "no folds at the joints"]
    if want:
        bits.append(f"sleeves {last.get('sleeves') or 0} of {want}")
    if sd is not None:
        bits.append(f"the hem swings {sd * 1000:.2f} mm")
    return part(s, round(s, 3), ", ".join(bits) + ("" if s >= 1 else " — painted-on clothes"))


def body_track(series):
    """The hero's body joints through a series (the probe's `body`, world metres) → [(t, body)]."""
    out = []
    for pr in series or []:
        sub, _ = hero(pr)
        b = sub.get("body") if sub else None
        if b and b.get("hips") and b.get("chest") and all(b.get("shoulders") or [None]):
            out.append((pr.get("t", 0.0), b))
    return out


def _curl(h):
    """A finger's curl in degrees: the angle between the hand's line (wrist → knuckle) and the last joint's (pip → dip)."""
    import numpy as np
    if not h or len(h) < 4 or any(p is None for p in h):
        return None
    w, m, p, d = (np.array(x, dtype=np.float64) for x in h)
    a, b = m - w, d - p
    na, nb = np.linalg.norm(a), np.linalg.norm(b)
    if na < 1e-6 or nb < 1e-6:
        return None
    return float(np.degrees(np.arccos(np.clip(a.dot(b) / (na * nb), -1, 1))))


def p_idle(bt):
    """
    The body stands like a body (stage 4): it breathes (the shoulders rise and fall against the hips, 0.12–0.6 Hz, an sd
    of 0.6 mm or more), it moves its weight (the hips travel 1.5 cm or more, and not on one sine), the fingers rest
    curled (12°–75° at the last joint; a flat paddle is 0) and alive (the fingertip wanders 0.4 mm or more about the wrist).
    breath 0.3 · stance 0.3 · curl 0.25 · fingers 0.15.
    """
    import numpy as np
    if len(bt) < 24:
        return None
    t = np.array([x[0] for x in bt], dtype=np.float64)
    dt = float((t[-1] - t[0]) / max(1, len(t) - 1)) or 0.1
    hips = np.array([x[1]["hips"] for x in bt], dtype=np.float64)
    sh = np.array([np.mean(np.array(x[1]["shoulders"], dtype=np.float64), axis=0) for x in bt])
    # the breath: the shoulders' height over the hips, band-passed (an FFT mask) to a breath's rates
    y = sh[:, 1] - hips[:, 1]
    y = y - np.polyval(np.polyfit(t, y, 1), t)
    f = np.fft.rfftfreq(len(y), dt)
    Y = np.fft.rfft(y)
    Y[(f < 0.12) | (f > 0.6)] = 0
    breath = float(np.fft.irfft(Y, len(y)).std())
    s_breath = ramp(breath, 0.00015, 0.0006)
    # the stance: how far the hips travel on the floor, and whether it is one sine
    xz = hips[:, [0, 2]] - hips[:, [0, 2]].mean(axis=0)
    u, sv, vt = np.linalg.svd(xz, full_matrices=False)
    along = xz @ vt[0]
    travel = float(along.max() - along.min())
    per = periodicity(along, dt)
    s_stance = ramp(travel, 0.003, 0.015) * (1.0 if per is None else 1.0 - 0.6 * ramp(per, 0.55, 0.9))
    # the hands: the rest curl, and the fingertip's own life about the wrist
    curls, life = [], []
    for side in (0, 1):
        hs = [x[1].get("hands", [None, None])[side] if len(x[1].get("hands") or []) > side else None for x in bt]
        c = [v for v in (_curl(h) for h in hs) if v is not None]
        if len(c) >= len(bt) // 2:
            curls.append(float(np.mean(c)))
            rel = np.array([np.array(h[3]) - np.array(h[0]) for h in hs if h and h[0] is not None and h[3] is not None], dtype=np.float64)
            life.append(float(np.sqrt(((rel - rel.mean(axis=0)) ** 2).sum(axis=1).mean())))
    if curls:
        cm = float(np.mean(curls))
        s_curl = ramp(cm, 4, 12) * (1.0 - ramp(cm, 75, 100))
        fl = float(np.mean(life))
        s_life = ramp(fl, 0.0001, 0.0004)
        s = 0.3 * s_breath + 0.3 * s_stance + 0.25 * s_curl + 0.15 * s_life
        hand = f", fingers curled {cm:.0f}° and wandering {fl * 1000:.1f} mm"
    else:
        s = (0.3 * s_breath + 0.3 * s_stance) / 0.6
        hand, cm = "", None
    weak = [n for n, v in (("no breath", s_breath), ("a planted stance" if travel < 0.015 else "a stance on a loop", s_stance)) if v < 1]
    if curls:
        weak += [n for n, v in (("stiff fingers", s_curl), ("frozen fingers", s_life)) if v < 1]
    return part(s, {"breath": round(breath * 1000, 2), "travel": round(travel * 100, 2), "loop": None if per is None else round(per, 3), "curl": None if cm is None else round(cm, 1)},
                f"breath {breath * 1000:.2f} mm, the hips travel {travel * 100:.1f} cm" + ("" if per is None else f" (repeats {per:.2f})") + hand
                + ("" if not weak else " — " + ", ".join(weak)))


def subject_box(subject, eyes, cx, cy, io, W, H):
    b = subject.get("box")
    if b and b["w"] > 2 and b["h"] > 2:
        x0, y0, x1, y1 = b["x"], b["y"], b["x"] + b["w"], b["y"] + b["h"]
    elif eyes:
        x0, y0, x1, y1 = cx - 1.4 * io, cy - 1.8 * io, cx + 1.4 * io, cy + 2.4 * io
    else:
        return None
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
    return (x0, y0, x1, y1) if x1 - x0 >= 2 and y1 - y0 >= 2 else None


def p_operator(series):
    """
    The camera is held by someone (stage 8): a moving shot of a person (the probe's `camera.handheld` > 0) rolls and
    pans a little and never on a loop — the roll's sd over the series 0.003° is 0, 0.02° is 1; a roll or pan past 1.5°
    starts to read as a boat (3° is 0); a roll that repeats (periodicity 0.6 … 0.9) loses up to 0.7. A locked-off
    camera (handheld 0) is a decision: None.
    """
    import numpy as np
    cams = [(pr.get("t", 0.0), pr.get("camera")) for pr in series or [] if pr and pr.get("camera")]
    if len(cams) < 6 or not any((c.get("handheld") or 0) > 0 for _, c in cams):
        return None
    roll = np.array([c.get("roll", 0.0) for _, c in cams], dtype=np.float64)
    pan = np.array([c.get("pan", 0.0) for _, c in cams], dtype=np.float64)
    sd = float(roll.std())
    big = float(max(np.abs(roll).max(), np.abs(pan).max()))
    dt = (cams[-1][0] - cams[0][0]) / max(1, len(cams) - 1)
    per = periodicity(roll, dt) if len(cams) >= 12 and sd > 1e-6 else None
    per = per or 0.0
    s = ramp(sd, 0.003, 0.02) * (1.0 - ramp(big, 1.5, 3.0)) * (1.0 - 0.7 * ramp(per, 0.6, 0.9))
    return part(s, round(sd, 4), f"the frame rolls by {sd:.3f}° (at most {big:.2f}°)" + (f", repeats {per:.2f}" if per > 0 else "")
                + ("" if s >= 1 else " — a tripod" if sd < 0.006 else " — seasick" if big > 1.5 else " — on a loop" if per >= 0.6 else ""))


def p_gesture(series):
    """
    The speaker acts the say (stage 14): the probe's `gesture` plan (strokes drawn from the say) is carried out by the
    hands — at each stroke in the series the hand that makes it stands 3 cm or more off where it rests (0.5: the share
    of strokes; under 1 cm is 0); the hands come back to rest between units and are not held up the whole time (0.2:
    1 at 15–85 % of the series with a hand up, 0 at none or all); and each emotion of the text reaches the face — a
    grimace pulls the brows down, a doubt raises one, a warm line smiles (0.3). A person with no plan (no say, or
    `gestures: false`) is not judged: None.
    """
    import numpy as np
    rows = []
    for pr in series or []:
        sub, _ = hero(pr)
        if sub and sub.get("gesture") and sub.get("body"):
            rows.append((pr.get("t", 0.0), sub))
    if len(rows) < 12:
        return None
    g0 = rows[0][1]["gesture"]
    plan, emos = g0.get("plan") or [], g0.get("emotions") or []
    t = np.array([r[0] for r in rows], dtype=np.float64)
    if not plan and not emos:
        return None
    lines, total, wsum = [], 0.0, 0.0
    if plan:
        wrist = {s: np.array([np.array(r[1]["body"]["hands"][s][0] or [np.nan] * 3, dtype=np.float64) for r in rows]) for s in (0, 1)}
        up = np.array([[(r[1]["gesture"]["now"][s]["w"] if r[1]["gesture"].get("now") else 0.0) for s in (0, 1)] for r in rows])
        off = {}
        for s in (0, 1):
            rest = wrist[s][up[:, s] < 0.02]
            base = np.nanmedian(rest, axis=0) if len(rest) else np.nanmedian(wrist[s], axis=0)
            off[s] = np.linalg.norm(wrist[s] - base, axis=1)
        moved, seen = 0.0, 0
        for e in plan:
            if not (t[0] <= e["at"] <= t[-1]):
                continue
            k = int(np.argmin(np.abs(t - e["at"])))
            sides = (0, 1) if e["side"] == 2 else (e["side"],)
            d = max(float(off[s][k]) for s in sides)
            moved += ramp(d, 0.01, 0.03)
            seen += 1
        if seen:
            s_strokes = moved / seen
            frac = float((up.max(axis=1) > 0.5).mean())
            s_rest = ramp(frac, 0.0, 0.15) * (1.0 - ramp(frac, 0.85, 1.0))
            total += 0.5 * s_strokes + 0.2 * s_rest
            wsum += 0.7
            lines.append(f"{seen} stroke(s), the hands {s_strokes * 100:.0f} % there, up {frac * 100:.0f} % of the time")
    if emos:
        hits, seen = 0.0, 0
        for e in emos:
            if not (t[0] <= e["at"] + 0.3 <= t[-1]):
                continue
            k = int(np.argmin(np.abs(t - (e["at"] + 0.4))))
            f = rows[k][1].get("face") or {}
            v = -(f.get("brow") or 0.0) if e["id"] == "grimace" else (f.get("raise") or 0.0) if e["id"] == "doubt" else (f.get("smile") or 0.0)
            hits += ramp(v, 0.05, 0.25)
            seen += 1
        if seen:
            total += 0.3 * hits / seen
            wsum += 0.3
            lines.append(f"{seen} emotion(s) on the face {hits / seen * 100:.0f} %")
    if not wsum:
        return None
    sc = total / wsum
    return part(sc, round(sc, 3), "; ".join(lines) + ("" if sc >= 0.8 else " — the hands or the face do not act the say"))


def p_feet(series):
    """
    A person walks like a body (stage 16): over the probe's series, every run of samples where the walk says a foot is
    planted keeps that ankle where it landed — the most it slides in a run is ≤ 1 cm for 1, ≥ 3 cm for 0 (0.6); each
    foot leaves the floor and lands again — a walk of a metre or more swings each foot at least twice (0.2); and a series
    that runs past the walk's end finds the hips within 5 cm of where the walk goes (0.2; otherwise it is the hips moving
    along the path: 0.2 when they travel half the way). A person who does not walk is not judged: None.
    """
    import numpy as np
    rows = []
    for pr in series or []:
        sub, _ = hero(pr)
        if sub and sub.get("walk"):
            rows.append((pr.get("t", 0.0), sub["walk"]))
    if len(rows) < 12:
        return None
    w0 = rows[0][1]
    worst, swings = 0.0, [0, 0]
    for f in (0, 1):
        start, prev_planted, was_air = None, False, False
        for _, w in rows:
            ft = w["feet"][f]
            a = np.array(ft.get("ankle") or [np.nan] * 3, dtype=np.float64)
            if ft.get("planted"):
                if not prev_planted:
                    start = a
                    if was_air:
                        swings[f] += 1
                    was_air = False
                else:
                    d = float(np.linalg.norm((a - start)[[0, 2]]))
                    if np.isfinite(d):
                        worst = max(worst, d)
                prev_planted = True
            else:
                prev_planted = False
                if ft.get("swing", -1) >= 0:
                    was_air = True
    s_slide = ramp(worst, 0.03, 0.01)
    D = float(w0.get("D") or 0.0)
    need = 2 if D >= 1.0 else 1 if D > 0.2 else 0
    s_steps = 1.0 if not need else min(1.0, min(swings) / need)
    t_end = rows[-1][0]
    pos = np.array([r[1]["pos"] for r in rows], dtype=np.float64)
    to = np.array(w0.get("to") or pos[-1], dtype=np.float64)
    if t_end >= float(w0.get("end") or 0.0) + 0.2:
        miss = float(np.linalg.norm(pos[-1] - to))
        s_goal, goal = ramp(miss, 0.15, 0.05), f"ends {miss * 100:.0f} cm from where it goes"
    else:
        trav = float(np.linalg.norm(pos[-1] - pos[0]))
        s_goal, goal = ramp(trav, 0.0, 0.5 * D) if D > 0 else 1.0, f"the hips travel {trav:.2f} m of {D:.2f}"
    sc = 0.6 * s_slide + 0.2 * s_steps + 0.2 * s_goal
    return part(sc, round(worst, 4), f"a planted foot slides {worst * 100:.1f} cm at most; steps {swings[0]} + {swings[1]}; {goal}" + ("" if sc >= 0.8 else " — the feet skate or the walk does not arrive"))


def p_grip(series):
    """
    A thing held in the hand stays in it (stage 16): over the series, the thing's centre keeps its distance to the palm
    (spread ≤ 2 mm for 1, ≥ 6 mm for 0: it is carried, not floating beside the hand — 0.5), and the fingers close around
    it — the median of the fingertips' gaps to its surface (the probe's `tips`) about 1 cm (1 within ±2 cm of 1 cm, 0 at
    ±4 cm: a hand that does not close, or closes through it — 0.5). No held thing: None.
    """
    import numpy as np
    rows = []
    for pr in series or []:
        sub, _ = hero(pr)
        if sub and sub.get("hold"):
            rows.append(sub["hold"])
    if len(rows) < 6:
        return None
    gaps = np.array([r.get("gap", np.nan) for r in rows], dtype=np.float64)
    spread = float(np.nanmax(gaps) - np.nanmin(gaps)) if np.isfinite(gaps).any() else 1.0
    tipgap = float(np.nanmedian([np.median([v for v in (r.get("tips") or []) if v is not None] or [np.nan]) - float(r.get("radius") or 0.0) for r in rows]))
    s_keep = ramp(spread, 0.006, 0.002)
    s_wrap = ramp(abs(tipgap - 0.01), 0.04, 0.02) if np.isfinite(tipgap) else 0.0
    sc = 0.5 * s_keep + 0.5 * s_wrap
    return part(sc, round(tipgap, 4), f"the {rows[0].get('object')} keeps to the palm within {spread * 1000:.1f} mm; the fingertips {tipgap * 100:+.1f} cm off its surface" + ("" if sc >= 0.8 else " — the thing floats, or the hand does not close on it"))


def ui_mask(shape, ui, pad=6):
    """The 2D overlay of a frame (the title, the captions, a block's labels and figures: the layout QA's items, as
    [x, y, w, h] in 1080-wide frame px) as a boolean mask over an image of `shape` — True where the overlay is."""
    import numpy as np
    h, w = shape[:2]
    m = np.zeros((h, w), dtype=bool)
    k = w / 1080.0
    for x, y, bw, bh in ui or ():
        x0, y0 = max(0, int((x - pad) * k)), max(0, int((y - pad) * k))
        x1, y1 = min(w, int((x + bw + pad) * k + 1)), min(h, int((y + bh + pad) * k + 1))
        if x1 > x0 and y1 > y0:
            m[y0:y1, x0:x1] = True
    return m


def p_gamut(rgb, sub_box, ui=None):
    """
    The colour fits the screen (stage 9): inside the subject's box, the share of pixels where one channel is clipped
    while the colour is still a colour — a channel at 255 with another under 200, or one at 0 with another over 60. A
    hard clip there shifts the hue (a face's highlight turning yellow, a red shirt's shadow turning magenta); the post
    chain compresses the gamut toward the pixel's own luminance instead. 0.1 % or less is 1, 1 % is 0. The 2D overlay
    (`ui`: the title, the captions, a block — drawn over the shot in the palette's own saturated accent) is not the
    shot and is left out.
    """
    import numpy as np
    if sub_box is None:
        return None
    x0, y0, x1, y1 = (int(round(v)) for v in sub_box)
    x0, y0 = max(0, x0), max(0, y0)
    box = rgb[y0:max(0, y1), x0:max(0, x1)].astype(np.int16)
    if box.size == 0 or box.shape[0] * box.shape[1] < 400:
        return None
    keep = ~ui_mask(rgb.shape, ui)[y0:y0 + box.shape[0], x0:x0 + box.shape[1]]
    if keep.sum() < 400:
        return None
    hi, lo = box.max(axis=2), box.min(axis=2)
    bad = (((hi >= 255) & (lo < 200)) | ((lo <= 0) & (hi > 60))) & keep
    frac = float(bad.sum()) / float(keep.sum())
    s = 1.0 - ramp(frac, 0.001, 0.01)
    return part(s, round(frac, 5), f"{frac * 100:.2f} % of the subject clips a channel while it still has a colour"
                + ("" if s >= 1 else " — the hue shifts there"))


def p_exposure(rgb, sub_box):
    import numpy as np
    Y = luma8(rgb)
    clipped = float((rgb.min(axis=-1) >= 253).mean())
    s = 1.0 - ramp(clipped, 0.005, 0.05)
    text = f"{clipped * 100:.2f} % of the frame clipped"
    if sub_box:
        x0, y0, x1, y1 = (int(v) for v in sub_box)
        med = float(np.median(Y[y0:y1, x0:x1]))
        if med < 18:
            s *= ramp(med, 4, 18)
            text += f"; the subject crushed (median {med:.0f})"
        else:
            text += f"; the subject's median {med:.0f}"
    return part(s, round(clipped, 5), text)


def p_presence(rgb, sub_box):
    import numpy as np
    if not sub_box:
        return None
    H, W = rgb.shape[:2]
    x0, y0, x1, y1 = sub_box
    bw, bh = x1 - x0, y1 - y0
    Y = lum(linear(rgb))
    inner = Y[int(y0 + 0.15 * bh):int(y1 - 0.15 * bh) or int(y1), int(x0 + 0.25 * bw):int(x1 - 0.25 * bw) or int(x1)]
    ox0, oy0, ox1, oy1 = max(0, x0 - 0.6 * bw), max(0, y0 - 0.2 * bh), min(W, x1 + 0.6 * bw), min(H, y1 + 0.1 * bh)
    ring = np.ones((int(oy1) - int(oy0), int(ox1) - int(ox0)), bool)
    ring[int(y0) - int(oy0):int(y1) - int(oy0), int(x0) - int(ox0):int(x1) - int(ox0)] = False
    outer = Y[int(oy0):int(oy1), int(ox0):int(ox1)][ring]
    if inner.size < 4 or outer.size < 4:
        return None
    a, b = float(np.median(inner)) + 0.02, float(np.median(outer)) + 0.02
    ratio = max(a, b) / min(a, b)
    s = ramp(ratio, 1.0, 1.5)
    return part(s, round(ratio, 2), f"subject / surround {ratio:.2f} : 1" + ("" if s >= 1 else " — the subject melts into the background"))


def p_ground(rgb, subject):
    """
    A person who stands on the floor stands IN it: the ground right under the feet is darker than the ground beside them
    (a contact shadow — the light the body blocks — or the key light's own cast shadow: either grounds them). Full marks
    at 0.9 of the ground beside them or darker, none at 1.0. Measured on the frame where the feet are in it: the median luminance of
    a band under the soles (the darker third of its columns: where the feet stand) against the same band 0.35–0.9 widths to each side.
    None when the subject is not grounded (it floats, or `contact: false`) or its feet are out of the frame.
    Judged on a medium frame only: a far figure's floor lies behind haze that veils the shadow and the floor beside it alike.
    """
    import numpy as np
    box = subject.get("box") if subject else None
    if not box or not subject.get("grounded"):
        return None
    H, W = rgb.shape[:2]
    x, y, w, h = box["x"], box["y"], box["w"], box["h"]
    foot = y + h
    if foot > H - 12 or foot < 0.3 * H or w < 8:
        return None
    Y = lum(linear(rgb))
    # the band just under the soles (the shoes themselves stay out of it), across the box: the feet may stand apart, so
    # the darker third of its columns is where they stand
    y0, y1 = int(max(0, foot - 0.004 * h)), int(min(H, foot + 0.03 * h + 3))
    under = Y[y0:y1, int(max(0, x + 0.05 * w)):int(min(W, x + 0.95 * w))]
    sides = [Y[y0:y1, int(max(0, a)):int(min(W, b))] for a, b in ((x - 0.9 * w, x - 0.35 * w), (x + 1.35 * w, x + 1.9 * w))]
    sides = [v for v in sides if v.size >= 4]
    if under.size < 4 or under.shape[1] < 3 or not sides:
        return None
    a = float(np.percentile(np.median(under, axis=0), 33)) + 0.004
    b = float(np.median(np.concatenate([v.ravel() for v in sides]))) + 0.004
    ratio = a / b
    s = ramp(ratio, 1.0, 0.9)
    return part(s, round(ratio, 3), f"the ground under the feet at {ratio:.2f} of the ground beside them" + ("" if s >= 1 else " — the person floats over the floor: nothing darkens the ground under them"))


# ── one frame ───────────────────────────────────────────────────────────────
def grade_frame(rgb, probe, cfg=None, series=None, ui=None):
    """
    One frame → { grade (0…100 or None), size ('close' | 'mid' | 'far' | None), subject, parts: {id: {score, value,
    text}}, text }. `rgb` is uint8 [H, W, 3|4] at 1080×1920 (another size is scaled into the probe's frame), `probe` is
    Reel.real.probe() at that frame, `series` Reel.real.probeSeries(times) of its scene (for the behaviour parts), `ui`
    the boxes of the 2D overlay drawn over the shot ([x, y, w, h], frame px: the layout QA's items), which the colour
    parts leave out.
    """
    import numpy as np
    cfg = config(cfg)
    rgb = np.asarray(rgb)[..., :3]
    H, W = rgb.shape[:2]
    if (W, H) != (1080, 1920):  # the probe is in 1080 × 1920 px
        from PIL import Image
        rgb = np.asarray(Image.fromarray(rgb).resize((1080, 1920), Image.BILINEAR))
        H, W = 1920, 1080
    subject, eyes = hero(probe)
    if subject is None:
        return {"grade": None, "size": None, "subject": None, "parts": {}, "text": "no person in the frame"}
    r = max([e["r"] for e in eyes] or [0.0])
    size = "close" if 2 * r >= cfg["closeEye"] else "mid" if 2 * r >= cfg["midEye"] else "far"
    cx = cy = io = None
    if eyes:
        cx, cy, io = face_geometry(eyes, r)
    parts = {}
    want = lambda k: size in APPLIES[k]  # noqa: E731
    if eyes and want("lens"):
        parts["lens"] = p_lens(probe)
    if eyes and want("focus"):
        parts["focus"] = p_focus(probe, eyes)
    if eyes and want("key"):
        parts["key"] = p_key(probe)
    if eyes and want("modeling"):
        parts["modeling"] = p_modeling(rgb, cx, cy, io)
    if eyes and want("catchlight"):
        parts["catchlight"] = p_catch(rgb, eyes)
    if eyes and want("skin"):
        parts["skin"] = p_skin(rgb, cx, cy, io)
    if eyes and want("flush"):
        parts["flush"] = p_flush(rgb, cx, cy, io)
    if eyes and want("flyaway"):
        parts["flyaway"] = p_flyaway(rgb, cx, cy, io)
    if eyes and want("texture"):
        parts["texture"] = p_texture(rgb, cx, cy, io)
    if eyes and want("eyes"):
        parts["eyes"] = p_eyes(subject, eyes, io)
    if eyes and want("asymmetry"):
        parts["asymmetry"] = p_asymmetry(eyes)
    if eyes and want("pupils"):
        parts["pupils"] = p_pupils(eyes)
    if eyes and want("clean"):
        parts["clean"] = p_clean(rgb, cx, cy, io)
    if eyes and series:
        tr = track(series)
        for k, fn in (("life", p_life), ("drift", p_drift), ("blinks", p_blinks), ("saccades", p_saccades)):
            if want(k):
                parts[k] = fn(tr)
        if want("micro"):
            parts["micro"] = p_micro(tr)
        if want("idle"):
            parts["idle"] = p_idle(body_track(series))
        if want("cloth"):
            parts["cloth"] = p_cloth(cloth_track(series))
        if want("operator"):
            parts["operator"] = p_operator(series)
        if want("gesture"):
            parts["gesture"] = p_gesture(series)
        if want("feet"):
            parts["feet"] = p_feet(series)
        if want("grip"):
            parts["grip"] = p_grip(series)
    if want("ground"):
        parts["ground"] = p_ground(rgb, subject)
    sb = subject_box(subject, eyes, cx, cy, io, W, H)
    parts["exposure"] = p_exposure(rgb, sb)
    if want("gamut"):
        parts["gamut"] = p_gamut(rgb, sb, ui)
    parts["presence"] = p_presence(rgb, sb)
    parts = {k: v for k, v in parts.items() if v is not None}
    wts = cfg["weights"]
    tot = sum(wts.get(k, 0) for k in parts)
    grade = round(100.0 * sum(wts.get(k, 0) * v["score"] for k, v in parts.items()) / tot, 1) if tot else None
    worst = sorted(((wts.get(k, 0) * (1 - v["score"]), k) for k, v in parts.items()), reverse=True)
    weak = [k for loss, k in worst if loss > 0.5][:3]
    text = f"{subject.get('object')} ({size}): {grade:.0f}/100" + (f" — weakest: {', '.join(weak)}" if weak else "")
    return {"grade": grade, "size": size, "subject": subject.get("object"), "parts": parts, "text": text}


# ── a page ──────────────────────────────────────────────────────────────────
UI_JS = """t => {
  if (!(window.player && typeof player.layout === 'function')) return null;
  const L = player.layout(t);
  return (L && L.items || []).filter(i => i.w > 0 && i.h > 0).map(i => [i.x, i.y, i.w, i.h]);
}"""


def probe_at(player, t, ui=False):
    """Draw the frame at t (global seconds) and read the probe → (rgb, probe | None), and with `ui` the boxes of its 2D
    overlay (the layout QA's items: the frame is drawn once, by player.layout, and read as it is)."""
    boxes = player.eval(UI_JS, player.at(t)) if ui else None
    px = player.pixels(None) if boxes is not None else player.pixels(t)
    pr = player.eval("(() => (window.Reel && Reel.real && Reel.real.probe) ? Reel.real.probe() : null)()")
    return (px[..., :3], pr, boxes) if ui else (px[..., :3], pr)


def grade_player(player, times, cfg=None, series=True):
    """
    Grade the frames at `times` (global seconds) of an open page → { grade (mean of the graded frames), frames: [...] }.
    With `series`, each frame's scene is also posed (not rendered) over `series.seconds` s at `series.fps` for the
    behaviour parts.
    """
    cfg = config(cfg)
    frames = []
    for t in times:
        rgb, pr, ui = probe_at(player, t, ui=True)
        ser = None
        if series and pr and hero(pr)[0] is not None:
            n = int(cfg["series"]["seconds"] * cfg["series"]["fps"]) + 1
            ser = player.eval("ts => Reel.real.probeSeries(ts)", [round(k / cfg["series"]["fps"], 4) for k in range(n)])
        g = grade_frame(rgb, pr, cfg, ser, ui)
        g["t"] = round(float(t), 3)
        g["probe"] = pr
        frames.append(g)
    return {"grade": overall(frames), "frames": frames}


def overall(frames):
    """The video's character grade: the mean of its close and mid frames (a far figure shows no character; only when
    every graded frame is far do they count)."""
    near = [f["grade"] for f in frames if f.get("grade") is not None and f.get("size") in ("close", "mid")]
    graded = near or [f["grade"] for f in frames if f.get("grade") is not None]
    return round(sum(graded) / len(graded), 1) if graded else None


def sample_times(starts, at=0.5, most=8):
    """One frame `at` of the way into each scene (`starts` ends with the video's end); at most `most` scenes, evenly (0: every scene)."""
    return [t for _, t in scene_times(starts, None, at, most)]


def scene_times(starts, scenes=None, at=0.5, most=0):
    """
    One frame `at` of the way into each of `scenes` (0-based indices; None: every scene) → [(scene index, global time)];
    with `most` (> 0) at most that many, picked evenly. 0 is every one of them.
    """
    n = len(starts) - 1
    idx = list(range(n)) if scenes is None else [i for i in scenes if 0 <= i < n]
    most = int(most or 0)
    if most > 0 and len(idx) > most:
        idx = [idx[0]] if most == 1 else [idx[k] for k in sorted({round(k * (len(idx) - 1) / (most - 1)) for k in range(most)})]
    return [(i, round(starts[i] + at * (starts[i + 1] - starts[i]), 4)) for i in idx]


# Every scene's shot as the realistic style reads it (styles/realistic.js shotOf: the sentence parsed, the defaults it
# fills in), without drawing anything: the subjects, the people among them (the Vitruvian, MakeHuman or sculpted cast,
# the face, a model file — never a stylized body or a prop), the size, light rig, set, look and move; and every scene's
# own 2D `camera` move. The judge's taste measure and the realism measure's choice of scenes read it.
SHOTS_JS = """() => {
  if (!window.player || !player.scenes) return null;
  const R = window.Reel && Reel.real && Reel.real.parse ? Reel.real : null;
  const MOOD_LIGHT = { day: 'day', warm: 'golden', cool: 'overcast', night: 'night', soft: 'studio', vivid: 'dramatic' };
  const PEOPLE = (R && R.grammar && R.grammar.PEOPLE) || ['man', 'woman', 'elder', 'child', 'face'];
  const cam2d = c => c == null ? null : typeof c === 'string' ? c : Array.isArray(c) ? 'keys' : (c && typeof c.move === 'string' ? c.move : (c && c.keys ? 'keys' : null));
  return player.scenes.map(s => {
    const def = s.def || {}, out = { camera: cam2d(def.camera), shot: false, paced: def.pace != null || def.lead != null || def.tail != null };
    if (!R) return out;
    const raw = def.shot || null;
    let d = {};
    try { d = (typeof raw === 'string' ? R.parse(raw).shot : raw) || {}; } catch (e) { d = {}; }
    const subs = (d.subject == null ? [] : Array.isArray(d.subject) ? d.subject : [d.subject]).map(x => (typeof x === 'string' ? { object: x } : x || {}));
    const stylized = x => { try { return !!(R.cast && R.cast.useStylized && R.cast.useStylized(x.object, x.options || {})); } catch (e) { return false; } };
    const cam = typeof d.camera === 'string' ? { move: d.camera } : d.camera || {};
    const setDef = (R.sets || {})[d.set || 'studio'] || {}, mood = (def.bg && def.bg.mood) || def.bg || 'day';
    const size = cam.size == null ? (raw ? 'medium' : 'wide') : cam.size;
    return Object.assign(out, { shot: !!raw, subjects: subs.map(x => x.object || x.model || null),
      people: subs.filter(x => !x.prop && (x.model || (PEOPLE.includes(x.object) && !stylized(x)))).map(x => ({ object: x.object || null, model: x.model || null,
        tone: x.options && x.options.tone != null ? String(x.options.tone) : null })),
      size: typeof size === 'string' ? size : JSON.stringify(size), light: d.light || setDef.light || MOOD_LIGHT[mood] || 'day',
      set: d.set || 'studio', look: d.look || 'natural', move: cam.move || (raw ? 'push-in' : 'drift') });
  });
}"""


def person_scenes(shots):
    """The 0-based scenes whose shot has a person in it (SHOTS_JS's `people`) → [i]; None when the shots are unknown."""
    if shots is None:
        return None
    return [i for i, s in enumerate(shots) if s and s.get("people")]


def measure(html, cfg=None, chrome=None, stage3d="full", say=print, most=0):
    """
    `reely judge`'s realism input: the built video at full size and quality (record.py's page), a frame halfway through
    EVERY scene whose shot has a person in it (SHOTS_JS; `most` > 0 caps it, evenly) graded → { grade, frames, scenes }
    — each frame carries its `scene` (1-based); `scenes` the 1-based scenes with a person. grade None when no frame
    shows a person: the measure does not apply. A scene without a person is never drawn for it.
    """
    import record
    from playwright.sync_api import sync_playwright
    from tools._harness import Player
    with sync_playwright() as pw:
        br = record.launch(pw, chrome)
        try:
            page, errs = record.open_player(br, html, stage3d)
            p = Player(page, errs, html)
            shots = p.eval(SHOTS_JS)
            picks = scene_times(list(p.starts), person_scenes(shots), 0.5, most)  # player.sceneStarts ends with the video's end
            if not picks:
                return {"grade": None, "frames": [], "scenes": []}
            say(f"  character realism: {len(picks)} scene(s) with a person, a frame of each at full quality …")
            rep = grade_player(p, [t for _, t in picks], cfg)
            for (i, _), f in zip(picks, rep["frames"]):
                f["scene"] = i + 1
            rep["scenes"] = [i + 1 for i, _ in picks]
            if errs:
                raise RuntimeError(f"page error while grading realism: {errs[0][:300]}")
            return rep
        finally:
            br.close()


def main(argv=None):
    import argparse
    import numpy as np
    from PIL import Image
    ap = argparse.ArgumentParser(prog="realism.py", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("frame", help="a PNG of the frame (1080×1920)")
    ap.add_argument("probe", help="Reel.real.probe() at that frame, as JSON")
    ap.add_argument("--series", help="Reel.real.probeSeries(times) of the frame's scene, as JSON (the behaviour parts)")
    a = ap.parse_args(argv)
    rgb = np.asarray(Image.open(a.frame).convert("RGB"))
    ser = json.loads(Path(a.series).read_text(encoding="utf-8")) if a.series else None
    g = grade_frame(rgb, json.loads(Path(a.probe).read_text(encoding="utf-8")), None, ser)
    print(g["text"])
    for k, v in g["parts"].items():
        print(f"  {k:<10} {v['score']:.2f}  {v['text']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
