"""Semantic object colours on the page (objects.js `semantic`): tests/semantic_colors.scene.js in origami × sunset — the
palette that turned the globe into one purple ball — draws a globe with a blue sea and green land, a blue drop, a green
leaf and a yellow sun; in noir (a palette of greys) the same objects stay grey."""
import numpy as np


def hues(px):
    """RGB pixels → (hue in degrees, saturation) per pixel, HSV."""
    rgb = px[..., :3].astype(float) / 255
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = np.where(mx - mn == 0, 1e-9, mx - mn)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    h = np.where(mx == r, (g - b) / d % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    s = np.where(mx == 0, 0, (mx - mn) / np.maximum(mx, 1e-9))
    return h, s


def share(px, lo, hi, sat=0.25):
    h, s = hues(px)
    return float(((h >= lo) & (h <= hi) & (s >= sat)).mean())


def run(h):
    p = h.open("tests/semantic_colors.scene.js")
    t = 2.0
    figs = [it for it in p.layout(t)["items"] if it["kind"] == "figure"]
    h.check(len(figs) == 9, f"nine objects on the stage: {len(figs)}")
    if len(figs) != 9:
        return
    px = p.pixels(t)
    crop = lambda it: px[int(it["y"]):int(it["y"] + it["h"]), int(it["x"]):int(it["x"] + it["w"])]  # noqa: E731
    globe, drop, leaf, _, _, sun = (crop(f) for f in figs[:6])
    blue, green = share(globe, 190, 250), share(globe, 85, 165)
    h.check(blue >= 0.15 and green >= 0.05, f"sunset: the globe's sea is blue ({blue:.0%}) and its land green ({green:.0%})")
    h.check(share(globe, 255, 320) < 0.05, f"sunset: no purple ball ({share(globe, 255, 320):.0%} violet)")
    h.check(share(drop, 190, 250) >= 0.15, f"sunset: the drop is blue ({share(drop, 190, 250):.0%})")
    h.check(share(leaf, 85, 165) >= 0.15, f"sunset: the leaf is green ({share(leaf, 85, 165):.0%})")
    h.check(share(sun, 30, 65) >= 0.15, f"sunset: the sun is yellow ({share(sun, 30, 65):.0%})")
    # a palette of greys keeps its black and white
    q = h.open("tests/semantic_colors.scene.js", style="noir", palette_override="none")
    gx = q.pixels(t)
    gfig = [it for it in q.layout(t)["items"] if it["kind"] == "figure"][:6]
    sat = max(float(hues(gx[int(f["y"]):int(f["y"] + f["h"]), int(f["x"]):int(f["x"] + f["w"])])[1].mean()) for f in gfig)
    h.check(sat < 0.12, f"noir's greys: the objects stay grey (mean saturation {sat:.2f})")
