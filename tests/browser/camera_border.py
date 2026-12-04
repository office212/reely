"""The sheet's border is on the lens (modules/camera.js): in woodcut, halftone, blueprint and stainedglass, a scene whose
camera moves the world has the world — the actor (its entrance too), the blocks, the tracks — clipped to the inside of
the border. Measured on pixels: the border strip of each frame is the same with and without the content (the same file
with its actor, blocks and tracks taken out), while inside the border the content is there. A scene without a camera
paints as it always has (the golden baseline holds that), and the title stays on top."""
import re
from pathlib import Path

import numpy as np

SRC = (Path(__file__).resolve().parent.parent / "camera_border.scene.js").read_text(encoding="utf-8")
STYLES = ("woodcut", "halftone", "blueprint", "stainedglass")
# scene 1: the actor walks in from the left under a drift, a track rides along; scene 2: a whip carries the actor and
# the tree in across the left margin
TIMES = ("1:0.35", "1:0.45", "1:0.5", "1:0.6", "1:3.0", "2:0.02", "2:0.05", "2:0.1", "2:0.2", "2:1.2")


def bare(src):
    """The same file without its content: no actor, no block, no track (the camera and everything else as they were)."""
    src, a = re.subn(r"^\s*actor: \{.*\},\n", "", src, flags=re.M)
    src, b = re.subn(r"^\s*block: \{.*\},\n", "", src, flags=re.M)
    src, c = re.subn(r"^    tracks: \[\n.*?^    \],\n", "", src, flags=re.M | re.S)
    assert (a, b, c) == (3, 3, 1), f"tests/camera_border.scene.js changed shape: took out {a} actors, {b} blocks, {c} track lists (want 3, 3, 1)"
    return src


def run(h):
    for style in STYLES:
        src = SRC.replace("//@style woodcut", f"//@style {style}")
        full, empty = h.open(h.scene(src, f"border_{style}")), h.open(h.scene(bare(src), f"border_{style}_bare"))
        m = full.eval("() => Reel.camera.core.rig(0).frame")
        h.check(m and m > 0, f"{style}: the camera knows the sheet's border ({m} px)")
        h.check(full.eval("() => Reel.camera.core.rig(0).moves && Reel.camera.core.rig(1).moves"), f"{style}: both cameras move the world")
        inside_seen = 0
        for spec in TIMES:
            t = full.at(spec)
            a, b = full.pixels(t)[..., :3].astype(np.int16), empty.pixels(t)[..., :3].astype(np.int16)
            d = np.abs(a - b).max(axis=2)
            ring = np.ones(d.shape, bool)
            ring[m:-m, m:-m] = False
            worst = int(d[ring].max())
            if not h.check(worst <= 1, f"{style} at {spec}: the content shows on the sheet's border — {int((d[ring] > 1).sum())} px differ, up to {worst} levels"):
                full.save(t, h.out(f"border_{style}_{spec.replace(':', '_')}.png"))
            inside_seen += int(d[m:-m, m:m + 200].max() > 40)  # the actor / the tree just inside the left border
        h.check(inside_seen >= 3, f"{style}: the content is there just inside the border in {inside_seen} of {len(TIMES)} frames (a vacuous test otherwise)")
        full.close()
        empty.close()
