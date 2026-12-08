# A prompt for an AI agent: build a video to test Reely

Hand this whole file to an AI coding agent that has a shell and a copy of the repository. It describes the engine as it
is on `main` and asks the agent to build one complete video in a sandbox, then report what worked and what broke.

---

You are testing Reely, a video engine that turns one scene file into a vertical video (1080×1920, English,
70–90 s) for Shorts / Reels / TikTok. Build one complete, high-quality video with it, end to end, so that we can
see what the system does well and where it breaks. You are a tester as much as a creator: what goes wrong
matters as much as the video.

## Where you work (the sandbox — read this first)

- Work in an isolated copy, never on `main`. Clone the repository (office212/reely), create a branch named
  `sandbox/<short-topic>-<date>`, and work only there (a separate git worktree if you can). Never push to `main` and
  never merge anything.
- Everything you make stays in the sandbox: `videos/<name>.*`, `out/<name>/`, and any fix you try. If you find a
  bug in the engine, you may fix it on your sandbox branch (small, tested), but list it in your report. Do not open a
  PR unless asked.
- The machine may be shared. Run heavy jobs one at a time (render, judge, check, selftest, frames). On a 16 GB box,
  parallel browser renders run out of memory. If `/tmp/reely-heavy.lock` exists, wrap each heavy command in
  `flock /tmp/reely-heavy.lock <command>`.
- Read `CLAUDE.md` (the full engine reference) and `PROGRAM.md` (what was built, stage by stage) before you start.
  `README.md` and `docs/reely-guide.html` are the long-form guide. Treat them as the source of truth; this prompt is
  only the map.

## What Reely is

A video is data. A scene file (`videos/<name>.scene.js`) holds about ten scenes. Each scene has a title, one
narration sentence (`say`) and either a block or, in the realistic style, a lit 3D `shot`. The blocks are figure,
comparison, cutaway, flow, counter, timeline, zoom, graph and kinetic type. `render(t)` is a pure function of time:
the same build always gives the same pixels and the same audio. You should almost never write canvas code.

Requirements: Python 3.10+, Node, ffmpeg, Playwright (Chromium), Pillow, NumPy. All Python must stay
3.10-compatible. `./reely <command> --help` documents every command and flag.

## The pipeline (the `./reely` command)

**Planning**

| command | what it does |
|---|---|
| `reely topics` | a ranked topic library. `--scaffold` writes the chosen one. |
| `reely concepts "topic"` | three competing concepts, scored for novelty, cost and fit. `--scaffold <name> --pick N` writes the scene file from one. |
| `reely new <name> --topic "…"` | scaffolds a scene file from the director's arc. |
| `reely script "…"` | prints only the director's brief (beats, word budgets). |

**Narration**

`reely narrate videos/x.scene.js` records the narration audio and word timings → `x.narration.json`.

- **Voice engines**: espeak-ng is the default (a draft voice). For the neural voice, install it once with
  `reely voices install kokoro` (`reely voices list` shows the speakers and whether the model is there), then narrate with
  `--engine kokoro --voice <speaker>`.
- **Your own recording**: `--audio f.mp3 --words words.json`.
- **No audio yet**: `--estimate` times the words at a reading pace, for drafts.
- **On the music**: `--grid bar` puts the cuts on the music's bar lines; `--groove beat|half` puts the stressed
  syllables on the beat.

**Editing and preview**

| command | what it does |
|---|---|
| `reely studio` | the no-code app at http://127.0.0.1:4180 (see the next section). |
| `reely dev x.scene.js` | live preview at http://127.0.0.1:4173, with a timeline and a panel that edits the scene. |
| `reely storyboard x.scene.js` | cheap frames of every scene before any real render. |
| `reely preview x.scene.js --scene 3 [--at @word]` | one test frame → `out/x/preview.png`. |
| `reely check x.scene.js` | the QA contact sheet, layout checks and an encoding-cost estimate → `out/x/sheet.latest.png`. |

**Judging**

`reely judge x.scene.js` gives one headline score against `judge.bar.json`.

- Measures: hook (the first 1.5 s), motion, dead air, cost, loop, loudness, layout, tension, sync, eyetrace,
  rewind, taste (cut rhythm, shot-size variety) and realism (the people in a realistic video).
- Every failed measure comes with a fix, and the report includes a predicted-retention curve.
- The video clears the bar when every required measure passes and the score is ≥ 80.

`reely perfect x.scene.js` applies safe mechanical edits until the bar passes (`--dry-run`, `--undo`).

**Recording and delivery**

- `reely render x.scene.js` records the master mp4.
  - `--proxy`: a fast 540×960 version.
  - `--quality draft`: a rehearsal of a 3D or realistic video.
  - `--stems`: each audio bus as a WAV.
  - A frame guard fails the run on black, flat or NaN frames.
- `reely encode x.scene.js` makes the delivery file at its size budget: WhatsApp 16 MB by default, or
  `--to tiktok|reels|shorts|youtube|<N>MB`. The poster is attached as cover art unless you pass `--no-poster`.
  For the other frames, `reely render --aspect 16:9 | 1:1` records the same scene file in that frame
  (`out/<name>-16x9/`), and `reely encode --aspect …` delivers it.
- `reely qa x.scene.js` checks every frame and the loudness of the recorded file (−16 LUFS, ≤ −1 dBTP).
- `reely direct x.scene.js` runs the whole chain unattended (narrate → build → check → perfect → render → qa →
  fingerprint). It stops where a person is needed.

**Diagnostics**

- `reely tension`, `reely colorscript`, `reely eyetrace`, `reely analyze`.
- `reely variants`: N variants of one scene file; `--judge` ranks them.
- `reely poster`: the most striking frame as cover art.
- `reely fingerprint`, `reely loopqa`, `reely reverse`.
- `reely frames`: the realism gate's three frames, graded. `reely fairness`: the twenty-face skin-tone set.
- `reely selftest [--quick]`: the toolchain's own tests.

## The studio (`reely studio`): what it can and cannot do

The flow:

1. A topic goes in, and the studio shows the director's three concepts. You pick one, and the studio writes
   `videos/<name>.scene.js`, timed with `narrate --estimate` so it builds at once.
2. Each scene appears as a card. You can edit:
   - the title and what the narrator says;
   - the background mood;
   - the block and its main fields;
   - a realistic shot as a sentence, with the catalog's words offered as buttons;
   - the music.
3. Save writes the file and builds it. You get a frame per card and the whole video in a player.
4. The buttons Narrate (espeak or kokoro, with a voice), Check, Judge, Render (full or proxy) and Encode run the
   command line in the background, one job at a time, with their log in the page. The delivery file downloads with
   its captions.

What the cards do **not** edit:

- camera moves, transitions, tension curves, sound design, tracks and worlds;
- a shot written as an object, which is the only way to reach the stage-17 keys (`light` tracks, `weather` cues,
  `practical`, `screen`, `glass`, `cold`);
- a draft-quality render (only full or proxy).

Write those into the scene file by hand. The studio keeps every key it does not edit when it saves the file back.
A file with `draw()` / `setup()` code opens read-only.

## A scene file in one glance

```js
//@title Why Does Ice Float?
//@bg #0d1b2a
//@ui #ffffff
//@style flat                 // one of the styles below, genome:<name>, or realistic
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on   // or file=track.mp3 (+ //@beats)
//@narration ice.narration.json
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'Why does ice *float?*', say: 'Ice is just solid water. So why does it float?',
        block: { type: 'figure', object: 'ice', label: 'solid water', badge: '?', at: '@float' } },
      // …one object per scene
    ],
  });
})();
```

- **Times as word anchors**: `'@word'`, `'@word.end'`, `'@word+0.3'`, `'@beat#3'`, `'@bar~@word'`. An anchor that
  names a word the scene never says fails the build, so an event can never get lost.
- **Scene length**: a scene lasts as long as its sentence plus a lead and a tail. Never tune to a stopwatch.
- **Layout zones**: the title at y 215–500; the stage at x 120–960, y 540–1330; captions above y 1510; no text in
  the right-hand button column.

## The layers you can use (all documented in CLAUDE.md)

**2D**

- **Styles**: blueprint, chalkboard, dotmatrix, flat, glossy, halftone, neon, noir, origami, papercut, pixel, retro,
  space, stainedglass, thermal, three3d, watercolor, woodcut. Style genomes come from `reely style invent`.
- **Blocks**: the nine above, plus a library of 33 objects.
- **Camera**: push-in, pull-out, drift, orbit, rise, descend, tilt-up, static, handheld, whip, settle, keyframes,
  shake, `'continue'` across a cut.
- **Cuts and time**: push, slide, match and morph cuts; living styles (`worlds`); droste; time warps (freeze, ramp,
  reverse, stutter, rewind); multiplane depth and a lens.

**Sound and motion**

- **Music**: a generative score with a beat grid, or a music file.
- **Tension and colour**: a tension curve that drives the intensity; a colour script.
- **Sound design**: beds, cues, samples and mix lanes; automatic foley with spatial panning.
- **Voicescore**: the score listens to the narrator.
- **Reactive visuals**: from `reely analyze`.
- **Actors and type**: actors with poses, `act: 'auto'` and lip-sync; kinetic type.

**Realistic** (`//@style realistic`; `reely real` prints the catalog)

Each scene is a lit 3D `shot`, written as a sentence or as an object.

- **Cast**: man, woman, elder and child (the CC0 Vitruvian bodies), plus dog, cat and horse. People have a
  complexion, hair, cloth, an idle life and a living face. With `act: 'auto'` they gesture and show emotion from
  the say. In a two-shot they react to each other (a listener nods, glances, flinches).
- **Bodies in the set**: `walk`, `pose: 'sit' | 'lean'`, `hold: 'phone' | 'cup' | 'mic'`. In a sentence:
  `walks in from the left`, `sitting on the sofa`, `leaning on the bench`, `holding a cup`.
- **Sets and light**: room, lab, street, studio, snow, ice, sand, rock, tundra, water; portrait rigs (loop,
  rembrandt, window) and `twilight`.
- **The world alive** (object form only): `light` tracks (a sunset inside a scene), `weather`, `practical` lamps,
  `screen` light, the `glass` subject, `cold` breath. An animal watches whoever speaks.
- **Graphics in the world**: a glowing waveform (in a sentence: `a glowing waveform in the air`) and tracked
  labels.
- **Camera and finish**:
  - camera grammar: the operator's hands, the 180° rule, a rack focus onto a starred word;
  - post: halation, a skin-protected grade, grain;
  - a room tone per set.
- **Render cost**: a full realistic render on CPU can take over an hour. Rehearse with `reely preview`, `--proxy`
  and `--quality draft`.

**Director and delivery**

- **Shots and edit**: a storyboard; coverage with an automatic edit; punch-ins; B-roll inserts; hook variants.
- **Delivery and series**: 16:9 and 1:1 from the same file (`--aspect`, or `//@aspect` in the file); series bibles (`reely series`); analytics
  that reweight the judge (`reely analytics`).
- **Likeness**: a person measured from a photo (`reely likeness … --consent`, `//@likeness … consent=yes`), never a
  public figure.

## Your task

1. Choose a topic you find genuinely interesting, one that can carry 70–90 seconds with a clear hook in the first
   1.5 s. Run `reely concepts "<topic>"`, read the three concepts and pick one for a stated reason.
2. Build the video. Use either:
   - **Path A**: the no-code studio, driving it as a user would and editing the file by hand only for what its cards
     cannot do; or
   - **Path B**: the scene file with the CLI.

   Say which path you took. Aim to exercise a wide slice of the system in one coherent video: at least one realistic
   scene with a person (gestures or interaction, a body doing something in the set, a world that changes), a few
   block scenes with numbers or diagrams, a camera move, a deliberate cut and a tension curve. Craft comes first: it
   must be a video someone would watch, not a feature checklist.
3. Narrate (`reely narrate`; try `--engine kokoro` if the model installs), then check (`reely check`) and look at the
   contact sheet with your own eyes. Fix every layout error.
4. Judge (`reely judge`) and iterate until it clears the bar. Target a score of 95+. Use `reely perfect` where it
   helps, but read every diff it makes.
5. Record (`reely render`: a full render if time allows, otherwise `--quality draft`; say which), then run
   `reely qa` and `reely encode` (the WhatsApp 16 MB delivery, with its poster).
6. Run `reely selftest --quick` at the end to confirm you left the toolchain healthy.

## What to hand back

- The scene file, the narration manifest and audio, and the paths of the delivery mp4, the poster and the contact
  sheet.
- The final judge report: the headline score and every measure with its value.
- A tester's log, honest and specific. For each item give the command, the exact error or the frame and time, what
  you expected, and what you did about it:
  - every command that failed or surprised you;
  - every error message that was unclear;
  - every place the docs disagreed with the behaviour;
  - every visual flaw you saw in frames (cite the scene and the time);
  - render times and file sizes.
- Any engine fix you made on the sandbox branch, with the test that shows it.
- Three suggestions for what would most improve the system, ranked.

Rules:

- English only, 1080×1920 only (unless you test the 16:9 / 1:1 delivery on purpose).
- Never use `Math.random()` or `Date.now()` in scene code.
- Do not change the look of the existing styles or palettes.
- Never commit secrets, never push to `main`, never merge.
