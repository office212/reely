# Render speed per style

Measured by `reely bench` (tools/bench.py) on `tests/bench.scene.js` — six dense scenes (titles, captions, camera
moves, cuts, an actor, a track, figure / comparison / flow + graph / zoom / timeline / counter blocks) — drawn in every
style at 1080×1920. This file and `bench.latest.json` beside it are written by `reely bench --publish`.

**Machine**: Intel(R) Xeon(R) Processor @ 2.30GHz · 4 cores for the recorder (4 logical) · 15.7 GB · Linux 6.18.44-fc-v1401 · load [5.22, 6.22, 3.17] before, [15.19, 12.36, 11.02] after · calibration loop 38.3 ms (styles/budgets.json's reference: 39.2 ms) · 2026-12-09

ms per frame, median (p95) over the fixed sample. **draw**: the page's render(t) (seek + flush, in the browser) · **capture**: the full readback and the POST to the recorder · **encode**: the record's libx264 (crf 18, medium) alone, wall (CPU) · **total**: a real `record.py` of the whole benchmark with its default browsers, steady state, per frame · **70 s**: the projected wall for a 70 s video at 30 fps, one-time costs included · **budget**: styles/budgets.json (draw ms · 70 s wall), checked by `reely bench --check`.

| style | class | draw | capture | encode | total | 70 s | one-time | budget |
|---|---|---|---|---|---|---|---|---|
| `stainedglass` | 2d | 49.5 (102.2) | 33.8 (40.0) | 37.7 (105.6) | 40.8 | 97 s | 10.6 s | 80 ms · 150 s |
| `blueprint` | 2d | 41.2 (82.4) | 36.0 (44.3) | 40.9 (109.7) | 39.8 | 94 s | 9.9 s | 65 ms · 150 s |
| `glass` | fast | 20.7 (50.9) | 35.1 (45.1) | 35.1 (98.5) | 38.4 | 88 s | 7.4 s | 35 ms · 140 s |
| `neon` | 2d | 33.8 (60.9) | 36.1 (43.6) | 33.0 (90.8) | 36.5 | 86 s | 8.8 s | 55 ms · 140 s |
| `halftone` | 2d | 30.6 (60.9) | 31.6 (37.9) | 45.5 (113.7) | 35.5 | 84 s | 9.1 s | 50 ms · 130 s |
| `dotmatrix` | 2d | 37.9 (70.1) | 35.2 (45.5) | 31.8 (89.5) | 35.3 | 83 s | 8.4 s | 60 ms · 130 s |
| `noir` | 2d | 29.5 (68.7) | 35.8 (44.6) | 39.3 (104.2) | 34.6 | 82 s | 8.8 s | 50 ms · 130 s |
| `watercolor` | 2d | 26.6 (74.2) | 33.5 (39.9) | 36.3 (96.1) | 34.2 | 81 s | 8.6 s | 45 ms · 130 s |
| `chalkboard` | 2d | 34.3 (70.3) | 31.2 (40.3) | 35.6 (93.7) | 34.1 | 81 s | 9.2 s | 55 ms · 130 s |
| `glossy` | 2d | 30.2 (60.1) | 35.3 (42.1) | 27.9 (74.2) | 32.9 | 79 s | 9.2 s | 50 ms · 130 s |
| `papercut` | 2d | 28.6 (57.1) | 30.8 (37.8) | 35.5 (94.4) | 32.9 | 79 s | 9.4 s | 45 ms · 130 s |
| `origami` | fast | 21.8 (40.5) | 30.0 (36.7) | 29.3 (75.2) | 31.1 | 74 s | 8.0 s | 35 ms · 120 s |
| `isometric` | 2d | 25.6 (43.5) | 33.7 (40.0) | 25.6 (69.1) | 29.8 | 71 s | 8.3 s | 40 ms · 110 s |
| `woodcut` | fast | 17.6 (40.6) | 29.7 (35.4) | 33.2 (89.2) | 27.8 | 67 s | 8.2 s | 30 ms · 110 s |
| `retro` | fast | 12.6 (25.6) | 33.2 (38.1) | 34.8 (89.7) | 27.0 | 64 s | 7.2 s | 20 ms · 100 s |
| `thermal` | fast | 13.8 (34.3) | 33.7 (42.7) | 30.0 (74.3) | 25.7 | 61 s | 6.7 s | 25 ms · 100 s |
| `flat` | fast | 15.2 (34.3) | 29.2 (37.9) | 21.6 (54.2) | 24.4 | 58 s | 6.4 s | 25 ms · 90 s |
| `swiss` | fast | 5.8 (16.0) | 33.4 (39.6) | 21.3 (53.9) | 22.1 | 53 s | 6.2 s | 15 ms · 90 s |
| `pixel` | fast | 10.0 (24.9) | 19.3 (33.1) | 26.0 (68.5) | 17.7 | 43 s | 5.3 s | 20 ms · 70 s |
| `three3d` | 3d | 151.1 (295.7) | 35.0 (43.9) | 44.1 (132.8) | 111.0 | 240 s | 6.1 s | 235 ms · 370 s |
| `space` | 3d | 63.2 (130.1) | 33.2 (40.4) | 38.9 (108.0) | 54.3 | 119 s | 4.8 s | 100 ms · 190 s |

## What a frame costs, in short

- Over the 19 2D styles the median frame draws in **26.6 ms**, but its capture takes **33.5 ms** (30.1 ms of it finding the rows that changed and POSTing them to the recorder, one frame a request — the record batches four and overlaps the upload with drawing, so this is an upper bound; the readback itself is a few ms) and its encode **33.2 ms** of wall on all cores (**89.7 ms of CPU**). 15 of 19 styles draw faster than their frame is captured: for most styles the recorder's pipeline, not the style, sets the speed.
- Inside the draw, Canvas 2D records and rasterises at the next readback, so the CPU profile's self time sits in `getImageData` (the rasterisation) and `drawImage` (compositing buffers: the camera's world layer, the cut's two pictures); the layer split below flushes around each layer to put the pixels where they are drawn.
- Measured on a machine shared with other jobs (the load average is above): single runs move by ±30 %, the capture and encode columns most. The budgets carry 1.5× headroom (at least 15 ms) for that.

## Where the draw time goes

Exclusive ms per frame in the style's layers (the wrapped `background`, `texture`, `decorate`, the actor, the blocks, the
tracks) and the rest of the engine (title, captions, cuts, camera), then the top functions of a CPU profile (self time).

- **stainedglass** (47.5 ms): background 31.6, texture 7.1, engine (title, captions, cuts, camera) 4.7, blocks 2.5, actor 1.5, decorations 0.1
  — inclusive: `reveal · engine.js` 9.0, `T.diamonds · styles/_kit.js` 9.0, `travel · engine.js` 3.7, `push · engine.js` 3.7, `blitInside · engine.js` 2.0, `outgoing · engine.js` 1.7
  — self: `getImageData · native` 36.2, `drawImage · native` 12.8, `save · native` 0.2, `(program) · browser` 0.1
- **blueprint** (49.4 ms): background 32.3, texture 8.1, engine (title, captions, cuts, camera) 6.2, blocks 2.0, actor 0.6, decorations 0.2
  — inclusive: `T.scan · styles/_kit.js` 10.5, `reveal · engine.js` 10.5, `travel · engine.js` 3.3, `push · engine.js` 3.3, `blitInside · engine.js` 1.8, `outgoing · engine.js` 1.5
  — self: `getImageData · native` 42.0, `drawImage · native` 13.8, `(program) · browser` 0.2, `save · native` 0.1
- **glass** (28.4 ms): background 16.2, engine (title, captions, cuts, camera) 8.6, blocks 2.1, actor 1.1, decorations 0.3
  — inclusive: `reveal · engine.js` 8.6, `wipe · engine.js` 8.6, `travel · engine.js` 2.2, `push · engine.js` 2.2, `paintSceneNow · engine.js` 1.3, `renderSceneIn · engine.js` 1.3
  — self: `getImageData · native` 17.1, `drawImage · native` 11.2, `(program) · browser` 0.1, `save · native` 0.1
- **neon** (36.4 ms): texture 13.4, background 11.7, engine (title, captions, cuts, camera) 7.4, blocks 2.2, actor 1.0, decorations 0.6
  — inclusive: `draw · engine.js` 18.4, `texture · styles/neon.js` 18.4, `reveal · engine.js` 7.6, `iris · engine.js` 7.6, `travel · engine.js` 1.8, `push · engine.js` 1.8
  — self: `drawImage · native` 27.7, `getImageData · native` 11.4, `(program) · browser` 0.2, `save · native` 0.1
- **halftone** (37.8 ms): background 14.5, texture 10.9, engine (title, captions, cuts, camera) 7.3, blocks 3.2, actor 1.4, decorations 0.4
  — inclusive: `reveal · engine.js` 5.4, `T.dots · styles/_kit.js` 5.4, `push · engine.js` 2.2, `travel · engine.js` 2.2, `renderScene · engine.js` 1.3, `renderSceneIn · engine.js` 1.3
  — self: `getImageData · native` 30.7, `drawImage · native` 7.6, `(program) · browser` 0.2, `text · blocks.js` 0.1
- **dotmatrix** (32.5 ms): background 13.8, texture 7.7, engine (title, captions, cuts, camera) 5.4, blocks 3.1, actor 2.4, decorations 0.1
  — inclusive: `reveal · engine.js` 6.2, `T.pixels · styles/_kit.js` 6.2, `renderScene · engine.js` 2.1, `renderSceneIn · engine.js` 2.1, `paintSceneNow · engine.js` 2.0, `travel · engine.js` 2.0
  — self: `getImageData · native` 27.5, `drawImage · native` 8.3, `arc · native` 0.5, `fill · native` 0.2
- **noir** (38.3 ms): background 15.2, texture 9.2, engine (title, captions, cuts, camera) 8.1, decorations 2.4, blocks 2.3, actor 1.0
  — inclusive: `reveal · engine.js` 8.0, `iris · engine.js` 8.0, `travel · engine.js` 2.2, `push · engine.js` 2.2, `blitInside · engine.js` 1.3, `paintSceneNow · engine.js` 1.0
  — self: `getImageData · native` 24.7, `drawImage · native` 10.2, `(program) · browser` 0.1, `save · native` 0.1
- **watercolor** (32.1 ms): engine (title, captions, cuts, camera) 11.4, background 11.2, texture 4.7, blocks 2.3, decorations 1.6, actor 0.9
  — inclusive: `brush · engine.js` 9.0, `reveal · engine.js` 8.4, `travel · engine.js` 1.6, `push · engine.js` 1.6, `paintSceneNow · engine.js` 1.1, `renderSceneIn · engine.js` 1.1
  — self: `getImageData · native` 21.0, `drawImage · native` 10.0, `brush · engine.js` 0.5, `(program) · browser` 0.1
- **chalkboard** (37.9 ms): background 10.5, blocks 9.4, texture 7.7, engine (title, captions, cuts, camera) 7.3, actor 1.8, decorations 1.3
  — inclusive: `reveal · engine.js` 6.4, `wipe · engine.js` 6.4, `travel · engine.js` 1.9, `push · engine.js` 1.9, `outgoing · engine.js` 1.0, `paintSceneNow · engine.js` 0.9
  — self: `getImageData · native` 28.7, `drawImage · native` 8.3, `(program) · browser` 0.2, `save · native` 0.1
- **glossy** (40.5 ms): background 16.5, engine (title, captions, cuts, camera) 10.0, texture 10.0, blocks 2.8, actor 1.1, decorations 0.2
  — inclusive: `reveal · engine.js` 8.1, `iris · engine.js` 8.1, `travel · engine.js` 2.4, `push · engine.js` 2.4, `blitInside · engine.js` 1.4, `outgoing · engine.js` 1.0
  — self: `getImageData · native` 26.0, `drawImage · native` 10.6, `(program) · browser` 0.2, `save · native` 0.1
- **papercut** (34.9 ms): background 20.4, engine (title, captions, cuts, camera) 6.0, texture 4.3, blocks 2.5, actor 1.5, decorations 0.3
  — inclusive: `draw · engine.js` 5.7, `reveal · engine.js` 5.5, `tear · engine.js` 5.5, `travel · engine.js` 2.4, `push · engine.js` 2.4, `blitInside · engine.js` 1.3
  — self: `getImageData · native` 16.7, `drawImage · native` 7.9, `restore · native` 5.7, `(program) · browser` 0.1
- **origami** (30.5 ms): background 12.8, texture 8.4, engine (title, captions, cuts, camera) 7.2, blocks 1.2, actor 0.9, decorations 0.1
  — inclusive: `T.blinds · styles/_kit.js` 6.9, `reveal · engine.js` 6.9, `travel · engine.js` 2.0, `push · engine.js` 2.0, `blitInside · engine.js` 1.3, `renderSceneIn · engine.js` 1.2
  — self: `getImageData · native` 20.9, `drawImage · native` 9.0, `(program) · browser` 0.2, `save · native` 0.2
- **isometric** (24.8 ms): background 11.2, texture 6.5, engine (title, captions, cuts, camera) 4.9, blocks 1.5, actor 0.5, decorations 0.2
  — inclusive: `reveal · engine.js` 4.6, `R.transitions.isotiles · styles/isometric.js` 4.6, `travel · engine.js` 1.6, `push · engine.js` 1.6, `renderSceneIn · engine.js` 1.2, `renderScene · engine.js` 1.2
  — self: `getImageData · native` 21.2, `drawImage · native` 6.3, `(program) · browser` 0.2, `render · engine.js` 0.1
- **woodcut** (19.5 ms): background 9.7, engine (title, captions, cuts, camera) 5.9, blocks 1.9, texture 1.2, actor 0.8, decorations 0.1
  — inclusive: `wipe · engine.js` 6.3, `reveal · engine.js` 6.3, `travel · engine.js` 1.4, `push · engine.js` 1.4, `blitInside · engine.js` 0.8, `renderSceneIn · engine.js` 0.8
  — self: `getImageData · native` 12.7, `drawImage · native` 7.8, `(program) · browser` 0.1, `save · native` 0.1
- **retro** (11.7 ms): engine (title, captions, cuts, camera) 6.5, background 3.4, blocks 1.2, actor 0.4, decorations 0.2
  — inclusive: `reveal · engine.js` 3.2, `render · styles/retro.js` 3.2, `renderSceneIn · engine.js` 0.9, `renderScene · engine.js` 0.9, `paintSceneNow · engine.js` 0.9, `worldHooks · engine.js` 0.8
  — self: `getImageData · native` 11.4, `drawImage · native` 3.2, `(program) · browser` 0.1, `(anonymous) · native` 0.1
- **thermal** (20.2 ms): background 11.3, engine (title, captions, cuts, camera) 6.0, blocks 1.8, actor 0.8, decorations 0.3
  — inclusive: `render · styles/thermal.js` 5.7, `reveal · engine.js` 5.7, `paintSceneNow · engine.js` 0.9, `renderSceneIn · engine.js` 0.9, `renderScene · engine.js` 0.9, `worldHooks · engine.js` 0.7
  — self: `getImageData · native` 11.6, `drawImage · native` 5.7, `(program) · browser` 0.2, `save · native` 0.2
- **flat** (20.6 ms): texture 8.1, engine (title, captions, cuts, camera) 7.8, background 3.2, blocks 1.2, actor 0.2, decorations 0.1
  — inclusive: `reveal · engine.js` 4.6, `wipe · engine.js` 4.6, `renderSceneIn · engine.js` 0.7, `renderScene · engine.js` 0.7, `paintSceneNow · engine.js` 0.7, `worldHooks · engine.js` 0.6
  — self: `getImageData · native` 11.2, `drawImage · native` 5.2, `(program) · browser` 0.2, `background · styles/flat.js` 0.1
- **swiss** (6.4 ms): engine (title, captions, cuts, camera) 3.5, background 2.0, blocks 0.8, actor 0.1, decorations 0.1
  — inclusive: `reveal · engine.js` 1.7, `R.transitions.columns · styles/swiss.js` 1.7, `renderSceneIn · engine.js` 0.6, `renderScene · engine.js` 0.6, `paintSceneNow · engine.js` 0.5, `worldHooks · engine.js` 0.5
  — self: `getImageData · native` 2.8, `drawImage · native` 2.0, `(program) · browser` 0.2, `save · native` 0.1
- **pixel** (10.1 ms): engine (title, captions, cuts, camera) 4.8, background 3.5, texture 0.9, blocks 0.7, actor 0.2
  — inclusive: `T.pixels · styles/_kit.js` 3.0, `reveal · engine.js` 3.0, `renderSceneIn · engine.js` 0.9, `renderScene · engine.js` 0.9, `paintSceneNow · engine.js` 0.9, `worldHooks · engine.js` 0.9
  — self: `getImageData · native` 5.9, `drawImage · native` 3.6, `(program) · browser` 0.2, `save · native` 0.1
- **three3d** (178.6 ms): background 162.5, engine (title, captions, cuts, camera) 8.9, decorations 3.7, blocks 3.5
  — inclusive: `paintSceneNow · engine.js` 149.1, `renderSceneIn · engine.js` 149.1, `renderScene · engine.js` 149.1, `worldHooks · engine.js` 149.1, `world · modules/camera.js` 149.0, `run · engine.js` 148.8
  — self: `drawImage · native` 156.9, `getImageData · native` 15.4, `updateMatrixWorld · vendor/three.min.js` 0.2, `(program) · browser` 0.2
- **space** (72.4 ms): background 52.4, texture 8.0, engine (title, captions, cuts, camera) 7.4, decorations 2.0, blocks 1.8, actor 0.8
  — inclusive: `renderScene · engine.js` 26.6, `renderSceneIn · engine.js` 26.6, `paintSceneNow · engine.js` 26.6, `worldHooks · engine.js` 26.5, `world · modules/camera.js` 26.4, `run · engine.js` 26.4
  — self: `drawImage · native` 39.4, `getImageData · native` 34.1, `(program) · browser` 0.2, `save · native` 0.1

Re-measure: `flock /tmp/reely-heavy.lock ./reely bench --publish` (≈ 20 min; `--styles a,b` for some). Budgets: `./reely bench --write-budgets` after a deliberate change. CI: `./reely bench --quick --check`.
