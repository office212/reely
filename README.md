<div align="center">

<a href="https://office212.github.io/reely/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/hero-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/img/hero-light.svg">
  <img src="docs/img/hero-light.svg" alt="Reely: write the video as data, get a finished one back" width="100%">
</picture></a>

<br>

<a href="#see-it"><img src="docs/img/reel.webp" alt="Six Reely videos playing side by side, each a different look: papercut soda bubbles, a neon signal racing down a nerve, an isometric glass of tap water, pixel art counting in squares, a watercolor bee visiting a thousand flowers, a dot-matrix face scan" width="100%"></a>

<sub>Real renders, not mock-ups: six videos from <code>videos/</code> and <code>showreel/</code>, six looks, every frame a pure function of time.</sub>

<br><br>

### Explainer videos for Shorts, Reels and TikTok, written as data.

A title, a sentence and a block per scene, and Reely does the rest: the voice, the captions, the motion,<br>
the camera, the cuts, the music, a QA sheet, a score against a bar, and a file that fits the platform.

<br>

[![Website](https://img.shields.io/badge/website-office212.github.io%2Freely-ff5e8a?style=flat-square)](https://office212.github.io/reely/)
[![Live demo](https://img.shields.io/badge/▶_live_demo-8a6cff?style=flat-square)](https://office212.github.io/reely/demo/)
[![Guide](https://img.shields.io/badge/guide-219_pages-ffb347?style=flat-square)](docs/reely-guide.pdf)
[![Status: beta](https://img.shields.io/badge/status-beta-28c8a0?style=flat-square)](#status)
[![License: MIT](https://img.shields.io/badge/license-MIT-3ec7ff?style=flat-square)](LICENSE)

**[Quick start](#quick-start)** · [Styles](#twenty-two-styles-one-interface) · [Studio](#the-studio-no-code) · [Blocks](#the-authoring-layer-videos-from-blocks) · [Camera](#camera-tracks-and-the-beat) · [Director](#the-director) · [Commands](#command-reference) · [Status](#status)

</div>

<br>

## See it

<table>
<tr>
<td width="58%" valign="middle">

**One scene of a scene file** (`videos/fizz.scene.js`, scene 3):

```js
{ bg: 'night', title: 'Bubbles need a *seed*',
  transition: { type: 'liquid', dir: 'up' },
  say: 'But a bubble cannot start from nothing. ' +
       'It grows on a tiny scratch or a speck of dust.',
  block: { type: 'liquid', container: 'glass',
           level: 0.65, color: 2, bubbles: 26,
           label: 'a scratch in the glass',
           fillAt: '@grows', fill: 1.4 } },
```

**→ what Reely makes of it.** A liquid wipe brings the scene in; the narrator
speaks the line and the captions follow it word by word; the glass fills on
the word *grows*, its surface sloshing, bubbles rising off the scratch; the
music ducks under the voice and foley lands on every move. The scene lasts
exactly as long as its sentence. No canvas code, no keyframes, no stopwatch.

</td>
<td width="42%" align="center" valign="middle">
<img src="docs/img/demo.webp" alt="The fizz scene playing: an empty glass fills with yellow soda on the word grows, bubbles rising, under the title Bubbles need a seed" width="300">
</td>
</tr>
</table>

<p align="center">
<a href="https://office212.github.io/reely/demo/"><b>▶ Play a whole video in your browser</b></a> — one HTML file, works offline
&nbsp;·&nbsp; <a href="docs/reely-guide.pdf"><b>📘 The complete guide</b></a> (21 chapters, <a href="docs/reely-guide.html">as one page</a>)
</p>

<br>

### One file, every look

<div align="center">

<a href="#twenty-two-styles-one-interface"><img src="docs/img/styles-wall.webp" alt="A wall of 24 tiles: the same video, videos/sky.scene.js, drawn in every stylised look — flat, watercolor, papercut, neon, noir, pixel, halftone, woodcut, origami, isometric, blueprint, chalkboard, glossy, glass, stained glass, retro, swiss, thermal, dot matrix, line art, riso, space, three3d and an invented genome — each tile turning through three moments" width="100%"></a>

<sub>The same scene file in every style: <code>//@style neon</code> is the only line that changes. Invent more with <code>reely style invent</code>.</sub>

<br><br>

<img src="docs/img/palettes.svg" alt="The palettes of palettes.json as swatch cards: sunset, ocean, forest, candy, desert, aurora, mono, vintage, electric, berry, citrus, arctic, jewel, editorial, pastel, duotone, luxe and mintcoral" width="100%">

<sub>Eighteen palettes, one <code>//@palette</code> line each — or <code>key=value</code> colours of your own.</sub>

</div>

<br>

### What's inside

<table>
<tr>
<td width="50%" valign="top">
<a href="#the-authoring-layer-videos-from-blocks"><img src="docs/img/card-blocks.webp" alt="Three blocks: a figure, a comparison and a cutaway" width="100%"></a>
<h4>🧱 Blocks, not canvas code</h4>
<p>Figures, comparisons, cutaways, flows, counters, timelines, zooms, graphs, kinetic type and pins. Each lands on the word that names it (<code>at: '@ice'</code>), laid out and checked for you.</p>
</td>
<td width="50%" valign="top">
<a href="#camera-tracks-and-the-beat"><img src="docs/img/card-camera.webp" alt="Three clips: a camera move on a thunderstorm, a paper fold cut, a zoom-through cut" width="100%"></a>
<h4>🎥 A camera and cuts that move</h4>
<p>Push-ins, whips, orbits and keyframes aimed at what matters; layers that live across cuts; folds, page curls, match cuts and morphs between scenes.</p>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="#type-foley-and-a-score-that-listens"><img src="docs/img/card-type.webp" alt="Three clips of kinetic type: words slamming in on the narration, a halftone comic title, a neon line" width="100%"></a>
<h4>🔤 Kinetic type on the voice</h4>
<p>Every word lands as it is spoken: pop, slam, type, wave, stack, split. Stressed words measured in the voice set heavier; one-word captions for the feed.</p>
</td>
<td width="50%" valign="top">
<a href="#particles-liquid-and-light"><img src="docs/img/card-fx.webp" alt="Three clips: confetti bursting over a million-views counter, a lava lamp beside a glass, petals blowing past a tree" width="100%"></a>
<h4>✨ Particles, liquid and light</h4>
<p>Confetti on a word, sparks, snow, petals; a glass that fills and sloshes; a shine across a block, a lens flare. Closed-form physics: any frame on its own, always the same.</p>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="#beyond-the-camera-worlds-morphs-droste-depth-and-colour"><img src="docs/img/card-loop.webp" alt="Three clips: a noir lighthouse that loops seamlessly, a video that contains itself, paper hills pulsing on the beat" width="100%"></a>
<h4>♾️ Loops, droste and the beat</h4>
<p>Seamless loops measured at the seam, a video inside itself, a beat grid that cuts, pulses and snaps type to the music.</p>
</td>
<td width="50%" valign="top">
<a href="#the-voice"><img src="docs/img/card-sound.webp" alt="The tension curve of a video against its measured motion and loudness" width="100%"></a>
<h4>🔊 A voice, a score and a mix</h4>
<p>A neural narrator offline; a generative score with a form and a drop, one that listens to the voice; foley from the picture, spatial sound, a master at −16 LUFS.</p>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="#the-studio-no-code"><img src="docs/img/card-studio.webp" alt="Reely Studio: the whole video's fields and the jobs that make it" width="100%"></a>
<h4>🖱️ A studio, no code</h4>
<p>A topic → three concepts → scene cards → narrate, check, judge, render, encode. Saves rewrite only the values you touched.</p>
</td>
<td width="50%" valign="top">
<a href="#the-director"><img src="docs/img/card-judge.webp" alt="A QA contact sheet: forty frames of the seed video with timings" width="100%"></a>
<h4>🎬 A director and a judge</h4>
<p>Three concepts per topic, a QA sheet, a score against a bar with a fix for every failure, <code>reely perfect</code> to apply them, and delivery at the platform's size.</p>
</td>
</tr>
</table>

<p align="center"><sub>Also: 9:16, 16:9 and 1:1 from one file · living styles that change mid-video · multiplane depth and a lens · a colour script on the tension curve · series bibles · shards across machines · a <a href="#the-realistic-render-mode">realistic 3D mode</a> (frozen).</sub></p>

<details>
<summary><b>Full contents</b></summary>

<br>

- [See it](#see-it)
- [Everything Reely can do](#everything-reely-can-do) (the feature map: ten areas, every feature one line)
- [Quick start](#quick-start) (install, the first commands)
- [The studio (no code)](#the-studio-no-code) (what its cards edit, what still needs the file)
- [The authoring layer: videos from blocks](#the-authoring-layer-videos-from-blocks)
- [Camera, tracks and the beat](#camera-tracks-and-the-beat)
  - [Beyond the camera: worlds, morphs, droste, depth and colour](#beyond-the-camera-worlds-morphs-droste-depth-and-colour)
  - [The director's eye: an edit inside a scene, and the storyboard](#the-directors-eye-an-edit-inside-a-scene-and-the-storyboard)
- [The voice](#the-voice) (the neural narrator, phonemes, lip-sync)
- [Type, foley and a score that listens](#type-foley-and-a-score-that-listens) (kinetic type, acting, foley, voicescore, style genomes)
  - [Music with a form, silence and the voice in the room](#music-with-a-form-silence-and-the-voice-in-the-room) (stage 19)
- [Make your first video](#make-your-first-video) (from a topic to an mp4, step by step)
- [Twenty-two styles, one interface](#twenty-two-styles-one-interface)
  - [Twelve palettes](#twelve-palettes) · [A different style for every video](#a-different-style-for-every-video) · [Variety](#variety-no-two-styles-look-alike) · [Writing a new style](#writing-a-new-style)
- [The scene file](#the-scene-file) (meta keys, the scene context, vocabulary, fonts)
- [The director](#the-director) (the arc; from a topic to a delivered file)
  - [The harder judge](#the-harder-judge) (stage 21) · [Delivery and growth](#delivery-and-growth) (stage 22)
- [The realistic render mode](#the-realistic-render-mode) (frozen: shots, subjects, sets, light, lens)
  - [The showcase: every stage in one video](#the-showcase-every-stage-in-one-video)
  - [The cast](#the-cast) (Vitruvian, MakeHuman, stylized and sculpted people; licensed animals)
  - [Faces, hair, skin, cloth, sets, camera and post](#faces-hair-skin-cloth-sets-camera-and-post) (stages 1–10)
  - [People who gesture and react](#people-who-gesture-and-react) (stages 14–15)
  - [Bodies in the set](#bodies-in-the-set) (stage 16)
  - [The world alive](#the-world-alive) (stage 17)
  - [Graphics in the world](#graphics-in-the-world) (stage 18)
  - [A likeness, with consent](#a-likeness-with-consent) (stage 24)
- [Command reference](#command-reference) (all 42 `reely` commands and their key flags)
- [The example videos](#the-example-videos) · [Showreel](#showreel) · [The player](#the-player)
- [Recording](#recording) (capture, the scene cache, shards, long records, the 3D tiers)
- [How it works](#how-it-works) (files, engine modules, architecture decisions, the QA sheet, `reely qa`, the tests)
- [The quality program](#the-quality-program) (stages 0–25, their PRs and the realism grade)
- [Test it with an AI agent](#test-it-with-an-ai-agent)
- [Status](#status) · [Troubleshooting](#troubleshooting) · [Publishing the demo](#publishing-the-demo) · [License](#license)

</details>

---

## Everything Reely can do

Ten areas; open each list for every feature, one line each, linked to where it is explained.

<table>
<tr>
<td width="33%" valign="top">

### ✍️ Authoring
A video is data: a title, a sentence and a block per scene, timed by the narration, anchored to its words.<br>
→ [Blocks](#the-authoring-layer-videos-from-blocks) · [Scene file](#the-scene-file)

</td>
<td width="33%" valign="top">

### 🎨 2D styles and motion
Twenty-four styles, eighteen palettes, genomes that invent more; motion signatures, worlds that change style mid-scene.<br>
→ [Styles](#twenty-two-styles-one-interface)

</td>
<td width="33%" valign="top">

### 🎥 Camera and time
A virtual camera, layers across cuts, the beat grid, droste, depth planes, freezes and rewinds.<br>
→ [Camera](#camera-tracks-and-the-beat)

</td>
</tr>
<tr>
<td valign="top">

### 🔊 Sound and music
A neural narrator, a generative score with a form that listens to it, foley, beds, mix lanes, all mastered to −16 LUFS.<br>
→ [Voice](#the-voice) · [Sound](#type-foley-and-a-score-that-listens)

</td>
<td valign="top">

### 🧍 Realistic mode and cast
Lit 3D shots through a lens; people who speak, gesture, react, walk, sit and hold things in a world that changes.<br>
→ [Realistic](#the-realistic-render-mode) · [Cast](#the-cast)

</td>
<td valign="top">

### 🎬 The director and the edit
A topic in: three concepts, an arc, a storyboard, punch-ins, coverage and B-roll, unattended to the file.<br>
→ [Director](#the-director) · [Edit](#the-directors-eye-an-edit-inside-a-scene-and-the-storyboard)

</td>
</tr>
<tr>
<td valign="top">

### ⚖️ Judging and QA
One headline score, a fix for every failure, predicted retention, layout and file QA, a fairness set across skin tones.<br>
→ [Judge](#the-harder-judge) · [QA](#automatic-qa-reely-qa)

</td>
<td valign="top">

### 📦 Delivery and growth
9:16, 16:9 and 1:1 from one file; size budgets, cover art, series, a topic library, analytics.<br>
→ [Delivery](#delivery-and-growth)

</td>
<td valign="top">

### 🛠️ Infrastructure
Frame-exact rendering, a scene cache, shards across machines, a live editor, golden baselines, CI.<br>
→ [Recording](#recording) · [Tests](#testing-reely-selftest-and-reely-golden)

</td>
</tr>
<tr>
<td colspan="3" valign="top" align="center">

### 🖱️ The studio
A no-code, accessible, installable app over all of it: a question in, three ideas, scenes as cards, the delivery file out. → [Studio](#the-studio-no-code)

</td>
</tr>
</table>

<details>
<summary><b>✍️ Authoring — every feature</b></summary>

<br>

- Scenes as data: `title`, `say`, `bg` and a block per scene, no canvas code → [blocks](#the-authoring-layer-videos-from-blocks)
- Ten blocks: `figure` `comparison` `cutaway` `flow` `counter` `timeline` `zoom` `graph` `kinetic` `pin`; several per scene with `slot` / `box` → [blocks](#the-authoring-layer-videos-from-blocks)
- 33 library objects drawn by every style in its own look (`sun` `globe` `molecule` `wave` …) → [blocks](#the-authoring-layer-videos-from-blocks)
- Narration first: a scene lasts as long as its sentence (1.5–60 s), `pace: 'tight'`, `lead` / `tail`, short beats → [blocks](#the-authoring-layer-videos-from-blocks)
- Word anchors anywhere a time goes (`'@word#2.end+0.3'`, `'4:@bounce'`); a missing word fails the build → [blocks](#the-authoring-layer-videos-from-blocks)
- `land:` ends an entrance on the word; `at: 0` / `enter: 'none'` and `intro: false` make frame 0 a picture → [blocks](#the-authoring-layer-videos-from-blocks)
- The narration manifest (`reely-narration/1`): same manifest, same durations, captions and anchors → [the voice](#the-voice)
- A 2D actor per style with seven poses, `act: 'auto'` and lips from the voice → [type and acting](#type-foley-and-a-score-that-listens)
- Meta keys validated at build; an unknown key fails with a did-you-mean → [meta keys](#meta-keys)
- The escape hatch: `draw(ctx, S)` with seeded randomness, physics, the style's brushes → [the scene file](#the-scene-file)
- `Reel.extend` modules a scene file can register itself → [how it works](#how-it-works)
- 29 bundled font families, embedded offline → [the scene file](#the-scene-file)
- A live editor beside the preview (`reely dev`), and the no-code [studio](#the-studio-no-code)

</details>

<details>
<summary><b>🎨 2D styles and motion — every feature</b></summary>

<br>

- Twenty-two styles: twenty-one stylised (two of them WebGL) plus `realistic` → [styles](#twenty-two-styles-one-interface)
- Twelve palettes, any style takes any palette → [palettes](#twelve-palettes)
- A style per title for a series (`styles.py --assign`) → [a style for every video](#a-different-style-for-every-video)
- Style genomes: `reely style invent / breed / distance`, contrast-checked → [genomes](#type-foley-and-a-score-that-listens)
- Writing a new style on the shared kit → [writing a style](#writing-a-new-style)
- Motion signatures: `//@motion style` (each material moves its own way) → [the scene file](#meta-keys)
- Living styles: `worlds` / `world:` change style at a cut or inside a scene (bloom, pixelate, scan, paper-tear) → [beyond the camera](#beyond-the-camera-worlds-morphs-droste-depth-and-colour)
- Cuts that move: `push` `slide` `match` `morph`, and `into` (fly into a target) → [beyond the camera](#beyond-the-camera-worlds-morphs-droste-depth-and-colour)
- Premium cuts: `fold` `curl` `shape` `liquid` `zoom` `flash` `panels` `stripes`, a `fold` block (gatefold, accordion, corner) and `rack: '@word'` → [beyond the camera](#beyond-the-camera-worlds-morphs-droste-depth-and-colour)
- Kinetic type: `pop` `slam` `type` `wave` `stack` `split` → [kinetic type](#type-foley-and-a-score-that-listens)
- The colour script: `colorscript: 'auto'` grades the video along its tension → [beyond the camera](#beyond-the-camera-worlds-morphs-droste-depth-and-colour)
- `//@texture static | live | off` and moving-texture accents, for the bitrate → [blocks](#the-authoring-layer-videos-from-blocks)
- Captions: the chip (every word ≥ 4.5 : 1), one word at a time (`captionStyle: 'word'`), two or three (`'phrase'`), a mark on *starred* words → [captions](#captions)

</details>

<details>
<summary><b>🎥 Camera and time — every feature</b></summary>

<br>

- Eleven named moves, keyframes aimed at marks (`look`, `frame`), shake, `continue`, motion blur, `crop: true` → [camera](#camera-tracks-and-the-beat)
- Tracks: layers on the video's timeline that live across cuts (`under` `over` `hud`, keys, paths, follow, cycles) → [camera](#camera-tracks-and-the-beat)
- The beat grid: exact for the score, measured from a music file; `'@beat'` `'@bar#2'` `'@drop'` anchors, `pulse:` → [camera](#camera-tracks-and-the-beat)
- `narrate --grid bar` and `beats --snap` put the cuts on the bar → [camera](#camera-tracks-and-the-beat)
- Multiplane depth and a lens: rack focus, bokeh, aerial haze → [beyond the camera](#beyond-the-camera-worlds-morphs-droste-depth-and-colour)
- Droste: the scene inside itself, an endless zoom with a Shepard rise → [beyond the camera](#beyond-the-camera-worlds-morphs-droste-depth-and-colour)
- Time as material: freeze, ramp, reverse, stutter, a scene's VHS `rewind` → [beyond the camera](#beyond-the-camera-worlds-morphs-droste-depth-and-colour)
- Loop mode (`//@loop on`) and `reely loopqa` → [meta keys](#meta-keys)
- The tension curve drives the score, the camera, the entrances, the cuts and the colour → [beyond the camera](#beyond-the-camera-worlds-morphs-droste-depth-and-colour)
- Audio-reactive visuals from `reely analyze` (`react`, `S.audio`) → [beyond the camera](#beyond-the-camera-worlds-morphs-droste-depth-and-colour)

</details>

<details>
<summary><b>🔊 Sound and music — every feature</b></summary>

<br>

- A neural narrator offline (Kokoro, 28 speakers), a `voice:` per scene; espeak-ng drafts; your own recording or TTS command → [the voice](#the-voice)
- Words and phonemes aligned on the real voice; lips on the phonemes → [the voice](#the-voice)
- A generative score (`//@music mood key tempo arp sub lock`) or a music file, ducked under the voice → [meta keys](#meta-keys)
- Music with a form: intro, build, a drop on the tension peak, the landing; silence as an effect → [music form](#music-with-a-form-silence-and-the-voice-in-the-room)
- A narrated mix that breathes with the tension curve: quieter in the calm, fuller at the peak, a beat of silence before it (no loudness wall; `mix.breathe`) → [music form](#music-with-a-form-silence-and-the-voice-in-the-room)
- The voice placed in the room: a close mic's proximity, a pan to where the speaker stands, `voiceColor: 'inside' | 'tape'` → [music form](#music-with-a-form-silence-and-the-voice-in-the-room)
- Voicescore: the score thins under phrases, fills the breaths, answers a question; `narrate --groove` → [voicescore](#type-foley-and-a-score-that-listens)
- Foley and spatial sound from the picture (`foley: 'auto'`) → [foley](#type-foley-and-a-score-that-listens)
- A designed effects library: 72 synthesised sounds, four palettes (`//@sfx punchy | organic | digital | cinematic`), `reely sfx` → [designed effects](#type-foley-and-a-score-that-listens)
- Sound design as data: beds, cues, samples (`Reel.synth`), mix lanes, mutes, stingers, `--stems` → [status](#status)
- A set's room tone, cloth, footsteps and reverb in realistic shots → [faces to post](#faces-hair-skin-cloth-sets-camera-and-post)
- Mastered to −16 LUFS / −1 dBTP (`//@loudness`), the delivery file true-peak limited → [recording](#recording)

</details>

<details>
<summary><b>🧍 The realistic mode, the cast, bodies and the world — every feature</b></summary>

<br>

- Shots as a sentence or an object: 24 subjects, 11 sets, 14 light rigs, 8 particles, 9 moves, 6 looks → [realistic](#the-realistic-render-mode)
- The cast: Vitruvian, MakeHuman, stylized and sculpted people; licensed dog, cat, horse; any glTF file → [the cast](#the-cast)
- Portraits, complexion, hair and skin optics, body idle, the face's small life, cloth → [faces to post](#faces-hair-skin-cloth-sets-camera-and-post)
- Sets in depth layers with contact shadows and reflections; camera language (handheld, the 180° rule, key-word rack); film post → [faces to post](#faces-hair-skin-cloth-sets-camera-and-post)
- Gestures and emotion from the say; listeners who nod, glances at a block, a flinch → [gesture and react](#people-who-gesture-and-react)
- Walk in, sit, lean, hold a phone, a cup or a mic → [bodies in the set](#bodies-in-the-set)
- Light tracks and twilight, weather, practicals, a screen's glow, glass, cold breath, an animal that watches → [the world alive](#the-world-alive)
- Pins tracked onto the shot, a glowing waveform, a flight into the diagram → [graphics in the world](#graphics-in-the-world)
- A likeness from one photo, with consent → [likeness](#a-likeness-with-consent)
- The frame guard: no black, flat or NaN frame reaches a file → [recording](#recording)

</details>

<details>
<summary><b>🎬 The director and the edit — every feature</b></summary>

<br>

- The arc for any scene count: intensity, sound density, music moods, word budgets → [the director](#the-director)
- `reely concepts`: three competing concepts scored for novelty, cost and fit → [from a topic to a file](#from-a-topic-to-a-delivered-file)
- `reely direct`: the whole pipeline unattended, stopping where a person is needed → [from a topic to a file](#from-a-topic-to-a-delivered-file)
- `/direct` and `/new-video`, the same path as agent commands → [from a topic to a file](#from-a-topic-to-a-delivered-file)
- The edit inside a scene: `punch`, `coverage`, `insert` → [the director's eye](#the-directors-eye-an-edit-inside-a-scene-and-the-storyboard)
- `reely storyboard`: the board before any render → [the director's eye](#the-directors-eye-an-edit-inside-a-scene-and-the-storyboard)
- `reely variants`: N variants (style, palette, hook, pace, music, tension, time of day), judged and ranked → [from a topic to a file](#from-a-topic-to-a-delivered-file)
- `reely fingerprint`: no layout delivered twice (`--propose`: another composition for a scene that drifts toward one — a block's `compose:` first, `hero-left` `thirds` `number` `diagonal` `stairs` `zigzag` `rows` `mirror`, the hero kept at its size); `reely reverse`: the scene file back out of the mp4 → [from a topic to a file](#from-a-topic-to-a-delivered-file)
- `reely tension`, `reely colorscript`, `reely eyetrace`: what the director's curves did → [the director](#the-director)

</details>

<details>
<summary><b>⚖️ Judging and QA — every feature</b></summary>

<br>

- `reely judge`: one headline score over thirteen measures, a fix (a diff) for every failure → [the harder judge](#the-harder-judge)
- Realism graded on every scene with a person; taste (cut rhythm, sizes, rigs); a predicted-retention curve → [the harder judge](#the-harder-judge)
- `reely perfect`: five safe edits, until the bar passes → [the harder judge](#the-harder-judge)
- `reely fairness`: twenty faces across the skin tones, the spread held under a bound → [the harder judge](#the-harder-judge)
- `reely check`: contact sheet, layout checks through the camera, contrast, determinism, encoding cost → [the layout checks](#the-layout-checks)
- `reely qa`: every frame, size and loudness of the recorded file → [reely qa](#automatic-qa-reely-qa)
- `reely frames` and the realism grade: the quality gate on every realistic PR → [the quality gate](#the-quality-gate-reely-frames-and-the-realism-grade)
- `reely selftest` and `reely golden`: the toolchain's tests and its pixel and sound baseline → [testing](#testing-reely-selftest-and-reely-golden)
- `reely showreel`: ten reference productions judged unattended → [showreel](#showreel)

</details>

<details>
<summary><b>📦 Delivery and growth — every feature</b></summary>

<br>

- `//@aspect 16:9 | 1:1` or `--aspect`: one file in three frames → [delivery](#delivery-and-growth)
- `reely encode`: the delivery file — the YouTube upload (`shorts`, `youtube`: the master's picture, AAC 384 kbit/s 48 kHz), or a file at its budget (WhatsApp 16 MB, `<N>MB`, TikTok, Reels) → [delivery](#delivery-and-growth)
- `reely poster`: the best frame as cover art, on every delivery → [delivery](#delivery-and-growth)
- `reely series`: a bible (cast, set, light, look, music, an opening) under every episode → [delivery](#delivery-and-growth)
- `reely topics`: a ranked topic library; `reely episode next`: viewers' questions into the next episode → [delivery](#delivery-and-growth)
- `reely analytics`: views and retention reweight the judge → [delivery](#delivery-and-growth)
- Time-of-day variants of a realistic video (`variants --axes time`) → [delivery](#delivery-and-growth)

</details>

<details>
<summary><b>🛠️ Infrastructure — every feature</b></summary>

<br>

- `render(t)` is pure: any order, any machine, the same pixels → [how it works](#how-it-works)
- One self-contained offline player per video → [the player](#the-player)
- The scene cache: only changed scenes render; picture and sound cached apart → [recording](#only-what-changed-is-rendered)
- Shards across machines and `reely cache export / import` → [shards](#several-machines-shards)
- `--proxy`: a 540×960 record about 3× faster, for looking and judging → [recording](#recording)
- `reely dev`: a live editor with a timeline and a panel that writes the file → [make your first video](#make-your-first-video)
- The frame guard and the file-length check → [recording](#only-what-changed-is-rendered)
- CI in parallel shards, a nightly run of everything, `cast`-tagged tests by path → [testing](#testing-reely-selftest-and-reely-golden)
- `reely reverse`: every mp4 carries its own scene file → [delivery](#delivery-and-growth)

</details>

<details>
<summary><b>🖱️ The studio — every feature</b></summary>

<br>

- A question in, three concepts out, one written as a scene file → [studio](#the-studio-no-code)
- Scenes as cards: title, say, background, block and its fields, a realistic shot from the catalog's words → [studio](#the-studio-no-code)
- Preview a frame, play the video, narrate, check, judge, render, encode as background jobs → [studio](#the-studio-no-code)
- Saves rewrite only what changed; a hand-written file round-trips byte for byte → [studio](#the-studio-no-code)
- Keyboard throughout, screen-reader labels, WCAG AA contrast, captions, reduced motion; installable → [studio](#the-studio-no-code)

</details>

---

## Quick start

```sh
git clone https://github.com/office212/reely.git
cd reely
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt        # Playwright + Pillow + NumPy
playwright install chromium            # or use any installed Chrome via --chrome / REELY_CHROME
```

```sh
./reely build   videos/seed.scene.js       # → out/seed/index.html        self-contained, offline player
./reely preview videos/seed.scene.js       # → out/seed/preview.png       one test frame, in a second or a few
./reely check   videos/seed.scene.js       # → out/seed/sheet.latest.png  QA: stills, layout, errors, determinism
./reely render  videos/seed.scene.js       # → out/seed/seed.mp4          build + capture + audio + mux (--stems: each bus as a WAV)
./reely render  videos/seed.scene.js --proxy  # → out/seed/seed.proxy.mp4  540×960, fast encode, its own cache: for looking and judging
./reely encode  videos/seed.scene.js       # → out/seed/seed.whatsapp.mp4 the delivery file at its size budget, the poster as its cover
./reely qa      videos/seed.scene.js       # → out/seed/qa.latest.json    every frame and the loudness of the mp4
python styles.py                           # → out/styles.png             contact sheet + soundness check, all 22 styles
```

> [!TIP]
> No code at all? `./reely studio` and open **http://127.0.0.1:4180** — see [The studio (no code)](#the-studio-no-code).
> From a topic to a delivered file in one go: `./reely concepts "Why do cats purr?" --scaffold cats`, then
> `./reely direct videos/cats.scene.js` ([how](#from-a-topic-to-a-delivered-file)).

`reely` is one front door to 42 commands: `build`, `check`, `render` and `qa` hand over to `build.py`, `sheet.py`,
`record.py` and `qa.py`, which also run on their own; every `tools/<name>.py` with a `HELP` line is a subcommand too.
The [command reference](#command-reference) lists all of them with their key flags; `./reely <command> --help` prints
the rest, and [docs/commands.md](docs/commands.md) has every option of the four scripts.

**Requirements:** Python 3.10+, a Chromium, and `ffmpeg` on the `PATH`; `espeak-ng` for the draft voice (and
`sherpa-onnx` for the neural one). Node is optional; when present, `build.py` uses it for deeper structural checks
(blocks, anchors, and every engine module's own checks), and `reely selftest` needs it for the unit tests. `build.py`
alone needs nothing but Python. Use a virtual environment: most current Linux systems mark the system Python as
externally managed (PEP 668) and a plain `pip install` stops there.

```mermaid
flowchart LR
    S["📝 seed.scene.js"] --> B["build.py"]
    E["engine · audio · director<br>modules · style · fonts"] --> B
    B --> H["📦 index.html<br><sub>one file, offline</sub>"]
    H --> Q["sheet.py"] --> P["🔬 sheet.png"]
    H --> R["record.py"]
    R --> F["frames<br><sub>parallel browsers</sub>"] --> M["ffmpeg"]
    R --> A["audio bounce<br><sub>−16 LUFS</sub>"] --> M
    M --> V["🎞️ seed.mp4"] --> J["reely judge · qa"] --> D["encode → 📱 delivery file"]
```

---

## The studio (no code)

```sh
./reely studio            # → http://127.0.0.1:4180   (--open: open the browser · --port N · --videos DIR · --host)
```

**A topic goes in, a finished video comes out.** Type the question and press **Make my video**: the director picks the best
of three concepts, the studio writes `videos/<name>.scene.js` with a different picture on every card (figures that shine,
particles, a liquid that fills, a card that unfolds, kinetic type, flows, comparisons; a camera move and a cut per scene, no
two neighbours alike; one-word captions, a tension arc, an arranged score) and runs **one pipeline** in the background —
the voice (Kokoro when it is installed, else the espeak draft, and the page says which), the build, the layout check, a
fast proxy you can watch while the rest runs, perfect, the full render, the delivery file. The progress view shows each
step, a percent and the time left (from `styles/budgets.json` when there is one, else from the frames done so far), with
**Stop**, **Resume** after a failure and a plain sentence when a step needs a person (and *Continue anyway* where that is
safe). The delivery file plays in the page and downloads. *Show me three ideas* is the slower road: three concepts with a
thumbnail of their look, one picked by hand.

**Choices, not code** (under *Choices* on the start page, and on the open video): a gallery of looks with thumbnails, palette
swatches, the frame (9:16, 16:9, 1:1 — a look that cannot draw the frame is said at once), the length (15 / 30 / 60 / 90 s →
4 / 6 / 9 / 12 scenes and their word budgets), a seamless loop, the voice (every installed speaker), the music's mood and
tempo and whether it is arranged, the effects palette, the captions, and your own sentences (one a line: they become the
scenes, with pictures timed on their words). Each choice is a `//@` line or a key of the video, written by
`tools/_scenefile.py` — a save still rewrites only the values edited.

**Cards.** Add, remove, reorder; a block picker (now with `particles`, `liquid`, `fold`, `pin`, `kinetic` and their main
fields), a **cut** picker (every transition type, with a small moving preview) and a **camera** picker per card; *Another
layout* makes a card's picture again from its sentence; **Undo / Redo** (Ctrl+Z, Ctrl+Shift+Z); edits are saved as you go;
the start page lists your videos with their posters. **Make it look different** runs `reely variants` (style, palette) and
shows a frame of each beside the video as it is; *Adopt* makes one the video.

The pieces, one at a time: A local web app for people who never write code, on top of the same pipeline (stage 25). Type the question the video answers and the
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

| what the studio edits | in the scene file |
|---|---|
| **The whole video:** title, look (style), colours (palette), the music's mood, tempo and key, where it goes (WhatsApp, TikTok, Reels, Shorts) | `//@title` `//@style` `//@palette` `//@music` `//@deliver` |
| **Each card:** the title on screen, what the narrator says, the background mood | `title` `say` `bg` |
| **What the card shows:** one of the blocks and its main fields (labels, pictures, steps, data as `label \| value`), and when it appears (seconds or `@word`) | `block` · `block.at` |
| **A realistic shot**, as a sentence, with the catalog's words offered in a list | `shot` |
| **A card's motion:** its camera move and the cut into it | `camera` · `transition` |
| **The video's shape:** frame, loop, arranged score, effects, captions | `//@aspect` `//@loop` `//@music arrange=` `//@sfx` · `foley` · `captionStyle` |
| **The scenes themselves:** add, move up, move down, remove | `scenes` |

> [!IMPORTANT]
> **What still needs the file.** The studio has no field for camera keyframes, tracks, the actor, sound design and the mix,
> tension and the colour script, worlds, planes, droste, time warps, the edit inside a scene (`punch` `coverage`
> `insert`), a shot written as an object (positions, several subjects, `walk` / `hold` / `light` tracks, `weather`), pins,
> `music.form`, `mic` and a scene's `voice`. A file that uses them still opens as cards: **Save** keeps every key, comment
> and expression it has no field for exactly as written. A file with `draw()` / `setup()` code, or in the older
> `//@scenes` + `titles` shape, opens read-only, with the reason; the job buttons still work on it.

- **Ordinary scene files, both ways** (`tools/_scenefile.py`): a file written by hand in the data shape opens as cards
  and every such file in the repository round-trips byte for byte. A file changed on disk while the studio has it open is
  never overwritten: Save refuses and says so.
- **Accessible.** Keyboard throughout (visible focus, a skip link, shortcuts behind `?`), a label on every field,
  landmarks and a live job status for screen readers, WCAG AA contrast measured on every text, alt text and captions on
  the media, no colour-only signals, no motion under *reduce motion*, one column at 200 % zoom.
- **Installable.** A web app manifest, icons and a service worker: Chrome and Edge offer *Install the studio* as an app.
- **Only on this machine.** It answers 127.0.0.1 / localhost only; writes need the page's own header; jobs are checked
  argument lists, never a shell.

The guide's chapter 21 walks through it for a first-time user; `./reely selftest studio` tests it (`studio_make`: the primary flow to the proxy; `studio_flow`, slow: to the delivery file). The live editor in
`reely dev` is its sibling for people who do write files ([make your first video](#make-your-first-video)).

---

## The authoring layer: videos from blocks

A video no longer has to be hand-written canvas code. Each scene is a title, a narration sentence and a **block**
(`comparison`, `cutaway`, `flow`, `counter`, `timeline`, `zoom`, `graph`, `figure`, `kinetic`, `pin` — a label
tracked onto a realistic shot, see [graphics in the world](#graphics-in-the-world) — and the effects `particles` and
`liquid`, see [particles, liquid and light](#particles-liquid-and-light)) drawn through the active style,
with **library objects** (sun, tree, phone, globe, drop…) that take on the style's look. Scenes last as long as
their sentence, events are anchored to spoken words (`at: '@molecules'`), and `reely check` verifies the layout.

<img src="docs/img/readme-blocks.webp" alt="Nine of the blocks: figure, comparison, cutaway, flow, counter, timeline, zoom, graph and kinetic type, each a frame of a real video" width="100%">

<p align="center"><sub>Nine of the ten blocks, each a frame of <code>videos/ice.scene.js</code> (kinetic type: <code>tests/kinetic.scene.js</code>), drawn by <code>flat</code>. Not one line of canvas code: each scene is a title, a sentence and a block. Remade by <code>python3 tools/gallery.py --only blocks</code>.</sub></p>

`./reely new ice --topic "Why does ice float?"` scaffolds such a video from the director's arc; `narrate`, `dev`,
`preview`, `check`, `render` and `qa` take it from there (see [Quick start](#quick-start)).

What a scene can say about time and about its first frame:

| | |
|---|---|
| **Scene length** | 1.5–60 s: the sentence plus a lead (0.9 s, the cut) and a tail (0.45 s); `pace: 'tight'` (0.15 / 0.1 s) or `lead` / `tail` per scene. Under 2.5 s the build calls it a short beat (one warning line); under 3.5 s the cut, the title, the actor and a block's default timings shrink with it (`S.timeScale`). Without narration: `//@durations 2.75, 4, 1.5, 3.5` |
| **Word anchors** | `'@phrase[#n][.end][±s]'`, e.g. `'@ice#2.end+0.3'`; `'@"beat"'` is always the spoken word; `'4:@bounce'` is a time on the video's timeline (scene 4, counted from 1). A word the scene does not say fails the build; an anchor written in the wrong order fails with the spelling that works |
| **Frame 0** | `at: 0` (or `enter: 'none'`) on a block, `title: { text, at: 0 }` and `actor: { enter: 0 }` are there on the scene's first frame; `land: '@word'` ends an entrance on the word instead of starting it there; `transition: { intro: false }` on scene 1 makes the poster frame the composed scene |
| **Texture and size** | `//@texture static` holds a style's grain still (moving grain multiplies the bitrate); `//@deliver whatsapp` (16 MB) is the budget `reely check` projects and `reely qa` measures |

[`CLAUDE.md`](CLAUDE.md) is the reference: the scene format, the block and object catalogs, word anchors, the
narration manifest and the layout checks. `videos/sky.scene.js` and `videos/ice.scene.js` are built this way.
Everything below (the classic scene file, `build.py`, `sheet.py`, `record.py`) keeps working unchanged.

### Dense and alive by default

A scene built from blocks in a 2D style is never a small icon on an empty stage: a lone `figure` fills two thirds of
the stage's width (write `size` for less), the style's own backdrop pieces keep out of the blocks' place (papercut's
sun peeks in at a top corner instead of sitting behind the hero), and **ambient life** runs without being asked — a
hero picture that enters breathes and bobs (≤ 1 %) once settled and rocks once as it lands (one there from the first
frame holds still). `ambient: true` adds a few particles in the style's idiom behind the blocks; `ambient: false` next
to `scenes` or on a scene switches it all off; `ambient: { particles: { kind: 'snow', count: 30 }, idle: 0.5, settle:
false }` tunes it. It closes over a `//@loop on` video and costs well under a
millisecond a frame. `reely check` warns on a scene that is still sparse (its blocks cover under 22 % of their place)
or dead (nothing moves for over 2 s), each with the one-line fix. Before / after frames: `docs/quality/batch2-density/`.

### Particles, liquid and light

Three blocks from `modules/fx.js` make a stylized scene dense and alive, each a pure function of time (any frame renders
alone; a `//@loop on` video closes):

- **`particles`** — confetti, sparks, bubbles, dust, snow, rain, smoke, steam, stars, petals, leaves or any library
  object, from an area, a point, a line, a burst on a word (`burst: '@won'`), a fountain, an orbit, or drawn into a
  mark (`emit: 'attract', target: 'figure'`). As a block, or as a scene's or the video's layer
  (`particles: { kind: 'snow' }` behind the blocks, `layer: 'front'` over them).
- **`liquid`** — a glass, beaker, flask, bottle, jar, tank or round flask that fills on a word with a sloshing surface;
  a pour, drops that splash, fizz, lava-lamp blobs that merge, a readout that counts with the level (`follow` a counter).
- **`shine` / `flare`** — on any block (`shine: '@new'`) or the title (`shine: { on: 'title', at: '@word' }`): a
  specular band that sweeps across the shape itself, and a lens flare on a word.

```js
{ title: 'One *million* views', say: 'We just passed one million views. Thank you!',
  shine: { on: 'title', at: '@million' },
  particles: { kind: 'confetti', burst: '@thank', origin: [540, 1240] },
  block: { type: 'counter', to: 1000000, unit: 'views', shine: '@views', flare: '@thank' } }
```

Cost at 1080×1920 (Chromium's software canvas on the 4-core build machine, the median of 24 frames, simulate + draw):

| kind (emitter) | 300 particles | 1000 | 3000 |
|---|---|---|---|
| confetti (fall · burst) | 1.5 · 1.3 ms | 4.2 · 4.5 ms | 11.7 · 15.7 ms |
| snow · dust (area) · dust (orbit) | 1.6 · 1.1 · 1.3 ms | 4.0 · 3.9 · 4.4 ms | 10.0 · 11.6 · 10.1 ms |
| rain | 1.8 ms | 6.9 ms | 28.1 ms |
| bubbles | 2.7 ms | 7.4 ms | 21.8 ms |
| sparks (fountain, with the hot-spot glow) | 5.0 ms | 14.8 ms | 41.2 ms |
| stars (twinkles) | 4.8 ms | 11.1 ms | 34.5 ms |
| petals · leaves (turned sprites) | 6.8 · 6.4 ms | 21.6 · 20.4 ms | 64.5 · 88.3 ms |
| icons (fall · attract, with trails) | 18.6 · 8.0 ms | — | — |
| smoke · steam (large soft puffs) | 223 · 63 ms | — | — |

Simulating is never the cost (≤ 1.3 ms for 5 000 particles); drawing is. Smoke and steam are priced by the area they
cover, not their number: their defaults (30 and 20 puffs) cost ≈ 23 ms and ≈ 4 ms. The fixture's whole frames (the engine, the style and the
effects; a median of 8 per scene) take 15–37 ms (its rain + smoke scene the most); the encoder pays more than the canvas: `reely check` estimates 1.4–5.8 Mbit/s a scene.

`tests/fx.scene.js` shows every kind; the parameters and defaults are in the catalog ([`CLAUDE.md`](CLAUDE.md)).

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
Named moves, the tension curve's energy and peak, and punch-ins hold themselves back so that no label or kinetic word
leaves the safe zone or enters the button column (the safe guard: the move panned away from the edge, or a smooth stop just inside the limit; keyframes, whips
and `crop: true` are left as written).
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

**Premium cuts** (`modules/cuts.js`) are for the stylized styles: a paper `fold`, a page `curl`, a `shape` that grows
from a point (a circle, a diamond, a blob or any library object), a `liquid` wave with a meniscus, a `zoom`-through with
motion blur, a `flash` of light leaking in from the edges, `panels` that slide apart and venetian `stripes`. Each brings
its own length, ease and a quiet sound, follows the motion signature under `//@motion style`, and works under a lens, at a
loop's seam, at every aspect and inside a framed style's border. A `fold` block unfolds a card (gatefold, accordion or a
folded corner, its facets lit by their angle), and `rack: '@word'` on a scene racks its lens from the near planes onto
the figure on the word.

```js
{ say: '…', transition: { type: 'fold', dir: 'left' }, block: { type: 'fold', style: 'gatefold', object: 'bulb', label: 'one idea', land: '@idea' } },
{ say: '…the next page.', transition: { type: 'curl', from: 'bottom-right' }, rack: '@next', planes: [{ depth: 2.4, object: 'leaf', at: [140, 1250] }] },
```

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


---

## The voice

`reely narrate` speaks the script in a draft voice (espeak-ng) or, with `--engine kokoro`, in a **neural voice** that runs
offline: Kokoro-82M v1.0 (Apache-2.0) through sherpa-onnx, 28 English speakers (`reely voices list`), fetched once with
`reely voices install kokoro` (≈ 132 MB, sha256-checked, outside the repository — the narration's audio is committed, so
a build never needs it). Each sentence is read whole; numbers, years, ordinals, money and symbols are spelled out
("206" → "two hundred and six"); a word the voice does not know is phonemised by espeak-ng into its lexicon instead of
being skipped; a breath goes in before a phrase that follows a pause (`--no-breaths`), and the track sits in a small
booth (`--room booth | room | none`). A scene can name its own speaker: `voice: 'bf_emma'`.

```bash
./reely voices install kokoro                       # once
./reely voices say "Hello there." --voice af_heart  # one sentence → a WAV, to audition a speaker
./reely narrate videos/x.scene.js --engine kokoro --voice am_michael
./reely narrate videos/x.scene.js --audio take.mp3 --words words.json   # or your own recording + its word timestamps
./reely narrate videos/x.scene.js --estimate                            # or no audio yet: words timed at a reading pace
```

**Words and phonemes are measured on the voice** (`tools/align.py`). espeak-ng reports the exact word and phoneme of
every sample it speaks; for any other voice it says the same text at that voice's pace and the two recordings are
warped onto each other frame by frame (MFCC + DTW — espeak at 190 wpm lands on espeak at 135 within a few milliseconds).
Word anchors land where the voice really says the word, and the manifest carries each scene's phonemes. The mouth reads
them — closed on *m b p*, the lower lip on the teeth for *f v*, rounded on *u w*, spread on *ee*, a vowel as open as the
voice is loud — on the 2D actors and on the realistic people (`lips: true`). A finished recording's timed words get their
phonemes too. The manifest (`reely-narration/1`) is the contract: the build refuses a `say` that differs from it, an
audio file whose hash moved, or a scene count that changed — the fix is always `reely narrate` again.

### Narration styles

Not every video is one neutral read. `//@voice <preset>` (or `reely narrate … --preset <preset>`) reads the whole video
in a style; a scene can take its own, and two people can share a video — or a scene:

| preset | how it reads |
|---|---|
| `explainer` | warm and clear, an even pace |
| `hype` | a fast, bright ad read: short pauses, hard emphasis |
| `calm` | slow and soft, long pauses — meditation, luxury |
| `story` | a narrator: the pace wanders, a beat before the word that matters |
| `news` | crisp, quick, level |
| `friendly` | casual and bright |
| `whisper` (`asmr`) | soft, close and breathy |
| `trailer` | deep, slow, dramatic |
| `kid` | bright and young |
| `british` | a British reader |
| `dialog` | a host and a guest taking turns (your own cast: `voices: { … }`) |

```js
//@voice dialog
voices: { host: 'explainer', guest: { preset: 'friendly', speaker: 'am_michael', place: 0.6 } },
scenes: [
  { say: 'Why does ice float?' },                                   // the host
  { say: 'It is lighter than water. [pause 0.4] Nine percent… *lighter.*' },   // the guest; directions are never spoken or shown
  { say: [{ who: 'host', text: 'Really?' }, { who: 'guest', text: '[slow] Really. [/slow]' }] },
  { say: 'In a world of ice…', voice: 'trailer' },
  { say: 'And closer.', voice: { preset: 'whisper', speed: 0.9, pitch: -1, pause: 1.5 } },
]
```

A preset is a speaker (a Kokoro speaker or a blend of two) and a delivery made with deterministic DSP: pace, pitch with
the formants kept, pause design, emphasis on `*starred*` words, a broadcast chain (EQ, de-esser, compressor) and a level.
Word and phoneme timings are carried through every step, so captions, anchors and lips land as before. The espeak-ng
draft has a mapping for every preset, so nothing needs the neural model. Without `//@voice`, `--preset`, `voices` or a
direction a video is narrated exactly as it always was.

```bash
./reely voices presets                               # each preset's speaker and numbers
./reely voices say "In a world of ice." --preset trailer --out x.wav
./reely voices sheet                                 # every preset, one sentence → WAVs + sheet.json (rate, f0, LUFS, pauses, tilt)
./reely narrate videos/x.scene.js --engine kokoro --preset hype
```

Measured table and what still sounds weak: [docs/quality/batch2-voices](docs/quality/batch2-voices/README.md).

---

## Captions

Captions are burned in, word by word, from the narration manifest. Three looks, chosen next to `scenes`:

```js
captionStyle: 'phrase',                                     // 'chip' (the default) · 'word' · 'phrase'
captionStyle: { mode: 'word', upper: true, mark: 'box' },   // or an object
```

- **The chip** (default): a few words in the style's chip, the word being said on a highlight pill. Every word on screen
  reads at 4.5 : 1 or better: words not yet said are dimmed toward the chip's own colour, never by transparency; the
  pill is opaque from its first frame; the chip is drawn in full or not at all (never an empty plate), it is gone a
  quarter of a second after its phrase, and from one phrase to the next it stays and eases to the new words' width.
  The phrases are cut where a reader would cut them: never inside a number and its unit ("four hundred litres" is one
  chip, never "four" | "hundred litres"), a name ("New York City") or a preposition's or an article's phrase ("into
  the sky"); at punctuation, at the voice's pauses and before *and*, *but*, *so*. A chip runs past its four words and
  22 letters only to keep a number or a name whole (at most two lines).
- **`'word'`**: one big word at a time, with a dark outline instead of a chip.
- **`'phrase'`**: two or three words at a time (never across a comma, a sentence end or a pause, cut by the same phraser), the word being said in
  the highlight colour and a little larger (`scale`, 1.12).
- A *starred* word of the `say` carries an emphasis `mark`: `'underline'` (a stroke drawn under it as it is said — the
  default), `'box'` (a plate in the highlight colour, the word in ink) or `'none'`.
- Each style brings its own big captions (`captionStyle.word` on the style: capitals in swiss, pixel, halftone, noir,
  thermal and dotmatrix; a box in swiss and isometric); `size`, `upper`, `color`, `highlight`, `outline`, `plate`, `pop`
  and `y` on the video win.

Small labels hold a floor as well: a block's label is never set under 40 px and a note never under 34 px while it still
fits, and kinetic type never leaves its box (the fitter pages its lines by their true heights and keeps room for the
wave's bob and a slam's jolt). Proof frames: `docs/quality/batch2-type/`.

## Type, foley and a score that listens

<img src="docs/img/readme-type.webp" alt="Five frames: kinetic type popping and typing the narration, an actor acting its line, and one scene in two invented style genomes" width="100%">

<p align="center"><sub>Kinetic type (<code>pop</code>, <code>type</code>), an actor with <code>act: 'auto'</code>, and the same scene painted by two style genomes — styles written as data by <code>reely style invent</code>.</sub></p>

**Kinetic type** (`modules/kinetic.js`) sets a scene's `say` as moving type on its word timings — each word lands 0.05 s
before it is spoken, *starred* words larger on a bar of the accent, the words the voice stresses heavier over an accent
rule. The page is composed like a poster: every line set to fill the stage's width (a short one up to 1.7× larger), the
small words (*the, of, and*) smaller, no line ending on one; the lines already said stay while the next lands, and a full
page slides up to make room instead of emptying the stage, the sentence before kept above, smaller. Proof frames and the
measure (words on the page, their share of the stage, every frame): `docs/quality/batch4-kinetic/`.

```js
{ say: 'Ice is just *solid water*. So why does it float?', kinetic: 'slam' }          // pop slam type wave stack split
{ say: '…', kinetic: { style: 'wave', emphasis: ['@float'], beat: 'beat' } }          // each word snaps to the beat
actor: { act: 'auto', x: 220, y: 1390, scale: 0.6 }                                     // poses from the say, lips from the voice
```

**Acting and lip-sync:** `act: 'auto'` builds the actor's pose track from the say (a greeting waves, a list counts, a
question thinks, an exclamation wows, "you" and "look" point); `lips` opens the mouth on the phonemes and the voice's level.

**Designed effects** (`modules/sfx.js`): a sound pack of 72 named effects in ten families — interface clicks, whooshes
(one a doppler pass-by), impacts, risers and downers, chimes and plucks in the score's key, liquid, paper, glass and
neon, 8-bit, a shutter, a heartbeat, a clock, a reverse cymbal, a record scratch, a tape stop — every one synthesised
sample by sample (FM, Karplus-Strong strings, modal bars of glass, wood, metal and ceramic, noise grains, resonant
sweeps, a small plate), bit-exact, with its length known ahead and a `variation` so a repeat never repeats itself.
`//@sfx punchy` (or `organic`, `digital`, `cinematic`) scores a video with it: each transition type gets its own sound,
a counter ticks faster and higher and lands on a chime, a liquid pours, drips and fizzes, a particles burst sparkles, a
*starred* kinetic word slams, a riser ends on the turn. Sounds near a beat line sit on it, nothing doubles within 0.1 s,
and the effects dip 4 dB around 2 kHz under every spoken word. Without one of those four names a video sounds exactly as
it did. `reely sfx list | play chimeUp --key D --out x.wav | sheet` hears and measures the library; `reely qa` flags an
effect more than 3 LU louder than the voice while a word is spoken.

**Foley and spatial sound** (`modules/foley.js`): `foley: 'auto'` listens to the picture — the layout marks, the camera,
the tracks, the cuts, the world changes — and places synthesised taps, knocks, ticks, swishes and thumps at their exact
times, each panned where its cause is on screen and placed at its depth (`{ density, palette: 'soft' | 'paper' | 'glass'
| 'wood' | 'digital', gain }`).

**A score that listens** (`modules/voicescore.js`): `voicescore: { follow: true }` makes the generative score thin its
pad under every phrase, play a pickup into each breath, and resolve a sentence that rises (a question) to a suspended
chord and one that falls home to the tonic. `reely narrate --groove beat` moves each phrase inside its silence and
stretches it by at most 6 % so the stressed syllables land on the beat.

**Sound design as data** (`modules/sound.js`, `modules/synth.js`): `sound: { beds, cues, samples }` places `Reel.synth`
buffers (additive, noise, sub, swell, an endless Shepard rise, footsteps, cloth, room tone, a short room reverb), effects
and zero-crossing cuts of the narration on the video's timeline; `mix` has four buses (`music` `fx` `voice` `bed`) with
gain lanes, mutes, a tunable duck and stingers; `reely render --stems` writes each bus as a WAV.

**Style genomes** (`styles/_genome.js`, `tools/genome.py`): `//@style genome:zuba` paints a video with a style written as
data — palette, fonts, brush, shape, a background per mood, texture, motion, decoration, transition, title, mascot and
sound palette — through the same interface as the hand-written styles. `reely style invent --seed 7` makes one,
`reely style breed a b` crosses two (hand-written styles are read as approximations), `reely style distance x` says
whether it is new, and every write checks the contrast bounds on all six moods.

### Music with a form, silence and the voice in the room

The generative score can have a shape, and the narrator a place (stage 19, `modules/musicform.js`, `modules/mic.js`):

```js
music: { form: 'auto' },                       // next to scenes: intro · build · a drop on the tension peak · the landing
music: { form: { sections: [['@start', 'intro'], ['3:0', 'build'], ['5:@now', 'drop'], ['7:0', 'landing']], silence: 'beat', hush: 'music' } },
{ say: 'And then everything changes.', form: { section: 'drop', at: '@everything' } },   // a scene pins the drop to its word
{ say: '…', mic: { proximity: 1 } },           // a close mic's warm lows
{ say: '…', mic: { place: 'auto' } },          // the voice panned to where its speaker stands
{ say: 'Inside your head, your own voice sounds deep and warm.', voiceColor: 'inside' },   // or 'tape': as a recording plays it back
```

- **Form.** `'auto'` takes the drop from the tension curve's peak (the bar line nearest it), a 2–4-bar build on the climb
  before it — the filter opening, the arpeggio doubling into a riser — a drop of 2–4 bars with an impact under it, an intro
  before and a landing after. `'@drop'` and `'@section:build'` time the picture on it.
- **Silence as an effect.** Before the drop the music stops for a declared beat (`silence`; `hush: 'all'` mutes the
  whole mix and is refused when it would cut a word). `reely judge` reads it as on purpose: never dead air, never a
  loudness hole.
- **A mix that breathes.** A narrated video with a tension curve rides it with the whole mix — −3.5 dB in the calm,
  +1.5 dB at the peak, the voice moving with the rest so the words keep their place — and the music stops for a beat
  before the cut into the peak's scene. The voice alone holds the loudness still: batch 4's shorts measured a short-term
  range of 2.5–2.9 LU, breathing they measure 4.4–5.6 (`mix: { breathe: false }` keeps the mix as written;
  `breathe: { add: ['master'] }` lays the breath over a master lane you wrote, which `reely perfect` does for you).
- **The words over the peak.** Where a breathing mix lifts the music, the music's voice band (650 Hz and 2.5 kHz) is
  carved under every phrase by as much as the curve lifted it and 4 dB more, while its lows, its breaths (1.5 dB fuller),
  a 3 dB shelf at 5.2 kHz and a wider stereo picture keep the climax big: trees went from 3.7 to 8.4 dB of voice over the
  music at its peak (moon 5.5 → 11.4, volcano 8.3 → 12.5, hiccup 9.4 → 15.9; the calm unchanged). `reely qa` warns under 8 dB and `reely judge` scores it (`voice`). The classic
  effects step 8 dB under a word they sound on (`mix: { fxUnder: 0 }` keeps them as written), and `--stems` share one
  trim so no stem reaches 0 dBFS.
- **The voice in the room.** `mic: 'auto'` gives a realistic close-up of a face (`close` `macro` `portrait` `headshot`)
  +5 dB of low shelf at 200 Hz and pans the speaker of a two-shot to where they stand (at most ±0.45, equal power,
  mono-safe; the voice is never louder than the take's peak). `voiceColor: 'inside'` is your voice as you hear it in your
  head, `'tape'` as a recording plays it back.

The generative score only (`//@music file=` fails the build with a form); a video without these keys sounds exactly as
before. Fixture: `tests/musicform.scene.js`.

---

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

**2. Write the scene file.** `./reely new cats --topic "Why do cats purr?"` scaffolds `videos/cats.scene.js` from
that arc (or copy the closest example from `videos/`: `ice.scene.js` is built from blocks only). Give every scene a
title, a sentence to say and a block; `./reely narrate videos/cats.scene.js` then times it (`--estimate` with no voice
yet). See [The scene file](#the-scene-file) and the [block catalog in CLAUDE.md](CLAUDE.md#block-catalog).

**3. Build and watch.** The build takes well under a second, so keep it in your edit loop.

```sh
python build.py videos/cats.scene.js       # → out/cats/index.html, open it in any browser
```

A mistake stops the build with a plain message and a non-zero exit code: an unknown `//@` key, a
colour that isn't hex, a font that isn't in `fonts/fonts.json`, a title count that doesn't match
`//@scenes`, a sound effect or pose that doesn't exist, an anchor that names a word the scene never says, a key nothing
reads (with a did-you-mean).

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


---

## Twenty-two styles, one interface

<table>
<tr>
<td align="center" width="25%"><a href="docs/img/style-flat.webp"><img src="docs/img/style-flat.webp" alt="videos/sky.scene.js in the flat style" width="100%"></a><br><sub><code>flat</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-watercolor.webp"><img src="docs/img/style-watercolor.webp" alt="videos/sky.scene.js in the watercolor style" width="100%"></a><br><sub><code>watercolor</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-papercut.webp"><img src="docs/img/style-papercut.webp" alt="videos/sky.scene.js in the papercut style" width="100%"></a><br><sub><code>papercut</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-neon.webp"><img src="docs/img/style-neon.webp" alt="videos/sky.scene.js in the neon style" width="100%"></a><br><sub><code>neon</code></sub></td>
</tr>
<tr>
<td align="center" width="25%"><a href="docs/img/style-retro.webp"><img src="docs/img/style-retro.webp" alt="videos/sky.scene.js in the retro style" width="100%"></a><br><sub><code>retro</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-glossy.webp"><img src="docs/img/style-glossy.webp" alt="videos/sky.scene.js in the glossy style" width="100%"></a><br><sub><code>glossy</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-three3d.webp"><img src="docs/img/style-three3d.webp" alt="videos/sky.scene.js in the three3d style" width="100%"></a><br><sub><code>three3d</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-blueprint.webp"><img src="docs/img/style-blueprint.webp" alt="videos/sky.scene.js in the blueprint style" width="100%"></a><br><sub><code>blueprint</code></sub></td>
</tr>
<tr>
<td align="center" width="25%"><a href="docs/img/style-halftone.webp"><img src="docs/img/style-halftone.webp" alt="videos/sky.scene.js in the halftone style" width="100%"></a><br><sub><code>halftone</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-dotmatrix.webp"><img src="docs/img/style-dotmatrix.webp" alt="videos/sky.scene.js in the dotmatrix style" width="100%"></a><br><sub><code>dotmatrix</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-space.webp"><img src="docs/img/style-space.webp" alt="videos/sky.scene.js in the space style" width="100%"></a><br><sub><code>space</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-chalkboard.webp"><img src="docs/img/style-chalkboard.webp" alt="videos/sky.scene.js in the chalkboard style" width="100%"></a><br><sub><code>chalkboard</code></sub></td>
</tr>
<tr>
<td align="center" width="25%"><a href="docs/img/style-pixel.webp"><img src="docs/img/style-pixel.webp" alt="videos/sky.scene.js in the pixel style" width="100%"></a><br><sub><code>pixel</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-woodcut.webp"><img src="docs/img/style-woodcut.webp" alt="videos/sky.scene.js in the woodcut style" width="100%"></a><br><sub><code>woodcut</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-stainedglass.webp"><img src="docs/img/style-stainedglass.webp" alt="videos/sky.scene.js in the stainedglass style" width="100%"></a><br><sub><code>stainedglass</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-origami.webp"><img src="docs/img/style-origami.webp" alt="videos/sky.scene.js in the origami style" width="100%"></a><br><sub><code>origami</code></sub></td>
</tr>
<tr>
<td align="center" width="25%"><a href="docs/img/style-noir.webp"><img src="docs/img/style-noir.webp" alt="videos/sky.scene.js in the noir style" width="100%"></a><br><sub><code>noir</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-thermal.webp"><img src="docs/img/style-thermal.webp" alt="videos/sky.scene.js in the thermal style" width="100%"></a><br><sub><code>thermal</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-realistic.webp"><img src="docs/img/style-realistic.webp" alt="videos/sky.scene.js in the realistic style" width="100%"></a><br><sub><code>realistic</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-isometric.webp"><img src="docs/img/style-isometric.webp" alt="videos/sky.scene.js in the isometric style" width="100%"></a><br><sub><code>isometric</code></sub></td>
</tr>
<tr>
<td align="center" width="25%"><a href="docs/img/style-swiss.webp"><img src="docs/img/style-swiss.webp" alt="videos/sky.scene.js in the swiss style" width="100%"></a><br><sub><code>swiss</code></sub></td>
<td align="center" width="25%"><a href="docs/img/style-glass.webp"><img src="docs/img/style-glass.webp" alt="videos/sky.scene.js in the glass style" width="100%"></a><br><sub><code>glass</code></sub></td>
</tr>
</table>

<p align="center"><sub>Three moments of <code>videos/sky.scene.js</code> in each style (<code>styles.py</code>). Click a tile for the full strip.</sub></p>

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
| `isometric` | an isometric diorama on a 30° grid: library objects built as three-tone solids standing on a seeded platform (meadow, water, city or lab by mood, with props), graph bars as columns, a flow as tiles, a timeline as a road, layers that parallax under a camera | Cubo | light | Canvas 2D |
| `swiss` | a Swiss kinetic poster: heavy grotesque type set flush left on a 12-column grid, giant scene numerals, colour blocks, rules, titles revealed through masks, flat pictograms | Otl | light | Canvas 2D |
| `glass` | a product ad in gradient and glass: aurora backgrounds, frosted cards with a light rim, glowing glass shapes, smooth blurred-in type | Iri | light | Canvas 2D |
| `lineart` | monoline illustration: one thin pen line around white cut-outs on a bold sheet of colour, an accent block slid behind every shape, contour rings, a light serif | Lin | light | Canvas 2D |
| `riso` | a two-ink risograph poster: every colour separated onto two drums, line screens, overprints off register, a flood of ink through a coarse screen | Duo | light | Canvas 2D |
| `realistic` | lit 3D shots through a lens: soft shadows, light in haze, depth of field, motion blur, fur, grain | the shot's subject | dark | WebGL (Three.js) · GPU style |

Every style brings its own mascot, and every mascot understands the same seven poses, so
`actor: { pose: [[0, 'idle'], [2, 'wave']] }` works whichever style draws it. `realistic` has no mascot:
the subject of the shot is the character (see [The realistic render mode](#the-realistic-render-mode)).
`space`, `three3d` and `realistic` are GPU styles: on a CPU they use a cheaper tier for previews and say so (see
[The 3D tiers](#the-3d-tiers)). `dotmatrix` adds four drawing helpers of its own for scenes written
for it: `head`, `projector`, `depthMap` and `callout`. The look, mascot name and topic keywords of
each style live in `styles/styles.json`.

The three newest are built for a premium look at a low bitrate (`reely check`'s estimate on the sky video: isometric
1.1 Mbit/s, swiss 0.55, glass 1.9; flat is 1.2): `isometric` extrudes every object, label plate and the mascot along
the 30° grid and lays a long shadow behind it; `swiss` sets its titles flush left in a heavy grotesque, revealed through
a mask, with the emphasised words on a colour bar, and the scene's number as a giant numeral bleeding off the page;
`glass` stands the stage on a frosted card over a slowly moving aurora, its titles blurring into focus. Each draws all
three frames. The fixtures `tests/style_isometric.scene.js`, `tests/style_swiss.scene.js` and `tests/style_glass.scene.js`
show every block, the actor, the camera and the captions in them.

### Twelve palettes

A style decides *how* things are drawn; a palette decides *in which colours*. Any style takes any
palette, and without one nothing changes: every style uses its own colours, pixel for pixel as before.

<a href="https://office212.github.io/reely/palettes.png"><img src="docs/palettes.png" alt="The flat style in its own colours and in each of the named palettes" width="100%"></a>

<p align="center"><sub><code>python styles.py --style flat --palettes all</code>: one style, its own colours first, then the named palettes.</sub></p>

| palette | colours | | palette | colours |
|---|---|---|---|---|
| `sunset` | coral, peach and gold over plum | | `mono` | greys with a single red |
| `ocean` | deep and shallow blues, a coral accent | | `vintage` | faded poster inks: rust, petrol, mustard |
| `forest` | moss, fern and bark with warm amber | | `electric` | hot pink, cyan and acid yellow |
| `candy` | bubblegum pink, sky blue, lemon, grape | | `berry` | raspberry, plum and peach |
| `desert` | terracotta, sand and sage | | `citrus` | orange, lime and lemon with slate |
| `aurora` | violet and emerald with a lime glow | | `arctic` | pale steel blues and lilac with one peach light |
| `jewel` | emerald, sapphire, ruby and amethyst | | `editorial` | warm newsprint: brick, mustard, ink blue |
| `pastel` | sorbet pastels on cream | | `duotone` | two inks only: a red and a deep blue |
| `luxe` | gold on black, every mood dark | | `mintcoral` | mint and coral with a deep teal |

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

Every 2D style wears a palette — its objects, its accent and, per mood, its ground — and keeps its own drawing; without
`//@palette` a style is exactly its own colours. `./reely style contrast` draws every style in every palette on six
moods (`tests/palettes.scene.js`) and fails on a title or label under 4.5 : 1; the engine eases a palette's mood grounds
until its ink stands 5.5 : 1 on them, so a new palette starts readable.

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

### Variety: no two styles look alike

`reely style distance` draws one reference scene (`tests/variety.scene.js`) in every style and genome and measures what
the eye sees on the pixels — the dominant colours in OKLab, texture (edges, their orientation, grain), shape language
(stroke or fill, round or square-cut, outlines), where the mass sits and the title's type — as one distance: 0 for the same
pixels, about 1 for two ordinary different styles. It prints the closest pairs and draws `out/variety/variety.latest.png`
(every style's frames, the matrix as a heatmap, the closest pairs side by side).

```sh
./reely style distance            # the matrix and the closest pairs
./reely style distance --check    # exit 1 when two styles are closer than 0.25 (selftest runs it)
./reely style distance --palettes # the palette axis, and which styles ignore //@palette
./reely style library             # docs/styles-library.md: every style's traits and its nearest look
./reely style differ --last 3     # the styles and palettes farthest from the last delivered videos
```

The check reads cached signatures (`tests/variety.signatures.json`) for unchanged style files and draws only a new or
edited style, so a style added to `styles/` is checked by itself. Flat with one palette slot repainted lands at 0.03 and
is caught; the closest two real looks today are flat · glass (0.41) and papercut · glossy (0.41), against a bar of 0.32. The
[style library](docs/styles-library.md) lists every look with its swatches, texture, motion signature and topics, and
`reely concepts` prefers a style that looks unlike the last videos delivered.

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
| `//@sfx` | | `off` stops the director from scoring sound effects automatically; `subtle` plays them from a soft palette out of the voice's band (the default with `arrange=on`; `classic` keeps the style's own) |
| `//@loop` | | `on`: a seamless loop — no opening wipe or closing fade, scene 1 cut in from the last scene, the sound's tail folded onto its head; `loop: { seam: 'auto' }` next to `scenes` makes the wrap a designed cut (a morph or a match); `./reely loopqa` measures the seam (`--fix` repairs it); `loop: { narration: 'across' }` lets the last sentence run on across the wrap into scene 1 (`reely narrate` lays it out) |
| `//@motion` | | `classic` (default: the historic motion), `style` (the style's motion signature: its ease, overshoot, cadence and stagger) or a style id to borrow one; a video-level `motion: { … }` overrides fields |
| `//@autoplay` | | `on` or `off`: start playing on load (default on) |
| `//@outro` | | length of the fade at the very end, in seconds (default 0.45) |
| `//@loudness` | | the loudness the mix is mastered to, −24 to −9 LUFS (default −16); `reely qa` checks against it |
| `//@texture` | | `static`, `live` or `off`: the style's texture held still, moving, or not drawn (default: the style's own — `retro` static, the others live) |
| `//@deliver` | | `shorts` (YouTube Shorts — what `reely new`, `concepts --scaffold`, `topics --scaffold`, `series episode` and the studio write; `youtube` for 16:9), `tiktok`, `reels` (the picture capped at 12 Mbit/s), `whatsapp` (16 MB) or `<N>MB`: what `reely check` and `reely qa` hold the video against (a file without it: the 16 MB reference, as before) |
| `//@analysis` | | `<name>.audio.json`, written by `reely analyze`: the soundtrack's level, bands, onsets and waveform per frame, read by `react` and `S.audio.*`; the build refuses it when the sound or the timing changed |
| `//@likeness` | | `<name>.likeness.json consent=yes`, written by `reely likeness` from one photo of a person who agreed: the tone, hair, eyes and face shape a person with `options: { likeness: true }` wears (realistic only); refused without `consent=yes`, with a name, or when the file was not written by the tool or was changed since |
| `//@beats` | | the beat grid of a `//@music file=` track: `<name>.beats.json`, written by `reely beats` (the build refuses it when the track changed), or a grid you declare, `tempo=128 offset=0.05 meter=4`. The generative score needs none |

**`//@music` options**

| option | value |
|---|---|
| `mood` | `dreamy` `playful` `tense` `wonder` `calm` `upbeat` `tech` |
| `file` | a music file next to the scene file (`file=track.mp3`): mixed in place of the generative score, level-matched, looped if short and ducked under the narration |
| `key` | a note name: `C` `C#` `Db` `D` … `B`, or a minor key: `Am` `F#m` `Ebm` — the mood's major-family scale (playful calm upbeat wonder dreamy) plays as the natural minor on that root; `scale=` wins |
| `scale` | `major` `minor` `dorian` `lydian` `mixolydian` `phrygian` `harmonic` |
| `tempo` | 40 to 200 bpm |
| `arp` · `sub` | `on` or `off`: the arpeggio and the sub bass |
| `lock` | `on` (default) nudges the tempo so every scene is a whole number of bars and every cut lands on a bar line; `off` keeps the tempo exactly as written (`reely narrate --grid` sets it and pads the scenes onto the bar instead) |
| `arrange` | `on`: the score arranged as a song — sections on bar lines (intro verse build drop breakdown outro), a quiet groove in the mood's feel, a bass line, a returning motif, fills, a riser and a crash; deterministic, opt-in |
| `genre` · `energy` | `lofi` `pop` `corporate` `cinematic` `synthwave` `house` `trap` `acoustic` `funk` `ambient` `chiptune` `orchestral`: the score in that genre — its own instruments, grooves, harmony and mix, rendered in pure JS (no samples); `energy` 0–1. `mood` is optional then. Personalise it with `music: { genre, key, tempo, feel, energy, instruments, progression, melody, motif, swing, sections }`; `reely music list / demo / sheet` plays and measures the genres without a browser |
| `fit` | `on` (the default with `arrange=on` in a `//@loop on` video): the tempo bent so the loop is a whole number of bars |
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
| **Transitions** | `wipe` `iris` `dissolve` `brush` `tear` `cut` (a hard cut, no sound); `push` `slide` (`dir`: left right up down) and `match` `morph` (`from`, `to`) move the pictures; the premium cuts `fold` `curl` `shape` `liquid` `zoom` `flash` `panels` `stripes` (modules/cuts.js) bring their own length, ease and sound |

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
Code command) runs the whole path; `/new-video "topic"` the hand-built one:

| step | command | what it does |
|---|---|---|
| **Choose a topic** | `reely topics` · `reely episode next` | a ranked topic library (novelty, fit, hook, demand); viewers' questions clustered into the next episode — see [Delivery and growth](#delivery-and-growth) |
| **Concepts** | `reely concepts "Why do we yawn?" --deliver whatsapp` | three competing concepts — a thesis frame, a style or two worlds, a palette, the sound, a tension arc, loop or not, the rewind moment — scored on novelty (against `videos/.ledger.json`), cost (a style over the delivery budget scores 0, and the styles that fit are named) and fit; `--scaffold x --pick N` writes the scene file |
| **Board** | `reely storyboard` | the board before any render: every scene's words, shot, edit and cheap frames |
| **Direct** | `reely direct videos/x.scene.js --proxy-only` | narrate → build → check → perfect → render the proxy → qa → fingerprint, unattended; it stops at the first step that needs you, with an exit code per step and exactly what to fix |
| **Judge** | `reely judge` · `reely perfect` | ONE headline score against `judge.bar.json`, one line per measure with where and a fix; `perfect` applies the five safe edits and lists the rest — see [The harder judge](#the-harder-judge) |
| **Look** | `reely eyetrace` · `reely framefill` · `reely tension` · `reely colorscript` | where the eye goes across every cut, how much of the frame between the title and the captions each scene's picture uses (the judge's graded `fill`), the tension component of the score (designed against measured, and how far it moved the headline), the colour script as one strip |
| **Choose** | `reely variants --judge` · `reely poster` | N variants (style, palette, hook, pace, music, tension, a realistic video's time of day) rendered, judged and ranked (`--pick best` adopts one); the best frame as cover art |
| **Deliver** | `reely direct` · `reely encode` · `reely fingerprint --add` | the full record and its QA; the delivery file at its size budget with the poster as its cover art; the layout recorded so the next video does not repeat it |

`videos/yawn.scene.js` was made this way, from the topic to a 14.2 MB WhatsApp file judged 94/100. Every recorded mp4
carries its own scene file: `reely reverse out/x/x.mp4` gives it back byte for byte (and measures any other mp4 into a
scaffold).

What the director's tools show, on the yawn video:

<img src="docs/img/readme-tension.webp" alt="The yawn video's tension: the designed curve in yellow rising to the stop and breaking, against the measured motion and loudness" width="100%">

<p align="center"><sub><code>reely tension</code>: the designed curve (yellow) against what the picture and the sound do (white: motion in blue, the loudness of the mix less its voice in pink); the red bands are where they part. The plot is the judge's own measurement, and the tool prints what the fit is worth in the headline score.</sub></p>

<img src="docs/img/readme-colorscript.webp" alt="The yawn video's colour script: twelve frames turning from cool to hot and flipping cold after the stop, with their palettes and the tension curve" width="100%">

<p align="center"><sub><code>reely colorscript</code>: the picture heats with the curve and flips cold at the stop — the frames, the palette at each moment and the tension under them.</sub></p>

<details>
<summary><b>The eyetrace of the yawn video</b></summary>

<br>

<img src="docs/img/readme-eyetrace.webp" alt="The yawn video's eyetrace: the first three scenes, four frames each with the predicted gaze path and a heat tile" width="100%">

<p align="center"><sub><code>reely eyetrace</code>: where the eye goes, frame by frame (the yellow path), and where it rests (the heat tile); a cut that makes it jump would be drawn as a red arrow.</sub></p>

</details>

### The harder judge

`reely judge x.scene.js` renders the proxy when it is missing or stale (or uses a full record of exactly this build) and
scores it against `judge.bar.json` — **one headline number**, 100 × Σ weight × credit ÷ Σ weight over the measures that
apply. The video clears the bar when every applicable required measure passes and the score is ≥ 80 (exit 0 / 1 / 2:
clears / below / cannot judge).

| measure | weight | required | passes when |
|---|---|---|---|
| hook | 15 | ✓ | the first 1.5 s: frame 0 a picture, motion, a title on screen, the first word by 1.5 s |
| motion | 15 | ✓ | no 2 s run of still 1 s windows (measured with the texture held still) |
| dead air | 15 | ✓ | no voice gap over 1 s outside a cut (a freeze, a mute, a form's silence are declared) |
| layout | 15 | ✓ | 0 layout QA errors |
| tension | 15 | | graded by r: nothing at r ≤ 0, the whole weight from r 0.8; passes from 0.6 |
| cost | 10 | ✓ | `reely check`'s size estimate within `//@deliver` |
| loop | 10 | ✓ | `reely loopqa` passes (`//@loop on` only) |
| loudness | 10 | | integrated ± 1 LU, ≥ 4 LU short-term range, no hole |
| realism | 10 | ✓ | every scene with a realistic person graded ≥ 95 (graded: weight × grade / 100) |
| sync | 5 | ✓ | a block with `at: '@word'` arrives ≤ 0.35 s after it |
| eyetrace | 5 | | no cut that makes the gaze jump over 45 % of the diagonal; no scene that never settles |
| rewind | 5 | | the video's `rewind` moment is marked in picture or sound |
| taste | 5 | | the cut rhythm varies; no shot size, light rig or 2D camera move three times running |

Stage 21 made it harder and more useful:

- **Every scene with a person** is graded for realism, at full size, reported per scene with its weakest parts.
- **Taste** (graded): scene lengths neither all equal nor only growing; a realistic subject never at the same
  `camera.size` three times in a row; a set · light · look, or a 2D camera move, never three times in a row.
- **A fix for every failure** (`tools/_fixes.py`): one instruction, and where the scene file can say it, the edit as a
  unified diff — `//@texture static`, `pace: 'tight'`, `land:`, `intro: false` and a title at 0 on the hook,
  `camera: 'push-in'` on a dead 2D scene, `camera: 'continue'` across a jump cut, music lanes after the tension curve,
  another size or light on a realistic shot.
- **A predicted-retention curve** (`tools/retention.py` → `out/x/retention.latest.png`): the share of viewers still
  watching each second — a heuristic from the hook, motion, silences, shot lengths and tension, not viewer data, and never
  part of the score. Use it to compare versions of one video.
- **`reely perfect`** applies five safe edits until the bar passes — `//@texture static` on a boil, `pace: 'tight'` on a
  dead tail, `at:` → `land:` on a late block, `reely narrate` when the manifest is stale, and **`mix.lanes.music` written
  from the tension curve** when the fit is weak (r under 0.6) — prints each diff, and `--undo` puts the files back.
- **Fairness** (`reely fairness`): twenty Vitruvian headshots across the nine skin tones (`tests/fairness.scene.js`)
  graded the same way, and the spread held under a bound of 14 points.

> [!NOTE]
> The fairness set is honest about a gap: at the draft tier the faces grade 87.0…99.9, a spread of 12.9 points, and the
> women with dark and deep skin are lowest (87–89: the face's modeling and flush). The bound keeps it from growing; closing
> it is open work ([status](#status)).

### Delivery and growth

| | command | what it does |
|---|---|---|
| **Every frame** | `//@aspect 16:9` · `reely render x.scene.js --aspect 1:1` | the same scene file as a 1920×1080 or 1080×1080 video: written once in the 9:16 frame, its stage, boxes, actor, tracks and camera carried into the new frame zone by zone (the actor of a wide frame stands beside the stage), into its own folder (`out/x-16x9/`); the 9:16 render is unchanged byte for byte. `build` `check` `preview` `render` `qa` `judge` `poster` `encode` all take `--aspect`. Styles that draw 16:9 and 1:1: flat, glass, halftone, isometric, neon, noir, papercut, pixel, swiss, thermal, watercolor and realistic |
| **The file to post** | `reely encode x.scene.js --to shorts` | `shorts` / `youtube` (16:9): the YouTube upload — the master's picture bit for bit (re-encoded at crf 18, capped at 24 Mbit/s, only past that), the sound as AAC-LC 384 kbit/s 48 kHz from the record's lossless bounce, the index at the head (+faststart); `whatsapp` (16 MB), `<N>MB`: two-pass to the budget, a remux when it already fits; `tiktok` `reels`: crf 20, capped at 12 Mbit/s; the sound always true-peak limited to −1.5 dBTP before AAC and measured, so `reely qa` passes |
| **The cover** | `reely poster x.scene.js` | the best frame (title, figure, contrast, no caption chip) → `poster.png` and `thumb.png`; `reely encode` puts it on every delivery as cover art (`--no-poster`: the director's script instead) |
| **Series** | `reely series new kitchen` · `//@series kitchen` · `reely series episode kitchen --topic "…"` | a bible — look, music, a cast, a set and light, an opening — laid under every episode's scene file; the next episode scaffolded and recorded in the bible |
| **What to make** | `reely topics` · `reely episode next kitchen --questions comments.txt` | a topic library ranked on novelty against what was delivered, fit, hook and demand; viewers' questions clustered (no network) and the most asked one not yet answered scaffolded as the next episode |
| **What worked** | `reely analytics import stats.csv` | views and retention per second from the platform's export (CSV or JSON); `reely judge` then weighs each measure by how it went with retention (bounded, deterministic; `--no-analytics`) |
| **Time of day** | `reely variants x.scene.js --axes time` | a realistic video lit at dawn, by day, at golden hour or at night |

```js
//@aspect 16:9                   // or 1:1; nothing else in the file changes
//@series kitchen                // series/kitchen.json lays its look, cast, set and opening under this file
//@deliver tiktok
{ series: 'opening' },           // the bible's opening template, the episode's title over it
```

---

## The realistic render mode

> [!IMPORTANT]
> **Frozen.** The realistic mode stays built, tested and documented here, but it takes no new work: the program now
> spends its effort on the stylised looks above ([PROGRAM.md](PROGRAM.md), part three).


<p align="center">
<img src="docs/img/real-chick.webp" alt="A penguin chick" width="11.5%">
<img src="docs/img/real-penguin.webp" alt="An emperor penguin at dawn" width="11.5%">
<img src="docs/img/real-bear.webp" alt="A polar bear" width="11.5%">
<img src="docs/img/real-bird.webp" alt="A robin at golden hour" width="11.5%">
<img src="docs/img/real-eye.webp" alt="A human eye" width="11.5%">
<img src="docs/img/real-brain.webp" alt="A brain" width="11.5%">
<img src="docs/img/real-light.webp" alt="A ball under a hard light" width="11.5%">
<img src="docs/img/real-aurora.webp" alt="The chick under an aurora" width="11.5%">
</p>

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

A simple shot fits in one sentence: `shot: 'penguin on snow at dawn, snow falling, slow push-in, close'`, and so does
what a person does: `'man sitting on the sofa, holding a phone, in the room, window light, medium'`.
A word the shot does not know, or a focus anchor the narration never says, fails the build.

| | what a shot can name (`./reely real` prints all of it) |
|---|---|
| **Subjects** (24) | `penguin` `chick` `bear` `bird` `fish` · `eye` `brain` `hand` `face` · `egg` (cracks and pips on cue) · `glass` (refracts what is behind it) · `star` `orb` `sphere` `cube` `boulder` `iceberg` — each one breathes, blinks or looks around |
| **The cast** | `man` `woman` `elder` `child` (tone, age, hair, outfit, eyes; `lips: true` speaks the narration, `act: 'auto'` acts it) · `dog` `cat` `horse` · any glTF model file (`model: 'hero.glb'`) — see [The cast](#the-cast) |
| **Sets** (11) | `room` `lab` `street` (depth layers, reflecting floors, a seat or an edge to lean on) · `studio` `void` `snow` `tundra` `ice` `sand` `rock` `water` |
| **Light** (14) | `loop` `rembrandt` `window` (portrait rigs) · `day` `dawn` `golden` `twilight` `overcast` `night` `aurora` `storm` `studio` `dramatic` `lab` — or a track of them; plus `haze` and a `gobo` (`blinds` `window` `leaves`) for visible shafts |
| **In the air** (8) | `snow` `blizzard` `dust` `light` `mist` `rain` `embers` `spores`; `weather` cues that start on a word |
| **Camera** (9 moves) | `push-in` `pull-out` `drift` `orbit` `rise` `descend` `tilt-up` `static` `handheld`; sizes `wide` `full` `medium` `close` `macro` `portrait` `headshot`; lens, f-stop, angle, height, `handheld` 0…1, focus tracks |
| **Look** (6) | `natural` `teal-orange` `bleach` `warm` `cold` `mono`; `protect` keeps skin out of a strong grade |
| **Tiers** | `ultra` `full` (the record's) `draft` `preview` — [docs/realistic.md](docs/realistic.md#quality-tiers-and-speed) |

What is rendered: physically based materials with procedural detail, soft shadows, light scattered in haze, a
glowing subject that lights its surroundings, depth of field with bokeh, motion blur from several shutter samples,
groomed strand hair, fur and down, a skin model, refracting eyes with catchlights, bloom, grade and film grain — every
frame a pure function of time. `./reely preview <file> --scene 3` shows one frame in about 7 s; `--quality draft`
rehearses a record.

> [!NOTE]
> **Where it stops.** This is a lit 3D render, not photography and not a hand-animated film. The eye, the brain and the
> chick hold up; the penguin and the bear read as careful models; the cast speaks, acts, gestures, walks and sits — but
> close up a face is a lit sculpture, not a photograph. Without a GPU a full-quality frame costs about 2–4 s on a 4-core
> machine (three to four times that on a slow or shared CPU): the 84 s penguin example took 77 minutes to record.
> **[docs/realistic.md](docs/realistic.md)** has the whole guide: every shot key, how each effect is done, the quality
> tiers with measured times, and how to sculpt a new subject.

### The showcase: every stage in one video

<img src="docs/img/readme-showcase.webp" alt="Five frames of the showcase video: a woman in window light asking if that is really her, a man on the street, an elder in the lab, a child in the living room, the woman again speaking to the camera" width="100%">

`videos/voice.scene.js` — *Why Does Your Voice Sound Weird?*, 11 scenes, 70 s — is the finish line of part one of the
realism program ([PROGRAM.md](PROGRAM.md)): one video that uses all of it at once. Four Vitruvian people, each with their
own complexion, hair and idle body, speak the narration in their own neural voices (Kokoro, a `voice:` per scene; the
lips on the aligned phonemes; `act: 'auto'`, blinks after phrases, breaths before them, a conversation gaze); they stand
in the room, the lab and the street (depth layers, floor reflections, contact shadows) under window, loop and Rembrandt
light; the camera is held by someone, keeps the 180° rule across the two-shot and the single after it, and racks onto a
face on a starred word; post grain, halation and skin protection finish each frame. Blocks (a flow, a cutaway, a
comparison) and kinetic type sit over quiet shots of the same sets. The sound has each set's room tone and foley, a
score that listens to the narrator (`voicescore`), and music and master lanes that follow a per-scene tension curve up to
the rewind moment in scene 8 and down to a hushed ending.

`reely judge` scores it **97/100**: hook, motion, dead air, cost, loudness, layout, sync, eyetrace, the rewind moment and
character realism (97) all pass; the tension fit is r ≈ 0.6 (0.65 when it was finished, 0.61 after the voice was
re-recorded in stage 13). Its scene 9 still scores 0 on the realism grade's `life` part ([status](#status)).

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
| **Vitruvian** (the default) | `man` `woman` `elder` `child` | the CC0 Vitruvian character morphed through CharMorph: a rigify skeleton, 66 blendshapes (ARKit 52 + visemes), scanned skin maps, shirt and pants, shoes, `build` as a body morph, strand hair on a soft hairline; it speaks (`lips`), acts and gestures (`act: 'auto'`), walks, sits, leans and holds things |
| **MakeHuman** (`base: 'makehuman'`) | the same four, and anyone under 14 | MakeHuman's CC0 base mesh with its macros (age, sex, weight, muscle, ethnic mix from the tone) and the Lee Perry-Smith scan's pores and lines (CC BY) on the head |
| **Stylized** (`base: 'stylized'`) | `man` `woman` | the Quaternius game bodies (CC0): painted outfits, a dress or skirt hung as a cloth mesh, the pack's hair, relaxed hands (`curl`), a procedural idle, `gestures: 'auto'`; no face rig — a video of stylized people only carries none of the other bodies |
| **Sculpted** (`body: 'sculpt'`) | the four, and the animals' fallback | built in code from anthropometric canons: the face's thirds, lids, lips, teeth, rolled ears, 7½ heads to an adult |
| **Licensed animals** | `dog` `cat` `horse` (`options.model` for another) | a `.glb` imported by `tools/animal_import.py` (decimated, clips renamed, channels mapped, a groom grown per bone) plays when it is there; the sculpture otherwise |

A shot frames the subject (`portrait` and `headshot` for a face); `reely real` and `reely catalog` list every option. The
fixtures in `tests/` (`vitruvian` `makehuman` `stylized` `cast` `castbody` `outfits` `coats` `bases`) show each body
close and whole. Walking, sitting, leaning and holding are the Vitruvian body's; the other bases refuse them with a line.

### Faces, hair, skin, cloth, sets, camera and post

Stages 1–10 of the [quality program](#the-quality-program) — each one a capability, a fixture and a part of the realism
grade that measures it.

<details>
<summary><b>Portraits · complexion · hair and skin optics · body idle · the face's small life · cloth · sets · camera language · post · sound of the set</b></summary>

<br>

**Portraits** (stage 1). `light: 'loop' | 'rembrandt' | 'window'` light a face like a portrait photographer: a soft key
at three quarters, a weak fill, a rim (`portrait light`, `rembrandt light`, `window light` in a sentence), and `camera: {
angle: '3/4' }` (`3/4 view`) turns the camera to the key's far side. With a person in the lead the lens focuses on the
near eye, a face is never shot wider than 50 mm, `medium` is waist up and `close` chest up. Each cornea mirrors the
light's own shape on the iris (a softbox, a window's panes), the pupils differ a little and breathe, and the eyes fixate
and jump at irregular, seeded intervals over whatever `gaze` names: the lens (default), a direction, a point, another
subject's head (`{ subject: 1 }`), or a track of them timed on the narration's words (`tests/portrait.scene.js`).

**Complexion** (stage 2). Every Vitruvian person carries their own face from their `seed`: blood in the nose, cheeks
and ears (less on dark skin), darker under the eyes, a man's beard shadow, a few moles, and a face a millimetre or two off
a mirror image. Two seeds are two people; `options.complexion: false` keeps the asset's face, and `{ nose, cheeks, ears,
undereye, beard, moles, asymmetry }` overrides it (`tests/complexion.scene.js`). The stylized cast stays stylized.

**Hair and skin optics** (stage 3). A head of hair grows unevenly: the roots thin in patches, a few strands leave their
clump and stand off the head (flyaways), strands differ a shade, and the highlight band breaks strand by strand —
`hair: { style: 'long', flyaway, patchy, strandVar, shiftVar }` sets each (0 turns it off; coats, brows and lashes are
left alone). Thin flesh — the ears, a nostril's wings, the lips — glows when backlit; `translucent: false` turns it off
(`tests/optics.scene.js`).

**Body idle** (stage 4). Nobody stands still: every person breathes at an uneven rate (quick in, slow out, each breath
its own depth, shallower while talking), moves their weight from leg to leg every few seconds (never on a clock), lets
the shoulders, arms and wrists wander, and rests the hands in a relaxed curl whose fingers stay alive — the same idle on
the Vitruvian, MakeHuman and sculpted people and on the stylized body (`tests/idle.scene.js`).

**The face's small life** (stage 5). Blinks come irregularly, as a person's do — 2–7 s apart, now and then a double or a
half blink — and a speaker blinks as a phrase ends, breathes in before the next (the lips part), and lifts the brows on
long words; every face lets its smile, brows and squint drift. `gaze: 'conversation'` has a speaker look away while
finding the words and come back to the lens; `micro: false` keeps the still face (`tests/microface.scene.js`).

**Cloth** (stage 6). Clothes are worn, not painted on: a long-sleeved outfit has real sleeves to the wrist, set in at the
shoulder and fitted to the arm; sleeves gather in soft folds at the elbows and trousers at the knees and over the shoes,
deeper as a joint bends; a skirt swings a few millimetres as the weight shifts and flares out when its wearer turns
(`spin` on the subject) — all of it a pure function of time (`tests/cloth.scene.js`).

**Sets** (stage 7). A person stands somewhere: `set: 'room'` (an oak floor, a window, a sofa and a lamp), `'lab'`
(tiles, a bench of glassware, a fume hood) or `'street'` (facades and shopfronts, lamp posts; wet and mirror-bright under
`rain`), each built in three depth layers — the distance, the floor, and an out-of-focus wall edge or pillar beside the
lens — and bringing its own light and air (dust in the interiors). Whatever stands on the ground sits in a soft contact
shadow, polished and wet floors reflect it, and a wide shot keeps its people out of the haze (`contact: false`,
`reflections: false | 0…2`, `foreground: false`; `tests/sets.scene.js`).

**Camera language** (stage 8). Someone holds the camera: a moving shot of a person breathes and sways a fraction of a
degree, never on a loop (`camera.handheld: 0…1`; `static` is locked off, the `handheld` move holds it loosely). Cuts
follow the coverage a crew would shoot: after a two-shot, each single looks just off the lens toward where the other
stood, from a camera turned a little that way, and a shot that jumps the line between them is a build warning
(`line: 'cross'` when that is the point, `line: false` to leave a shot alone). A say with a *starred* word racks the focus
onto the speaker as the word lands, and `reely narrate --grid bar` puts the cuts on the music's bar lines
(`tests/coverage.scene.js`).

**Post** (stage 9). The last pass finishes the picture like film. A highlight gets a faint red halo around it
(halation), the grain grows when the exposure is pushed (a night shot is grainier than a lit studio), and a strong `look`
grades the picture but leaves skin close to the light's own grade (`protect: 0…1`; `mono` stays black and white).
Colours past what a screen can show are pulled toward their own brightness instead of clipping, so a face's highlight
never turns yellow and a red shirt's shadow never turns magenta (`tests/post.scene.js`).

**Sound of the set** (stage 10). A realistic shot sounds like where it is. Each scene has its room tone (a living room's
air, a lab's ventilation, a street's traffic, wind over snow, rain), crossfaded over the cuts and ducked under the
narration like the music. A person's clothes rustle and their foot shuffles each time they shift their weight, on the same
seeded plan the body moves by, so the sound lands on the movement. A dog on its walk clip puts its paws down four times a
cycle. Those sounds carry the set's room: the tiled lab rings, the living room is close, and the street answers once from
across the road. `soundscape: false` turns it off, or `{ tone, cloth, steps, room }` sets the levels
(`tests/soundscape.scene.js`).

</details>

### People who gesture and react

<img src="docs/img/readme-world.webp" alt="Ten realistic frames: a woman walking in on the street, a man sitting on a sofa with a phone, a woman leaning on the lab bench with a cup, a man with a microphone, a pin on a man's head, a street at sunset turning to night, rain on the street, a lamp switched on in a room, a phone's glow on a face, breath in the cold beside a dog" width="100%">

<p align="center"><sub>Stages 16–18: bodies in the set, the world alive and a pin tracked onto the shot — <code>tests/bodies.scene.js</code>, <code>tests/world.scene.js</code>, <code>tests/graphics.scene.js</code> at the draft tier. Remade by <code>python3 tools/gallery.py --only world</code>.</sub></p>

**Gestures and emotion** (stage 14). A speaker with `act: 'auto'` talks with the hands too: a finger toward the lens on
*you* and *this*, both palms up and out on a question, the other hand counting a list one finger more each item, both
hands open on an exclamation or a *starred* word, a wave on a greeting, and small down strokes on the words the voice
stresses — each gesture rising just before its word and held through a run of strokes before the hands go back to rest.
The text colours the face: *cringe* is a grimace, *strange* raises one brow, a warm line (*thank you, my friend*) smiles.

**People react** (stage 15). In a two-shot the one who does not speak listens: looks at the speaker, nods just after the
phrases end (never in time with anything), smiles along with a warm line; the speaker looks back. A speaker's eyes drop
to a counter or a chart as it lands beside them and come back. A title that slams in with a "!" makes everyone flinch
for a moment.

```js
shot: { subject: [
          { object: 'woman', options: { lips: true, act: 'auto', seed: 7, hair: 'bun' } },   // speaks, gestures, smiles on "thank you"
          { object: 'man', options: { seed: 21, outfit: 'jacket' } },                         // listens: looks at her, nods, mirrors
        ], set: 'room', light: 'window', camera: { move: 'static', size: 'medium' } },
// options.gestures: false · emotion: false · listen / glance / flinch: false on a person · interact: false on the shot
// gestures: 'auto' also moves the stylized body (it has no face)
```

Vitruvian and stylized bodies gesture (MakeHuman and the sculpt keep the idle arms). Fixtures:
`tests/gestures.scene.js`, `tests/interaction.scene.js`; the realism part `gesture`.

### Bodies in the set

A person can walk into the shot with feet that plant and never slide, the hips easing in and out on the stride, the arms
swinging, two last steps that turn to the lens, and a footstep on the set's floor at every footfall. `pose: 'sit'` sits
them on the room's sofa, the street's bench or the lab's stool; `pose: 'lean'` leans them back on the lab's bench. `hold`
puts a phone, a cup or a microphone in a hand with each finger closed until its tip meets the thing — read in front of the
chest, held at the waist, raised to the mouth — while the other hand keeps gesturing (stage 16, the Vitruvian body).

```js
shot: { subject: { object: 'woman', options: { walk: { from: 'left', at: '@here' } } }, set: 'street' }   // or walk: 'left'
shot: { subject: { object: 'man', options: { pose: 'sit', hold: 'phone' } }, set: 'room', light: 'window' }
shot: { subject: { object: 'woman', options: { pose: 'lean', hold: 'cup' } }, set: 'lab', camera: { angle: '3/4' } }
shot: { subject: { object: 'man', options: { lips: true, act: 'auto', hold: 'mic' } }, set: 'studio' }
shot: 'man sitting on the sofa, holding a phone, in the room, window light, medium'   // the same, as a sentence
```

| key | what it does |
|---|---|
| `walk` | `{ from: 'left' \| 'right' \| [x, z], to, at, speed, distance, face }` — a footfall plan (strides of ≈ 0.4 × the height at 1.15 m/s), two-bone IK legs and arms; `face`: degrees or `'path'` |
| `pose` | `'sit'` on the set's seat (or `seat: 0.25…0.95` m anywhere) · `'lean'` back on an edge (or `lean: 0.6…1.15` m) |
| `hold` | `'phone'` · `'cup'` · `'mic'` · `{ object, hand: 'left' \| 'right' }` (default: the hand that does not gesture) |
| sentence words | `walks in (from the left)` · `sitting on the sofa` · `leaning on the bench` · `holding a phone` · `with a cup of coffee` · `with a microphone` |

A skirt over a walk, a seat or a lean hangs on the thighs from higher up. Fixture: `tests/bodies.scene.js`; the realism
parts `feet` (a planted foot slides ≤ 1 cm) and `grip` (the fingertips about a centimetre off the thing).

### The world alive

The world changes while a scene runs (stage 17, `styles/_world.js`). Every key below sits in the `shot`, takes word
anchors, and a shot without them renders as before.

```js
shot: { subject: 'woman', set: 'street',
        light: [['@start', 'golden'], ['@down', 'twilight'], ['@end', 'night']],   // a sunset; the street's lamps come up with the dark
        weather: [['@start', null], ['@rain', 'rain']],                            // rain starts on a word; the pavement turns to a mirror
        practical: '@lamp' }                                                       // the set's lamp strikes on its word, with a click
shot: { subject: 'man', set: 'studio', light: 'night', screen: { on: '@phone' } } // a phone's cool glow on the face from below
shot: { subject: { object: 'glass', options: { fill: 0.6 } }, set: 'room', light: 'window' }   // water that bends the room behind it
shot: { subject: [{ object: 'man', options: { lips: true } }, { object: 'dog' }], set: 'snow', light: 'dawn', cold: true }
```

| key | what it does |
|---|---|
| `light` track | `[[time or '@word', rig, ease], …]`: sun, key, sky, haze, fog and grade blend between the rigs in linear light; the new `twilight` rig |
| `weather` | `'rain'` or cues `[['@start', null], ['@rain', 'rain'], …]` (`rain snow blizzard mist`; a cue `{ type, amount, ramp }`): the particles thicken, rain wets the floor over 5 s and the room tone turns to rain; rain, snow and a blizzard are outdoor only |
| `practical` | `'@lamp'` or `{ on, off, flicker }` (or a list): the set's lamp (`room`, `street`) with a seeded strike flicker and a click |
| `screen` | `'@phone'` or `{ on, off, at, color, intensity }`: a cool light from below on the lead's face that shimmers as its picture changes — no phone needed |
| `glass` subject | `options: { fill, kind: 'tumbler' \| 'pane' }`: refraction (water ior 1.33) |
| `cold` | `true` (on by itself with snow): breath vapour at every mouth and muzzle, a puff on each breath out and on every spoken word |
| an animal that watches | in a shot with a speaker, an animal turns its head to them, looks away now and then and flicks an ear on a stressed word (`options.watch: false`) |

Fixture: `tests/world.scene.js`. A realistic video's whole time of day is one axis of [`reely variants`](#delivery-and-growth).

### Graphics in the world

Labels belong to the shot, not to the screen (stage 18, `modules/graphics.js`). A **`pin`** block points a plated label at
a 3D anchor of the shot, projected through its camera on every frame, so the ring and its leader line stay on the head
through a push-in and the operator's breathing. A **glowing waveform** hangs in the air in front of a speaker and rises and
falls with the narration's measured level. **`into`** flies the camera into the head and opens the next scene's diagram
out of it, and **one-word captions** set the captions one big word at a time, as TikTok does.

```js
captionStyle: 'word',                                                            // next to scenes
{ say: 'Your voice starts in your throat and rings through your whole head.',
  shot: { subject: { object: 'man', options: { lips: true } }, set: 'studio', camera: { move: 'push-in', size: 'medium' } },
  blocks: [{ type: 'pin', text: 'your skull', to: 'head', at: '@voice-0.2' },
           { type: 'pin', text: 'the throat', to: { part: 'chest', offset: [0, 0.26, 0.08] }, side: 'below-right', arrow: true }] },
{ say: '…', shot: { subject: 'man', graphics: [{ type: 'waveform', at: 'front', from: '@speak-0.3' }] } },   // sentence: 'a glowing waveform'
{ say: '…', transition: { type: 'into', target: 'head', duration: 1.3 }, block: { type: 'cutaway', layers: [ /* … */ ] } },
```

Pin anchors: `head` `face` `eye` `eyes` `hand` `'left hand'` `chest` `hips` `feet` `subject` `waveform`, `'head 2'` for the
second subject, a point `[x, y, z]` in metres; in a 2D style `to: [x, y]` in frame pixels. Fixtures:
`tests/graphics.scene.js`, `tests/graphics2d.scene.js`.

### A likeness, with consent

```sh
./reely likeness me.jpg --out videos/me.likeness.json --consent "I am the person in this photo or have their permission"
```

```js
//@likeness me.likeness.json consent=yes
shot: { subject: { object: 'woman', options: { likeness: true, lips: true } }, set: 'studio', light: 'loop' }
```

`reely likeness` measures one frontal photo (offline, deterministic, no face recognition) into the cast's options — the
skin's tone, the hair's colour and style, the eyes' colour and four face proportions (`shape: { width, jaw, nose, length }`,
each −1…1) — and a person with `options: { likeness: true }` wears them (written options win: `hair: 'bun'` keeps the
measured colour). It is an approximation: the file keeps derived numbers, the photo's hash and the consent statement,
never pixels or a name (stage 24).

> [!IMPORTANT]
> Both the tool and the build refuse without consent (`--consent` word for word, `consent=yes` on the line); the tool
> refuses a press / editorial photo or one whose metadata names someone else; the build refuses a file the tool did not
> write or one changed since. It must never be used for a public figure. `reely likeness --check FILE` verifies a file;
> the fixture (`tests/likeness.scene.js`) is measured from a synthetic face — never commit a real person's photo.

---

## Command reference

`./reely --help` lists 42 commands. By what they are for:

| | commands |
|---|---|
| **Plan** | `topics` `concepts` `script` `new` `series` `episode` `storyboard` |
| **Write and look** | `studio` `dev` `preview` `build` `catalog` `real` `style` `likeness` |
| **Sound** | `narrate` `voices` `beats` `analyze` |
| **Check and judge** | `check` `judge` `perfect` `qa` `loopqa` `tension` `colorscript` `eyetrace` `fingerprint` `fairness` `frames` |
| **Record and deliver** | `render` `shard` `cache` `encode` `poster` `variants` `reverse` `direct` `analytics` |
| **The toolchain** | `selftest` `golden` `showreel` |

<details>
<summary><b>Every command, its purpose and its key flags</b> (from its own <code>--help</code>)</summary>

<br>

| command | what it does | key flags |
|---|---|---|
| `new <name>` | scaffold `videos/<name>.scene.js` from the director's arc | `--topic` `--scenes` `--style` `--palette` `--loop` `--force` |
| `script "<topic>"` | print the director's brief (beats, word budgets) | `--scenes` `--json` |
| `concepts "<topic>"` | three competing concepts, scored for novelty, cost and fit | `--n` `--seed` `--deliver` `--ledger` `--json` `--scaffold NAME` `--pick K` `--force` |
| `topics [file]` | a ranked topic library (novelty, fit, hook, demand) | `--top` `--series` `--ledger` `--analytics` `--json` `--scaffold NAME` `--pick` `--force` |
| `series new \| show \| list \| episode` | a series' bible under `//@series`, and its next episode | new: `--title` `--style` `--palette` `--music` `--set` `--light` `--cast` `--aspect` `--deliver` `--scenes`; episode: `--topic` `--seed` `--dry-run` |
| `episode next <series>` | viewers' questions clustered into the next episode | `--questions` `--pick` `--list` `--dry-run` `--json` `--force` |
| `storyboard <file>` | the board before any render → `storyboard.latest.png` | `--frames` `--max` `--quality` `--out` |
| `studio` | the no-code studio at http://127.0.0.1:4180 | `--port` `--host` `--videos` `--open` |
| `dev <file>` | live preview + editor at http://127.0.0.1:4173 | `--port` `--host` `--style` `--palette` `--no-editor` |
| `preview <file>` | one test frame → `out/<name>/preview.png` | `--scene` `--at` `--quality` `--out` `--style` `--palette` `--aspect` `--gpu` `--no-validate` |
| `build <file> \| --all` | bundle into one offline `index.html` (`build.py`) | `--style` `--palette` `--name` `--out` `--aspect` `--no-validate` |
| `catalog` | the block, object and module catalog, generated from the code | `--write` `--check` |
| `real` | the realistic catalog: subjects, sets, lights, particles, moves, looks | `--json` |
| `style invent \| breed \| sheet \| show \| list \| check \| distance` | style genomes: a visual style as data | invent / breed: `--seed` `--name` `--force` `--dry-run` |
| `likeness <photo>` | tone, hair, eyes and face shape from one photo, with consent | `--out` `--consent` `--name` `--check FILE` |
| `narrate <file>` | the narration audio + word timings → the manifest | `--engine espeak\|kokoro` `--voice` `--speed` `--estimate` `--audio` `--words` `--tts-cmd` `--grid beat\|bar` `--groove [beat\|half]` `--stretch` `--rate` `--lead` `--tail` `--room` `--no-breaths` |
| `voices list \| install \| say` | the neural voice's speakers, its model (once), one sentence | install: `--from`; say: `--voice` `--speed` `--out` |
| `beats <file>` | the beat grid of a music file → `<name>.beats.json` | `--snap [bar\|beat]` `--plot` `--click` `--tempo` `--tempo-range` `--meter` `--mix` `--json` `--out` |
| `analyze <file>` | the soundtrack per frame → `<name>.audio.json` (`//@analysis`) | `--fps` `--columns` `--mix-only` `--out` |
| `check <file>` | QA sheet + layout checks + encoding cost (`sheet.py`) | `--times` `--every` `--cost N` `--no-cost` `--no-layout` `--layout-strict` `--strict` `--no-verify` `--full DIR` `--quality` `--aspect` |
| `judge <file>` | the headline score against `judge.bar.json`, a fix per failure, retention | `--proxy FILE` `--bar` `--no-render` `--fresh` `--workers` `--json` `--aspect` `--analytics` `--no-analytics` |
| `perfect <file>` | proxy → judge → safe edits → again, until the bar passes | `--dry-run` `--passes` `--undo` `--bar` `--workers` |
| `qa <file \| mp4>` | check + every frame and the loudness of the recorded mp4 (`qa.py`); the mix: holes, the voice masked, the duck pumping | `--render` `--no-sheet` `--mp4` `--aspect` `--lufs` `--no-mix` |
| `loopqa <file>` | a `//@loop on` video's seam: picture, colour, beat, level, spectrum and the voice's room | `--pairs` `--no-audio` `--out` `--fix` |
| `tension <file>` | the judge's tension component, designed against measured | `--step` `--no-audio` `--with-voice` `--no-judge` `--out` |
| `colorscript <file>` | the colour script as one strip | `--frames` `--out` |
| `eyetrace <file>` | the predicted gaze across every cut | `--jump` `--fps` `--peaks` `--seconds` `--out` |
| `fingerprint <file>` | each scene's layout against the delivered ones; `--propose`: a measured re-layout of each drifting scene as a diff, `--fix` writes it | `--check` `--add` `--baseline` `--force` `--propose` `--fix` `--ledger` `--json` |
| `fairness [set]` | twenty faces across the skin tones graded, and the spread | `--only` `--quality` `--max-spread` `--json` `--out` |
| `frames [against <ref>]` | the quality gate's three frames, graded for character realism | `--publish DIR` `--quality` `--list` `--out` |
| `render <file>` | record the mp4 (`record.py`): only changed scenes | `--proxy` `--scenes` `--resume` `--no-cache` `--shard K/N` `--costs` `--merge SRC…` `--cache-dir` `--stems` `--aspect` `--quality` `--gpu` `--workers` `--no-guard` `--frame-hashes F` `--no-script` `--poster` |
| `shard plan <file>` | which scenes each of N machines renders | `--n` `--costs` `--fps` `--json` |
| `cache export \| import \| ls` | the scene cache as a tar that travels | export: `--out` `--scenes`; all: `--proxy` `--cache-dir` `--name` |
| `encode <file \| mp4>` | the delivery file (the YouTube upload, or a file at its size budget), the poster as its cover | `--to shorts\|youtube\|whatsapp\|<N>MB\|tiktok\|reels` `--mp4` `--out` `--poster [PNG]` `--no-poster` `--aspect` `--preset` |
| `poster <file>` | the best frame → `poster.png` + `thumb.png` | `--at` `--per-scene` `--aspect` `--out` |
| `variants <file>` | N variants of one file, built; judged and ranked | `--n` `--axes style,palette,hook,pace,music,tension,time` `--seed` `--judge` `--no-original` `--pick K\|best` |
| `reverse <mp4>` | the scene file back out of a Reely mp4; any other → a scaffold | `--out` `--force` `--show` `--foreign` `--title` |
| `direct <file>` | the whole pipeline unattended, an exit code per step; a loop's seam measured by `loopqa` (exit 10) | `--deliver` `--loop` `--proxy-only` `--estimate` `--passes` `--bar` `--ledger` `--workers` |
| `analytics import \| show \| weights` | views and retention → `videos/.analytics.json`; the judge reweighted | import: `--into` `--replace`; show: `--bar` `--json` |
| `selftest [names…]` | the toolchain's own tests | `--quick` `--slow` `--golden` `--only` `--shard K/N` `--tag` `--skip-tag` `--plan` `--timings` |
| `golden save \| check \| against <ref> \| list` | the regression baseline of every frame and audio bounce | check: `--quick` `--allow` `--diff-dir` `--brief` `--strict-new` `--baseline`; save: `--update` `--lock` `--frames` |
| `showreel` | the ten reference productions: build → check → proxy → judge (→ loopqa) | `--only 03,07` `--list` `--workers` |

Most commands that open a browser also take `--chrome PATH` (or `$REELY_CHROME`). Every option of `build.py`,
`record.py`, `sheet.py` and `styles.py` is in **[docs/commands.md](docs/commands.md)**.

</details>

---

## The example videos

<img src="docs/img/readme-videos.webp" alt="One frame of each example video: yawn, ice, sky, salt, seed, leaves, faceid and penguin" width="100%">

<p align="center"><sub>A frame of every video in <code>videos/</code> — flat, watercolor, papercut, dotmatrix and the realistic render mode.</sub></p>

| file | video | format | style | shows |
|---|---|---|---|---|
| `videos/seed.scene.js` | How Does a Seed Know Which Way Is Up? | 10 × 8 s = 80 s | `watercolor` | the proof video and the [live demo](https://office212.github.io/reely/demo/) |
| `videos/sky.scene.js` | Why is the sky blue? | 10 scenes, narration-timed ≈ 76 s | any | built with blocks only; style-agnostic: the file `styles.py` renders in all 22 styles |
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

**How fast** (4 CPUs, a 2D style, `--no-cache`, the whole run: build page, sound bounce, capture, encode, assembly).
Per frame, drawing the stage costs about 17 ms of CPU and libx264 `medium` about 58 ms; moving the 8 MB frame out of
Chromium used to cost about 50 ms more (the renderer, the blob registry and the network service each copy it). So the
page now sends only the **rows that changed** since the frame before (a header of runs, then those rows; the first frame
of a capture whole, a held frame no rows), **four frames' worth in one POST**, with one POST in flight while it draws
the next. The recorder writes the runs into its copy of the last frame and hands the encoder the whole frame, so the
encoder gets the same pixels and writes the same segment bytes as before (checked on the three videos below, and by
`tests/unit/capture_test.py` and `tests/browser/capture.py`). `--frame-hashes F` writes each frame's sha1 as JSON (with
`--capture raw`) to compare two records frame by frame.

| video | frames | before | after | frames/s | CPU (core-s) |
|---|---|---|---|---|---|
| `videos/seed.scene.js` (watercolor, 80 s) | 1920 | 89–91 s | 66–71 s | 21 → 28 | 319 → 261 |
| `showreel/05-camera.scene.js` (flat, 50 s, camera moves) | 1200 | 53–56 s | 47 s | 22 → 26 | 190 → 177 |
| `showreel/04-stop.scene.js` (halftone, 18 s) | 432 | 25 s | 16 s | 17 → 27 | 76 → 57 |

The encoder is now most of the time (x264 `medium` at crf 18 stays: `fast` saved 9 % of its CPU, `veryfast` half, at a
visible loss). A camera move changes most rows (05-camera: 71 % of rows a frame against seed's 40 %), so it gains least.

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

### Render speed

`reely bench` draws one dense benchmark video (`tests/bench.scene.js`) in every style at 1080×1920 and splits a frame's cost; the full table, where each style's time goes and the machine are in [docs/perf/README.md](docs/perf/README.md). On a 4-core Intel(R) Xeon(R) Processor @ 2.30GHz, ms per frame (median):

| style | draw | capture | encode | total (4 browsers) | a 70 s video | budget |
|---|---|---|---|---|---|---|
| `pixel` | 10.0 | 19.3 | 26.0 | 17.7 | 43 s | 20 ms · fast |
| `swiss` | 5.8 | 33.4 | 21.3 | 22.1 | 53 s | 15 ms · fast |
| `flat` | 15.2 | 29.2 | 21.6 | 24.4 | 58 s | 25 ms · fast |
| `thermal` | 13.8 | 33.7 | 30.0 | 25.7 | 61 s | 25 ms · fast |
| `retro` | 12.6 | 33.2 | 34.8 | 27.0 | 64 s | 20 ms · fast |
| `woodcut` | 17.6 | 29.7 | 33.2 | 27.8 | 67 s | 30 ms · fast |
| `isometric` | 25.6 | 33.7 | 25.6 | 29.8 | 71 s | 40 ms |
| `origami` | 21.8 | 30.0 | 29.3 | 31.1 | 74 s | 35 ms · fast |
| `glossy` | 30.2 | 35.3 | 27.9 | 32.9 | 79 s | 50 ms |
| `papercut` | 28.6 | 30.8 | 35.5 | 32.9 | 79 s | 45 ms |
| `chalkboard` | 34.3 | 31.2 | 35.6 | 34.1 | 81 s | 55 ms |
| `watercolor` | 26.6 | 33.5 | 36.3 | 34.2 | 81 s | 45 ms |
| `noir` | 29.5 | 35.8 | 39.3 | 34.6 | 82 s | 50 ms |
| `dotmatrix` | 37.9 | 35.2 | 31.8 | 35.3 | 83 s | 60 ms |
| `halftone` | 30.6 | 31.6 | 45.5 | 35.5 | 84 s | 50 ms |
| `neon` | 33.8 | 36.1 | 33.0 | 36.5 | 86 s | 55 ms |
| `glass` | 20.7 | 35.1 | 35.1 | 38.4 | 88 s | 35 ms · fast |
| `blueprint` | 41.2 | 36.0 | 40.9 | 39.8 | 94 s | 65 ms |
| `stainedglass` | 49.5 | 33.8 | 37.7 | 40.8 | 97 s | 80 ms |
| `space` | 63.2 | 33.2 | 38.9 | 54.3 | 119 s | 100 ms |
| `three3d` | 151.1 | 35.0 | 44.1 | 111.0 | 240 s | 235 ms |

**draw** is the page's `render(t)`, **capture** the readback and the hand-off to the recorder, **encode** the record's libx264 (crf 18, medium) alone, **total** a real `record.py` run in steady state; a 70 s video at 30 fps includes the one-time costs. Budgets live in `styles/budgets.json` (1.5× the measured median, normalised on another machine by a calibration loop): `reely bench --check` fails a style over its budget or one without a budget, `reely check` prints the style's line, and the selftest runs `reely bench --quick --check`. A new style adds its budget with `reely bench --styles <id> --write-budgets`.

## How it works

| file | role |
|---|---|
| `engine.js` | deterministic player, utility belt, typography, transitions, timeline, physics |
| `audio.js` | master clock, scheduler, effect library, generative music, narration bus, loudness |
| `director.js` | narrative arc for any scene count: intensity, sound density, music moods, pacing |
| `styles/*.js` | the twenty-two style modules (`_kit.js` is the shared kit for the twelve newest; `_genome.js` paints a style written as data) |
| `styles/genomes/*.json` | style genomes (`reely style invent / breed`): palette, fonts, brush, shape, backgrounds, motion and sound as data |
| `styles/_cast.js` · `_gltf.js` · `_hair.js` · `_skin.js` | the realistic cast: the Vitruvian, MakeHuman, stylized and sculpted bodies, the facial rig, glTF models, strand hair, the skin model |
| `assets/` | the cast's committed models and maps (`vitruvian/` `makehuman/` `stylized/` `animals/`), each with its licence in `CREDITS.md` |
| `styles/realistic.js` · `styles/_models.js` | the realistic render mode: renderer, light rigs, lens, particles · the sculpting kit and the subjects |
| `blocks.js` · `objects.js` | the block catalog (comparison, flow, graph…) and the icon library every style draws in its own look |
| `modules/*.js` | twenty-six engine modules bundled into every video: `series` `motion` `tension` `cuts` `edit` `multiplane` `droste` `camera` `beats` `tracks` `kinetic` `loop` `reactive` `morph` `worlds` `graphics` `fx` `synth` `sound` `arrange` `foley` `musicform` `voicescore` `mic` `timewarp` `colorscript` (`./reely catalog` lists what each reads and hooks) |
| `palettes.json` | eighteen named palettes; every style takes any palette |
| `videos/seed.scene.js` | the proof video (watercolor, 10 × 8 s) |
| `videos/leaves.scene.js` | 9 scenes × 70/9 s = 70 s (papercut) |
| `videos/salt.scene.js` | 12 scenes × 7.5 s = 90 s (flat), scored by the director |
| `videos/faceid.scene.js` | 5 scenes × 8 s = 40 s, written for `dotmatrix` |
| `videos/sky.scene.js` | a style-agnostic video: `python build.py videos/sky.scene.js --style neon` |
| `fonts/` | woff2 files + `fonts.json` manifest (all SIL OFL, licences included) |
| `vendor/three.min.js` | Three.js r187 as one classic script (MIT), inlined only for the 3D styles |
| `videos/ice.scene.js` · `penguin.scene.js` · `yawn.scene.js` | block-built, narration-timed videos; `penguin` is the realistic example, `yawn` the first directed with `reely direct` |
| `showreel/` | the ten reference productions `reely showreel` builds, judges and loop-checks |
| `reely.py` | the command line: `new` `script` `narrate` `dev` `preview` `check` `render` `qa` `real` `catalog` `build`, plus every `tools/<name>.py` with a `HELP` line — 42 commands ([command reference](#command-reference)) |
| `studio/` · `tools/studio.py` · `tools/_scenefile.py` | the no-code studio: the page (plain HTML, CSS, JS), its local server and the scene-file reader that saves only what changed |
| `styles/_sets.js` · `_grammar.js` · `_acoustics.js` · `_world.js` | the realistic sets, the camera's grammar (operator, coverage, the 180° rule), the sound of the set, and the world alive (light tracks, weather, practicals, screen, cold) |
| `series/` | series bibles (`reely series`), e.g. `kitchen.json` |
| `build.py` · `record.py` · `sheet.py` · `qa.py` · `styles.py` | bundle · render to mp4 (scene cache) · QA sheet + layout + encoding cost · QA of the recorded file · style contact sheet |
| `tools/` | `beats.py` (`reely beats`) · `loopqa.py` (`reely loopqa`) · `analyze.py` (`reely analyze`) · `tension.py` (`reely tension`) · `judge.py` (`reely judge`, the bar in `judge.bar.json`; `_fixes.py` its fixes, `retention.py` its retention curve) · `fairness.py` (`reely fairness`) · `perfect.py` (`reely perfect`) · `concepts.py` · `direct.py` · `fingerprint.py` · `reverse.py` · `colorscript.py` (`reely colorscript`) · `eyetrace.py` · `variants.py` · `poster.py` · `storyboard.py` · `encode.py` · `aspect.py` (`//@aspect`) · `series.py` · `topics.py` · `episode.py` · `analytics.py` · `shard.py` · `cache.py` · `likeness.py` · `voices.py` · `tts.py` · `align.py` (the voice) · `studio.py` · `_scenesrc.py` · `_devedit.py` (the live editor) · `frames.py` · `realism.py` (the quality gate) · `genome.py` (`reely style`) · `groove.py` (`narrate --groove`) · `showreel.py` · `gallery.py` (the README's pictures) · `guide.py` (the complete guide, HTML + PDF) · `vitruvian.py` · `makehuman.py` · `stylized.py` · `bake_scan.py` · `animal_import.py` (the cast's offline asset builders) · `selftest.py` · `golden.py` · `_harness.py` (pixels and sound of a built page, for tests) · `_cost.py` (the encoding-cost estimate) |
| `tests/` | fixtures (small scene files that each pin one behaviour), `tests/unit/` (Node and Python), `tests/browser/` |
| `docs/` | the GitHub Pages site and the built demo; the complete guide (`reely-guide.html` / `.pdf`, built from `guide/parts/`); `realistic.md`, `recording-and-qa.md`, `commands.md`, `realism-audit.md`, `agent-test-prompt.md`; `quality/stage-NN/` (the program's proofs) |
| `CLAUDE.md` · `SKILL.md` | the working notes for agents: scene format, block / object / realistic / module catalogs, word anchors, layout QA · the craft: quality bar, workflow, motion and sound |

<details>
<summary><b>🧩 Engine modules: <code>Reel.extend</code> and the hook points</b></summary>

<br>

**Everything past the core plugs in the same way.** Every `modules/*.js` is bundled into every video (alphabetically,
after engine, audio, director, objects and blocks, before the style) and registers itself with `Reel.extend({ id,
order, about, keys, …hooks })`; a lower `order` wraps the rest (series 5, motion 10, tension 15, cuts 16, edit 17, multiplane 18, droste 19, camera 20, beats 25, tracks 30, kinetic 35, loop 40, reactive 45, morph and worlds 50, graphics 52, fx 54, synth 58, sound 60, foley 62, musicform 63, voicescore 64, mic 66, timewarp 95, colorscript 97). A scene file may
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
| ghost | a caption chip is on screen with no words to read on it |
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


---

## The quality program

<p align="center">
<img src="https://img.shields.io/badge/stages_merged-26%2F26-3fb950?style=for-the-badge" alt="26 of 26 stages merged">
&nbsp;
<img src="https://img.shields.io/badge/character_realism-91_→_97-0ea5a4?style=for-the-badge" alt="Character realism from 91 to 97">
&nbsp;
<img src="https://img.shields.io/badge/showcase-97%2F100-8a5cf6?style=for-the-badge" alt="The showcase judged 97 of 100">
</p>

[PROGRAM.md](PROGRAM.md) is the long program that took the engine from stylised explainers to a speaking, moving
realistic cast and a no-code studio, one stage and one pull request at a time. Every stage that touched the realistic
people shows its proof: `reely frames against main --publish docs/quality/stage-NN` renders the three frames of the frozen
fixture `tests/quality.scene.js` (close-up, medium, wide) before and after, each graded for character realism
(`tools/realism.py`). The proofs are in [docs/quality/](docs/quality/) (stages 00–17 and the [finish line](docs/quality/finish/)).

<details>
<summary><b>All 26 stages, their pull requests and the realism grade</b></summary>

| # | stage | what it added | PR | realism |
|---|---|---|---|---|
| 0 | the quality gate | `reely frames`, the realism grade, `Reel.real.probe()` | [#27](https://github.com/office212/reely/pull/27) | 91 |
| 1 | portrait light and camera | loop / rembrandt / window rigs, 3/4 views, near-eye focus, ≥ 50 mm on faces, shaped catchlights, saccades | [#30](https://github.com/office212/reely/pull/30) | 91 → 93 |
| 2 | complexion | blood, under-eyes, beard shadow, moles, a seeded asymmetry per person | [#31](https://github.com/office212/reely/pull/31) | 93 → 94 |
| 3 | hair and skin optics | patchy roots, flyaways, strand variation; ears, nostrils and lips glow when backlit | [#32](https://github.com/office212/reely/pull/32) | 90 → 95 ¹ |
| 4 | body idle | a wandering breath, weight shifts, drifting arms, living fingers | [#33](https://github.com/office212/reely/pull/33) | 95 → 97 |
| 5 | the face's small life | irregular blinks, a breath before a phrase, brow flashes, `gaze: 'conversation'` | [#34](https://github.com/office212/reely/pull/34) | 97 |
| 6 | cloth | real sleeves, creases at the joints, a skirt on a damped spring | [#35](https://github.com/office212/reely/pull/35) | 97 |
| 7 | sets | `room` `lab` `street` in depth layers, contact shadows, floor reflections | [#36](https://github.com/office212/reely/pull/36) | 97 |
| 8 | camera language | the operator's hands, coverage and the 180° rule, the key-word rack | [#37](https://github.com/office212/reely/pull/37) | 97 |
| 9 | post | halation, exposure-reactive grain, skin protection, gamut compression | [#38](https://github.com/office212/reely/pull/38) | 97 |
| 10 | the sound of the set | room tone, cloth and footsteps on the body's plan, a reverb per set | [#39](https://github.com/office212/reely/pull/39) | 97 |
| 11 | QC hardening | the frame guard (black, flat, NaN), the file-length check, a face per base in golden | [#40](https://github.com/office212/reely/pull/40) | 97 |
| ★ | finish line one | `videos/voice.scene.js`: every stage in one video, judged 97/100 | [#41](https://github.com/office212/reely/pull/41) | 97 |
| 12 | speed | picture and sound cached apart; the judge reuses the record; foley without lighting | [#42](https://github.com/office212/reely/pull/42) | 97 |
| 13 | the voice | Kokoro neural TTS offline, breaths and a booth, phonemes by alignment | [#43](https://github.com/office212/reely/pull/43) | 97 |
| 14 | gestures and emotion | gestures on phrases and stressed words, a face coloured by the text | [#44](https://github.com/office212/reely/pull/44) | 97 |
| 15 | interaction | listeners nod and mirror, a glance at the graphic, a flinch at a slam | [#45](https://github.com/office212/reely/pull/45) | 97 |
| 16 | bodies in the set | walk, sit, lean, hold a phone, a cup or a mic; IK feet, a real grip | [#54](https://github.com/office212/reely/pull/54) | 97 |
| 17 | the world alive | light tracks and twilight, weather, practicals, a screen, glass, cold breath, a watching animal | [#55](https://github.com/office212/reely/pull/55) | 97 |
| 18 | graphics in the world | pins tracked onto the shot, a glowing waveform, a flight into the diagram, one-word captions | [#51](https://github.com/office212/reely/pull/51) | 97 |
| 19 | music with a form | intro, build, drop, landing; silence as an effect; proximity; the voice placed | [#46](https://github.com/office212/reely/pull/46) | 97 |
| 20 | the director's eye | the storyboard, coverage and the automatic edit, punch-ins, B-roll, realistic hooks | [#47](https://github.com/office212/reely/pull/47) | 97 |
| 21 | a harder judge | every person graded, taste, a fix per failure, retention, music lanes from tension, fairness | [#48](https://github.com/office212/reely/pull/48) | 97 |
| 22 | delivery and growth | 16:9 and 1:1, the poster on every delivery, analytics, series, topics, episodes, time of day | [#53](https://github.com/office212/reely/pull/53) | 97 |
| 23 | infrastructure | shards across machines, the scene cache as a tar, the live editor in `reely dev` | [#49](https://github.com/office212/reely/pull/49) | 97 |
| 24 | a likeness from a photo | tone, hair, eyes and face shape from one photo, behind consent | [#50](https://github.com/office212/reely/pull/50) | 97 |
| 25 | the studio | `reely studio`: a no-code, accessible, installable app over all of it | [#52](https://github.com/office212/reely/pull/52) | 97 |
| ★★ | finish line two | [the rain showcase](#the-second-showcase-made-in-the-studio), made entirely in the studio, judged 95/100 | ★★ PR | 96 |

</details>

<sub>The realism column is the gate's grade on `tests/quality.scene.js` (the mean of the close-up and the medium frame).
¹ Stage 3 added the `flyaway` part, which lowered the baseline to 90 before the stage raised it to 95. Stages 14–25 were
built in parallel on their own branches and merged as a chain, each PR holding the one before; the frames held at 97
through every one of them.</sub>

**What is still open** (PROGRAM.md's own list, said plainly). The renderer still owes a **skin-tone gap**: the fairness set
grades the women with dark and deep skin 87–89 against 97 and up for the lightest faces (a spread of 12.9 points, held
under a bound of 14 but not closed). There are **two scene-file editors** to unify — `tools/_scenefile.py` behind the
studio and `tools/_scenesrc.py` behind `reely dev`'s panel — which edit the same files by different rules. The first
showcase's **scene 9 scores 0 on the grade's `life` part**, though the video as a whole is judged 97. And finish line two
— a showcase made entirely in the studio — is the next step.

---

## Test it with an AI agent

[docs/agent-test-prompt.md](docs/agent-test-prompt.md) is a prompt to hand to an AI coding agent with a shell and a copy of
the repository. It maps the engine as it is on `main`, has the agent build one complete video in a sandbox branch (never
on `main`, heavy jobs one at a time under `flock /tmp/reely-heavy.lock`), and asks for a report of what worked and what
broke. It is the quickest way to give Reely a first outside user — and to find what this README gets wrong.

---

## Status

**Beta.** Everything in [PROGRAM.md](PROGRAM.md) is built: all 26 stages (0–25) are merged, each with its tests and, for
the realistic people, its before / after proof. It is not called 1.0 yet, for the reasons below.

**What is done**

- ✅ **All 26 stages merged** — from the quality gate (#27) to the studio (#52); the realism grade went 91 → 97.
- ✅ **CI on every pull request**: every build, `reely selftest` in six time-balanced shards, `styles.py` on every style,
  the layout QA, the catalog; `selftest --quick` on every push to `main` (255 of 255 checks passed on 2026-12-08); everything, `--slow` included, every night.
- ✅ **A regression baseline** of every frame and every sound (`reely golden`): the videos, `sky` in every style and
  every fixture, plus one face of every character base in each run.
- ✅ **The first showcase judged 97/100** (`videos/voice.scene.js`); `yawn` was directed from a topic to a 14.2 MB
  WhatsApp file judged 94; the ten showreel productions are judged unattended by `reely showreel`.

**Why it is not 1.0**

- 🎨 **The skin-tone gap.** The fairness set grades women with dark and deep skin 87–89 against 97 for the cast as a
  whole (a spread of 12.9 points, held under a bound of 14 — measured, not closed).
- ✂️ **Two scene-file editors**, `tools/_scenefile.py` (the studio) and `tools/_scenesrc.py` (`reely dev`'s panel), edit the
  same files by different rules and are not unified yet.
- 🐢 **A full realistic render on a CPU takes over an hour** (2–4 s a frame at full quality; the 84 s penguin example took
  77 minutes). `--gpu` is implemented for the three 3D styles and still untested on real GPU hardware.
- 👥 **No external users yet.** [docs/agent-test-prompt.md](docs/agent-test-prompt.md) exists to change that: hand it to an
  AI agent and read its report.
- 🏷️ **No versioned releases.** `main` is the product; there are no tags, changelog or packages.

**Known limits**

- **Realistic is a render look, not photography.** Close up, a face is a lit sculpture ([docs/realistic.md](docs/realistic.md)
  compares it plainly with a reference clip); the voice showcase's scene 9 scores 0 on the grade's `life` part.
- **Walking, sitting, leaning and holding** are the Vitruvian body's; gestures are the Vitruvian and stylized bodies'.
- **16:9 and 1:1** are drawn by twelve styles (flat, glass, halftone, isometric, neon, noir, papercut, pixel, swiss, thermal, watercolor, realistic);
  the others refuse another aspect with one line.
- **The penguin example has no voice:** its word timings are estimated (`reely narrate --estimate`).
- **Most example videos predate** the camera, tracks, the beat grid, sound design and the rest; the fixtures in `tests/`,
  the showreel, `yawn` and `voice` use them. A sound bed from an audio file (`file:`) is not built: beds are synthesised.
- **Live 60 fps at full 1080×1920 is not reached on a CPU.** The adaptive governor lowers the resolution; recording is
  unaffected.
- **Twenty-two styles** cover twenty-two videos with no repeat (nineteen without the GPU styles); `reely style invent` / `breed`
  writes more as genomes. The goal is fifty hand-made ones.

**Next:** the open items above (★★, the studio showcase, is done: judged 95/100).
Planned: the `thesis` key (the video's one sentence, read back against its scenes). **Shelved:** the realistic Sphynx cat
and Akhal-Teke horse (Animal Animator, CC BY 4.0): the `cat` stays sculpted and the `horse` plays Quaternius's CC0 model
(`assets/animals/README.md`).

<details>
<summary><b>Earlier notes (2026-12-06 … 12-08)</b></summary>

<br>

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

</details>


---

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
| *the Kokoro model is not installed* | the neural voice is fetched once: `./reely voices install kokoro` (≈ 132 MB); or narrate with the espeak-ng draft (`--engine espeak`, the default) |
| `BUILD FAILED` … *//@aspect 16:9: the woodcut style draws 9:16 only so far* | only flat, glass, halftone, isometric, neon, noir, papercut, pixel, swiss, thermal, watercolor and realistic draw 16:9 and 1:1: render in one of them, or keep 9:16 |
| `BUILD FAILED` … *//@likeness* | the line needs `consent=yes`, a file `reely likeness` wrote and nobody edited since, and a realistic person with `options: { likeness: true }` (not the stylized body) |
| a person's `walk`, `pose: 'sit'` or `hold` is refused | walking, sitting, leaning and holding are the Vitruvian body's: leave out `base` / `body`, or let the person stand |
| the studio opens a file read-only | it has `draw()` / `setup()` code or the older `//@scenes` + `titles` shape: edit it by hand (the job buttons still work) |
| the studio's Save refuses | the file changed on disk since the page read it: reload the video (the page keeps your edits until you do) |
| `render --merge` names a scene no shard brought | a shard was rendered from another revision, or missed it: render that scene with `--scenes N`, then merge again |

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

