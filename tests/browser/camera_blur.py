"""Glows keep their size in the world under the camera's zoom (modules/camera.js sets ctx.__zoom while it paints the
world; Reel.shadow and Reel.setBlur multiply it in). Canvas shadows and blur filters ignore the transform, so before
this a glow drawn at 2× or 3× kept its 1× width on the screen and looked thin. Measured on pixels in neon, glossy and
space: the width of a glow's falloff at zoom 2 and 3 is 2× and 3× its width at zoom 1, for a shadow glow and a blur
filter alike. Without a camera nothing changes (the golden baseline holds that)."""
import numpy as np

PROBE = r"""//@title Camera Blur Probe
//@bg #000000
//@ui #ffffff
//@style STYLE
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 6, 6
(function () {
  'use strict';
  const KEYS = [[0, { zoom: 1, x: 540, y: 900 }], [1, { zoom: 1 }], [2, { zoom: 2 }], [3, { zoom: 2 }], [4, { zoom: 3 }], [6, { zoom: 3 }]];
  const pad = (ctx, S) => { ctx.fillStyle = '#000'; ctx.fillRect(340, 700, 400, 400); S.mark('figure', 340, 700, 400, 400); };
  Reel.video({
    scenes: [
      { bg: 'night', title: '', camera: { keys: KEYS, blur: false }, transition: { intro: false },
        draw(ctx, S) { pad(ctx, S); ctx.save(); Reel.shadow(ctx, '#ffffff', 24); ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(540, 900, 30, 0, 7); ctx.fill(); ctx.restore(); } },
      { bg: 'night', title: '', camera: { keys: KEYS, blur: false }, transition: { type: 'cut' },
        draw(ctx, S) { pad(ctx, S); ctx.save(); Reel.setBlur(ctx, 12); ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(540, 900, 30, 0, 7); ctx.fill(); ctx.restore(); } },
    ],
  });
})();
"""
TIMES = {1: 0.9, 2: 2.5, 3: 5.0}  # zoom → a time the keys hold it


def falloff(px, z):
    """How wide (px) the glow's falloff is on the row through the disc's centre, right of the disc: from where it is
    below 70 % of the disc's white to where it is below 12 %, both measured above the pad's black. The disc's own edge
    is z · 30 px out. The keys hold the world point (540, 900) at the frame's centre (540, 960)."""
    row = px[960, 540:540 + int(160 * z), :3].astype(float).mean(axis=1)
    lo, hi = float(np.median(px[960, 540 + int(150 * z):540 + int(156 * z), :3])), row[:int(10 * z)].mean()
    v = (row - lo) / max(1.0, hi - lo)
    a = int(np.argmax(v < 0.7))
    b = int(np.argmax(v < 0.12))
    return b - a


def run(h):
    for style in ("neon", "glossy", "space"):
        p = h.open(h.scene(PROBE.replace("STYLE", style), f"blur_{style}"))
        for scene, what in ((1, "a shadow glow (Reel.shadow)"), (2, "a blur filter (Reel.setBlur)")):
            w = {}
            for z, t in TIMES.items():
                T = p.at(f"{scene}:{t}")
                got = p.eval("t => Reel.camera.at(t).zoom", T)
                h.near(got, z, 1e-6, f"{style} scene {scene}: the camera's zoom at {T:.2f} s")
                w[z] = falloff(p.pixels(T), z)
            if not h.check(w[1] >= 6, f"{style}: {what} has a falloff at zoom 1 ({w[1]} px)"):
                continue
            for z in (2, 3):
                h.near(w[z] / w[1], z, 0.2 * z, f"{style}: {what} at zoom {z} is {w[z]} px wide against {w[1]} px at zoom 1 — ×{w[z] / w[1]:.2f}")
            p.strip([p.at(f"{scene}:{t}") for t in TIMES.values()], h.out(f"blur_{style}_{scene}.png"))
        p.close()
