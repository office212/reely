<div align="center">

<img src="docs/banner.svg" alt="Reely — one scene file in, one finished vertical video out" width="100%">

<br>

**A toolchain for animated explainer videos.**<br>
Write one scene file. Get a self-contained player, a QA report and a finished `1080×1920` mp4:<br>
seventeen stylised looks or lit, lensed 3D shots, fully synthesised sound, frame-exact rendering.

<br>

[![Live demo](https://img.shields.io/badge/▶_live_demo-ff6b8b?style=for-the-badge)](https://office212.github.io/reely/demo/)
&nbsp;
[![Status](https://img.shields.io/badge/status-early_preview-ffd166?style=for-the-badge)](#status)
&nbsp;
[![License](https://img.shields.io/badge/license-MIT-6ec8ff?style=for-the-badge)](LICENSE)

![Python](https://img.shields.io/badge/python-3.9+-3776ab?style=flat-square&logo=python&logoColor=white)
![Styles](https://img.shields.io/badge/styles-18-e34f26?style=flat-square&logo=html5&logoColor=white)
![Realistic](https://img.shields.io/badge/realistic_mode-3D_shots-0ea5a4?style=flat-square)
![Three.js](https://img.shields.io/badge/three.js-r187-000000?style=flat-square&logo=threedotjs&logoColor=white)
![Web Audio](https://img.shields.io/badge/web_audio-−16_LUFS-8a5cf6?style=flat-square)
![Runtime dependencies](https://img.shields.io/badge/player-zero_dependencies,_offline-2ea44f?style=flat-square)

[Demo](#see-it) · [Quick start](#quick-start) · [Blocks](#the-authoring-layer-videos-from-blocks) · [Realistic](#the-realistic-render-mode) · [Styles](#eighteen-styles-one-interface) · [Recording](#recording) · [QA](#automatic-qa-reely-qa) · [Status](#status)

</div>

<details>
<summary><b>Full contents</b></summary>

<br>

- [See it](#see-it)
- [Why Reely](#why-reely)
- [Quick start](#quick-start) (install, the `reely` commands)
- [The authoring layer: videos from blocks](#the-authoring-layer-videos-from-blocks)
- [The realistic render mode](#the-realistic-render-mode) (shots, subjects, light, lens)
- [Make your first video](#make-your-first-video) (from a topic to an mp4, step by step)
- [Eighteen styles, one interface](#eighteen-styles-one-interface)
  - [Twelve palettes](#twelve-palettes)
  - [A different style for every video](#a-different-style-for-every-video)
  - [Writing a new style](#writing-a-new-style)
- [The scene file](#the-scene-file) (meta keys, the scene context, vocabulary, fonts)
- [The director](#the-director) (how the arc adapts to the scene count)
- [The example videos](#the-example-videos)
- [The player](#the-player)
- [Recording](#recording) (capture modes, the scene cache, long records, the 3D tiers)
- [How it works](#how-it-works) (files, architecture decisions, the QA sheet, `reely qa`)
- [Status](#status)
- [Troubleshooting](#troubleshooting)
- [Publishing the demo](#publishing-the-demo)
- [License](#license)

</details>

<br>

> [!NOTE]
> **An early version that already does a lot:** videos written as data (blocks, word-anchored narration), 18 styles
> and twelve palettes, a realistic render mode with sculpted subjects, a one-frame preview, a recorder that renders
> only what changed, and automatic QA of the finished file. [Status](#status) says exactly what works and what
> does not — including where "realistic" stops.

## See it

<div align="center">

### [▶ Play the proof video in your browser](https://office212.github.io/reely/demo/)

*“How Does a Seed Know Which Way Is Up?”* · 80 seconds · watercolor · one HTML file, works offline

</div>

<br>

<a href="https://office212.github.io/reely/styles.png"><img src="docs/styles.png" alt="The same video rendered in all eighteen styles" width="100%"></a>

<p align="center"><sub><code>styles.py</code> output: the same three moments of <code>videos/sky.scene.js</code>, drawn by eighteen interchangeable style modules. Nothing in the scene file changes. Each tile shows the measured CPU render time per frame.</sub></p>

<img src="docs/img/realistic.jpg" alt="Five frames of the realistic render mode: a penguin chick beside a glowing star in a snowstorm, an emperor penguin at dawn, a human eye, a brain, and the chick under an aurora" width="100%">

<p align="center"><sub>The realistic render mode (<code>//@style realistic</code>): each frame is one <code>shot</code> line in a scene file. Subjects are sculpted in code; light, haze, depth of field, fur and grain are rendered. Unretouched frames at the <code>ultra</code> tier.</sub></p>

## Why Reely

<table>
<tr>
<td width="33%" valign="top">

### 🎬 One file in, one video out

A `*.scene.js` file holds everything: titles, scenes, captions, music settings. `build.py` turns it into a single offline `index.html`; `record.py` turns that into an mp4.

</td>
<td width="33%" valign="top">

### 🎨 Eighteen styles, one interface

`flat` `watercolor` `papercut` `neon` `retro` `glossy` `three3d` `blueprint` `halftone` `dotmatrix`
`space` `chalkboard` `pixel` `woodcut` `stainedglass` `origami` `noir` `realistic`, plus twelve named
palettes (`//@palette ocean`). Scenes paint through the style's own brush, so `--style neon` re-skins a whole video.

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

A narrative arc that adapts to the scene count (hook → curiosity → explanation → turn → payoff → closer) drives pacing, intensity, sound density and music mood.

</td>
<td valign="top">

### 🔬 QA you can look at

`reely check` draws a contact sheet and checks layout, overflow, contrast and determinism. `reely qa` then measures every frame of the mp4 and its loudness.

</td>
</tr>
<tr>
<td valign="top">

### 🧱 Videos as data

A scene is a title, a sentence and a **block** (`comparison` `flow` `graph` `cutaway`…). Scenes last as long as their sentence; events are anchored to spoken words (`at: '@molecules'`).

</td>
<td valign="top">

### 🐧 Realistic shots

`shot: 'penguin on snow at dawn, snow falling, slow push-in'` — a lit 3D shot through a lens: soft shadows, light in haze, depth of field, motion blur, fur, grain.

</td>
<td valign="top">

### ⚡ Fast to iterate

`reely preview` shows one frame in seconds. `reely render` fingerprints every scene and re-renders only the ones that changed.

</td>
</tr>
</table>

## Quick start

```sh
git clone https://github.com/office212/reely.git
cd reely
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt        # Playwright + Pillow + NumPy
playwright install chromium            # or use any installed Chrome via --chrome
```

```sh
./reely build   videos/seed.scene.js       # → out/seed/index.html        self-contained, offline player
./reely preview videos/seed.scene.js       # → out/seed/preview.png       one test frame, in a second or a few
./reely check   videos/seed.scene.js       # → out/seed/sheet.latest.png  QA: stills, layout, errors, determinism
./reely render  videos/seed.scene.js       # → out/seed/seed.mp4          build + capture + audio + mux
./reely qa      videos/seed.scene.js       # → out/seed/qa.latest.json    every frame and the loudness of the mp4
python styles.py                           # → out/styles.png             contact sheet + soundness check, all 18 styles
```

`reely` is one front door: `build`, `check`, `render` and `qa` hand over to `build.py`, `sheet.py`, `record.py`
and `qa.py`, which also run on their own (the option tables below are theirs). `./reely --help` lists the rest:
`new`, `script`, `narrate`, `dev`, `real`, `catalog`.

**Requirements:** Python 3.9+, a Chromium, and `ffmpeg` on the `PATH`. Node is optional; when present,
`build.py` uses it for deeper structural checks. `build.py` alone needs nothing but Python. Use a
virtual environment: most current Linux systems mark the system Python as externally managed (PEP 668)
and a plain `pip install` stops there.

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

Every option of every script is listed in **[docs/commands.md](docs/commands.md)**; `./reely <command> --help` prints the same.

## The authoring layer: videos from blocks

A video no longer has to be hand-written canvas code. Each scene is a title, a narration sentence and a **block**
(`comparison`, `cutaway`, `flow`, `counter`, `timeline`, `zoom`, `graph`, `figure`) drawn through the active style,
with **library objects** (sun, tree, phone, globe, drop…) that take on the style's look. Scenes last as long as
their sentence, events are anchored to spoken words (`at: '@molecules'`), and `reely check` verifies the layout.

`./reely new ice --topic "Why does ice float?"` scaffolds such a video from the director's arc; `narrate`, `dev`,
`preview`, `check`, `render` and `qa` take it from there (see [Quick start](#quick-start)).

[`CLAUDE.md`](CLAUDE.md) is the reference: the scene format, the block and object catalogs, word anchors, the
narration manifest and the layout checks. `videos/sky.scene.js` and `videos/ice.scene.js` are built this way.
Everything below (the classic scene file, `build.py`, `sheet.py`, `record.py`) keeps working unchanged.

## The realistic render mode

`//@style realistic` turns a scene into a **shot**: a subject on a set, lit by a light rig, seen through a lens.
It is one more style, so titles, word-anchored captions, blocks and the CLI stay exactly as they are.

```js
//@style realistic
{
  bg: 'night',
  title: 'A fallen *star*',
  say: 'One night in the storm, something warm landed in the snow beside the chick.',
  shot: {
    subject: ['chick', { object: 'star', at: [0.4, 0.4] }],        // the hero, and a prop that gives light
    set: 'tundra', light: 'storm', particles: ['blizzard', 'snow'],
    camera: { move: 'push-in', size: 'medium', lens: 85, fstop: 2.8 },
    focus: [['@start', 'background'], ['@warm', 'subject']],      // a rack focus when the narrator says "warm"
  },
}
```

A simple shot fits in one sentence: `shot: 'penguin on snow at dawn, snow falling, slow push-in, close'`.
A word the shot does not know, or a focus anchor the narration never says, fails the build.

| | what a shot can name (`./reely real` prints all of it) |
|---|---|
| **Subjects** | `penguin` `chick` `bear` `bird` `fish` · `eye` `brain` `hand` `face` · `egg` (cracks and pips on cue) · `star` `orb` `sphere` `cube` `boulder` `iceberg` — each one breathes, blinks or looks around |
| **Sets** | `studio` `void` `snow` `tundra` `ice` `sand` `rock` `water` |
| **Light** | `day` `dawn` `golden` `overcast` `night` `aurora` `storm` `studio` `dramatic` `lab`, plus `haze` and a `gobo` (`blinds` `window` `leaves`) for visible shafts |
| **In the air** | `snow` `blizzard` `dust` `light` `mist` `rain` `embers` `spores` |
| **Camera** | `push-in` `pull-out` `drift` `orbit` `rise` `descend` `tilt-up` `static` `handheld`; framing `wide` → `macro`; lens, f-stop, focus tracks |
| **Look** | `natural` `teal-orange` `bleach` `warm` `cold` `mono` |

What is rendered: physically based materials with procedural detail, soft shadows, light scattered in haze, a
glowing subject that lights its surroundings, depth of field with bokeh, motion blur from several shutter samples,
shell fur and down, catchlights in the eyes, bloom, grade and film grain — every frame a pure function of time.
`./reely preview <file> --scene 3` shows one frame in about 7 s; `--quality draft` rehearses a record.

**Where it stops.** This is a lit 3D render, not photography and not a hand-animated film. Subjects are sculpted
from soft shapes in code: the eye, the brain and the chick hold up, the penguin and the bear read as careful
models, the face still looks like a bust. Fur is a stack of shells, not groomed strands, and nothing acts.
Without a GPU a full-quality frame costs about 2–4 s on a 4-core machine (three to four times that on a slow or shared
CPU), so the 84 s example took 77 minutes to record.
**[docs/realistic.md](docs/realistic.md)** has the whole guide: every shot key, how each effect is done, the
quality tiers with measured times, and how to sculpt a new subject.

## Make your first video

From a topic to a finished mp4 in five steps.

**1. Ask the director for a brief.** It lays out the arc for your format: what each scene has to
achieve, how many words of narration fit, and how the sound should move.

```sh
node director.js "Why do cats purr?" --scenes 5
```

```
| # | time   | beat                    | energy     | words | sound             | music  |
|---|--------|-------------------------|------------|-------|-------------------|--------|
| 1 | 0–8s   | Hook                    | ███████░░░ | ≤ 14  | 5 accents + rise  | —      |
| 2 | 8–16s  | Explanation · mechanism | █████░░░░░ | ≤ 15  | 4 accents         | —      |
| 3 | 16–24s | Surprise turn           | ██████████ | ≤ 13  | 6 accents + hit   | tense  |
| 4 | 24–32s | Emotional payoff        | █████████░ | ≤ 13  | 4 accents + bloom | wonder |
| 5 | 32–40s | Memorable closer        | ████░░░░░░ | ≤ 15  | 2 accents + resolve | calm |
```

**2. Write the scene file.** Copy the closest example from `videos/` (`sky.scene.js` is the
style-agnostic one) to `videos/cats.scene.js`, set the `//@` lines at the top, then write one title
and one `draw` function per scene. See [The scene file](#the-scene-file).

**3. Build and watch.** The build takes well under a second, so keep it in your edit loop.

```sh
python build.py videos/cats.scene.js       # → out/cats/index.html, open it in any browser
```

A mistake stops the build with a plain message and a non-zero exit code: an unknown `//@` key, a
colour that isn't hex, a font that isn't in `fonts/fonts.json`, a title count that doesn't match
`//@scenes`, a sound effect or pose that doesn't exist.

**4. Run the QA sheet.** One image shows four moments of every scene, what each frame cost to render,
any console errors, and whether the video is deterministic.

```sh
python sheet.py videos/cats.scene.js       # → out/cats/sheet.latest.png
```

**5. Record.**

```sh
python record.py videos/cats.scene.js      # → out/cats/cats.mp4
```

Try other looks without touching the scenes: `--style papercut`, `--palette ocean`, or both. Changed
one scene afterwards? `python record.py videos/cats.scene.js --scenes 3` re-renders only that one.

## Eighteen styles, one interface

| style | look | character | ground | renderer |
|---|---|---|---|---|
| `flat` | bold flat vector, candy colours, springy motion | Bobo | light | Canvas 2D |
| `watercolor` | wet washes and pencil on cold-pressed paper | Pip | light | Canvas 2D |
| `papercut` | layered cut paper with soft shadows | Piper | light | Canvas 2D |
| `neon` | synthwave: glowing tubes over a grid horizon | Volt | dark | Canvas 2D |
| `retro` | mid-century print: limited inks, halftone screens, misregistration | Dot | light | Canvas 2D |
| `glossy` | shiny moulded plastic with studio highlights | Jelly | light | Canvas 2D |
| `three3d` | real 3D stage: soft shadows, depth of field, bloom | Orbi | light | WebGL (Three.js) · GPU style |
| `blueprint` | white line work on blue paper: grid, hatching, dimension lines | Tee | dark | Canvas 2D |
| `halftone` | vintage comic print: Ben-Day dots, heavy ink outlines | Zap | light | Canvas 2D |
| `dotmatrix` | glowing dots on near-black: point-cloud head, depth maps, callouts, serif titles | Iris | dark | Canvas 2D |
| `space` | cinematic space: a Three.js Earth with city lights, sun flare, atmosphere, field lines | Nova | dark | WebGL (Three.js) · GPU style |
| `chalkboard` | chalk on a dark slate in a wooden frame | Dusty | dark | Canvas 2D |
| `pixel` | pixel art on a 90 × 160 grid, dithered skies | Bit | light | Canvas 2D |
| `woodcut` | relief print: black key block, gouge lines, earthy colour blocks | Burl | light | Canvas 2D |
| `stainedglass` | leaded glass panes under a pointed arch, daylight moving across | Lumen | dark | Canvas 2D |
| `origami` | folded paper: creased facets, two-tone folds, floating shadows | Ori | light | Canvas 2D |
| `noir` | black-and-white film with one red accent: blinds, skyline, grain | Sam | dark | Canvas 2D |
| `realistic` | lit 3D shots through a lens: soft shadows, light in haze, depth of field, motion blur, fur, grain | the shot's subject | dark | WebGL (Three.js) · GPU style |

Every style brings its own mascot, and every mascot understands the same seven poses, so
`actor: { pose: [[0, 'idle'], [2, 'wave']] }` works whichever style draws it. `realistic` has no mascot:
the subject of the shot is the character (see [The realistic render mode](#the-realistic-render-mode)).
`space`, `three3d` and `realistic` are GPU styles: on a CPU they use a cheaper tier for previews and say so (see
[The 3D tiers](#the-3d-tiers)). `dotmatrix` adds four drawing helpers of its own for scenes written
for it: `head`, `projector`, `depthMap` and `callout`. The look, mascot name and topic keywords of
each style live in `styles/styles.json`.

### Twelve palettes

A style decides *how* things are drawn; a palette decides *in which colours*. Any style takes any
palette, and without one nothing changes: every style uses its own colours, pixel for pixel as before.

<a href="https://office212.github.io/reely/palettes.png"><img src="docs/palettes.png" alt="The flat style in its own colours and in each of the twelve named palettes" width="100%"></a>

<p align="center"><sub><code>python styles.py --style flat --palettes all</code>: one style, its own colours first, then the twelve palettes.</sub></p>

| palette | colours | | palette | colours |
|---|---|---|---|---|
| `sunset` | coral, peach and gold over plum | | `mono` | greys with a single red |
| `ocean` | deep and shallow blues, a coral accent | | `vintage` | faded poster inks: rust, petrol, mustard |
| `forest` | moss, fern and bark with warm amber | | `electric` | hot pink, cyan and acid yellow |
| `candy` | bubblegum pink, sky blue, lemon, grape | | `berry` | raspberry, plum and peach |
| `desert` | terracotta, sand and sage | | `citrus` | orange, lime and lemon with slate |
| `aurora` | violet and emerald with a lime glow | | `arctic` | ice blues with one warm light |

A palette is five things: `paper`, `ink`, `accent` and a list of six `colors` (see `palettes.json`).
Set it in the scene file or on the command line:

```js
//@palette ocean                         a named palette
//@palette ocean accent=#ff0066          …with single values replaced
//@palette paper=#fff8ec ink=#1d1b2f accent=#e4572e colors=#e4572e,#3d7d86,#e3a72f,#6a8d73,#354f60,#b56576
```

```sh
python build.py videos/sky.scene.js --style origami --palette aurora
python build.py videos/sky.scene.js --palette none          # ignore the file's //@palette
```

To add a palette, add an entry to `palettes.json`; it is available to every style at once.

### A different style for every video

For a series, `styles.py --assign` reads a text file with one video title per line (lines starting
with `#` are skipped) and hands each title its own style:

```sh
python styles.py --assign titles.txt --with-palettes
```

- **First by topic.** Each style lists topic keywords in `styles/styles.json` (`space`: earth, moon,
  orbit, gravity…; `chalkboard`: math, numbers, physics…; `noir`: mystery, sleep, memory, brain…).
  A title whose words match gets that style. Plurals are folded, so *leaves* matches *leaf*.
- **Then spread evenly.** Titles with no match are spread over the remaining 2D styles. A GPU style
  is only ever given on a topic match.
- **Never twice.** With more titles than styles it stops with an error rather than repeating one.
- `--with-palettes` also suggests a palette per video, cycling through `palettes.json`.

### Writing a new style

Add `styles/<name>.js` that calls `Reel.style({...})` with the contract below, then add its entry to
`styles/styles.json`. A style that lists `requires: ['kit']` gets `styles/_kit.js` inlined ahead of it:
shared brushes, textures and a mascot builder that the ten newest styles are built on.

| kit | what it gives a style |
|---|---|
| **colour** | `K.palette(own)` (the video's `//@palette` if it has one, else the style's own) · `K.mood(S, P)` · `K.gray` `K.duo` `K.lift` `K.sink` `K.tint` `K.snap` |
| **geometry** | `K.wobble` (hand-drawn outlines) · `K.along` (points along a path) · `K.box` · `K.path` · `K.line` · `K.ticks` |
| **brushes** | `K.brushes(impl)` builds the `paint.fill / stroke / dot` trio from one implementation |
| **texture** | `K.tile` · `K.pattern` · `K.patFill` · `K.lines` · `K.dots` · `K.speckle` · `K.wash` · `K.vignette` · `K.grain` · `K.plate` |
| **character** | `K.BODIES` and `K.mascot(spec)`: builds a style's mascot from a short description |

Everything in the kit is a pure function of its arguments, so a style built on it stays frame-exact.
Check a new style the way the others are checked:

```sh
python styles.py --styles <name>            # builds it, renders it twice, compares pixels, reports errors
```

Every style implements the same contract, including its own character, brush, title treatment,
transition and sound palette:

```js
Reel.style({
  id, palette, fonts: { display, body },
  background(ctx, scene, t), texture(ctx, t), decorate(ctx, scene, t),
  character: { draw(ctx, pose, t), poses },
  titleStyle, transition, sfxPalette,
  paint: { fill(ctx, pts, o), stroke(ctx, pts, o), dot(ctx, x, y, r, o) },
  // optional: init(), resize(w, h), blank(ctx), contrast(scene), captionStyle, requires: ['three', 'kit'], gpu: true
});
```

## The scene file

```js
//@title How Does a Seed Know Which Way Is Up?
//@bg #f3ecdd                      page background
//@ui #2b3050                      progress bar / button colour
//@style watercolor                styles/<name>.js
//@scenes 10                       optional — number of scenes, 3–40 (default 10)
//@sceneDuration 8                 optional — seconds per scene, decimal or a/b (default 8)
//@palette ocean                   optional — a named palette from palettes.json
//@fonts default                   or: display=Rubik body=Rubik   (families from fonts/fonts.json)
//@music mood=wonder key=D tempo=90 arp=on sub=on
//@seed 11                         optional — changes every seeded choice
//@narration voice.mp3             optional — embedded, level-matched, drives the duck

Reel.video({
  titles: [ /* one per scene */ 'Words with *emphasis*', { text: 'Or an object', size: 124, at: 0.8 } ],
  scenes: [ /* one per scene */ {
      bg: 'day',                                   // day | warm | cool | night | soft | vivid, or { mood, …overrides }
      actor: { pose: [[0, 'idle'], [2, 'wave']], x: 300, y: 1400, scale: 1, from: 'left' },   // optional, style-agnostic
      transition: { type: 'iris', duration: 1.1 }, // optional per-scene override
      setup(S) { /* once: timelines, physics, data */ return state; },
      draw(ctx, S, state) { /* pure function of S.t */ },
  } ],
  sfx: [{ t: 9.2, fx: 'pop', pitch: 1.1, gain: 0.8, pan: -0.5 },       // absolute seconds…
        { scene: 3, t: 1.2, fx: 'chime' }],                            // …or seconds into a scene. Omit sfx to let the director score it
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

### Meta keys

The `//@key value` lines in the leading comment block configure the whole video. `build.py` validates
every one; an unknown key or a bad value stops the build. Keys are matched case-insensitively.

| key | required | value |
|---|---|---|
| `//@title` | yes | the video title |
| `//@bg` | yes | page background behind the stage, hex (`#f3ecdd` or `#fff`) |
| `//@ui` | yes | progress bar and button colour, hex |
| `//@style` | yes | a style name: the file `styles/<name>.js` |
| `//@fonts` | yes | `default` for the style's own fonts, or `display=Rubik body=Rubik` |
| `//@music` | yes | `key=value` pairs, see below |
| `//@scenes` | | number of scenes, a whole number from 3 to 40 (default 10) |
| `//@sceneDuration` | | seconds per scene, 1.5 to 60, as a number or an exact fraction like `70/9` (default 8) |
| `//@durations` | | one length per scene instead, for a video without narration: `2.75, 4, 1.5, 3.5` (each 1.5 to 60 s; numbers or fractions) |
| `//@palette` | | a named palette, a name plus overrides, or full `key=value` pairs |
| `//@seed` | | a number; changes every seeded choice in the video |
| `//@narration` | | a narration manifest `<name>.narration.json` written by `reely narrate` (audio + word timings: per-scene durations, captions and word anchors — see CLAUDE.md), or simply an audio file next to the scene file (`.mp3` `.wav` `.m4a` `.ogg` `.webm` `.flac`); it is embedded in the page, level-matched, and drives the ducking |
| `//@sfx` | | `off` stops the director from scoring sound effects automatically |
| `//@loop` | | `on` or `off`: restart when the video ends |
| `//@autoplay` | | `on` or `off`: start playing on load (default on) |
| `//@outro` | | length of the fade at the very end, in seconds (default 0.45) |
| `//@loudness` | | the loudness the mix is mastered to, −24 to −9 LUFS (default −16); `reely qa` checks against it |
| `//@texture` | | `static`, `live` or `off`: the style's texture held still, moving, or not drawn (default: the style's own — `retro` static, the others live) |
| `//@deliver` | | `whatsapp` (16 MB), `tiktok`, `reels`, `shorts` (picture capped at 12 Mbit/s) or `<N>MB`: the size budget `reely check` and `reely qa` hold the video against |
| `//@beats` | | the beat grid of a `//@music file=` track: `<name>.beats.json`, written by `reely beats` (the build refuses it when the track changed), or a grid you declare, `tempo=128 offset=0.05 meter=4`. The generative score needs none |

**`//@music` options**

| option | value |
|---|---|
| `mood` | `dreamy` `playful` `tense` `wonder` `calm` |
| `file` | a music file next to the scene file (`file=track.mp3`): mixed in place of the generative score, level-matched, looped if short and ducked under the narration |
| `key` | a note name: `C` `C#` `Db` `D` … `B` |
| `scale` | `major` `minor` `dorian` `lydian` `mixolydian` `phrygian` `harmonic` |
| `tempo` | 40 to 200 bpm |
| `arp` · `sub` | `on` or `off`: the arpeggio and the sub bass |
| `lock` | `on` (default) nudges the tempo so every scene is a whole number of bars and every cut lands on a bar line; `off` keeps the tempo exactly as written |
| `level` · `progression` | music level and chord progression overrides |

The total length is simply scenes × duration: `//@scenes 9` with `//@sceneDuration 70/9` is exactly
70.00 s, and the fraction is kept exact so the last frame lands where it should. A scene file that
reads its timing from the engine (`R.SCENE_DUR`) can be re-timed by changing only those two lines.

<details>
<summary><b>Fonts: 29 bundled families</b></summary>

<br>

Every font is a `woff2` file in `fonts/`, listed in `fonts/fonts.json`, licensed under SIL OFL (each
licence is in `fonts/licenses/`) and base64-embedded into the page at build time, which is why the
player works offline. Only the families a video actually uses are embedded.

| | families |
|---|---|
| **Hand-drawn** | Caveat Brush · Amatic SC · Playpen Sans · Architects Daughter · Patrick Hand · Fredericka the Great |
| **Rounded and friendly** | Nunito · Fredoka · Baloo 2 · Varela Round · Comic Neue · Rubik |
| **Display** | Bebas Neue · Bangers · Alfa Slab One · Abril Fatface · Josefin Sans |
| **Serif** | DM Serif Display · Playfair Display · Cormorant Garamond · IM Fell English · Cinzel · Cinzel Decorative |
| **Tech and pixel** | Orbitron · Space Grotesk · JetBrains Mono · Pixelify Sans · Silkscreen · Special Elite |

Use any of them with `//@fonts display=Bangers body=Nunito`. Fredoka, Rubik, Amatic SC and
Varela Round also ship a Hebrew subset. To add a family, drop its `woff2` files into `fonts/` and add an entry to `fonts.json`.

</details>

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

## The director

`director.js` turns a topic and a format into a plan, so a video feels directed rather than assembled.
Every beat carries its time window, an emotional intensity, a suggested number of sound accents, a
music mood shift and stinger, title and transition pacing, a narration word budget (2.5 words per
second) and a one-line brief of what the scene has to achieve. The engine reads the plan for pacing;
the sound engine reads it for mood, filter brightness, arpeggio density and automatic sound design.

The ten-scene arc is the reference:

| # | beat | energy | what it has to do |
|---|---|---|---|
| 1 | **Hook** | ███████░░░ | the question or image that is impossible to scroll past; motion inside the first second |
| 2 | **Curiosity build** | █████░░░░░ | widen the gap: promise an answer, don't give it yet |
| 3 | **Explanation · set-up** | ████░░░░░░ | the first plain fact, with nothing else competing for the eye |
| 4 | **Explanation · mechanism** | █████░░░░░ | how it works, one moving part at a time |
| 5 | **Explanation · proof** | ██████░░░░ | show it happening: a demonstration the viewer can see |
| 6 | **Explanation · consequence** | ███████░░░ | the pieces click together; energy climbs toward the turn |
| 7 | **Surprise turn** | ██████████ | break the pattern: palette, sound and pace change at once (music turns `tense`, stinger `hit`) |
| 8 | **Reframe** | ██████░░░░ | resolve the surprise into a deeper understanding |
| 9 | **Emotional payoff** | █████████░ | zoom out: why it matters (music turns `wonder`, stinger `bloom`) |
| 10 | **Memorable closer** | ████░░░░░░ | one line worth repeating, then stillness (music turns `calm`, stinger `resolve`) |

Other scene counts keep the roles a story cannot lose and stretch or shrink the explanation:

| scenes | arc |
|---|---|
| 3 | hook · mechanism · closer |
| 4 | hook · mechanism · payoff · closer |
| 5 | hook · mechanism · turn · payoff · closer |
| 6–8 | hook · curiosity · 1–3 explanation beats · turn · payoff · closer |
| 9 | hook · curiosity · 3 explanation beats · turn · reframe · payoff · closer |
| 10 | the full arc above |
| 11+ | the explanation grows: first an *example* beat, then *detail* beats, one level deeper each |

However long the explanation is, its energy climbs along the same curve toward the turn. Anything the
director decides can be overridden per scene in the scene file (`beats`, `music.scenes`,
`music.stingers`, or an explicit `sfx` list).

```sh
node director.js "Why do cats purr?" --scenes 9 --scene-duration 70/9     # prints the brief as Markdown
```

```js
Reel.director.plan(topic, overrides)        // the same plan, in the browser
```

## The example videos

| file | video | format | style | shows |
|---|---|---|---|---|
| `videos/seed.scene.js` | How Does a Seed Know Which Way Is Up? | 10 × 8 s = 80 s | `watercolor` | the proof video and the [live demo](https://office212.github.io/reely/demo/) |
| `videos/sky.scene.js` | Why is the sky blue? | 10 scenes, narration-timed ≈ 76 s | any | built with blocks only; style-agnostic: the file `styles.py` renders in all 18 styles |
| `videos/ice.scene.js` | Why Does Ice Float? | 10 scenes, narration-timed ≈ 73 s | `flat` + `arctic` | built with blocks only, narrated, every event anchored to a word |
| `videos/leaves.scene.js` | Why Do Leaves Change Colour? | 9 × 70/9 s = 70 s | `papercut` | a fractional scene length; timing read from the engine |
| `videos/salt.scene.js` | Why Is the Ocean Salty? | 12 × 7.5 s = 90 s | `flat` | a long format, sound scored entirely by the director |
| `videos/faceid.scene.js` | How Does a Phone See Your Face in the Dark? | 5 × 8 s = 40 s | `dotmatrix` | a short format written for one style's own helpers |
| `videos/penguin.scene.js` | How Do Penguins Survive the Cold? | 10 scenes, narration-timed ≈ 84 s | `realistic` | the realistic render mode: shots, a huddle of eight subjects, rack focus on words, blocks over shots |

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

## Recording

`record.py` takes a scene file (it builds first) or a built page and produces the mp4:

1. **The format comes from the page:** N scenes of S seconds. Frame *k* of the video is the picture at
   exactly *k* / fps seconds.
2. **Capture.** Headless Chromium opens the page in capture mode and calls `window.seek(k / fps)` for
   every frame. Because the player is a pure function of time, several browsers capture different
   scenes in parallel and still match a single-pass render bit for bit.
3. **Encode.** Each scene becomes its own H.264 segment (libx264, High profile, yuv420p, BT.709),
   written under a temporary name and renamed only when ffmpeg exits cleanly, so a stopped run never
   leaves a bad file.
4. **Sound.** The page renders its own soundtrack through an `OfflineAudioContext` (the same timeline
   as playback), normalised to −16 LUFS with a −1 dBTP true-peak limit.
5. **Assemble.** Segments are joined with the concat demuxer and the audio is muxed as AAC, both
   without re-encoding the video. The result is verified with `ffprobe`.

| capture mode | how | when |
|---|---|---|
| `--capture raw` (default) | lossless canvas pixels piped straight to the encoder, no image files | always, unless you need the frames |
| `--capture png` | lossless screenshots on disk | to inspect or keep frames (`--keep-frames`) |
| `--capture jpeg` / `--jpeg` | q92 screenshots | smaller frames on disk, slightly lossy |

`--workers` defaults to one browser per CPU the process may really use (the affinity mask, capped by
a container's CPU quota); scenes are handed out longest first so the browsers finish together. A WebGL
style on a software renderer is the exception: its rasteriser already uses every core from one browser,
so it gets two.

### Only what changed is rendered

Every scene has a fingerprint, so a second `record.py` run renders only the scenes that changed and reuses the
other segments (`--no-cache` renders everything). Each run ends with the render time of every scene and writes it
to `out/<name>/render.latest.json`. Details: [docs/recording-and-qa.md](docs/recording-and-qa.md).

### Long records

Segments are kept between runs, which makes a long record safe to interrupt and cheap to repeat:

```sh
python record.py videos/salt.scene.js --scenes 1-6     # record a long video in chunks…
python record.py videos/salt.scene.js --scenes 7-12    # …the finished segments are reused
python record.py videos/salt.scene.js --resume         # after an interruption: only what is missing
python record.py videos/salt.scene.js --scenes 4,7     # after an edit: only what changed
```

`--scenes` and `--resume` cannot be combined. While it runs, `record.py` prints frames per second and
the time left. When it estimates more than 20 minutes it tells you to run detached, so a closed or
timed-out shell doesn't take the record with it:

```sh
setsid nohup python record.py videos/salt.scene.js > record.log 2>&1 &
tail -f record.log                                      # the log is written line by line
```

### The 3D tiers

`realistic` has four tiers and records at `full` by default — see [docs/realistic.md](docs/realistic.md#quality-tiers-and-speed).
`--quality` is the same option as `--stage3d`.

`three3d` and `space` render through Three.js and come in two tiers:

| tier | what it is | chosen when |
|---|---|---|
| **full** | full resolution, multisampled | the browser has a real GPU (`--gpu`) |
| **draft** | the 3D stage at half resolution, no multisampling; several times faster | the browser is on a software renderer (the default, deterministic path) |

`--stage3d auto` (the default) picks by renderer and prints which one it chose; `--stage3d full` or
`draft` forces one. Full quality on the CPU renderer works, but expect seconds per frame. Titles,
captions and transitions are 2D and stay sharp in both tiers.

## How it works

| file | role |
|---|---|
| `engine.js` | deterministic player, utility belt, typography, transitions, timeline, physics |
| `audio.js` | master clock, scheduler, effect library, generative music, narration bus, loudness |
| `director.js` | narrative arc for any scene count: intensity, sound density, music moods, pacing |
| `styles/*.js` | the eighteen style modules (`_kit.js` is the shared kit for the ten newest) |
| `styles/realistic.js` · `styles/_models.js` | the realistic render mode: renderer, light rigs, lens, particles · the sculpting kit and the subjects |
| `blocks.js` · `objects.js` | the block catalog (comparison, flow, graph…) and the icon library every style draws in its own look |
| `palettes.json` | twelve named palettes; every style takes any palette |
| `videos/seed.scene.js` | the proof video (watercolor, 10 × 8 s) |
| `videos/leaves.scene.js` | 9 scenes × 70/9 s = 70 s (papercut) |
| `videos/salt.scene.js` | 12 scenes × 7.5 s = 90 s (flat), scored by the director |
| `videos/faceid.scene.js` | 5 scenes × 8 s = 40 s, written for `dotmatrix` |
| `videos/sky.scene.js` | a style-agnostic video: `python build.py videos/sky.scene.js --style neon` |
| `fonts/` | woff2 files + `fonts.json` manifest (all SIL OFL, licences included) |
| `vendor/three.min.js` | Three.js r187 as one classic script (MIT), inlined only for the 3D styles |
| `videos/ice.scene.js` · `penguin.scene.js` | block-built, narration-timed videos; `penguin` is the realistic example |
| `reely.py` | the command line: `new` `script` `narrate` `dev` `preview` `check` `render` `qa` `real` `catalog` `build` |
| `build.py` · `record.py` · `sheet.py` · `qa.py` · `styles.py` | bundle · render to mp4 (scene cache) · QA sheet + layout · QA of the recorded file · style contact sheet |
| `docs/` | the GitHub Pages site and the built demo; `realistic.md`, `recording-and-qa.md`, `realism-audit.md` |
| `CLAUDE.md` | the working notes for agents: scene format, block / object / realistic catalogs, word anchors, layout QA |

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

**Canvas 2D for fifteen styles, WebGL for two.** 2D gives exact text, blend modes that map onto print and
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

**Recording is per scene.** `record.py` captures each scene's frames (192 at 24 fps for an 8 s scene),
encodes them to their own H.264 segment (temporary name, renamed on success), joins segments with the
concat demuxer and muxes audio without re-encoding video. Frames go from the canvas straight to
ffmpeg (`--capture raw`, the default); `--capture png` screenshots to disk instead. Scenes are captured
by several browsers in parallel, `--scenes 4,7` re-renders only what changed, and `--resume` renders
only what is missing after an interruption.

**The GPU is switched off on purpose.** `sheet.py` and `record.py` start Chromium with Canvas 2D
rasterised by Skia on the CPU and WebGL by the browser's built-in SwiftShader. No GPU, driver or
system GL is in the loop, so the same browser draws the same pixels on every run (two full recordings
of the proof matched on all 1920 frames). Between operating systems the browser's own text rasteriser
can still differ in sub-pixel anti-aliasing. Timings from this path are CPU timings; `--gpu` measures
or records on a real GPU instead, which is strongly recommended for `three3d` and `space`. Both scripts print the
renderer that actually drew the frames.

</details>

### The QA sheet

<a href="https://office212.github.io/reely/sheet.png"><img src="docs/sheet.png" alt="QA contact sheet for the proof video: 30 stills with per-frame render timings" width="100%"></a>

<p align="center"><sub><code>sheet.py</code> output for the proof video: four stills per scene (mid-transition, title animating, early, late), render time per frame (green is within the 16 ms budget), and the format, timings and determinism verdict in the header.</sub></p>

How to read it:

- **Each row is two scenes.** The label under a still is its timestamp, its scene, and the warm render time.
- **Green or red** is the 16 ms budget for 60 fps live playback. Red does not affect a recording, which
  takes as long as each frame needs; it tells you where the live player will lower its resolution.
- **The first still of a scene is usually the slowest:** two scenes are on screen during a transition.
- **`deterministic: yes`** means the frames were visited again in a different order and every pixel
  hash matched. A scene that reads a clock or an unseeded random number is caught here, not in the
  final render.
- The sheet is written as `sheet.latest.png`, so a shipped `sheet.png` is never overwritten.

### Automatic QA: `reely qa`

`./reely qa videos/ice.scene.js` runs the page checks above and then measures the recorded mp4: every frame (black,
flat, blown out, a brightness jump inside a scene, a frozen picture) and the loudness (−16 ± 1 LUFS, true peak).
Findings name the scene and the time; exit code 1 on any error. Details: [docs/recording-and-qa.md](docs/recording-and-qa.md).

## Status

Last verified 2026-12-01 on Linux, Chromium, 4 CPU cores, no GPU: every video builds, `styles.py` is green on all
18 styles, the layout QA passes on the block-built videos, and all seven example videos were recorded and pass
`reely qa`. Numbers marked *2-CPU* are the author's earlier measurements on a smaller box.

**Working**

- ✅ **Build:** under a second, byte-identical output; a broken scene file fails with every problem listed
- ✅ **Determinism:** identical pixels whatever the seek order, checked by `reely check` and `styles.py` for every style — including the realistic mode with fur, particles and haze
- ✅ **Videos as data:** eight blocks, 33 library objects, scenes timed by their narration, events anchored to words; a missing word fails the build
- ✅ **Layout QA:** fit, overflow, overlaps, contrast and the app-covered strips, measured on rendered frames
- ✅ **Realistic render mode:** 15 subjects, 8 sets, 10 light rigs, 8 kinds of particles, 9 camera moves; depth of field with rack focus on a word, volumetric light, motion blur, shell fur, catchlights
- ✅ **Preview:** one frame in ≈ 1 s (2D) or ≈ 7.5 s (realistic)
- ✅ **Recording:** only changed scenes are rendered (ice after a one-scene edit: 33 s instead of 74 s); one browser per core; render time per scene; seed (80 s) in 1 min 43 s *2-CPU*
- ✅ **Automatic QA of the file:** black, flat, blown-out and jumping frames, frozen pictures, loudness and true peak
- ✅ **Sound:** synthesised effects and music, narration ducking, mastered to −16 LUFS (−16.0 to −16.2 measured on all seven videos)
- ✅ **Format and palettes:** any scene count and length; twelve named palettes, every style takes any of them

**Not there yet**

- 🐧 **Realistic is a render look, not photography or character animation.** Sculpted subjects, shell fur, no acting; the face reads as a bust. [docs/realistic.md](docs/realistic.md) compares it plainly with a reference clip.
- 🐢 **Realistic is slow without a GPU:** 2–6 s per frame at full quality, 77 minutes for the 84 s example. `--gpu` is implemented for all three 3D styles and still untested on real GPU hardware.
- 🗣️ **The penguin example has no voice:** its word timings are estimated (`reely narrate --estimate`); record a narration to replace them.
- 🎨 **More styles are planned.** Eighteen cover eighteen videos with no repeat (fifteen without the GPU styles); the goal is fifty.
- 📉 **Live 60 fps at full 1080×1920 is not reached on a CPU.** The adaptive governor keeps playback usable by lowering the resolution; recording is unaffected.

## Troubleshooting

| symptom | cause and fix |
|---|---|
| `pip install` stops with *externally-managed-environment* | the system Python is protected (PEP 668): use the virtual environment from [Quick start](#quick-start) |
| `BUILD FAILED` with a list | every problem is listed at once: fix the named `//@` key, colour, font, sound effect or pose and rebuild |
| *node not found — structural validation skipped* | not an error: meta, fonts and files were still checked. Install Node for the deeper check of titles, scenes, effects and poses |
| the browser can't be found | run `playwright install chromium`, or point `--chrome` at any installed Chrome or Chromium |
| `ffmpeg` not found | `record.py` needs `ffmpeg` (and `ffprobe`) on the `PATH`; `build.py`, `sheet.py` and `styles.py` do not |
| a record was interrupted | nothing is lost: run the same command with `--resume` |
| the record is very slow | check the first lines of output for the worker count and renderer; a GPU style on CPU should say *draft*. Record in `--scenes` chunks, detached |
| *recording in draft quality* | a GPU style on a software renderer: add `--gpu` on a machine with a GPU, or `--stage3d full` to force full quality on the CPU |
| a realistic record takes an hour | expected on a CPU: rehearse with `--quality draft`, look at single frames with `reely preview`, and rely on the scene cache — only edited scenes are rendered again |
| `BUILD FAILED` … *shot: did not understand* | a shot sentence uses a word that is not in the realistic catalog: run `./reely real`, or write the shot as an object |
| `reely qa` reports *black*, *flat* or *jump* frames | open `out/<name>/qa.broken.png`: it shows those frames; the report names the scene and the time |
| `deterministic: no` on the sheet | a scene uses `Math.random()`, `Date.now()` or state kept between frames: use `S.rng(name)` and make `draw` a function of `S.t` only |
| no sound in the player | browsers block audio until the first click or key press; press <kbd>M</kbd> or tap the stage |
| playback looks soft | the adaptive governor lowered the resolution to hold the frame rate; pause to see the full-resolution frame, or set `Reel.config.adaptive = false` |
| pixels differ between two machines | expected across operating systems (text anti-aliasing) and with `--gpu`; on one machine with the default CPU path they are identical |

## Publishing the demo

The site is served by GitHub Pages from `/docs` on `main`, and every push to `main` rebuilds it.
The demo at `/demo/` is a static copy of the built player, so after changing the player or a scene file:

```sh
python build.py videos/seed.scene.js
cp out/seed/index.html docs/demo/index.html
git add -A && git commit -m "Rebuild demo" && git push
```

Build outputs (`out/`, `*.mp4`, `*.log`) are gitignored and never committed.

The landing page (`docs/index.html`) has a style and palette explorer that reads its frames from
`docs/img/`: one three-frame strip per style and per palette, cut from `styles.py` sheets rendered
with `--thumb 432 --cols 4`. After adding a style or a palette, re-render those sheets, cut the new
strip, and add its entry to the `STYLES` or `PALETTES` list at the bottom of the page.

## License

[MIT](LICENSE). Bundled components keep their own licences: the fonts in `fonts/` are all SIL OFL
(licences in `fonts/licenses/`), and Three.js in `vendor/` is MIT (`vendor/LICENSE-three.txt`).

<div align="center">
<br>
<sub>Built with Canvas 2D, Web Audio and a stubborn insistence that <code>render(t)</code> stays pure.</sub>
</div>
