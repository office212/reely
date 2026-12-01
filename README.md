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
![Styles](https://img.shields.io/badge/styles-17-e34f26?style=flat-square&logo=html5&logoColor=white)
![Three.js](https://img.shields.io/badge/three.js-r187-000000?style=flat-square&logo=threedotjs&logoColor=white)
![Web Audio](https://img.shields.io/badge/web_audio-−16_LUFS-8a5cf6?style=flat-square)
![Runtime dependencies](https://img.shields.io/badge/player-zero_dependencies,_offline-2ea44f?style=flat-square)

[Demo](#see-it) · [Quick start](#quick-start) · [First video](#make-your-first-video) · [Styles](#seventeen-styles-one-interface) · [Palettes](#twelve-palettes) · [Scene file](#the-scene-file) · [How it works](#how-it-works) · [Status](#status)

</div>

<details>
<summary><b>Full contents</b></summary>

<br>

- [See it](#see-it)
- [Why Reely](#why-reely)
- [Quick start](#quick-start) (install, the four commands, every command-line option)
- [Make your first video](#make-your-first-video) (from a topic to an mp4, step by step)
- [Seventeen styles, one interface](#seventeen-styles-one-interface)
  - [Twelve palettes](#twelve-palettes)
  - [A different style for every video](#a-different-style-for-every-video)
  - [Writing a new style](#writing-a-new-style)
- [The scene file](#the-scene-file) (meta keys, the scene context, vocabulary, fonts)
- [The director](#the-director) (how the arc adapts to the scene count)
- [The example videos](#the-example-videos)
- [The player](#the-player)
- [Recording](#recording) (capture modes, long records, the 3D tiers)
- [How it works](#how-it-works) (files and architecture decisions)
- [Status](#status)
- [Troubleshooting](#troubleshooting)
- [Publishing the demo](#publishing-the-demo)
- [License](#license)

</details>

<br>

> [!NOTE]
> **This is an early version, now with a flexible format and 17 styles.** Any number of scenes of any
> length, twelve named palettes, and much faster recording. Forty more styles are still to come, and
> the two GPU styles need a real GPU for final renders. See [Status](#status) for exactly what works
> and what doesn't yet.

## See it

<div align="center">

### [▶ Play the proof video in your browser](https://office212.github.io/reely/demo/)

*“How Does a Seed Know Which Way Is Up?”* · 80 seconds · watercolor · one HTML file, works offline

</div>

<br>

<a href="https://office212.github.io/reely/styles.png"><img src="docs/styles.png" alt="The same video rendered in all seventeen styles" width="100%"></a>

<p align="center"><sub><code>styles.py</code> output: the same three moments of <code>videos/sky.scene.js</code>, drawn by seventeen interchangeable style modules. Nothing in the scene file changes. Each tile shows the measured CPU render time per frame.</sub></p>

## Why Reely

<table>
<tr>
<td width="33%" valign="top">

### 🎬 One file in, one video out

A `*.scene.js` file holds everything: titles, scenes, captions, music settings. `build.py` turns it into a single offline `index.html`; `record.py` turns that into an mp4.

</td>
<td width="33%" valign="top">

### 🎨 Seventeen styles, one interface

`flat` `watercolor` `papercut` `neon` `retro` `glossy` `three3d` `blueprint` `halftone` `dotmatrix`
`space` `chalkboard` `pixel` `woodcut` `stainedglass` `origami` `noir`, plus twelve named palettes
(`//@palette ocean`). Scenes paint through the style's own brush, so `--style neon` re-skins a whole video.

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

`sheet.py` renders a contact sheet with stills, per-frame timings, console errors and a determinism re-check.

</td>
</tr>
</table>

## Quick start

```sh
git clone https://github.com/office212/reely.git
cd reely
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt        # Playwright + Pillow
playwright install chromium            # or use any installed Chrome via --chrome
```

```sh
python build.py  videos/seed.scene.js      # → out/seed/index.html        self-contained, offline player
python sheet.py  out/seed/index.html       # → out/seed/sheet.latest.png QA: stills, timings, errors, determinism
python record.py videos/seed.scene.js      # → out/seed/seed.mp4          build + capture + audio + mux
python styles.py                           # → out/styles.png             contact sheet + soundness check, all 17 styles
```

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

<details>
<summary><b>Command-line options</b></summary>

<br>

**`build.py <scene.js>`**

| option | effect |
|---|---|
| `--style NAME` | override `//@style` and render the same scenes in another style |
| `--palette NAME` | apply a named palette from `palettes.json`, `key=value` overrides, or `none` for the style's own colours |
| `--name NAME` | output folder name (default: the scene file name) |
| `--out DIR` | output root (default: `./out`) |
| `--no-validate` | skip the Node structural check |

**`record.py <scene.js | index.html>`**

| option | effect |
|---|---|
| `--scenes 3,7-8` | re-render only these scenes; other segments are reused |
| `--resume` | after an interruption, render only the missing segments |
| `--workers N` | parallel browsers (default: CPUs the process may use, max 4) |
| `--fps N` | frame rate (default 24) |
| `--crf N` · `--preset P` | H.264 quality (defaults: 18, `medium`) |
| `--capture raw` · `--capture png` · `--jpeg` | frames straight to ffmpeg (default, fastest) · screenshot to PNG · JPEG q92 |
| `--stage3d auto` · `full` · `draft` | 3D tier for the GPU styles (default `auto`: full quality on a GPU, half-resolution draft on a software renderer) |
| `--gpu` | render on the real GPU: much faster for the 3D styles, pixels may differ slightly between machines |
| `--no-audio` · `--keep-frames` | skip the soundtrack · keep every frame as an image file (implies `--capture png` unless JPEG is chosen) |
| `--style` · `--palette` · `--name` · `--out` · `--chrome` | style override · palette · folder name · output mp4 · browser binary |

**`sheet.py <index.html | scene.js>`** (a scene file is built first, like `record.py`)

| option | effect |
|---|---|
| `--times 1,2.5,9` · `--every N` | pick timestamps, or one frame every N seconds (default: four per scene: mid-transition, while the title animates, early, late) |
| `--cols N` · `--thumb PX` | sheet layout (defaults: 8 columns for the default set, so two scenes per row, else 6; 270 px thumbnails) |
| `--bench N` | warm frames timed per timestamp (default 6) |
| `--no-live` | skip the half-resolution timings (where the live player's governor settles) |
| `--full DIR` | also save full-size PNG stills |
| `--strict` | exit 1 when any frame is over budget at full resolution |
| `--no-verify` | skip the determinism re-check |
| `--stage3d auto` · `full` · `draft` | 3D tier, as in `record.py` |
| `--style` · `--palette` | (scene file input) style and palette overrides |
| `--gpu` · `--chrome` · `--out` | time on the real GPU · browser binary · sheet path (default: `sheet.latest.png` next to the page) |

Exit code 1 on page errors or a determinism failure, and on budget overruns with `--strict`.

**`styles.py`**

| option | effect |
|---|---|
| `--styles a,b` | check only these styles (default: all 17) |
| `--palette NAME` | render every style in this palette (a name, or `key=value` pairs) |
| `--style NAME --palettes all` | one style in each palette (or a comma-separated list of palettes) → `out/palettes-<style>.png` |
| `--assign titles.txt` | one video title per line: print a different style for each; stops with an error instead of repeating one |
| `--with-palettes` | with `--assign`: also suggest a palette per video, cycling through `palettes.json` |
| `--scene FILE` | scene file to render (default: `videos/sky.scene.js`, which is style-agnostic) |
| `--times 3.2,21,52.5` | timestamps to render (those are the defaults) |
| `--cols N` · `--thumb PX` | sheet layout (defaults: 4 styles per row, 216 px thumbnails) |
| `--workers N` | parallel browsers (default 2) |
| `--gpu` · `--chrome` · `--out` | render on the real GPU · browser binary · sheet path (default: `out/styles.png`) |

Exit code 1 if any style fails to build, logs an error or is not deterministic.

**`node director.js "your topic" --scenes 12 --scene-duration 7.5`** prints the brief for a new video, with the arc for that many scenes.

</details>

## The authoring layer: videos from blocks

A video no longer has to be hand-written canvas code. Each scene is a title, a narration sentence and a **block**
(`comparison`, `cutaway`, `flow`, `counter`, `timeline`, `zoom`, `graph`, `figure`) drawn through the active style,
with **library objects** (sun, tree, phone, globe, drop…) that take on the style's look. Scenes last as long as
their sentence, events are anchored to spoken words (`at: '@molecules'`), and `reely check` verifies the layout.

```bash
./reely new ice --topic "Why does ice float?"   # scaffold videos/ice.scene.js from the director's arc
./reely narrate videos/ice.scene.js             # narration audio + word timings -> ice.narration.json
./reely dev videos/ice.scene.js                 # live preview: rebuilds and refreshes on save
./reely preview videos/ice.scene.js --scene 3   # one test frame as a PNG, in a few seconds
./reely check videos/ice.scene.js               # QA sheet + layout checks
./reely render videos/ice.scene.js              # out/ice/ice.mp4 (unchanged scenes are reused)
./reely qa videos/ice.scene.js                  # automatic QA: sheet, layout, broken frames, loudness
```

[`CLAUDE.md`](CLAUDE.md) is the reference: the scene format, the block and object catalogs, word anchors, the
narration manifest and the layout checks. `videos/sky.scene.js` and `videos/ice.scene.js` are built this way.
Everything below (the classic scene file, `build.py`, `sheet.py`, `record.py`) keeps working unchanged.

## The realistic render mode

`//@style realistic` turns a scene into a **shot**: a subject on a set, lit by a light rig, seen through a lens.
It is one more style, so everything else stays as it is — titles, word-anchored captions, blocks, the director,
the sound, the CLI — and the other seventeen styles are not touched.

```js
//@style realistic
{
  bg: 'cool',
  title: 'A coat of *feathers*',
  say: 'First, the coat. A penguin wears more feathers than almost any other bird, packed tight like roof tiles.',
  shot: 'penguin on snow at dawn, snow falling, slow push-in, close, rack focus on @feathers',
}
```

The same shot as an object, with everything it can carry:

```js
shot: {
  subject: 'penguin',                       // or { object: 'penguin', at: [x, z], scale, turn, spin, options } — or a list (a huddle)
  set: 'snow',                              // studio · void · snow · ice · sand · rock · water
  light: 'dawn',                            // day · dawn · golden · overcast · night · studio · dramatic · lab
  particles: 'snow',                        // snow · dust · light · mist · rain · embers · spores — one or several
  camera: { move: 'push-in', size: ['full', 'close'], lens: 85, fstop: 2.8, angle: 0, height: 'eye' },
  focus: [['@start', 'background'], ['@feathers', 'subject']],   // a rack focus when the narrator says "feathers"
  haze: 0.8, gobo: 'blinds',                // light you can see: haze, and blinds / window / leaves in front of the key
  look: 'teal-orange',                      // natural · teal-orange · bleach · warm · cold · mono
}
```

A scene may carry a `shot` *and* a `block`: the diagram is drawn over the shot, which is dimmed a little behind it.
A scene with only a block gets a quiet out-of-focus backdrop. `./reely real` prints every name; a name or a word
the shot does not know, or a focus anchor the narration never says, fails the build like any other anchor.

| what | how it is done |
|---|---|
| **Materials** | physically based (GGX; clear coat and sheen where a material needs them) with procedural surface detail from a 3D noise volume: bump, roughness and colour variation. A wrap + back-scatter term stands in for subsurface light in skin, snow and wax; snow glitters |
| **Light** | a shadow-casting key, a rim and sky fill, plus image-based reflections from the same procedural sky. Shadows are soft (wider under a low sun) |
| **Volumetric light** | the view ray is marched through height fog and tested against the key light's own depth map, so shafts appear wherever something — the subject, a `gobo` — stands in the light. `dust` particles are lit the same way and only show inside the beams |
| **Depth of field** | a real circle of confusion from focal length, f-stop and focus distance; highlights keep their weight (bokeh), a blurred foreground covers what is behind it, a blurred background never bleeds over a sharp subject. Out-of-focus particles grow into bokeh discs |
| **Motion blur** | every frame is the average of several moments inside a 180° shutter, each a sub-pixel apart — motion blur and anti-aliasing from the same samples |
| **Film** | bloom, halation, vignette, a trace of chromatic fringe, ACES tone mapping, a grade per light rig, and grain that follows the exposure |
| **Camera** | `push-in` `pull-out` `drift` `orbit` `rise` `descend` `tilt-up` `static` `handheld`: slow, across the whole scene, never quite stopping; the air always moves a little |
| **Subjects** | `eye` `brain` `hand` `face` `penguin` `bear` `fish` `bird` (+ `sphere` `cube` `boulder` `iceberg` `orb`), sculpted in code — see below. Each one is alive in a small way: it breathes, blinks, shifts its weight, looks around |

**What "realistic" means here, plainly.** The picture is a lit, lensed 3D render — closer to a stop-motion or
clay-render look than to photography. The subjects are sculpted from soft primitives in code, not scanned or
hand-modelled: the eye, the brain and the bird read well, the penguin and the bear read as a careful model, the
face is the weakest and looks like a mannequin bust. There are no hair or feather strands, no ray-traced
reflections and no fluid simulation. If a shot needs a photoreal animal, it needs a model file or footage; a
new subject is the place to add either.

### Quality tiers and speed

One browser on a software renderer already uses every core, so realistic frames are paid for in time, not in
parallelism. Measured on a 4-core machine without a GPU:

| tier | shading | shutter samples | a frame | for |
|---|---|---|---|---|
| `preview` | 50 % | 1 | ≈ 0.4 s | `reely preview` — one frame in about 7 s including the build and the browser |
| `draft` | 60 % | 2 | ≈ 0.7–1 s | the live player and `reely check` on a CPU; `reely render --quality draft` |
| `full` | 80 %, lens and grain at 1080×1920 | 3 | ≈ 1.5–2.5 s | `reely render` (the default) |
| `ultra` | 100 % | 4 | ≈ 2.5–5 s | `reely render --quality ultra`, or a GPU |

The example video (84 s, 2 015 frames) recorded in 77 minutes at `full` on that machine — 2.3 s per frame overall, with
other jobs sharing the CPU for part of the run; `draft` is about three times faster. After that, only changed scenes
are rendered again: re-assembling it with every scene unchanged took one minute.
`--gpu` on a machine with a real GPU takes the software rasteriser out of the loop; that path is implemented
the same way as for `three3d` but has not been timed on GPU hardware here.

### Adding a subject

Subjects are sculpted in `styles/_models.js`: a list of soft parts is blended into one distance field, meshed
once (surface nets), coloured per vertex and given a material.

```js
Reel.real.subject('seal', {
  about: 'a seal resting on the ice',
  height: 0.7, focus: [0, 0.45, 0.5], turn: 40,
  build({ T3, mat }) {
    const body = Reel.real.sculpture(T3, 'seal', {
      res: 96, min: [-0.5, 0, -1], max: [0.5, 0.8, 1],
      parts: [
        { s: 'ell', at: [0, 0.3, 0], r: [0.3, 0.28, 0.75], color: '#8a8f96' },                 // body
        { s: 'sph', at: [0, 0.45, 0.7], r: 0.2, color: '#8a8f96', k: 0.12 },                   // head, melted in
        { s: 'ell', at: [0.3, 0.12, 0.2], r: [0.2, 0.04, 0.12], color: '#70757c', mirror: true }, // flippers, both sides
        { s: 'ell', at: [0, 0.18, 0], r: [0.25, 0.2, 0.7], color: '#c9ccd0', paint: 0.8 },      // pale belly: colour only
      ],
    }, mat('wet', { color: '#ffffff', vertexColors: true }));
    return { root: body, update(t) { body.scale.y = 1 + Math.sin(t * 1.2) * 0.01; } };   // breathing; must be a pure function of t
  },
});
```

Parts: `ell` (ellipsoid), `sph`, `cap` (a rounded cone from `at` to `to`), `box`; `k` is how softly a part melts
into the rest, `cut` carves, `paint` only colours, `mirror` repeats at −x, `limb` keeps fingers from fusing.
Materials: `skin` `feather` `fur` `wet` `snow` `ice` `rock` `sand` `water` `metal` `plastic` `matte` `horn`
`leaf` `cornea` `glow`, each with overrides (`mat('skin', { color: '#8d5a3c' })`). To use a model file instead,
return its `root` from `build` — the renderer does not care where a mesh comes from.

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

## Seventeen styles, one interface

> There is now an eighteenth module in `styles/`: **`realistic`**, a render mode of its own (lit 3D shots through a
> lens). It implements the same interface, so `styles.py` checks it with the others — see
> [The realistic render mode](#the-realistic-render-mode).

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

Every style brings its own mascot, and every mascot understands the same seven poses, so
`actor: { pose: [[0, 'idle'], [2, 'wave']] }` works whichever style draws it. `space` and `three3d`
are GPU styles: on a CPU they drop to a half-resolution draft tier and say so (see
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
| `//@sceneDuration` | | seconds per scene, 2 to 60, as a number or an exact fraction like `70/9` (default 8) |
| `//@palette` | | a named palette, a name plus overrides, or full `key=value` pairs |
| `//@seed` | | a number; changes every seeded choice in the video |
| `//@narration` | | a narration manifest `<name>.narration.json` written by `reely narrate` (audio + word timings: per-scene durations, captions and word anchors — see CLAUDE.md), or simply an audio file next to the scene file (`.mp3` `.wav` `.m4a` `.ogg` `.webm` `.flac`); it is embedded in the page, level-matched, and drives the ducking |
| `//@sfx` | | `off` stops the director from scoring sound effects automatically |
| `//@loop` | | `on` or `off`: restart when the video ends |
| `//@autoplay` | | `on` or `off`: start playing on load (default on) |
| `//@outro` | | length of the fade at the very end, in seconds (default 0.45) |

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
| `videos/sky.scene.js` | Why is the sky blue? | 10 scenes, narration-timed ≈ 76 s | any | built with blocks only; style-agnostic: the file `styles.py` renders in all 17 styles |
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

Every scene has a fingerprint: its own definition, its length and words, the scene before it (which is
still on screen during the transition), the engine and style code, and the encode settings. `record.py`
keeps the finished segments, so the next run renders only the scenes whose fingerprint changed:

```
recording ice: 10 scenes, 6.35–8.6 s each = 73.25 s · 2 scene(s) to render · 385 frames @ 24 fps · …
  ↺ 8 scene(s) unchanged since the last record — reused: 1, 2, 3, 6, 7, 8, 9, 10   (--no-cache renders them again)
```

Editing the title of scene 4 re-rendered scenes 4 and 5 (33 s instead of 74 s for the whole video); a run
with nothing changed only bounces the sound and re-assembles. A scene written as data (title, say, block,
shot) depends on its own definition; a scene with code in it (`draw`, `setup`) also depends on the whole scene
file, because its functions may call helpers defined anywhere in it. `--no-cache` renders everything.

Every run ends with the render time of each scene, and writes the same as `out/<name>/render.latest.json`:

```
  scenes (wall time inside one of 4 parallel browsers)
     1   165 frames     22.8 s      138 ms/frame
     2   153 frames     13.3 s       87 ms/frame
     …
    slowest: scene 1 at 138 ms/frame
```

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

`realistic` has four tiers and records at `full` by default — see [the realistic render mode](#quality-tiers-and-speed).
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
| `styles/*.js` | the seventeen style modules (`_kit.js` is the shared kit for the ten newest) |
| `palettes.json` | twelve named palettes; every style takes any palette |
| `videos/seed.scene.js` | the proof video (watercolor, 10 × 8 s) |
| `videos/leaves.scene.js` | 9 scenes × 70/9 s = 70 s (papercut) |
| `videos/salt.scene.js` | 12 scenes × 7.5 s = 90 s (flat), scored by the director |
| `videos/faceid.scene.js` | 5 scenes × 8 s = 40 s, written for `dotmatrix` |
| `videos/sky.scene.js` | a style-agnostic video: `python build.py videos/sky.scene.js --style neon` |
| `fonts/` | woff2 files + `fonts.json` manifest (all SIL OFL, licences included) |
| `vendor/three.min.js` | Three.js r187 as one classic script (MIT), inlined only for the 3D styles |
| `build.py` · `record.py` · `sheet.py` · `styles.py` | bundle · render to mp4 · QA · style contact sheet + soundness check |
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

`./reely qa videos/ice.scene.js` runs the page checks above and then looks at the recorded file itself
(`--render` records it first when it is missing or older than the scene file):

| check | fails when |
|---|---|
| sheet, layout, overflow | `sheet.py --layout-strict`: text that does not fit, overlaps, low contrast, the app-covered strips, console errors, a non-deterministic frame — and now any sampled frame that is black, one flat colour or blown out |
| file | not 1080×1920, a frame count or length that is not the build's, no audio stream |
| black / flat / blown out | a frame of the mp4 is (almost) black outside the first and last half second, is one flat colour, or is clipped white |
| jump | the brightness jumps from one frame to the next in the middle of a scene |
| frozen (warning) | the picture does not change for 2 s or more |
| loudness | integrated loudness outside −16 ± 1 LUFS (EBU R128, measured on the file with ffmpeg); a mix whose true peak is above −1 dBTP; encoded audio that reaches full scale (AAC overshoots the mix by a few tenths of a dB — a warning from −0.4 dBTP) |
| silence (warning) | 2 s or more of silence |

Every finding names the scene and the time. The broken frames are put side by side in
`out/<name>/qa.broken.png`, the whole report is `out/<name>/qa.latest.json`, and the exit code is 1 on any error.

```
── recorded file: frames and loudness ──
  ✗ black: t=4.00s · the frame is black — 10 frames, 4.00–4.42 s
  ✗ loudness: integrated loudness is -24.7 LUFS — the target is -16 ± 1 (Shorts, Reels and TikTok turn other levels up or down)
```

## Status

v1 was verified 2026-11-29 by a full independent local run (Linux, Chromium, 1.5 shared CPUs, no GPU).
v2 and v3 were checked the same day with a light pass: fresh build byte-identical to the shipped page,
`styles.py` green on all 17 styles, and the Face ID demo recorded at 40.00 s / −16.2 LUFS. The full
record was not re-timed on this box in that pass; the numbers below for record speed are the author's
measurements on a 2-CPU box.

**Working**

- ✅ **Build:** 0.37 s, byte-identical output (v3 seed rebuild matches the shipped page)
- ✅ **Determinism:** scene 1 re-rendered 192/192 frames byte-identical; `styles.py` verifies every style the same way
- ✅ **Format:** any scene count and length via `//@scenes N` and `//@sceneDuration S` (leaves: 9 × 70/9 s = 70.00 s; salt: 12 × 7.5 s = 90.00 s)
- ✅ **Record speed:** seed (80 s, 1920 frames) in 1 min 43 s on a 2-CPU box, was 5 min 51 s; audio bounce 34 s → 8 s; `--resume` and `--scenes` chunks for long runs
- ✅ **Narration end to end:** TTS via `//@narration`; music ducks −8.5 dB, voice sits +7.2 dB above the ducked music
- ✅ **Loudness:** −16 LUFS (−16.2 measured on the Face ID demo)
- ✅ **All seventeen styles** build and render with zero console errors, deterministic
- ✅ **Palettes:** twelve named palettes, every style takes any palette; without one nothing changes

- ✅ **Realistic render mode** (`//@style realistic`): shots with PBR materials, soft shadows, volumetric light, depth of field with rack focus, motion blur, grain; eight sculpted subjects; `reely preview` in ≈ 7.5 s; a scene cache in `record.py`; `reely qa`. Measured on 4 CPU cores, no GPU.

**Not there yet**

- 🐧 **Realistic is a render look, not photography.** Subjects are sculpted in code (see "What realistic means here"); recording the 84 s example on a 4-core CPU took 77 minutes at `full` quality; `--gpu` is untested on real hardware.

- 🎨 **Forty more styles are still to come.** 17 styles cover 17 videos with no repeat (15 without the
  two GPU styles); a 30-video assignment with no repeat needs the full 50.
- 🧊 **`three3d` and `space` are GPU styles.** On a CPU they drop to a half-resolution draft tier and say
  so (here: three3d ~1.2 s/frame, space ~0.2 s/frame). `--gpu` is still untested on real GPU hardware.
- 📉 **Live 60 fps at full 1080×1920 is not achieved on CPU.** 22 of 30 sampled frames run over the
  16 ms budget (warm average ~50 ms). The adaptive governor keeps live playback usable by dropping
  resolution, and the title-blur fix cut the costliest second of every scene from ~220 ms to ~40 ms
  per frame; recording is unaffected.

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
