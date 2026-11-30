<div align="center">

<img src="docs/banner.svg" alt="Reely — one scene file in, one finished vertical video out" width="100%">

<br>

**A toolchain for animated explainer videos.**<br>
Write one scene file. Get a self-contained player, a QA sheet and a finished `1080×1920` mp4,<br>
with fully synthesised sound and frame-exact, reproducible rendering.

<br>

[![Live demo](https://img.shields.io/badge/▶_live_demo-ff6b8b?style=for-the-badge)](https://office212.github.io/reely/demo/)
&nbsp;
[![Status](https://img.shields.io/badge/status-early_preview-ffd166?style=for-the-badge)](#status)
&nbsp;
[![License](https://img.shields.io/badge/license-MIT-6ec8ff?style=for-the-badge)](LICENSE)

![Python](https://img.shields.io/badge/python-3.9+-3776ab?style=flat-square&logo=python&logoColor=white)
![Canvas 2D](https://img.shields.io/badge/canvas_2D-6_styles-e34f26?style=flat-square&logo=html5&logoColor=white)
![Three.js](https://img.shields.io/badge/three.js-r187-000000?style=flat-square&logo=threedotjs&logoColor=white)
![Web Audio](https://img.shields.io/badge/web_audio-−16_LUFS-8a5cf6?style=flat-square)
![Runtime dependencies](https://img.shields.io/badge/player-zero_dependencies,_offline-2ea44f?style=flat-square)

[Demo](#see-it) · [Quick start](#quick-start) · [Styles](#seven-styles-one-interface) · [Scene file](#the-scene-file) · [How it works](#how-it-works) · [Status](#status)

</div>

<br>

> [!NOTE]
> **This is a first, early version.** The engine, the sound, the seven styles and the build / record / QA
> scripts are here and the demo runs, but parts of the repo are still on their way.
> See [Status](#status) for exactly what works and what doesn't yet.

## See it

<div align="center">

### [▶ Play the proof video in your browser](https://office212.github.io/reely/demo/)

*“How Does a Seed Know Which Way Is Up?”* · 80 seconds · watercolor · one HTML file, works offline

</div>

<br>

<a href="https://office212.github.io/reely/styles.png"><img src="docs/styles.png" alt="The same video rendered in all seven styles: watercolor, flat, papercut, neon, retro, glossy and three3d" width="100%"></a>

<p align="center"><sub>The same scenes, rendered by seven interchangeable style modules. Nothing in the scene file changes.</sub></p>

## Why Reely

<table>
<tr>
<td width="33%" valign="top">

### 🎬 One file in, one video out

A `*.scene.js` file holds everything: titles, scenes, captions, music settings. `build.py` turns it into a single offline `index.html`; `record.py` turns that into an mp4.

</td>
<td width="33%" valign="top">

### 🎨 Seven styles, one interface

`flat` `watercolor` `papercut` `neon` `retro` `glossy` `three3d`. Scenes paint through the style's own brush, so `--style neon` re-skins a whole video.

</td>
<td width="33%" valign="top">

### 🔊 Sound from nothing

No samples, no audio files. Effects, generative music, stingers and narration ducking are synthesised, then mastered to −16 LUFS / −1 dBTP.

</td>
</tr>
<tr>
<td valign="top">

### 🎯 Frame-exact

`render(t)` is a pure function of time. Seek anywhere, render in any order, capture in parallel: the pixels come out byte-identical.

</td>
<td valign="top">

### 🧭 A built-in director

A 10-beat narrative arc (hook → curiosity → explanation → turn → payoff → closer) drives pacing, intensity, sound density and music mood.

</td>
<td valign="top">

### 🔬 QA you can look at

`sheet.py` renders a contact sheet with stills, per-frame timings, console errors and a determinism re-check.

</td>
</tr>
</table>

## Quick start

```sh
git clone https://github.com/office212/reely.git
cd reely
pip install -r requirements.txt        # Playwright + Pillow
playwright install chromium            # or use any installed Chrome via --chrome
```

```sh
python build.py  videos/seed.scene.js      # → out/seed/index.html   self-contained, offline player
python sheet.py  out/seed/index.html       # → out/seed/sheet.png    QA: stills, timings, errors, determinism
python record.py videos/seed.scene.js      # → out/seed/seed.mp4     build + capture + audio + mux
```

**Requirements:** Python 3.9+, a Chromium, and `ffmpeg` on the `PATH`. Node is optional; when present,
`build.py` uses it for deeper structural checks. `build.py` alone needs nothing but Python.

> [!IMPORTANT]
> The scene files (`videos/`), the font files (`fonts/`) and Three.js (`vendor/`) are **not in the repository
> yet**, so these commands won't run from a fresh clone until they land. The
> [live demo](https://office212.github.io/reely/demo/) is the already-built result.

```mermaid
flowchart LR
    S["📝 seed.scene.js"] --> B["build.py"]
    E["engine · audio · director<br>style · fonts"] --> B
    B --> H["📦 index.html<br><sub>one file, offline</sub>"]
    H --> Q["sheet.py"] --> P["🔬 sheet.png"]
    H --> R["record.py"]
    R --> F["frames<br><sub>parallel browsers</sub>"] --> M["ffmpeg"]
    R --> A["audio bounce<br><sub>−16 LUFS</sub>"] --> M
    M --> V["🎞️ seed.mp4"]
```

<details>
<summary><b>Command-line options</b></summary>

<br>

**`build.py <scene.js>`**

| option | effect |
|---|---|
| `--style NAME` | override `//@style` and render the same scenes in another style |
| `--name NAME` | output folder name (default: the scene file name) |
| `--out DIR` | output root (default: `./out`) |
| `--no-validate` | skip the Node structural check |

**`record.py <scene.js | index.html>`**

| option | effect |
|---|---|
| `--scenes 3,7-8` | re-render only these scenes; other segments are reused |
| `--workers N` | parallel browsers (default: CPU count, max 4) |
| `--fps N` | frame rate (default 24) |
| `--crf N` · `--preset P` | H.264 quality (defaults: 18, `medium`) |
| `--jpeg` | capture JPEG q92 instead of PNG: faster, slightly lossy |
| `--gpu` | render on the real GPU: much faster for `three3d`, pixels may differ slightly between machines |
| `--no-audio` · `--keep-frames` | skip the soundtrack · keep the captured frames |
| `--style` · `--name` · `--out` · `--chrome` | style override · folder name · output mp4 · browser binary |

**`sheet.py <index.html>`**

| option | effect |
|---|---|
| `--times 1,2.5,9` · `--every N` | pick timestamps, or one frame every N seconds |
| `--cols N` · `--thumb PX` | sheet layout (defaults: 6 columns, 270 px thumbnails) |
| `--bench N` | warm frames timed per timestamp (default 6) |
| `--full DIR` | also save full-size PNG stills |
| `--strict` | exit 1 when any frame is over budget |
| `--no-verify` | skip the determinism re-check |
| `--gpu` · `--chrome` · `--out` | time on the real GPU · browser binary · sheet path |

**`node director.js "your topic"`** prints the 10-beat brief for a new video.

</details>

## Seven styles, one interface

| style | look | renderer |
|---|---|---|
| `watercolor` | pigment washes on torn paper, hand-lettered titles | Canvas 2D |
| `flat` | bright, clean vector shapes | Canvas 2D |
| `papercut` | layered cut paper with soft shadows | Canvas 2D |
| `neon` | synthwave grid, glow and scanlines | Canvas 2D |
| `retro` | mid-century print, sunbursts and halftone | Canvas 2D |
| `glossy` | candy highlights and soft gradients | Canvas 2D |
| `three3d` | real 3D clay-like scenes | WebGL (Three.js) |

Every style implements the same contract, including its own character, brush, title treatment,
transition and sound palette:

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

## The scene file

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

Inside `draw`, the scene context `S` gives you:

| | |
|---|---|
| **time** | `S.t` (scene-local seconds) · `S.T` (global) · `S.seg(a, b, ease)` · `S.vis(a, b)` · `S.keys([...])` · `S.tl` (timeline) |
| **randomness** | `S.rng(name)`: seeded, re-created per frame |
| **simulation** | `S.world(opts)`: fixed-step physics |
| **drawing** | `S.paint.fill / stroke / dot` (the style's native brush) · `S.char(ctx, pose, x, y, scale)` · `S.still(ctx, key, readyAt, draw)` |
| **context** | `S.ink` · `S.pal` · `S.beat` |

<details>
<summary><b>Vocabulary: poses, effects, moods, stingers, transitions</b></summary>

<br>

| | |
|---|---|
| **Poses** | `idle` `wave` `point` `think` `wow` `cheer` `sleepy` |
| **Effects** | `whoosh` `pop` `plop` `chime` `sparkle` `thud` `rumble` `riser` `downriser` `click` `boing` `splash` `zap` `heartbeat` `shutter` |
| **Signature sets** | `brushDab` `brushSweep` `waterDrip` · `paperRustle` `paperTear` · `neonBuzz` `neonFlick` · `crackle` · `bloop` `slide` · `squeak` `shine` · `boom` `swell` `glassPing` |
| **Moods** | `dreamy` `playful` `tense` `wonder` `calm` |
| **Stingers** | `rise` `hit` `bloom` `resolve` `question` `sparkle` |
| **Transitions** | `wipe` `iris` `dissolve` `brush` `tear` |

</details>

## The player

The built `index.html` is a complete player: no server, no network, no dependencies.

| key | action | | key | action |
|---|---|---|---|---|
| <kbd>Space</kbd> | play / pause | | <kbd>0</kbd>–<kbd>9</kbd> | jump to a scene |
| <kbd>←</kbd> <kbd>→</kbd> | previous / next scene | | <kbd>M</kbd> | sound |
| <kbd>Shift</kbd>+<kbd>←</kbd> <kbd>→</kbd> | one second | | <kbd>F</kbd> | fullscreen |
| <kbd>,</kbd> <kbd>.</kbd> | one frame | | <kbd>D</kbd> | HUD: render time, resolution scale |

On touch screens: tap the left or right third to step scenes, the middle to pause.

```js
window.seek(12.5)                       // clean, UI-free frame; resolves when presented
window.player                           // { seek, play, pause, render, time, duration, scenes, sceneDuration, width, height }
postMessage({ type: 'seek', time: 12.5 }, '*')
await Reel.audio.bounce()               // { lufs, truePeakDb, … } — WAV via Reel.audio.wavChunk(i, size)
```

## How it works

| file | role |
|---|---|
| `engine.js` | deterministic player, utility belt, typography, transitions, timeline, physics |
| `audio.js` | master clock, scheduler, effect library, generative music, narration bus, loudness |
| `director.js` | 10-beat narrative arc: intensity, sound density, music moods, pacing |
| `styles/*.js` | the seven style modules |
| `build.py` · `record.py` · `sheet.py` | bundle · render to mp4 · QA |
| `docs/` | the GitHub Pages site and the built demo |

<details>
<summary><b>🎞️ Picture: determinism, physics, performance, transitions</b></summary>

<br>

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

</details>

<details>
<summary><b>🔊 Sound: one timeline, one clock, measured loudness</b></summary>

<br>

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

Until a narration file exists, captions come from `Reel.cues()` estimates and the mix is already
ducked under them. Drop the recording in with `//@narration`, replace `captions` with the aligner's
word list, and re-run `record.py`; nothing needs re-mixing.

</details>

<details>
<summary><b>📼 Recording: per scene, in parallel, reproducible</b></summary>

<br>

**Recording is per scene.** `record.py` captures each scene's 192 frames, encodes them to their own
H.264 segment (temporary name, renamed on success), joins segments with the concat demuxer and muxes
audio without re-encoding video. Scenes are captured by several browsers in parallel, and
`--scenes 4,7` re-renders only what changed.

**The GPU is switched off on purpose.** `sheet.py` and `record.py` start Chromium with Canvas 2D
rasterised by Skia on the CPU and WebGL by the browser's built-in SwiftShader. No GPU, driver or
system GL is in the loop, so the same browser draws the same pixels on every run (two full recordings
of the proof matched on all 1920 frames). Between operating systems the browser's own text rasteriser
can still differ in sub-pixel anti-aliasing. Timings from this path are CPU timings; `--gpu` measures
or records on a real GPU instead, which is strongly recommended for `three3d`. Both scripts print the
renderer that actually drew the frames.

</details>

### The QA sheet

<a href="https://office212.github.io/reely/sheet.png"><img src="docs/sheet.png" alt="QA contact sheet for the proof video: 30 stills with per-frame render timings" width="100%"></a>

<p align="center"><sub><code>sheet.py</code> output for the proof video: three stills per scene, render time per frame (green is within the 16 ms budget), and the determinism verdict in the header.</sub></p>

## Status

Verified 2026-11-29 by an independent local run (Linux, Chromium, 1.5 shared CPUs, no GPU).

**Working**

- ✅ **Build:** 0.37 s, byte-identical output
- ✅ **Determinism:** scene 1 re-rendered 192/192 frames byte-identical
- ✅ **Narration end to end:** TTS via `//@narration`; music ducks −8.5 dB, voice sits +7.2 dB above the ducked music
- ✅ **Loudness:** −16 LUFS
- ✅ **All seven styles** build and render with zero console errors

**Not there yet**

- 📦 **The repo is incomplete.** `videos/` (scene files), `fonts/` (woff2 + `fonts.json`) and
  `vendor/three.min.js` are not committed yet, so the toolchain can't build from a fresh clone.
- 📐 **The format is locked to 10 scenes × 8 s = 80 s.** `engine.js`, `build.py`, `record.py`, `sheet.py`
  and `director.js` all hard-code it. Videos of 70–90 s with 7–13 sections need `//@scenes N` and
  `//@sceneDuration S` meta keys threaded through.
- 🐢 **A full record takes ~75 min on a 1.5-CPU box, not ~6 min.** The audio bounce alone takes ~6 min
  (music only) or ~9 min (with narration), and capture runs at ~7.4 frames/min per worker. Run records
  detached (`setsid` / `nohup`) or in `--scenes` chunks if your shell session is time-limited.
- 🧊 **`three3d` is unusable on CPU:** ~5.1 s per frame on average (~2.7–4.3 h per video). It needs the
  `--gpu` path proven on real hardware, or a CPU-friendly fallback.
- 📉 **Live 60 fps at full 1080×1920 is not achieved on CPU.** 22 of 30 sampled frames run over the
  16 ms budget (warm average ~50 ms). The adaptive governor keeps live playback usable by dropping
  resolution; recording is unaffected.

## Publishing the demo

The site is served by GitHub Pages from `/docs` on `main`, and every push to `main` rebuilds it.
The demo at `/demo/` is a static copy of the built player, so after changing the player or a scene file:

```sh
python build.py videos/seed.scene.js
cp out/seed/index.html docs/demo/index.html
git add -A && git commit -m "Rebuild demo" && git push
```

Build outputs (`out/`, `*.mp4`, `*.log`) are gitignored and never committed.

## License

[MIT](LICENSE). Bundled components keep their own licences: the fonts in `fonts/` are all SIL OFL
(licences in `fonts/licenses/`), and Three.js in `vendor/` is MIT (`vendor/LICENSE-three.txt`).

<div align="center">
<br>
<sub>Built with Canvas 2D, Web Audio and a stubborn insistence that <code>render(t)</code> stays pure.</sub>
</div>
