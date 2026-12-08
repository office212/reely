# Render speed per style

Measured by `reely bench` (tools/bench.py) on `tests/bench.scene.js` — six dense scenes (titles, captions, camera
moves, cuts, an actor, a track, figure / comparison / flow + graph / zoom / timeline / counter blocks) — drawn in every
style at 1080×1920. This file and `bench.latest.json` beside it are written by `reely bench --publish`.

**Machine**: Intel(R) Xeon(R) Processor @ 2.10GHz · 4 cores for the recorder (4 logical) · 15.7 GB · Linux 6.18.44-fc-v1362 · load [6.69, 4.02, 2.85] before, [12.42, 10.48, 9.12] after · calibration loop 41 ms (styles/budgets.json's reference: 41 ms) · 2026-12-08

ms per frame, median (p95) over the fixed sample. **draw**: the page's render(t) (seek + flush, in the browser) · **capture**: the full readback and the POST to the recorder · **encode**: the record's libx264 (crf 18, medium) alone, wall (CPU) · **total**: a real `record.py` of the whole benchmark with its default browsers, steady state, per frame · **70 s**: the projected wall for a 70 s video at 30 fps, one-time costs included · **budget**: styles/budgets.json (draw ms · 70 s wall), checked by `reely bench --check`.

| style | class | draw | capture | encode | total | 70 s | one-time | budget |
|---|---|---|---|---|---|---|---|---|
| `stainedglass` | 2d | 43.7 (100.0) | 33.4 (45.3) | 36.6 (104.9) | 40.1 | 102 s | 17.6 s | 70 ms · 160 s |
| `blueprint` | 2d | 35.2 (64.6) | 30.1 (36.5) | 39.6 (105.6) | 36.4 | 94 s | 17.6 s | 55 ms · 150 s |
| `neon` | 2d | 30.3 (59.6) | 29.1 (36.7) | 28.9 (83.0) | 35.3 | 89 s | 14.3 s | 50 ms · 140 s |
| `halftone` | fast | 24.4 (56.0) | 29.9 (37.3) | 43.8 (111.9) | 34.9 | 91 s | 16.9 s | 40 ms · 140 s |
| `dotmatrix` | 2d | 30.4 (53.1) | 30.3 (36.6) | 30.1 (86.5) | 34.1 | 86 s | 13.8 s | 50 ms · 130 s |
| `papercut` | fast | 24.7 (110.4) | 30.8 (39.6) | 31.7 (86.6) | 34.0 | 86 s | 14.1 s | 40 ms · 130 s |
| `watercolor` | fast | 21.6 (146.5) | 29.3 (38.7) | 32.7 (91.7) | 33.7 | 85 s | 13.7 s | 35 ms · 130 s |
| `chalkboard` | 2d | 33.8 (66.9) | 29.7 (36.3) | 33.2 (89.2) | 33.6 | 85 s | 14.1 s | 55 ms · 130 s |
| `noir` | 2d | 26.1 (52.5) | 28.9 (36.3) | 37.8 (101.9) | 33.4 | 86 s | 15.7 s | 40 ms · 130 s |
| `origami` | fast | 19.4 (42.6) | 29.2 (39.3) | 29.8 (75.3) | 30.9 | 78 s | 12.8 s | 30 ms · 120 s |
| `glossy` | 2d | 26.0 (61.2) | 30.2 (37.5) | 27.5 (75.4) | 30.3 | 76 s | 12.1 s | 40 ms · 120 s |
| `woodcut` | fast | 15.2 (40.7) | 29.5 (36.6) | 34.5 (89.5) | 29.9 | 79 s | 15.5 s | 25 ms · 120 s |
| `retro` | fast | 11.8 (21.7) | 30.6 (36.2) | 35.3 (89.3) | 28.0 | 73 s | 13.9 s | 20 ms · 110 s |
| `flat` | fast | 12.5 (34.5) | 29.1 (35.6) | 22.0 (56.8) | 25.5 | 64 s | 10.2 s | 20 ms · 100 s |
| `thermal` | fast | 10.9 (41.5) | 29.5 (39.2) | 26.5 (68.8) | 25.3 | 64 s | 10.7 s | 20 ms · 100 s |
| `pixel` | fast | 7.4 (21.0) | 29.1 (35.4) | 24.2 (62.6) | 22.0 | 56 s | 9.2 s | 15 ms · 90 s |
| `three3d` | 3d | 146.0 (294.4) | 30.9 (39.9) | 43.6 (133.1) | 110.8 | 246 s | 13.4 s | 220 ms · 370 s |
| `space` | 3d | 55.3 (109.8) | 28.1 (35.6) | 36.5 (99.5) | 59.9 | 136 s | 10.1 s | 85 ms · 210 s |

## Where the draw time goes

Exclusive ms per frame in the style's layers (the wrapped `background`, `texture`, `decorate`, the actor, the blocks, the
tracks) and the rest of the engine (title, captions, cuts, camera), then the top functions of a CPU profile (self time).

- **stainedglass** (47.3 ms): background 31.8, texture 7.0, engine (title, captions, cuts, camera) 4.0, blocks 2.7, actor 1.6, decorations 0.1
  — inclusive: `reveal · engine.js` 9.0, `T.diamonds · styles/_kit.js` 9.0, `travel · engine.js` 4.2, `push · engine.js` 4.2, `blitInside · engine.js` 2.2, `outgoing · engine.js` 1.9
  — self: `getImageData · native` 39.0, `drawImage · native` 13.2, `(program) · browser` 0.2, `save · native` 0.2
- **blueprint** (45.5 ms): background 31.5, texture 7.3, engine (title, captions, cuts, camera) 4.1, blocks 1.9, actor 0.6, decorations 0.1
  — inclusive: `reveal · engine.js` 7.4, `T.scan · styles/_kit.js` 7.4, `travel · engine.js` 3.3, `push · engine.js` 3.3, `blitInside · engine.js` 1.8, `outgoing · engine.js` 1.4
  — self: `getImageData · native` 32.8, `drawImage · native` 10.7, `(program) · browser` 0.2, `save · native` 0.1
- **neon** (33.5 ms): texture 12.9, background 10.7, engine (title, captions, cuts, camera) 6.1, blocks 2.3, actor 1.0, decorations 0.5
  — inclusive: `draw · engine.js` 14.4, `texture · styles/neon.js` 14.4, `reveal · engine.js` 6.5, `iris · engine.js` 6.5, `travel · engine.js` 1.4, `push · engine.js` 1.4
  — self: `drawImage · native` 22.2, `getImageData · native` 10.1, `(program) · browser` 0.2, `save · native` 0.2
- **halftone** (25.4 ms): background 9.9, texture 7.6, engine (title, captions, cuts, camera) 4.5, blocks 2.1, actor 1.0, decorations 0.3
  — inclusive: `reveal · engine.js` 3.3, `T.dots · styles/_kit.js` 3.3, `travel · engine.js` 1.2, `push · engine.js` 1.2, `blitInside · engine.js` 0.7, `paintSceneNow · engine.js` 0.6
  — self: `getImageData · native` 17.0, `drawImage · native` 4.5, `save · native` 0.1, `(program) · browser` 0.1
- **dotmatrix** (34.2 ms): background 15.1, texture 8.1, engine (title, captions, cuts, camera) 4.8, blocks 3.5, actor 2.6, decorations 0.1
  — inclusive: `reveal · engine.js` 5.8, `T.pixels · styles/_kit.js` 5.8, `travel · engine.js` 2.1, `push · engine.js` 2.1, `renderSceneIn · engine.js` 2.0, `renderScene · engine.js` 2.0
  — self: `getImageData · native` 27.8, `drawImage · native` 7.9, `arc · native` 0.7, `(program) · browser` 0.2
- **papercut** (22.7 ms): background 14.0, engine (title, captions, cuts, camera) 3.5, texture 2.5, blocks 1.6, actor 0.9, decorations 0.1
  — inclusive: `tear · engine.js` 4.7, `reveal · engine.js` 4.6, `draw · engine.js` 4.0, `travel · engine.js` 1.9, `push · engine.js` 1.9, `blitInside · engine.js` 1.1
  — self: `getImageData · native` 12.4, `drawImage · native` 6.5, `restore · native` 4.0, `save · native` 0.2
- **watercolor** (27.7 ms): engine (title, captions, cuts, camera) 10.1, background 9.9, texture 3.3, blocks 2.2, decorations 1.4, actor 0.8
  — inclusive: `brush · engine.js` 9.2, `reveal · engine.js` 8.5, `travel · engine.js` 1.7, `push · engine.js` 1.7, `blitInside · engine.js` 0.9, `paintSceneNow · engine.js` 0.9
  — self: `getImageData · native` 19.8, `drawImage · native` 10.2, `brush · engine.js` 0.6, `(program) · browser` 0.2
- **chalkboard** (34.6 ms): background 9.4, blocks 9.2, texture 6.8, engine (title, captions, cuts, camera) 6.3, actor 1.7, decorations 1.2
  — inclusive: `reveal · engine.js` 7.1, `wipe · engine.js` 7.1, `travel · engine.js` 1.9, `push · engine.js` 1.9, `outgoing · engine.js` 1.1, `renderSceneIn · engine.js` 1.0
  — self: `getImageData · native` 30.8, `drawImage · native` 9.0, `(program) · browser` 0.2, `(anonymous) · blocks.js` 0.1
- **noir** (26.8 ms): background 10.3, texture 6.9, engine (title, captions, cuts, camera) 5.7, blocks 1.7, decorations 1.6, actor 0.6
  — inclusive: `reveal · engine.js` 7.2, `iris · engine.js` 7.2, `travel · engine.js` 1.7, `push · engine.js` 1.7, `blitInside · engine.js` 1.0, `outgoing · engine.js` 0.7
  — self: `getImageData · native` 20.8, `drawImage · native` 8.9, `(program) · browser` 0.3, `save · native` 0.1
- **origami** (23.9 ms): background 10.0, texture 7.3, engine (title, captions, cuts, camera) 4.8, blocks 1.0, actor 0.7, decorations 0.1
  — inclusive: `reveal · engine.js` 5.1, `T.blinds · styles/_kit.js` 5.1, `travel · engine.js` 1.4, `push · engine.js` 1.4, `blitInside · engine.js` 0.9, `paintSceneNow · engine.js` 0.7
  — self: `getImageData · native` 17.2, `drawImage · native` 6.5, `(program) · browser` 0.4, `save · native` 0.1
- **glossy** (31.5 ms): background 13.3, texture 8.2, engine (title, captions, cuts, camera) 7.1, blocks 2.0, actor 0.8, decorations 0.1
  — inclusive: `reveal · engine.js` 7.7, `iris · engine.js` 7.7, `travel · engine.js` 2.0, `push · engine.js` 2.0, `blitInside · engine.js` 1.2, `renderSceneIn · engine.js` 0.9
  — self: `getImageData · native` 23.4, `drawImage · native` 9.8, `(program) · browser` 0.2, `save · native` 0.2
- **woodcut** (19.5 ms): background 9.3, engine (title, captions, cuts, camera) 5.9, blocks 2.0, texture 1.4, actor 0.8, decorations 0.1
  — inclusive: `reveal · engine.js` 5.6, `wipe · engine.js` 5.6, `travel · engine.js` 1.2, `push · engine.js` 1.2, `blitInside · engine.js` 0.7, `paintSceneNow · engine.js` 0.6
  — self: `getImageData · native` 10.6, `drawImage · native` 6.8, `(program) · browser` 0.1, `stroke · native` 0.0
- **retro** (12.1 ms): engine (title, captions, cuts, camera) 6.0, background 3.9, blocks 1.4, actor 0.4, decorations 0.3
  — inclusive: `reveal · engine.js` 2.9, `render · styles/retro.js` 2.9, `renderSceneIn · engine.js` 0.7, `renderScene · engine.js` 0.7, `paintSceneNow · engine.js` 0.7, `worldHooks · engine.js` 0.6
  — self: `getImageData · native` 9.9, `drawImage · native` 3.0, `save · native` 0.2, `(program) · browser` 0.1
- **flat** (17.8 ms): texture 7.0, engine (title, captions, cuts, camera) 6.3, background 3.0, blocks 1.1, actor 0.2, decorations 0.1
  — inclusive: `reveal · engine.js` 5.1, `wipe · engine.js` 5.1, `renderScene · engine.js` 0.6, `paintSceneNow · engine.js` 0.6, `renderSceneIn · engine.js` 0.6, `travel · engine.js` 0.6
  — self: `getImageData · native` 12.0, `drawImage · native` 5.7, `(program) · browser` 0.2, `fillText · native` 0.1
- **thermal** (11.7 ms): background 7.4, engine (title, captions, cuts, camera) 2.9, blocks 0.8, actor 0.4, decorations 0.1
  — inclusive: `reveal · engine.js` 4.5, `render · styles/thermal.js` 4.5, `paintSceneNow · engine.js` 0.6, `renderSceneIn · engine.js` 0.6, `renderScene · engine.js` 0.6, `worldHooks · engine.js` 0.5
  — self: `getImageData · native` 9.9, `drawImage · native` 4.5, `(program) · browser` 0.2, `text · blocks.js` 0.1
- **pixel** (8.1 ms): engine (title, captions, cuts, camera) 4.0, background 2.4, texture 0.8, blocks 0.7, actor 0.2
  — inclusive: `reveal · engine.js` 2.4, `T.pixels · styles/_kit.js` 2.4, `paintSceneNow · engine.js` 0.8, `renderSceneIn · engine.js` 0.8, `renderScene · engine.js` 0.8, `worldHooks · engine.js` 0.7
  — self: `getImageData · native` 4.3, `drawImage · native` 2.8, `save · native` 0.1, `(program) · browser` 0.1
- **three3d** (173.2 ms): background 159.1, engine (title, captions, cuts, camera) 8.1, decorations 3.2, blocks 2.8
  — inclusive: `paintSceneNow · engine.js` 158.1, `renderSceneIn · engine.js` 158.1, `renderScene · engine.js` 158.1, `worldHooks · engine.js` 158.1, `world · modules/camera.js` 158.1, `run · engine.js` 157.9
  — self: `drawImage · native` 165.7, `getImageData · native` 14.6, `(program) · browser` 0.2, `updateMatrixWorld · vendor/three.min.js` 0.2
- **space** (64.2 ms): background 47.4, texture 7.1, engine (title, captions, cuts, camera) 5.8, blocks 1.7, decorations 1.5, actor 0.7
  — inclusive: `paintSceneNow · engine.js` 26.2, `renderSceneIn · engine.js` 26.2, `renderScene · engine.js` 26.2, `worldHooks · engine.js` 26.1, `world · modules/camera.js` 26.0, `run · engine.js` 25.9
  — self: `drawImage · native` 39.2, `getImageData · native` 31.7, `(program) · browser` 0.2, `save · native` 0.1

Re-measure: `flock /tmp/reely-heavy.lock ./reely bench --publish` (≈ 15 min; `--styles a,b` for some). Budgets: `./reely bench --write-budgets` after a deliberate change. CI: `./reely bench --quick --check`.
