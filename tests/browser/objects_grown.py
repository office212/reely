"""The library, grown (objects.js): tests/objects_grown.scene.js — the Moon's phases (scene 1) and the twelve new objects
(scene 2) — in six styles. Every object is marked, and what it paints (the frame with it, less the frame without it) is
there — a good share of its box — and stays in its box (a style's shadow or offset block may reach a little past it)."""
import numpy as np

STYLES = ("flat", "origami", "neon", "lineart", "halftone", "glossy")
WANT = {1: 8, 2: 12}  # objects per scene
REACH = 0.16  # how far past its box (× its size) a style's own shadow, block or glow may paint


def run(h):
    for style in STYLES:
        p = h.open("tests/objects_grown.scene.js", style=style)
        for scene, n in WANT.items():
            t = f"{scene}:1.6"
            figs = [it for it in p.layout(t)["items"] if it["kind"] == "figure"]
            if not h.check(len(figs) == n, f"{style} scene {scene}: {n} objects marked — {len(figs)}"):
                continue
            with_ = p.pixels(t)[..., :3].astype(np.int16)
            p.eval("window.__hideObjects = true")
            without = p.pixels(t)[..., :3].astype(np.int16)
            p.eval("window.__hideObjects = false")
            painted = np.abs(with_ - without).max(-1) > 24
            seen = np.zeros_like(painted)
            for i, f in enumerate(figs):
                x, y, w, hh = (int(round(f[k])) for k in ("x", "y", "w", "h"))
                share = float(painted[y:y + hh, x:x + w].mean())
                h.check(share >= 0.12, f"{style} scene {scene} object {i + 1}: paints {share:.0%} of its box — it should draw itself")
                m = int(REACH * max(w, hh))
                seen[max(0, y - m):y + hh + m, max(0, x - m):x + w + m] = True
            stray = painted & ~seen
            h.check(int(stray.sum()) < 200, f"{style} scene {scene}: {int(stray.sum())} pixels painted outside the objects' boxes")
        if style in ("flat", "lineart"):
            p.save("2:1.6", h.out(f"objects_{style}.png"))
