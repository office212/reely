# Batch 3 · speed II

`reely bench` on `tests/bench.scene.js` at 1080×1920 (draw = ms a frame of `render(t)`, median of 72 frames; the machine is
shared, so each pair was measured back to back and is also given normalised by the calibration loop).

| style | draw before | draw after | change | what changed |
|---|---|---|---|---|
| `blueprint` | 35.0 ms (39.5 norm.) | 23.8 ms (26.7 norm.) | −32 % | border-only sheet under a camera; the sheet + construction circles as one plate |
| `stainedglass` | 41.8 ms (47.2 norm.) | 28.3 ms (31.8 norm.) | −32 % | border-only sheet under a camera; the daylight band painted only where it carries light |
| `halftone`, `woodcut` | — | — | (faster under a camera) | the border-only sheet (same pixels) |
| `space` | 57.4 ms | 69.5 ms | none (code unchanged) | profiled: the globe's GL render is the cost — see below |
| `three3d` | 164.3 ms | 148.9 ms | none (code unchanged) | profiled: the GL pipeline is the cost, not the copy — see below |

Pairs: `bench.paired-before.json` / `bench.paired-after.json` (blueprint, stainedglass; draw only). The full runs with
capture, encode and the record are `bench.before.json` / `bench.after.json` (four styles; their space and three3d
columns differ only by the machine's load — the after run's space had an experiment in it, a blit of the planet's box
only, that measured no gain and was taken out). The record is now bound by capture and encode (≈ 35 ms a frame each
here), not by these styles' draw: blueprint's projected 70 s wall went 89 → 85 s, stainedglass's 85 → 90 s (noise).

Budgets (`styles/budgets.json`, 1.5 × the highest normalised median measured, rounded up): blueprint 65 → 45 ms,
stainedglass 80 → 50 ms, both 150 → 140 s for 70 s. space and three3d keep theirs.

## What the time was

- **Framed sheets** (blueprint 56 px, halftone 29, stainedglass 16, woodcut 48): under a moving camera `modules/camera.js`
  painted the sheet as authored over the whole frame for its border, then the moving sheet over it inside the border —
  two full backgrounds a frame. The first now paints the border alone (an even-odd clip, 4 px of overlap under the
  opaque moving picture). `reely golden against HEAD` on sky@blueprint/halftone/stainedglass/woodcut, tests/camera_border
  and tests/cross_wave0_cleanup: 198 of 198 samples identical; `tests/browser/sheet_speed.py` compares against the
  whole sheet (`Reel.camera.core.test.wholeSheet`) pixel for pixel.
- **blueprint**: three passes over the frame (ground, the mottled paper, the grid pattern) plus dashed circles, twice.
  Now one plate per ground colour and circle centre (`bp:sheet:…`, 2 Mpx each, the engine's sprite cache) and only the
  turning lines live. **Frames changed**: under a camera the plate is resampled where the strokes were drawn at the
  camera's scale — 0.46 levels on average, at most 20–28 on a hairline's antialiased edge (`blueprint-before-after.webp`,
  `blueprint-crop-2x.webp`: no visible difference). Without a camera sky@blueprint is byte for byte; on the bench scene
  without its cameras one hatched disc in one scene moved by ≤ 10 levels (257 px). `sheetPlate: false` on the style paints
  it live; the browser test holds the plate within 1 level on average of that.
- **stainedglass**: the daylight band was two skewed 900 / 1500 px rects with a gradient that is clear past 520 px, in
  `lighter` (adding clear changes nothing): only the 524 px that carry light are painted now. Same pixels.
- **space** (draw ≈ 60 ms): measured by taking parts out — the globe and its air shell on SwiftShader ≈ 20 ms (15 of it
  the earth shader's fragments: the planet covers up to half the frame), the GL frame itself ≈ 5 ms, the full-frame
  stars plate under the camera ≈ 8 ms, the blit of the GL canvas ≈ 0 beyond waiting for the GL. No part of it can go
  without changing the picture; a blit of the planet's box only measured nothing and was dropped.
- **three3d** (draw ≈ 150 ms): the profile's 157 ms of `drawImage` self time is the GL pipeline the copy waits for.
  Synchronised per pass: the copy (readback + the 2× upscale under the 2D camera) is 9–14 ms; the rest is SwiftShader —
  the scene pass ≈ 55 ms (the 2048² shadow map ≈ 17 of it), depth of field ≈ 30, bloom ≈ 7, the final composite and
  grain the rest. The stage is copied once a frame (twice during a dissolve, which shows both scenes), so there is no
  copy to drop; an ImageBitmap transfer instead of the canvas, an opaque GL canvas and an early-out of the depth of
  field for in-focus pixels all measured within noise. Faster means a smaller shadow map or fewer depth-of-field taps:
  a change of look, not taken here.
