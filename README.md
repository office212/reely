<div align="center">

<img src="docs/banner.svg" alt="Reely — one scene file in, one finished vertical video out" width="100%">

<br>

**A toolchain for animated explainer videos.**<br>
Write one scene file. Get a self-contained player, a QA report and a finished `1080×1920` mp4:<br>
eighteen stylised looks or lit, lensed 3D shots with a cast of people, kinetic type, fully synthesised sound and foley,<br>
frame-exact rendering — and a director that takes a topic all the way to a delivered file.

<br>

[![Live demo](https://img.shields.io/badge/▶_live_demo-ff6b8b?style=for-the-badge)](https://office212.github.io/reely/demo/)
&nbsp;
[![Status](https://img.shields.io/badge/status-early_preview-ffd166?style=for-the-badge)](#status)
&nbsp;
[![License](https://img.shields.io/badge/license-MIT-6ec8ff?style=for-the-badge)](LICENSE)

![Python](https://img.shields.io/badge/python-3.10+-3776ab?style=flat-square&logo=python&logoColor=white)
![Styles](https://img.shields.io/badge/styles-19-e34f26?style=flat-square&logo=html5&logoColor=white)
![Realistic](https://img.shields.io/badge/realistic_mode-3D_shots-0ea5a4?style=flat-square)
![Three.js](https://img.shields.io/badge/three.js-r187-000000?style=flat-square&logo=threedotjs&logoColor=white)
![Web Audio](https://img.shields.io/badge/web_audio-−16_LUFS-8a5cf6?style=flat-square)
![Runtime dependencies](https://img.shields.io/badge/player-zero_dependencies,_offline-2ea44f?style=flat-square)

[Demo](#see-it) · [Quick start](#quick-start) · [Blocks](#the-authoring-layer-videos-from-blocks) · [Camera and beat](#camera-tracks-and-the-beat) · [Realistic](#the-realistic-render-mode) · [Cast](#the-cast) · [Type and foley](#type-foley-and-a-score-that-listens) · [Director](#the-director) · [Styles](#nineteen-styles-one-interface) · [Recording](#recording) · [QA](#automatic-qa-reely-qa) · [Status](#status)

</div>

<details>
<summary><b>Full contents</b></summary>

<br>

- [See it](#see-it)
- [Why Reely](#why-reely)
- [Quick start](#quick-start) (install, the `reely` commands)
- [The authoring layer: videos from blocks](#the-authoring-layer-videos-from-blocks)
- [Camera, tracks and the beat](#camera-tracks-and-the-beat) (moves and keyframes, layers across cuts, the beat grid)
- [The realistic render mode](#the-realistic-render-mode) (shots, subjects, light, lens)
  - [The cast](#the-cast) (Vitruvian, MakeHuman, stylized and sculpted people; licensed animals)
- [Type, foley and a score that listens](#type-foley-and-a-score-that-listens) (kinetic type, acting, foley, voicescore, style genomes)
- [Make your first video](#make-your-first-video) (from a topic to an mp4, step by step)
- [Nineteen styles, one interface](#nineteen-styles-one-interface)
  - [Twelve palettes](#twelve-palettes)
  - [A different style for every video](#a-different-style-for-every-video)
  - [Writing a new style](#writing-a-new-style)
- [The scene file](#the-scene-file) (meta keys, the scene context, vocabulary, fonts)
- [The director](#the-director) (how the arc adapts to the scene count; from a topic to a delivered file)
- [The example videos](#the-example-videos)
- [The player](#the-player)
- [Recording](#recording) (capture modes, the scene cache, long records, the 3D tiers)
- [How it works](#how-it-works) (files, engine modules, architecture decisions, the QA sheet, `reely qa`, the tests)
- [Status](#status)
- [Troubleshooting](#troubleshooting)
- [Publishing the demo](#publishing-the-demo)
- [License](#license)

</details>

<br>

> [!NOTE]
> **An early version that already does a lot:** videos written as data (blocks, word-anchored narration), a virtual
> camera, layers that live across cuts and a beat grid, 19 styles (and genomes that invent more) and twelve palettes, kinetic type, foley and a score that
> listens to the narrator, a realistic render mode with sculpted subjects and a cast of people and animals, a director
> that goes from a topic to a delivered file, a one-frame preview, a recorder that renders only what changed, automatic QA of the finished
> file and a regression baseline of its pictures and sound. [Status](#status) says exactly what works and what does not —
> including where "realistic" stops.

## See it

<div align="center">

### [▶ Play the proof video in your browser](https://office212.github.io/reely/demo/)

*“How Does a Seed Know Which Way Is Up?”* · 80 seconds · watercolor · one HTML file, works offline

**[📘 The complete guide](docs/reely-guide.pdf)** · 20 chapters, 189 pages: every command, key, block, style,
module and format · [as one HTML page](docs/reely-guide.html)

</div>

<br>

<a href="https://office212.github.io/reely/styles.png"><img src="docs/styles.png" alt="The same video rendered in every style" width="100%"></a>

<p align="center"><sub><code>styles.py</code> output: the same three moments of <code>videos/sky.scene.js</code>, drawn by every interchangeable style module. Nothing in the scene file changes. Each tile shows the measured CPU render time per frame.</sub></p>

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

### 🎨 Nineteen styles, one interface

`flat` `watercolor` `papercut` `neon` `retro` `glossy` `three3d` `blueprint` `halftone` `dotmatrix`
`space` `chalkboard` `pixel` `woodcut` `stainedglass` `origami` `noir` `thermal` `realistic`, plus twelve named
palettes (`//@palette ocean`) and style genomes — new styles written as data. Scenes paint through the style's own brush, so `--style neon` re-skins a whole video.

</td>
<td width="33%" valign="top">

### 🔊 Sound from nothing

No samples, no audio files. Effects, generative music, stingers, sound beds and narration ducking are synthesised and mixed with automation written as data, then mastered to −16 LUFS / −1 dBTP.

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
./reely render  videos/seed.scene.js       # → out/seed/seed.mp4          build + capture + audio + mux (--stems: each bus as a WAV)
./reely render  videos/seed.scene.js --proxy  # → out/seed/seed.proxy.mp4  540×960, fast encode, its own cache: for looking and judging
./reely encode  videos/seed.scene.js       # → out/seed/seed.whatsapp.mp4 the delivery file at its size budget (16 MB; --to 25MB | tiktok)
./reely qa      videos/seed.scene.js       # → out/seed/qa.latest.json    every frame and the loudness of the mp4
python styles.py                           # → out/styles.png             contact sheet + soundness check, all 19 styles
```

No code at all? `./reely studio` and open **http://127.0.0.1:4180** — see [The studio (no code)](#the-studio-no-code).

`reely` is one front door: `build`, `check`, `render` and `qa` hand over to `build.py`, `sheet.py`, `record.py`
and `qa.py`, which also run on their own (the option tables below are theirs). `./reely --help` lists the rest:
`new`, `script`, `narrate`, `dev`, `real`, `catalog`, and the tools from `tools/`:

```sh
./reely beats    videos/x.scene.js         # the beat grid of a //@music file= track → videos/x.beats.json (--plot, --click, --snap, --mix)
./reely loopqa   videos/x.scene.js         # a //@loop on video's seam, picture and sound → out/x/loopqa.latest.json
./reely analyze  videos/x.scene.js         # the soundtrack frame by frame (mix + stems) → videos/x.audio.json, for react / S.audio (//@analysis)
./reely tension  videos/x.scene.js         # the tension component of the judge's score: designed against measured → out/x/tension.latest.png
./reely colorscript videos/x.scene.js      # the colour script as one strip (thumbnails, palette per moment, tension) → out/x/colorscript.latest.png
./reely judge    videos/x.scene.js         # score the video against judge.bar.json on its proxy, a fix per failure, predicted retention → out/x/judge.latest.json
./reely fairness                           # the character realism grade of twenty faces across the skin tones, and its spread → out/fairness/
./reely perfect  videos/x.scene.js         # proxy → judge → safe edits → judge again, until the bar passes (--dry-run, --undo)
./reely concepts "Why do cats purr?"       # three competing concepts, scored (novelty against videos/.ledger.json, cost, fit); --scaffold x --pick 1
./reely direct   videos/x.scene.js         # narrate → build → check → perfect → render → qa → fingerprint, unattended (--proxy-only; exit code per step)
./reely fingerprint videos/x.scene.js      # each scene's layout against the delivered ones (exit 1 on an equal layout; --add records it)
./reely reverse  out/x/x.mp4               # the scene file and its manifest back out of a recorded mp4; any other mp4 → a measured scaffold
./reely selftest [--quick]                 # the toolchain's own tests: unit, every build, the fixtures, browser (run after any change)
./reely golden   check                     # sampled frames and audio bounces against the saved baseline (save | check | against <ref> | list)
./reely eyetrace videos/x.scene.js         # the predicted gaze across every cut: jumps and scenes that never settle → out/x/eyetrace.latest.png
./reely variants videos/x.scene.js --judge # N variants (style, palette, hook, pace, music, tension), rendered, judged and ranked; --pick best
./reely poster   videos/x.scene.js         # the best frame as cover art → out/x/poster.png + thumb.png (encode --poster attaches it)
./reely likeness me.jpg --out videos/me.likeness.json --consent "…"   # a realistic person's tone, hair, eyes and face shape from one photo of you (consent required)
./reely storyboard videos/x.scene.js       # the board before any render: every scene's title, say, shot, edit and cheap frames → out/x/storyboard.latest.png
./reely style    invent --seed 7           # a new visual style as data → styles/genomes/<name>.json (breed a b · sheet · show · list · check)
./reely showreel                           # the ten reference productions: build → check → proxy → judge, unattended
./reely dev      videos/x.scene.js         # live preview + editor: a timeline of the scenes, a panel that edits one, rebuilt at once
./reely shard    plan videos/x.scene.js --n 3   # which scenes each of three machines renders (render --shard K/3, then --merge)
./reely cache    export videos/x.scene.js --out x-1.tar   # the scene cache as a file that travels (import · ls)
```

**Requirements:** Python 3.10+, a Chromium, and `ffmpeg` on the `PATH`. Node is optional; when present,
`build.py` uses it for deeper structural checks (blocks, anchors, and every engine module's own checks), and
`reely selftest` needs it for the unit tests. `build.py` alone needs nothing but Python. Use a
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

## The studio (no code)

```sh
./reely studio            # → http://127.0.0.1:4180   (--open: open the browser · --port N · --videos DIR)
```

A local web app for people who never write code, on top of the same pipeline. Type the question the video answers and the
director proposes **three ideas** (`reely concepts`: a thesis, a look, colours, music, a tension shape, the moment to
replay); pick one and the studio writes `videos/<name>.scene.js`, timed at a reading pace so it plays at once. Every scene
is a **card**: the title, what the narrator says, the background mood, what it shows (a block and its main fields as forms),
and for the realistic look the shot as a sentence with the catalog's words offered in a list. **Save** (Ctrl+S) rewrites
only what you changed and builds; **Preview a frame** shows a card's picture (`reely preview`) and **Play** the whole video
in the player. **Narrate, Check, Judge, Perfect, Render, Encode** run the command line in the background, one job at a time, with the
log streamed into the page (a render as the fast proxy, at draft quality or full); the delivery file is under *Files*, playable with captions and ready to download.
A card also takes its scene's **tension** (0 calm … 1 the peak) and a block's timing (*starts to appear at* or *has arrived
by* a word); a realistic shot offers *What happens* — a person talking to camera, walking in, sitting, holding a cup, the
rain starting, the light turning to twilight, a lamp switched on on a word — and the whole video has switches for a music
form, a score that listens to the narrator, foley, the tension arc and the mix lanes *Perfect* writes from it.

- **Ordinary scene files, both ways.** A file written by hand in the data shape opens as cards and saves back with every
  comment, expression and key the studio does not edit untouched (`tools/_scenefile.py`; every such file in the repository
  round-trips byte for byte). A file with `draw()` / `setup()` code opens read-only, with the reason.
- **Accessible.** Keyboard throughout (visible focus, a skip link, shortcuts behind `?`), a label on every field, landmarks and
  a live job status for screen readers, WCAG AA contrast measured on every text, alt text and captions on the media, no colour-only
  signals, no motion under *reduce motion*, one column at 200 % zoom.
- **Installable.** A web app manifest, icons and a service worker: Chrome and Edge offer *Install the studio* as an app.
- **Only on this machine.** It answers 127.0.0.1 / localhost only; writes need the page's own header; jobs are checked
  argument lists, never a shell.

The guide's chapter 21 walks through it for a first-time user; `./reely selftest studio` tests it.

## The authoring layer: videos from blocks

A video no longer has to be hand-written canvas code. Each scene is a title, a narration sentence and a **block**
(`comparison`, `cutaway`, `flow`, `counter`, `timeline`, `zoom`, `graph`, `figure`, `kinetic`) drawn through the active style,
with **library objects** (sun, tree, phone, globe, drop…) that take on the style's look. Scenes last as long as
their sentence, events are anchored to spoken words (`at: '@molecules'`), and `reely check` verifies the layout.

<img src="docs/img/readme-blocks.webp" alt="The nine blocks: figure, comparison, cutaway, flow, counter, timeline, zoom, graph and kinetic type, each a frame of a real video" width="100%">

<p align="center"><sub>Every block, each a frame of <code>videos/ice.scene.js</code> (kinetic type: <code>tests/kinetic.scene.js</code>), drawn by <code>flat</code>. Not one line of canvas code: each scene is a title, a sentence and a block. Remade by <code>python3 tools/gallery.py --only blocks</code>.</sub></p>

`./reely new ice --topic "Why does ice float?"` scaffolds such a video from the director's arc; `narrate`, `dev`,
`preview`, `check`, `render` and `qa` take it from there (see [Quick start](#quick-start)).

What a scene can say about time and about its first frame:

| | |
|---|---|
| **Scene length** | 1.5–60 s: the sentence plus a lead (0.9 s, the cut) and a tail (0.7 s); `pace: 'tight'` (0.15 / 0.1 s) or `lead` / `tail` per scene. Under 2.5 s the build calls it a short beat (one warning line); under 3.5 s the cut, the title, the actor and a block's default timings shrink with it (`S.timeScale`). Without narration: `//@durations 2.75, 4, 1.5, 3.5` |
| **Word anchors** | `'@phrase[#n][.end][±s]'`, e.g. `'@ice#2.end+0.3'`; `'@"beat"'` is always the spoken word; `'4:@bounce'` is a time on the video's timeline (scene 4, counted from 1). A word the scene does not say fails the build; an anchor written in the wrong order fails with the spelling that works |
| **Frame 0** | `at: 0` (or `enter: 'none'`) on a block, `title: { text, at: 0 }` and `actor: { enter: 0 }` are there on the scene's first frame; `land: '@word'` ends an entrance on the word instead of starting it there; `transition: { intro: false }` on scene 1 makes the poster frame the composed scene |
| **Texture and size** | `//@texture static` holds a style's grain still (moving grain multiplies the bitrate); `//@deliver whatsapp` (16 MB) is the budget `reely check` projects and `reely qa` measures |

[`CLAUDE.md`](CLAUDE.md) is the reference: the scene format, the block and object catalogs, word anchors, the
narration manifest and the layout checks. `videos/sky.scene.js` and `videos/ice.scene.js` are built this way.
Everything below (the classic scene file, `build.py`, `sheet.py`, `record.py`) keeps working unchanged.

## Camera, tracks and the beat

Three engine modules add motion that is not a block: `modules/camera.js`, `modules/tracks.js` and `modules/beats.js`.
All three are pure functions of time, take word anchors, and are judged by the layout QA in the frame the viewer sees.
`tests/cross_part3_beats.scene.js` uses them together; the full lists of moves, keys, layers and defaults are generated
into [`CLAUDE.md`](CLAUDE.md) (`./reely catalog`).

<img src="docs/img/readme-camera.webp" alt="Five frames: a keyframed camera framing a cloud, a push-in, a crop on purpose, a track that crosses a cut, a heart pulsing on the beat" width="100%">

<p align="center"><sub>The 2D camera (keyframes aimed at the figure, named moves, a crop the QA accepts), a track that lives across a cut, a block that breathes with the beat — fixtures in <code>tests/</code>.</sub></p>

### Beyond the camera: worlds, morphs, droste, depth and colour

More modules change the picture itself: a video can move between styles inside a scene (`worlds`), a cut can turn one
object into another (`morph`), a scene can contain itself (`droste`), scenery can stand at depths before and behind it
under a lens (`planes`, `lens`), and the whole picture can be graded along the tension curve (`colorscript`).

<img src="docs/img/readme-effects.webp" alt="Five frames: a world change into pixel art, a sun morphing into a globe, a droste phone inside itself, a cabin between blurred depth planes, a colour-graded peak" width="100%">

<p align="center"><sub>A world change into <code>pixel</code>, a morph caught halfway from the sun to the globe, the droste, multiplane scenery under a lens, and the colour script at the peak of its curve.</sub></p>


**The camera** moves the world (background, actor, blocks, `draw`) and leaves the title and the captions where they are.

```js
camera: 'push-in',                                                          // a named move across the whole scene
camera: 'continue',                                                         // the previous scene's move runs on over the cut
camera: [['@start', { zoom: 1 }], ['@drops', { frame: 'figure', fill: 0.45 }, 'ioCubic']],   // keyframes aimed at a mark
camera: { move: 'static', shake: [['@thunder', 0.8, 0.6]] },               // locked off, one seeded, decaying shake
camera: { move: 'whip', from: '@start', dir: 'left' },                     // a fast pan that lands in 0.55 s: cut into it
```

The moves are the realistic catalog's (`push-in` `pull-out` `drift` `orbit` `rise` `descend` `tilt-up` `static`
`handheld`) plus `whip` and `settle`. `look` and `frame` aim at what the scene reports to the QA: `'figure'`, a label's
text, `{ block: 1 }` or `[x, y]`. The background moves at `bgParallax` (0.35) and is scaled so its edge never shows;
fast moves get motion blur (`blur`, the shutter, `false` for none); each style says whether its decoration rides in the
world (flat's confetti) or stays on the lens (blueprint's ruled border). A layout error the camera causes says so:
`… the captions cover the figure label “tiny drops” — the camera (keyframes, between the keys at '@start' (0.00 s) and
'@drops' (2.57 s)) has the world 82 px down and zoomed in to 1.16× at this time`. The stage has about 80 px of slack:
keep the zoom under about 1.15 on a block that fills it. A crop on purpose says so: `crop: true` on a key
(`[2.4, { zoom: 3.5, look: 'figure', crop: true }]`) or on the camera lets a figure leave the frame — a label never.
In a bordered style (woodcut, halftone, blueprint, stainedglass) a moving camera keeps the world inside the border.

**Tracks** are layers on the video's timeline, next to `scenes`: they do not cut when the scenes do.

```js
tracks: [
  { id: 'moon', object: 'moon', size: 140, layer: 'under', depth: 0.4, from: '@start', to: '@end',
    keys: { x: [['@start', 860], ['@end', 220, 'ioSine']], y: 640 } },              // crosses the sky over every cut
  { id: 'drop', object: 'drop', size: 60, from: '3:@beat', keys: { x: 880, y: 1180 },
    cycle: { y: { amp: 20, beats: 1 } } },                                          // bobs once a beat from scene 3 on
],
```

A track shows an `object`, `text`, a `draw(ctx, K)` or a `block`, placed by `keys` (numbers or `[[time, value,
ease], …]` in global time; `x` and `y` may name a mark, `{ at: 'figure', scene: 3 }`), along a `path`, or by `follow`ing
another track; `cycle` adds a sine in seconds or beats. `under` (after the background) and `over` (the default: above
the blocks, below the title) are in the world, where `depth` is the parallax; `hud` is screen-fixed. A track draws the
same thing in both pictures of a transition, so it never jumps at a cut. An `over` or `hud` track that covers a label is
a layout error that names it: `the over track 'moon' covers the figure label “low tide”`.

**The beat grid** puts picture and sound on one clock. The generative score's grid is exact (its own tempo, a bar line
every four beats). A `//@music file=` track is measured by `./reely beats videos/x.scene.js` (tempo, beats, downbeats,
onsets, sections → `videos/x.beats.json`, `reely-beats/1`; `--plot` and `--click` to see and hear it) and named with
`//@beats x.beats.json`, or declared without analysis: `//@beats tempo=128 offset=0.05 meter=4`.

```js
block: { type: 'counter', to: 120, suffix: ' BPM', label: 'one drop a beat', land: '@bar#2' },   // lands on bar line 2
draw(ctx, S) {
  const r = S.drive(36, 0.5);                                   // 36 px, half as large again on every beat
  S.paint.dot(ctx, 540, 1250, r, { color: S.pal.accent });
  S.mark('figure', 540 - r, 1250 - r, 2 * r, 2 * r);
},
```

Beat anchors work wherever a time does: `'@beat'` `'@beat#3'` `'@bar#2'` `'@half#5'` `'@onset#2'` `'@onset:0.8'`, a music
file's `'@drop'` and `'@section#2'`, and `'@beat~@word'` (the beat nearest a spoken word); at video level they count
over the whole video (`'@beat#12'`). In `draw`: `S.pulse` (1 on the beat, decaying), `S.beatPhase`, `S.barPhase`,
`S.drive(value, amount)`, `Reel.beats.at(T)`. When a video times anything to the beat and a cut lies off the bar, the
build warns once and names the fix: `./reely narrate x.scene.js --grid bar` (or `beat`) pads every tail onto the next
line, and `./reely beats x.scene.js --snap` prints the `//@durations` that land on it. A declarative `pulse: 0.06` (or
`{ amount, sub: 'bar', decay }`) on a block, a track or a camera makes it breathe with the beat without any `draw` code.

### The director's eye: an edit inside a scene, and the storyboard

A scene need not be one shot. Three scene keys (`modules/edit.js`) cut inside it on the narration's own words, so a
re-record moves the cuts but never loses them, and a scene without them renders exactly as before:

```js
{ say: 'Ice is just solid water, and yet it *floats*.', punch: 'auto' },          // a jump cut ~1.2× closer on the stressed words
{ say: '…', coverage: ['wide', 'close'] },                                         // two angles, cut on the phrases (realistic: ['front', '3/4'])
{ say: '…like a snowflake.', insert: { at: '@snowflake-0.2', dur: 1.4, object: 'snowflake' } },   // a B-roll cutaway; the voice runs on
```

`punch: 'auto'` picks the *starred* words, then those the voice stresses, then long content words, and holds each to the
end of its phrase; `coverage` alternates two to four angles — the 2D camera's `wide` `medium` `close`, or a realistic
shot's views, sizes and lenses — cutting in the pause before a phrase; an `insert` shows a block, a library object or (in a
realistic video) another shot while the narration, the title and the captions carry on. Cuts are jumps: no motion blur is
smeared across them. Before recording anything, `./reely storyboard x.scene.js` draws the board — every scene's title,
say, shot and edit beside cheap half-size frames of each piece of it (a realistic video at its preview tier: seconds a
scene) → `out/x/storyboard.latest.png`. `reely variants`' hook axis now works on a realistic video too: scene 1 opens one
size closer, on a push-in, with its title there on the first frame.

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
| **The cast** | `man` `woman` `elder` `child` (tone, age, hair, outfit, eyes; `lips: true` speaks the narration, `act: 'auto'` acts it) · `dog` `cat` `horse` · any glTF model file (`model: 'hero.glb'`) — see [The cast](#the-cast) |
| **Sets** | `room` `lab` `street` (depth layers, reflecting floors) · `studio` `void` `snow` `tundra` `ice` `sand` `rock` `water` |
| **Light** | `loop` `rembrandt` `window` (portrait rigs) · `day` `dawn` `golden` `overcast` `night` `aurora` `storm` `studio` `dramatic` `lab`, plus `haze` and a `gobo` (`blinds` `window` `leaves`) for visible shafts |
| **In the air** | `snow` `blizzard` `dust` `light` `mist` `rain` `embers` `spores` |
| **Camera** | `push-in` `pull-out` `drift` `orbit` `rise` `descend` `tilt-up` `static` `handheld`; framing `wide` → `macro`; lens, f-stop, focus tracks |
| **Look** | `natural` `teal-orange` `bleach` `warm` `cold` `mono` |

What is rendered: physically based materials with procedural detail, soft shadows, light scattered in haze, a
glowing subject that lights its surroundings, depth of field with bokeh, motion blur from several shutter samples,
groomed strand hair, fur and down, a skin model, refracting eyes with catchlights, bloom, grade and film grain — every frame a pure function of time.
`./reely preview <file> --scene 3` shows one frame in about 7 s; `--quality draft` rehearses a record.

**Where it stops.** This is a lit 3D render, not photography and not a hand-animated film. Subjects are sculpted
from soft shapes in code: the eye, the brain and the chick hold up, the penguin and the bear read as careful
models, and the cast (`man` `woman` `elder` `child` `dog` `cat` `horse`, or a glTF model file) blinks, breathes, speaks
the narration's visemes and acts the say — but close up a face is a lit sculpture, not a photograph.
Without a GPU a full-quality frame costs about 2–4 s on a 4-core machine (three to four times that on a slow or shared
CPU), so the 84 s example took 77 minutes to record.
**[docs/realistic.md](docs/realistic.md)** has the whole guide: every shot key, how each effect is done, the
quality tiers with measured times, and how to sculpt a new subject.

### The showcase: every stage in one video

<img src="docs/img/readme-showcase.webp" alt="Five frames of the showcase video: a woman in window light asking if that is really her, a man on the street, an elder in the lab, a child in the living room, the woman again speaking to the camera" width="100%">

`videos/voice.scene.js` — *Why Does Your Voice Sound Weird?*, 11 scenes, 70 s — is the finish line of the realism
program ([PROGRAM.md](PROGRAM.md)): one video that uses all of it at once. Four Vitruvian people, each with their own
complexion, hair and idle body, speak the narration in their own neural voices (Kokoro, a `voice:` per scene; the lips
on the aligned phonemes; `act: 'auto'`, blinks after phrases, breaths before them, a conversation gaze); they stand in the room, the lab and the street (depth layers, floor reflections, contact shadows)
under window, loop and Rembrandt light; the camera is held by someone, keeps the 180° rule across the two-shot and the
single after it, and racks onto a face on a starred word; post grain, halation and skin protection finish each frame.
Blocks (a flow, a cutaway, a comparison) and kinetic type sit over quiet shots of the same sets. The sound has each set's
room tone and foley, a score that listens to the narrator (`voicescore`), and music and master lanes that follow a
per-scene tension curve up to the rewind moment in scene 8 and down to a hushed ending.

`reely judge` scores it **97/100**: hook, motion, dead air, cost, loudness (7.9 LU of range), layout, sync, eyetrace,
the rewind moment and character realism (97) all pass; the tension fit is r = 0.61.

### The second showcase: made in the studio

<img src="docs/img/readme-studio.webp" alt="Five frames of the studio showcase: a woman talking to camera on a street, a label pinned to her nose as the rain starts, the street at twilight behind a counter of five parts per trillion, the woman on a sofa, the woman at night under the street lamps" width="100%">

`videos/rain.scene.js` — *Why Does Rain Smell So Good?*, 10 scenes, 79 s — was made entirely in `reely studio`, no
line of it written by hand: the topic typed, the director's first concept picked, the whole video's form (realistic,
calm music in F, a music form, a score that listens to the narrator, foley) and ten cards filled in — titles, what the
narrator says, a tension for each scene, the shots in words from *What happens* (*talking to camera*, *sitting on the
sofa*, *with a cup of coffee*, *rain starts at @burst*, *turning to twilight at @detector*, *the street lamps switch on at
@waking*, *breath vapour*), and the blocks (a figure, a zoom, a pin on her face that rides the handheld camera, a
counter, a comparison) — then the page's own buttons: Narrate (the Kokoro voice), Preview, Check, Perfect until 95,
Render, Encode. `python3 tools/studio_showcase.py` drives the page through all of it again (`--steps`).

`reely judge` scores it **95/100**: hook, motion, dead air, cost, loudness (5.0 LU of range), layout, sync, eyetrace,
taste and character realism (96) pass; *Perfect* wrote the music and master lanes from the cards' tension (r = 0.52).

### The cast

<img src="docs/img/readme-cast.webp" alt="Ten realistic frames: Vitruvian woman, man, elder and child headshots, a dog, a heavy and a slim man, two stylized bodies in a check shirt and a skirt, a horse" width="100%">

<p align="center"><sub>Headshots of the four Vitruvian people, <code>build: 'heavy'</code> and <code>'slim'</code> as a body morph, the stylized game bodies in a painted check and a hung skirt, and the licensed animals — <code>tests/vitruvian.scene.js</code>, <code>tests/stylized.scene.js</code>, <code>tests/castbody.scene.js</code> at the draft tier.</sub></p>

People and animals for realistic shots, every one of them offline, with its licence in `CREDITS.md`:

```js
shot: { subject: { object: 'woman', options: { lips: true, act: 'auto', eyes: 'green', tone: 'light', hair: 'bob' } },
        set: 'studio', light: 'studio', camera: { move: 'static', size: 'headshot' } }
shot: { subject: { object: 'man', options: { base: 'stylized', outfit: 'check', hair: 'buzz', beard: true } } }
```

| body | who | what it brings |
|---|---|---|
| **Vitruvian** (the default) | `man` `woman` `elder` `child` | the CC0 Vitruvian character morphed through CharMorph: a rigify skeleton, 66 blendshapes (ARKit 52 + visemes), scanned skin maps, shirt and pants, shoes, `build` as a body morph, strand hair on a soft hairline; the mouth speaks the narration (`lips`), the face acts the say (`act: 'auto'`) |
| **MakeHuman** (`base: 'makehuman'`) | the same four, and anyone under 14 | MakeHuman's CC0 base mesh with its macros (age, sex, weight, muscle, ethnic mix from the tone) and the Lee Perry-Smith scan's pores and lines (CC BY) on the head |
| **Stylized** (`base: 'stylized'`) | `man` `woman` | the Quaternius game bodies (CC0): painted outfits, a dress or skirt hung as a cloth mesh, the pack's hair, relaxed hands (`curl`), a procedural idle; no face rig — a video of stylized people only carries none of the other bodies |
| **Sculpted** (`body: 'sculpt'`) | the four, and the animals' fallback | built in code from anthropometric canons: the face's thirds, lids, lips, teeth, rolled ears, 7½ heads to an adult |
| **Licensed animals** | `dog` `cat` `horse` (`options.model` for another) | a `.glb` imported by `tools/animal_import.py` (decimated, clips renamed, channels mapped, a groom grown per bone) plays when it is there; the sculpture otherwise |

A shot frames the subject (`portrait` and `headshot` for a face); `reely catalog` lists every option. The fixtures in
`tests/` (`vitruvian` `makehuman` `stylized` `cast` `castbody` `outfits` `coats`) show each body close and whole.

**Portraits.** `light: 'loop' | 'rembrandt' | 'window'` light a face like a portrait photographer: a soft key at three
quarters, a weak fill, a rim (`portrait light`, `rembrandt light`, `window light` in a sentence), and `camera: { angle:
'3/4' }` (`3/4 view`) turns the camera to the key's far side. With a person in the lead the lens focuses on the near eye,
a face is never shot wider than 50 mm, `medium` is waist up and `close` chest up. Each cornea mirrors the light's own shape
on the iris (a softbox, a window's panes), the pupils differ a little and breathe, and the eyes fixate and jump at
irregular, seeded intervals over whatever `gaze` names: the lens (default), a direction, a point, another subject's head
(`{ subject: 1 }`), or a track of them timed on the narration's words.

**Complexion.** Every Vitruvian person carries their own face from their `seed`: blood in the nose, cheeks and ears
(less on dark skin), darker under the eyes, a man's beard shadow, a few moles, and a face a millimetre or two off a
mirror image. Two seeds are two people; `options.complexion: false` keeps the asset's face, and `{ nose, cheeks, ears,
undereye, beard, moles, asymmetry }` overrides it (`tests/complexion.scene.js`). The stylized cast stays stylized.

**A likeness, with consent.** `reely likeness me.jpg --out videos/me.likeness.json --consent "I am the person in this
photo or have their permission"` measures one frontal photo (offline, deterministic, no face recognition) into the cast's
options — the skin's tone, the hair's colour and style, the eyes' colour and four face proportions (`shape: { width, jaw,
nose, length }`) — and `//@likeness me.likeness.json consent=yes` with `options: { likeness: true }` dresses a realistic
person in them (written options win). It is an approximation; the file keeps derived numbers and the photo's hash, never
pixels or a name. Both the tool and the build refuse without consent, the tool refuses a press / editorial photo or one
whose metadata names someone else, and it must never be used for a public figure (`tests/likeness.scene.js`).

**Hair and skin optics.** A head of hair grows unevenly: the roots thin in patches, a few strands leave their clump and
stand off the head (flyaways), strands differ a shade, and the highlight band breaks strand by strand — `hair: { style:
'long', flyaway, patchy, strandVar, shiftVar }` sets each (0 turns it off; coats, brows and lashes are left alone). Thin
flesh — the ears, a nostril's wings, the lips — glows when backlit; `translucent: false` turns it off
(`tests/optics.scene.js`).

**Body idle.** Nobody stands still: every person breathes at an uneven rate (quick in, slow out, each breath its own
depth, shallower while talking), moves their weight from leg to leg every few seconds (never on a clock), lets the
shoulders, arms and wrists wander, and rests the hands in a relaxed curl whose fingers stay alive — the same idle on the
Vitruvian, MakeHuman and sculpted people and on the stylized body, which stays stylized (`tests/idle.scene.js`).

**The face's small life.** Blinks come irregularly, as a person's do — 2–7 s apart, now and then a double or a half
blink — and a speaker blinks as a phrase ends, breathes in before the next (the lips part), and lifts the brows on long
words; every face lets its smile, brows and squint drift. `gaze: 'conversation'` has a speaker look away while finding
the words and come back to the lens; `micro: false` keeps the still face (`tests/microface.scene.js`).

**Gestures and emotion.** A speaker with `act: 'auto'` talks with the hands too: a finger toward the lens on *you* and
*this*, both palms up and out on a question, the other hand counting a list one finger more each item, both hands open on
an exclamation, and small down strokes on the stressed words — each gesture rising just before its word and held through
a run of strokes before the hands go back to rest. The text colours the face: *cringe* is a grimace, *strange* raises one
brow, a warm line (*thank you, my friend*) smiles. `gestures: false` or `emotion: false` turns one off; `gestures: 'auto'`
also moves the stylized body (`tests/gestures.scene.js`).

**People react.** In a two-shot the one who does not speak listens: looks at the speaker, nods just after the phrases end
(never in time with anything), smiles along with a warm line; the speaker looks back. A speaker's eyes drop to a counter
or a chart as it lands beside them and come back. A title that slams in with a "!" makes everyone flinch for a moment
(`tests/interaction.scene.js`).

**The world alive.** The world changes while a scene runs: a light track turns a golden street into night as its lamps
come on (`light: [['@start', 'golden'], ['@down', 'twilight'], ['@end', 'night']]`), rain starts on a word and the pavement
darkens into a mirror (`weather: [['@start', null], ['@rain', 'rain']]`), a room's lamp strikes on its word (`practical:
'@lamp'`), a phone's screen lights a face from below (`screen: '@phone'`), a glass of water bends the room behind it, breath
shows in the cold (`cold: true`), and a dog looks up at the person speaking (`tests/world.scene.js`).
**Bodies in the set.** A person can walk into the shot — `walk: { from: 'left', at: '@here' }` — with feet that plant
and never slide, the hips easing in and out on the stride, the arms swinging, two last steps that turn to the lens, and a
footstep on the set's floor at every footfall. `pose: 'sit'` sits them on the room's sofa, the street's bench or the
lab's stool (`seat` for a height of your own); `pose: 'lean'` leans them back on the lab's bench. `hold: 'phone'`,
`'cup'` or `'mic'` puts the thing in a hand with the fingers closed around it — read in front of the chest, held at the
waist, raised to the mouth — while the other hand keeps gesturing (`tests/bodies.scene.js`).
**Graphics in the world.** Labels belong to the shot, not to the screen: a `pin` block points a plated label at the
man's head, his eye, a hand or any point in metres, and the shot's camera projects it on every frame, so the ring and its
leader line stay on the head through a push-in and the operator's breathing. A glowing waveform can hang in the air in
front of a speaker and rise and fall with the narration's measured level (`shot: 'man in the studio, a glowing
waveform'`). `transition: { type: 'into', target: 'head' }` flies the camera into the head and opens the next scene's
diagram out of it, and `captionStyle: 'word'` sets the captions one big word at a time, as TikTok does
(`tests/graphics.scene.js`).

**Cloth.** Clothes are worn, not painted on: a long-sleeved outfit has real sleeves to the wrist, set in at the shoulder
and fitted to the arm; sleeves gather in soft folds at the elbows and trousers at the knees and over the shoes, deeper
as a joint bends; a skirt swings a few millimetres as the weight shifts and flares out when its wearer turns
(`spin` on the subject) — all of it a pure function of time (`tests/cloth.scene.js`).

**Sets.** A person stands somewhere: `set: 'room'` (an oak floor, a window, a sofa and a lamp), `'lab'` (tiles, a bench
of glassware, a fume hood) or `'street'` (facades and shopfronts, lamp posts; wet and mirror-bright under `rain`), each
built in three depth layers — the distance, the floor, and an out-of-focus wall edge or pillar beside the lens — and
bringing its own light and air (dust in the interiors). Whatever stands on the ground sits in a soft contact shadow,
polished and wet floors reflect it, and a wide shot keeps its people out of the haze (`contact: false`,
`reflections: false | 0…2`, `foreground: false`; `tests/sets.scene.js`).

**Camera language.** Someone holds the camera: a moving shot of a person breathes and sways a fraction of a degree,
never on a loop (`camera.handheld: 0…1`; `static` is locked off, the `handheld` move holds it loosely). Cuts follow
the coverage a crew would shoot: after a two-shot, each single looks just off the lens toward where the other stood,
from a camera turned a little that way, and a shot that jumps the line between them is a build warning
(`line: 'cross'` when that is the point). A say with a *starred* word racks the focus onto the speaker as the word
lands, and `reely narrate --grid bar` puts the cuts on the music's bar lines (`tests/coverage.scene.js`).

**Post.** The last pass finishes the picture like film. A highlight gets a faint red halo around it (halation), the
grain grows when the exposure is pushed (a night shot is grainier than a lit studio), and a strong `look` grades the
picture but leaves skin close to the light's own grade (`protect: 0…1`; `mono` stays black and white). Colours past
what a screen can show are pulled toward their own brightness instead of clipping, so a face's highlight never turns
yellow and a red shirt's shadow never turns magenta (`tests/post.scene.js`).

**Sound of the set.** A realistic shot sounds like where it is. Each scene has its room tone (a living room's air, a
lab's ventilation, a street's traffic, wind over snow, rain), crossfaded over the cuts and ducked under the narration
like the music. A person's clothes rustle and their foot shuffles each time they shift their weight, on the same seeded
plan the body moves by, so the sound lands on the movement. A dog on its walk clip puts its paws down four times a cycle.
Those sounds carry the set's room: the tiled lab rings, the living room is close, and the street answers once from across
the road. `soundscape: false` turns it off, or `{ tone, cloth, steps, room }` sets the levels (`tests/soundscape.scene.js`).

## The voice

`reely narrate` speaks the script in a draft voice (espeak-ng) or, with `--engine kokoro`, in a **neural voice** that runs
offline: Kokoro-82M v1.0 (Apache-2.0) through sherpa-onnx, 28 English speakers (`reely voices list`), fetched once with
`reely voices install kokoro` (≈ 132 MB, sha256-checked, outside the repository — the narration's audio is committed, so
a build never needs it). Each sentence is read whole; numbers, years, ordinals, money and symbols are spelled out
("206" → "two hundred and six"); a word the voice does not know is phonemised by espeak-ng into its lexicon instead of
being skipped; a breath goes in before a phrase that follows a pause, and the track sits in a small booth.

```bash
./reely voices install kokoro                       # once
./reely narrate videos/x.scene.js --engine kokoro --voice am_michael
```

**Words and phonemes are measured on the voice** (`tools/align.py`). espeak-ng reports the exact word and phoneme of
every sample it speaks; for any other voice it says the same text at that voice's pace and the two recordings are
warped onto each other frame by frame (MFCC + DTW — espeak at 190 wpm lands on espeak at 135 within a few milliseconds).
Word anchors land where the voice really says the word, and the manifest carries each scene's phonemes. The mouth reads
them — closed on *m b p*, the lower lip on the teeth for *f v*, rounded on *u w*, spread on *ee*, a vowel as open as the
voice is loud — on the 2D actors and on the realistic people (`lips: true`). A finished recording's timed words get their
phonemes too.

## Type, foley and a score that listens

Four engine modules turn the narration itself into picture and sound.

<img src="docs/img/readme-type.webp" alt="Five frames: kinetic type popping and typing the narration, an actor acting its line, and one scene in two invented style genomes" width="100%">

<p align="center"><sub>Kinetic type (<code>pop</code>, <code>type</code>), an actor with <code>act: 'auto'</code>, and the same scene painted by two style genomes — styles written as data by <code>reely style invent</code>.</sub></p>

**Kinetic type** (`modules/kinetic.js`) sets a scene's `say` as moving type on its word timings — each word lands 0.05 s
before it is spoken, *starred* words larger and in the accent, the words the voice stresses heavier:

```js
{ say: 'Ice is just *solid water*. So why does it float?', kinetic: 'slam' }          // pop slam type wave stack split
{ say: '…', kinetic: { style: 'wave', emphasis: ['@float'], beat: 'beat' } }          // each word snaps to the beat
actor: { act: 'auto', x: 220, y: 1390, scale: 0.6 }                                     // poses from the say, lips from the voice
```

**Acting and lip-sync:** `act: 'auto'` builds the actor's pose track from the say (a greeting waves, a list counts, a
question thinks, an exclamation wows, "you" and "look" point); `lips` opens the mouth with the voice's level and
spectral centroid.

**Foley and spatial sound** (`modules/foley.js`): `foley: 'auto'` listens to the picture — the layout marks, the camera,
the tracks, the cuts, the world changes — and places synthesised taps, knocks, ticks, swishes and thumps at their exact
times, each panned where its cause is on screen and placed at its depth (`{ density, palette: 'paper' | 'glass' | … }`).

**A score that listens** (`modules/voicescore.js`): `voicescore: { follow: true }` makes the generative score thin its
pad under every phrase, play a pickup into each breath, and resolve a sentence that rises (a question) to a suspended
chord and one that falls home to the tonic. `reely narrate --groove beat` moves each phrase inside its silence and
stretches it by at most 6 % so the stressed syllables land on the beat.

**Music with a form, and the voice where it is** (`modules/musicform.js`, `modules/mic.js`): `music: { form: 'auto' }`
gives the generative score a shape — an intro, a build whose filter opens and whose arpeggio doubles into a riser, a
drop on the tension curve's peak (on its bar line, after a declared beat of silence the judge reads as on purpose, with
an impact under it) and a landing; `[[time, section], …]` or a scene's `form: { section: 'drop', at: '@word' }` writes
it, and `'@drop'` times the picture on it. The narrator's voice follows the shot: `mic: 'auto'` lifts the lows of a
close mic when a realistic camera frames a face and pans the speaker of a two-shot to where they stand (a small,
equal-power, mono-safe pan); `voiceColor: 'inside'` is your voice as you hear it in your head, `'tape'` as a recording
plays it back. A video without these keys sounds exactly as before.

**Style genomes** (`styles/_genome.js`, `tools/genome.py`): `//@style genome:zuba` paints a video with a style written as
data — palette, fonts, brush, shape, a background per mood, texture, motion, decoration, transition, title, mascot and
sound palette — through the same interface as the hand-written styles. `reely style invent --seed 7` makes one,
`reely style breed a b` crosses two (hand-written styles are read as approximations), and every write checks the
contrast bounds on all six moods.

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
`//@scenes`, a sound effect or pose that doesn't exist, an anchor that names a word the scene never says.

Or keep `./reely dev videos/cats.scene.js` open (http://127.0.0.1:4173): it rebuilds on every save, and beside the
preview it shows a **timeline** of the scenes (number, title, length, a thumbnail) and a **panel** for the scene you
click — title, background mood, the camera move, a realistic shot's light rig, set, size and angle, every block's labels
and numbers. A change in the panel is written into the scene file — exactly that value, the rest of the file byte for
byte — and the preview rebuilds and comes back to the same frame. Whatever the panel cannot place without guessing (a
value that is an expression, camera keyframes, a scene built by code) it shows read-only, with the reason.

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

## Nineteen styles, one interface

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
| `thermal` | a thermal receipt: 1-bit dot dither burned into paper, solid black lines, a red second colour, monospace print | Roll | light | Canvas 2D |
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
shared brushes, textures and a mascot builder that the twelve newest styles are built on.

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
      camera: 'push-in',                           // optional: see Camera, tracks and the beat
      setup(S) { /* once: timelines, physics, data */ return state; },
      draw(ctx, S, state) { /* pure function of S.t */ },
  } ],
  sfx: [{ t: 9.2, fx: 'pop', pitch: 1.1, gain: 0.8, pan: -0.5 },       // absolute seconds…
        { scene: 3, t: 1.2, fx: 'chime' }],                            // …or seconds into a scene. Omit sfx to let the director score it
  music: { scenes: { 6: { mood: 'tense' } }, stingers: { 0: 'rise', 8: 'bloom' } },
  captions: [{ w: 'A', t0: 0.6, t1: 0.71 }, …],    // word timestamps — or Reel.cues([[t0, t1, 'phrase'], …])
  beats: { 6: { intensity: 1 } },                  // optional override of the director's arc
  tracks: [{ id: 'moon', object: 'moon', keys: { x: [[0, 860], [40, 220]], y: 640 } }],   // layers across the cuts
  mix: { music: 0.42, fx: 1.5, voice: 1, duckDb: 9 },
});
```

Inside `draw`, the scene context `S` gives you:

| | |
|---|---|
| **time** | `S.t` (scene-local seconds) · `S.T` (global) · `S.dur` · `S.at('@word')` · `S.seg(a, b, ease)` · `S.vis(a, b)` · `S.keys([...])` · `S.tl` (timeline) · `S.timeScale` (1, or less in a short beat) |
| **randomness** | `S.rng(name)`: seeded, re-created per frame |
| **simulation** | `S.world(opts)`: fixed-step physics |
| **drawing** | `S.paint.fill / stroke / dot` (the style's native brush) · `S.char(ctx, pose, x, y, scale)` · `S.still(ctx, key, readyAt, draw)` |
| **context** | `S.ink` · `S.pal` · `S.beat` (the director's beat) · `S.stage` · `S.text(…)` and `S.mark(…)` (labels and figures the layout QA sees) |
| **camera and music** | `S.cam` (the camera at this frame) · `S.pulse` · `S.beatPhase` · `S.barPhase` · `S.drive(value, amount)` |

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
| `//@aspect` | | the frame: `9:16` (default, 1080×1920), `16:9` (1920×1080) or `1:1` (1080×1080); `--aspect` renders any file in another (see "Delivery and growth") |
| `//@series` | | a series' bible, `series/<name>.json`: its look, music, cast, set and opening laid under the file |
| `//@narration` | | a narration manifest `<name>.narration.json` written by `reely narrate` (audio + word timings: per-scene durations, captions and word anchors — see CLAUDE.md), or simply an audio file next to the scene file (`.mp3` `.wav` `.m4a` `.ogg` `.webm` `.flac`); it is embedded in the page, level-matched, and drives the ducking |
| `//@sfx` | | `off` stops the director from scoring sound effects automatically |
| `//@loop` | | `on`: a seamless loop — no opening wipe or closing fade, scene 1 cut in from the last scene, the sound's tail folded onto its head; `./reely loopqa` measures the seam |
| `//@motion` | | `classic` (default: the historic motion), `style` (the style's motion signature: its ease, overshoot, cadence and stagger) or a style id to borrow one; a video-level `motion: { … }` overrides fields |
| `//@autoplay` | | `on` or `off`: start playing on load (default on) |
| `//@outro` | | length of the fade at the very end, in seconds (default 0.45) |
| `//@loudness` | | the loudness the mix is mastered to, −24 to −9 LUFS (default −16); `reely qa` checks against it |
| `//@texture` | | `static`, `live` or `off`: the style's texture held still, moving, or not drawn (default: the style's own — `retro` static, the others live) |
| `//@deliver` | | `whatsapp` (16 MB), `tiktok`, `reels`, `shorts` (picture capped at 12 Mbit/s) or `<N>MB`: the size budget `reely check` and `reely qa` hold the video against |
| `//@analysis` | | `<name>.audio.json`, written by `reely analyze`: the soundtrack's level, bands, onsets and waveform per frame, read by `react` and `S.audio.*`; the build refuses it when the sound or the timing changed |
| `//@likeness` | | `<name>.likeness.json consent=yes`, written by `reely likeness` from one photo of a person who agreed: the tone, hair, eyes and face shape a person with `options: { likeness: true }` wears (realistic only); refused without `consent=yes`, with a name, or when the file was not written by the tool or was changed since |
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
| `lock` | `on` (default) nudges the tempo so every scene is a whole number of bars and every cut lands on a bar line; `off` keeps the tempo exactly as written (`reely narrate --grid` sets it and pads the scenes onto the bar instead) |
| `level` · `progression` | accepted and reserved: the score does not read them yet (set the music level with `mix: { music }`) |

With a narration manifest every scene lasts as long as its sentence. Without one the total length is
scenes × duration, or the sum of `//@durations`: `//@scenes 9` with `//@sceneDuration 70/9` is exactly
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
| **Signature sets** | `brushDab` `brushSweep` `waterDrip` · `paperRustle` `paperTear` · `neonBuzz` `neonFlick` · `crackle` · `bloop` `slide` · `squeak` `shine` · `boom` `swell` `glassPing` · `headTick` `printFeed` |
| **Moods** | `dreamy` `playful` `tense` `wonder` `calm` |
| **Stingers** | `rise` `hit` `bloom` `resolve` `question` `sparkle` |
| **Transitions** | `wipe` `iris` `dissolve` `brush` `tear` `cut` (a hard cut, no sound); `push` `slide` (`dir`: left right up down) and `match` `morph` (`from`, `to`) move the pictures |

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

### From a topic to a delivered file

The arc plans a video; the director tools make one, and stop only where a person is needed. `/direct "topic"` (a Claude
Code command) runs the whole path:

| step | command | what it does |
|---|---|---|
| **Concepts** | `reely concepts "Why do we yawn?" --deliver whatsapp` | three competing concepts — a thesis frame, a style or two worlds, a palette, the sound, a tension arc, loop or not, the rewind moment — scored on novelty (against `videos/.ledger.json`), cost (a style over the delivery budget scores 0, and the styles that fit are named) and fit; `--scaffold x --pick N` writes the scene file |
| **Direct** | `reely direct videos/x.scene.js --proxy-only` | narrate → build → check → perfect → render the proxy → qa → fingerprint, unattended; it stops at the first step that needs you, with an exit code per step and exactly what to fix |
| **Judge** | `reely judge` · `reely perfect` | ONE headline score against `judge.bar.json` (hook, motion, dead air, cost, loop seam, loudness arc, layout, the tension fit — graded by its correlation —, sync, eyetrace, the rewind moment, taste, the realism of every scene with a person), one line each with where and a fix (a diff of the scene file where it can be one), and a predicted-retention curve (a heuristic); `perfect` applies the five safe edits and lists the rest |
| **Look** | `reely eyetrace` · `reely tension` · `reely colorscript` | where the eye goes across every cut, the tension component of the score (designed against measured, and how far it moved the headline), the colour script as one strip |
| **Judge** | `reely judge` · `reely perfect` | ONE headline score against `judge.bar.json` (hook, motion, dead air, cost, loop seam, loudness arc, layout, the tension fit — graded by its correlation —, sync, eyetrace, the rewind moment), one line each with where; `perfect` applies the four safe edits and lists the rest |
| **Look** | `reely storyboard` · `reely eyetrace` · `reely tension` · `reely colorscript` | the board before any render (every scene's words, shot, edit and cheap frames), where the eye goes across every cut, the tension component of the score (designed against measured, and how far it moved the headline), the colour script as one strip |
| **Choose** | `reely variants --judge` · `reely poster` | N variants (style, palette, hook, pace, music, tension) rendered, judged and ranked (`--pick best` adopts one); the best frame as cover art |
| **Deliver** | `reely direct` · `reely encode` · `reely fingerprint --add` | the full record and its QA; the delivery file at its size budget (WhatsApp 16 MB, TikTok, Reels, Shorts, YouTube) with the poster as its cover art; the layout recorded so the next video does not repeat it |

`videos/yawn.scene.js` was made this way, from the topic to a 14.2 MB WhatsApp file judged 94/100.

### Delivery and growth

| | command | what it does |
|---|---|---|
| **Every frame** | `//@aspect 16:9` · `reely render x.scene.js --aspect 1:1` | the same scene file as a 1920×1080 or 1080×1080 video: written once in the 9:16 frame, its stage, boxes, actor, tracks and camera carried into the new frame zone by zone (the actor of a wide frame stands beside the stage); the 9:16 render is unchanged byte for byte |
| **Series** | `reely series new kitchen` · `//@series kitchen` · `reely series episode kitchen --topic "…"` | a bible — look, music, a cast, a set and light, an opening — laid under every episode's scene file; the next episode scaffolded and recorded |
| **What to make** | `reely topics` · `reely episode next kitchen --questions comments.txt` | a topic library ranked on novelty against what was delivered, fit, hook and demand; viewers' questions clustered and the most asked one scaffolded as the next episode |
| **What worked** | `reely analytics import stats.csv` | views and retention per second from the platform's export; `reely judge` then weighs each measure by how it went with retention (bounded, deterministic; `--no-analytics`) |
| **Time of day** | `reely variants x.scene.js --axes time` | a realistic video lit at dawn, by day, at golden hour or at night | Every recorded mp4
carries its own scene file: `reely reverse out/x/x.mp4` gives it back byte for byte.

What the director's tools show, on the yawn video:

<img src="docs/img/readme-tension.webp" alt="The yawn video's tension: the designed curve in yellow rising to the stop and breaking, against the measured motion and loudness" width="100%">

<p align="center"><sub><code>reely tension</code>: the designed curve (yellow) against what the picture and the sound do (white: motion in blue, the loudness of the mix less its voice in pink); the red bands are where they part. The plot is the judge's own measurement, and the tool prints what the fit is worth in the headline score.</sub></p>

<img src="docs/img/readme-colorscript.webp" alt="The yawn video's colour script: twelve frames turning from cool to hot and flipping cold after the stop, with their palettes and the tension curve" width="100%">

<p align="center"><sub><code>reely colorscript</code>: the picture heats with the curve and flips cold at the stop — the frames, the palette at each moment and the tension under them.</sub></p>

<img src="docs/img/readme-eyetrace.webp" alt="The yawn video's eyetrace: the first three scenes, four frames each with the predicted gaze path and a heat tile" width="100%">

<p align="center"><sub><code>reely eyetrace</code>: where the eye goes, frame by frame (the yellow path), and where it rests (the heat tile); a cut that makes it jump would be drawn as a red arrow.</sub></p>

## The example videos

<img src="docs/img/readme-videos.webp" alt="One frame of each example video: yawn, ice, sky, salt, seed, leaves, faceid and penguin" width="100%">

<p align="center"><sub>A frame of every video in <code>videos/</code> — flat, watercolor, papercut, dotmatrix and the realistic render mode.</sub></p>

| file | video | format | style | shows |
|---|---|---|---|---|
| `videos/seed.scene.js` | How Does a Seed Know Which Way Is Up? | 10 × 8 s = 80 s | `watercolor` | the proof video and the [live demo](https://office212.github.io/reely/demo/) |
| `videos/sky.scene.js` | Why is the sky blue? | 10 scenes, narration-timed ≈ 76 s | any | built with blocks only; style-agnostic: the file `styles.py` renders in all 19 styles |
| `videos/ice.scene.js` | Why Does Ice Float? | 10 scenes, narration-timed ≈ 73 s | `flat` + `arctic` | built with blocks only, narrated, every event anchored to a word |
| `videos/leaves.scene.js` | Why Do Leaves Change Colour? | 9 × 70/9 s = 70 s | `papercut` | a fractional scene length; timing read from the engine |
| `videos/salt.scene.js` | Why Is the Ocean Salty? | 12 × 7.5 s = 90 s | `flat` | a long format, sound scored entirely by the director |
| `videos/faceid.scene.js` | How Does a Phone See Your Face in the Dark? | 5 × 8 s = 40 s | `dotmatrix` | a short format written for one style's own helpers |
| `videos/penguin.scene.js` | How Do Penguins Survive the Cold? | 10 scenes, narration-timed ≈ 84 s | `realistic` | the realistic render mode: shots, a huddle of eight subjects, rack focus on words, blocks over shots |
| `videos/yawn.scene.js` | Why do we yawn? | 11 scenes, narration-timed ≈ 84 s (a recorded voice) | `flat` | the first video made end to end with `/direct` and `reely direct`: a tension curve, a colour script that heats the picture and flips it cold, a 0.6 s freeze with every sound cut, mix lanes that follow the heat; judged 94/100, delivered to WhatsApp at 14.2 MB |
| `videos/voice.scene.js` | Why Does Your Voice Sound Weird? | 11 scenes, narration-timed = 70 s | `realistic` | [the showcase](#the-showcase-every-stage-in-one-video): the speaking Vitruvian cast in four neural voices in three sets, coverage across a two-shot, blocks and kinetic type over shots, foley, voicescore, mix lanes on a tension curve, a rewind; judged 97/100 |
| `videos/rain.scene.js` | Why Does Rain Smell So Good? | 10 scenes, narration-timed = 79 s | `realistic` | [the second showcase](#the-second-showcase-made-in-the-studio), made in `reely studio` without code: a speaker on the street and on the sofa, rain that starts on a word, golden hour turning to twilight, a lamp switched on, breath in the cold, a pin on her face, a music form, voicescore, foley; judged 95/100 |

## Showreel

`showreel/` holds ten reference productions of rising difficulty, each built to prove one thing the engine can do.
`showreel/showreel.json` lists them; `reely showreel` builds, checks, renders the proxy, judges (and, for a loop, runs
`loopqa`) every one, unattended.

<img src="docs/img/readme-showreel.webp" alt="One frame of each of the ten showreel productions" width="100%">

<p align="center"><sub>The ten productions in <code>showreel/</code>: a noir loop, a neon hook, the droste ascent, halftone kinetic type, the camera, a neon match cut, a papercut beat, two worlds in pixel, the thermal receipt and the director's onion.</sub></p>

| # | production | thesis |
|---|---|---|
| 01 | `01-lighthouse` · Fog Signal | the seamless loop: a 12 s wordless noir loop, one beam turning through fog that only ever finds a ship that was there all along |
| 02 | `02-hit` · Your Heart Just Beat | the fifteen-second hit: one heart-monitor trace runs under every scene, the cuts fall on its spikes, and when it flatlines picture and sound go with it |
| 03 | `03-ascent` · The Ascent | the endless ascent: a door marked ENOUGH opens onto the same stairs, picture (droste) and tone (Shepard) rising for ever |
| 04 | `04-stop` · Stop | the countdown and the freeze: on "Stop" the strip becomes one printed comic panel, the drop held above the water while the voice runs on |
| 05 | `05-camera` · Why Is Thunder Late? | the camera-directed explainer: the camera flies with the light while the sound crawls along every frame until it reaches the house on "boom" |
| 06 | `06-matchcut` · Match Cut | the match-cut chain: sunlight changes shape seven times (sun, leaf, tree, flame, bolt, bulb, sun) and the picture never cuts |
| 07 | `07-pulse` · Pulse | the audio-reactive piece: the paper hills are the last two seconds of sound, and when the music stops, gravity stops |
| 08 | `08-twoworlds` · Two Worlds | two worlds: a sunset counted in pixels until the word "eye", soaked in watercolor from then on |
| 09 | `09-invented` · The Receipt Has No Ink | the invented style: `thermal`, bred from dotmatrix × retro and finished by hand, a 1-bit receipt burned by a print head |
| 10 | `10-director` · Why Do Onions Make You Cry? | the director piece: three concepts from a topic, one picked by its judged hook, then `reely direct`, unattended |

```sh
./reely showreel                  # all ten: build → check → proxy → judge (→ loopqa), one line per step, a table at the end
./reely showreel --only 03,07     # only these productions
./reely showreel --list           # what is there; runs nothing
```

Exit 0 when every selected production passes, 1 when one fails, 2 when it cannot run; the run is written to
`out/showreel/showreel.latest.json`. Proxy renders only (540×960): a run over all ten takes a while on a CPU.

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

1. **The format comes from the page:** its scenes and their lengths. Frame *k* of the video is the picture at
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

`--proxy` records the same video for looking and judging: the engine draws the stage at half scale itself (540×960,
nothing is drawn full-size and shrunk), encodes fast (crf 26, veryfast) into `out/<name>/<name>.proxy.mp4`, keeps its own
scene cache in `.proxy/` apart from the full record's `.record/`, and writes `proxy.latest.json`. About 3× faster per
frame than the full record; a realistic video uses the draft 3D quality. `reely judge` renders it when it is missing or stale.

### Only what changed is rendered

Every scene has a fingerprint, so a second `record.py` run renders only the scenes that changed and reuses the
other segments (`--no-cache` renders everything). Each run ends with the render time of every scene and writes it
to `out/<name>/render.latest.json`. Details: [docs/recording-and-qa.md](docs/recording-and-qa.md).

**The picture and the sound are cached apart** (stage 12). A scene's fingerprint holds only what its pixels depend on:
the mix (`mix`), the sound design, the foley and the score are not in it, so an edit to the sound re-renders no frame —
the soundtrack alone is bounced again (seconds). A function an engine module installs (the tension curve's caption pop)
is engine code, not the scene file's, so it no longer ties every scene to the whole file. `Reel.marks()` — what foley and
the QA ask a scene for — renders it only for what it reports: a 3D shot reports no box, so it is not lit (`qa.marking`),
and the soundtrack of a realistic video with `foley: 'auto'` bounces in about 18 s instead of over an hour. `reely judge`
judges a full record of exactly this build when there is one (measured at the proxy's size) instead of rendering a
proxy, and the realistic style's film grain holds still with the texture when the judge measures directed motion.

**The frame guard** (stage 11). `record.py` measures every frame it captures, on the pixels it hands the encoder,
and fails the run (exit 1) on a frame that is black or one flat colour outside the first and last 0.6 s, or — in a WebGL
style — on the **NaN mark**: the realistic style's final pass paints a pixel whose light is not a number (a shader's 0 / 0,
which WebGL would write as black or a clamp would hide as a sparkle) exact magenta, a colour its gamut never lets a real
pixel reach. One line per run of broken frames names the scene, the time and the frames; `render.latest.json` has them
under `guard`; a broken scene's segment is kept out of the scene cache, so the next record renders it again
(`--no-guard`: a frame meant to be black). The finished file must be the build's length — its frame count, its
container, its sound and the bounced soundtrack — or the record fails. `reely golden` fails a target with a NaN mark in a
sample, and `reely check` reports one as a broken frame. `tests/bases.scene.js` puts one face of every character base
(Vitruvian, MakeHuman, sculpted, stylized) into every golden run and every selftest (`tests/browser/bases.py`: lit, in
frame, unmarked, the same hash in any order and after a rebuild, and a change to one scene moves only that scene's
frame and the fingerprints of it and the scene after it).

### Several machines: shards

A long record splits across machines by scene, and the scene cache carries the work back (stage 23). Each machine has
a copy of the repository at the same revision (and the same ffmpeg):

```sh
./reely shard plan videos/salt.scene.js --n 3                       # the plan: the same on every machine, from the repository alone
./reely render videos/salt.scene.js --shard 2/3                     # on machine 2: its scenes into out/salt/.record/, nothing assembled
./reely cache export videos/salt.scene.js --out salt-2.tar          # its cached segments (+ shard 1: the soundtrack) as one tar
./reely render videos/salt.scene.js --merge salt-1.tar salt-2.tar salt-3.tar   # on one machine: the mp4, no frame rendered
```

The plan deals the most expensive scene first onto the least-loaded shard; a scene's cost is its frames × a weight
a frame (2D, the GPU styles, a realistic shot by the subjects it names), or the seconds an earlier record measured
(`--costs out/salt/render.latest.json` — give every machine the same file). A merge takes a segment only for the scene
whose fingerprint this build gives it, so a shard rendered from another revision is refused scene by scene, and it
fails naming any scene no shard brought. The picture of a merged file is the single-machine record's bit for bit; the
soundtrack is the bounce shard 1 made and carried in its cache, because Chromium's offline audio bounce is not
bit-stable from one bounce to the next (a sample in a thousand a step away). With the same bounce the file is the same
bytes — and a record whose scenes are all cached now reuses the soundtrack cached with them, so recording an unchanged
build twice gives the same file. `--cache-dir DIR` puts the cache elsewhere; `reely cache import` / `ls` move and list
it. `tests/browser/shard.py` records `tests/shard.scene.js` once on one "machine" and once as two shards and compares.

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
| `styles/*.js` | the nineteen style modules (`_kit.js` is the shared kit for the twelve newest; `_genome.js` paints a style written as data) |
| `styles/genomes/*.json` | style genomes (`reely style invent / breed`): palette, fonts, brush, shape, backgrounds, motion and sound as data |
| `styles/_cast.js` · `_gltf.js` · `_hair.js` · `_skin.js` | the realistic cast: the Vitruvian, MakeHuman, stylized and sculpted bodies, the facial rig, glTF models, strand hair, the skin model |
| `assets/` | the cast's committed models and maps (`vitruvian/` `makehuman/` `stylized/` `animals/`), each with its licence in `CREDITS.md` |
| `styles/realistic.js` · `styles/_models.js` | the realistic render mode: renderer, light rigs, lens, particles · the sculpting kit and the subjects |
| `blocks.js` · `objects.js` | the block catalog (comparison, flow, graph…) and the icon library every style draws in its own look |
| `modules/*.js` | nineteen engine modules bundled into every video: `series` `camera` `tracks` `beats` `motion` `tension` `loop` `morph` `worlds` `reactive` `droste` `timewarp` `multiplane` `colorscript` `kinetic` `foley` `voicescore` `sound` `synth` (`./reely catalog` lists what each reads and hooks) |
| `modules/*.js` | twenty engine modules bundled into every video: `camera` `tracks` `beats` `motion` `tension` `loop` `morph` `worlds` `reactive` `droste` `timewarp` `multiplane` `colorscript` `kinetic` `foley` `musicform` `voicescore` `mic` `sound` `synth` (`./reely catalog` lists what each reads and hooks) |
| `palettes.json` | twelve named palettes; every style takes any palette |
| `videos/seed.scene.js` | the proof video (watercolor, 10 × 8 s) |
| `videos/leaves.scene.js` | 9 scenes × 70/9 s = 70 s (papercut) |
| `videos/salt.scene.js` | 12 scenes × 7.5 s = 90 s (flat), scored by the director |
| `videos/faceid.scene.js` | 5 scenes × 8 s = 40 s, written for `dotmatrix` |
| `videos/sky.scene.js` | a style-agnostic video: `python build.py videos/sky.scene.js --style neon` |
| `fonts/` | woff2 files + `fonts.json` manifest (all SIL OFL, licences included) |
| `vendor/three.min.js` | Three.js r187 as one classic script (MIT), inlined only for the 3D styles |
| `videos/ice.scene.js` · `penguin.scene.js` · `yawn.scene.js` | block-built, narration-timed videos; `penguin` is the realistic example, `yawn` the first directed with `reely direct` |
| `showreel/` | the ten reference productions `reely showreel` builds, judges and loop-checks |
| `reely.py` | the command line: `new` `script` `narrate` `dev` `preview` `check` `render` `qa` `real` `catalog` `build`, plus every `tools/<name>.py` |
| `build.py` · `record.py` · `sheet.py` · `qa.py` · `styles.py` | bundle · render to mp4 (scene cache) · QA sheet + layout + encoding cost · QA of the recorded file · style contact sheet |
| `tools/` | `beats.py` (`reely beats`) · `loopqa.py` (`reely loopqa`) · `analyze.py` (`reely analyze`) · `tension.py` (`reely tension`) · `judge.py` (`reely judge`, the bar in `judge.bar.json`; `_fixes.py` its fixes, `retention.py` its retention curve) · `fairness.py` (`reely fairness`) · `perfect.py` (`reely perfect`) · `concepts.py` · `direct.py` · `fingerprint.py` · `reverse.py` · `colorscript.py` (`reely colorscript`) · `eyetrace.py` · `variants.py` · `poster.py` · `encode.py` · `genome.py` (`reely style`) · `groove.py` (`narrate --groove`) · `showreel.py` · `gallery.py` (the README's pictures) · `guide.py` (the complete guide, HTML + PDF) · `vitruvian.py` · `makehuman.py` · `stylized.py` · `bake_scan.py` · `animal_import.py` (the cast's offline asset builders) · `selftest.py` · `golden.py` · `_harness.py` (pixels and sound of a built page, for tests) · `_cost.py` (the encoding-cost estimate) |
| `tools/` | `beats.py` (`reely beats`) · `loopqa.py` (`reely loopqa`) · `analyze.py` (`reely analyze`) · `tension.py` (`reely tension`) · `judge.py` (`reely judge`, the bar in `judge.bar.json`) · `perfect.py` (`reely perfect`) · `concepts.py` · `direct.py` · `fingerprint.py` · `reverse.py` · `colorscript.py` (`reely colorscript`) · `eyetrace.py` · `variants.py` · `poster.py` · `storyboard.py` · `encode.py` · `genome.py` (`reely style`) · `groove.py` (`narrate --groove`) · `showreel.py` · `gallery.py` (the README's pictures) · `guide.py` (the complete guide, HTML + PDF) · `vitruvian.py` · `makehuman.py` · `stylized.py` · `bake_scan.py` · `animal_import.py` (the cast's offline asset builders) · `selftest.py` · `golden.py` · `_harness.py` (pixels and sound of a built page, for tests) · `_cost.py` (the encoding-cost estimate) |
| `tests/` | fixtures (small scene files that each pin one behaviour), `tests/unit/` (Node and Python), `tests/browser/` |
| `docs/` | the GitHub Pages site and the built demo; `realistic.md`, `recording-and-qa.md`, `realism-audit.md` |
| `CLAUDE.md` · `SKILL.md` | the working notes for agents: scene format, block / object / realistic / module catalogs, word anchors, layout QA · the craft: quality bar, workflow, motion and sound |

<details>
<summary><b>🧩 Engine modules: <code>Reel.extend</code> and the hook points</b></summary>

<br>

**Everything past the core plugs in the same way.** Every `modules/*.js` is bundled into every video (alphabetically,
after engine, audio, director, objects and blocks, before the style) and registers itself with `Reel.extend({ id,
order, about, keys, …hooks })`; a lower `order` wraps the rest (motion 10, tension 15, multiplane 18, droste 19, camera 20, beats 25, tracks 30, kinetic 35, loop 40, reactive 45, morph and worlds 50, synth 58, sound 60, foley 62, musicform 63, voicescore 64, mic 66, timewarp 95, colorscript 97). A scene file may
register one of its own above `Reel.video`:

```js
Reel.extend({
  id: 'horizon',
  about: 'a thin line across the world, under the blocks',
  under(ctx, S) { S.paint.stroke(ctx, [[120, 1300], [960, 1300]], { color: S.pal.accent, width: 6 }); },
});
```

The hook points of a frame, in capitals:

```
FRAME( the scene — or the outgoing and incoming scene through the mask → POST → texture → captions → TOP → QA → fade )
a scene: WORLD( background → UNDER → back actor → blocks → draw() → front actor → OVER → decorate ) → title → HUD
```

Besides these: `boot(env)` and `scene(S)` once, `anchors` (new `'@heads'`, so the build's anchor audit knows them),
`transition(i, tr)`, `validate(video, env)` (build time: one-line problems that name the scene and the key) and `qa(F)`
(extra boxes for the layout QA). Hooks obey the rule everything else does — pure functions of time — and an exception
names its extension (`extension 'camera' (world, scene 3): …`). A hook nobody uses costs nothing. The reference is the
extensions section of `engine.js`; `./reely catalog` lists the modules, what they read and which hooks they use.

</details>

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

**Canvas 2D for sixteen styles, WebGL for three.** 2D gives exact text, blend modes that map onto print and
paint (multiply is subtractive pigment), and offscreen compositing. The 3D styles render through
Three.js into their own canvas, which is blitted into the same frame, so titles, captions and transitions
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

### The layout checks

`reely check` also reads every box a scene reports on seven frames per scene (its first frame among them, and the poster frame t = 0), where the viewer sees it: through the
canvas transform (a turned box is judged by its quad) and through the camera. Each failure is one line that names the
scene, the time and the text, is outlined in red on the sheet and is listed in `layout.latest.json`; any one is exit 1.

| check | fails when |
|---|---|
| fit · box | a label is too wide at its smallest size, or leaves its block's rectangle or the frame |
| title · captions · labels · actor | the title, the caption chip, two labels or the actor overlap a figure or a label |
| tracks | an `over` or `hud` track covers a label (a `hud` one also the title); the line names the track |
| contrast | text has less than 3 : 1 against the pixels behind it, measured on the rendered frame |
| safe zones | a title, label, figure or caption is in the top or bottom strip, the button column or the side margin |
| mirrored | text is drawn under a negative scale and reads backwards |
| frame | a sampled frame is black, one flat colour or blown out |

Two more are warnings: *small text* (under 30 px on screen) and *offscreen* (text drawn into a private canvas, where
the QA cannot place it). A finding the camera causes ends with what the camera is doing at that moment. The same run
estimates the **encoding cost** before anything is recorded: per scene the mean difference of adjacent frames, the
predicted bitrate and the texture's share of it, and the projected size against `//@deliver`; a texture that moves
while nothing directed does is a warning (`texture boils: … — use //@texture static`).

### Automatic QA: `reely qa`

`./reely qa videos/ice.scene.js` runs the page checks above and then measures the recorded mp4: every frame (black,
flat, blown out, a brightness jump inside a scene, a picture frozen for 2 s), its size and bitrate per scene against
`//@deliver` (a deliverable over its budget fails, any file more than 4× over it), and the loudness (the target ± 1 LUFS
— −16 or `//@loudness`; true peak ≤ −1 dBTP; no clipped run of samples in the decoded audio). Findings name the scene and the time; exit code 1 on any error. Details:
[docs/recording-and-qa.md](docs/recording-and-qa.md).

### Testing: `reely selftest` and `reely golden`

Run `./reely selftest` after any change (`--quick`: no browser, a few seconds). It runs the unit tests
(`tests/unit/*.test.js` under `node --test`, `tests/unit/*_test.py`), bundles every fixture and every video, puts each
fixture in `tests/` through the layout QA and compares the outcome with what the fixture expects, and runs the browser
tests in `tests/browser/`, which measure real pixels and the real audio bounce through `tools/_harness.py`. A fixture
is a small scene file that pins one behaviour and says what it expects in a plain comment line:

```js
// expect: ok                                        it builds and the layout QA passes (the default)
// expect: layout-error covers the figure label      the layout QA fails with a line that contains this text
// expect: build-error unknown effect                the build fails with a problem that contains this text
```

`./reely golden` is the regression baseline: a hash of sampled frames of every video, of `sky` in every other style and
of every fixture, and a signature of each audio bounce that ignores Chromium's one-step rounding noise. `golden save`
writes it, `golden check` renders again and names every frame that changed (`--diff-dir` draws baseline | now | where),
`golden against main` says what the working tree changed in a temporary worktree, and `golden save --update 'sky@retro'`
accepts an intended change. CI builds every video and runs `reely selftest`, `reely catalog --check`, `styles.py`, the
layout QA of `sky` and `ice` and one realistic preview frame — in parallel jobs, so a pull request is checked in about a
quarter of an hour instead of the better part of one:

| run | what it checks |
|---|---|
| pull request | unit tests + every build + the catalog · the layout fixtures and browser tests in six shards (`reely selftest --only layout,browser --shard K/6`, balanced by `tests/ci-timings.json`) · styles and renders. The tests tagged `cast` (the heavy realistic people) only when the PR touches their files (`tools/ci_scope.py`) |
| push to `main` | `reely selftest --quick` and the catalog: the code already passed in its pull request |
| every night (and *Run workflow*) | everything: all six shards with the `cast` tests and the `SLOW` browser tests, styles and renders |

Tag a heavy realistic-character test with `// tags: cast` in a fixture's leading comment (`TAGS = ("cast",)` in a browser
test); `reely selftest --skip-tag cast` / `--tag cast` filter by it, `--plan` prints which shard runs what, and
`--timings tests/ci-timings.json` measures the seconds the shards are balanced by. Playwright's Chromium is cached between
runs (keyed on the Playwright version).

### The quality gate: `reely frames` and the realism grade

Every change to the realistic people is shown on the same three frames of a frozen fixture, `tests/quality.scene.js`:
a face close-up, a medium shot and a wide shot of the Vitruvian cast, written the way a user writes shots.
`./reely frames` draws them at full quality into `out/frames/now/`; `./reely frames against main --publish
docs/quality/stage-NN` renders the commit in a temporary worktree (before) and the working tree (after), draws
`compare.png` (before over after, each frame graded) and writes the half-size PNGs and `frames.md` that a pull request
shows. A frame that did not change says so (`same pixels`).

Each frame is graded for **character realism** (`tools/realism.py`, 0–100) from its pixels and from what the renderer
says it drew (`Reel.real.probe()`: the lens, the focus, the key light, every eye's place and size on screen — read-only,
it never moves a pixel). The parts: a portrait lens on a face, focus on the near eye, the key at three quarters, a key / fill ratio across the face,
catchlights shaped like the light, skin hue and its living variation, the skin's fine relief, natural eye size,
asymmetry, the blood in the nose and cheeks, flyaways off the hair's silhouette, unequal pupils, no dithered speckle — and, from the scene posed over 20 s without rendering
(`Reel.real.probeSeries`), a head that wanders, a drift that is not one sine, irregular blinks and saccades (never on a clock), a face that is never a mask, and a body that breathes, moves its weight and rests its fingers curled. A close-up
is graded on all of them, a medium shot on most, a far figure only on exposure and presence (and does not count).
`reely judge` grades every realistic video's people the same way, at full size, as its `realism` measure — a frame of
every scene whose shot has a person, reported per scene: graded (it earns weight × grade / 100 of the score), required,
and passing at 95. `reely fairness` grades twenty headshots across the nine skin tones (`tests/fairness.scene.js`) and
reports the spread: 12.9 points at the draft tier (the women with dark and deep skin lowest), held under a bound of 14. The stylized cast is never graded: it stays
stylized. The long program that raises this grade stage by stage is `PROGRAM.md`.

## Status

**Latest**

- ⚖️ **2026-12-08 · a harder judge.** `reely judge` grades the realism of **every** scene with a person (the shots read
  without drawing; per scene in `judge.latest.json`), adds a graded **taste** measure (weight 5: the cut rhythm — the
  scene lengths neither all equal nor only growing —, no `camera.size` three times running, no light rig or 2D camera
  move three times running), and gives every failed measure a **fix**: a unified diff of the scene file where the file
  can say it, else one line. Beside the score, a **predicted-retention curve** (`retention.latest.png`) — a heuristic
  from the hook, the motion, the silences, the shot lengths and the tension, not viewer data. `reely perfect` gains a
  fifth safe edit: `mix.lanes.music` written from the tension curve when the tension fit is weak (undone by `--undo`).
  `reely fairness` grades twenty Vitruvian headshots across the skin tones: 87.0…99.9 at the draft tier, a spread of
  12.9 — the women with dark and deep skin lowest (the face's modeling and flush) — now a test that holds it under 14.

- 🔊 **2026-12-07 · the delivery file passes its own QA.** After `reely encode --to whatsapp`, `reely qa` could fail on
  one line only: the true peak, −0.0 dBTP against the −1 limit. The mix leaves the recorder at −1 dBTP, but AAC
  overshoots it, and the lower the bitrate the more (≈ 1.4 dB at 64 kbit/s). `reely encode` now limits the sound to
  −1.5 dBTP before AAC (a look-ahead limiter at 4× the sample rate, no make-up gain), encodes it at the planned bitrate
  and measures it as `reely qa` does; still over −1 dBTP, the ceiling comes down and it is encoded again. Every encode
  copies that sound; a master that fits keeps its own unless it peaks over −1 (then only the sound is limited, the
  picture still copied). `encode.latest.json` has it under `sound`. `tests/unit/encode_test.py` mixes a master as
  record.py does (−16 LUFS, −1 dBTP, transients on the ceiling), shows that plain AAC at 64 kbit/s takes it past −1,
  and encodes it to 1 MB and for TikTok: `reely qa` passes both.
- 🎯 **2026-12-07 · one headline score.** The judge's score and `reely tension`'s correlation used to be two numbers that
  could disagree — a video at r 0.59 lost all of tension's points, one at 0.61 got all of them, and the plot measured
  on another picture than the score. Now the tension fit is a graded component of the one score: it earns nothing at
  r ≤ 0, its whole weight from r 0.8 and a straight line between (it still *passes* from 0.6), at weight 15 — as much
  as the hook, motion, dead air or layout. `judge.latest.json` carries the component (`points` of `of`, the score
  `without` it, how far it `moved` it) and `reely tension` became its diagnostic: it reads the judge's report of this
  build, or runs the judge, and plots the judge's own curves, so it prints the same r and how far it moved the headline.
  The loudness half is still the mix less its voice (`--with-voice` measures the whole mix, as before). Measured on
  every video before the weight was fixed (old score → new):

  | video | r | old | new | | video | r | old | new |
  |---|---|---|---|---|---|---|---|---|
  | `yawn` | 0.43 | 90.5 | 93.7 | | `08-twoworlds` | 0.51 | 80.0 | 85.2 |
  | `02-hit` | 0.47 | 90.0 | 94.0 | | `09-invented` | 0.79 | 100 | 99.9 |
  | `04-stop` | 0.70 | 90.0 | 88.8 | | `10-director` | 0.43 | 90.0 | 93.4 |
  | `05-camera` | 0.15 | 85.0 | 83.6 | | every other video | — | unchanged | unchanged |

  The videos without a curve (`ice`, `sky`, `salt`, `seed`, `leaves`, `faceid` and five productions) keep their
  score: holding them to the director's per-scene arc instead was tried, and it correlates with nothing anybody
  designed (r −0.21 … 0.23), costing them up to 16 points and three of them the bar — so it is there for a bar that
  wants it (`"arc": 1`), not the default. No video changes sides of the bar.
- 📘 **2026-12-06 · the complete guide.** Everything Reely does, in one book: `docs/reely-guide.pdf` (189 pages) and
  `docs/reely-guide.html` (one self-contained page, every picture inlined) — install, every
  command and its options, the scene file and every key, blocks, objects, the camera, tracks, styles, palettes, genomes,
  worlds, depth, colour, music, sound, narration, the realistic mode and its cast, QA, judging and directing, recording,
  the example videos, a map of every file and format, troubleshooting and licences. Written as parts in
  `docs/guide/parts/` and assembled by `python3 tools/guide.py` (`--no-pdf`), so it is redrawn with the tool.
- 🖼️ **2026-12-06 · the README, in pictures.** Every part of Reely now shows itself here: the nine blocks, the camera
  and tracks, worlds, morphs, droste, depth and the colour script, the realistic cast, kinetic type and style genomes,
  every example video, the ten showreel productions, and the director's tension, colour-script and eyetrace views of the
  yawn video. All of it is drawn from the repository by `python3 tools/gallery.py` (`--only cast`, `--list`): a frame
  cache keyed on each scene file, so after a change only the panels it touches are drawn again.
- ⏪ **2026-12-06 · the rewind moment, judged.** Every concept has named the beat a viewer would replay; now the video
  says it too — `rewind: '7:@brain.end'` (or `{ at, what }`) next to `scenes`, a global time the build checks — and
  `reely judge` verifies that something marks it: within 0.3 s before to 0.8 s after, the picture peaks at 3× the
  video's median motion, the sound swings 8 LU, or a freeze or a mute starts there. The yawn video's stop passes on all
  three (a 44× peak, a 14 LU swing, a freeze and a mute). Stillness that is designed is no longer punished: a stretch
  where the tension curve sits at 0.15 or under is no dead stretch, a `mix.mute` is neither dead air nor a loudness
  hole. `reely concepts --scaffold` writes the moment's line, ready to fill in.
- 🧑 **2026-12-06 · the Vitruvian people, closer.** `build: 'slim' | 'average' | 'heavy'` is a real body morph now:
  every point of the trunk and the limbs moves from the axis of the bones that carry it — the trunk most, the forearms
  and shins least, a heavy belly forward — and the shirt and trousers move with the skin. The feet wear shoes instead of
  black bare feet with toes; the scalp cap is feathered into a soft hairline instead of a hard line across the forehead;
  the elder's aged relief is lighter, so a cheek fold no longer reads as a scar. On the way: the models' quantized
  positions are turned to floats before any morph, because a 16-bit point pushed below zero wraps round into a spike.
- 📖 **2026-12-06 · the README, brought up to date.** All nineteen styles (`thermal` was missing from the table, the
  sheet and the site), new sections for [the cast](#the-cast) and for [kinetic type, foley, voicescore and style
  genomes](#type-foley-and-a-score-that-listens), the director's path [from a topic to a delivered
  file](#from-a-topic-to-a-delivered-file), every `reely` command in Quick start, Python 3.10, and the status as
  verified today.
- 👗 **2026-12-06 · the stylized cast, dressed.** A dress or a skirt on the stylized body is now real cloth: a mesh hung
  from the waist on the body's own outline, grown until it holds the hips, its hem by length (`mini knee midi`) and
  skinned to the pelvis and the thighs so it swings with the legs; the arms hang a little wider over it. The hands rest
  in a relaxed curl (`curl` 0…2; 0 lays them flat). And a video whose people are all stylized no longer carries the
  Vitruvian or MakeHuman bodies — `tests/stylized.scene.js` dropped from ≈ 15 MB of embedded models to 8.7 MB.
- 🆕 **2026-12-06 · lessons from the yawn video.** `reely tension` and the judge's tension measure now hear what the
  curve shapes — the mix less its voice stem — instead of a narrator who talks evenly through every arc (the yawn video:
  r 0.02 → 0.41; `--with-voice` for the old reading). `reely concepts` scores a style over the delivery budget 0 for
  cost, says that the judge would stop `reely direct` there, and names the styles that fit at that length (neon for an
  80 s WhatsApp video: 2.8× — flat, pixel, thermal and glossy fit). A `time` freeze that runs over a cut is a `!`
  warning in `reely check`, with the key that ends it by the cut.
- 🎬 **2026-12-06 · Why do we yawn?** The first video directed from a topic to a delivered WhatsApp file with the
  director tools alone (`videos/yawn.scene.js`, a recorded narration).
- 🧍 **2026-12-06 · the stylized cast** (`base: 'stylized'`): the Quaternius Universal Base Characters with painted
  outfits, hair from the pack and a procedural idle.

Last verified 2026-12-06 on Linux, Chromium, 4 CPU cores, no GPU: `reely selftest` passes all 312 of its checks (unit
tests in Node and Python 3.10, every build — the videos, the showreel and 103 fixtures — the fixtures' layout
expectations, the browser tests on real pixels and sound), and CI runs the same on every pull request. `yawn` was
recorded, judged 94/100 (90 before the tension fit was graded) and passes `reely qa`; the other example videos were last recorded on 2026-12-01, when all seven
passed `reely qa` and `styles.py` was green on every style. Numbers marked *2-CPU* are the author's earlier
measurements on a smaller box.

**Working**

- ✅ **Build:** under a second, byte-identical output; a broken scene file fails with every problem listed
- ✅ **Determinism:** identical pixels whatever the seek order, checked by `reely check` and `styles.py` for every style — including the realistic mode with fur, particles and haze
- ✅ **Videos as data:** nine blocks (`kinetic` the newest), 33 library objects, scenes of 1.5–60 s timed by their narration (short beats, `pace: 'tight'`), events anchored to words, beats and bars; a missing word fails the build, a misspelt anchor is answered with the spelling that works
- ✅ **Frame 0 is a picture:** block, title and actor can all be there on a scene's first frame, and the poster frame can skip the opening wipe
- ✅ **Layout QA:** fit, overflow, overlaps, contrast and the app-covered strips, measured on rendered frames through the canvas transform and the camera; mirrored, tiny and offscreen text; tracks over labels
- ✅ **Encoding cost:** the file size projected per scene against `//@deliver` before anything is recorded; `//@texture static` stops a boiling texture
- ✅ **Camera:** eleven named moves, keyframes aimed at what a scene shows, seeded shake, a move that runs on over a cut, motion blur; each style says whether its decoration rides with the world
- ✅ **Tracks:** layers on the video's timeline that live across cuts — keys, paths, follow, cycles in seconds or beats — under, over or on the hud
- ✅ **Beat grid:** exact for the generative score, measured from a music file by `reely beats` (NumPy only); beat, bar, onset and section anchors, `S.pulse`; cuts put on the bar by `narrate --grid` and `beats --snap`
- ✅ **Engine modules:** `Reel.extend` with its hook points and anchor heads; nineteen modules are built on it (series, camera, tracks, beats, motion, tension, loop, morph, worlds, reactive, droste, timewarp, multiplane, colour script, kinetic, foley, voicescore, sound, synth), and a scene file can add its own
- ✅ **Engine modules:** `Reel.extend` with its hook points and anchor heads; twenty modules are built on it (camera, tracks, beats, motion, tension, loop, morph, worlds, reactive, droste, timewarp, multiplane, colour script, kinetic, foley, music form, voicescore, mic, sound, synth), and a scene file can add its own
- ✅ **Regression harness:** `reely selftest` (unit tests, fixtures that declare their outcome, browser tests on real pixels and sound) and `reely golden` (sampled frames and audio bounces against a baseline); CI runs the selftest
- ✅ **Realistic render mode:** 23 subjects (the cast of seven among them), 8 sets, 10 light rigs, 8 kinds of particles, 9 camera moves; depth of field with rack focus on a word, volumetric light, motion blur, groomed hair and fur, a skin model, a cast with a facial rig, glTF model files, catchlights
- ✅ **Preview:** one frame in ≈ 1 s (2D) or ≈ 7.5 s (realistic)
- ✅ **Recording:** only changed scenes are rendered (ice after a one-scene edit: 33 s instead of 74 s); one browser per core; render time per scene; seed (80 s) in 1 min 43 s *2-CPU*
- ✅ **Automatic QA of the file:** black, flat, blown-out and jumping frames, frozen pictures, loudness and true peak
- ✅ **Sound:** synthesised effects and music, narration ducking, mastered to −16 LUFS (−16.0 to −16.2 measured on all seven videos)
- ✅ **Sound design and mix automation:** `sound: { beds, cues, samples }` from `Reel.synth` (bit-exact DSP: additive, noise, sub, swell, an endless Shepard rise that closes on itself, footsteps, cloth, room tone, a short room reverb, zero-crossing cuts of the narration); four buses with gain lanes, mutes, a tunable duck and stingers at any time; `reely render --stems`
- ✅ **Motion signatures:** `//@motion style` moves blocks, the actor, tracks and the camera the way each style's material moves (paper stops dead, rubber overshoots, pixels step on threes); `S.move` and `Reel.motion.*` for hand-built motion; `//@motion classic` is the historic pop, pixel for pixel
- ✅ **Loop mode:** `//@loop on` loops seamlessly in picture and sound; `reely loopqa` measures the seam and names every layer that does not close
- ✅ **Cuts that move:** `match` glues the outgoing scene's figure to the incoming one's and carries both pictures; `morph` turns one library object into another over that move (paths matched, colours in Lab); real `push` and `slide`; over tracks and captions ride the move correctly
- ✅ **Tension and audio-reactive visuals:** `tension: 'rise-break-release'` (or points, or per scene) drives the score's intensity, the camera's energy, the entrances, the captions' pop, the texture and the cuts' length; `reely analyze` measures the soundtrack once so `react: { camera: { shake: 'bass' }, block: { scale: 'onset' }, world: { freeze: 'silence' } }` and `S.audio.*` are pure lookups; `reely tension` plots designed against measured (the motion and the loudness of the mix less its voice: what the curve shapes) and shows what the fit is worth in the judge's one headline score
- ✅ **Living styles:** `worlds: [{ from: '2:0', style: 'pixel' }, { from: '3:@paint', style: 'watercolor', via: 'bloom' }]` (or a scene's `world:`) moves one video between styles — at a cut the cut is the change, inside a scene the scene is painted in both styles through a mask (bloom, pixelate, scan, paper-tear or any transition); fonts, palette, actor, captions, texture and camera follow the world on screen, and the QA and the cost estimate judge each world
- ✅ **Proxy, judge, perfect:** `reely render --proxy` draws the video at 540×960 about 3× faster; `reely judge` gives it one headline score against `judge.bar.json` (hook, motion, dead air, cost, loop seam, loudness arc, layout, the tension fit graded by its correlation, sync, eyetrace, the rewind moment — one line each, with where; designed stillness — a freeze, a mute, a calm the tension curve asks for — is never counted as dead); `reely perfect` applies the five safe fixes (static texture, tight pace, `land:`, re-narrate, music lanes from the tension curve) until the bar passes and lists the rest
- ✅ **Director tools:** `reely concepts` gives three competing concepts for a topic (style, palette, sound, tension arc, loop or not, rewind moment, scored; a style over the delivery budget scores 0 and the styles that fit are named); `reely direct` runs the pipeline unattended and stops with what to do; `reely fingerprint` refuses a layout already delivered (`videos/.ledger.json`); every recorded mp4 carries its scene file, and `reely reverse` restores it byte for byte or measures any other mp4 into a scaffold
- ✅ **Droste and time:** `droste: { frame: 'figure', depth: 4, zoom: 'loop', sound: 'shepard' }` puts the video inside its own phone screen, levels deep, turned (`rot`) or each level later (`lag`), and flies into it for ever with a Shepard rise that closes on itself; `time: [[clock, world, ease], …]` freezes, ramps, reverses and stutters the picture, the music and the effects (a tape-stop, varispeed, a looped grain) while the narration and captions keep the clock, and a scene's `rewind` runs the tape back under a VHS streak; a `time` freeze is a declared hold for `reely judge`, and one that runs over a cut is a warning
- ✅ **Multiplane and the colour script:** `planes: [{ depth: 0.12, object: 'mountain' }, { depth: 2.6, objects: [...] }]` stacks scenery in front of and behind a scene that moves with the camera by its depth, and `lens: { focus: [[0, 'leaves'], ['@cabin', 'figure']], aperture: 0.6, haze: { amount: 0.5 } }` racks focus over it (depth of field, bokeh, aerial haze; text stays sharp; papercut and origami cast paper shadows instead); `colorscript: 'auto'` grades the whole video along its tension curve — cool and soft when calm, hot and contrasty at the peak, warm and light in the release — or follows keys of palettes and grades, holding the grade back wherever a label would stop reading; `reely colorscript` paints the strip
- ✅ **Kinetic type and acting:** `kinetic: 'slam'` sets the say as type on its word timings (pop slam type wave stack split; emphasis, stress measured in the voice, beat snapping); `actor: { act: 'auto' }` acts the say by rules and moves the lips with the voice
- ✅ **Foley, spatial sound and a score that listens:** `foley: 'auto'` places taps, ticks, swishes and thumps where the picture moves and pans each where its cause is; `voicescore: { follow: true }` thins the score under phrases, fills the breaths and answers a question with a suspended chord; `narrate --groove` puts stressed syllables on the beat
- ✅ **Music with a form, and the voice where it is:** `music: { form: 'auto' }` plays an intro, a build into a riser, a drop on the tension peak after a declared silence and a landing (`'@drop'` times the picture on it); `mic: 'auto'` gives a close shot of a face a close mic's lows and pans the speaker of a two-shot where they stand; `voiceColor: 'inside' | 'tape'`
- ✅ **Style genomes:** `reely style invent / breed` writes a visual style as data (`styles/genomes/`), contrast-checked on every mood, painted through the same interface as the hand-made styles (`//@style genome:zuba`)
- ✅ **Eyetrace, variants, poster, delivery:** `reely eyetrace` predicts the gaze across every cut and flags a jump; `reely variants --judge` ranks N variants of one file; `reely poster` picks the cover frame; `reely encode` makes the delivery file at its size budget (two-pass, the sound true-peak limited so the file passes `reely qa`, the script carried over)
- ✅ **The director's eye:** `punch: 'auto'` jump-cuts closer on the stressed words, `coverage: ['wide', 'close']` cuts between angles on the phrases (the realistic camera's views and sizes too), `insert: { at: '@word', object | block | shot }` cuts away while the narration runs on; `reely storyboard` draws the board before any render; a realistic video's hook opens closer
- ✅ **The cast:** the Vitruvian people (CC0, CharMorph; a face rig that speaks and acts), MakeHuman bodies with scanned skin detail, the stylized game bodies with painted outfits, hung skirts and relaxed hands, sculpted people and licensed animals — every model offline, every licence in `CREDITS.md`
- ✅ **Showreel:** ten reference productions in `showreel/`, built, checked, rendered as proxies and judged unattended by `reely showreel`
- ✅ **Format and palettes:** any scene count and length; twelve named palettes, every style takes any of them

**Not there yet**

- 🐧 **Realistic is a render look, not photography or character animation.** Sculpted subjects with groomed hair and a facial rig that speaks and acts, but a close-up face is a lit sculpture, not a photograph. [docs/realistic.md](docs/realistic.md) compares it plainly with a reference clip.
- 🐢 **Realistic is slow without a GPU:** 2–6 s per frame at full quality, 77 minutes for the 84 s example. `--gpu` is implemented for all three 3D styles and still untested on real GPU hardware.
- 🗣️ **The penguin example has no voice:** its word timings are estimated (`reely narrate --estimate`); record a narration to replace them.
- 🎨 **More styles are planned.** Nineteen cover nineteen videos with no repeat (sixteen without the GPU styles), and `reely style invent` / `breed` writes new ones as genomes; the goal is fifty hand-made ones.
- 📉 **Live 60 fps at full 1080×1920 is not reached on a CPU.** The adaptive governor keeps playback usable by lowering the resolution; recording is unaffected.
- 🥁 **Most example videos predate the 2D camera, tracks, the beat grid, sound design, motion signatures, loop mode, match cuts, morphs, reactive visuals, living styles, droste, multiplane;** the fixtures in `tests/` and the showreel use them, and `yawn` uses tension, a time freeze, sound beds, mix lanes and a colour script. A sound bed from an audio file (`file:`) is not built: beds are synthesised.

**Next** (planned, in no promised order)

- **The thesis key:** `thesis: '…'` next to `scenes` — the video's one sentence, which `reely check` and the judge would read back against the scenes.

**Shelved** (on hold, may come back later)

- **The realistic Sphynx cat and Akhal-Teke horse** (Animal Animator, CC BY 4.0, through `tools/animal_import.py`): the
  `cat` stays sculpted and the `horse` plays Quaternius's CC0 model (`assets/animals/README.md`).

## Troubleshooting

| symptom | cause and fix |
|---|---|
| `pip install` stops with *externally-managed-environment* | the system Python is protected (PEP 668): use the virtual environment from [Quick start](#quick-start) |
| `BUILD FAILED` with a list | every problem is listed at once: fix the named `//@` key, colour, font, sound effect or pose and rebuild |
| *node not found — structural validation skipped* | not an error: meta, fonts and files were still checked. Install Node for the deeper check of titles, scenes, effects and poses |
| the browser can't be found | run `playwright install chromium`, or point `--chrome` (or `REELY_CHROME`) at any installed Chrome or Chromium |
| `ffmpeg` not found | `record.py` needs `ffmpeg` (and `ffprobe`) on the `PATH`; `build.py`, `sheet.py` and `styles.py` do not |
| a record was interrupted | nothing is lost: run the same command with `--resume` |
| the record is very slow | check the first lines of output for the worker count and renderer; a GPU style on CPU should say *draft*. Record in `--scenes` chunks, detached |
| *recording in draft quality* | a GPU style on a software renderer: add `--gpu` on a machine with a GPU, or `--stage3d full` to force full quality on the CPU |
| a realistic record takes an hour | expected on a CPU: rehearse with `--quality draft`, look at single frames with `reely preview`, and rely on the scene cache — only edited scenes are rendered again |
| `BUILD FAILED` … *cannot read the anchor* | an anchor's parts come in one order, `@phrase[#n][.end][±s]`; the message gives the spelling that works |
| *scene N lasts 1.8 s — intentional short beat?* | a warning, not an error: keep it if the beat is meant, otherwise merge the scene with its neighbour |
| *the cut into scene N is off the bar grid* | the video times something to the beat: `./reely narrate <file> --grid bar` (or `beat`) pads each tail onto the next line |
| `'@beat'` fails: *has no beat grid* | a `//@music file=` track needs one: `./reely beats <file>` writes `<name>.beats.json`, then add `//@beats <name>.beats.json` |
| *texture boils* in `reely check` | a moving texture costs bitrate where nothing is directed: `//@texture static`, or `texture: { accent: … }` for one beat |
| a layout error ending in *— the camera … at this time* | the camera carries a label into a margin or under the captions at that moment: zoom less, or `frame` the target with a lower `fill`; a figure cropped on purpose: `crop: true` on that key |
| `BUILD FAILED` … *unknown key* / *is planned and not built yet* | a key of the video, a scene or `mix` that nothing reads: fix the spelling it suggests, or leave the planned key out |
| `BUILD FAILED` … *written like a clock's seconds* | `'9:00'` is scene 9, not 9 minutes: write `'9:0'` / `'9:@start'`, or seconds (`540`) |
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
