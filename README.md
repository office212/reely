# Reely — a toolchain for animated explainer videos

One scene file in, one finished vertical video out. 1080×1920, ten scenes of eight
seconds, seven visual styles, fully synthesised sound, frame-exact rendering.

## Live demo

This repo is published with GitHub Pages (from `/docs` on `main`).

- Live demo (the proof video, playable in the browser, works offline):
  https://office212.github.io/reely/demo/
- All seven styles, side by side: `docs/styles.png`
  (https://office212.github.io/reely/styles.png)
- QA sheet for the proof video: `docs/sheet.png`
  (https://office212.github.io/reely/sheet.png)
- Repo: https://github.com/office212/reely

### Pushing changes

```sh
git clone https://github.com/office212/reely.git
cd reely
# edit files, then:
git add -A
git commit -m "Describe the change"
git push
```

Every push to `main` rebuilds the Pages site automatically. The demo at `/demo/`
is a static copy of the built player (`out/seed/index.html`); after changing the
player or a scene file, rebuild with `python build.py videos/seed.scene.js` and
copy the fresh `out/seed/index.html` to `docs/demo/index.html` before pushing.
Generated build outputs (`out/`, `*.mp4`, `*.log`) are gitignored and never
committed.

## Known gaps

Verified 2026-11-29 by an independent local run (Linux, Chromium, 1.5 shared
CPUs, no GPU). These are pending, not fixed:

1. **Format is locked to 10 scenes x 8 s = 80 s.** `engine.js`, `build.py`,
   `record.py`, `sheet.py` and `director.js` all hard-code it. Videos of
   70-90 s with 7-13 sections do not fit yet; the format needs
   `//@scenes N` and `//@sceneDuration S` meta keys threaded through.
2. **A full record takes ~75 min on a 1.5-CPU box, not ~6 min.** The audio
   bounce alone takes ~6 min (music-only) / ~9 min (with narration), and
   frame capture runs at ~7.4 frames/min/worker. Records must run detached
   (`setsid`/`nohup`) or in `--scenes` chunks, because a single shell
   session here is killed at ~30-34 min.
3. **three3d is unusable on CPU.** Measured ~5.1 s/frame average
   (~2.7-4.3 h per video). It needs the `--gpu` path proven on real hardware
   or a CPU-friendly fallback.
4. **Live 60 fps at full 1080x1920 is not achieved on CPU.** 22 of 30 sampled
   frames run over the 16 ms budget (avg warm ~50 ms). The adaptive governor
   keeps live playback usable by dropping resolution; recording is unaffected.

What already works: the build (0.37 s, byte-identical output), determinism
(scene 1 re-rendered 192/192 frames byte-identical), narration end to end
(TTS via `//@narration`, music ducks -8.5 dB, voice +7.2 dB above the ducked
music), loudness (-16 LUFS), and all seven styles building and rendering
with zero console errors.

## License

This toolchain is licensed under the MIT License (see `LICENSE`). Bundled components are licensed separately: the fonts in `fonts/` are all SIL
OFL (licences in `fonts/licenses/`), and Three.js in `vendor/` is MIT
(`vendor/LICENSE-three.txt`).

```
python build.py  videos/seed.scene.js      # → out/seed/index.html   (self-contained, offline player)
python sheet.py  out/seed/index.html       # → out/seed/sheet.png    (QA: stills, timings, errors, determinism)
python record.py videos/seed.scene.js      # → out/seed/seed.mp4     (build + capture + audio + mux)
```

Requirements: Python 3.9+, `pip install -r requirements.txt` (Playwright, Pillow), a Chromium
(`playwright install chromium`, or any installed Chrome) and `ffmpeg` on the PATH. Node is optional;
when present `build.py` uses it for deeper checks. `build.py` alone needs nothing but Python.

The package ships with the proof already built: open `out/seed/index.html` in any browser (it works
offline), and see `out/seed/sheet.png` for its QA sheet and `out/styles.png` for all seven styles.

## Files

| file | role |
|---|---|
| `engine.js` | deterministic player, utility belt, typography, transitions, timeline, physics |
| `audio.js` | master clock, scheduler, effect library, generative music, narration bus, loudness |
| `director.js` | 10-beat narrative arc: intensity, sound density, music moods, pacing |
| `styles/*.js` | `flat` `watercolor` `papercut` `neon` `retro` `glossy` `three3d` — one interface |
| `videos/seed.scene.js` | the proof video (watercolor) |
| `videos/sky.scene.js` | a style-agnostic video: `python build.py videos/sky.scene.js --style neon` |
| `build.py` `record.py` `sheet.py` | bundle · render to mp4 · QA |
| `fonts/` | woff2 files + `fonts.json` manifest (all SIL OFL, licences included) |
| `vendor/three.min.js` | Three.js r187 as one classic script (MIT), inlined only for `three3d` |

## Architecture decisions

**Time is the only input.** `render(t)` reads no clock and keeps no animation state. Scenes are
functions of scene-local time; every random number comes from a seeded generator re-created per frame
(`S.rng('name')`). That is what makes seeking, parallel capture and bit-identical re-renders possible,
and `sheet.py` verifies it by rendering frames in two different orders and comparing pixel hashes.

**Simulation is a function of the step index.** Physics runs at a fixed 1/60 s step. `world.seek(t)`
steps forward, or restores the nearest snapshot and re-steps, to exactly `floor(t/dt)+1`; each step
seeds its own generator from the step number. The draw pass only interpolates between the last two
states, so nothing can drift however the playhead moves.

**Canvas 2D for six styles, WebGL for one.** 2D gives exact text, blend modes that map onto print and
paint (multiply is subtractive pigment), and offscreen compositing. The 3D style renders through
Three.js into its own canvas and is blitted into the same frame, so titles, captions and transitions
are shared code.

**Expensive artwork is painted once.** Procedural washes, paper pieces and glossy forms are cached
sprites (LRU by pixel budget; regeneration is deterministic, so eviction cannot change a frame).
`S.still()` bakes settled artwork plus the background into a single plate. The next scene is
pre-warmed while the current one plays.

**The frame budget is enforced, not hoped for.** Canvas work is rasterised after the script returns,
so the live player judges itself by the spacing of animation frames against the display's own cadence
(measured on idle frames before autoplay). When frames keep arriving late it drops the backing store
one resolution step (100 → 82 → 66 → 50 %, never below ¾ of a backing pixel per CSS pixel), climbs
back after a clean run, and stops retrying a step that did not survive a scene change. Paused and
seeked frames are always redrawn at full resolution, and capture mode never uses the governor.
`Reel.config.adaptive = false` pins the resolution.

**Transitions are masks over a live previous scene.** The outgoing scene keeps rendering underneath;
the incoming one is drawn offscreen and cut by an animated alpha mask. The brush transition is an
arrival-time field (when does paint reach each pixel), thresholded per frame.

**The audio timeline is data.** Effects, pad chords, arpeggio notes, sub and stingers live in one
sorted event list. The live look-ahead scheduler and the `OfflineAudioContext` bounce read the same
list through the same graph, so the recorded soundtrack is the mix you hear in the player.

**Audio is the master clock.** Once sound is on, picture time is derived from the audio output
timestamp; play, pause and seek cancel and reschedule both together. Before the first user gesture
(autoplay policy) the player runs on the monotonic clock and switches over seamlessly.

**Ducking is automation, not a detector.** The sidechain is computed ahead of time from the narration
(its audio envelope, or the word timestamps before a recording exists) and written as gain automation.
It is look-ahead, identical live and offline, and survives seeking.

**Loudness is measured, not guessed.** The bounce is measured with ITU-R BS.1770 gating, normalised to
−16 LUFS and passed through a look-ahead limiter that detects inter-sample peaks at 4× oversampling
(−1 dBTP). The live graph is trimmed by the same measurement and protected by a limiter and an
oversampled soft clipper.

**Recording is per scene.** `record.py` captures each scene's 192 frames, encodes them to their own
H.264 segment (temporary name, renamed on success), joins segments with the concat demuxer and muxes
audio without re-encoding video. Scenes are captured by several browsers in parallel, and
`--scenes 4,7` re-renders only what changed.

## Scene file

```js
//@title How Does a Seed Know Which Way Is Up?
//@bg #f3ecdd                      page background
//@ui #2b3050                      progress bar / button colour
//@style watercolor                styles/<name>.js
//@fonts default                   or: display=Rubik body=Rubik   (families from fonts/fonts.json)
//@music mood=wonder key=D tempo=90 arp=on sub=on
//@seed 11                         optional — changes every seeded choice
//@narration voice.mp3             optional — embedded, level-matched, drives the duck

Reel.video({
  titles: [ /* 10 */ 'Words with *emphasis*', { text: 'Or an object', size: 124, at: 0.8 } ],
  scenes: [ /* 10 */ {
      bg: 'day',                                   // day | warm | cool | night | soft | vivid, or { mood, …overrides }
      actor: { pose: [[0, 'idle'], [2, 'wave']], x: 300, y: 1400, scale: 1, from: 'left' },   // optional, style-agnostic
      transition: { type: 'iris', duration: 1.1 }, // optional per-scene override
      setup(S) { /* once: timelines, physics, data */ return state; },
      draw(ctx, S, state) { /* pure function of S.t */ },
  } ],
  sfx: [{ t: 9.2, fx: 'pop', pitch: 1.1, gain: 0.8, pan: -0.5 }],      // omit to let the director score it
  music: { scenes: { 6: { mood: 'tense' } }, stingers: { 0: 'rise', 8: 'bloom' } },
  captions: [{ w: 'A', t0: 0.6, t1: 0.71 }, …],    // word timestamps — or Reel.cues([[t0, t1, 'phrase'], …])
  beats: { 6: { intensity: 1 } },                  // optional override of the director's arc
  mix: { music: 0.42, fx: 1.5, voice: 1, duckDb: 9 },
});
```

Inside `draw` the scene context `S` gives you: `S.t` (local seconds), `S.T` (global), `S.seg(a, b, ease)`,
`S.vis(a, b)`, `S.keys([...])`, `S.rng(name)`, `S.tl` (timeline), `S.world(opts)` (physics),
`S.paint.fill / stroke / dot` (the style's native brush), `S.char(ctx, pose, x, y, scale)`,
`S.still(ctx, key, readyAt, draw)`, `S.ink`, `S.pal`, `S.beat`.

Poses every character understands: `idle wave point think wow cheer sleepy`.

Effects: `whoosh pop plop chime sparkle thud rumble riser downriser click boing splash zap heartbeat shutter`
plus signature sets `brushDab brushSweep waterDrip · paperRustle paperTear · neonBuzz neonFlick · crackle ·
bloop slide · squeak shine · boom swell glassPing`. Moods: `dreamy playful tense wonder calm`.
Stingers: `rise hit bloom resolve question sparkle`. Transitions: `wipe iris dissolve brush tear`.

## Style interface

```js
Reel.style({
  id, palette, fonts: { display, body },
  background(ctx, scene, t), texture(ctx, t), decorate(ctx, scene, t),
  character: { draw(ctx, pose, t), poses },
  titleStyle, transition, sfxPalette,
  paint: { fill(ctx, pts, o), stroke(ctx, pts, o), dot(ctx, x, y, r, o) },
  // optional: init(), resize(w, h), blank(ctx), contrast(scene), captionStyle, requires: ['three']
});
```

## Player

Space play/pause · ←/→ scene · Shift+←/→ one second · , / . one frame · 0–9 jump · M sound ·
F fullscreen · D HUD (render time, resolution scale). Tap left / right thirds to step scenes, middle to pause.

```js
window.seek(12.5)                       // clean, UI-free frame; resolves when presented
window.player                           // { seek, play, pause, render, time, duration, scenes, sceneDuration, width, height }
postMessage({ type: 'seek', time: 12.5 }, '*')
await Reel.audio.bounce()               // { lufs, truePeakDb, … } — WAV via Reel.audio.wavChunk(i, size)
```

## Notes

- `sheet.py` and `record.py` start Chromium with the GPU switched off: Canvas 2D is rasterised by
  Skia on the CPU and WebGL by the SwiftShader built into the browser. No GPU, driver or system GL is
  in the loop, so the same browser draws the same pixels on every run (two full recordings of the
  proof matched on all 1920 frames). Between operating systems the browser's own text rasteriser can
  still differ in sub-pixel anti-aliasing. Timings from this path are CPU timings; `--gpu` measures
  or records on a real GPU instead — strongly recommended for `three3d`, which takes seconds per
  frame in software. Both scripts print the renderer that actually drew the frames.
- Until a narration file exists, captions come from `Reel.cues()` estimates and the mix is already
  ducked under them. Drop the recording in with `//@narration`, replace `captions` with the aligner's
  word list, and re-run `record.py` — nothing needs re-mixing.
- `node director.js "your topic"` prints the 10-beat brief for a new video.
