# Render speed per style

Measured by `reely bench` (tools/bench.py) on `tests/bench.scene.js` — six dense scenes (titles, captions, camera
moves, cuts, an actor, a track, figure / comparison / flow + graph / zoom / timeline / counter blocks) — drawn in every
style at 1080×1920. This file and `bench.latest.json` beside it are written by `reely bench --publish`.

**Machine**: Intel(R) Xeon(R) Processor @ 2.10GHz · 4 cores for the recorder (4 logical) · 15.7 GB · Linux 6.18.44-fc-v1362 · load [4.59, 5.34, 8.41] before, [24.36, 16.87, 12.53] after · calibration loop 40.6 ms (the median of 5 runs; styles/budgets.json's reference is 39.2 ms, the fastest of 7 — what `reely bench` and `reely check` now measure) · 2026-12-08

ms per frame, median (p95) over the fixed sample. **draw**: the page's render(t) (seek + flush, in the browser) · **capture**: the full readback and the POST to the recorder · **encode**: the record's libx264 (crf 18, medium) alone, wall (CPU) · **total**: a real `record.py` of the whole benchmark with its default browsers, steady state, per frame · **70 s**: the projected wall for a 70 s video at 30 fps, one-time costs included · **budget**: styles/budgets.json (draw ms · 70 s wall), checked by `reely bench --check`.

| style | class | draw | capture | encode | total | 70 s | one-time | budget |
|---|---|---|---|---|---|---|---|---|
| `blueprint` | 2d | 41.3 (71.9) | 42.9 (57.0) | 68.7 (108.1) | 56.9 | 143 s | 23.1 s | 65 ms · 220 s |
| `glossy` | 2d | 28.6 (61.6) | 46.4 (56.5) | 48.6 (72.5) | 44.5 | 110 s | 15.6 s | 45 ms · 170 s |
| `dotmatrix` | 2d | 36.7 (77.0) | 48.2 (66.1) | 47.5 (91.0) | 41.4 | 102 s | 14.3 s | 60 ms · 160 s |
| `chalkboard` | 2d | 33.6 (59.9) | 31.1 (38.9) | 41.9 (92.6) | 38.0 | 96 s | 16.3 s | 55 ms · 150 s |
| `stainedglass` | 2d | 40.5 (83.7) | 30.3 (39.2) | 40.1 (107.3) | 37.0 | 95 s | 16.9 s | 65 ms · 150 s |
| `halftone` | fast | 21.9 (41.8) | 30.2 (37.9) | 45.4 (114.0) | 35.5 | 92 s | 16.8 s | 35 ms · 140 s |
| `flat` | fast | 11.9 (27.2) | 31.8 (41.3) | 27.1 (55.9) | 35.3 | 87 s | 12.7 s | 20 ms · 140 s |
| `neon` | 2d | 30.8 (56.0) | 29.5 (35.9) | 34.6 (93.6) | 35.0 | 88 s | 14.0 s | 50 ms · 140 s |
| `watercolor` | fast | 20.1 (58.0) | 28.6 (37.1) | 36.5 (95.3) | 34.2 | 86 s | 14.2 s | 35 ms · 130 s |
| `noir` | fast | 24.1 (46.6) | 28.5 (38.8) | 39.5 (104.3) | 34.1 | 88 s | 16.1 s | 40 ms · 140 s |
| `papercut` | fast | 22.2 (47.5) | 30.2 (37.9) | 35.4 (92.6) | 32.9 | 84 s | 14.4 s | 35 ms · 130 s |
| `origami` | fast | 20.2 (37.4) | 30.0 (37.8) | 33.3 (79.4) | 29.5 | 75 s | 12.9 s | 35 ms · 120 s |
| `woodcut` | fast | 13.8 (36.8) | 28.4 (35.3) | 36.7 (96.1) | 28.3 | 74 s | 14.1 s | 25 ms · 120 s |
| `retro` | fast | 10.5 (22.3) | 29.2 (37.1) | 35.4 (87.3) | 27.8 | 72 s | 13.4 s | 20 ms · 110 s |
| `thermal` | fast | 10.8 (25.0) | 28.0 (35.4) | 26.6 (70.9) | 24.9 | 64 s | 10.8 s | 20 ms · 100 s |
| `pixel` | fast | 6.6 (16.0) | 28.3 (33.2) | 24.7 (62.3) | 22.4 | 57 s | 9.1 s | 15 ms · 90 s |
| `three3d` | 3d | 138.8 (278.5) | 29.1 (37.6) | 43.2 (128.9) | 109.6 | 243 s | 12.6 s | 210 ms · 370 s |
| `space` | 3d | 55.7 (119.2) | 30.4 (35.2) | 38.8 (105.6) | 57.6 | 131 s | 9.9 s | 85 ms · 200 s |

## What a frame costs, in short

- Over the 16 2D styles the median frame draws in **22.0 ms**, but its capture takes **30.1 ms** (26.8 ms of it the POST of 8 MB of RGBA to the recorder; the readback itself is a few ms) and its encode **36.6 ms** of wall on all cores (**92.6 ms of CPU**). 13 of 16 styles draw faster than their frame is captured: for most styles the recorder's pipeline, not the style, sets the speed.
- Inside the draw, Canvas 2D records and rasterises at the next readback, so the CPU profile's self time sits in `getImageData` (the rasterisation) and `drawImage` (compositing buffers: the camera's world layer, the cut's two pictures); the layer split below flushes around each layer to put the pixels where they are drawn.
- Measured on a machine shared with other jobs (the load average is above): single runs move by ±30 %, the capture and encode columns most. The budgets carry 1.5× headroom (at least 15 ms) for that.

## Where the draw time goes

Exclusive ms per frame in the style's layers (the wrapped `background`, `texture`, `decorate`, the actor, the blocks, the
tracks) and the rest of the engine (title, captions, cuts, camera), then the top functions of a CPU profile (self time).

- **blueprint** (46.6 ms): background 32.0, texture 7.5, engine (title, captions, cuts, camera) 4.5, blocks 1.8, actor 0.6, decorations 0.1
  — inclusive: `reveal · engine.js` 10.1, `T.scan · styles/_kit.js` 10.1, `travel · engine.js` 3.8, `push · engine.js` 3.8, `blitInside · engine.js` 2.2, `outgoing · engine.js` 1.6
  — self: `getImageData · native` 35.8, `drawImage · native` 14.0, `(program) · browser` 0.2, `(idle) · browser` 0.1
- **glossy** (30.5 ms): background 12.8, texture 8.1, engine (title, captions, cuts, camera) 6.5, blocks 2.2, actor 0.7, decorations 0.2
  — inclusive: `reveal · engine.js` 7.1, `iris · engine.js` 7.1, `travel · engine.js` 1.9, `push · engine.js` 1.9, `blitInside · engine.js` 1.2, `paintSceneNow · engine.js` 1.1
  — self: `getImageData · native` 22.4, `drawImage · native` 9.1, `(program) · browser` 0.3, `paintSceneNow · engine.js` 0.2
- **dotmatrix** (38.2 ms): background 16.7, texture 9.2, engine (title, captions, cuts, camera) 5.3, blocks 3.8, actor 3.0, decorations 0.1
  — inclusive: `reveal · engine.js` 5.0, `T.pixels · styles/_kit.js` 5.0, `travel · engine.js` 2.0, `push · engine.js` 2.0, `paintSceneNow · engine.js` 1.8, `renderSceneIn · engine.js` 1.8
  — self: `getImageData · native` 24.0, `drawImage · native` 7.0, `arc · native` 0.4, `(program) · browser` 0.3
- **chalkboard** (35.5 ms): background 9.6, blocks 9.4, texture 7.0, engine (title, captions, cuts, camera) 6.5, actor 1.8, decorations 1.2
  — inclusive: `reveal · engine.js` 7.2, `wipe · engine.js` 7.2, `travel · engine.js` 1.7, `push · engine.js` 1.7, `paintSceneNow · engine.js` 1.1, `renderSceneIn · engine.js` 1.1
  — self: `getImageData · native` 29.7, `drawImage · native` 8.8, `(program) · browser` 0.3, `save · native` 0.1
- **stainedglass** (46.5 ms): background 31.3, texture 7.0, engine (title, captions, cuts, camera) 4.1, blocks 2.5, actor 1.6, decorations 0.1
  — inclusive: `reveal · engine.js` 8.8, `T.diamonds · styles/_kit.js` 8.8, `travel · engine.js` 3.8, `push · engine.js` 3.8, `blitInside · engine.js` 2.0, `outgoing · engine.js` 1.8
  — self: `getImageData · native` 38.7, `drawImage · native` 12.6, `(program) · browser` 0.2, `save · native` 0.2
- **halftone** (22.3 ms): background 8.9, texture 6.4, engine (title, captions, cuts, camera) 4.1, blocks 1.8, actor 0.9, decorations 0.3
  — inclusive: `reveal · engine.js` 4.0, `T.dots · styles/_kit.js` 4.0, `travel · engine.js` 1.7, `push · engine.js` 1.7, `blitInside · engine.js` 1.0, `renderSceneIn · engine.js` 0.8
  — self: `getImageData · native` 21.3, `drawImage · native` 5.8, `save · native` 0.2, `(program) · browser` 0.2
- **flat** (16.4 ms): texture 6.5, engine (title, captions, cuts, camera) 5.8, background 2.9, blocks 0.9, decorations 0.2, actor 0.2
  — inclusive: `reveal · engine.js` 4.3, `wipe · engine.js` 4.3, `paintSceneNow · engine.js` 0.6, `renderSceneIn · engine.js` 0.6, `renderScene · engine.js` 0.6, `worldHooks · engine.js` 0.5
  — self: `getImageData · native` 10.0, `drawImage · native` 4.7, `(program) · browser` 0.3, `save · native` 0.1
- **neon** (32.7 ms): texture 12.4, background 10.4, engine (title, captions, cuts, camera) 6.0, blocks 2.3, actor 1.0, decorations 0.5
  — inclusive: `texture · styles/neon.js` 16.3, `draw · engine.js` 16.3, `reveal · engine.js` 6.9, `iris · engine.js` 6.9, `travel · engine.js` 1.7, `push · engine.js` 1.7
  — self: `drawImage · native` 24.9, `getImageData · native` 11.7, `(program) · browser` 0.2, `decorate · styles/neon.js` 0.1
- **watercolor** (28.9 ms): background 10.6, engine (title, captions, cuts, camera) 10.1, texture 3.2, blocks 2.6, decorations 1.6, actor 0.9
  — inclusive: `brush · engine.js` 9.1, `reveal · engine.js` 8.4, `travel · engine.js` 1.6, `push · engine.js` 1.6, `paintSceneNow · engine.js` 0.9, `renderSceneIn · engine.js` 0.9
  — self: `getImageData · native` 19.0, `drawImage · native` 10.0, `brush · engine.js` 0.6, `(program) · browser` 0.3
- **noir** (30.6 ms): background 12.1, texture 7.7, engine (title, captions, cuts, camera) 6.2, decorations 2.0, blocks 1.9, actor 0.7
  — inclusive: `reveal · engine.js` 8.5, `iris · engine.js` 8.5, `travel · engine.js` 2.0, `push · engine.js` 2.0, `blitInside · engine.js` 1.1, `paintSceneNow · engine.js` 1.0
  — self: `getImageData · native` 24.8, `drawImage · native` 10.6, `(program) · browser` 0.3, `save · native` 0.2
- **papercut** (28.9 ms): background 18.1, engine (title, captions, cuts, camera) 4.2, texture 3.3, blocks 1.9, actor 1.2, decorations 0.2
  — inclusive: `draw · engine.js` 5.7, `tear · engine.js` 5.4, `reveal · engine.js` 5.4, `travel · engine.js` 1.9, `push · engine.js` 1.9, `blitInside · engine.js` 1.1
  — self: `getImageData · native` 15.3, `drawImage · native` 7.3, `restore · native` 5.7, `(program) · browser` 0.4
- **origami** (25.6 ms): background 11.0, texture 7.6, engine (title, captions, cuts, camera) 5.0, blocks 1.2, actor 0.8, decorations 0.1
  — inclusive: `reveal · engine.js` 5.3, `T.blinds · styles/_kit.js` 5.3, `travel · engine.js` 1.4, `push · engine.js` 1.4, `blitInside · engine.js` 0.9, `renderSceneIn · engine.js` 0.8
  — self: `getImageData · native` 17.9, `drawImage · native` 6.8, `(program) · browser` 0.1, `save · native` 0.1
- **woodcut** (20.9 ms): background 9.9, engine (title, captions, cuts, camera) 6.4, blocks 2.2, texture 1.4, actor 0.9, decorations 0.1
  — inclusive: `reveal · engine.js` 6.2, `wipe · engine.js` 6.2, `travel · engine.js` 1.4, `push · engine.js` 1.4, `blitInside · engine.js` 0.8, `paintSceneNow · engine.js` 0.6
  — self: `getImageData · native` 12.7, `drawImage · native` 7.7, `(program) · browser` 0.2, `save · native` 0.1
- **retro** (11.6 ms): engine (title, captions, cuts, camera) 5.7, background 3.8, blocks 1.4, actor 0.5, decorations 0.3
  — inclusive: `reveal · engine.js` 2.6, `render · styles/retro.js` 2.6, `paintSceneNow · engine.js` 0.6, `renderSceneIn · engine.js` 0.6, `renderScene · engine.js` 0.6, `worldHooks · engine.js` 0.5
  — self: `getImageData · native` 8.8, `drawImage · native` 2.6, `save · native` 0.1, `(program) · browser` 0.1
- **thermal** (14.3 ms): background 9.1, engine (title, captions, cuts, camera) 3.5, blocks 1.1, actor 0.5, decorations 0.2
  — inclusive: `reveal · engine.js` 4.3, `render · styles/thermal.js` 4.3, `renderSceneIn · engine.js` 0.5, `renderScene · engine.js` 0.5, `paintSceneNow · engine.js` 0.5, `worldHooks · engine.js` 0.5
  — self: `getImageData · native` 9.5, `drawImage · native` 4.3, `(program) · browser` 0.1, `text · blocks.js` 0.1
- **pixel** (7.2 ms): engine (title, captions, cuts, camera) 3.5, background 2.1, texture 0.7, blocks 0.6, actor 0.3
  — inclusive: `reveal · engine.js` 2.8, `T.pixels · styles/_kit.js` 2.8, `paintSceneNow · engine.js` 0.9, `renderSceneIn · engine.js` 0.9, `renderScene · engine.js` 0.9, `worldHooks · engine.js` 0.8
  — self: `getImageData · native` 5.2, `drawImage · native` 3.3, `(program) · browser` 0.1, `save · native` 0.1
- **three3d** (174.6 ms): background 159.5, engine (title, captions, cuts, camera) 8.5, decorations 3.3, blocks 3.2
  — inclusive: `renderScene · engine.js` 150.8, `paintSceneNow · engine.js` 150.8, `renderSceneIn · engine.js` 150.8, `worldHooks · engine.js` 150.7, `world · modules/camera.js` 150.7, `run · engine.js` 150.6
  — self: `drawImage · native` 158.3, `getImageData · native` 14.6, `(program) · browser` 0.2, `updateMatrixWorld · vendor/three.min.js` 0.2
- **space** (65.8 ms): background 48.2, texture 7.1, engine (title, captions, cuts, camera) 6.7, blocks 1.6, decorations 1.5, actor 0.7
  — inclusive: `renderScene · engine.js` 26.6, `renderSceneIn · engine.js` 26.5, `paintSceneNow · engine.js` 26.5, `worldHooks · engine.js` 26.4, `world · modules/camera.js` 26.4, `run · engine.js` 26.4
  — self: `drawImage · native` 38.6, `getImageData · native` 32.7, `(program) · browser` 0.4, `fill · native` 0.1

Re-measure: `flock /tmp/reely-heavy.lock ./reely bench --publish` (≈ 20 min; `--styles a,b` for some). Budgets: `./reely bench --write-budgets` after a deliberate change. CI: `./reely bench --quick --check`.
