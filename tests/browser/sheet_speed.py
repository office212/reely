"""Speed II (PROGRAM.md part three, goal 1): the framed styles paint their sheet once, not twice, under a moving camera.

  border    modules/camera.js paints a framed sheet as authored only in its border (and 4 px in), where it was painted over
            the whole frame only to be covered by the moving picture: woodcut, halftone and stainedglass give the very same
            pixels as with the whole sheet painted (Reel.camera.core.test.wholeSheet)
  plate     blueprint's sheet and construction circles are one plate per ground and centre (styles/blueprint.js): against
            the sheet painted live (sheetPlate: false) the frame moves by under a level on average where the camera scales
            the plate, and by next to nothing where it does not (scene 3 has no camera)
"""
from pathlib import Path

import numpy as np

SRC = (Path(__file__).resolve().parent.parent / "camera_border.scene.js").read_text(encoding="utf-8")
TIMES = ("1:0.5", "1:3.0", "2:0.1", "2:1.2", "3:1.5")


def run(h):
    for style in ("woodcut", "halftone", "stainedglass"):
        p = h.open(h.scene(SRC.replace("//@style woodcut", f"//@style {style}"), f"sheet_{style}"))
        for spec in TIMES:
            t = p.at(spec)
            fast = p.pixels(t)
            p.eval("() => { Reel.camera.core.test.wholeSheet = true; }")
            whole = p.pixels(t)
            p.eval("() => { Reel.camera.core.test.wholeSheet = false; }")
            d = int(np.abs(fast[..., :3].astype(np.int16) - whole[..., :3].astype(np.int16)).max())
            if not h.check(d == 0, f"{style} at {spec}: the border alone paints the frame the whole sheet paints (up to {d} levels apart)"):
                p.save(t, h.out(f"sheet_{style}_{spec.replace(':', '_')}.png"))
        p.close()

    p = h.open(h.scene(SRC.replace("//@style woodcut", "//@style blueprint"), "sheet_blueprint"))
    for spec in TIMES:
        t = p.at(spec)
        plate = p.pixels(t)[..., :3].astype(np.int16)
        p.eval("() => { Reel.camera.core.test.wholeSheet = true; Reel.styles.blueprint.sheetPlate = false; }")
        live = p.pixels(t)[..., :3].astype(np.int16)
        p.eval("() => { Reel.camera.core.test.wholeSheet = false; Reel.styles.blueprint.sheetPlate = true; }")
        d = np.abs(plate - live).max(axis=2)
        mean, worst = float(d.mean()), int(d.max())
        still = spec.startswith("3:")  # no camera: nothing is resampled
        h.check(mean <= (0.05 if still else 1.0) and worst <= (12 if still else 48),
                f"blueprint at {spec}: the plate gives the live sheet's frame — {mean:.3f} levels apart on average, {worst} at most")
    p.close()
