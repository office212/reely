# Reely — working notes for agents

Reely turns one scene file into a 1080×1920 vertical video (Shorts / Reels / TikTok, English, 70–90 s) — and, from the same
file, a 1920×1080 or a 1080×1080 one (`//@aspect`, `--aspect`; see "Aspect ratios").
`render(t)` is a pure function of time: the same build always gives the same pixels and the same audio.

A video is **data**: ten or so scenes, each with a title, a narration sentence and a block. You should not
need to write canvas code. The README has the long-form guide to the engine, the styles and recording.

## The pipeline

```
./reely concepts "…"                  three competing concepts for a topic, scored (novelty against videos/.ledger.json, cost — 0 for a
                                      style over the delivery budget, with the styles that fit named — fit);
                                      --scaffold <name> --pick N writes videos/<name>.scene.js from one
./reely new <name> --topic "…"        scaffold videos/<name>.scene.js from the director's arc
./reely script "…"                    just the director's brief (beats, word budgets) for a topic
./reely narrate videos/<name>.scene.js   narration audio + word timings → videos/<name>.narration.json (--grid bar: cuts on bar lines;
                                      --groove beat|half: the stressed syllables onto the beat grid; --preset hype: the
                                      narration's style, as //@voice says it — see "Narration styles")
./reely beats videos/<name>.scene.js  the beat grid of a //@music file= track → videos/<name>.beats.json (--snap: cuts against the grid)
./reely dev videos/<name>.scene.js    live preview + editor at http://127.0.0.1:4173 (rebuilds + refreshes on save; a timeline of
                                      the scenes, a panel that writes the selected scene's fields into the file; --no-editor)
./reely preview videos/<name>.scene.js --scene 3 [--at @word]   one test frame → out/<name>/preview.png (--at alone: 12.5 · 3:@word+0.2)
./reely check videos/<name>.scene.js  QA sheet + layout checks + encoding-cost estimate → out/<name>/sheet.latest.png, layout.latest.json
./reely render videos/<name>.scene.js record out/<name>/<name>.mp4 (unchanged scenes are reused; --no-cache; --stems: each bus as a WAV;
                                      a black, flat or NaN-marked frame or a file of the wrong length fails it — --no-guard;
                                      the page sends the encoder only the rows that changed, batched: seed's 80 s in ≈ 68 s on
                                      4 CPUs, 28 fps; --frame-hashes F: each frame's sha1 as JSON;
                                      --proxy: 540×960, fast encode → out/<name>/<name>.proxy.mp4, its own cache;
                                      --aspect 16:9 | 1:1: the same file in another frame → out/<name>-16x9/; build, check, preview,
                                      qa, judge, poster and encode take it too)
                                      --shard K/N: only that shard's scenes into the cache · --merge SRC…: the mp4 from other
                                      machines' caches, nothing rendered · --cache-dir DIR; see "Shards and the live editor")
./reely shard plan videos/<name>.scene.js --n N   which scenes each of N machines renders (balanced by cost; --costs a render.latest.json)
./reely cache export|import|ls videos/<name>.scene.js   the scene cache (segments + the bounced soundtrack) as a tar that travels
./reely encode videos/<name>.scene.js   the delivery file: the recorded master → out/<name>/<name>.<target>.mp4 (//@deliver, else
                                      whatsapp: 16 MB; --to shorts | youtube: the YouTube upload — the master's picture as it is
                                      (re-encoded crf 18 only past 24 Mbit/s), AAC-LC 384 kbit/s 48 kHz from the lossless bounce,
                                      +faststart; --to 25MB | tiktok | reels: two-pass to the budget, a remux when the master fits; the sound true-peak limited to −1.5 dBTP before AAC and measured ≤ −1, so qa passes;
                                      the poster as its cover art on every delivery — poster.png, made when missing or older than
                                      the master; --no-poster: the director's script instead) → encode.latest.json
./reely judge videos/<name>.scene.js  score the video against judge.bar.json on its proxy (rendered when missing or stale) → judge.latest.json
                                      (the bar's weights moved by videos/.analytics.json when there is one — --no-analytics)
                                      (a fix — a line, a diff where it can — for every failed measure; a predicted-retention curve
                                      → out/<name>/retention.latest.png)
./reely frames [against <ref>]        the quality gate's three frames (close-up, medium, wide of tests/quality.scene.js), graded for
                                      character realism; against <ref>: before / after → out/frames/compare.png (--publish DIR: a PR's proof)
./reely perfect videos/<name>.scene.js   proxy → judge → safe edits → judge again, until the bar passes (--score 95: and the score; --dry-run, --undo)
./reely fairness [set.scene.js]       equal quality across skin tones: the twenty faces of tests/fairness.scene.js graded for character
                                      realism, the spread (max − min) against its bound → out/fairness/fairness.latest.json + sheet.png
                                      (--only 1,19, --quality full, --max-spread N; exit 1 over the bound)
./reely qa videos/<name>.scene.js     check + every frame and the loudness of the recorded mp4 → qa.latest.json
./reely direct videos/<name>.scene.js   deliver → narrate → build → check → perfect → render (+ encode) → qa → fingerprint, unattended;
                                      stops where a person is needed (exit code per step; --proxy-only) → direct.latest.json
                                      (--loop: a seamless loop — //@loop on, its seam, fit=on — and a loop's seam measured by
                                      `reely loopqa` after the qa, exit 10 when it fails; see "Loop mode")
./reely fingerprint videos/<name>.scene.js   each scene's layout against the delivered ones in videos/.ledger.json (exit 1 on
                                      an equal layout, a warning from 80 % shared cells; --add records a delivered video;
                                      --propose: a re-layout of each drifting scene — a composition first, the hero kept —,
                                      measured, as a diff — --fix writes it;
                                      see "Layout variety")
./reely reverse out/<name>/<name>.mp4   the scene file + narration manifest back out of a Reely mp4, byte for byte (record.py
                                      embeds them; --no-script leaves them out); any other mp4 → a measured scaffold
./reely loopqa videos/<name>.scene.js  a //@loop on video's seam: picture (frame D vs 0, the wrap's step, colour), beat and sound (level, spectrum, the voice's room) → loopqa.latest.json (--fix)
./reely analyze videos/<name>.scene.js   the soundtrack per frame (mix + stems: level, bass/mid/high, onset, waveform) → videos/<name>.audio.json (//@analysis)
./reely tension videos/<name>.scene.js   the judge's tension component: the designed curve against the measured one (motion +
                                      loudness), its points and how far it moved the headline score → out/<name>/tension.latest.png
./reely colorscript videos/<name>.scene.js   the colour script as one strip: thumbnails, the palette per moment, the tension curve
                                      → out/<name>/colorscript.latest.png + .json (--frames N, --out DIR)
./reely style invent --seed N | breed a b | sheet <name> | show | list | check   style genomes: a visual style as data
                                      → styles/genomes/<name>.json, used with //@style genome:<name> (see "Style genomes")
./reely style contrast [--styles a,b] [--palettes x,y]   every 2D style × every palette × six moods: each title and label ≥ 4.5 : 1 (see "Variety")
./reely style distance [--check] [--palettes] | library | differ [--last 3]   how far apart the styles LOOK, measured on
                                      their pixels → out/variety/variety.latest.png + .json; the style library
                                      docs/styles-library.md; the looks farthest from the last delivered videos (see "Variety")
./reely framefill videos/<name>.scene.js   how much of the band between the title and the captions each scene's picture uses, and
                                      where its weight sits → out/<name>/fill.latest.json (--per-scene, --showreel; see "Frame fill")
./reely eyetrace videos/<name>.scene.js   the predicted gaze across every cut: cuts that make the eye jump, scenes that never
                                      settle → out/<name>/eyetrace.latest.png + .json (--jump 0.45, --fps 8; see "Eyetrace")
./reely variants videos/<name>.scene.js   N variants of one scene file (style, palette, hook, pace, music, tension; a realistic
                                      video's time of day) → out/<name>/variants/
                                      (--n 6, --axes, --seed; --judge: a ranked table; --pick K|best adopts one; see "Variants and poster")
./reely poster videos/<name>.scene.js   the best frame as cover art → out/<name>/poster.png + thumb.png (--at; encode attaches it)
./reely series new <name> | show | list | episode <name> --topic "…"   a series' bible: cast, set, light, look, music, an
                                      opening → series/<name>.json, used with //@series <name>; episode: videos/<name>-NN.scene.js
./reely episode next <series> --questions q.txt   the next episode from viewers' questions: clustered (no network), the most
                                      asked that is not answered yet scaffolded (--list, --pick K, --dry-run)
./reely topics [ideas.txt] [--series s]   a topic library ranked: novelty against the delivered videos, fit, hook, demand
                                      (--top N, --json, --scaffold NAME --pick K)
./reely analytics import stats.csv | show | weights   views and retention per second (CSV / JSON) → videos/.analytics.json;
                                      `reely judge` reweights the bar by what kept viewers watching (see "Delivery and growth")
./reely poster videos/<name>.scene.js   the best frame as cover art → out/<name>/poster.png + thumb.png (--at; encode … --poster attaches it)
./reely storyboard videos/<name>.scene.js   the director's board before any render: every scene's title, say, shot, edit and cheap
                                      frames (one per piece of its edit; a realistic video at the preview tier) → out/<name>/storyboard.latest.png
                                      + .json (--frames N, --max N, --quality; see "The director's eye")
./reely music list | demo --genre lofi --seconds 20 --out x.wav | sheet [--check]   the genre scores without a browser: the
                                      genres and instruments, one score as a WAV, every genre measured (see "Music")
./reely voices list | install kokoro | say "…" --voice am_michael   the neural voice's speakers and model (fetched once)
./reely voices presets | say "…" --preset trailer --out x.wav | sheet   the narration styles; one sentence in one; every
                                      preset reading one sentence → out/voices/<preset>.wav + sheet.json (measured rate, f0,
                                      loudness, pause ratio, tilt; how each pair differs) — see "Narration styles"
./reely real                          the realistic render mode's catalog (subjects, sets, lights, camera moves)
./reely likeness me.jpg --out videos/me.likeness.json --consent "I am the person in this photo or have their permission"
                                      a person's tone, hair, eye colour and face shape from ONE photo of a person who agreed →
                                      //@likeness me.likeness.json consent=yes (see "Likeness"; never a public figure)
./reely build videos/<name>.scene.js | --all     bundle only (under a second)
./reely studio [--port 4180] [--open]   the no-code studio at http://127.0.0.1:4180 (tools/studio.py + studio/): a topic → **Make my video**:
                                      the best of three concepts → a scene file with varied cards (tools/_studiomake.py) → ONE
                                      background pipeline (narrate → build → check → proxy → perfect → render → encode; step, percent,
                                      ETA, stop, resume, a sentence when a step needs a person) → the delivery file, played and
                                      downloaded in the page; choices (look gallery, palette, aspect, length, loop, voice, music, sfx,
                                      captions, own sentences) as //@ lines and video keys; cards (title, say, bg, block — particles,
                                      liquid, fold, pin, kinetic too —, camera, cut, tension, shot; Another layout, undo / redo,
                                      autosave), variants side by side, a project list with posters; the single jobs stay; saves
                                      rewrite only the values edited (tools/_scenefile.py), a draw()/setup() file is read-only;
                                      installable (PWA); accessible. See "The studio".
                                      `python3 tools/studio_showcase.py` remakes the second showcase, videos/rain.scene.js (judged 95), by
                                      driving the studio's own page (topic → concept → cards → Narrate … Encode; --steps)
./reely catalog [--write | --check]   the block / object catalog below, generated from the code
./reely showreel [--only 03,07] [--list]   the ten reference productions in showreel/: build → check → proxy → judge
                                      (→ loopqa) each, unattended → out/showreel/showreel.latest.json
./reely sfx list | play <name> --out x.wav | sheet | palettes   the designed effects library (72 sounds, synthesised): one as a WAV
                                      (--pitch --variation --key D --mood wonder), all as a contact sheet → out/sfx/sheet.wav + .png + .json
./reely bench [--styles a,b] [--quick] [--check]   per-style render speed on tests/bench.scene.js at 1080×1920: draw · capture ·
                                      encode · total ms a frame and the projected wall for 70 s → out/bench/bench.latest.json
                                      (--publish: docs/perf/; budgets in styles/budgets.json, normalised by a calibration loop;
                                      --check exits 1 over a budget or for a style without one — a new style adds its own:
                                      --styles <id> --write-budgets; `reely check` prints the style's line; run it under the lock)
./reely selftest [--quick] [words…]   the toolchain's own tests (unit, fixtures in tests/, browser); run after any change
```

`/new-video "topic"` (`.claude/commands/new-video.md`) runs all of it: topic → script → narration → scenes
from blocks → build → QA sheet → fix → record. `/direct "topic"` (`.claude/commands/direct.md`): three concepts → one
chosen for a reason → the scene file → `reely direct` until it is green.

`reely` is `reely.py`; `build` / `check` / `render` / `qa` hand their options to `build.py` / `sheet.py` / `record.py` / `qa.py`,
which still work on their own. Needs Python 3.10+, Node, ffmpeg, espeak-ng, Playwright + Pillow + NumPy (`requirements.txt`; sherpa-onnx for the neural voice).
All Python must run on **3.10** (the render machine's version; CI runs 3.10): no 3.11+/3.12-only syntax or library calls —
in an f-string's `{…}`, no backslash, no comment and never the string's own quote. `tests/unit/py310_test.py` checks every file.
If Playwright's own Chromium is missing, set `REELY_CHROME=/path/to/chrome`.

**Rules of the road:** work on a branch and open a PR — never push to `main`. CI (`.github/workflows/ci.yml`)
builds every video, runs `reely selftest`, runs `styles.py` on all styles, runs the layout QA on the block-built videos
and checks this file's catalog — on a PR in parallel jobs (unit + build, six selftest shards balanced by
`tests/ci-timings.json`, styles + renders); a push to `main` runs only `selftest --quick`; every night runs everything,
`--slow` included. A heavy realistic-character test carries `// tags: cast` (a browser test `TAGS = ("cast",)`): a PR runs
it only when `tools/ci_scope.py` finds a cast file changed (`_cast.js` `_skin.js` `_models.js` `realistic.js`, assets, …).
A new heavy cast test gets the tag; `reely selftest --plan --shard 6/6` shows where every check runs. Do not change the look of the existing styles or palettes. English only; the frame is 1080×1920 (9:16) unless the
file says `//@aspect 16:9` or `1:1` — the 9:16 render of every file stays byte for byte what it was (see "Aspect ratios").
The README's pictures (`docs/img/readme-*.webp`, and its front: the hero `hero-{dark,light}.svg`, `palettes.svg`, the
animated `reel` `demo` `card-*` cut from proxy records and the `styles-wall`) are drawn from the repository by
`python3 tools/gallery.py` (`--only <panel>`, `--list`): after a change that shows, draw its panel again and commit it with
the change (`tests/unit/readme_links_test.py`: every picture and anchor resolves, the vectors are current, an animation < 2.5 MB).
The complete guide (`docs/reely-guide.html` + `.pdf`) is assembled from `docs/guide/parts/*.html` by
`python3 tools/guide.py`: a change a user would look up there gets its part edited and the guide built again.

## A scene file

```js
//@title Why Does Ice Float?          required
//@bg #0d1b2a                         required — page colour behind the stage (hex)
//@ui #ffffff                         required — progress bar / caption highlight (hex)
//@style flat                         required — one of styles/*.js, or genome:<name> (see "Style genomes")
//@palette arctic                     optional — a name from palettes.json (or key=value pairs): every 2D style wears it (see "Variety")
//@texture static                     optional — static | live | off (default: the style's own; see "Encoding cost")
//@deliver shorts                     optional — shorts (YouTube Shorts: what every scaffold writes; youtube at 16:9) | youtube |
                                      tiktok | reels | whatsapp | <N>MB: where it goes, the budget `reely check` holds it to
//@aspect 9:16                        optional — 9:16 (default) | 16:9 | 1:1: the frame (see "Aspect ratios")
//@series kitchen                     optional — series/kitchen.json lays its look, cast and opening under the file (see "Series")
//@fonts default                      required — or display=Rubik body=Rubik
//@music mood=wonder key=D tempo=96 arp=on sub=on      required (see "Music"; key=Am: a minor key)
//@narration ice.narration.json       the narration manifest (see below)
//@voice explainer                    optional — the narration's style: a preset, or `dialog` (see "Narration styles")
//@beats ice.beats.json               optional — the beat grid of a //@music file= track (see "Music")
//@motion style                       optional — classic (default) | style | <style id> (see "Motion")
//@loop on                            optional — a seamless loop (see "Loop mode")
//@analysis ice.audio.json            optional — `reely analyze`'s analysis of the soundtrack, for react / S.audio (see "Reactive")
//@likeness me.likeness.json consent=yes   optional, realistic only — a person measured from a photo, with consent (see "Likeness")
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',                                   // day | warm | cool | night | soft | vivid
        title: 'Why does ice *float?*',              // on-screen words; *emphasis* between asterisks
        say: 'Ice is just solid water. So why does it float?',   // the narration for this scene
        actor: { pose: [[0, 'idle'], ['@why', 'think']], x: 220, y: 1390, scale: 0.6, from: 'left' },   // optional
        block: { type: 'figure', object: 'ice', label: 'solid water', badge: '?', badgeAt: '@why', at: '@ice' },
      },
      // …one object per scene
    ],
  });
})();
```

Per scene:

| key | |
|---|---|
| `bg` | background mood. Styles draw their own world for each. |
| `title` | the headline (string). Keep it to 3–6 words; it wraps to at most three lines (a long title the style places itself moves down until its top is in the safe zone). `''` for none. `{ text, at }` times it: `at: 0` (or `enter: 'none'`) is there on the first frame. |
| `say` | what the narrator says. Drives the scene's length, the captions and the word anchors. Directions to the voice in square brackets (`[pause 0.4]`, `[slow] … [/slow]`) are never spoken, shown or counted; `[{ who, text }, …]` is a dialogue's parts (see "Narration styles"). |
| `block` / `blocks` | one block, or a list (give each a `slot`). See the catalog. |
| `shot` | `//@style realistic` only: what the camera sees — a sentence or an object. See "Realistic videos". |
| `actor` | the style's character: `pose` (name or `[[time, pose], …]` — `idle think point wow wave cheer`…), `x`, `y` (feet), `scale`, `from` (`left right bottom pop`), `enter` (a time; `0` or `'none'`: standing there on the first frame), `flip`, `front`, `rot` (a lean in radians, about the feet), `act: 'auto'` (poses from the say), `lips` (the mouth moves with the voice; see "Kinetic type and acting"). With an actor the stage is shorter (see "Layout"). Keep `y` ≈ 1390 and `scale` ≈ 0.6. |
| `camera` | the virtual camera: a move (`'push-in'`), `{ move, amount, from, to, origin, dir, shake, blur, … }`, keyframes `[[time, { x, y, zoom, rot, look, frame, fill }, ease], …]` or `'continue'` — see "Camera moves" in the catalog. Titles and captions stay put (`title: { text, world: true }` lets the camera carry a title). |
| `transition` | `{ type, duration }` to override the style's cut. `type: 'cut'` is a hard cut (no sound); `{ intro: false }` on scene 1 starts the video on the composed scene, without the opening wipe. `push` / `slide` / `match` / `morph` / `into` move the pictures (see "Cuts that move"). |
| `world` | the style that paints this whole scene: `'watercolor'` or `{ style, palette, via }` (see "Living styles"). |
| `tension` · `react` | this scene's tension (0…1: a point in its middle, see "Tension") · its own `react` parts (see "Reactive"). |
| `droste` · `rewind` | the scene inside itself: `{ frame: 'figure', depth: 4, zoom, rot, lag }` (`false`: the video's droste off here) · a tape rewind: `{ at: '@word', back: 1.5, dur: 0.6 }` (see "Droste and time"). |
| `planes` · `lens` | depth planes around the scene, moving with the camera by their depth (`false`: the video's off here) · the lens over them: focus, depth of field, bokeh, haze (see "Multiplane"). |
| `kinetic` | the say set as moving type on its word timings: `'slam'` or `{ style, emphasis, beat, … }` — a `kinetic` block after the scene's own (see "Kinetic type and acting"). |
| `punch` · `coverage` · `insert` | the edit inside the scene: jump cuts closer on its stressed words · two angles and an edit between them on its phrases · a B-roll cutaway while the narration runs on (see "The director's eye") |
| `voice` | who speaks this scene's `say` for `reely narrate`, and how: a preset (`'calm'`), a member of the video's `voices`, `{ preset, speaker, speed, pitch, energy, pause, style }` (see "Narration styles") — or just a Kokoro speaker (`af_heart` `am_michael` `bf_emma` … — `reely voices list`) with `--engine kokoro`; the espeak-ng draft takes its accent and sex |
| `form` · `mic` · `voiceColor` | this scene's section of the score's form (`'drop'` or `{ section, at: '@word' }`) · where the voice is (`'auto'` or `{ proximity, place }`) · `'inside'` / `'tape'` (see "Music with a form, and the voice"). |
| `pace` · `lead` · `tail` | how `reely narrate` times the scene: `pace: 'tight'` (lead 0.15 s, tail 0.1 s) or `lead` / `tail` in seconds (see "Timing"). |
| `ambient` | `false`: no ambient life in this scene (the breath of a hero that entered, the rock after its entrance); `true` adds the style's particles; `{ particles, idle, settle }` tunes it (see "Density and ambient life"). |
| `texture` | `'static'` · `'live'` · `'off'` for this scene, or an accent of moving texture: `{ accent: 0.6, from: '@word', to: '@word.end', fade: 0.25 }` (see "Encoding cost"). |
| `life` | `false` keeps this settled scene still under a video's `life: 'auto'`; `'auto'` or `{ reframe, accent }` asks for it here alone (see "Life"). |
| `draw(ctx, S)` | escape hatch: raw canvas code, runs after the blocks. Use only for a moment no block can express. |
| `setup(S)` | once per scene; its return value is passed to `draw` as the third argument. |

Video-level keys next to `scenes`: `sfx` (omit it and the director scores the video automatically),
`music` (`{ scenes: { 6: { mood: 'tense' } }, stingers: { 0: 'rise' } }`), `beats` (override the director's arc),
`mix` (see "Sound"), `sound` (beds, cues, samples — see "Sound"), `motion` (see "Motion"), `captionStyle` (`'word'`: one word at a time), `captions: false` (hide captions), `layout: 'safe' | 'legacy'`,
`music` (`{ scenes: { 6: { mood: 'tense' } }, stingers: { 0: 'rise' }, form: 'auto' }`), `beats` (override the director's arc),
`mix` (see "Sound"), `sound` (beds, cues, samples — see "Sound"), `motion` (see "Motion"), `captionStyle` (`'word'` · `'phrase'`: see "Captions"), `captions: false` (hide captions), `layout: 'safe' | 'legacy'`,
`camera` (one move or keyframes in global times across scenes; a scene's own camera wins, its shakes add), `tracks`
(layers on the video's timeline that live across cuts — see "Track keys" in the catalog), `tension` (see "Tension"), `react` (see "Reactive"), `ambient` (see "Density and ambient life"),
`worlds` (see "Living styles"), `droste` and `time` (see "Droste and time"), `planes` and `lens` (see "Multiplane"),
`life` (a settled scene keeps moving — see "Life"), `colorscript` (see "Colour script"), `foley` (see "Foley and spatial sound"), `voicescore` (see "Voicescore"), `voices` (a dialogue's people — see "Narration styles"), `mic` and `voiceColor` (see "Music with a form, and the voice"), `rewind` (the
rewind moment: `'7:@word'` or `{ at, what }`, a global time `reely judge` checks — see "Judging a video").
Every key of the video, a scene and `mix` must be one the engine or a module reads: an unknown one fails the build with
a did-you-mean (`scene 3: unknown key 'camra' — did you mean 'camera'?`), and a planned one (`thesis`) says
it is not built yet. A key of your own: `Reel.anchors.text('credit')` or `Reel.extend({ id, keys: { scene: […] } })`.
The older shape — a `titles: []` array beside `scenes`, `//@scenes N` + `//@sceneDuration S`, hand-written
`draw` — still works unchanged (seed, salt, faceid, leaves are written that way).

## Realistic videos

> **Frozen (2026-12-08).** The program no longer spends work on photoreal people (PROGRAM.md, part three): the
> realistic style and its cast stay built and tested, but nothing new goes into them or depends on them. New work is
> for the stylized styles.

`//@style realistic` renders each scene as a lit 3D **shot** (PBR materials, soft shadows, light shafts in haze,
depth of field, motion blur, grain, slow camera moves). Everything else in this file still applies: `title`, `say`,
word anchors, blocks (drawn over the shot), `reely check`. `videos/penguin.scene.js` is the example; `videos/voice.scene.js`
is the showcase that uses every stage below at once (judged 97/100).

```js
{ bg: 'cool', title: 'A coat of *feathers*', say: 'A penguin wears more feathers than almost any other bird.',
  shot: 'penguin on snow at dawn, snow falling, slow push-in, close, rack focus on @feathers' }
```

- Write the shot as a sentence of names from the realistic catalog below (subject · `on` set · light · particles ·
  camera move · size · look, plus `85mm`, `f/2`, `haze`, `through blinds`, `rack focus on @word`), or as the object
  shown there when you need positions, several subjects or a focus track. Unknown words fail the build.
- **Portraits** (stage 1): the `loop` `rembrandt` `window` rigs put a soft key at three quarters with a weak fill and a rim
  (sentence: `portrait light`, `rembrandt light`, `window light`); `camera.angle: '3/4'` turns the camera to the key's far
  side (short lighting; `'3/4 broad'`, `'profile'`, `'front'`; sentence: `3/4 view`). With a person in the lead the lens
  focuses on the near eye, a face (`close` `macro` `portrait` `headshot`) is never shot wider than 50 mm, `medium` is
  waist up and `close` chest up, and a studio rig adds a weak portrait fill. Fixture: `tests/portrait.scene.js`.
- **Complexion** (stage 2): every Vitruvian person carries their own complexion from their `seed` — blood in the nose,
  cheeks and ears (less on dark skin), darker under the eyes, a man's beard shadow, 0–3 moles, and a face a millimetre or
  two off a mirror image (nose, mouth corner, jaw, brows, an ear). `options.complexion: false` keeps the asset's face; an
  object overrides `nose cheeks ears undereye beard` (0…1), `moles` (0–6), `asymmetry` (0…1, default 0.45). Two seeds are
  two people. `Reel.real.probe()` reports it per subject (`complexion`); the stylized cast has none (refused there).
  Fixture: `tests/complexion.scene.js`.
- **Hair and skin optics** (stage 3): a head of hair (`short crop bob long curly bun braid`; never a coat, brows, lashes
  or stubble) grows unevenly — `patchy` (0.3: the roots thin in patches), `flyaway` (0.05: strands that leave their clump
  and stand 1–3 cm off the head), `strandVar` (0.12: strands a shade apart), `shiftVar` (0.5: the highlight band broken
  strand by strand); each is a key of a groom or of a person's `hair: { style, …, flyaway: 0 }`, and a seeded person grows
  their own hair. Thin flesh — the ears (found by their shape: the Vitruvian skin carries them on the head bone), a
  nostril's wings, the lips' red — is thinner (`Reel.real.cast.thicknessAt`, `earAt`) and glows when backlit;
  `translucent: false` keeps one even back-scatter; the probe reports `translucency`. Fixture: `tests/optics.scene.js`.
- **Body idle** (stage 4): every person stands like a body (`Reel.real.cast.idleAt(t, seed, talking)`, pure, shared by the
  Vitruvian, MakeHuman, sculpted and stylized bodies): a breath ≈ 15 a minute whose rate wanders ±30 % (quick in, slow out,
  a rest, each breath its own depth; shallower while talking; the shoulders rise with it), the weight passed from leg to
  leg at seeded holds of 3.5–10 s (the hips slide over the standing leg, the free knee eases, the spine bends back above),
  shoulders, arms, elbows and wrists on slow non-periodic wanders, and hands in a relaxed curl (`HAND_CURL`, the fingers
  drawn together; `handAxes` finds each rig's curl axes) whose fingers live a little. The probe reports each subject's
  `body` (hips, chest, shoulders, each hand's wrist and middle-finger joints, world metres). Fixture: `tests/idle.scene.js`.
- **The face's small life** (stage 5): blinks come on a renewal process (`blinkPlan`: 2.2–6.8 s apart, mean ≈ 4 s, doubles
  and half blinks — never a clock; the animals keep their own); a speaker (`lips: true`) reads the say as phrases
  (`phrasesOf`: words under 0.2 s apart), breathes in before each (`inhaleAt`: the lips part, the chest fills), blinks
  just after a phrase ends (`speechBlinks`) and flashes the brows on long words; every face drifts its smile, brows and
  squint, never on a loop (`microAt`); `options.micro: false` keeps the still face. `gaze: 'conversation'`: a speaker holds
  the lens but looks away at the start of a phrase (up and to a side, or aside) and comes back 0.45–1.25 s in
  (`conversationGaze`). The probe's `face` adds `brow` and `squint`. Fixture: `tests/microface.scene.js`.
- **Cloth** (stage 6): a long-sleeved outfit (`casual shirt stripes check suit jacket coat skirt`) wears real sleeves on the
  Vitruvian body, whose shirt is a T-shirt: a set-in sleeve from the shoulder seam over the T-shirt's own sleeve to the
  wrist, fitted to the arm's outline with an ease (`sleeveRings`), each point skinned like the arm under it. Sleeves and
  trousers crease at the joints — a `crease` attribute per garment (`creaseVerts`: the band around each elbow, knee and
  ankle, heavier on the joint's inner side) folded by the `crease` material patch, as deep as `creaseAt` says from the
  joint's bend (a garment keeps a little at rest: the inner elbow, trousers broken over the shoe). A skirt (Vitruvian and
  stylized) swings on the hips: `clothAt(t, seed, { drop, spin })` is a damped spring (1.15 Hz, ζ 0.22) driven by the
  stance's motion, solved as a convolution of its past (pure), plus a turning subject's flare and drag (`spin` on the
  subject) on the skirt's `sway` `flare` `twist` morphs. The probe's `cloth` (`garments`, `sleeves`, `want`, `crease`,
  `skirt`); the realism part `cloth`. Fixture: `tests/cloth.scene.js`.
- **Sets** (stage 7): `room` (an oak floor, a window with curtains, a sofa, a floor lamp, books, plants), `lab` (an epoxy
  floor, tiled walls, a bench with glassware, a microscope, a fume hood) and `street` (pavement and asphalt, a row of
  facades with shopfronts, lamp posts, a bench; wet with `rain`) are built in `styles/_sets.js` in three depth layers: the
  distance, the floor the subject stands on and a foreground element beside the lens (a door jamb, a steel upright, a
  stone pillar; placed from the camera at the scene's middle, out of focus, never in a shot closer than 1.4 m;
  `foreground: false`). Each set brings its light (`window` `lab`; a set's practical lamp lights the night) and its air
  (`dust`; the rainy street's `rain`); words: `living room` `home` `indoors` `interior` `laboratory` `city` `road`
  `sidewalk` `pavement`. Every subject standing on the ground gets a **contact shadow** (an orthographic depth pass from
  just under the floor over its footprint, blurred ≈ 2 cm at the soles and ≈ 15 cm under the body; `contact: false` turns it off)
  and polished, tiled and wet floors **reflect** it (the world from a camera mirrored in the floor, clipped
  there and blurred; the studio 0.18, the room 0.4, the lab 0.6, a wet street 0.85; `reflections: false` or 0…2). The
  haze between the lens and the subject it frames is capped (`AERIAL`: an optical depth of 0.1) so a wide shot's people
  never dissolve. New sets: `Reel.real.sets.<name> = { about, fog, light, air, build(grp, seed, k), fg(k) }` with
  `Reel.real.setKit.texture` for seeded canvas textures. The probe's `set` (`name layers mirror contact air practical
  aerial`) and each subject's `grounded`; the realism part `ground`. Fixture: `tests/sets.scene.js`.
- **Camera language** (stage 8, `styles/_grammar.js`): the camera is held by someone — `operatorAt(t, seed, amount)`, a
  breath whose rate wanders, a body's sway and a tremor in pan, tilt and roll (about a degree at 1), never a loop;
  `camera.handheld` 0…1 (default 0.25 on a moving shot with a person in the lead, 0.6 on `handheld`, 0 on `static` and
  on things). **Coverage** across the cuts (`plan`): a two-shot of a pair sets their screen sides, and a later single of
  one of them looks just off the lens toward the side the other stood on (the eyes and a 16° turn of the body; a written
  `gaze` or `turn` wins) from a camera turned 18° that way (a written `angle` wins) — the eyeline match; a shot that swaps
  the pair's sides or looks from behind the line is a build warning (`! scene 4: the camera crosses the line — …`;
  `line: 'cross'` on the shot when that is the point, `line: false` to leave a shot alone). **The key word**: a shot that
  writes no `focus`, with a person in the lead and a *starred* word in its say, opens on the set's foreground element
  (or the distance) and racks onto the person 0.25 s before the word. Cuts on the music: `reely narrate … --grid bar`.
  The probe's `camera` (`move handheld pan tilt roll lift angle pos dir`), `coverage`, `keyWord`; the realism part
  `operator`. Fixture: `tests/coverage.scene.js`.
- **Post** (stage 9, the final pass of `realistic.js`): the halation is a red halo *around* a highlight, never a tint over
  it; the grade runs twice — the look's and the light rig's own — and a skin pixel (a soft YCbCr box: every tone) keeps
  the rig's by `protect` (0.65; a shot's `protect: 0…1`, the `mono` look 0), so a strong look never turns a face green or
  grey; after the grain the gamut is compressed toward the pixel's own luminance (into a 2/255 margin for a colour, a grey
  keeps its true black and white) instead of clipping a channel and shifting the hue; the grain grows with the film's
  push — `Reel.real.post.isoOf(exposure, light)`: 1.5 a stop of exposure, more under a weak key (night, overcast) — sits
  in the lower mids and carries a little colour (none in a black-and-white look, which is now neutral: no tinted shadows
  or highlights). The probe's `post` (`look protect iso grain halation`); the realism part `gamut`. Fixture:
  `tests/post.scene.js`.
- **Sound** (stage 10, `styles/_acoustics.js`): every shot sounds like its set — a room tone per scene on the bed bus
  (`Reel.synth.roomtone`: a room's air and far hum, a lab's ventilation, a street's traffic, wind over snow, the water's
  swell, rain's patter), crossfaded 0.4 s over the cuts and ducked under the narration like the music; a cloth rustle
  (the outfit's fabric: a suit in wool, a dress in silk) and a shuffle on the set's floor on every weight shift a person
  makes — the plan the body follows (`REAL.cast.weightPlan`, from the idle seed the body draws: `acoustics.idleSeed`,
  the probe's `idleSeed`); an animal on its `walk` clip lands four footfalls a cycle. Each of those carries the set's
  short room baked into its buffer (`Reel.synth.room`: RT60 0.3 s in the studio, 0.45 the living room, 0.85 the tiled
  lab, a slap echo across the street). `soundscape: false` (video or scene) or levels `{ tone, cloth, steps, room }` 0…2;
  `Reel.audio.describe().soundscape` says what each scene got. Fixture: `tests/soundscape.scene.js`.
- **Gestures and emotion** (stage 14): a person with `act: 'auto'` acts the say with the hands and the face as well.
  `gesturePlan` draws strokes from the act track and the stressed words (the voice's own peaks — `kinetic.stressOf` — and
  each phrase's longest content word): `point` (you, this, here, look: the dominant arm toward the lens, the index alone),
  `open` (a question: both palms up and out), `count` (a list: the other hand up, one finger more each item), `spread`
  (an exclamation or a *starred* word), `wave` (a greeting) and `beat` (a small down stroke on a stressed word, the dominant
  hand — right in 88 % of seeds). Each rises 0.32 s before its word, strokes on it, holds, and goes back to rest only when
  the next stroke on that hand is more than 1.5 s away (a gesture unit: McNeill). `armDirs` / `armRig` aim the arm (the
  upper arm forward and out, the elbow bent toward the front, the palm turned up, the fingers straight, relaxed or in a
  fist), the rest pose left exactly as it was. The text colours the face (`emotionPlan`): `grimace` (cringe, awful,
  gross…: brows down, eyes narrowed, mouth stretched), `doubt` (strange, weird, odd…: one brow up — the rig's new
  `browRaise`), `warm` (love, friend, thank…: a soft smile over the sentence). `gestures` and `emotion` (`'auto'` or
  `false`) switch each alone; `gestures: 'auto'` also moves the stylized body (it has no face). Vitruvian and stylized
  bodies gesture (MakeHuman and the sculpt keep the idle arms). The probe's `gesture` (`plan emotions now`) and
  `face.raise`; the realism part `gesture`. Fixture: `tests/gestures.scene.js`.
- **Interaction** (stage 15): people react to each other and to the picture. In a shot with a speaker (`lips: true`) and
  people without lips, each of those listens (`listenPlan`): looks at the speaker (`gaze: { subject }`, unless written) and
  nods just after most of the speaker's phrase ends (seeded, never in unison, never on a clock), and mirrors the speaker's
  emotions softly (a smile with a warm line, the brows with a doubt); the speaker looks back at the first listener. A
  speaker glances at each block as it lands (`glancePlan`: toward its slot, 0.85 s, then back to the gaze it interrupted;
  a written gaze track wins). A title that lands with a `!`, or a slammed *starred* word of kinetic type, makes every
  person flinch (`flinchAt`: the lids shut, the brows jump, the head pulls back, over in under half a second). `listen`,
  `glance`, `flinch: false` on a person, `interact: false` on the shot turn them off. The probe's `face.nod`. Fixture:
  `tests/interaction.scene.js`; `tests/browser/interaction.py`.
- **The world alive** (stage 17, `styles/_world.js`): the world changes inside a scene. `light` takes a track
  `[[time or '@word', rig, ease], …]` — a sunset `[['@start', 'golden'], ['@down', 'twilight'], ['@end', 'night']]` (the new
  `twilight` rig) — whose sun, key, sky, haze, fog and grade blend between the rigs (`mixRig`, in linear light; the
  image-based light in eighths) while the set's lamps come up with the dark. `weather: 'rain'` or cues
  `[['@start', null], ['@rain', 'rain'], …]` (`rain snow blizzard mist`; a cue `{ type, amount, ramp }`): the particles
  thicken over the ramp, rain wets the floor over 5 s (its mirror, roughness, clear coat) and the room tone crossfades to
  rain; rain, snow and a blizzard are outdoor only. `practical: '@lamp'` (or `{ on, off, flicker }`, a list) switches the
  set's lamp (`room`, `street`) with a seeded strike flicker and a click. `screen: '@phone'` (or `{ on, off, at, color,
  intensity }`) lights the lead's face from below with a cool light that shimmers as its picture changes — a key on the
  shot, no phone needed. The `glass` subject (`options: { fill, kind: 'tumbler' | 'pane' }`) refracts what is behind it
  (transmission; water ior 1.33). `cold: true` (on by itself with snow) shows breath vapour at every mouth and muzzle, a
  puff on each breath out and while a word is spoken. An animal in a shot with a speaker (`lips: true`) watches the
  speaker — the head (and a model's neck) turned to the speaker's head, a seeded look-away every 2.4–5.8 s, an ear flick on
  a stressed word (`options.watch: false`). Everything is a pure function of t; a shot without these keys renders as
  before. The probe's `world` (`light { from to k track key keyI sun amb }`, `weather`, `practical { mode level }`,
  `screen`, `cold`, `vapour`, `glass`) and each subject's `vapour { flow puffs mouth }` and `watch { subject look ears
  toward }`. Words of a shot sentence: `rain starts at @word` (`snow`, `mist`), `golden hour, turning to twilight at @word`,
  `the lamp switches on at @word`, `breath vapour`, `phone screen lights her face at @word`; a person `talking (to camera)`
  (`lips: true, act: 'auto'`) and `with her hair in a bun` / `with short hair`. Fixture: `tests/world.scene.js`; `tests/browser/world.py`.
- **Bodies in the set** (stage 16, the Vitruvian body; the other bases refuse with a line): `walk: { from: 'left' | 'right'
  | [x, z], to, at: '@word', speed, distance, face }` (or `walk: 'left'`) walks a person in from the side to where they
  stand (`to`: their place in the shot) — a footfall plan (`walkPlan`: a half step, strides of ≈ 0.4 × the height at
  1.15 m/s, a closing step, two steps that turn to the lens or to `face`: degrees, `'path'`) whose planted feet are points
  of the floor (heel rise, swing, heel strike, the ankle held where it landed), the hips eased in and out on the stride,
  the pelvis dropping to what the planted legs reach (the bob), the arms swinging against the legs; the legs and the arms
  are two-bone IK (`limbIK`). Each footfall is a step on the set's floor in the soundscape, on the path the shot lays out (`standsOf`: where realistic.js places every subject). `pose: 'sit'` sits on the set's
  seat (`seats` in `styles/_sets.js`: the room's sofa, the street's bench, the lab's stool; or `seat: 0.25…0.95` m
  anywhere) — the hips on the cushion, the thighs over its front, the back against the backrest, the hands on the thighs;
  `pose: 'lean'` leans back on an edge (the lab's bench; or `lean: 0.6…1.15` m): the seat of the hips against it, the body inclined back from the heels (`LEAN`: the feet 0.36 m forward, the pelvis 5° and the trunk back), the free hand back on its top. A skirt over a walk, a seat or a lean hangs on the thighs from higher up, and the probe's `pose.skirt` counts the legs' points that come through it (`skin`, `tights`, `worst`) `hold: 'phone' | 'cup'
  | 'mic'` or `{ object, hand: 'left' | 'right' }` puts a thing in the hand (default: the hand that does not gesture) —
  parented to the hand bone, each finger curled until its tip meets the thing's surface (solved once at build: `propGap`), the forearm in its carry (a phone read in
  front of the chest, a cup at the waist, a microphone at the mouth); the free hand keeps every gesture. A walker or a
  sitter with none of these keys renders exactly as before. Words: `walks in (from the left)`, `sitting on the sofa`,
  `leaning on the bench`, `holding a phone`, `with a cup of coffee`, `with a microphone`. The probe's `walk` (`s D speed
  moving heading pos from to falls feet`), `pose` (`pose seat about edge feet skirt`) and `hold` (`object side at axis palm gap tips`: each fingertip's gap to the surface);
  the realism parts `feet` (a planted foot slides ≤ 1 cm, each foot steps, the walk arrives) and `grip` (the thing keeps
  to the palm, the fingertips about a centimetre off it). Fixture: `tests/bodies.scene.js`; `tests/browser/bodies.py`.
- **Graphics in the world** (stage 18, `modules/graphics.js`): a `pin` block points a plated label at a 3D anchor of the
  shot — `to: 'head'` (`face eye eyes hand 'left hand' chest hips feet subject waveform`, `'head 2'` for the second
  subject, `{ subject, part, offset: [x, y, z] }`, a point `[x, y, z]` in metres) — projected through the shot's camera
  on every frame (`Reel.real.project(target, scene, t)` → `{ x, y, depth, front, inside }`, pure), so the ring, the
  leader and the label ride the push-in and the operator's hands; `side` (`auto` decides once, from where the point is),
  `offset` [dx, dy] px, `arrow`, `note`, `size`, `color`; in a 2D style `to: [x, y]`. The label is `Reel.blocks.text`
  (the QA sees it); a scene whose only blocks are pins keeps its shot undimmed. `shot.graphics: [{ type: 'waveform', at,
  width, height, color, glow, light, from, to, turn }]` (sentence: `a glowing waveform`) hangs a ribbon of light in
  the air before the subject (`at: 'front' | 'beside' | 'above' | [x, y, z]`): three travelling sines whose height is the
  narration's measured level (`window.__VOICE__`; without audio, the words' timings), its core blooming and lighting the
  haze. `transition: { type: 'into', target: 'head', stop, to }` on the next scene: the outgoing camera dollies at the
  target (it runs on past its scene's end; the operator's hands settle) and the scene opens out of that point through an
  iris, its diagram scaling up from it (`to`: the incoming mark, default its figures); in a 2D video the outgoing raster
  zooms into a layout mark. `captionStyle: 'word'` (or `{ mode: 'word', size, upper, color, highlight, outline, plate,
  y }`) sets the captions one big word at a time, on the spoken word, a *starred* word in the highlight. The probe's
  `graphics` (`type x y level amp alpha`). Fixtures: `tests/graphics.scene.js` (realistic), `tests/graphics2d.scene.js`;
  `tests/browser/graphics.py`.
- One subject per shot is the norm; a list of `{ object, at: [x, z], turn, scale }` makes a group. Without `at`, subjects stand
  side by side as far apart as their widths need, and the camera frames all of them (a subject that gives light, such
  as `star`, or one marked `prop: true`, is a prop: it may fall outside the frame). Two subjects fit a `medium` shot.
- `egg` can crack and pip on cue: `{ object: 'egg', options: { crack: [['@start', 0], ['@crack', 0.6]], pip: '@pip' } }`.
  The `chick` carries an egg tooth (a white point on the bill); `options: { eggTooth: false }` hides it.
- Use a block scene (with a quiet shot such as `'snow, overcast, mist, drift'` behind it) for numbers and diagrams;
  keep the subject out of scenes whose block fills the stage.
- Look at a frame before recording: `./reely preview videos/x.scene.js --scene 3` takes a few seconds; a full
  record on a CPU takes over an hour (`--quality draft` for a rehearsal). A shot with a groomed subject (`face`, `chick`,
  `bear`, the cast) costs the most; on a CPU the recorder runs one browser for 3D styles (see `record.py --help`). No `actor` in realistic videos.
- A new subject is sculpted in `styles/_models.js` (`Reel.real.subject`), then `reely catalog --write`.

### Characters (styles/_cast.js, styles/_gltf.js, styles/_hair.js, styles/_skin.js, assets/vitruvian/, assets/animals/, assets/makehuman/)

```js
shot: { subject: { object: 'woman', options: { lips: true, act: 'auto', eyes: 'green', tone: 'light', hair: 'bob' } },
        set: 'studio', light: 'studio', camera: { move: 'static', size: 'headshot' } }
shot: { subject: { model: 'hero.glb', options: { clip: 'Walk', speed: 1, height: 1.7, lips: true } } }
shot: { subject: { object: 'face', options: { groom: { style: 'bob', color: '#3b2416' }, tone: 3, age: 30, freckles: 0.4, beard: 'stubble', wear: 'knit' } } }
```

**The cast**: `man` `woman` `elder` `child` `dog` `cat` `horse`. People take `tone` (`porcelain fair light medium olive tan
brown dark deep` or `#hex`), `age` (greys the hair), `build` (`slim average heavy`), `hair` (`short long bob bun curly buzz
bald` or `{ style, color, length, curl }`), `outfit` (`casual shirt tee dress skirt coat suit jacket stripes check`, or
`{ base, top, bottom, shoes, accent, pattern, bottomPattern, skirt, skirtColor, legs, … }` — patterns `plain stripes check
denim`, skirts `mini knee midi`; without an outfit a `seed` picks one from the member's wardrobe, so a crowd does not dress
alike), `eyes` (`brown blue green hazel grey`), `seed`, `muscle`, `ethnicity`, `body`, `detail` (see below), and the facial rig: `lips: true` (the mouth on the narration's visemes; needs `//@narration` and a `say`),
`act: 'auto'` (expressions, gestures and emotion from the say), `gestures` / `emotion` (`'auto'` or `false`, stage 14),
`face: { smile: 0.6 }` (held weights of `jawOpen mouthClose mouthWide mouthRound
mouthFV mouthTeeth smile browUp browDown squint blinkL blinkR browRaise`), `blink: false`, `micro: false` (no small life), and the eyes: `gaze` (`'camera'` — the
default — `'conversation'` (a speaker looks away at a phrase's start), `'away' 'down' 'up' 'left' 'right' 'side'`, `[x, y]` head-relative, `{ at: [x, y, z] }`, `{ subject: n }` another
subject's head, or a track `[[time | '@word', gaze], …]` whose changes are saccades). Over the target the eyes fixate for
0.25–2 s at a time and jump (seeded, irregular: `Reel.real.cast.saccadeAt`), the pupils differ by a seeded 2–7 % and breathe,
and each cornea mirrors the light's own shape (a softbox's rectangle, a window's panes, the sun's disc) on the iris. Every person wears strand (or card) hair,
brows, lashes on the lids and, with a beard, stubble, over the skin model; animals wear a groomed coat, blink, breathe and
wag (no lips). `shells: true` keeps the old fur shells and plain skin (cheaper). Camera sizes `portrait` and `headshot`
(sentence: `head and shoulders`, `head shot`) frame the head.
**Model files**: `subject: { model: 'x.glb' | 'x.gltf', options: { clip, speed, pose: [clip, t], morphs, lips, act, face,
blink, height } }` — the file (a .gltf with its buffers and images) beside the scene file, no folders, at most 48 MB per
video; build.py embeds it (`window.__MODELS__`, vendor/gltf.min.js only then). Morph names (ARKit, Oculus visemes, the
rig's) drive the rig; materials named skin / hair / eye get the skin, hair and eye materials. `model` and `object` on one
subject fail the build.
**Hair and skin** (`face`, `hand`, `chick`, `bear`, `bird` and the cast): the `face` takes `groom` (a style — `short crop bob
long curly bun braid bald` — or a spec `{ style, color, length, density, curl, part, … }`; an unknown style fails with the
list), `tone` (Fitzpatrick 1–6 or `#hex`), `age`, `oil`, `freckles`, `beard: 'stubble'`, `wear` (`knit cloth leather none`),
`eyes`; `hand` takes `tone age oil`. Hair is Kajiya-Kay shaded ribbons (at least `minPx` 1.6 px wide, alpha = true
coverage, no dithered speckle) drawn in two passes — an opaque core that writes depth, the thin rest blended over it — that
swing with the head (a pure function of t) and thin to wider cards as the subject shrinks or the tier drops (full 80 %,
draft 40 %, preview 25 %). Groom keys: `crown` (denser roots where the skull faces up), `scalp: false` (no hair-coloured
scalp layer under the roots), `quality` 0.1…1 (fewer, wider strands; `Reel.real.hair.quality = 0.5` above `Reel.video` sets
every groom), `coat` (`fur-short fur-long down` are coats: the skin gets a streaked fur shader and the strands show at the
silhouette and in tufts; `coatLayer: false` keeps the plain skin). Skin pores and lines are sized in metres (a fine grain in a
headshot, gone at a medium shot).
**The Vitruvian people** (the default): `man` `woman` `elder` `child` are the CC0 Vitruvian character (after Antonia
Polygon; CREDITS.md) morphed through CharMorph: `assets/vitruvian/<member>.glb` (≈ 2 MB each: the body, CC0 shirt and pants,
the rigify DEF skeleton, 66 blendshapes — ARKit 52 + Oculus visemes — lash and brow ribbons; gltfpack-compressed) and shared
skin atlases (`skin_light skin_dark skin_normal skin_normal_old skin_rough mouth` .jpg; `cast.json` has sizes and sha256).
build.py embeds only the members a realistic scene names (`vitruvian/<n>.glb`) and `vitruvian/maps` once (`normal_old` only
with the elder). `tone` blends the light and dark albedo, `age` > 55 takes the aged normal map, `outfit` colours (and patterns) the shirt,
pants and shoes, and a dress or skirt adds a skirt mesh hung from the waist on the pants' outline (skinned to the hips and
thighs, the pants then tights; fixture `tests/outfits.scene.js`), the feet wear shoes (the foot's own surface, its toes
smoothed into a toe box and set a few millimetres proud), `hair` is grown on the scalp (over a scalp cap in the hair's
colour, feathered at a soft hairline), `face` / `act` / `lips` drive the blendshapes (`Reel.real.cast.VIT_RIG`). `build`
(`slim average heavy` or 0…1) is a body morph: each point of the trunk and the limbs moves from the axis of the bones that
carry it (`vitBuildGain`: the trunk most, the forearms and shins least, a heavy belly forward; head, hands and feet keep),
the skin and the clothes alike. `options.base: 'makehuman' | 'sculpt'` (or
`body:`) picks another body; an adult with `age` under 14 falls back to MakeHuman (use `child`). Regenerate offline (bpy 5.3,
a CharMorph and a CharMorph-Vitruvian checkout, gltfpack): `python tools/vitruvian.py --vitruvian DIR --charmorph DIR --out
assets/vitruvian --gltfpack BIN [--only man,child] [--skip-textures]` — deterministic (seed 1729). Fixture:
`tests/vitruvian.scene.js` (1–4 headshots, 5–8 full length, 9–10 a heavy and a slim man).
**Licensed animals**: `dog` `cat` `horse` play `assets/animals/<kind>.glb` when it is there (build.py embeds it with its
`reely-animal/1` sidecar `<kind>.json` into a realistic video that names the animal), else their sculpture; `options.model:
'fox'` plays another file of the folder (`tests/animalmodel.scene.js`: the Khronos Fox, CC BY 4.0). On a model: `pose`
(`idle` · `walk` · `look` · a source clip's name · `[clip, seconds]` held), `coat` (a coat name or `#hex`: a tint), `mood:
'happy'` (a fast wag), `fur: false`, `body: 'sculpt'`; the idle clip loops at the scene time (no clip: the channels breathe,
turn the head, swing the tail), blinks and ear twitches are seeded, and a groom grows over the model per bone (none when the
sidecar says `hairless`). **Adding a licensed model**: put the .glb in `assets/incoming/` (not committed); once, outside the
repo, `python3.13 -m venv ~/bpy-venv && ~/bpy-venv/bin/pip install bpy`; then `~/bpy-venv/bin/python tools/animal_import.py
assets/incoming/x.glb --name horse --kind horse --tris 30000 --tex 1024 --height 1.6 --credit "…" --license CC-BY-4.0
--source <url>` (`--clips idle=…,walk=…,look=…`, `--hairless`, `--out`, `--credits`): it decimates (shapekeys kept), scales
the textures, keeps and renames the clips, maps the channels (head neck jaw ears eyes eyelids tail breath), measures the
rest pose and writes `<name>.glb`, `<name>.json` and the CREDITS.md entry. Preview, then commit all three. Never Mixamo or
Ready Player Me assets (their licences forbid committing them).
**The MakeHuman people** (`base: 'makehuman'`, the fallback): MakeHuman's CC0 hm08 base mesh (`assets/makehuman/human.glb`,
4.8 MB: 19 k vertices, 163 bones, 36 macro + 34 expression targets, quantized), which build.py embeds when a realistic file
says `makehuman`, gives someone an age under 14, or names a member whose Vitruvian GLB is missing. The macros follow MakeHuman's humanmodifier.py: `age` (years:
1 y → 0, 25 y → 0.5, 90 y → 1), sex, `build` (→ weight), `muscle` (0…1; 0.56 for an adult man, else 0.5) and the african /
asian / caucasian mix from the `tone` (or `ethnicity`: a name or `{ african, asian, caucasian }`). The rig's channels drive
its expression units (`Reel.real.cast.MH_UNITS`: `jawOpen` is mouth-open and carries the teeth and tongue), the idle moves
the skeleton (breath, weight shift, head turn); clothes are its tights (top / trousers / shoes) and skirt (dress, coat)
helpers. `body: 'sculpt'` keeps the sculpted person below. `python3 tools/makehuman.py --source <makehuman repo> --out
assets/makehuman/` remakes the asset, byte-identical on a rerun.
**The stylized people** (`base: 'stylized'`, `man` and `woman` only): the Quaternius Universal Base Characters (CC0, CREDITS.md)
— game-ready bodies (≈ 13 k triangles, a 65-joint humanoid rig, no blendshapes) repacked by `python3 tools/stylized.py
--man superhero-male.glb --woman superhero-female.glb --hair hair-set.glb` into `assets/stylized/` (≈ 1.5 MB each,
byte-identical on a rerun); build.py embeds the member and `hair.glb` when a realistic file says `base: 'stylized'` — and,
when every person in the file is stylized, no Vitruvian or MakeHuman file at all. The arms are lowered from the T pose, the
fingers curl to a relaxed hand (`curl` 0…2, default 1; 0: flat), and the idle is procedural (breath, weight shift, head
turn); the outfit (and its pattern) is painted over the body by bone region — sleeves to the elbow or the wrist, a coat
over the hips, tights, shoes — a few millimetres proud of the skin; a dress or skirt is a cloth mesh hung from the waist on
the body's own outline (grown until it holds the hips), its hem by length (`mini knee midi`), skinned to the pelvis and
thighs, and the arms hang a little wider over it; `tone` multiplies the skin; `hair` is a piece of the
pack's set (`short long bun buzz bald`, `{ style, color }`), `beard: true` adds its beard. No face rig: `lips`, `act`,
`face`, `eyes`, `build`, `age` fail the build (use the Vitruvian body). Fixture `tests/stylized.scene.js`.
**Likeness** (stage 24, `tools/likeness.py`): `reely likeness me.jpg --out videos/me.likeness.json --consent "I am the
person in this photo or have their permission"` measures one frontal head-and-shoulders photo (offline, deterministic,
numpy + Pillow; no face recognition): the face (the largest skin-coloured region, then the skin's own Lab colour), the eyes
(the white and the iris), the cheeks' median → `tone`, the colour above the forehead → the hair's colour and from where it
ends its style (`bald buzz short bob long`), the iris → `eyes`, and four ratios in eye distances against CANON's means →
`shape: { width, jaw, nose, length }` (−1…1). An approximation: light shifts colours, a fringe or a beard hides the
outline; what it cannot read it leaves out (`notes`); curls, a bun, age and sex are not measured. It writes `reely-likeness/1`
— the derived parameters, the measured colours and ratios, the photo's sha256 and the consent statement; never pixels or a
name — with a `digest` (`--check FILE`). It runs only with `--consent` and that statement word for word, and refuses a photo
whose EXIF / IPTC / XMP marks it press, editorial, agency or stock, or names someone in it (XMP PersonInImage) other than
`--name` (compared, never stored). It must never be used for a named public figure or anyone who has not agreed. In the scene
file `//@likeness me.likeness.json consent=yes` (realistic only; build.py embeds `window.__LIKENESS__`: file, digest, options)
and a person's `options: { likeness: true }` (or the file's name): the likeness goes under the written options, which win (a
`hair: 'bun'` keeps the measured colour, a `shape` key the others). The build refuses a likeness without `consent=yes`, a
`name=` on the line, a file the tool did not write or one changed since, `likeness` with no //@likeness, one nobody wears,
and one on the stylized body. `options.shape` also works without a likeness (the Vitruvian body only): a step of 1 is a face 7 %
wider at the cheekbones, a jaw 10 % wider, the nose's base 3.5 mm lower, the chin 6 mm lower (`shapeMove`, on the complexion
pass; the eyes stay). The probe's subject `look` (`tone hair hairColor eyes shape likeness`). Fixtures: `tests/likeness.scene.js`
(a likeness measured from a synthetic face — never commit a real person's photo), `tests/likeness_*_bad.scene.js`.
**Scan skin**: the Lee Perry-Smith head scan (CC BY 3.0, see CREDITS.md) baked into MakeHuman's UV space by
`tools/bake_scan.py --scan <dir> --base <base.obj> --out assets/makehuman/` (≈ 100 s, deterministic): `skin_detail_normal`
and `skin_cavity` (2048²), `skin_albedo_var` and `skin_spec` (1024²; its blue channel is the head weight), ≈ 750 KB as
`window.__SKIN_MAPS__`, embedded with the MakeHuman cast or when a realistic scene file says `makehuman`.
`Reel.real.skin.params({ …, maps: 'makehuman', detail })` (and `options.skin` on a model subject with MakeHuman UVs) puts
pores and fine lines on the head and keeps the procedural skin on the body; a person's `detail` (0…3) defaults by age
(0.3 at 15 y, 1 from 50 y). Fixtures: `tests/makehuman.scene.js`, `tests/skinscan.scene.js`.
**Anatomy** (`body: 'sculpt'`): the people are built from anthropometric canons (`Reel.real.cast.CANON`: the face's thirds, the eye line at
half the head, almond lids with lashes, a nose with wings and nostrils, lips with a philtrum, teeth / gums / tongue behind
an open mouth, rolled ears; `BODY`: 7½ heads for an adult, ≈ 6 for a child, elbows, knees, hands) and wear their clothes as
separate cloth / knit / leather meshes (top and trousers or a dress, shoes); men, women, the child and the elder differ in
brow, jaw, cheeks and lips. The animals follow `BREED`: jointed legs on paws or hooves, a muzzle with a stop, lids that blink.
**Cost** (SwiftShader, 4-core CPU, ms per frame draft / full; headshot · full length): a MakeHuman person ≈ 1400 / 4100 ·
700 / 1750 (long hair at the top of that range); the sculpted people (`body: 'sculpt'`): man 1120 / 2750 · 620 / 1530, woman
1910 / 5520 · 940 / 2620, elder 1010 / 2680 · 650 / 1490, child 1540 / 4460 · 870 / 2480, dog 520 / 1430 · 420 / 1000, cat
620 / 1430 · 460 / 1060, horse 560 / 1330 · 970 / 2400 (long hair costs the most); face close-up ≈ 1620 / 650 full / draft,
chick ≈ 1290 / 540; a cast member adds 4–8 s of one-time building per scene.
Fixtures: `tests/cast.scene.js`, `tests/castbody.scene.js` (every member close and whole), `tests/coats.scene.js`, `tests/realistic_groom.scene.js`; `python3 tests/model_glb.py` writes `tests/model.glb`.

## Timing: narration first

Scenes are not equal length. Each scene lasts as long as its sentence takes to say, plus a lead (0.9 s, the
transition) and a tail (0.45 s). The timings live in the narration manifest; nothing in a scene file should be
tuned to a stopwatch.

A scene lasts 1.5–60 s; one under 2.5 s is a short beat, and the build says so in one warning line. A scene sets its
own pace next to its `say`: `pace: 'tight'` (lead 0.15 s, tail 0.1 s) or `lead` / `tail` in seconds. `reely narrate`
reads them (narrate again after changing one: the build refuses a manifest timed for another pace) and holds a
sentence shorter than 1.5 s to 1.5 s. In a scene under 3.5 s the cut into it, the title, the actor and a block's
default timings shrink with it (× its length / 3.5: `S.timeScale`); times the file writes are kept. A video without
narration gives every scene its own length with `//@durations 2.75, 4, 1.5, 3.5`.

**The hook and the pace** (batch 6). Scene 1 of a video that is not a loop opens at speed unless it writes otherwise:
its title is on frame 0 (a title with its own `at`, `times` or `enter` keeps it), `reely narrate` gives it a lead of
0.3 s (`build.HOOK_LEAD`; its own `lead` or `pace` wins; a manifest made before keeps its lead). The camera is never
added by itself: a still opening fails the judge's hook and its fix is `camera: 'push-in'` on scene 1 (`reely perfect`
writes it). A block made of items (flow, timeline, cutaway, graph, comparison) lands its untimed items by 55 % of the
scene (`Reel.blocks.LAND_BY`) when the stagger would land them later: an item whose label names a word of the say lands
on that word if it is in time, the rest on a tighter stagger (≥ 0.2 s apart); a block that writes `stagger` or `land`
keeps its arithmetic, and `Reel.blocks.itemLands(S, spec)` says when each item lands. An item that lands after 70 % of
its scene (timed late by the file) is a `! pacing:` warning in `reely check` and a `!` line under `reely judge`'s sync
(`tools/pacing.py`), never an error. Fixture `tests/pacing.scene.js` (`tests/browser/pacing.py`,
`tests/unit/pacing.test.js`).

**Word anchors.** Wherever a time is expected (`at`, `land`, `zoomAt`, `badgeAt`, `highlightAt`, an item's `at`, a
title's `at`, an actor pose time, `actor.enter`, `S.seg(a, b)`, `S.at(x)`, `S.keys`, an sfx `at`) you can write a
string instead of seconds:

| anchor | means (scene-local) |
|---|---|
| `'@gravity'` | when the word "gravity" starts in this scene's `say` |
| `'@gravity#2'` | its second occurrence |
| `'@tiny molecules'` | when that phrase starts |
| `'@gravity.end'` | when the word (or phrase) ends |
| `'@gravity#2.end'` | when its second occurrence ends (`'@gravity.end#2'` is the same) |
| `'@gravity+0.4'`, `'@gravity-0.3'` | with an offset in seconds |
| `'@start'`, `'@end'`, `'@end-1'` | the scene's first / last instant |
| `'@beat'`, `'@beat#3'`, `'@bar#2'`, `'@half#5'`, `'@beat:2#1'` | the music's beat grid: the first beat at or after the scene's start, the third, the second bar line, the fifth half-beat, the first beat 2 of a bar (see "Music") |
| `'@beat~@word'`, `'@bar~@word'` | the beat (bar line) nearest to that word |
| `'@onset#2'`, `'@onset:0.8'`, `'@drop'`, `'@section:break'` | the music's accents (the second; the first at least 0.8 strong) and a music file's sections — or the generative score's form: `'@drop'`, `'@section:build'` (see "Music with a form, and the voice") (`'@section:start'`: where the music starts, in every grid — again at each pass of a looping track) |
| `'@"beat"'` | a quoted phrase: always the spoken word, also for words that are anchor heads (`beat` `bar` `half` `onset` `drop` `section` `start` `end`) |

Matching ignores case and punctuation. An anchor that names a word the scene does not say **fails the build**
with the scene, the anchor and the sentence — so re-recording the narration can move an event but never lose it.
So does one that cannot be read, with the spelling that works: `cannot read the anchor "@ice+0.3#2" — the offset +0.3
must come last — did you mean '@ice#2+0.3'?` (the form is `@phrase[#n][.end][±seconds]`). The build reads every
string that starts with `@`, under any key, as a time, and scans `draw` / `setup` for anchors handed to `S.at`,
`S.seg`, `S.vis`, `S.spring` and `S.keys`. A key of your own that holds text starting with `@` is declared before
`Reel.video`: `Reel.anchors.text('credit')`.
Tip: lead a visual slightly (`'@word-0.3'`) so it is on screen as the word lands.

Sound effects can be anchored too: `sfx: [{ scene: 3, at: '@bounce', fx: 'pop' }]` (`scene` is 0-based). Without
`scene`, `at` is a time on the video's timeline: `'4:@bounce'` (scene 4, counted from 1 as in `reely preview --scene
4`), `'4:1.5'`, `'@end-1'`, seconds, `'@beat#12'` / `'@bar#4'` (counted over the video), or `'@bounce'` when only one
scene says it. `reely preview --at`, tracks and a video-level `camera` take the same.
A time written like a clock fails the build: `'9:00'` is scene 9 at 0 s, not 9 min — write `'9:0'` / `'9:@start'`, or
seconds (`540`); so do seconds past the scene's end (`'4:10'` in an 8 s scene).

### Narration manifest

`videos/<name>.narration.json`, written by `reely narrate`, stored next to the scene file together with the
audio it describes. Commit both. Format `reely-narration/1`:

```json
{
  "format": "reely-narration/1",
  "revision": 2,
  "voice": "espeak-ng en-us 155 wpm",
  "audio": "ice.narration.mp3",
  "audioSha256": "9f2c…",
  "lead": 0.9,
  "tail": 0.7,
  "duration": 73.26,
  "scenes": [
    {"text": "Ice is just solid water. So why does it float on top of the water it came from?", "start": 0.0, "duration": 6.89,
     "words": [["Ice", 0.9, 1.089], ["is", 1.134, 1.229], …]}
  ]
}
```

| field | |
|---|---|
| `revision` | counts every re-record; `reely narrate` prints which scene durations changed |
| `voice` | how the audio was made (for the record) |
| `audio`, `audioSha256` | the audio file beside the manifest and its hash; `null` when the timings are estimated (`--estimate`) |
| `lead`, `tail` | seconds of picture before the first / after the last word of each scene; a scene paced on its own carries `scenes[i].lead` / `.tail` |
| `scenes[i].text` | the sentence the timings belong to — must equal the scene's `say` |
| `scenes[i].start`, `.duration` | where the scene sits on the video's timeline (seconds). Durations must be 1.5–60 s |
| `scenes[i].words` | `[word, t0, t1]` in seconds **on the video's timeline** (the audio file starts at 0) |
| `scenes[i].phones` | `[phoneme, t0, t1]` on the same timeline: espeak-ng's phonemes aligned on the voice (`tools/align.py`; not with `--estimate`). The lips read them first; an older manifest without them still builds |
| `grid`, `scenes[i].grid` | only after `--grid`: `{ unit, source, tempo, lock }` of the beat grid the cuts were put on, and the seconds each scene's tail was padded by. The build refuses the manifest when the music's tempo or track has moved since |

The contract:

- A rebuild reads the manifest and nothing else: same manifest → same durations, same captions, same anchors.
- `build.py` refuses to build when a scene's `say` differs from the manifest's `text`, when the audio file's
  hash differs, or when the scene count differs. The fix is always the explicit step `reely narrate`.
- A re-record is a visible change: a new `revision`, a diff in the manifest, a new audio file, and a table of
  the durations that moved.

Ways to narrate:

| command | result |
|---|---|
| `reely narrate x.scene.js` | espeak-ng speaks each phrase, each phrase is measured, audio is assembled (draft voice) |
| `… --engine kokoro --voice am_michael` | the neural voice (Kokoro-82M v1.0, Apache-2.0, offline via sherpa-onnx; `reely voices install kokoro` once, ≈ 132 MB into `~/.cache/reely/voices`): whole sentences, numbers and symbols spelled out (`tools/tts.speakable`), a word its lexicon lacks phonemised by espeak-ng, a breath before a phrase after a pause, the `booth` room (`--room`, `--no-breaths`, `--speed`); `reely voices list` names the 28 English speakers |
| `… --tts-cmd 'my-tts --text {text} --out {out}'` | your own voice engine, one call per sentence (must write a WAV) |
| `… --audio voice.mp3 --words words.json` | a finished recording + word timestamps (Whisper / ElevenLabs JSON: `[{word,start,end}]`); scenes are cut at the sentence gaps |
| `… --estimate` | no audio: words timed at a reading pace (`--rate`), for drafts and silent videos |

**Words and phonemes are measured on the voice** (stage 13, `tools/align.py`): espeak-ng's own word and phoneme events
(libespeak-ng through ctypes), carried onto any other voice by a frame warp (MFCC + DTW; espeak at another pace lands
within ~5 ms); a recording's timed words get espeak's phonemes inside their spans. The mouth reads `S.phones` first
(`Reel.kinetic.PHONES`: closed on m b p, the teeth on f v s z, round on u: w, wide on i: e, open on a @; the lips 30 ms
ahead; a vowel as open as the voice is loud) — the 2D actor and a realistic person's rig (`lips: true`; the probe's
`face.lips`). Without libespeak-ng the words are spread over each phrase as before. Fixtures: `tests/phones.scene.js`,
`tests/phones_real.scene.js`.

Options: `--engine espeak|kokoro`, `--groove beat|half` (stressed syllables onto the grid; see "Voicescore"), `--rate` (words per minute, default 155), `--lead`, `--tail` (the defaults; a scene's own pace wins),
`--voice`, `--grid beat|bar` (pad each scene's tail forward so every cut lands on the music's next beat / bar line; the
score then plays its tempo as written, `lock=off`; a finished recording moves each cut inside the silence between
sentences). With a finished recording, `lead: 0` on a scene cuts exactly on its first word.

### Narration styles (tools/voicestyle.py, tools/prosody.py, modules/voice.js)

```js
//@voice hype                                  the whole video in a preset — or `//@voice trailer speed=0.9 pitch=-1`, or `//@voice dialog`
voices: { host: 'explainer', guest: { preset: 'friendly', speaker: 'am_michael', place: 0.6 } },   // next to scenes: a dialogue's people
{ say: 'One line. [pause 0.5] And then… [slow] the *answer.* [/slow]', voice: 'trailer' },         // a scene in its own preset
{ say: [{ who: 'host', text: 'Why is the sky blue?' }, { who: 'guest', text: 'Because of the air.' }] },   // two people, one scene
{ say: '…', voice: { preset: 'news', speaker: 'bm_george', speed: 1.05, pitch: -1, energy: 2, pause: 1.3, style: 'warm' } },
```

A narration style is a **preset**: a speaker and a delivery. `explainer` `hype` `calm` `story` `news` `friendly` `whisper`
(`asmr`) `trailer` `kid` `british` — and `dialog`, a cast (`host`, `guest`; your own with `voices`) whose members take
turns scene by scene, a scene's `voice: 'guest'` or a say's parts naming theirs. `reely voices presets` prints each one's
numbers; the catalog has the tables ("Voice presets", "A voice", "Directions to the voice"). `reely narrate --preset X`
says what `//@voice X` says (and wins over it); `--voice` names the speaker of every delivery that wrote none.
**What makes a delivery** — the engine: a Kokoro speaker or a blend of speaker embeddings (`{ af_heart: 0.7, af_bella:
0.3 }`: the weighted mean written into a copy of voices.bin) at its `speed`; the espeak-ng draft maps every preset to a
variant, a rate and a pitch, so a build without Kokoro still narrates. Then deterministic DSP on each spoken chunk (numpy):
the pace of `[slow]` / `[fast]` words and a starred word's length (one variable-rate WSOLA pass), `pitch` ± 3 semitones
with the formants put back (each frame's cepstral envelope; `kid` moves them on purpose), the pauses (the voice's own
silences × `pause`, more after a question or a sentence, a beat before a starred word in `story` and `trailer`, a `[pause]`
where it is written — cut in the quietest instant before the word, faded), emphasis (a starred word longer and louder),
the broadcast chain (`style`: `natural broadcast warm bright deep open close soft` — high-pass, warmth, presence, air,
tilt, de-esser, compressor, breath for the close ones) and the level (every speaker to −19 LUFS ± its `energy`, BS.1770,
under −1.5 dBFS). **Timings stay exact**: the words and phonemes are measured on the raw voice (tools/align.py) and
carried through the map every time-moving step returns (`TimeMap`); re-aligned on the processed voice they sit within
≈ 5 ms (median) of where the map puts them.
**Directions** live in the `say` and are never spoken, shown or counted: the manifest's `text` is the say as written,
its `words` only the words (`prosody.words`), so captions, kinetic type and `'@word'` anchors never see a bracket; a
wrong one fails narrate and the build (`scene 2: say: [pase]: not a direction to the voice — did you mean 'pause'?`).
`tts.speakable` reads years, money (`$3.50`), `%`, `°C`, ordinals, ranges (`10–20`), units (`5km`), times, fractions,
initialisms (`DNA` letter by letter, `NASA` a word) and abbreviations (`Dr.`) for the neural voice.
**Nothing changes unless asked**: a video with no `//@voice`, no `--preset`, no `voices`, no direction and at most a
speaker's name in a scene's `voice` is read by the classic path, sample for sample; stars are then for the eye only.
The manifest records its `preset`; the build refuses it once `//@voice` names another (`reely narrate` again). A member's
`place` (−1…1) pans that voice through modules/mic.js — a scene, or a part of one, cut between the manifest's words
(`//@voice dialog` with `mic: 'auto'`: the host left, the guest right, ±0.6). `reely voices sheet` proves the presets
differ: every pair is at least two of rate 8 %, f0 1 st, tilt 2 dB, pause ratio 8 points, level 1.5 LU apart
(`voicestyle.DIFFER`; tests/unit/voicestyle_test.py holds the espeak-ng draft to it). Measured table and what still
sounds weak: docs/quality/batch2-voices/README.md. Fixture: `tests/voices.scene.js`; `tests/unit/voice.test.js`.

## Layout

The frame is 1080×1920 (at another aspect: "Aspect ratios" below). `Reel.ZONES`:

| zone | rectangle | |
|---|---|---|
| `safe` | x 40–1040, y 200–1520 | outside it the apps draw their own UI |
| `right` | x > 960 for y 1000–1520 | the like / comment / share column: no text here |
| `title` | y ≈ 215–500 | the headline |
| `stage` | x 120–960, y 540–1330 | where blocks draw (`S.stage`) |
| `stageActor` | x 120–960, y 540–1100 | the stage when the scene has an actor (the actor stands below it) |
| `captions` | chip bottom at y 1510 | word-by-word captions from the manifest, cut into phrases (below) |

Videos with `say` / blocks use this "safe" layout automatically (captions sit above the bottom strip).
**The caption phraser** (engine.js `phrase`, `breakCost`): a chip (4 words, 22 letters) or a phrase caption (3, 16) never
breaks inside a number and its unit ("four hundred litres", "twenty nine and a half days"), a name, or an article's or a
short preposition's phrase ("into the sky"); it breaks at punctuation, at the voice's pauses and before *and* *but* *so*;
one word alone only when nothing else fits. A chip runs over its limits (at most two words and 60 % more letters, two
lines) only to keep a number or a name whole. Tests: `tests/unit/captions.test.js`, `tests/browser/caption_phrases.py`.

### Aspect ratios (`//@aspect`, tools/aspect.py)

`//@aspect 16:9` (1920×1080: YouTube, a laptop) or `//@aspect 1:1` (1080×1080: a feed post) sets the frame; `9:16` is the
default, and `--aspect 16:9 | 1:1 | 9:16` on `build` `check` `preview` `render` `qa` `judge` `poster` `encode` renders the
same file in another frame, into its own folder (`out/<name>-16x9/`, `out/<name>-1x1/`; no suffix for the file's own aspect).
A scene file is written once, in the 9:16 frame: the engine carries what it writes in frame pixels — an actor's `x` `y`
`scale`, a block's `box`, a scene's `stage`, a track's keys and path, a plane's `at`, a droste rectangle, a camera key's
`x` `y` — into the new frame zone by zone (`Reel.aspect`: piecewise linear between the title band, the stage and the
captions of the 9:16 frame and the same zones of the new one; at 9:16 every function is the identity and hands back the
very object it was given, so a vertical video draws exactly as before and its page carries no `aspect` key). A title is
centred in the title band and set on at most two lines; the captions span the caption zone.

| zone | 16:9 (1920×1080) | 1:1 (1080×1080) |
|---|---|---|
| `safe` | x 60–1860, y 30–1050 (no app column) | x 40–1040, y 40–1040 |
| `title` | x 160–1760, y 36–252 | x 90–990, y 44–244 |
| `stage` | x 360–1560, y 270–860 | x 120–960, y 262–818 |
| `stageActor` | x 580–1340, y 270–860: the actor stands in a column beside it, on the side it was written on | x 120–960, y 262–682: the actor below |
| `captions` | x 360–1560, y 875–1035 | x 90–990, y 858–1028 |

A style says which frames it draws (`aspects: ['9:16', '16:9', '1:1']` on the style object): flat, halftone, neon, noir,
papercut, pixel, thermal, watercolor (the showreel's styles), isometric, swiss, glass, lineart, riso and realistic (its camera's field of view follows the frame:
the vertical angle is kept for a tall frame, the horizontal one for a wide frame) do; any other style at another aspect
fails the build with one line — `//@aspect 16:9: the woodcut style draws 9:16 only so far — styles that draw 16:9: …` — and
so does a world in such a style. Raw `draw` code reads `S.W`, `S.H` and `S.stage`. The layout QA judges each frame in its
own zones; `reely judge` measures a wide or square proxy at half size (its eyetrace and realism measures, calibrated on
the 9:16 frame, are left out there). `reely encode` of a wide or square master onto `tiktok` `reels` `shorts` notes that
the platform letterboxes it; `--to youtube` has no size budget beyond the 12 Mbit/s cap.

### Layout QA — `reely check`

`sheet.py` samples the poster frame (t = 0) and four frames per scene for the contact sheet (plus, for layout only,
every scene's first frame and two more; the first two come sooner in a short beat) and checks, on each: console
errors, render time, determinism, and the layout. Every check reads a box where the canvas transform puts it: `S.text`
and `S.mark` take the coordinates you draw with (`S.mark(null, …)`: frame coordinates), and a turned box is judged by
its quad.

| check | fails when |
|---|---|
| fit | a label is still too wide / has too many lines at its smallest size |
| box | a label leaves the rectangle its block gave it, or anything leaves the frame |
| title | the title overlaps a block's figure or label |
| captions | the caption chip overlaps a figure or label |
| labels | two labels overlap each other |
| actor | the actor stands on a label |
| track | an `over` or `hud` track's figure (or plated label) lies on a label, or a `hud` track on the title |
| contrast | text has less than 3 : 1 contrast against the pixels behind it (measured on the rendered frame) |
| safe zones | a title, label, figure or caption is in the top strip, the bottom strip, the button column or the side margin |
| mirrored | text is drawn under a negative `ctx.scale` and reads backwards |
| small text | (warning) a label under 30 px on screen (its size × the transform's scale) |
| offscreen | (warning) text or a mark is drawn into a private canvas, so the QA cannot see where it lands (what a sprite bake reports is dropped: mark the sprite where it is blitted) |
| sparse · dead | (warnings) a block scene whose figures and labels cover under 22 % of the blocks' place · one where nothing directed moves for over 2 s (see "Density and ambient life") |
| ghost | a caption chip is on screen whose words cannot be read: no word inside it, its words faded with it under 3 : 1 (the engine's `plate` `ink` `shown`), or its pixels spanning under 3 : 1 darkest to lightest |
| frame | a sampled frame is black, one flat colour or blown out, or (a WebGL style) carries the NaN mark (see "The frame guard") |

Every failure is one line — `✗ layout: scene 4 · t=23.24s (3.2s into the scene) · the flow label “…” overflows
its box by 34 px on the right` — and is outlined in red on the sheet; `layout.latest.json` has them all as data.
The QA judges the frame the viewer sees, through the camera: a finding the camera causes ends with what it does then
(`— the camera (whip from 0.80 s, dir right) holds the world 540 px to the right until the whip starts …`), and a track's
finding names the track (`the over track 'moon' covers the figure label “low tide”`).
Not judged: on a scene's first frame under a wipe that has revealed none of it, contrast, its frame / safe-strip
findings and the captions over it (the frame still shows the scene before); on a whip in flight (40 px or more per shutter), what the camera
causes. A figure a camera key with `crop: true` carries out of the frame is a crop, not a finding — text never is;
without it a zoomed-in finding ends with `— the camera crops it on purpose? add crop: true to the key at 1.50 s`.
Exit code 1 on any layout error (in a legacy hand-drawn video the same findings are warnings).
Always look at the sheet as well: the checks catch what is wrong, not what is dull.

A frame that throws stops the check: `✗ error: a frame could not be drawn — …` (exit 1).

`reely qa` adds the recorded file: every frame of the mp4 (black, flat, blown out, a brightness jump inside a scene,
a picture frozen for 2 s), its size and bitrate per scene against `//@deliver`, and the loudness (the target ± 1 LUFS
— −16, or the scene's `//@loudness`, or `--lufs`; mix true peak ≤ −1 dBTP, encoded audio below full scale, and no flat
top in the decoded samples: 3 or more in a row at full scale is clipping, an error with its time). Findings
name the scene and the time; `out/<name>/qa.broken.png` shows the broken frames, `qa.latest.json` has everything as data.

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

**Speed** (stage 12): a scene's fingerprint (`record.py` `FINGERPRINT_JS`) holds what its pixels depend on — never the
mix, the sound design, the foley or the score, so a sound edit re-renders no frame (the soundtrack alone is bounced
again; a module marks its sound-only keys `keys: { audio: [...] }` — `form`, `mic`, `voiceColor` — and the fingerprint leaves them
out); a function an engine module installs carries `.engine` and is not the scene file's code. `Reel.marks()` renders
with `qa.marking` on: a style may skip pixels that report no box (the realistic shot is not lit there), so foley's
sampling costs milliseconds. Under `Reel.texture.force('static' | 'off')` the realistic grain holds still. Fixture:
`tests/browser/speed.py`, `tests/unit/speed_test.py`.

Raw `draw` code joins the QA by using `S.text(ctx, str, x, y, opts)` for labels and
`S.mark('figure', x, y, w, h)` for anything important it paints.

**Small type.** A label (`Reel.blocks.text`) shrinks to fit its width and lines, but holds a floor while it still fits
that way: 40 px for a label, 34 px for a note (the body font) — a phone shows the frame at a third of its size. Only a
label too long for the floor shrinks on, to 62 % of its size (at least 30 px), as before. A title breaks into balanced
lines (`titleStyle.balance`); an *emphasis* chip is measured with its padding, so it never touches the word beside it.

### Encoding cost

An encoder pays for pixels that change between frames. `reely check` estimates the
cost before anything is recorded: per scene the mean difference of adjacent frames (under 2 cheap, 2–6 motion that
earns its bits, above 6 for a second on end a warning), the predicted kbit/s and the texture's share of it, and the
projected size against `//@deliver` (`shorts` `youtube` `tiktok` `reels` cap the picture at 12 Mbit/s and set no size limit, so their size is never projected against one; `whatsapp` 16 MB,
`<N>MB`; without the key, 16 MB as a reference — the scaffolds write `//@deliver shorts` instead of moving that default,
because the judge's cost measure is required and a new default would change every older video's verdict). The predicted
kbit/s is the frame model corrected against whole records (`_cost.RECORDS_FIT`: ÷ A · (MAD with the texture held still
+ 0.5)^B, and a residual for halftone, neon, noir, origami and watercolor — a moved shape is cheap for a motion vector, a boil is
not): fitted on seventeen records in ten styles (`tests/unit/cost_calibration.json`; `python3 tools/_cost.py records …`
fits it again), every video lands within 0.85–1.18× its recording (the neon test video 1.00×, 1.73× before; the halftone
hiccup 0.92×, 0.79× under the eleven-record fit) and 90 % of scenes within ± 30 % (49 % before any correction). A texture that moves while nothing directed does is a warning:
`texture boils: 6× the bitrate for no directed motion (…) — use //@texture static`. `//@texture static | live | off`
sets the video's texture (without it the style decides: `retro` `thermal` `riso` `lineart` `glass` `isometric` `swiss`
static, every other style live — noir's breathing exposure and scratches and neon's tube flicker are a sixth and a tenth of
their bits for nothing directed: `//@texture static` holds them at t = 0 where size matters); a scene's `texture`
key wins, and `texture: { accent: 0.6, from: '@word', to: '@word.end', fade: 0.25 }` spends moving texture for one beat
(`accent` 0…1, default 1). `--cost N` sets the runs of frames measured per scene (default 7), `--no-cost` skips it; the
numbers are in `layout.latest.json` under `cost`. These findings never fail the check; `reely qa` fails a deliverable
(`<name>.<deliver>.mp4`) over its budget, or any file more than 4× over it.
**A still grain costs too** (`_cost.held_share`): the dearest scene is measured again with no texture pass, and when the
texture holds still and is still over 40 % of its bits (`HELD_SHARE`) a note says so (`texture: … held still, 69 % of scene
4's bits`) — a static grain is paid at every key frame (woodcut's: ≈ 0.85 MB a key frame against ≈ 0.1 MB without it) and
wherever the picture moves under it (the camera's background parallax). It is the look, not a fault: hold the camera, or
only its background (`camera: { move, bgParallax: 0 }`), where the scene does not need the move, or `//@texture off`.
`python3 tools/_cost.py table x.scene.js` prints every 2D style's kbit/s live / static / off, its boil share and its held
share. **One key frame a scene** (`record.SCENE_GOP_STYLES`: woodcut): every scene is its own segment and starts on a key
frame, so a style whose grain makes key frames dear encodes each scene as one GOP (`-g` 60 s; x264 still adds one on a cut it
detects) — the same pixels, a fifth fewer bits in a 9 s scene; `_cost` counts the key frames the same way, and the scene
cache keys carry the GOP only for those styles (every other video's segments and cache are byte for byte as before).

## Engine API (for the escape hatch)

Inside `draw(ctx, S)`; everything must be a pure function of `S.t`.

| | |
|---|---|
| time | `S.t` scene-local seconds · `S.T` global · `S.dur` this scene's length · `S.p` 0…1 · `S.at('@word')` · `S.seg(a, b, ease)` 0…1 between two times/anchors · `S.vis(a, b)` · `S.keys([[t, v, ease], …])` · `S.spring(at)` · `S.words` · `S.timeScale` (1, or less in a short beat: multiply your own default delays by it) |
| drawing | `S.paint.fill(ctx, points, { color, grow, alpha, seed })` · `S.paint.stroke(ctx, points, { color, width, progress })` · `S.paint.dot(ctx, x, y, r, { color })` — the style's own brushes |
| library | `S.obj(ctx, 'sun', x, y, size, { k, colors, rot, flip, params })` · `S.text(ctx, 'label', x, y, { size, align, maxWidth, maxLines, k, plate, color })` · `Reel.blocks.arrow(ctx, S, x0, y0, x1, y1, k)` |
| layout | `S.stage` `{ x, y, w, h }` · `Reel.ZONES` · `S.W`, `S.H` · `S.mark(kind, x, y, w, h)` (in the coordinates you draw with; `S.mark(null, kind, …)`: frame coordinates) |
| colour | `S.pal.list[0…5]`, `S.pal.accent`, `S.pal.white` (the active palette) · `S.ink` (always readable on the scene's background) · `Reel.blocks.color(S, role)` · `Reel.mix`, `Reel.shade`, `Reel.rgba` |
| shapes | `Reel.pts.circle / rect / roundRect / arc / wave / star / arrow / drop / cloud / moon / …` return point lists for `S.paint` |
| motion | `Reel.ease.*`, `Reel.lerp`, `Reel.clamp`, `Reel.spring`, `Reel.noise.wob(t, seed)` |
| random | `S.rng(name)` — seeded, same sequence every frame. Never `Math.random()` or `Date.now()`. |
| character | `S.char(ctx, pose, x, y, scale)` |
| sound · tension | `S.audio.level(bus)` · `.band('bass' \| 'mid' \| 'high', bus)` · `.onset(bus)` · `.db(bus)` · `.silent(threshold, bus)` · `.wave(n, bus, span)` (needs `//@analysis`) · `S.tension` 0…1 (0.5 without a curve) · `Reel.tension.at(T)` · `Reel.morph.path(a, b, k, { closed, n })` |
| beat | `S.pulse` (1 on the beat, decaying) · `S.beatPhase` · `S.barPhase` · `S.grid` · `S.drive(value, 0.06)` → value × (1 + 0.06 · pulse) (or `{ amount, mode: 'add', sub: 'beat' \| 'bar' \| 'half' \| 'onset', decay }`) · `Reel.beats.at(T)` → `{ index, beat, bar, beatInBar, phase, barPhase, pulse, onset }` (`S.beat` is the director's beat) |
| camera | `S.cam` · `Reel.camera.at(T)` → `{ x, y, zoom, rot, sx, sy, sr, shake }` (and `hx, hy, hz` when a modifier moves the content alone — the tension peak's punch and sway: the background holds) · `Reel.tracks.state(id, T)` → where a track is |

New block: `Reel.blocks.define(name, { about, params, example, check(spec, fail), draw(ctx, S, spec, box, T, ev),
lands, items, entrance })` in `blocks.js` — time everything from `T` (−Infinity when the block is present) and `ev(d)`
(d seconds into the entrance, shrunk in a short beat); `lands(spec, inside, k)` is what `land` counts back from,
`items(spec)` its staggered items, `entrance` its catalog line; use `Reel.blocks.text` for every label so the QA sees it
— then `reely catalog --write`.
New object: `Reel.objects.define(name, { about, natural, parts })` in `objects.js` (parts are SVG path data in a
100×100 box), or `Reel.objects.fromSVG(name, '<svg …>')`.

## Music

`//@music mood=wonder key=D tempo=96 arp=on sub=on` — generative score (`mood`: dreamy playful tense wonder calm upbeat tech).
`key=Am` (`F#m`, `Ebm`) is a minor key: the score is on its root and a major-family mood (major, lydian, mixolydian:
playful calm upbeat wonder dreamy) plays as the natural minor there — its progression's degrees then name the minor key's
chords (i iv v VI); tense and tech are minor already, and `scale=` wins. A spelling the build cannot read fails with the
key it meant (`key=A-minor … did you mean 'Am'?`). Fixtures `tests/minorkey.scene.js`, `tests/unit/minorkey.test.js`.

**Arranged** (`modules/arrange.js`, opt-in): `//@music mood=playful key=A tempo=112 arrange=on` (or `music: { arrange: {
feel, drums: 0…2, bass, motif: true | seed, sections: 'auto' | [[time, section], …] } }`) plays the score as a song —
sections on bar lines (`intro verse build drop breakdown outro`; the drop on the tension peak), a chord progression per
mood, a quiet synthesised groove in the mood's feel (catalog: "Arranged score", "Feels"), a bass line, a two-bar motif
that returns, fills into each section, a snare roll and a riser over a build, a crash on a drop, a filtered breakdown;
the music bus is dipped 3.5 dB at 2.4 kHz under the voice. Deterministic (seeded); a file without `arrange` sounds
exactly as before; `arrange=on` with `file=` fails the build. `//@sfx subtle` (the default with `arrange=on`; `//@sfx
classic` keeps the style's own) plays the automatic effects from a soft palette (soft clicks, air, soft pops, a quiet
chime) 20 % lower, the fx bus rolled off above 9 kHz and dipped at 2.5 kHz, so no effect masks a word.

`//@music mood=wonder file=track.mp3` — use a music file instead (mp3 wav m4a ogg webm flac, next to the scene
file). It is embedded in the build, level-matched (≈ −20 LUFS), looped if shorter than the video, and ducked
under the narration exactly like the generated music; sound effects still play. Without `file=` the generative
music is used. `mood` is still required: it picks the style of the automatic sound effects.

**The beat grid** (`modules/beats.js`). The generative score's grid is built in (its tempo after `lock`, a bar line
every four beats from 0). A music file needs one: `reely beats videos/x.scene.js` measures the track (numpy, ffmpeg;
`--plot`, `--click` to check it, `--tempo N` / `--meter 3` to pin it) into `x.beats.json` (`reely-beats/1`), which you
name with `//@beats x.beats.json`; the build refuses it when the track changed. `//@beats tempo=128 offset=0.05 meter=4`
declares a grid instead. Without one, a beat anchor or a pulse reader in a file-music video fails the build. When a
video times motion to the beat and a cut is more than a frame off a bar line, the build warns:
`reely beats … --snap [bar|beat]` prints each cut against the grid and the lengths that land on it, and
`reely narrate … --grid bar` (or `beat`) pads each scene's tail onto the next line (the score then plays its tempo as
written: `lock=off`; in a `//@loop on` video the last scene's tail goes to a bar line, so the loop stays whole bars; a
pad that leaves more silence after a scene's last word than `reely judge` allows as dead air is a `!` line — use `beat`
and a short `--tail`). `pulse: 0.06` (or `{ amount, sub: 'beat' | 'bar' | 'half' | 'onset', decay, attack }`) on a block,
a track or a camera makes it breathe with the beat (`Reel.beats.drive`); in `draw`, `S.drive`. Without a grid it fails
the build: `scene 1 block 1 (figure).pulse: this video needs the beat grid of the music file …`.

**By genre** (`modules/musicgenres.js`, `modules/instruments.js`, opt-in): `//@music genre=lofi key=D tempo=80` — `lofi pop
corporate cinematic synthwave house trap acoustic funk ambient chiptune orchestral` (`orchestral-lite`). A genre is data: an
instrument set, groove patterns, a harmonic language, a lead written by rules and a mix preset (catalog: "Genres",
"Instruments", "Drum kits"). The score is composed as notes (`Reel.genres.compose`) and rendered in pure JS
(`Reel.instruments.render`: FM electric piano, felt and grand piano, Karplus–Strong guitars, poly synth, supersaw, strings,
brass, bells, chip voices, 808 / reese / finger basses, a kit per genre with velocity layers, humanised timing and swing,
chorus, tempo-synced delay, reverb, sidechain pump, vinyl and tape for lofi, glue, a limiter) into ONE stereo buffer on the
music bus — no samples, the same bytes everywhere, about 4–7 s of CPU for 70 s. A genre brings its mood (optional then) and
tempo (played as written in a video whose scenes have lengths of their own — `lock=on` is then off unless written), is an arranged score (`arrange=` is not needed; `music.arrange: { … }` is refused), takes `//@sfx subtle` and, in a
`//@loop on` video, `fit`. Personalised next to `scenes`:

```js
music: { genre: 'pop', key: 'Am', tempo: 108, energy: 0.8, feel: 'trap', swing: 0.1,
         instruments: { lead: 'bell', bass: '808', drums: false },      // a role → an instrument, a kit, or false
         progression: ['I', 'V', 'vi', 'IV'],                           // or 'Am F C G': played exactly, again in each section
         melody: 'E4 q, G4 e, A4 e, r q, C5 h',                         // exactly these notes ('auto', or a number: a seed)
         motif: 'E4 e, G4 e, A4 q',                                     // or a short figure that returns
         sections: [['@start', 'verse'], ['4:0', 'drop'], ['7:0', 'outro']] },
```

Sections (`intro verse build drop breakdown outro`) sit on bar lines: the drop on the tension peak (or the form's: `music.form`
works), fills, a riser and a reversed cymbal into a drop, an impact on it; the rule-written lead puts chord tones on its
strong notes, answers its call and returns as the hook in the drop (doubled an octave up); the last bar on or before the
last cut resolves home and rings (a loop's last bar is the dominant: it turns back at the seam); a cut within 35 ms of a
beat takes a hit (`reely narrate --grid bar`, or `lock=on` without narration). Under the narration the music bus is ducked
as always AND carved: −5 dB at 2.2 kHz while a phrase is spoken, flat in the breaths. `voicescore: { follow: true }` thins
the lead, the arpeggio and the chords under each phrase (`harmony: true` is refused: the progression is the song).
Unknown genre, key, instrument, chord or note: one line with a did-you-mean; a genre key without a genre and `genre` with
`file=` fail the build. `Reel.audio.describe().genre` (`genre feel sections key mode chords instruments cutHits endBar`).
`reely music list` · `reely music demo --genre lofi --seconds 20 --out x.wav [--key D --tempo 80 --energy 0.8 --loop]`
(Node, no browser) · `reely music sheet [--check]` → `out/music/<genre>.wav`, `sheet.latest.json` and `.png`: per genre the
measured tempo, key, LUFS, peak, spectral balance, onsets on the grid; `--check` fails a genre off −16 ± 0.5 LUFS, over
−0.9 dBFS, off its balance bounds, off its written tempo or key, or two genres that measure alike. A file without `genre`
sounds exactly as before. Fixture: `tests/genre.scene.js` (`tests/browser/genres.py`, `tests/unit/musicgenres.test.js`,
`tests/unit/music_test.py`); proof: `docs/quality/batch2-music/`.

### Sound (modules/sound.js, modules/synth.js, audio.js)

```js
sound: {
  beds: [{ id: 'rise', synth: { type: 'shepard', partials: 10, direction: 'up', base: 20 }, gain: 0.5, lanes: [['@start', -12], ['3:0', 0, 'inQuad']] }],
  cues: [{ at: '2:@stop', synth: { type: 'noise', color: 'white', dur: 0.18 }, gain: 0.7 }, { at: '3:@again-0.1', fx: 'glassPing' },
         { at: '1:@start', sample: 'count', bus: 'bed', gain: 0.25 }],
  samples: { count: { from: 'narration', cut: ['2:@three', '2:@one.end'], zeroCross: true, loop: 2 } },
},
mix: { music: 0.42, fx: 1.5, voice: 1, bed: 1, master: 1, duckDb: 9, breathe: { depth: 1 }, duck: { attack: 0.045, release: 0.2, lead: 0.14, hold: 0.16 },
       lanes: { music: [['2:0', 0], ['2:0.5', -9]], master: [['@end-2', 0], ['@end', -3]] },   // [time, dB, ease]
       mute: [['2:1.9', '2:2.5', 'all']], stingers: [{ at: '3:0.1', name: 'bloom' }] },
```

Four buses: `music` `fx` `voice` `bed`. A bed (`{ id, synth, from, to, gain, bus: 'bed', pan, fade, lanes, rate }`) runs
the whole video by default (on a scene: the whole scene); a cue plays one `synth`, `fx` (+ `pitch`) or `sample` (+ `rate`)
at `at`; `samples` (video level only) are cuts of the narration's recorded audio or `{ synth }`. Video-level times are
global (`'3:@word'`), a scene's own `sound.cues` scene-local. `Reel.synth` types: `additive noise sub swell shepard step rustle roomtone tone fm pluck modal granular sweep`; `Reel.synth.room(buffer, { rt60, damp, wet, slap })` a short reverb (the designer's blocks: "Designed effects").
A cue or stinger at `'@end'` fails the build (it would never sound). A bed from a file (`file:`) is not built yet.
A video that uses none of these keys sounds exactly as before. `reely render … --stems` also writes
`<name>.music.wav .fx.wav .voice.wav .bed.wav` beside the mp4 (each bus at the mix's gain, before the limiter, less one
trim shared by the four that keeps the loudest at −1 dBFS: they never clip and sum to the mix × the trim; record prints it,
`trimDb`). `Reel.audio.grid()` → `{ tempo, beat, bar, meter, offset, lock, authored, mood, bars, track }` of the score.

### Motion (modules/motion.js)

`//@motion classic` (the default: the historic outBack pop, pixel for pixel) · `//@motion style` (the video's style's
signature) · `//@motion noir` (borrow one). A video-level `motion: { overshoot: 0 }` overrides fields (`ease enter exit
overshoot anticipation settle follow twos stagger entrance camera`; it means `style` without `//@motion` and fails the build
with `classic`). Blocks' entrances, the actor's entrance, tracks' default enter / exit and the camera's named moves follow
it; in a short beat (under 3.5 s) a slow signature plays at the classic tempo. In `draw`: `S.move(at, opts)` →
`{ k, x, y, scale, rot, alpha }` (offsets from rest), `Reel.motion.anticipate / overshoot / follow / arc / hold(t, 2)`.
The signatures are in the catalog below.

### Life (modules/life.js)

`life: 'auto'` next to `scenes` keeps a settled 2D block scene moving after its block has landed — directed by the
narration, never a boil. **Reframe**: on each new phrase of the say (a pause of 0.18 s or a clause's end, from 1.1 s in to
0.6 s before the end; every 2.4 s without narration) the content sets off to a new framing — 1–5 % in or out, ≈ 1.6 % of the
width to one side, the next phrase the other — and slows into it until the next phrase, mostly on the camera's hand (the
content moves; the background follows at 40 % and its parallax, so the encoder pays little for it; the safe guard keeps
the text in).
**Accent**: on the words the voice leans on (*starred*, then stressed, then long content words; 1.2 s apart) the content
kicks 3 % closer and every settled hero picture (a figure, a comparison's two, a counter's icon, a zoom's source) swells
≈ 5 % and lifts, with the motion signature's overshoot or as a plain swell. Frame 0 of a scene is its authored picture;
under `//@loop on` the last step returns to it. `life: false` on a scene (or the video), `{ reframe: 0…2 | false, accent:
0…2 | false }` scales a part; pixel, dotmatrix and thermal take no swell; a scene with `punch` / `coverage` or a droste
takes no reframe; realistic, three3d and space none. A video that does not write `life` renders as before; the scaffolds
(`reely new`, `concepts --scaffold`, series episodes, the studio) write it. Fixture `tests/life.scene.js`
(`tests/browser/life.py`, `tests/unit/life.test.js`).

### Loop mode (`//@loop on`, modules/loop.js)

No opening wipe from blank and no closing fade, in picture or sound; scene 1 is cut into from the LAST scene; the bounce
renders 4 s past the end and folds them onto the head (lanes and mutes wrap too); blocks, titles and actors are there from
their scene's first frame; the video's camera and the tracks wrap. `S.cycle(n)`, `Reel.loop.phase(T, n)`,
`Reel.loop.noise(T, { seed, speed, period })` close over the video; `Reel.loop.audit()` lists what does not.
`//@outro` with `//@loop on` fails the build. `reely loopqa` passes when frame(D) is frame(0), the wrap's step is no
larger than the median step × 1.5, a step at another cut or on another beat of the first / last scene, and the sound's
seam (`Reel.audio.seam()`: no click, no level jump over 6 dB, no dip) is ok — exit 0 / 1 / 2 (passes / fails / cannot
run). A one-scene loop must close by itself: a style decoration that enters with the scene (origami's birds, pixel's
sparkles) fails the seam and is not named — `decor: false` on the scene, or a second scene.

**The seam as a cut** (opt-in, so every loop renders as before): `loop: { seam: 'auto' }` next to `scenes` lays the
wrap's cut under scene 1 — `'auto'`: a `morph` when the last scene and scene 1 show two different library objects, a
`match` when both show a figure (scene 1's there on its first frame), else the style's cut; `'match'` `'morph'` `'cut'`,
a transition name or a spec as written (scene 1's own `transition` always wins; its `intro: false` is kept). With
`arrange=on` (or `fit=on`) the generative score bends its tempo so the loop is a whole number of bars (25.2 s at 112 →
114.29 BPM, 12 bars), and the arrangement's last bar is the dominant, turning back into the opening chord at the seam.
**`reely loopqa`** also measures, at the wrap: the mean colour (luma and chroma against 3 × the median change, at least
2 levels), the beat (an error off a beat line, a warning off a bar line), the short-term loudness (a dip of more than
1.5 LU under the level around the seam; `out/<name>/loopqa.seam-audio.png` plots it), the low / mid / high bands heard
(within 20 dB of the loudest; no jump beyond the p90 + 3 dB of the beat lines and the loop) and a narrated loop's room
(≥ 0.15 s of silence after the last word and before the first). A video that writes `loop` is held strict: its wrap
must be a normal frame step, not as large as another cut, and a level dip or a spectrum jump is an error (for any
other loop, a warning). `--fix` makes the safe repairs — `fit=on`, `loop: { seam: 'auto' }`, `//@texture static`, narrating again
with room at the seam — and measures again. Fixtures: `tests/loop2.scene.js` (narrated, arranged, a morph seam),
`tests/loop2_bare.scene.js` (no narration, a match seam).

**A loop unattended**: `reely direct x.scene.js --loop` first makes the file a loop the way `--fix` would — `//@loop on`
under `//@style`, `loop: { seam: 'auto' }`, `fit=on` (not with `arrange=on` or a music file) and scene 1's
`transition: { intro: false }` out (in a loop it makes the wrap a hard cut) — each a diff, logged; `//@loop off` or
`//@outro` stops it (exit 4). Every `//@loop on` file then gets a `loopqa` step after the qa: a failed measurement stops
the run (exit 10) with loopqa's lines, and `direct.latest.json` keeps its numbers under `loopqa`. A video that is not a
loop runs the steps it always did. `reely new … --loop` and `reely concepts … --scaffold x --loop` scaffold a loop.
Test: `tests/browser/direct_loop.py` (SLOW).
**Narration across the wrap** (`tools/across.py`, opt-in): `loop: { narration: 'across' }` lets the last scene's sentence
run on into scene 1. `reely narrate` lays it out: the picture cuts into scene 1 inside the first word of the last phrase
(after a comma or a 0.2 s pause; else of its last third of words; `{ across: '@word' }` names the word), on a whole frame
in whole milliseconds (an eighth of a second); the overhang (≤ 2.5 s) is heard over scene 1's opening — the bounce
folds the tail past the end onto the head as it does the music's — and scene 1's first word follows ≥ 0.4 s after it
(silence is opened at the head of the audio when its lead is shorter). The manifest keeps the last scene's words past
the end on the timeline and says `loop: { across, at, gap, delta, ask }`; the build refuses a manifest the file no longer
asks for (or asks for differently), `--grid` and `--groove` with it, and a scene-local anchor of the last scene on a word
heard after the wrap; on the video's timeline (`'4:@word'`, an sfx, a track) that word wraps into the head. The captions
wrap too: the chip on the last frame is the chip on frame 0, the wrapped words captioned over scene 1. `reely loopqa`
then wants the speech to cross the wrap in the bounce and scene 1's first word ≥ 0.15 s after it ends. Across the wrap the sound is one take: `Reel.audio.seam()` reports a word's own rise there (`levelJumpDb`) but never faults it (the click and the dip still do). A loop without the
key narrates, builds and sounds as before. Fixtures: `tests/loopacross.scene.js` (`tests/browser/loopacross.py`),
`tests/loopacross_anchor_bad.scene.js`, `tests/loopacross_ask_bad.scene.js`; `tests/unit/across_test.py`.

The final mix is normalised to −16 LUFS / −1 dBTP by `record.py`. `//@loudness -14` masters it to another target
(−24 to −9 LUFS) instead; `reely qa` then checks the file against that target. A file loudness-normalised after
the render is checked with `reely qa <file.mp4> --lufs -14`.

**The mix** (`tools/mixqa.py`): `reely qa` also bounces the mix and the voice stem and flags a hole (the short-term
loudness more than 6 LU under the level around it, outside a declared mute or freeze: a warning; more than 10 LU an
error), the voice masked (in 300 Hz – 4 kHz the voice under 6 dB above everything else on more than 30 % of its spoken
frames: a warning, an error when the median is under), the duck pumping (in a breath of 0.15–1.5 s the music's floor
rising 4 dB over its level under the phrases either side, over 10 a minute: a warning), an effect over the voice (the fx stem's momentary loudness more than 3 LU above the voice's while a word is spoken — inside a word of the narration manifest, ± 0.1 s, so a breath before a phrase is not a word: a warning with its time, over 6 LU an error), the margin at the peak (`peak_margin`: in the voice's band, on a spoken word where the tension curve stands at 0.75 or more, the voice under 8 dB over the rest: a warning; `reely judge` scores it as `voice`, not required, weight 5) and a loop's seam (the 1.5 LU dip: an error with `loop: { seam }`, else a warning);
`--no-mix` skips it.

### Cuts that move (engine.js push / slide, modules/morph.js match / morph, modules/cuts.js fold / curl / zoom / split …)

```js
transition: { type: 'push', dir: 'left', duration: 0.8 }          // the new picture pushes the old one off toward dir (left right up down)
transition: { type: 'slide', dir: 'up', shadow: false }            // the new picture slides over the old one (a 46 px shadow unless false)
transition: { type: 'match', from: 'figure', to: { block: 1 } }    // A's mark at its end travels and scales into B's mark on B's FIRST frame
transition: { type: 'morph', from: 'sun', to: 'globe', duration: 1.2 }   // the same move, and one library object turns into the other
transition: { type: 'into', target: 'head', duration: 1.3 }       // the camera flies into the head; this scene's diagram opens out of it
```

A target is a layout-QA mark as for the camera (`'figure'` default, a label's words, `{ block: n }`, `[x, y]`); the block a
match lands on must be there on its scene's first frame (`at: 0` / `enter: 'none'`), a morph's objects are found in the
scenes' blocks (or `{ object, at }`), and a match or morph into scene 1 needs `//@loop on`. In a framed style only the
picture inside the border moves. Over tracks are held out of both pictures and drawn once; the incoming scene's labels
and captions travel with it (the QA marks them `carried`); each type adds a whoosh at the cut beside the style's sound, unless that is a whoosh already.
An `into` cut (`modules/graphics.js`) flies the outgoing picture at its `target` — a realistic shot's camera dollies at a 3D
anchor (`'head'` default), a 2D scene's raster zooms into a mark — and opens the incoming scene out of that point through
an iris; it holds the title like `match`, and needs a scene before it (a subject in a realistic one).

### Living styles (modules/worlds.js)

```js
worlds: [{ from: '2:0', to: '3:@blocks', style: 'pixel' },                                    // global times; to: back to //@style
         { from: '3:@blocks', style: 'watercolor', palette: 'arctic', via: { type: 'bloom', duration: 1.4 } }],
// or on a scene: world: 'pixel'  ·  world: { style: 'blueprint', palette: 'arctic', via: 'scan' }
```

A world takes `style palette via out from to`. A change on a scene's start is the cut into it: its `via` replaces the
style's cut — but a scene that writes its own `transition` (a `morph`, a `match`) keeps it, and that is the change; a
`via` beside it fails the build. A change inside a scene is a blend: the scene is painted in both styles and composited
through the mask (no `push` `slide` `match` `morph` there). The masks and the style-by-style defaults are in the catalog
("World changes"). build.py bundles every style the worlds name (a world in its own palette is a second copy,
`Reel.styles['blueprint@arctic']`). While a world paints, the fonts, palette, actor, captions, texture, camera traits and
border and (with `//@motion style`) the motion signature are its own; a video with one style never leaves the old paint
path. The layout QA judges a frame in the world it shows most of (`L.world`; findings end `— in the pixel world`) and
`reely check` prints a cost line per world. Refused with one line each: an unknown style (did-you-mean), a 3D or GPU style
(realistic, three3d, space), overlapping worlds, a change that cannot fit its scene (it says the longest via that fits),
an unknown via / ease / key, a moving cut inside a scene, an actor pose missing in one of the scene's worlds.

### Droste and time (modules/droste.js, modules/timewarp.js)

```js
droste: { frame: 'figure', depth: 4, zoom: 'loop', rot: 0, sound: 'shepard' },   // next to `scenes`, or on a scene
time: [['2:@stop', '2:@stop'], ['2:@stop+0.6', '2:@stop'], ['3:0', '3:0', 'inQuad'],   // a freeze, caught up by the cut
       { stutter: { at: '@bar#4', len: 'beat', repeats: 4 } }],                          // a beat repeat
// on a scene: rewind: { at: '@again', back: 1, dur: 0.5 }                               // a VHS tape rewind
```

**Droste**: the scene's world, at the same instant, inside its own `frame` (`'figure'` — a `phone` frames its screen —
`{ block: n }` or `[x, y, w, h]`), `depth` levels down (0…8). `zoom: n` flies n levels in over the span (−8…8),
`zoom: 'loop'` one level over a `//@loop on` video: an endless zoom whose frame(D) is frame(0); `rot` turns each level
(degrees); `lag` runs each level that many seconds behind (not with a zoom); `at` times the inner picture's fade (default:
once the frame's block has landed); `sound: 'shepard'` (or `{ gain, partials, base }`) adds a Shepard bed `{ id: 'droste' }`
that rises an octave a level. Title, hud and captions stay on the outer level; the QA sees the inner levels as one figure.
Refused: a scene `camera`, a video camera or `react.camera` on a droste scene, lag or `at` with a zoom, `spiral`, 3D styles.
**Time**: `time: [[clock, world, ease], …]` (global times) parts the world (the picture, the music, the effects, the beds)
from the clock (the narration, the voice, the captions): a freeze (two keys, one world time — a tape-stop in the sound and
a declared hold for `reely judge`), a ramp (varispeed), a reverse; a `stutter` (`len`: seconds or `'beat' 'half' 'bar'`);
a scene's `rewind`. A narrated video must end back on the clock, a loop's map must close — the build says which key to
write. A droste under a time map holds and rewinds every level at once. A freeze that runs over a cut (the picture holds the
scene before while the clock is in the next) is a `!` warning in `reely check`, with the key that ends it by the cut.
`Reel.timewarp.at(c)`, `Reel.internals.worldTime(t)`.

### Judging a video (tools/judge.py, tools/perfect.py, judge.bar.json)

`reely judge x.scene.js` builds, renders the proxy when it is missing or stale (`record.py --proxy`: the engine draws at
half scale, crf 26 veryfast, cache in `.proxy/`) — or, by default and at no render's cost, the best file of exactly this
build there is (`--source auto`): the **delivery** file when `encode.latest.json` was made from the current master
(its `masterSha1`), else the **full record** (`render.latest.json` names its page's sha1 and its file, the full record's
as the proxy's), else the proxy; `--source delivery | record | proxy` keeps to one (a missing one fails with the command
that makes it), `--file f.mp4` (`--proxy`) judges a file as it is. The report's `judged` says which (`file kind why size
cost`) and the first line prints it. A full-size file is measured at the bar's calibration size (decoded at 540×960:
judging tests/judge_file.scene.js full against proxy gives the same verdict on every measure, the longest still stretch
within 1 s — the proxy's crf 26 makes a still grain shimmer, so it reads a little more motion near the floor (0.71 s still
on the record, 0.0 s on the proxy) and the full file is the stricter reading — and the mean motion within 15 %; battery: every
value equal, score 97.2 on both), and its **cost** is the file's own packets (`_cost.measure_file`: "measured X MB", against
`//@deliver`), not the estimate — a boil the page finds still fails it. `reely perfect` and `reely variants --judge` judge
the proxy (`source="proxy"`), so their before / after and their ranking compare like with like — and measures against `judge.bar.json` (`--bar` names another): **hook**
(first 1.5 s: frame 0 a picture, mean diff ≥ 0.5, no 6 frames under 0.15, a title on screen, the first word by 1.5 s),
**motion** (no 2 s run of 1 s windows under 0.15, measured with the texture held still), **dead air** (no voice gap over
1 s outside a cut), **cost** (`reely check`'s estimate against `//@deliver` — a platform target, `tiktok` `reels` `shorts`, against its 12 Mbit/s cap; per world in a living-styles video),
**loop** (`loopqa`, `//@loop on` only), **loudness** (integrated ± 1 LU, ≥ 4 LU short-term range, no hole; not required),
**layout** (0 QA errors), **realism** (a realistic video's people only: the character realism grade of
`tools/realism.py` on a full-size frame of EVERY scene whose shot has a person in it — `Reel.real.parse` reads each shot
without drawing, a scene without a person is never drawn for it — ≥ 95, reported per scene (`scenes`: grade, size,
subject, weakest parts); graded — it earns weight × grade / 100; never the stylized cast), **tension** (the designed curve's Pearson r against the measured one, graded: no credit at r ≤ 0,
the whole weight from r 0.8, a line between; passes from 0.6; with a curve only — the bar's `arc: 1` holds a video
without one to the director's arc; not required, weight 15), **voice** (a narrated video whose curve reaches 0.75: on a spoken word there the voice stands
≥ 8 dB over the music and the effects in its band — `mixqa.peak_margin` on the mix less its voice stem; not required,
weight 5), **sync** (a block
with `at: '@word'` arrives ≤ 0.35 s after it), **eyetrace** (no cut that makes the gaze jump over 45 % of the diagonal,
no scene that never settles; not required, weight 5), **rewind** (the video's `rewind` moment is marked: in [at − 0.3, at + 0.8] s the
picture peaks ≥ 3× the median motion, the sound swings ≥ 8 LU or a freeze / `mix.mute` starts; not required, weight 5),
**fill** (`tools/framefill.py`: how much of the band between the title and the captions the scenes' pictures use, graded, not required, weight 5 — see "Frame fill"), **taste** (graded, not required, weight 5, passes at 75 %: the mean of the parts that apply — the cut rhythm: the scene
lengths' coefficient of variation, nothing at 0.03, all of it from 0.15, halved when the lengths only grow or only shrink;
the shot sizes: a realistic subject never the same `camera.size` three times in a row; the rigs: a realistic shot's set ·
light · look, or a 2D scene's named camera move, never three times in a row — each scene past the second of a run costs
a quarter; its findings name the scene to change and the size, light or move to give it — even narrated lengths, the
scenes to give `pace: 'tight'`). The scaffolds (`reely new`, `concepts --scaffold`, `series episode`, the studio) give each
beat its own word budget from director.js's `hold` (`tools/_rhythm.py`: the hook and the turn short, the mechanism and the
payoff long), so a new video's lengths vary (cv ≥ 0.15) without only growing.
Declared stillness is on purpose: a `time` freeze or a ≥ 1 s stretch where the tension curve is ≤ `calm` (0.15) is no dead
stretch, a freeze, a `mix.mute` or a form's silence before its drop no dead air, a mute of all (or the form's) no loudness hole. One line per measure with its value, threshold and where (scene, time);
the score is ONE headline number — 100 × Σ weight × credit ÷ Σ weight over the measures that apply (credit 1 for a pass,
0 for a fail, the tension fit's graded) — and `judge.latest.json`'s `tension` says what the tension component earned
(`points` of `of`, the score `without` it, how far it `moved` it); the video clears the bar when every applicable
required measure passes and the score is ≥ 80 — exit 0 / 1 / 2
(clears / below / cannot judge). `--proxy f.mp4` judges that file (a full record too), `--no-render` refuses to render.
**A fix for every failure** (`tools/_fixes.py`): each failed measure carries `fix: { text, diff, edits, refused }` in
`judge.latest.json`, printed under its line — one instruction, and where the scene file can say it the edit as a unified
diff of the file: `//@texture static`, `pace: 'tight'`, `land:`, `transition: { intro: false }` and the title `at: 0` on
the hook, `camera: 'push-in'` on a dead 2D scene, `camera: 'continue'` across a jump cut, mix.lanes.music after the tension
curve, another `camera.size` or `light` on a realistic shot, another camera move on a 2D one (a scene is found by its
`say`, else by its place in the `scenes` array). Nothing is written: `reely perfect` applies the safe ones.
**Predicted retention** (`tools/retention.py`, `judge.latest.json`'s `retention`, `out/<name>/retention.latest.png`): the
share of viewers still watching at each second — a HEURISTIC, not trained on viewer data: per second a hazard of 0.8 %,
plus the opening's swipe-away (6–16 % over the first 3 s by the hook's strength: half its checks, half its opening
motion), 2.5 % × the stillness (1 − ramp(motion, 0.15, 1.5)), 3 % × the share of a silence in the voice, 0.4 % a second
past 6 s without a cut (at most 2 %), all × (1.2 − 0.4 × the designed tension); it prints the share at 3 s, half way and
the end, the average share watched, what the viewers are lost to (`causes`: each hazard summed over the video —
`still`, `drift`, `silence`, `hook`, `long shot`) and the steepest seconds with their cause. Never part of the score: use it to
compare versions of one video.
`reely perfect` makes six kinds of edit only — `//@texture static` on a boil, `pace: 'tight'` on a scene with dead air
at its tail (and on the scenes `judge.tighten_plan` picks when the lengths are even: the taste's cut rhythm, at most a third), `at:` → `land:` on a late block, `reely narrate` again when the manifest is stale, **mix.lanes.music from
the tension curve** when the tension fit fails (r under 0.6): the music at −6 dB in the curve's calmest stretch and +2 dB
at its peak, a straight map between, simplified to at most 16 eased keys written per scene (`'3:1.5'`), into the video's
`mix` (a new one above `scenes`); a video that writes its own music lane is left alone (a mix-only edit: no frame is
drawn again) — and **mix.lanes.master from the curve** on a loudness wall in a video with a curve (−3 dB in the calm,
+1.5 dB at the peak: the voice holds a music lane's level still; `judge.wall_lanes`) — prints each diff and logs it with its measure in `perfect.latest.json`, then lists what a person must fix
(with each measure's fix). `--dry-run` writes nothing; `--undo` puts back the files of its last run.

### The quality gate (tools/frames.py, tools/realism.py, PROGRAM.md)

`PROGRAM.md` is the program: read it first in every session and resume from its "next step" (part three: premium
stylized videos rendered fast; parts one and two, which raised the realistic cast, are done and frozen). Every stage's PR shows `reely frames against main --publish docs/quality/stage-NN`
(the frozen fixture `tests/quality.scene.js` — never edit it: improve the engine's defaults) and must keep the golden
targets it does not aim at unchanged. `Reel.real.probe()` describes the last realistic frame (lens, focus, key light,
every eye: `x y r dist front pupil local dir catch`, each subject's `box`, `face` rig weights, `person` / `stylized`);
`Reel.real.probeSeries(times)` poses the scene at each time without rendering. Both are read-only. The `flush` part (close
frames) wants the nose and cheeks redder and the under-eyes darker than the lit face: a flat, bloodless face fails it;
`flyaway` (close) wants strands standing off the hair's silhouette: a helmet of hair fails it; `idle` (close, mid; the
probe's `body` over the series) wants a breath, a stance that moves off a loop and curled, living fingers; `micro` (close,
mid) wants smile, brows and squint drifting, not a mask and not a loop; `cloth` (close, mid) wants garments that fold at the
joints they cover, the sleeves the outfit asks for and a skirt that swings; `ground` (mid) wants the floor under a standing person's feet darker than beside it: a figure floating over the floor fails it; `operator` (close, mid; the probe's `camera` over the series) wants a moving shot of a person to roll a little and never on a loop: a tripod that pretends to move, a seasick frame and a sine fail it (a locked-off shot is not judged); `gesture` (close, mid; the probe's `gesture` over the series) wants every stroke of the plan carried out by the hand
(3 cm off its rest), the hands back at rest between units and each emotion of the text on the face; `gamut` (every size) wants no channel clipped inside the subject while the colour is still a colour (a hue shift; the 2D overlay — title, captions, blocks: the layout QA's boxes — is left out). A new realism part
goes into `tools/realism.py` (a `p_<name>` returning `part(score, value, text)`, its weight, the sizes it applies to)
with a case in `tests/unit/realism_test.py`.
**Equal quality across skin tones** (`tools/fairness.py`, `reely fairness`): `tests/fairness.scene.js` (`// tags: cast`)
holds twenty headshots of the Vitruvian people over all nine `tone` names, women and men, children and elders, in one
light (`loop`), one lens, one size; each face is graded (the draft tier by default) and the report gives the spread
(max − min), the mean per tone and per member, the grade's correlation with the tone (light → deep) and the parts that
differ most. Measured at stage 21: 87.0 … 99.9, a spread of 12.9 — the women with dark and deep skin grade lowest (89, 87:
a sheen that flattens the key / fill ratio, `modeling`, and less measurable blood, `flush`). The bound
(`fairness.MAX_SPREAD`, 14) keeps that gap from growing; it comes down to 8 with the renderer change that closes it —
never raise it to pass. `tests/browser/fairness.py` grades four faces (the woman and the man, porcelain and deep).

### Multiplane (modules/multiplane.js)

```js
planes: [{ id: 'hills', depth: 0.12, object: 'mountain', at: [150, 1200], size: 560 },
         { id: 'leaves', depth: 2.6, objects: [{ object: 'leaf', at: [70, 1640], size: 260 }] }],
lens: { focus: [[0, 'leaves'], ['@cabin+0.4', 'figure', 'ioCubic']], aperture: 0.6, haze: { amount: 0.5 }, vignette: 0.25 },
```

On a scene or next to `scenes` (global times). A plane's `depth` is 0 (infinity) … 1 (the scene itself) … 3 (at the lens);
under a camera it travels × depth and zooms ^depth. It shows one `object`, `objects`, `draw(ctx, S, plane)`, `block` or
`track`. The lens blurs each plane by |depth − focus| × aperture × 24 px (aperture 0.5, at most 64); `focus` is a depth,
`'figure'`, `'near'`, `'far'`, a plane's `id` or a rack `[[time, target, ease], …]` (or a camera key's `focus`). Text stays
sharp; papercut and origami cast cut-out shadows instead of blurring. Without `planes` and `lens` nothing changes.
The keys are in the catalog ("Planes", "The lens").

### Colour script (modules/colorscript.js)

`colorscript: 'auto'` next to `scenes` grades the video along its tension curve (calm cool and soft, the peak hot and
contrasty, the release warm and light; it needs `tension`), or keys
`[[time, { palette, hue, sat, light, temp, accent, grade }, ease], …]` on the video's timeline. The drawn frame is graded
(before the texture and the captions): every style, world, plane and sprite moves with it. A label the grade would drop
under 3 : 1 gets the grade held back over it and `reely check` warns. `reely colorscript` paints the strip. Fields in the
catalog ("Colour script").

### The camera's safe guard (modules/camera.js, `GUARD`)

The camera keeps the text safe by itself: a named move, the tension curve's energy and its peak (punch and sway), a
punch-in or an angle of the edit is held back so that no text mark (the title and captions excepted: they stay put)
leaves the safe zone or enters the button column. The scene's text is read with `Reel.marks` every 0.5 s (before any
camera; a box counts fully ±0.5 s around its sample, fading out by ±1 s), and per frame the guard finds how much of the
camera's departure from the authored framing those boxes allow — the peak's hand on the content gives way first, then
the move — and takes a smooth minimum (a knee of 0.25), so the camera eases to a stop 6 px inside the limit, no snap.
Before it stops a move it reframes: the same move with the picture panned (at most 12 % of the frame) just enough that
the text stays in — a push-in about another point, so a wide label low beside the button column no longer freezes a
push-in 1 % in and leaves the scene dead (`Reel.camera.core.rig(i).pan`: the pan in px). A hand on the content gives way
before any pan. A camera that never comes within the knee is exactly as written (same pixels). Not guarded: keyframes as written (only a
modifier's energy over them), a whip, `crop: true`, a 3D style, a box the authored framing already puts outside.
`Reel.camera.core.guard(T, i)` → the share kept (1: all). Fixture `tests/camera_guard.scene.js`
(`tests/browser/camera_guard.py`, `tests/unit/camera_guard.test.js`).

### Tension (modules/tension.js)

`tension: 'rise-break-release'` (also `slow-burn` `pulse` `hook-hold` `crescendo` `decay` `steady` — see "Tension arcs"
in the catalog), points `[[time, 0…1, ease], …]` in global times, or a scene's `tension: 0.8`. It drives the score's
intensity, named camera moves' energy, entrance speed (never slower), the captions' pop, the accent texture and each
cut's length (not one whose `duration` the scene writes) — and, by default, the peak's own energy and the mix: above
0.5 every 2D scene punches in on the beat and sways in the hand (whatever camera it writes; `Reel.tension.peak(T, i)`),
below it a continuous particle field thins (to 0.3 + 1.4 × tension of its particles), the music bus rides −8…+3 dB with
the curve (16 dB a unit under 0.5, 10 over it), the effects step back from the curve's own peak (`Reel.tension.top()` ≥ 0.7:
+3 dB there, 22 dB a unit under it, down to −14 — a whoosh in the calm is never louder than the climax's music; a curve
without such a peak: −8…+3 around 0.5; `Reel.tension.fxAt(T)`) — bus lanes where `mix.lanes` writes none —, a genre
score plays its notes as hard as the curve stands and marks only the cuts it calls for, and the director's stingers ring
with it (the turn's hit on the curve's peak). **The curve, followed** (batch 7: the judge's fit sat at ≈ 0.6 because every
cut was the loudest and busiest moment of its stretch): a breath between two phrases lets the music swell back only as far
as the curve has climbed toward its peak (`Reel.tension.holdAt(T)`: the whole duck held at 0.25, none at the peak), so the
gaps grow with the arc instead of pumping at every cut; named camera moves take × 0.2 + 1.6 · tension under 0.5 and × 1 +
2.4 · (tension − 0.5) over it (2.2 at the peak); a cut into the calm is
**soft** (`soft` = (0.5 − tension) / 0.15, 0…1: a push or a slide travels (1 − soft) of the way while the new picture
dissolves in, a fold or a curl fades its sheet as it goes — from 0.35 down the cut is a dissolve; a 3D style's cuts are
its own); the peak's punch (0.1) and sway (2.2 % of the width) come on as √lift. Measured on the proxy (r before → after):
battery 0.61 → 0.78, tides 0.62 → 0.76, moon 0.58 → 0.78, trees 0.67 → 0.80, volcano 0.69 → 0.80; the effects step back in
the calm (`fxAt`: from −14 dB) and the loudness range grew 0.6–1.7 LU (`docs/quality/batch7-g3/`). **At the peak** of a narrated, breathing mix the words keep
their margin and the music grows where no one speaks (audio.js `PEAK`): the broadband duck is as it was (a third shallower at
the peak), but under a phrase the music's voice band — two broad bells at 650 Hz and 2.5 kHz on the music, its reverb and
the bed — is carved by what the curve's lane lifted the music, that third and 4 dB more × the lift (`Reel.audio.carveDb(T)`;
`duckDepth(T)` the in-band total), so the climax keeps its weight under the voice; a designed palette's 2 kHz dip deepens by
the fx lane's lift; a breath of 1 s or more between phrases comes up 1.5 dB, and the music brightens (a 3 dB shelf at
5.2 kHz) and widens (its side × 1.45; L + R unchanged) — trees went from 3.7 to 8.4 dB of voice over the rest at its peak
(`describe().peakMix`; `breathe: false`, or `breathe: { peak: false }` with the breath kept, the old duck). 0.5 changes nothing (`'steady'`); without a curve nothing is installed. The fit is a component of `reely judge`'s headline score (graded by r, weight 15). `reely tension x.scene.js`
is its diagnostic: it reads the judge's report of this build (or runs the judge) and plots the judge's own curves — the
designed one against the measured motion and loudness, the loudness of the mix less its voice stem, what the curve
shapes — so it prints the same r, the component's points, the score without it and how far it moved the headline.
`--with-voice` (the whole mix: the old measure), `--no-audio`, `--step` and `--no-judge` measure on the full-size page
instead, a diagnostic r of their own beside the judge's component.
**The breath** (a narrated video with a curve; `tests/breath.scene.js`): the voice holds a mix's short-term loudness
still, so the whole mix rides the curve on the master bus too — −5 dB in the calm, +2.5 dB at the peak
(`Reel.tension.breath`; the voice moves with the rest, so it keeps its place over the music) — and the music and the beds
stop for a beat before the cut into the scene where the curve peaks (after the last word before it; a declared silence the
judge and `reely qa` read as on purpose; the tension fit reads through it). A short-term range of 2.5–3 LU opens to 4–6.
A written master lane wins; `mix: { breathe: { add: ['master'] } }` (or `true`: every bus) adds the curve's lane to the
written one, `{ depth: 0…2, drop: 'beat' | 'half' | seconds | false, peak: false }` tunes it, `breathe: false` keeps the mix as written
(no curve lanes). `reely perfect` writes `breathe: { add: [bus] }` where the judge's lane fix lands on a bus the video
writes itself. `Reel.audio.describe().breath` says what was laid. A video without a curve sounds as before.

### Reactive (modules/reactive.js, tools/analyze.py)

`reely analyze videos/x.scene.js` bounces the mix and the stems once and writes `x.audio.json` (`reely-audio/1`: per
frame level, bass, mid, high, onset, waveform); name it with `//@analysis x.audio.json`. Its `audioSignature` hashes the
composed soundtrack, the narration audio and the music file: change the sound, the timing or a cut that adds a whoosh and the build
refuses it (`//@analysis: x.audio.json was measured on another soundtrack … run \`reely analyze …\``) — analyse again.

```js
react: { camera: { shake: 'bass', amount: 0.4 },   // 0…2, a seeded shake on the feature (level bass mid high onset; bus: mix music fx voice bed)
         block: { scale: 'onset', amount: 0.05 },  // 0…0.5, every block grows about its box
         world: { freeze: 'silence', threshold: -45, min: 0.25 } }   // the whole frame holds while the mix is silent
```

next to `scenes` or on a scene (a part it names replaces the video's whole part: `block: { scale: 'onset', amount: 0 }` turns
it off there). A reader without the analysis fails the build with the command.

### Particles, liquid and light (modules/fx.js)

```js
block: { type: 'particles', kind: 'confetti', burst: '@won', origin: [540, 1240] }       // or emit: 'fountain' | 'attract' …
particles: [{ kind: 'snow' }, { kind: 'leaves', layer: 'front', from: '@leaves' }]         // a scene's layers (or the video's)
block: { type: 'liquid', container: 'beaker', level: 0.72, fillAt: '@pour', pour: true, bubbles: 22, value: { to: 250, suffix: ' ml' } }
block: { type: 'figure', object: 'bulb', shine: '@new', flare: '@idea' }                  // on any block
shine: { on: 'title', at: '@million' },  flare: { at: '@merge', on: 'figure' }             // scene keys
```

**Particles**: twelve kinds (catalog: "Particle kinds") from nine emitters ("Emitters"). Each particle is a hash of
(seed, index): a frame computes only the particles alive now, each in closed form (ballistic under gravity with linear
drag toward a wind, a seeded turbulence and sway) — no state, any frame alone, the same pixels every time. A continuous
field has `count` alive at once (prewarmed: full on its first frame); a `burst` throws `count` at once on a word. Under
`//@loop on` the rate is rounded to a whole number per period (the scene's; the video's for a video-level layer) and the
properties repeat with it, so the field closes. A block draws in its box among the blocks and reports a `particles` mark;
a scene's `particles` (scene-local times) or a video's (global times, `from` / `to`) is a layer: `back` (behind the
blocks), `front`, `hud`. A track can carry one (`block: { type: 'particles', … }`). Drawing is batched (confetti, sparks,
rain: a handful of paths) or sprites (`Reel.sprite`). **Liquid**: a container fills to `level` over `fill` s (or
`levels` keyframes, or `follow: n` a counter block) with a surface of damped standing waves excited where the level
starts and stops and where drops land; `pour`, `drops`, `bubbles`, `blobs` (metaballs traced into crisp contours: a lava
lamp, `mode: 'merge'`), a `value` readout that counts beside the level. **Shine**: the block (or the title) is drawn
again into a scratch buffer and a specular band is added only where it has paint; **flare**: a bloom, rays, an
anamorphic streak and ghosts. Fixture `tests/fx.scene.js`, unit tests `tests/unit/fx.test.js`. Cost at 1080×1920
(Chromium software canvas, median of 24 frames): see the README's "Particles, liquid and light".

### Captions (engine.js drawCaptions / drawBigCaption, modules/graphics.js)

```js
captionStyle: 'phrase',                                        // next to scenes: 'chip' (the default) · 'word' · 'phrase'
captionStyle: { mode: 'word', upper: true, mark: 'box' },      // or an object: the keys are in the catalog ("Big captions")
```

**The chip** (the default): a few words in the style's chip, the word being said on a highlight pill. Every word on screen
reads at 4.5 : 1 or better (`Reel.type.captionColors`, judged against the translucent chip over a white and over a black
picture): a word not yet said is dimmed toward the chip's own colour — never by alpha —, the pill is opaque from its first
frame, and a pill too close to its text is moved off it just far enough. The chip is never a ghost (a plate whose words
cannot be read): it is drawn at full opacity or not at all and moves by its scale alone — it pops in with its words,
leaves 0.16 s after its phrase by shrinking away in 0.1 s (`tail`), and when the next phrase comes within 0.6 s of that it
holds its words until then; a phrase change is a swap: the chip stays, eases to the new words' size in 0.14 s and the new
words, whole from the first frame, fit inside it while it grows. A plated big caption (`plate: true`) does the same. **Big captions** (no chip, a dark outline): `'word'` — one word at a time — and `'phrase'` —
two or three words (at most `maxWords` 3 and `maxChars` 16, never across a comma, a sentence end or a pause of 0.4 s, no
word left alone that the group before could share), the word being said in the highlight and `scale` (1.12) larger. A
*starred* word carries a `mark`: `'underline'` (default: a stroke drawn under it as it is said), `'box'` (a plate in the
highlight, the word in ink) or `'none'`. A style sets its own big captions in `captionStyle.word` (`{ upper, outline,
weight, font, mark, highlight }`: swiss, pixel, halftone, noir, thermal and dotmatrix in capitals, swiss and isometric a
box); the video's keys win. Fixtures: `tests/captions.scene.js`, `tests/captions_phrase.scene.js`,
`tests/captions_plate.scene.js` (`tests/browser/captions.py` measures the colours on the frames of every 2D style,
`tests/browser/captions_ghost.py` sweeps every phrase change and exit for a ghost; `tests/unit/captions.test.js`).

### Density and ambient life (modules/ambient.js, tools/density.py)

A block scene in a 2D style is dense and alive without being asked. **Size**: a lone `figure` is 560 px (two thirds of
the stage's width) unless `size` says otherwise, a `liquid` container is as tall as its box allows (as before), a `zoom`'s
lens tucks under its source's corner (≈ 60 % of the stage). **The backdrop keeps out**: `Reel.blocks.keepout(S)` is the
union of the scene's block boxes (null without blocks); a style's hero-sized backdrop pieces stay out of it — papercut's
disc peeks in at a top corner and its clouds cross the strip above the title, isometric's sky cubes stand beside the
stage (a scene without blocks keeps the historic sky). **Ambient life** (`ambient` next to `scenes` or on a scene;
`false`: none; `true`: with the particles; `{ particles: false | true | { …a particles spec… }, idle: 0…2, settle: false }`):
by default a hero picture that ENTERS its scene (a figure's, a comparison's two, a counter's icon; 120 px or more) bobs
≤ 1 % of its size and breathes ≤ 0.5 % once settled, on periods that close over the video (a loop's seam stays shut),
and rocks once (≤ 2°, 1.2 s) as it lands — only under classic motion or a signature that overshoots; a picture there from
the first frame (`enter: 'none'`, `at` ≤ 0) holds still for the scene's first 2.5 s (frame 0 is the picture), then its
breath and bob ease in over 1 s (`Reel.ambient.WAKE`; it never rocks, and stays still in a scene with `punch` or
`coverage`: a jump cut is judged on still content). Asked for (`ambient: true` or
`{ particles }`): a few particles in the style's idiom behind the blocks over the whole frame (papercut and origami: paper
snippets; most styles: motes in the palette and the ink; none where the scene or the video has a back `particles` layer
of its own) — opt-in, since a field over the frame changes most of its rows for the recorder's delta path. A style sets its own with `ambient: { … } | false` on the style object;
`Reel.ambient.STYLES` is the table for the rest (pixel, dotmatrix, thermal and the 3D styles: none; noir, swiss,
blueprint, woodcut: the breath only). Never in a scene without blocks: a hand-drawn video renders as before.
`reely check` warns (never fails) on a **sparse** scene — its figures and labels, on its fullest sampled frame, cover
under 22 % of the blocks' place — and a **dead** one — every sampled run under 0.15 levels a frame for over 2 s, the
texture held still — each with its fix; `layout.latest.json` has them under `density`. Fixture: `tests/ambient.scene.js`
(`tests/browser/ambient.py`, `tests/unit/ambient.test.js`, `tests/unit/density_test.py`).

### The isometric world and accents (styles/isometric.js, modules/accents.js)

**`//@style isometric` is a diorama.** A library object named in a block stands ON the platform: `house` `tree` `mountain`
`drop` `ice` `phone` `bulb` `globe` are built as three-tone solids on a plot, `sun` and `cloud` float over a cast shadow;
any other object large enough (≥ 200 px) stands as a flat cut-out on a plinth with a contact shadow (`S.paint.object`: a
style's own way to draw a library object — other styles have none and draw as before). The platform is a seeded plate per
scene: its ground comes from the mood (`day` `warm` → meadow, `cool` → water, `night` `vivid` → city, `soft` → lab;
one scene in five takes the mood's second ground; `bg: { mood: 'vivid', ground: 'water' }` names it), with terraces and
props (trees, buildings, lamps, tanks, buoys) only where the scene's blocks leave room (`Reel.marks` at the scene's end);
water shimmers slowly, a city's windows blink. Blocks are native: a graph's bars are columns, a flow's nodes tiles joined
by stepping stones, a timeline a road with stops. Under a camera the sky, the platform (depth 1) and the near scenery
(depth 1.35) move apart; a scene opens with a ripple of light across the tiles. The plate is a sprite: a frame costs what
the blocks cost. Fixture: `tests/isoworld.scene.js`.

**Accents** (`modules/accents.js`): a `ribbon` block (a band of light drawn along a path: `from` `to` `via` `bend`, a
`head`, `flow`), a `mosaic` block (an object, a number or a `draw` revealed tile by tile: `order: 'diagonal' | 'center' |
'rows' | 'columns' | 'random'`), a scene's or the video's `mesh: 'auto' | { colors, speed, opacity, points, seed }` (a
slow gradient-mesh ground under the scene, its orbits closed over a `//@loop on` video) and a scene's `spotlight: '@word'
| { at, on, to, toAt, radius, dim, dur, hold, color, soft }` (the frame dims and a soft light sweeps onto a mark, then on
to a second). All pure functions of t; a video without them renders as before. Fixture: `tests/accents.scene.js`,
`tests/unit/accents.test.js`.

**Effect defaults** (a look change): `smoke` billows — layered puffs lit from one side, curling, growing and thinning (a
hard-edged puff in the flat-colour styles: flat, papercut, origami, swiss, isometric, halftone, woodcut, retro, pixel, dotmatrix, thermal); a `liquid` without `color` is water (the palette's blue
when it has one, else a water blue) in any palette; the `fold` cut's sheet shows the outgoing picture through its back,
bowed and shaded; the `flash` cut peaks without a flat white frame.

### Kinetic type and acting (modules/kinetic.js)

```js
{ say: 'Ice is just *solid water*. So why does it float?', kinetic: 'slam' }            // or block: { type: 'kinetic', style: 'slam' }
{ say: '…', kinetic: { style: 'wave', emphasis: ['@float'], beat: 'beat', from: '@why' } }
actor: { act: 'auto', x: 220, y: 1390, scale: 0.6 }                                       // poses from the say; lips: true by default
```

**Kinetic type** sets the scene's `say` as type, each word landing 0.05 s before it is spoken (the narration manifest's
timings: a kinetic scene needs `say` and `//@narration`, `--estimate` is enough). Styles `pop slam type wave stack split`
(catalog: "Kinetic type"). Keys: `emphasis` (anchors; *starred* say words count too: 1.3× and the accent colour), `stress`
(default true: with recorded audio the loudest words are set heavier), `beat: true | 'beat' | 'half' | 'bar'` (a word
snaps to a grid line inside it, at most 0.1 s late; needs a beat grid), `from` / `to` (which words), `size` (40–300, the
largest type), `color`, `accent`, `captions`, and the shared `slot` `box` `title` `pulse`. `at` `land` `enter` `stagger`
fail the build: the words time it. The fitter shrinks the type from 150 px to 56 px until the words fit. **A poster**:
every line is set to fill the stage's width (a short line up to 1.7× the base: `Reel.kinetic.FILL`), the small function
words (`the of and to is` …: `SMALLS`) at 0.72×, an emphasised word on a bar of the accent (the word in the ink, white or
near-black, whichever reads best on it), a stressed one over an accent rule; the lines already said stay on the page
while the next lands — a full page slides up to make room for the next line (0.34 s, the oldest leaving at the box's top)
instead of emptying the stage, and a sentence said stays above the one being said, 0.62× smaller (`Reel.kinetic.poster`,
`lineAt`). An explicit `size` sets every line at that size (no fill). Fixture `tests/kinetic_poster.scene.js`
(`tests/browser/kinetic_poster.py`: words on the page and their share of the stage on every frame, six kinetic styles ×
four styles). A page is never taller than its box: when an emphasised word (1.3×) joins a line after the breaker has
measured it, the lines are paged again by their true heights (a layout that fitted is left as it was), and the style's
settled motion keeps its room inside the box (`Reel.kinetic.envelope`: the wave's bob, a slam's jolt); a slam starts from
at most the size that keeps the word inside the frame. Fixture `tests/kinetic_fit.scene.js` (`tests/browser/kinetic_fit.py`:
six styles of type × every 2D style's fonts × the three aspects). A scene with kinetic type shows no caption chip unless a block says `captions: true` (narration, ducking
and anchors are unchanged). `reely narrate` does not speak the stars. **Acting**: `actor: { act: 'auto' }` builds the pose
track from the say by `Reel.kinetic.ACT` (catalog: "Acting rules"; new poses `count1 count2 count3`); a written `pose` wins.
**Lip-sync**: `lips` (default true with `act: 'auto'`) opens the mouth by the voice's level and spectral centroid (build.py
embeds `window.__VOICE__` from the narration audio), or by the letters without audio (catalog: "Lip-sync visemes");
realistic and three3d have no mouth.

### Foley and spatial sound (modules/foley.js)

```js
foley: 'auto',                                                     // next to scenes: density 0.6, the style's palette, gain 1
foley: { density: 0.8, palette: 'paper', gain: 1.2 },              // palette: soft paper glass wood digital
sfx: [{ at: '3:@moon', fx: 'pop', source: 'moon' }],               // source: a track id or { x, y, depth } in frame px
mix: { spatial: false },                                           // no panning at all
```

`foley` listens to the picture — the layout marks, the camera, the tracks, the cuts, the world changes — and places
synthesised taps, knocks, ticks, swishes, thumps and a moving track's air at their exact times on the **fx** bus (in
`--stems` it is in `<name>.fx.wav`). `density` keeps an event whose priority is ≥ 1 − density (0.3: whips, cuts, shakes and
entrances; 1: every label landing); a block there on its first frame is silent; a sound within ± 0.1 s of another effect is
dropped. With foley the director's automatic accents are off; the style's cut and title sounds and moving cuts' whooshes
stay. **Spatial**: on with foley, with `mix: { spatial: true }` or with any `source` (on `sfx`, `sound.cues`, `sound.beds`):
pan = (x − 540) / 540 × 0.8 at the cause's screen x through the camera (automated for a moving source), depth < 1 quieter
and duller, the camera's zoom ± 4 dB; an sfx without `pan` takes the pan of the nearest heard event within 0.15 s. The voice
is never panned. `Reel.audio.describe().foley`, `Reel.foley.last` show what was heard.

### Designed effects (modules/sfx.js, tools/sfx.py)

```js
//@sfx punchy                                  // punchy | organic | digital | cinematic — or subtle | classic | off as before
sfx: [{ at: '3:@pour', fx: 'pour', gain: 0.8 }, { at: '5:@won', fx: 'chimeUp', pitch: 2, variation: 3 }],   // a library name is an fx like any other
```

**The library**: 72 sounds in ten families (catalog: "The effects library"; `reely sfx list`), each synthesised by
`Reel.sfx.make(name, { pitch, variation, tune })` from `Reel.synth` — no sample file, the same bytes in node and in every
browser. A sound's length (`Reel.sfx.dur`) and the moment it is about (`sync`: 0 for a hit, a riser's end, a whoosh's
peak) are known before it is made; every one is stereo, mono-compatible, soft-clipped under −1 dBFS. A tuned one (♪) takes
its notes from `//@music key=` and the mood's scale, and `pitch` moves it by chord tones and octaves, never between the
notes; `variation` is a seed (other grains, a detune of a few cents) that `audio.js` deals round-robin (0…4) to a sound
that repeats. The names work in `sfx`, a track's `sfx` and `sound.cues`.
**One rule**: the library scores a video only when `//@sfx` is `punchy`, `organic`, `digital` or `cinematic`. No
`//@sfx`, `subtle`, `classic` and `off` compose exactly what they did before (`tests/unit/sfx.test.js` compares every
event against an engine without the module). An unknown name fails the build with a did-you-mean.
**What a designed palette scores** (`Reel.sfx.score`, read from the scene file's data, so the build's probe and the page
agree): every cut by its transition type (a fold folds paper, a liquid wipe splashes — catalog: "A cut's own sound"), a
title that enters, a block's landing, its timed items (each a step higher), a badge, a zoom's lens, a counter's count-up
(ticks that accelerate and rise a fifth, then a landing chime in the key; no entrance thump on a counter or a liquid),
a liquid's pour, drops and fizz, a particles burst, a fold block, a pin, shine and flare, a kinetic scene's *starred*
words, and a riser that ends on the director's turn with an impact on it. The style's family picks the material where
the picture has one (catalog: "The material of a style"). A sound starts `sync` early; one within 60 ms of a half-beat
line of the score is moved onto it; of two within 0.1 s the more important stays (a counter's ticks aside), and one
within 0.1 s of a sound the file writes itself is left out; a sound whose moment falls on a spoken word (or within
0.45 s before one: reely qa hears the voice in 0.4 s windows; a long sound while 60 % of its length, up to 1.2 s, rings) plays 6 dB lower, a loud one (a thud, a boom: over −14 dB) lower again by its excess (a riser when its last 0.8 s run over speech). The style's own cut and title sounds and the director's
seeded accents are off under a designed palette. Not read: a block's default stagger (only items with their own `at` /
`land` sound) and the motion signature's tempo.
**The classic effects under a word** (no palette, or `subtle`): an automatic effect (the style's cut and title sounds,
the director's accents; a written `sfx` or `sound` cue stays as its author placed it) that sounds on a spoken word (from 0.1 s
before its moment to 0.8 s after) has the fx bus 8 dB lower for exactly that word, ± 0.12 s (the margin `reely qa` judges a word with; spans 0.25 s
apart are one), deeper at a breathing peak by what the curve's fx lane lifted the bus (`FX_UNDER`; the events are
untouched, every other moment sounds as before; `mix: { fxUnder: 0 }` keeps them as written, `fxUnder: 6` another step);
`describe().fxUnder` lists the spans. Fixture `tests/peakmix.scene.js` (`tests/browser/peakmix.py`, `tests/unit/peakmix.test.js`).
**The mix** under a designed palette: the fx bus dips 4 dB around 2 kHz (Q 0.7) while a word is spoken, on top of the
duck, and runs through a glue compressor (−22 dB, 2.5 : 1). `Reel.audio.describe().sfx` → `{ palette, events: [{ t, hit,
fx, slot, gain, pitch }] }`. `Reel.synth`'s blocks: `tone` (sine triangle square saw pulse, a pitch contour), `fm`,
`pluck` (Karplus-Strong, tuned to a cent), `modal` (`material: glass | wood | metal | ceramic` or `modes`), `granular`,
`sweep` (noise through a moving resonant filter); `contour([[t, v, 'lin' | 'exp' | 'hold' | power], …])`, `plate`,
`width` (L + R is exactly twice the input), `softclip`, `passby` (doppler), `varispeed`, `reverse`, `fit`, `amp`, `pan`.
`reely sfx sheet` writes every sound in a row as `out/sfx/sheet.wav`, its spectrogram and the measurements (peak, RMS,
attack, centroid, the share a phone speaker plays, a tuned sound's note and cents off). Fixtures: `tests/sfx.scene.js`
(`tests/browser/sfx.py`: the stems bounced, every sound heard where it was placed), `tests/sfx_bad.scene.js`.

### Voicescore (modules/voicescore.js, tools/groove.py)

```js
voicescore: { follow: true, groove: 'half', space: 0.7, fill: true, harmony: true },   // next to scenes
```

`follow: true` makes the generative score listen to the narration (the duck stays): under each phrase (words ≤ 0.15 s
apart) the pad's upper voices fall to 1 − `space` and the arpeggio stops; every pause of 0.3 s or more gets a 1–4 note
pickup (`fill`) rising into the next phrase's chord; a sentence end whose voice rises ≥ 1.5 semitones turns its chord
`sus`, a fall brings it to the tonic (`harmony`, on the first beat after the last word, or the next bar line). The pitch
comes from the narration audio (`tools/_voice.pitch_track`, embedded only when the file uses `voicescore`); without audio
the punctuation decides (`?` rises). Needs `//@narration` and the generative score (`//@music file=` fails the build).
`groove: 'beat' | 'half'` is what `reely narrate --groove` uses: each phrase moves inside its silence (never closer than
0.08 s to the one before) and stretches ≤ ± 6 % (WSOLA, pitch kept) so the most stressed onsets land within 40 ms of a
grid line; with `--audio … --words …` phrases only move (`--stretch` adds the stretch); not with `--estimate`. The manifest
gets a `groove` record (`unit source tempo lock: off stretch before after`); the score then plays its tempo as written
(`lock=on` fails) and the build refuses the manifest when the tempo or track moves. Grooving runs before `--grid`.
`Reel.voicescore`, `Reel.audio.session.voiceplan` → `{ phrases, turns, inside(t, pad) }`.

### Music with a form, and the voice (modules/musicform.js, modules/mic.js)

```js
music: { form: 'auto' },                                              // next to scenes: intro · build · drop on the tension peak · landing
music: { form: { sections: [['@start', 'intro'], ['3:0', 'build'], ['5:@now', 'drop'], ['7:0', 'landing']], silence: 'beat', hush: 'music' } },
// on a scene: form: 'drop'  ·  form: { section: 'drop', at: '@everything' }  ·  mic: 'auto' | { proximity: 0…1, place: 'auto' | −1…1 }  ·  voiceColor: 'inside' | 'tape'
```

**Form** (the generative score only; `//@music file=` fails the build). `'auto'` takes the drop from the tension curve's
peak (the bar line nearest it; without a curve, the director's most intense scene), a 2–4-bar build on the climb before
it, a drop of 2–4 bars, an intro before and a landing after; it needs 4 bars. Written rows `[[time, section], …]` (or
`sections:` inside an object) snap to the nearest bar line, in time order, one per bar. A scene's own `form` replaces
the video's sections inside that scene; one that pins the drop of an `'auto'` form moves the whole form with it. What
each section plays and the keys (`silence` · `hush` · `riser` · `impact`) are in the catalog ("Music form", "Form
keys"); a section's own intensity replaces the arc's and the filter follows the video's brightest mood, so a darker
scene never dims a drop. The silence before a drop (default one beat; `hush: 'all'` mutes the whole mix and is refused
when it cuts a word) is in `Reel.audio.session.mutes` with `form: true`: `reely judge` counts it as declared, never
dead air or a loudness hole. On the generative score `'@drop'` and `'@section:build'` read the form (a tension curve
timed on `'@drop'` with `form: 'auto'` is refused: the curve would be timed on itself). `Reel.musicform.plan / at /
auto`, `Reel.audio.describe().form` (`source sections silences drops`).
**The voice**: the narration take is processed per scene in pure JS before it plays (`Reel.mic.process`, crossfaded
40 ms at the scene's edges, untouched outside the scenes it names). `proximity` (`'auto'`: a realistic shot that frames a
person's face — `close macro portrait headshot` — gets +5 dB of low shelf at 200 Hz; 0…1 as written); `place`
(`'auto'`: the speaker — the subject with `lips: true` — panned where it stands, on a realistic shot of two or more, or
on any shot / a 2D actor's x when the scene's own `mic` asks; at most ±0.45, equal power, a profile keeps little; a
video-level `mic: 'auto'` alone never pans a single speaker); `voiceColor: 'inside'` (low shelf, softened highs, a
0.3 s room — stereo) and `'tape'` (300 Hz – 3.4 kHz, wow and flutter, a soft saturation), each at the take's loudness.
Nothing rises above the take's peak (a pan's louder side: −1 dBFS or the take's own peak). Needs `//@narration`.
`Reel.audio.describe().mic` says what each scene got. A video without `form`, `mic` and `voiceColor` composes and
plays exactly as before. Fixture: `tests/musicform.scene.js` (`tests/browser/musicform.py`, `tests/unit/musicform.test.js`,
`tests/unit/mic.test.js`).

### Style genomes (tools/genome.py, styles/_genome.js)

`//@style genome:zuba` paints the video with a style written as data: `styles/genomes/<name>.json` (`reely-genome/1`:
palette with explicit colours, fonts, brush, shape, a background per mood, texture, motion signature, decoration,
transition, title, character body, sound palette, and an optional `flair`: `shade` none | hatch | dots | split inside the
shapes, `ground` none | rays | arcs | blobs | stripes at `groundAlpha` 0.08–0.35, `title` plain | block | underline — a
genome without it paints as before; `invent` draws one from a stream of its own, `breed` passes a parent's on), drawn by the generic `styles/_genome.js` through the same style
interface, so every engine feature works on it. `reely style invent --seed N [--name x]` makes one at random;
`breed a b [--seed N]` crosses two genomes or hand-written 2D styles (read as approximations: `show flat`);
`sheet <name>` → `out/genome-<name>.png` (also `styles.py --styles genome:<name>`); `show`, `list`, `check` (exit 1 on a
bad one). Every write and every build checks the contrast bounds: on each of the six moods the text colour reaches
4.5 : 1 against both ends of the background, the accent 3 : 1 on every light mood (invent and breed repair a palette
deterministically). A missing or invalid genome fails the build with one line (`//@style genome:x: no
styles/genomes/x.json (have: …)`). Hand-written styles are untouched. Fixtures: `tests/genome*.scene.js`.

### Layout variety (tools/relayout.py)

**Compositions** (`compose:` on a block that has the whole stage — not with `slot` or `box`): the same parts on another
grid, laid out across the stage and the safe margins beside it, the hero at least as large as the default layout gives it:

```js
block: { type: 'figure', object: 'tree', label: 'a hundred metres tall', compose: 'hero-left' }   // 'hero-right' · 'thirds'
block: { type: 'counter', to: 384000, unit: 'kilometres away', object: 'moon', compose: 'number' } // 'hero-left' (needs object)
compose: 'diagonal' (comparison) · 'stairs' (flow, down) · 'zigzag' (timeline, down) · 'rows' (graph, bars, 2–6) · 'mirror' (zoom)
```

A label never enters the button column (it is set narrower once it reaches the column's top); a figure may stand there,
as anywhere in the safe zone. In a framed style (woodcut's print, blueprint's ruler, halftone's panel, the stained glass's
lead) a composition keeps 16 px inside the border, and the camera's safe guard holds its parts there through a move.
The ledger records a composed block by its name (`figure:hero-left`). What each does is in
the catalog (each block's `compose`); `Reel.blocks.compositions()`, `Reel.blocks.compose(type, { name: { about, check,
draw } })` adds one. Fixture `tests/compose.scene.js` (every composition, long labels); `tests/unit/compose.test.js`,
`tests/browser/compose.py` (neon, woodcut, glossy: no layout error, the hero kept).

`reely fingerprint x.scene.js --propose` gives every scene ≥ 80 % like a delivered one (or equal) another composition,
never another content: first the block's compositions (`compose:` — those its keys allow), then two blocks swapping slots
or turning from a stack into a row, or a counter's icon as a figure above it (`blocks: [figure top, counter bottom]`), then
a box lower or higher, a box pushed to a side last. Each candidate is built (beside the file, hidden, then removed) and
measured as the fingerprint measures, with the layout QA and the scene's hero (its largest figure or label once settled);
the proposal is, in that order, the least like any delivered scene, under 80 %, with no layout error and the hero at
97 % of its size or more (a rank is measured only when no better rank has one), printed as a diff. `--fix` writes it;
`reely perfect` lists it for a person (`--no-layout`). `reely concepts --scaffold` and `reely new` deal each scene an
arrangement from `relayout.ARRANGEMENTS` (the compositions among them) by its role, the ones the ledger used least
first, never twice in a row.
Tests: `tests/unit/relayout_test.py`, `tests/browser/relayout.py`. Measured on battery, tides, moon and trees (`--fix` on copies, batch 7):
the scenes ≥ 80 % like a delivered one 32 of 40 → 9, the mean closest likeness 86 % → 73 %, the worst 99 % → 92 %; 23 scenes
re-laid, 21 by a composition and 2 by the cutaway's mirror, each hero 100–119 % of its size; battery and tides re-laid judge 97 as before (proxy). Left for a person: a liquid,
three zooms whose mirror stays at 82–88 % (a zoom is nearly symmetric), a graph whose rows read like another video's rows,
two scenes whose blocks have no composition and two with no block.

### Variety (tools/stylediff.py)

`reely style distance` draws the same reference scene, `tests/variety.scene.js` (four scenes: a title, a figure, a chart,
a comparison, a flow, the actor, the captions — all there from each scene's first frame), in every 2D style and genome at
the proxy's 540 × 960, one contact frame per scene, and measures a perceptual signature on the pixels: **colour** (eight
dominant OKLab colours by k-means, compared by a debiased optimal-transport cost; lightness and chroma spread, dark / light
/ saturated shares, a chroma-weighted hue histogram), **texture** (soft and hard edge density, the gradient-orientation
histogram, the high-frequency share, the grain of flat areas), **shape** (stroke — what a 5 × 5 median removes — against
fill, roundness, axis-aligned edges, dark outlines), **layout** (the mass on a 4 × 6 grid) and **type** (the title band's
ink, polarity, stroke width, chroma). Each group is divided by its median between the hand-written styles (`NORM`;
`--calibrate`) and weighted (`WEIGHTS`): 0 is the same pixels, ≈ 1 two ordinary different styles. It prints the closest
pairs and writes `out/variety/variety.latest.json` (`reely-variety/1`) and `variety.latest.png` (every style's four frames,
the matrix as a heatmap, the closest pairs side by side). `--check` exits 1 on two styles under `BAR` (0.32) or a probe
the bar does not catch (`PROBES`: flat with one palette slot repainted — `label%slot=#hex` patches the style's palette in the
page — origami in candy with its accent changed, origami in candy against its own colours). A signature comes from
`tests/variety.signatures.json` while its key (the style's file or genome, the fixture, the palette) is unchanged, else it is
drawn (≈ 6 s) — so a new style file is in the check by itself; `--update` measures everything again and rewrites the cache
(do it when a style's look changes through the engine, which the key does not see). `--palettes`: the palette axis
(origami in every palette, colour distance; a pair under 0.3 is a warning) and every style in `//@palette electric` — a
style whose pixels do not change ignores `//@palette`. Measured: the closest pairs are papercut · glossy 0.38
and flat · glass 0.39; a new style stands ≥ 0.6 from every other (lineart 0.66 from genome:thermal); every 2D style
honours `//@palette`; ocean · arctic are 0.36 apart, the nearest palettes desert · vintage 0.28 (a warning, and a real
likeness — a cream paper, a rust accent, mustard and sage in both — that stays: an existing palette's colours never change). `reely style library` writes `docs/styles-library.md` + `docs/img/styles-library.webp` (each style's look, ground,
colour, swatches, texture, type, motion signature, nearest look, best-for topics). `reely style differ [--last 3]` ranks the
styles and palettes by their distance to the last delivered videos in `videos/.ledger.json` (cached signatures, nothing
drawn); `reely concepts` leans its choice of style toward one that looks unlike them (`LOOK`, a tie-breaker, not scored).
Tests: `tests/unit/stylediff_test.py` (the maths on synthetic pictures), `tests/browser/variety.py` (the check in selftest).

### Eyetrace (tools/eyetrace.py)

`reely eyetrace x.scene.js` predicts where the viewer looks (numpy, deterministic, a 24-px grid): every layout mark is a
blob weighted by kind (figure 1, label 0.75, title 0.7, the actor's face 0.8, captions 0.3), size (√area / 300, 0.3…1.5),
novelty (1 + 1.5·e^(−age/0.8) + speed / 800; a label or title read after 1.5 s × 0.55) and the image's contrast in its box,
plus 0.35 × the image's colour and luminance saliency, under a centre bias about (540, 935). The gaze is the strongest
peak's centroid, saccade-limited (600 px per 150 ms unless something new appears where it lands). Flagged: a **cut**
whose jump — A's last-frame gaze to B's attention peak in its first 2 s — is over `--jump` (0.45) of the 2203-px diagonal
(exempt: a `match` or `morph` cut, scene B's `camera: 'whip'` / `{ move: 'whip' }` / `'continue'`), with suggestions (a
slot toward the eye, a match cut 'figure' → 'figure', `camera: 'continue'`); a scene that **never settles** (`--peaks` 3
or more peaks ≥ 65 % of the strongest, 240 px apart, captions left out, for over `--seconds` 1.5 s). `--fps` (default 8)
samples; each scene's last frame always. Writes `out/<name>/eyetrace.latest.png` (a row per scene: four frames with the
gaze path, a red arrow on a flagged cut, a heat tile, the peak strip) and `eyetrace.latest.json` (`reely-eyetrace/1`);
exit 0 / 1 / 2 (clean / findings / cannot run). `reely judge` runs it as `eyetrace` (`tools/eyetrace.measure(player, fps,
jump)`). Fixtures: `tests/eyetrace_jump.scene.js`, `tests/eyetrace_fixed.scene.js`.

### Frame fill (tools/framefill.py)

`reely framefill x.scene.js [more …] [--showreel] [--per-scene] [--frames DIR]` measures how a video uses its frame: every
scene at 55 % and 85 % of its length, its fuller frame, in the band between the title zone's foot and the caption chip's
top (y 500 … 1410 at 9:16, across the safe zone). `span` — the share of the band's height its content (figures, labels,
the actor; never the title, captions, hud tracks or particles) lies on; `cover` — the share of its area; `centre` /
`hcentre` — the content's centre of mass (0.5 is the middle); `ink` / `low` — the share of the band's 24-px cells (of its
lower half) whose rendered pixels carry picture, so a style's world that ends half way down counts. `fill` grades them
(0.3 span, 0.2 cover, 0.15 each balance, 0.2 low) → `out/<name>/fill.latest.json`. `reely judge` grades the video's fill
as the `fill` measure (not required, weight 5: no credit at 0.5, all of it from 0.9, passes at 0.8; a realistic video is
left out); its fix names each weak scene's weakest part. Measured over the showreel and the batch-3 videos before and
after the composition pass: `docs/quality/batch4-fill/`. Fixture: `tests/fill.scene.js` (`tests/browser/framefill.py`),
`tests/unit/framefill_test.py`.

### Variants and poster (tools/variants.py, tools/poster.py)

`reely variants x.scene.js [--n 6] [--axes style,palette,hook,pace,music,tension] [--seed N]` writes
`out/<name>/variants/<name>.vK.scene.js`, each built to `out/<name>.vK/`, and `out/<name>/variants.latest.json`
(`reely-variants/1`). Same file, `--n`, `--axes`, `--seed` → the same variants: each axis alone first (seeded order),
then pairs; duplicates are skipped (`! only K different variant(s) …`). `style` / `palette` / `music` (mood and tempo; not
with `file=` or a `--grid` manifest) edit the `//@` lines; `hook` (scene 1's title as a question or a number, everything
there at 0, `intro: false`, a `settle` camera when none is set), `pace` (every scene `tight`, narrated again beside the
variant with the manifest's voice) and `tension` (another arc) are a prelude around `Reel.video` — delete it and the file
is the original. A realistic video's hook also opens closer: scene 1's shot one size nearer (a person's close-up → the
headshot) on a push-in, and its `closer` form keeps the title. Meta paths are rebased onto the original's files. A variant that does not build tries the axis's next
choice (3 tries). `--judge` renders and judges every variant and the original (v0) → a ranked table (score, bar, hook,
motion, cost, axes); `--pick K | best` copies one over the original, backing up the scene file, manifest and audio in
`out/<name>/variants/backup/` (put back if it does not build).
`reely poster x.scene.js [--at 3:@word] [--per-scene 5]` scores frames at 35/50/65/80/95 % of every scene (title 30,
largest figure or actor 30, contrast 30, no caption chip 10; a cut in flight or a flat frame 0; ties → earlier) →
`out/<name>/poster.png` (1080×1920), `thumb.png` (540×960, cropped on the figure under the title strip) and
`poster.latest.json`. `reely encode … --poster [PNG]` puts it on the delivery file as cover art. An mp4 holds either the
cover art (iTunes metadata) or the director's script (an mdta key), never both — ffmpeg writes one or the other — so the
master keeps its script (`reely reverse` reads it) and `reely render … --poster` attaches a cover only to a master
recorded with `--no-script` (otherwise a `!` line says where the cover goes). **The poster on every delivery**: the
delivery file is not the master, so `reely encode` puts the cover on it by default — `out/<name>/poster.png` when it is
there and no older than the master, else `reely poster` chooses the frame now (an mp4 given without its scene file and
without a poster beside it goes out bare, with a note); `--poster PNG` names another, `--no-poster` carries the script
instead. `encode.latest.json` says which (`poster`). The `time` axis of `reely variants` (a realistic video only) lights
every shot at another time of day — `dawn` `day` `golden` `night`, never the one the video mostly uses — through the
prelude (a sentence shot is read into its object form, `Reel.real.parse`, and its `light` set).

## Delivery and growth

### Series (tools/series.py, modules/series.js)

A series is a run of videos that share a look, a cast, a set and an opening. Its bible is `series/<name>.json`
(`reely-series/1`; `reely series new kitchen --title "Kitchen Science" --style flat --palette citrus --music "…"`, for a
realistic one `--set room --light window --cast host=woman:tone=medium,hair=bob`):

| key | |
|---|---|
| `meta` | `//@` keys laid under the scene file's own (the file wins): `style palette bg ui fonts music deliver aspect texture motion loudness` |
| `cast` | `{ host: { object: 'woman', options: { … } } }`: a realistic shot's subject named `host` (or `{ object: 'host', at, … }`, or the word in a shot sentence) is that member, its options under the subject's own |
| `set` · `light` | a realistic shot that writes none takes these |
| `actor` | keys laid under every scene's `actor` (2D: the style's host — `x`, `scale`, `from` …) |
| `templates` | scenes by name: `{ series: 'opening' }` in a scene file is the template with the scene's own keys on top (`opening`, `closing`, any) |
| `video` | `tension` `colorscript` `foley` `captionStyle` for a video that writes none |
| `scenes` · `episodes` | an episode's scene count, and the episodes scaffolded so far (`{ n, topic, file }`) |

A scene file joins with `//@series kitchen`; `build.py` reads the bible (a missing or broken one fails the build with one
line), and `modules/series.js` lays it under `Reel.video` before anything reads the definition (`window.__SERIES__`).
`series: 'x'` without `//@series`, or a template the bible does not have, fails the build. `reely series episode kitchen
--topic "Why does bread rise?"` scaffolds `videos/kitchen-NN.scene.js` (the opening with the episode's title over it, a
scene per beat, the closing; the concept's arc and rewind moment from `reely concepts`) and records it in the bible.
Fixtures: `tests/series.scene.js`, `tests/series_bad.scene.js` (`series/kitchen.json`).

### Analytics, the topic library and the next episode (tools/analytics.py, tools/topics.py, tools/episode.py)

`reely analytics import stats.csv` reads what a platform exports — CSV long (`video,second,retention[,views]`), CSV wide
(`video,views,0,1,2,…`) or JSON (`[{ video, views, retention: [shares] }]`; percentages are read as shares) — into
`videos/.analytics.json` (`reely-analytics/1`: per video its views, its retention curve at whole seconds, the mean share
still watching, the share at 3 s and at the end, and a snapshot of the credit each bar measure earned in its last
`reely judge`). **Reweighting**: for each measure over the videos with a snapshot where it applies, r = Pearson's
correlation of its credit with the mean retention; with n ≥ 3 and a credit that varies, its weight × clamp(1 + 0.5 · r · n
/ (n + 5), 0.5, 1.5). Only the weights move (never a threshold, what is required or the score to clear); `reely judge`
prints and reports (`analytics`) what moved; `--no-analytics` judges by the bar as written, and no file changes nothing.
`reely topics [file]` ranks a library (the built-in one, or one topic a line / a JSON list / a CSV with a `topic`
column): 40 % novelty (1 − its largest word overlap with a delivered video's title or a series' episode), 30 % fit (the
best concept's), 15 % hook (a question, a number, 3–9 words), 15 % demand (the retention of analysed videos that share its
words; 0.5 without analytics); `--scaffold NAME` writes the chosen one (with `--series`: the series' next episode).
`reely episode next kitchen --questions comments.txt` clusters viewers' questions (content words, greedily by the word
most of them share), takes the representative of each (the question sharing most words with the rest), ranks them by how
many asked × novelty (one already answered — overlap ≥ 0.5 with an episode or a delivered title — is listed, never picked)
and scaffolds the first through `reely series episode`, the questions it answers in its header. All of it deterministic,
no network.

### Shards and the live editor (tools/shard.py, tools/cache.py, tools/_devedit.py, tools/_scenesrc.py)

**Shards** — one record over several machines, each a copy of the repository (same revision, same ffmpeg):

```
./reely shard plan videos/x.scene.js --n 3                   the plan (the same on every machine: it needs nothing but the repo)
./reely render videos/x.scene.js --shard K/3                 on machine K: its scenes into out/x/.record/ (shard 1 also bounces the sound)
./reely cache export videos/x.scene.js --out x-K.tar         its cache as one file → copy the tars to one machine
./reely render videos/x.scene.js --merge x-1.tar x-2.tar x-3.tar   the mp4 from the caches: no frame rendered
```

The plan deals scenes longest-processing-time first by frames × a weight a frame (2D 40, three3d / space 300, a realistic
shot 600 + its subjects by CLAUDE.md's cost table; `--costs render.latest.json` or `shard.latest.json`: the measured seconds
— hand every machine the same file). A shard renders its scenes not already cached, writes `out/<name>/shard.latest.json`
(seconds per scene: the next plan's `--costs`) and assembles nothing unless every scene is then cached. A bundle
(`reely-cache/1`: an uncompressed tar, `reely-cache.json` with each segment's scene, fingerprint and sha256, the segments,
and the bounced soundtrack with the page hash it was bounced from) is checked on import; `--merge` takes a segment only
for the scene whose fingerprint this build gives it (a shard of another revision is refused scene by scene), fails naming
the scenes no source brought (`--scenes …` renders them), and takes the soundtrack of this page. Sources: tars,
`out/<name>/` folders or cache folders. `reely cache import` copies without checking (the next record does), `ls` lists.
**The same file**: a segment is the same bytes on any machine (same repository, ffmpeg and CPU count for x264, whose
threads shape the bitstream — never the frames); Chromium's audio bounce is not bit-stable (golden.py: a sample in a
thousand a step away), so the soundtrack is cached with its page hash — a record whose scenes are all cached reuses it
(`↺ the soundtrack of this build is in the cache`; `--no-cache` bounces again), and a merge takes shard 1's. Two shards
merged give the single record's video stream bit for bit, and its file byte for byte given the same bounce.
`--cache-dir DIR` keeps the cache elsewhere (several shards on one machine). Refused: `--shard` with `--scenes` /
`--resume` / `--merge` / `--no-cache` / `--stems` (the merge takes `--stems`). Tests: `tests/unit/shard_test.py`,
`tests/browser/shard.py` (SLOW: two shards + merge against one record, `tests/shard.scene.js`).

**The live editor** (`reely dev`): `/` is a shell — the preview (the built page in a frame, `/__reely/stage`; it reloads
itself after a rebuild and comes back to the same time, paused when it was paused), a timeline strip (a cell per scene:
number, title, length, a thumbnail taken when the preview stops in it; a click pauses the preview 60 % into the scene) and
a panel of the selected scene's fields: title, say (read-only when narrated: `reely narrate` again), `bg`, the camera move
(2D) or the shot (realistic: a sentence as text; an object's `light` `set` `look` and `camera.move` `size` `angle`
`height` `lens` `fstop`, a missing `shot.camera` created on the first), and each block's scalar keys, its items' `label`
`when` `value` `note`, a comparison's sides. A change is written by `tools/_scenesrc.py`: a JS lexer finds the one
`scenes: [ … ]` array and replaces exactly the value's characters (its quotes kept) or inserts one property where its
neighbours sit (one line or one per line); `(not set)` takes an optional key out. Refused with the reason, the file
untouched: no or two `scenes` arrays, a scene built by code (a call; a spread ends the numbering), an expression, a list
(keyframes, a size range), a key written twice, a choice outside its list, an edit against a file that changed on disk
since the panel read it (409). The server stays on 127.0.0.1: editing is off on any other `--host`, and every edit carries
the page's token. `--no-editor`: the page alone at `/`. Tests: `tests/unit/scenesrc_test.py` (shapes, edits, refusals, the
choices against `reely real --json`), `tests/unit/devedit_test.py` (the server without a browser),
`tests/browser/dev_editor.py`.
### The studio (tools/studio.py, tools/_studiomake.py, studio/)

`POST /api/make { topic, choices, script, run }` is the primary flow: `Studio.create` writes the file from the best concept
(`pick` names another) and `Pipeline` runs the steps of `MK.STEPS` as jobs, one after another, its state in
`out/<name>/studio/pipeline.json` (`GET /api/pipeline/<name>`; `…/start { resume, skip }`, `…/cancel`). A step's percent is
read from its job's lines (record.py's `N/M frames`), the ETA from `styles/budgets.json` (ms a frame per style) when the file
is there, else from the frames done so far, else from the step weights. `perfect` exiting 1 is "done, with notes"; a failed
build or check sets the state `needs` with a sentence from `MK.HUMAN` (check may be skipped on resume: *Continue anyway*).
**The scaffold** (`MK.scene_file`): the length gives the scene count and word budget (`MK.LENGTHS`: 15 s 4 × 9 tight, 30 s
6 × 9, 60 s 9 × 13, 90 s 12 × 15); `script()` takes the user's sentences or one placeholder line per director beat;
`layout()` draws a scene from a pool (hero, kinetic, fold, burst, liquid, flow, zoom, compare, orbit, timeline, cutaway) and
`scenes_for` deals them so no neighbours share a block type, a camera move or a cut. Word anchors are written only for
sentences the user wrote (a placeholder will be rewritten), and a save repairs an anchor whose word an edit removed
(`repair_anchors`: the nearest surviving word, else a time) instead of failing the build. `read_choices` / `apply_choices`
map the controls to `//@aspect` `//@loop` `//@music arrange=` `//@sfx`, `foley` and `captionStyle`. A style's thumbnail is its
tile cut from `docs/img/styles-library.webp`. The `preset` and `genre` selectors appear only when `reely voices presets
--json` / `reely music list --json` answer. Variants: `reely variants --axes style,palette` (never `hook`: its prelude is
code, which the studio opens read-only), a `reely preview` of each, `--pick` to adopt. Tests: `tests/unit/studio_make_test.py`,
`tests/browser/studio_make.py` (to the proxy), `tests/browser/studio_flow.py` (SLOW: to the delivery file, stop / resume,
variants).

### The director's eye (modules/edit.js, tools/storyboard.py)

```js
{ say: 'Ice is just solid water, and yet it *floats*.', punch: 'auto' },                  // or punch: ['@floats', 3.2] · { at, zoom: 1.25, hold: 1 }
{ say: '…', coverage: ['wide', 'close'] },                                                 // realistic: ['front', '3/4'] · { angles, cut: 'auto' | [times], min, max }
{ say: '…like a snowflake.', insert: { at: '@snowflake-0.2', dur: 1.4, object: 'snowflake', label: 'a snowflake' } },   // or block: {…} · shot: '…'
```

An edit INSIDE a scene, written as data and timed by the narration's words (deterministic: the same manifest, the same
cuts). **Punch-ins** (`punch`): a jump cut ~1.2× closer on a word (one frame before it), held to the end of its phrase
(0.6–2.5 s), then a jump back out; `'auto'` picks the *starred* words, then the words the voice stresses
(`Reel.kinetic.stressOf` on the narration audio), then long content words — `gap` (2 s) apart, at most one per 3.5 s, not in
the first 0.6 s or the last 0.8 s. A 2D punch zooms the camera about the figure (`on`); a realistic one is a longer lens
from where the camera stands. **Coverage** (`coverage`): two to four angles of the scene, the edit cutting between them in
turn — realistic: views (`front` `3/4` `profile`, degrees), sizes or `{ angle, size, lens, height }` of the 3D camera (the
set's foreground element is left out: it stands beside one lens only); other styles: `wide` `medium` (1.3×) `close` (1.6×)
or `{ zoom, on }` of the 2D camera. `cut: 'auto'` cuts in the pause before a phrase, every shot at least `min` (1.5 s), a
shot over `max` (4.5 s) split on its stressed word. **Inserts** (`insert`, one or a list): a B-roll cutaway from `at` for
`dur` (1.2 s) or `to`, the narration, title and captions running on — a `block` (on the scene's background, filling the
stage, settled on the cut), an `object` as a figure (with a `label`), or in a realistic video another `shot` (its own world;
its focus times are seconds into the insert). Inserts come first: an angle cut or a punch never lands inside one, a cut
ends a punch, and no piece of the edit is shorter than 0.4 s. A cut is a jump: the camera's motion blur (2D) and the
shutter's samples (realistic) never smear across it. A scene without the keys renders exactly as before. Refused with one
line each (did-you-mean): an unknown key or angle, a 3D view in a 2D video, a cut outside the scene, an insert past the
scene's end or overlapping another, a punch inside a cutaway, `punch: 'auto'` without a narration manifest, a kinetic
block as an insert, a `shot` insert outside a realistic video, a punch or coverage on a droste scene. `Reel.edit.plan(i)`,
`.at(i, t)` → `{ angle, zoom, insert, id }`, `.cuts()`, `.describe(i)`; the realistic probe's `edit` and `insert`. The keys
are in the catalog ("The edit inside a scene").

**The storyboard**: `reely storyboard x.scene.js` draws the board before anything is recorded — a row per scene with its
number, length, title, say, shot (as a sentence) and edit (`Reel.edit.describe`), and frames of it at half size: one in
each piece of its edit (the longest `--max` 4), or `--frames N` along a scene without one (one: at 65 %), never in the cut
into the scene; a realistic video draws at its `preview` tier (`--quality draft | full`), so a board costs seconds a scene.
→ `out/<name>/storyboard.latest.png` and `storyboard.latest.json` (`reely-storyboard/1`: per scene the plan and per frame
its time and what it shows). Fixtures: `tests/edit.scene.js` (`tests/browser/edit.py`), `tests/edit_real.scene.js`
(`tests/browser/edit_real.py`); `tests/unit/edit.test.js`, `tests/unit/storyboard_test.py`.

<!-- catalog:start (generated by `reely catalog --write` — do not edit by hand) -->
### Block catalog

Use a block as `block: { type: '…', … }` on a scene (or `blocks: [ … ]` for several, each with a `slot`).
Every block takes these — where it is, and when it is there:

| shared parameter | |
|---|---|
| `at` | when its entrance STARTS: seconds into the scene, or a word anchor like `'@word'` (default 1.0). An `at` of 0 or less (`0`, `'@start'`) means the block is fully there on the scene's first frame — nothing pops, a counter shows its value, a graph its grown bars |
| `land` | when its entrance ENDS, instead of `at` (giving both fails the build): the block starts its entrance length earlier — every block below says how long that is — so it has arrived as the word is said. `land: '@word'` |
| `enter` | `'pop'` (default) or `'none'`: there from the scene's first frame, whatever `at` says. `at` / `land` then time only what happens inside the block: its staggered items, a badge, the lens, the count |
| `stagger` | seconds between its items when they carry no `at` of their own |
| `title` | a small heading above the block |
| `slot` | `full` (default) `top` `bottom` `left` `right` — which part of the stage it takes |
| `box` | `{ x, y, w, h }` — an explicit rectangle instead of a slot |
| `compose` | another composition of the block across the whole stage and the safe margins beside it (not with `slot` or `box`): figure `'hero-left'` `'hero-right'` `'thirds'` · counter `'number'` `'hero-left'` · comparison `'diagonal'` · flow `'stairs'` · timeline `'zigzag'` · graph `'rows'` · zoom `'mirror'` — the hero at least as large as in the default layout (each block below says what its compositions do) |
| `pulse` | `0.06` or `{ amount, sub: 'beat' \| 'bar' \| 'half' \| 'onset', decay, attack }` — the block scales with the music's pulse about the centre of its box (`Reel.beats.drive`); needs a beat grid |

Items (steps, events, sides, layers, data points) take `at` or `land` too: each can land on its own word, and one with `at: 0` is there from the first frame.

In a `//@loop on` video nothing enters unless it is told to: a block without `at`, `land` or `enter`, a title without `at` and an actor without `enter` are there from the first frame of their scene. `enter: 'pop'` brings the entrance back (block, title or actor), and so does a time: `at` / `land` on a block, `at` on a title, `enter: 0.3` on an actor.

Frame 0 of a scene is a picture when everything in it is there: the block (`at: 0` or `enter: 'none'`), the title (`title: { text: '…', at: 0 }`) and the actor (`actor: { enter: 0 }`). The very first frame of the video — the poster frame — is also behind the style's opening wipe: `transition: { intro: false }` on scene 1 starts on the composed scene instead (it works with every transition type, and takes the wipe's sound with it).

A block made of items lands its untimed items by 55 % of the scene: when the stagger would land the last one later, an item whose label names a word of the say lands on that word (if it is in time), the rest on a tighter stagger (at least 0.2 s apart). `stagger` or `land` on the block keeps the plain arithmetic. An item the file times after 70 % of its scene is a `! pacing:` warning in `reely check` and `reely judge`.

In a short beat — a scene under 3.5 s — every default above shrinks with the scene (× its length / 3.5): the block starts sooner than 1.0 s (as it also does in a scene paced `tight`), and its badge, lens, count and highlight follow sooner. Times you write are kept as written.

#### `figure`

One hero object in the middle of the stage, with an optional label, note and badge (for example a "?").

| parameter | |
|---|---|
| `object` | name of a library object (or `draw(ctx, S, box, k)` for a custom picture) |
| `label` | text under the object |
| `note` | smaller second line |
| `badge` | short text in a chip at the object's upper right ("?", "!", "×40") |
| `badgeAt` | when the badge pops (default: 0.8 s after the block; with `enter: 'none'`, on the block's `at`) |
| `size` | edge of the object in px (default: as large as the stage allows, at most 560 — two thirds of the stage’s width) |
| `params` | parameters of a parametric object |
| `colors` | slot overrides, e.g. { a: 2 } |
| `color` | colour of the plain disc when no object is given |
| `compose` | 'hero-left': the hero large against the left margin (≈ 585 px at 9:16, the default’s 560), the label and the note beside it, set from its upper third · 'hero-right': the hero large against the right margin, the label and the note beside it on the left, set right-aligned down to its foot · 'thirds': the hero up against the right margin at the top of the stage, the label and the note under it, set from the left margin: the picture and the words on a diagonal |

Entrance (what `land` counts back from): 0.85 s — the object and its label have settled (0.7 s without a label); the note and the badge follow.

```js
{ type: 'figure', object: 'sun', label: 'white light', badge: '?', at: '@sunlight' }
```

#### `comparison`

Side-by-side A vs B: two columns, each with a picture, a label, an optional value and note, and a divider between them.

| parameter | |
|---|---|
| `left` | { label, object \| value+big \| draw, value, note, color, at, params, colors } — the left side |
| `right` | the same, for the right side |
| `vs` | text of the chip on the divider (default "vs"; "" hides it) |
| `highlight` | 'left' \| 'right' — underline the winner |
| `highlightAt` | when the underline is drawn (default: 1.2 s after the second side) |
| `compose` | 'diagonal': the two sides on a diagonal: the left side’s picture in the upper left with its words beside it, the right side’s in the lower right with its words to its left, a slanted rule and the vs chip between them |

Entrance (what `land` counts back from): 0.8 s per side — its picture, value and label have settled; the second side follows by the stagger, and `land` waits for it.

```js
{ type: 'comparison', left: { object: 'wave', params: { cycles: 2.5 }, label: 'red', note: 'long waves' }, right: { object: 'wave', params: { cycles: 7 }, label: 'blue', note: 'short waves', at: '@blue' }, highlight: 'right' }
```

#### `cutaway`

A cross-section: stacked layers (or concentric rings) revealed one by one, each with a leader line and a label beside it.

| parameter | |
|---|---|
| `layers` | 2–6 of { label, note, color, size (relative thickness, default 1), object (an icon drawn inside a band), at } — top to bottom, or outside to inside for rings |
| `shape` | 'bands' (default: a block cut through its layers) \| 'rings' (a ball cut through its centre) |
| `side` | 'right' (default) \| 'left' — where the labels go |

Entrance (what `land` counts back from): 0.8 s per layer — its band, leader line and label have settled; `land` waits for the last layer.

```js
{ type: 'cutaway', layers: [{ label: 'ice', note: '0 °C', color: 'white' }, { label: 'cold water', color: 5, object: 'fish' }, { label: '4 °C water', color: 4, size: 1.4 }] }
```

#### `flow`

Numbered steps joined by arrows — top to bottom (default) or left to right for up to three short steps.

| parameter | |
|---|---|
| `steps` | 2–5 of { label, object (an icon instead of the numbered disc), color, at, params, colors } |
| `direction` | 'down' (default) \| 'right' (max 3 steps, labels under the nodes) |
| `numbered` | false hides the numbers |
| `compose` | 'stairs': the steps as a staircase down and across the stage: each node a step to the right of the one above it, its label beside it, the arrows running down the diagonal |

Entrance (what `land` counts back from): 0.75 s per step — its node, number and label have settled; `land` waits for the last step.

```js
{ type: 'flow', steps: [{ label: 'Sunlight enters the air' }, { label: 'Blue scatters sideways', at: '@blue' }, { label: 'Red keeps going', at: '@red' }] }
```

#### `counter`

A big number that counts up or down to its value, with a unit and a label under it and an optional icon above.

| parameter | |
|---|---|
| `to` | the final value (required) |
| `from` | the starting value (default 0) |
| `dur` | seconds the count takes (default 1.6) |
| `decimals` | digits after the point (default 0) |
| `prefix` | text glued before the number ("$", "×") |
| `suffix` | text glued after it ("%", "×", "°C") |
| `unit` | a word or two under the number ("million km") |
| `label` | what the number means, under the unit |
| `object` | a library object above the number |
| `color` | colour of the number (default: the readable ink) |
| `compose` | 'number': the number dominates the stage (up to 440 px tall, set from the left margin); a small icon up in the right corner above it, the unit and the label under it · 'hero-left': the icon as the hero, large against the left margin (up to 520 px); the number, the unit and the label stacked beside it |

Entrance (what `land` counts back from): `dur` (1.6 s) — the number has reached its value. With `enter: 'none'` the number waits at `from` and counts on `at`; present without an `at`, it shows its value.

```js
{ type: 'counter', to: 38, suffix: '×', unit: 'more air', label: 'at sunset than at noon', object: 'sun', at: '@thirty' }
```

#### `timeline`

Events along a line that draws itself: a date or time on one side, what happened on the other.

| parameter | |
|---|---|
| `events` | 2–5 of { when (short: "1969", "noon"), label, object (an icon instead of the dot), color, at } |
| `direction` | 'down' (default) \| 'right' (max 4 events, `when` above the line, label below) |
| `compose` | 'zigzag': the line down the middle of the stage, the events alternating either side of it: the first one’s time on the left and what happened on the right, the next the other way round |

Entrance (what `land` counts back from): 0.75 s per event — its dot, `when` and label have settled; `land` waits for the last event. A block that is present has its whole line drawn.

```js
{ type: 'timeline', events: [{ when: 'sunrise', label: 'red sky' }, { when: 'noon', label: 'blue sky', at: '@noon' }, { when: 'sunset', label: 'red again', at: '@sunset' }] }
```

#### `zoom`

Zoom into a detail: a source picture with a marked spot, and a large lens that opens from that spot to show what is inside.

| parameter | |
|---|---|
| `object` | the source: a library object (or `draw`) |
| `target` | [u, v] — the spot on the source, 0…1 across and down (default [0.5, 0.5]) |
| `detail` | { object, count (default 1), arrange: single \| ring \| hex \| grid \| scatter, drift: true (the pieces jiggle), params, colors } or { draw(ctx, S, box, k) } — what the lens shows |
| `label` | text under the lens |
| `sourceLabel` | text beside the source |
| `zoomAt` | when the lens opens (default: 0.9 s after the block; with `enter: 'none'`, on the block's `at`) |
| `lens` | colour of the lens disc (default 'white') |
| `compose` | 'mirror': the zoom the other way round: the source up on the right with its label to its left, the lens opening down to the left of it |

Entrance (what `land` counts back from): 2.0 s — the source is in, the lens is open, its detail and label have settled (0.06 s more for every detail piece after the fifth). With `zoomAt` the lens has its own time and the entrance is the source alone: 0.6 s.

```js
{ type: 'zoom', object: 'cloud', target: [0.6, 0.5], detail: { object: 'molecule', count: 7, arrange: 'scatter', drift: true }, label: 'tiny molecules', zoomAt: '@molecules' }
```

#### `graph`

An animated chart: bars that grow one after another, or a line that draws itself through its points.

| parameter | |
|---|---|
| `kind` | 'bar' (default) \| 'line' |
| `data` | 2–8 of { label, value, color, at } — one bar or one point each |
| `unit` | text glued after every value label ("×", "%", " °C") |
| `decimals` | digits after the point in value labels (default: 0, or 1 when a value is not whole) |
| `max` | top of the scale (default: the largest value) |
| `min` | bottom of the scale (default 0; line charts default to just under the smallest value) |
| `highlight` | index of the bar / point to emphasise in the accent colour |
| `values` | line charts: 'all' \| 'ends' (default) \| 'none' — which points get a value label (the highlight always does) |
| `axis` | a caption under the chart ("temperature →") |
| `compose` | 'rows': bars laid on their side: one row a value, its label over the bar, the bar growing from the left margin across the stage and its value at the bar’s end (2–6 bars) |

Entrance (what `land` counts back from): 0.85 s per bar — it has grown and its value is in (0.65 s per point of a line chart); `land` waits for the last one.

```js
{ type: 'graph', data: [{ label: 'red', value: 1 }, { label: 'green', value: 3 }, { label: 'blue', value: 4.9, at: '@blue' }], unit: '×', highlight: 2 }
```

#### `kinetic`

The scene's narration as moving type, composed like a poster: every word lands in the stage as it is said, each line set to fill the width, small words smaller, emphasised words bigger on a bar of the accent; the lines said stay on the page while the next lands (a full page slides up). The captions step aside (the type is the caption).

| parameter | |
|---|---|
| `style` | 'pop' (default) \| 'slam' \| 'type' \| 'wave' \| 'stack' \| 'split' — how a word arrives (see the module catalog) |
| `emphasis` | ['@word', …] — words set bigger and in the accent (or star them in the say: `*float*`; the stars are not spoken) |
| `stress` | true (default): a word the voice stresses (measured in the narration audio) is set heavier and a little larger; false: none |
| `beat` | true \| 'beat' \| 'half' \| 'bar' — each word lands on the nearest line of the music's grid (within the word) |
| `from` | only the words said from this time or anchor on |
| `to` | …and before this one |
| `size` | the type size in px for every line (default: as large as the stage allows, at most 150, a short line set up to 1.7× to fill the width) |
| `color` | colour of the words (default: the readable ink) |
| `accent` | colour of the bar under an emphasised word and the rule under a stressed one (default: the accent) |
| `captions` | true keeps the caption chip under the type (default: no captions in this scene) |

Entrance (what `land` counts back from): none of its own — it is there from the first frame, and each word lands as it is said (its first sound, less 0.05 s; or the nearest grid line with `beat`); `at`, `land` and `enter` are refused.

```js
{ type: 'kinetic', style: 'slam', emphasis: ['@float'] }
```

#### `pin`

A plated label with a leader line (or an arrow) to a point of the picture. In a realistic video the point is a 3D anchor of the shot — the head, an eye, a hand, [x, y, z] — projected through the shot's camera on every frame, so the pin moves with the push-in, the orbit and the operator's hands; in a 2D style it is a point of the frame (the 2D camera carries it).

| parameter | |
|---|---|
| `text` | the label (required) |
| `note` | a smaller second line under it |
| `to` | where it points — realistic: 'head' 'face' 'eye' 'eyes' 'hand' 'left hand' 'chest' 'hips' 'feet' 'subject' 'waveform', `{ subject: n, part, offset: [x, y, z] }` or a point `[x, y, z]` in metres (see "Pin anchors"); 2D: `[x, y]` in frame px |
| `side` | 'auto' (default: read once where the pin lands — toward the wider half of the frame, above when there is room) \| 'left' \| 'right' \| 'above' \| 'below' \| 'above-left' \| 'above-right' \| 'below-left' \| 'below-right' |
| `offset` | `[dx, dy]` px from the point to the label’s centre, instead of `side` |
| `arrow` | true: an arrow head on the point instead of a ring |
| `color` | the ring’s colour (default the accent) |
| `size` | the label’s type size in px (default 52) |
| `plate` | false: no dark chip behind the label (default true: readable over any picture) |

Entrance (what `land` counts back from): 0.85 s — the ring pops on the point, the line draws out of it, the label has settled.

```js
{ type: 'pin', text: 'vocal folds', note: 'they buzz', to: 'head', at: '@folds' }
```

#### `ribbon`

A glowing path that draws itself from one mark to another — the figure, a label, a block, a point — bowed or through waypoints, a bright head leading it; once drawn, a light keeps running along it. A connection, a route, a signal.

| parameter | |
|---|---|
| `from` | where it starts: [x, y], 'figure', a label's words or { block: n } (default: the left middle of its box) |
| `to` | where it ends, the same way (default: the right middle of its box) |
| `via` | [[x, y], …] — waypoints it passes through, instead of `bend` |
| `bend` | how far it bows, −1…1 of its length to one side (default 0.22) |
| `color` | its light (palette role or colour; default the accent) |
| `width` | px of its core (default 10) |
| `glow` | 0…2: the halo around the core (default 1) |
| `dur` | seconds it takes to draw (default 1.1) |
| `head` | false: no bright head at its tip |
| `flow` | false: no light running along it once it is drawn |

Entrance (what `land` counts back from): `dur` (1.1 s) — the path has reached its end.

```js
{ type: 'ribbon', from: 'figure', to: [860, 1180], bend: 0.3, at: '@flows' }
```

#### `mosaic`

A picture revealed tile by tile: a library object, a big value or a draw() of your own, cut into a grid whose tiles flip in one after another — in a diagonal sweep, out from the centre, in rows or columns, or seeded at random — and then lie flat as one picture.

| parameter | |
|---|---|
| `object` | a library object (or `value`: a short text set big; or `draw(ctx, S, box, k)`) |
| `value` | a number or a word set big, instead of an object |
| `label` | text under the picture |
| `cols` | tiles across (default 6, 2–14) |
| `rows` | tiles down (default: square tiles) |
| `order` | 'diagonal' (default) \| 'center' \| 'rows' \| 'columns' \| 'random' — which tiles come first |
| `dur` | seconds the reveal takes (default 1.4) |
| `gap` | px between the tiles while they arrive (default 6; they close up at the end) |
| `color` | the colour of a tile’s back as it turns (default the accent) |
| `size` | edge of the picture in px (default: as large as the box allows, max 560) |
| `params` | parameters of a parametric object |
| `colors` | slot overrides of the object |

Entrance (what `land` counts back from): `dur` (1.4 s) — the last tile has turned over and the picture is whole.

```js
{ type: 'mosaic', object: 'globe', label: 'piece by piece', cols: 7, order: 'diagonal', at: '@piece' }
```

#### `fold`

A card that unfolds from a crease — a gatefold (two doors swinging open), an accordion (a zig-zag of panels dropping open) or a folded corner turning back — each facet foreshortened and lit by its angle, its face (an object, a label, a note) revealed as it opens.

| parameter | |
|---|---|
| `style` | 'gatefold' (default) \| 'accordion' \| 'corner' — how the card is folded |
| `label` | the card’s headline (one line) |
| `note` | a smaller line under it |
| `object` | a library object on the card’s face |
| `panels` | accordion: 2–5 panels (default 3) |
| `color` | the accent: the band behind the object and the back of the folded paper (default the accent) |
| `paper` | the card's paper (default: white on a light scene, a dark sheet on a dark one) |
| `dur` | seconds the unfolding takes (default 1.1) |
| `params` | parameters of a parametric object |
| `colors` | slot overrides of the object |

Entrance (what `land` counts back from): `dur` (1.1 s) — the card is fully open and its face settled.

```js
{ type: 'fold', style: 'gatefold', object: 'bulb', label: 'one idea', note: 'unfolded', at: '@idea' }
```

#### `particles`

A particle system in the block’s box: confetti, sparks, bubbles, dust, snow, rain, smoke, steam, stars, petals, leaves or any library object (icons), from an emitter — an area, a point, a line, a burst on a word, a fountain, an orbit, or drawn into a target. Closed-form physics: every frame stands alone, and a //@loop on video closes.

| parameter | |
|---|---|
| `kind` | `confetti` `sparks` `bubbles` `dust` (`motes`) `snow` `rain` `smoke` `steam` `stars` (`twinkles`) `petals` `leaves` `icons` (default `dust`; see "Particle kinds") |
| `emit` | `area` `fall` `rise` `point` `line` `burst` `fountain` `orbit` `attract` (default: the kind’s; `burst` when `burst` is given — see "Emitters") |
| `burst` | when it goes off: `'@word'`, seconds, or a list — `count` particles at once |
| `count` | particles alive at once (a continuous emitter), or per burst |
| `life` | seconds a particle lives, or [min, max] |
| `size` | px, or [min, max] (the near ones are the large ones) |
| `speed` | px/s at birth, or [min, max] |
| `angle · spread` | degrees of the birth direction (0 right, 90 down, −90 up) and either side of it |
| `gravity · drag · wind` | px/s² down · 1/s (velocity relaxes toward `wind` + gravity / drag) · [x, y] px/s |
| `turbulence · sway · spin` | px of seeded wander · px of side-to-side sway · rad/s of turning |
| `origin` | [x, y] — a point emitter’s, a burst’s, a fountain’s source (default: the box’s middle; a point’s: its foot) |
| `line` | [[x0, y0], [x1, y1]] — a line emitter |
| `area` | { x, y, w, h }, 'stage' or 'frame' (default: the block's box) |
| `target` | emit: 'attract' — where they fly: 'figure', a label's words, { block: n } or [x, y] (default 'figure') |
| `center · radius · tilt` | emit: 'orbit' — the ring’s middle, its radius px and how flat it is (0…1, default 0.32) |
| `until` | when a continuous emitter stops (the last ones live out their life) |
| `colors · color` | palette roles or colours (default: the kind’s — the palette for confetti, white-hot to the accent for sparks …) |
| `object · objects` | kind: 'icons' — the library object(s) it emits |
| `opacity · blend · glow` | 0…1 · 'add' or 'normal' (default: the kind's) · attract: a light where they land (default on) |
| `prewarm · seed · max` | true: full from the first frame (default for fall, rise, area and orbit) · varies the field · a cap on the particles drawn (6000) |

Entrance (what `land` counts back from): none of its own: a continuous emitter is full from the block's start (prewarmed, faded in over 0.6 s) or starts emitting there; a burst goes off at `burst`.

```js
{ type: 'particles', kind: 'confetti', burst: '@won', origin: [540, 1100] }
```

#### `liquid`

A container — a glass, a beaker, a flask, a bottle, a jar, a tank, a round flask or an outline of your own — that fills to a level on a word with a sloshing surface; a stream poured into it, drops that fall and splash, bubbles that rise, blobs that merge (a lava lamp); the level can follow a counter, with a readout that counts beside it.

| parameter | |
|---|---|
| `container` | `glass` `beaker` `flask` `bottle` `jar` `tank` `round` `none` (default `beaker`; see "Containers") |
| `shape` | instead: the interior’s outline [[u, v], …] in a 0…1 box (u across, v down), open at the top |
| `level` | how full it ends, 0…1 (default 0.7) |
| `from` | how full it starts, 0…1 (default 0) |
| `fill` | seconds the level takes to rise (default 1.8) |
| `fillAt` | when the fill starts (default: 0.45 s into the entrance; a word anchor) |
| `levels` | instead: keyframes [[time or '@word', 0…1, ease], …] — it can rise, fall and rise again |
| `follow` | the number (from 1) of a counter block in this scene: the level rises as it counts |
| `color` | the liquid’s colour (palette role or colour; default: water — the palette’s own blue when it has one, else a plain water blue) |
| `pour` | true, or { origin: [x, y], from, to, width }: a stream poured in from above while the level rises |
| `drops` | '@word', seconds or a list — or { at, origin: [x, y], size }: drops that fall in and splash |
| `bubbles` | true or a count: bubbles rising through the liquid |
| `blobs` | a count, or { count, color, mode: 'lava' \| 'merge', at }: metaball blobs — a lava lamp, or droplets that flow together |
| `slosh` | 0…3: how much the surface moves (default 1) |
| `value` | true (the level in %) or { from, to, decimals, prefix, suffix, color }: a readout beside the level that counts with it |
| `label` | text under the container |
| `note` | a smaller second line under the label |
| `ticks` | graduation marks (default on a beaker, flask and tank) |
| `size` | the container’s height in px (default: as tall as the box allows) |

Entrance (what `land` counts back from): 0.6 s for the container; the level then rises over `fill` (1.8 s) from 0.45 s into the entrance — `land` counts back from the full level.

```js
{ type: 'liquid', container: 'beaker', level: 0.75, fillAt: '@pour', pour: true, value: { to: 250, suffix: ' ml' }, label: 'water' }
```

### Object catalog

Draw one with `S.obj(ctx, name, x, y, size, { k, colors, rot, flip, params })`, or name it in a block (`object: 'sun'`).
Every object is drawn with the active style's brushes and takes its colours from the active palette — the palette colour
nearest its natural one. An object whose colour is what it shows (`globe` `drop` `leaf` `tree` `seed` `sun` `ice` `snowflake`
`flame` `moonphase` `bee` `flower` `volcano` `bottle` `tap` `battery`: objects.js `semantic`) keeps that hue in every palette:
the nearest palette colour of the right hue, else a hint (the nearest colour turned to the hue, its lightness kept; a tint in
a palette of one or two inks; a palette of greys as it is). The brush is told (`semantic: true`), so a style of one accent
colour shows it its own way: lineart gives such a shape its own hue where every other shape has the accent.

| object | what it is |
|---|---|
| `sun` | a disc with twelve rays |
| `moon` | a crescent |
| `star` | a five-pointed star |
| `cloud` | a puffy cloud |
| `tree` | a round-crowned tree on a trunk |
| `leaf` | a single leaf with a midrib |
| `seed` | a seed with a sprout |
| `drop` | a water drop |
| `flame` | a flame |
| `phone` | a smartphone |
| `arrow` | a block arrow pointing right (rotate with opts.rot) |
| `person` | a simple standing figure |
| `house` | a house with a door |
| `globe` | the Earth: ocean disc with two land masses |
| `mountain` | a mountain with a snow cap |
| `fish` | a fish facing right |
| `snowflake` | a six-armed ice crystal |
| `ice` | an ice cube |
| `thermometer` | a thermometer |
| `bolt` | a lightning bolt |
| `heart` | a heart |
| `bulb` | a light bulb |
| `eye` | an eye |
| `magnifier` | a magnifying glass |
| `prism` | a glass prism (triangle) |
| `rainbow` | six concentric arcs in the spectrum colours (literal colours: a rainbow is a rainbow in every palette) |
| `spectrum` | a fan of six coloured rays leaving a point on the left (literal spectrum colours) |
| `wave` | a sine wave — params: { cycles: 3, amp: 22 }. Short blue waves: cycles 7; long red waves: cycles 2.5 *(parametric)* |
| `molecule` | a water molecule: one large atom, two small ones |
| `hexagon` | an open six-sided ring with an atom on every corner (an ice crystal cell) |
| `question` | a question mark |
| `check` | a tick |
| `cross` | an X |
| `moonphase` | the Moon in a phase — params: { phase: 0…1 } (0 new → 0.25 first quarter → 0.5 full → 0.75 last quarter → 1 new; waxing lit on the right) or a name: 'new' 'crescent' 'quarter' 'gibbous' 'full' 'waning gibbous' 'last quarter' 'waning crescent' *(parametric)* |
| `bee` | a honeybee facing right: a striped body, two wings, antennae |
| `flower` | a flower: five petals round a yellow heart on a green stem with a leaf |
| `bacteria` | a rod-shaped bacterium with a whip of a flagellum (bacteria, germs, microbes) |
| `brain` | a human brain from the side: the folded cerebrum, the cerebellum and the stem |
| `volcano` | an erupting volcano: a cone, lava pouring from the crater, a plume of ash |
| `bottle` | a glass bottle with a cap and a label, half full (soda, water, a drink) |
| `tap` | a water tap (a faucet) with a drop falling from it |
| `magnet` | a horseshoe magnet: a red U with silver poles |
| `battery` | a battery standing up, its charge in bars — params: { charge: 0…1 } (default 0.75; a quarter or less shows red) *(parametric)* |
| `cup` | a mug of hot coffee, steam rising (coffee, tea, a hot drink) |
| `atom` | an atom: a nucleus and three electrons on crossed orbits |
| `clock` | a clock face — params: { h: 10, m: 10 } (the time it shows) *(parametric)* |

### Realistic catalog (`//@style realistic`)

A scene of a realistic video is a `shot` — as an object, or as a sentence built from the names below:

```js
shot: { subject: 'penguin', set: 'snow', light: 'dawn', particles: 'snow', camera: { move: 'push-in', size: 'close' }, focus: [['@start', 'background'], ['@feathers', 'subject']] }
shot: 'penguin on snow at dawn, snow falling, slow push-in, close, rack focus on @feathers'
```

| `subject` | what is in front of the lens — one name, an object `{ object, at: [x, z], scale, turn, spin, options }`, or a list of them |
|---|---|
| `eye` | a human eye up close: wet sclera, fibrous iris under a clear cornea; the pupil breathes. options: { color } |
| `brain` | a human brain: two folded hemispheres, cerebellum and stem; it turns slowly |
| `hand` | an open human hand, palm to the camera. options: { tone (Fitzpatrick 1–6 or a colour), age, oil, color } |
| `face` | a human head and shoulders, sculpted like a portrait bust, with living eyes. options: { tone (Fitzpatrick 1–6 or a colour), age, oil, freckles, eyes, groom: { style: 'short' \| 'crop' \| 'bob' \| 'long' \| 'curly' \| 'bun' \| 'braid' \| 'bald', color, melanin, … }, beard: 'stubble', wear: 'knit' \| 'cloth' \| 'leather' \| 'none', color, hair } |
| `penguin` | an emperor penguin standing: black back, white front, gold at the neck; it shifts its weight and blinks |
| `bear` | a polar bear on all fours, heavy and soft-furred; it breathes and looks around |
| `fish` | a reef fish swimming in place: orange with white bands. options: { color } |
| `bird` | a small songbird (a robin): round body, red breast; it cocks its head |
| `chick` | a penguin chick in thick down: dark cap, pale face, big amber eyes that catch the light, a white egg tooth on the bill; it blinks, shivers and looks around. options: { eyes, eggTooth: false \| size } |
| `egg` | an egg: an ovoid shell that can crack and pip. options: { color, crack: 0…1 or a track [[time or @word, 0…1], …], pip: true \| time \| @word, speckle } |
| `star` | a small fallen star: it glows, lights what is near it and hangs a halo in the haze. options: { color, height } |
| `man` | a man in his thirties, standing: shirt, trousers, short hair, light stubble; the CC0 Vitruvian body (its rigify skeleton, ARKit 52 + viseme blendshapes, scanned skin, shirt and pants; MakeHuman's with base: 'makehuman'). options: { tone, age, build, muscle, ethnicity, detail, hair, outfit, eyes, lips: true (speaks the say), act: 'auto' (expressions, gestures and emotion from the say), gestures, emotion, face, gaze, walk: { from: 'left' \| 'right' \| [x, z], to, at, speed, face } (walks into the shot), pose: 'sit' \| 'lean' (the set's seat or edge; seat, lean: a height), hold: 'phone' \| 'cup' \| 'mic' \| { object, hand }, shape: { width, jaw, nose, length } (−1…1: the Vitruvian face's proportions), likeness: true (//@likeness: tone, hair, eyes and shape measured from a photo, with consent), base: 'makehuman' \| 'sculpt' \| 'stylized' (man, woman: the Quaternius game body — tone, hair, beard, outfit, curl; a dress or skirt is a hung mesh; no face rig) } |
| `woman` | a woman in her thirties, standing: a dress, long hair; the CC0 Vitruvian body (its rigify skeleton, ARKit 52 + viseme blendshapes, scanned skin, shirt and pants; MakeHuman's with base: 'makehuman'). options: { tone, age, build, muscle, ethnicity, detail, hair, outfit, eyes, lips: true (speaks the say), act: 'auto' (expressions, gestures and emotion from the say), gestures, emotion, face, gaze, walk: { from: 'left' \| 'right' \| [x, z], to, at, speed, face } (walks into the shot), pose: 'sit' \| 'lean' (the set's seat or edge; seat, lean: a height), hold: 'phone' \| 'cup' \| 'mic' \| { object, hand }, shape: { width, jaw, nose, length } (−1…1: the Vitruvian face's proportions), likeness: true (//@likeness: tone, hair, eyes and shape measured from a photo, with consent), base: 'makehuman' \| 'sculpt' \| 'stylized' (man, woman: the Quaternius game body — tone, hair, beard, outfit, curl; a dress or skirt is a hung mesh; no face rig) } |
| `elder` | an older man in his seventies: a coat, white hair, a lined face; the CC0 Vitruvian body (its rigify skeleton, ARKit 52 + viseme blendshapes, scanned skin, shirt and pants; MakeHuman's with base: 'makehuman'). options: { tone, age, build, muscle, ethnicity, detail, hair, outfit, eyes, lips: true (speaks the say), act: 'auto' (expressions, gestures and emotion from the say), gestures, emotion, face, gaze, walk: { from: 'left' \| 'right' \| [x, z], to, at, speed, face } (walks into the shot), pose: 'sit' \| 'lean' (the set's seat or edge; seat, lean: a height), hold: 'phone' \| 'cup' \| 'mic' \| { object, hand }, shape: { width, jaw, nose, length } (−1…1: the Vitruvian face's proportions), likeness: true (//@likeness: tone, hair, eyes and shape measured from a photo, with consent), base: 'makehuman' \| 'sculpt' \| 'stylized' (man, woman: the Quaternius game body — tone, hair, beard, outfit, curl; a dress or skirt is a hung mesh; no face rig) } |
| `child` | a child of about eight: a T-shirt and jeans, a bob of dark hair; the CC0 Vitruvian body (its rigify skeleton, ARKit 52 + viseme blendshapes, scanned skin, shirt and pants; MakeHuman's with base: 'makehuman'). options: { tone, age, build, muscle, ethnicity, detail, hair, outfit, eyes, lips: true (speaks the say), act: 'auto' (expressions, gestures and emotion from the say), gestures, emotion, face, gaze, walk: { from: 'left' \| 'right' \| [x, z], to, at, speed, face } (walks into the shot), pose: 'sit' \| 'lean' (the set's seat or edge; seat, lean: a height), hold: 'phone' \| 'cup' \| 'mic' \| { object, hand }, shape: { width, jaw, nose, length } (−1…1: the Vitruvian face's proportions), likeness: true (//@likeness: tone, hair, eyes and shape measured from a photo, with consent), base: 'makehuman' \| 'sculpt' \| 'stylized' (man, woman: the Quaternius game body — tone, hair, beard, outfit, curl; a dress or skirt is a hung mesh; no face rig) } |
| `dog` | a dog (a retriever) standing: short soft coat, floppy ears, wet nose, a tail that wags. options: { color: golden \| black \| chocolate \| white \| grey, eyes, mood: calm \| happy } With assets/animals/dog.glb (tools/animal_import.py) the licensed model plays instead: options: { pose: idle \| walk \| look \| a clip, coat: a coat name or #hex tint, mood, model: another assets/animals name, fur: false, body: sculpt } |
| `cat` | a cat sitting upright, tail around its paws: slit pupils, a pink nose. options: { color: tabby \| ginger \| black \| grey \| white, eyes } With assets/animals/cat.glb (tools/animal_import.py) the licensed model plays instead: options: { pose: idle \| walk \| look \| a clip, coat: a coat name or #hex tint, mood, model: another assets/animals name, fur: false, body: sculpt } |
| `horse` | a horse standing in profile: sleek coat, dark mane and tail, a white star. options: { color: bay \| chestnut \| black \| grey \| white, eyes } With assets/animals/horse.glb (tools/animal_import.py) the licensed model plays instead: options: { pose: idle \| walk \| look \| a clip, coat: a coat name or #hex tint, mood, model: another assets/animals name, fur: false, body: sculpt } |
| `sphere` | a polished ball |
| `cube` | a rounded block |
| `glass` | a drinking glass of water: clear glass that bends what stands behind it, the water inside bending it again (stage 17). options: { fill: 0…1 (0.6), kind: tumbler \| pane (a standing pane of old, wavy glass in a frame) } |
| `boulder` | a weathered rock |
| `iceberg` | a block of blue ice |
| `orb` | a glowing sphere (a light source) |

| `set` | the ground and the distance |
|---|---|
| `room` | a living room: an oak floor that reflects, a window with drapes, a sofa, a lamp, books and a plant; dust in the light |
| `lab` | a laboratory: a white epoxy floor that reflects, tiled walls, a bench of glassware, shelves of bottles, light panels |
| `street` | a city street: a pavement of concrete slabs, the kerb, an asphalt road (wet and mirroring in the rain), shopfronts and facades across it, lamp posts, a bench, a tree |
| `studio` | a seamless dark studio floor that fades into the backdrop |
| `void` | no ground: the subject floats in dark haze |
| `snow` | a snowfield with drifts and far hills |
| `ice` | polished sea ice with broken blocks behind |
| `sand` | desert dunes |
| `rock` | a dark stony plain: split rocks and boulders, stones in the gravel |
| `tundra` | wind-packed snow with dark rocks standing out of it |
| `water` | open water to the horizon, slow swell |

| `light` | the light rig (default: from the scene's `bg` mood) |
|---|---|
| `day` | clear midday sun, blue sky |
| `dawn` | low pink-gold sun, long shadows, cold air |
| `golden` | golden hour: warm backlight and haze |
| `overcast` | soft cool daylight, almost no shadows |
| `night` | moonlight: blue key, deep shadows, stars |
| `studio` | dark studio: a large soft key and a rim |
| `dramatic` | one hard side light out of darkness |
| `lab` | clean cool light for science close-ups |
| `aurora` | polar night under a green aurora, stars |
| `storm` | a blizzard at dusk: flat cold light, deep blue |
| `twilight` | after sunset: a rose and violet sky, the light low, soft and cooling |
| `loop` | loop portrait light: a soft key at three quarters, a weak fill, a rim behind |
| `rembrandt` | Rembrandt: the key high at the side, a triangle of light on the far cheek, little fill |
| `window` | window light: a tall soft source at the side, daylight-cool, the room dim behind |

| `particles` | what is in the air — one name or a list |
|---|---|
| `snow` | falling snow, big soft flakes near the lens |
| `dust` | motes that only show inside the light |
| `light` | slow drifting points of light (bokeh) |
| `mist` | low drifting fog banks |
| `rain` | fine fast rain |
| `embers` | rising sparks |
| `blizzard` | wind-driven snow in streaks: a storm (add `snow` for the big soft flakes) |
| `spores` | floating pollen / plankton, close to the lens |

| `camera.move` | how the camera moves, slowly, across the whole scene |
|---|---|
| `push-in` | slowly closer |
| `pull-out` | slowly back, revealing the place |
| `drift` | a sideways glide (parallax) |
| `orbit` | a slow quarter-circle around |
| `rise` | crane up from ground level |
| `descend` | crane down to eye level |
| `tilt-up` | from the ground up to the subject |
| `static` | locked off; only the air moves |
| `handheld` | a breathing handheld frame |

| `look` | a colour grade on top of the light rig's own |
|---|---|
| `natural` | the light rig as it is |
| `teal-orange` | cold shadows, warm highlights |
| `bleach` | low saturation, hard contrast |
| `warm` | amber cast, soft contrast |
| `cold` | blue cast |
| `mono` | black and white |

| other keys | |
|---|---|
| `camera.size` | how much of the frame the subject fills: `wide`, `full`, `medium`, `close`, `macro`, `portrait`, `headshot` — or `[from, to]`; a person in the lead at `medium` is framed waist up, at `close` chest up |
| `camera.lens`, `camera.fstop` | focal length in mm (default 85) and aperture (default 4): a longer lens and a lower f-stop blur the background more; a person's face (`close` `macro` `portrait` `headshot`) is never shot wider than 50 mm |
| `camera.angle`, `camera.height` | where the camera stands: degrees around the subject, or `'front'` `'3/4'` (on the key's far side: short lighting) `'3/4 broad'` `'profile'` (sentence: `3/4 view`, `three-quarter`, `profile`); and `low` `eye` `high` `top` |
| `camera.handheld` | the operator's hands, 0…1: a breath, a sway and a tremor in pan, tilt and roll, never on a loop — 0 locked off, 1 handheld; default 0.25 on a moving shot with a person in the lead (felt, not seen), 0.6 on the `handheld` move, 0 on `static` and on things |
| `focus` | `'subject'` (a person in the lead: the near eye) `'eye'` `'background'` `'foreground'`, a subject's index, or a track `[[time or '@word', target], …]` — every change is a rack focus. Unwritten, with a person in the lead and a *starred* word in the say, the lens opens on the foreground (or the distance) and racks onto the person 0.25 s before the word |
| `line` | the 180° rule across the cuts: a two-shot of a pair sets their screen sides; a later single of one of them looks just off the lens toward the other's side, from a camera turned 18° that way (unless `angle` or `gaze` is written); a shot that swaps the sides is a build warning. `'cross'`: the crossing is the point (the sides turn from here on); `false`: the rule leaves this shot alone |
| `haze`, `gobo` | 0…1 of light-catching haze, and `blinds` `window` `leaves` between the key light and the subject (light shafts) |
| `exposure` | stops, ±  |
| `protect` | 0…1: how far a skin pixel keeps the light rig's own grade under a `look` (default 0.65: a strong look never turns a face green or grey; `mono` sets 0) |
| `light` (a track) | `[[time or '@word', rig, ease], …]`: the light changes inside the scene — a sunset `[['@start', 'golden'], ['@down', 'twilight'], ['@end', 'night']]`; sun, key, sky, haze, fog and grade blend between the rigs (in linear light), the image-based light in eighths, and a set's lamps come up with the dark |
| `weather` | `'rain'` `'snow'` `'blizzard'` `'mist'` from the first frame, or cues `[['@start', null], ['@rain', 'rain'], …]` (a cue: a kind, a list, `null` for clear, or `{ type, amount, ramp }`): the particles thicken over the ramp (rain 2.5 s, snow 3, mist 4); rain wets a floor over 5 s (its mirror, roughness and clear coat) and the room tone crossfades to rain. Rain, snow and a blizzard are outdoor only |
| `practical` | the set's lamp (`room` `street`) switched: `'@word'` (on there), `{ on, off, flicker: false }` or a list of them; it strikes with a seeded flicker, and its shade or head glows with it |
| `screen` | a phone's screen lights the lead's face from below: `'@word'` or `{ on, off, at: 'face' \| [x, y, z], color ('#a9c8ff'), intensity (1) }` — a small cool light that shimmers as the picture on it changes |
| `cold` | 0…1 (or `true`): breath vapour at every person's mouth and every animal's muzzle, a puff on each breath out and while a word is spoken (on by itself under `weather` snow or blizzard) |

### Engine modules

Every `modules/*.js` is bundled into every video (alphabetically, after the core and before the style) and plugs into the
player through `Reel.extend({ id, order, about, keys, …hooks })` — the hook reference heads the extensions section of
engine.js. A lower `order` runs first and wraps the rest. A scene file may register an extension of its own above `Reel.video`.

| module | order | what it does | reads | hooks |
|---|---|---|---|---|
| `series` | 5 | series — //@series <name> lays series/<name>.json (a bible: cast, set, light, look, music, an opening) under the scene file: a scene's `series: 'opening'` is the bible's template, a shot's subject named after a cast member is that member, a shot without a set or a light takes the bible's | scene `series` | validate |
| `motion` | 10 | motion signatures — //@motion classic \| style \| <style id> and a video-level `motion` give blocks' entrances, the actor, tracks' enter / exit and the camera the style's ease, overshoot, anticipation, settle, twos and stagger; S.move(at, opts), Reel.motion.anticipate / overshoot / follow / arc / hold; the `pulse:` key's checks | video `motion` · meta `motion` | boot, scene, validate |
| `life` | 14 | secondary motion that keeps a settled 2D block scene alive, directed by the narration — `life: 'auto'` (next to `scenes`, or on a scene; `false` turns it off): the content re-frames a step on each new phrase (the camera's hand: the background holds still) and the scene's hero pictures swell on the words the voice leans on; `life: { reframe, accent }` scales a part (0…2) | scene `life` · video `life` | boot, validate |
| `tension` | 15 | the tension curve — `tension: 'rise-break-release'` (a named arc), points [[time, value, ease], …] or a scene's `tension: 0.8`; Reel.tension.at(T), S.tension; it drives the score's intensity, the camera's energy, the entrances, the captions' pop, the texture's accent and the cuts' length | scene `tension` · video `tension` | boot, scene, transition, top, validate |
| `cuts` | 16 | premium cuts and paper folds — transition types fold (a paper fold), curl (a page curl), shape (circle, diamond, blob or a library object grows from a point), liquid (a fluid wipe with a meniscus), zoom (zoom-through with motion blur), flash (a light leak), panels (the picture splits into panels that slide apart), stripes (venetian stripes), each with its own length, ease and sound; a `fold` block (a card that unfolds: gatefold, accordion, corner); a scene's `rack: '@word'` racks the lens's focus onto the figure on the word | scene `rack` | boot, validate |
| `edit` | 17 | the director's eye — `coverage: ['front', '3/4']` (two angles of a scene and an edit between them on the phrases), `punch: 'auto' \| ['@word']` (jump cuts ~1.2× closer on the stressed words), `insert: { at: '@word', dur, block \| object \| shot }` (a B-roll cutaway while the narration runs on); Reel.edit.plan(i) / at(i, t) / cuts() | scene `punch` `coverage` `insert` | boot, world, validate |
| `multiplane` | 18 | real depth — `planes: [{ depth: 0…3, object \| objects \| draw \| block \| track, at, size, blur }]` on a scene or the video move with the camera by their depth (travel × depth, zoom^depth), sorted far to near; `lens: { focus, aperture, bokeh, haze, vignette, grain }` blurs each plane by \|depth − focus\| × aperture (a rack focus as a track or a camera key's focus), opens its highlights into bokeh and tints far planes; text stays sharp | scene `planes` `lens` · video `planes` `lens` | boot, world, validate |
| `droste` | 19 | the video that contains itself — `droste: { frame: 'figure' \| { block: n } \| [x, y, w, h], depth, zoom: 'loop' \| n, rot, lag, sound: 'shepard' }` on a scene or the video draws the world at T into its own frame, recursively, outermost first from one buffer; zoom 'loop' flies one level in over the video (magnified s^(−t/D) about the frame's fixed point), so a //@loop on video's last frame runs into its first, and the Shepard bed rises with it | scene `droste` · video `droste` | boot, world, validate |
| `camera` | 20 | the virtual camera above every 2D scene: named moves (push-in pull-out drift orbit rise descend tilt-up static handheld whip settle), keyframes aimed at marks (look, frame), shake, `continue` across a cut; the background moves at `bgParallax` and never shows an edge, the title and captions stay put. `Reel.camera.at(T)`, `S.cam` | scene `camera` · video `camera` · meta `motion` `loop` | boot, scene, world, validate |
| `beats` | 25 | the music's beat grid — Reel.beats.at(T), S.pulse, Reel.beats.drive; '@beat' '@bar' '@half' '@onset' '@drop' '@section' anchors | meta `music` `beats` `loop` | boot, scene, anchors `@beat` `@bar` `@half` `@onset` `@drop` `@section`, validate |
| `tracks` | 30 | tracks: layers on the video's timeline (an object, a label, a draw() or a block) that live across scene cuts — keyframes, paths, follow-through, cycles; under / over the scene's world or on the hud | video `tracks` · meta `loop` | boot, transition, under, over, post, validate |
| `kinetic` | 35 | kinetic type and acting — a `kinetic` block (or scene key) sets the say's words as moving type on their narration timings (pop slam type wave stack split; *emphasis*, stress measured in the voice, beat snapping; the captions step aside); `actor: { act: 'auto' }` acts the say by rules (think wow point wave count) and `lips` moves the mouth with the voice | scene `kinetic` · meta `narration` | boot, scene, validate |
| `loop` | 40 | loop mode, the picture side: S.cycle(n) / Reel.loop.phase(T, n) and Reel.loop.noise(T, { seed, speed }) close over the video; Reel.loop.audit() names every layer that does not close its cycle (`reely loopqa` measures the seam) | video `loop` · meta `loop` `outro` | boot, scene, validate |
| `reactive` | 45 | audio-reactive visuals — S.audio.level / band / onset / wave / silent read `reely analyze`'s per-frame analysis of the mix and the stems (//@analysis x.audio.json), a pure lookup at the frame's time; `react: { camera: { shake: 'bass' }, block: { scale: 'onset' }, world: { freeze: 'silence' } }` | scene `react` · video `react` · meta `analysis` | boot, scene, validate |
| `morph` | 50 | match cuts and morphs — transition: { type: 'match', from, to } glues the outgoing scene's marked box to the incoming scene's and carries both pictures with it; { type: 'morph', from: 'sun', to: 'globe' } turns one library object into the other over that movement (paths resampled and matched, colours in Lab, the style's brushes); Reel.morph.path(a, b, k) for draw() code and tracks | — | validate |
| `worlds` | 50 | living styles — `worlds: [{ from, to, style, palette, via }]` (global times) or a scene's `world: 'pixel'` hand stretches of the video to other styles; a change is a transition between universes: the same scene painted in both worlds through a mask (bloom, pixelate, paper-tear, scan or any transition), at a cut the cut itself; every style lookup answers per frame | scene `world` · video `worlds` | boot, transition, validate, styleFor, styles |
| `graphics` | 52 | graphics in the world — a `pin` block points a plated label at a 3D anchor of the realistic shot (head, eye, hand, [x, y, z]) projected through its camera on every frame (Reel.real.project), so it moves with the push-in and the operator's hands; `transition: { type: 'into', target: 'head' }` flies the outgoing shot at the target and opens the next scene's diagram out of it through an iris; `captionStyle: 'word'` sets one word at a time; the shot's `graphics: [{ type: 'waveform' }]` (styles/realistic.js) hangs a glowing waveform in the air that moves with the voice | meta `style` `loop` | validate |
| `accents` | 53 | four small premium building blocks — a `ribbon` block (a glowing path that draws itself between two marks, a light running along it), a `mosaic` block (a picture revealed tile by tile), `mesh: 'auto' \| { colors, speed, opacity }` on a scene or the video (an animated gradient mesh behind the scene, closed under //@loop on) and a scene's `spotlight: '@word' \| { at, on, to, radius, dim }` (the frame dims and a pool of light sweeps onto a mark) | scene `mesh` `spotlight` · video `mesh` | boot, under, over, validate |
| `ambient` | 53 | ambient life in a block scene of a 2D style — a hero picture that entered breathes and bobs once settled (≤ 1 %, closing over the video) and rocks once after it lands (one there from the first frame holds still for 2.5 s, then its breath eases in); `ambient: true` adds a few particles in the style's own idiom behind the blocks (unless the scene has its own); `ambient: false` on the video or a scene, or `ambient: { particles, idle, settle }` | scene `ambient` · video `ambient` | under, validate |
| `fx` | 54 | effects that make a stylized scene alive — the `particles` block and a scene's or the video's `particles: { kind, emit, … }` layer (confetti, sparks, bubbles, dust, snow, rain, smoke, steam, stars, petals, leaves, icons; area, fall, rise, point, line, burst on a word, fountain, orbit, attract into a mark: closed-form physics, periodic under //@loop on), the `liquid` block (a container that fills on a word, sloshes, pours, drips, fizzes and grows lava blobs) and light: `shine: '@word'` on any block or a scene's `shine` / `flare` — a specular band that sweeps the shape, a lens flare on a word | scene `particles` `shine` `flare` · video `particles` | under, over, hud, validate |
| `synth` | 58 | Reel.synth — pure, bit-exact DSP on { sr, channels: [Float32Array] }: additive, noise, sub, swell, shepard (closes at its loop point), step, rustle, roomtone, and the sound designer’s blocks tone (five waves, a pitch contour), fm (an operator pair), pluck (Karplus-Strong, tuned), modal (a resonator bank: glass wood metal ceramic), granular (noise grains), sweep (noise through a moving resonant filter); contour (envelopes with curves), room and plate (short reverbs), width (mono-compatible), softclip, passby (doppler), varispeed, reverse, fit, amp, pan, cut (at zero crossings), loop, mix, gain, fade, filter (biquad), normalize, seamless | — | — |
| `instruments` | 59 | Reel.instruments — the genre score’s instruments, kits and mix as pure, bit-exact DSP: electric piano (FM), felt and grand piano, Karplus–Strong guitars and harp, poly synth, supersaw, strings, brass, bells and mallets, chip voices, basses (sub, 808 with glide, reese, finger), a drum kit per genre, chorus, ping-pong delay, reverb, sidechain pump, tape wow, vinyl, glue compression and a limiter; render(score) → a stereo buffer, periodic for a loop | — | — |
| `sfx` | 59 | the designed effects library — seventy sounds synthesised with Reel.synth in families (ui, whoosh, impact, riser, tonal, liquid, paper, glass, pixel, misc), each with a known length, a pitch, a variation dealt round-robin, the tonal ones in the score's key; `//@sfx punchy \| organic \| digital \| cinematic` scores a video with them: every cut by its type, titles, block entrances, counters, liquid, particles bursts, kinetic slams — the material by the style's family, never doubling, on the beat grid | meta `sfx` `style` | validate |
| `sound` | 60 | sound design as data: `sound: { beds, cues, samples }` (Reel.synth buffers, effects, cuts of the narration) on the video's timeline, and the `mix` keys bed duck lanes mute stingers that audio.js reads | scene `sound` · video `sound` · meta `loop` | validate |
| `arrange` | 61 | the score arranged — `//@music … arrange=on` (or `music: { arrange: { feel, drums, bass, motif, sections } }`): sections on bar lines (intro verse build drop breakdown outro; the drop on the tension peak), a chord progression per mood, a quiet synthesised groove with fills, a snare roll, a riser and a crash, a bass line and a two-bar motif that returns; a //@loop on video's arrangement turns back into its first bar (V → I at the seam) | meta `music` | validate |
| `foley` | 62 | automatic foley and spatial sound — `foley: 'auto' \| { density, palette, gain }` listens to the picture (Reel.marks, the camera, the tracks, the cuts, the world changes) and places Reel.synth taps, knocks, ticks, swishes, thumps and air at their exact times on the fx bus, never doubling a sound the video makes; every foley sound (and an sfx, cue or bed with a `source`) is panned where its cause is on screen and placed at its depth; `mix: { spatial: false }` turns that off | video `foley` | validate |
| `musicform` | 63 | music with a form — `music: { form: 'auto' \| [[time, section], …] }` or a scene's `form: 'drop'`: the generative score plays an intro, a build (the filter opening, the arpeggio doubling, a riser), a drop on the tension peak (an impact after a declared silence: a mute of the music bus, or `hush: 'all'`) and the landing; '@drop' and '@section:build' anchors on the score | scene `form` · meta `music` | validate |
| `voicescore` | 64 | the score listens to the narrator — `voicescore: { follow: true }`: the generative score thins its pad and drops the arpeggio under every phrase, plays a pickup into each breath, and resolves a sentence that rises (a question) to a suspended chord and one that falls home (the voice's pitch: window.__VOICE__.pitch); `groove: 'beat' \| 'half'` is `reely narrate --groove`: the stressed syllables on the beat grid | video `voicescore` · meta `narration` `music` | validate |
| `genres` | 65 | music by genre — `//@music genre=lofi key=D tempo=80` (or `music: { genre, key, tempo, feel, energy, swing, instruments: { lead, bass, drums, chords, pad, arp }, progression, melody, motif, sections }`): a genre is an instrument set, grooves, a harmonic language, a melody written by rules and a mix preset, composed as data and rendered by Reel.instruments into the music bus; a written progression or melody is played exactly; the hook returns at the drop, the last bar resolves home (a loop turns back at its seam) | meta `music` | validate |
| `voice` | 65 | narration styles — `//@voice <preset>` (explainer hype calm story news friendly whisper trailer kid british; `dialog`: a host and a guest), a scene's `voice: 'calm' \| { preset, speaker, speed, pitch, energy, pause, style }`, the video's `voices: { host, guest }` and `say: [{ who, text }]` for two people in one scene; directions to the voice inside a say — `[pause 0.4]` `[slow]…[/slow]` `[fast]` `[soft]` `[loud]`, `…`, `*stars*` — are never spoken, shown or counted. `reely narrate` makes the voice (tools/voicestyle.py); a member's `place` pans it through modules/mic.js | scene `dialog` · video `voices` · meta `voice` `narration` | validate |
| `mic` | 66 | where the voice is — `mic: 'auto' \| { proximity, place }` (a scene, or the video): a close mic's low shelf when the realistic camera frames a face, the voice panned where its speaker stands (a shot of two or more, or a scene that asks); `voiceColor: 'inside' \| 'tape'`: the voice inside your head or on a recording — the narration processed per scene in pure JS, crossfaded at the cuts, never louder at its peak | scene `mic` `voiceColor` · video `mic` `voiceColor` · meta `narration` | validate |
| `timewarp` | 95 | time as material — `time: [[clock, world, ease], …]` (freeze, ramp, reverse; { stutter: { at, len, repeats } }) and a scene's `rewind: { at, back, dur }` part the world's time from the clock's: the picture, the music and the effects follow the world (a freeze is a tape-stop, a ramp varispeed), the narration and the captions keep the clock | scene `rewind` · video `time` `rewind` | boot, post, validate, time |
| `colorscript` | 97 | the colour script — `colorscript: 'auto'` (the colour follows the tension curve: calm cool and soft, the peak hot and contrasty, the release warm and light) or keys [[time, { palette, hue, sat, light, temp, grade, accent }, ease], …]: palette slots blended in OKLab and a grade (lift, gamma, gain, contrast, temperature, vignette) on the drawn frame; S.ink re-derived per frame, a label that would drop under 3 : 1 has the grade pulled back over it (reported), the captions keep their chip | video `colorscript` | boot, post, validate |

#### Motion signatures (`//@motion style` moves blocks, the actor, track entrances and the camera by the style; `//@motion <style id>` borrows one; a video-level `motion: { … }` overrides fields)

| style | ease | enter · exit (s) | overshoot · anticipation · settle | follow (s) | cadence | stagger × | entrance | camera |
|---|---|---|---|---|---|---|---|---|
| `blueprint` | ioCubic | 0.6 · 0.4 | 0 · 0 · 0 | 0.1 | ones | 1.1 | fade | ioCubic 0.06 |
| `chalkboard` | outQuad | 0.6 · 0.4 | 0.05 · 0.05 · 0 | 0.12 | twos | 1.1 | fade | ioSine 0.06 |
| `dotmatrix` | outQuart | 0.5 · 0.3 | 0 · 0 · 0 | 0.08 | twos | 0.9 | step | ioCubic 0.07 |
| `flat` | outCubic | 0.45 · 0.3 | 0.16 · 0.06 · 0.42 | 0.08 | ones | 0.9 | pop | ioCubic 0.09 |
| `glass` | outQuint | 0.75 · 0.45 | 0.04 · 0 · 0.3 | 0.12 | ones | 1.1 | bloom | ioSine 0.06 |
| `glossy` | outCubic | 0.5 · 0.32 | 0.22 · 0.08 · 0.5 | 0.1 | ones | 1 | pop | ioSine 0.08 |
| `halftone` | outExpo | 0.42 · 0.26 | 0.24 · 0.14 · 0.4 | 0.08 | twos | 0.8 | pop | ioQuart 0.1 |
| `isometric` | outQuart | 0.5 · 0.3 | 0.1 · 0 · 0.3 | 0.08 | ones | 0.95 | rise | ioCubic 0.07 |
| `lineart` | ioCubic | 0.7 · 0.4 | 0 · 0 · 0 | 0.1 | ones | 1.15 | fade | ioSine 0.05 |
| `neon` | outExpo | 0.5 · 0.3 | 0.04 · 0 · 0 | 0.06 | ones | 0.9 | flicker | ioSine 0.09 |
| `noir` | outQuart | 0.95 · 0.6 | 0 · 0 · 0 | 0.16 | ones | 1.4 | fade | ioQuart 0.045 |
| `origami` | outQuart | 0.6 · 0.38 | 0.06 · 0.05 · 0 | 0.1 | ones | 1.1 | rise | ioCubic 0.07 |
| `papercut` | outQuart | 0.55 · 0.35 | 0 · 0.04 · 0 | 0.07 | ones | 1 | rise | ioQuart 0.07 |
| `pixel` | outQuad | 0.42 · 0.25 | 0.12 · 0 · 0 | 0.08 | threes | 0.85 | step | ioQuad 0.08 |
| `realistic` | outQuint | 0.8 · 0.5 | 0 · 0 · 0 | 0.15 | ones | 1.2 | fade | ioSine 0.06 |
| `retro` | outCubic | 0.5 · 0.33 | 0.12 · 0.06 · 0 | 0.1 | twos | 1 | pop | ioCubic 0.07 |
| `riso` | outExpo | 0.45 · 0.28 | 0.06 · 0 · 0 | 0.06 | twos | 0.85 | stamp | ioQuart 0.07 |
| `space` | outQuint | 0.8 · 0.5 | 0 · 0 · 0 | 0.14 | ones | 1.2 | rise | ioSine 0.07 |
| `stainedglass` | ioSine | 0.85 · 0.55 | 0 · 0 · 0 | 0.15 | ones | 1.25 | bloom | ioSine 0.05 |
| `swiss` | outExpo | 0.42 · 0.25 | 0 · 0 · 0 | 0.05 | ones | 0.7 | rise | ioQuart 0.1 |
| `thermal` | outExpo | 0.55 · 0.3 | 0 · 0 · 0 | 0.05 | twos | 0.8 | fade | ioQuad 0.04 |
| `three3d` | outCubic | 0.55 · 0.35 | 0.12 · 0.04 · 0.4 | 0.1 | ones | 1 | pop | ioSine 0.08 |
| `watercolor` | outSine | 0.95 · 0.6 | 0 · 0 · 0 | 0.18 | ones | 1.3 | bloom | ioSine 0.06 |
| `woodcut` | outQuart | 0.6 · 0.4 | 0.04 · 0 · 0 | 0.12 | twos | 1.15 | stamp | ioCubic 0.06 |

#### Entrances (the signature's `entrance`: what a pop looks like)

| entrance | what it does |
|---|---|
| `pop` | scales up from 0.72 and fades in quickly (the historic pop) |
| `rise` | slides up into place and fades in |
| `fade` | a slow fade with almost no scale |
| `bloom` | spreads out from 0.9 like ink soaking in |
| `stamp` | pressed down onto the page from 1.28 |
| `step` | scales in with no fade (a sprite has no alpha) |
| `flicker` | a tube striking: on, off, on, then steady |

#### Life (`life: 'auto'` next to `scenes` or on a scene; `life: { reframe, accent }` scales a part 0…2; `false` turns it off)

| part | when | what it does |
|---|---|---|
| `reframe` | each new phrase of the say (a pause of 0.18 s or a clause’s end), from 1.1 s to 0.6 s before the end; every 2.4 s without narration | the content sets off to a new framing and slows into it until the next phrase (at most 2.2 s) — 1–5 % in or out by turns and ≈ 1.6 % of the width to one side, the next phrase the other — on the camera’s hand, the background following at 40 %; the first framing is the authored one, and under //@loop on the last step returns to it |
| `accent` | the words the voice leans on: *starred*, then stressed, then long content words — 1.2 s apart, from 0.6 s to 0.4 s before the end | the content kicks 3 % closer and dies back; every settled hero picture (a figure, a comparison’s two, a counter’s icon, a zoom’s source) swells ≈ 5 % and lifts on the word, then settles — with the motion signature’s overshoot, or as a plain swell |

#### Tension arcs (`tension: '<name>'` next to `scenes`; or points `[[time, value, ease], …]`, or a scene's `tension: 0.8`)

| arc | shape | points (share of the video, value) |
|---|---|---|
| `rise-break-release` | climbs to a peak at two thirds, breaks, and settles lower than it started | 0 → 0.25 · 0.64 → 1 · 0.72 → 0.3 · 1 → 0.15 |
| `slow-burn` | starts almost still and builds the whole way, steepest at the end | 0 → 0.1 · 0.85 → 0.85 · 1 → 1 |
| `pulse` | three waves, each higher than the last | 0 → 0.3 · 0.2 → 0.75 · 0.35 → 0.35 · 0.55 → 0.85 · 0.7 → 0.4 · 0.9 → 1 · 1 → 0.5 |
| `hook-hold` | opens on a high hook, holds the middle, lifts again for the ending | 0 → 0.9 · 0.15 → 0.5 · 0.8 → 0.6 · 1 → 0.9 |
| `crescendo` | one straight climb from calm to the peak at the end | 0 → 0.2 · 1 → 1 |
| `decay` | starts at the peak and lets go | 0 → 1 · 1 → 0.2 |
| `steady` | level at 0.5: everything as authored, a fixed reference | 0 → 0.5 · 1 → 0.5 |

#### Transitions (`transition: { type, duration, ease, … }` on the scene the cut leads into; modules/cuts.js adds the premium ones)

| type | length · ease | keys | what it does |
|---|---|---|---|
| `cut` | 0 | — | a hard cut: the new scene is simply there (no sound) |
| `dissolve` | 0.9 · ioCubic | scale, band | an organic noise dissolve (the default when a style names none) |
| `wipe` | the style’s | angle, feather, bands, bandWidth | an angled soft wipe, bands of colour ahead of it |
| `iris` | the style’s | x, y, feather, ring, ringWidth, ringGlow | a circle opens from a point, a glowing ring on its edge |
| `brush` | the style’s | strokes, wet, wetAlpha | broad brush strokes paint the new scene on |
| `tear` | the style’s | tilt, jag, rim, paper, shadow | the top sheet is torn away |
| `push · slide` | 0.9 · ioCubic | dir, shadow | the pictures move (engine.js): see "Cuts that move" |
| `match · morph · into` | 0.9 · ioCubic | from, to · target, stop | the cut hides in a movement (modules/morph.js, modules/graphics.js) |
| `dots · pixels · blinds · clock · scan · split · diamonds` | the style’s | gap · cell · slats, vertical · — · line, lineWidth · vertical · gap | the kit’s masks (styles/_kit.js), for a style built on the kit or a genome: dots, pixels, slats, a clock hand, a scan line, two doors from the middle, diamonds |
| `fold` | 1.15 · ioSine (a signature’s under //@motion style) | dir, crease, paper, shadow | the outgoing picture folds in half along a crease like paper (a lit front, the back of the sheet, a shadow), then the folded half-sheet lifts and leaves |
| `curl` | 1.05 · ioCubic (a signature’s under //@motion style) | from, paper, shadow | a page curl: a corner of the outgoing picture peels back over the page and off it, the new scene under it |
| `shape` | 0.95 · ioCubic (a signature’s under //@motion style) | shape, at, color, spin | the new scene grows through a shape from a point (circle, diamond, blob, or a library object), a band of colour just ahead of it |
| `liquid` | 1.2 · ioSine (a signature’s under //@motion style) | dir, color, color2, waves | a fluid wipe: two waves of colour with a lit meniscus and droplets rise through the frame, the new scene in the last |
| `zoom` | 0.8 · linear | at, amount, blur | zoom-through: the camera rushes into the outgoing picture and the incoming one pulls out of the same point, with motion blur and a breath of light |
| `flash` | 0.8 · linear | color, color2, peak | a light leak: warm light flares in from the edges of the frame and blooms, the new scene under its brightest moment |
| `panels` | 0.95 · linear (a signature’s under //@motion style) | count, dir, color | the outgoing picture splits into panels that slide apart, alternate ones each way, the new scene settling in behind them |
| `stripes` | 0.95 · linear (a signature’s under //@motion style) | count, angle, color | venetian stripes: the new scene slides in stripe by stripe from alternating sides, a stripe of colour leading each |

```js
transition: { type: 'fold', dir: 'left' }                     // the old picture folds in half like paper and leaves
transition: { type: 'curl', from: 'bottom-right' }             // a page curl
transition: { type: 'shape', shape: 'star', at: [540, 900] }   // the new scene grows through a star
transition: { type: 'liquid', dir: 'up', color: 2 }             // a fluid wipe in palette colour 2
transition: { type: 'zoom', amount: 3 }                          // zoom-through
transition: { type: 'flash' }  ·  { type: 'panels', count: 3 }  ·  { type: 'stripes', count: 7, angle: -12 }
```

#### The edit inside a scene (`punch`, `coverage`, `insert` on a scene; times are scene-local seconds or word anchors)

| key | default | what it does |
|---|---|---|
| `punch` | — | `'auto'` · `['@word', 3.2, …]` · `{ at, zoom, hold, on, gap, max }`: a jump cut closer on a word, held to its phrase's end, then a jump back out; two held into each other step in deeper (at most 1.6×) |
| `punch.at` | 'auto' | `'auto'`: *starred* words, then the voice's stressed ones, then long content words — not in the first 0.6 s or the last 0.8 s, `gap` apart, one per 3.5 s at most (`max`) |
| `punch.zoom · hold` | 1.2 · 'phrase' | 1.05…1.6 closer · `'phrase'` (to the end of the word's phrase, 0.6–2.5 s) or seconds |
| `punch.on · gap · max` | 'figure' · 2 · dur / 3.5 | what a 2D punch zooms about (a realistic punch lengthens the lens: the camera stays) · the fewest seconds between automatic punches · how many at most |
| `coverage` | — | `['front', '3/4']` or `{ angles, cut, min, max }`: two to four angles of the scene, the edit cutting between them in turn (the first opens the scene) |
| `coverage.angles` | required | realistic: a view (`front` `3/4` `3/4 broad` `profile`, degrees), a size (`wide` … `headshot`) or `{ angle, size, lens, height }` — the 3D camera moves; other styles: `wide` `medium` (1.3×) `close` (1.6×) about the figure, or `{ zoom, on }` |
| `coverage.cut · min · max` | 'auto' · 1.5 · 4.5 | `'auto'`: in the pause before a phrase, every shot at least `min` s, a shot over `max` s split on its stressed word; or a list of times |
| `insert` | — | `{ at, dur \| to, block \| object (+ label) \| shot }` or a list: a B-roll cutaway — the world is the insert from `at` (default 1.2 s long) while the narration, the title and the captions carry on |
| `insert.block · object · shot` | — | a block on the scene's background, filling the stage and settled on the cut (its own `at` / `land` time it) · a library object as a figure (with `label`) · realistic: another shot, a sentence or an object as a scene's |

#### Planes (`planes: [ … ]` on a scene, or next to `scenes` with global times)

| key | default | what it does |
|---|---|---|
| `depth` | required | 0 (infinity) … 1 (the content: the scene itself is plane 1) … 3 (close foreground); under a camera it travels × depth and zooms ^depth (the style's background is the farthest plane, at bgParallax) |
| `object · objects · draw · block · track` | one of them | `object` a library name (a sprite, moved as a bitmap) · `objects` [{ object, at, size, flip, params, colors, alpha }, …] · `draw(ctx, S, plane)` in frame coordinates as authored · `block` { type, … } on the scene's clock (scene planes only) · `track` 'id': one of the video's tracks shown on this plane |
| `at, size` | the frame centre · 420 | where an object stands (frame px, the camera at rest) and how large |
| `id` | — | a name: the lens's focus and a camera key's focus can name it |
| `from, to, fade` | always · 0.35 s | when it is there (scene-local on a scene, global at video level) and how long it takes to come and go |
| `blur` | 'auto' | 'auto' (the lens decides) · px (fixed) · false (always sharp) |
| `alpha, flip, params, colors` | 1 · false | as for S.obj |

#### The lens (`lens: { … }` on a scene, or next to `scenes`; a scene's own replaces the video's, `lens: false` turns it off)

| key | default | what it does |
|---|---|---|
| `focus` | 1 | the depth in focus: a number, 'figure' (1), 'near', 'far', a plane's id — or a rack focus [[time, target, ease], …] (a camera key's `focus` racks it too) |
| `aperture` | 0.5 | 0…1: a plane blurs by \|depth − focus\| × aperture × 24 px (at most 64); 0 keeps everything sharp |
| `bokeh` | 'disc' | 'disc' · 'hex' · false: a blurred plane's isolated highlights open into shapes the size of its blur |
| `haze` | — | { color (the page colour), amount 0…1 }: a plane at depth d < 1 is tinted toward the colour by amount × (1 − d) — aerial perspective |
| `vignette` | 0 | 0…1: darker corners |
| `grain` | false | 0…1: film grain (every pixel moves: the encoder pays for it) |

#### How a style's planes read out of focus (`style.planes = { blur }` wins over this table; any other style: blur)

| style | blur | what it does |
|---|---|---|
| `origami` | shadow | paper layers: every plane stays sharp and casts a cut-out shadow 6 + \|depth − focus\| × aperture × 14 px down-right on what lies behind it |
| `papercut` | shadow | paper layers: every plane stays sharp and casts a cut-out shadow 6 + \|depth − focus\| × aperture × 14 px down-right on what lies behind it |

#### Camera moves (`camera:` on a scene, or the video with global times)

| move | amount | ease | what it does |
|---|---|---|---|
| `push-in` | 0.08 | ioSine | slowly closer: the zoom grows by `amount` about `origin` (default: the middle of the stage) |
| `pull-out` | 0.1 | ioSine | starts `amount` closer and opens out to the authored framing |
| `drift` | 0.06 | ioSine | a sideways glide of `amount` × the frame width, centred on the authored framing (`dir`: left right up down) |
| `orbit` | 0.05 | ioSine | a slow arc: an `amount` × width glide on a shallow curve, a roll of 2° and a slight swell (`dir`: left right) |
| `rise` | 0.05 | ioSine | crane up: the world sinks by `amount` × width, centred on the authored framing |
| `descend` | 0.05 | ioSine | crane down: the world rises by `amount` × width, centred on the authored framing |
| `tilt-up` | 0.1 | ioCubic | from the ground up to the subject: starts `amount` × width low and lands on the authored framing in 2.4 s |
| `static` | — | linear | locked off — a decision, not an absence; carries a `shake` |
| `handheld` | 0.008 | linear | a breathing handheld frame: a seeded low-frequency sway of `amount` × width and a fraction of a degree (`seed` varies it) |
| `whip` | 0.5 | outQuint | a fast pan that lands: the world arrives from `dir`, `amount` × width away, in 0.55 s — cut into it |
| `settle` | 0.08 | spring | overshoot and come to rest: the camera lands `amount` closer, dips past the framing once (at ≈ 0.5 s) and settles in 1.6 s |

#### Camera keys

| key | what it does |
|---|---|
| `move, amount, ease, from, to` | a named move, how far, its curve and when (default: the scene's whole time on screen; whip, settle and tilt-up are short gestures from `from`) |
| `origin` | push-in / pull-out / settle zoom about it, orbit circles it: a target — 'figure', a label's text, { block: 1 }, [x, y] (default: the middle of the stage) |
| `dir` | drift, whip: left right up down · orbit: left right |
| `keys / [[time, { x, y, zoom, rot, look, frame, fill }, ease], …]` | keyframes: x, y the world point at the frame centre, zoom 0.5…4 (1 = as authored), rot in degrees; look aims at a target, frame aims and zooms so it fills `fill` (0.7) of the frame width; the ease shapes the segment into the key |
| `shake` | [[time, strength 0…1, seconds], …] — seeded, decaying, the same every render; video-level shakes add to every scene |
| `bgParallax` | the background's share of the travel (default 0.35): it is scaled just enough that its edge never shows |
| `'continue'` | the previous scene's move runs on through this scene at the same speed: one gesture, continuous over the cut |
| `seed` | varies the handheld sway and the shakes |
| `blur` | motion blur on fast moves (whips, shakes): the shutter, 0…1 of a 1/24 s frame (default 0.5); false for none |
| `focus` | on a key: where the scene's `lens` focuses from there (a rack focus, eased like the key) — a depth 0…3, 'figure' or a plane's id (modules/multiplane.js); the camera itself does not move for it |
| `crop` | true: the camera crops on purpose — on a key (`[1.5, { zoom: 4, look: 'figure', crop: true }]`) for the moves into and out of it, on the camera object for all of it. The layout QA then lets a figure leave the frame and the safe zones (and lie under the title and captions once it has); text is never exempt |
| `pulse` | `0.03` or { amount, sub: 'beat' \| 'bar' \| 'half' \| 'onset', decay, attack }: the zoom punches in on the music's pulse (Reel.beats.drive; at most 0.3 either way: a negative one pulls out on the beat); on the video's camera it pulses every scene without a pulse of its own. Needs a beat grid |

```js
camera: 'push-in'
camera: { move: 'whip', from: '@boom-0.2', dir: 'left' }
camera: [['@start', { zoom: 1 }], ['@drops', { frame: 'figure', fill: 0.45 }, 'ioCubic'], ['@end', { look: 'tiny drops', zoom: 1.3 }]]
camera: { move: 'static', shake: [['@boom', 0.8, 0.6]] }
camera: [['@start', { zoom: 1 }], ['@sun', { zoom: 4, look: 'figure', crop: true }, 'ioCubic']]   // a crop on purpose

// the layout QA judges the frame the viewer sees: a label the camera carries into a margin is an error at that time
```

#### Camera and the styles (a style module can say it itself: `camera: { decorate, bgParallax, snap, bitmap, frame }`)

| style | decorate | what its decoration is |
|---|---|---|
| `blueprint` | on the lens | registration crosses at three frame corners, a set-square mark on the left ruler · on the lens too: the ruled border and its ticks (56 px); only the picture inside it moves |
| `chalkboard` | in the world | chalk doodles drawn on the board |
| `dotmatrix` | on the lens | corner brackets and a scale with its reading on the left edge: the display bezel |
| `flat` | in the world | confetti floating in the margins of the place |
| `glass` | in the world | glass bubbles drifting up the margins · baked at 1×: soft past 2× zoom |
| `glossy` | in the world | glints sparkling beside the scene · baked at 1×: soft past 2× zoom |
| `halftone` | on the lens | comic speed lines centred on the frame (sparks in its margins) · on the lens too: the panel border (29 px); only the picture inside it moves |
| `isometric` | in the world | little blocks bobbing in the margins of the diorama |
| `lineart` | in the world | pen doodles in the margins: a plus, a ring, a squiggle |
| `neon` | on the lens | two light trails circling the frame edge |
| `noir` | on the lens | rain streaks and fog glows over the whole frame: weather on the lens |
| `origami` | in the world | paper birds crossing the sky |
| `papercut` | in the world | paper scraps tumbling down the margins · baked at 1×: soft past 2× zoom |
| `pixel` | in the world | plus-shaped sparkles in the margins · moves in whole 12-px art pixels, its 1× plate scaled nearest-neighbour; never rolls, never smears |
| `realistic` | on the lens | dark grades behind the title and the captions · the shot is the whole picture: a shake moves all of it (bgParallax 1); its own lens makes the moves |
| `retro` | in the world | an atom emblem printed in a margin |
| `riso` | in the world | loose one-ink marks in the margins, printed off register |
| `space` | on the lens | a dark grade behind the title and a gold rule under it |
| `stainedglass` | in the world | dust motes drifting in the light · on the lens too: the lead border of the window (16 px); only the picture inside it moves |
| `swiss` | on the lens | crop marks in the corners, the head rule and the folio (this scene of the video, a row of squares) in the top margin |
| `thermal` | on the lens | the tear bar's teeth along the top and a printed cut line at the foot: the printer's mouth |
| `three3d` | on the lens | dark grades behind the title and the captions |
| `watercolor` | in the world | paint splatters on the paper · baked at 1×: soft past 2× zoom |
| `woodcut` | in the world | birds crossing the sky · on the lens too: the paper margin and the ruled edge of the print (48 px); only the picture inside it moves |

#### Track keys (`tracks: [ … ]` next to `scenes`; every time is on the video's timeline)

| key | default | what it does |
|---|---|---|
| `id` | required | a name, unique: `follow`, `Reel.tracks.state(id, T)` and the layout QA name the track by it |
| `from, to` | 0 · the video's end | global times: seconds, `'3:@word'` (scene 3, counted from 1), `'3:1.5'`, `'@start'`, `'@end'`, `'@bar#4'` (the beat grid, counted over the video) |
| `layer` | 'over' | `'under'` · `'over'` · `'hud'` — where it is painted (the next table) |
| `depth` | 1 | world layers under a camera: 1 moves with the content, 0 is at infinity, 2 is foreground (zoom^depth, travel × depth); a hud track has none |
| `object · text · draw · block` | one of them | what it shows: `object` a library name, painted once into a sprite and moved as a bitmap · `text` a label that fits itself · `draw(ctx, K)` your own paint (return { x, y, w, h } or call K.mark, for the QA) · `block` { type: 'counter', … } on the track's own clock (seconds since `from`), in block.box or block.slot of the stage |
| `size, color, colors, params, textStyle, sprite` | 180 (object) · 56 (text) · sprite: true | px; a colour or a palette role; the object's colour slots; its parameters; a text track's { size, color, font, weight, maxWidth, maxLines, minSize, lineHeight, align, plate, accent }; sprite: false paints an object live on every frame |
| `keys` | — | { x, y, scale, rot, alpha, k }: a number, or keyframes [[time, value, ease], …] (ease 'ioCubic'); x, y and scale may name a layout-QA mark { at: 'figure' or words of a label, scene: N, nth, when } — "fly to the sun of scene 3"; k is the drawing progress 0…1 |
| `path, along, orient` | along: from → to, 'ioSine' · orient: false | a smooth spline through [x, y] points (or marks); along [[time, 0…1, ease], …] is how far along it; orient: true turns the track to its direction of travel. No keys.x / keys.y beside it |
| `cycle` | — | { x \| y \| scale \| rot \| alpha: { amp, period, phase } }: amp · sin(2π (t / period + phase)) on top of the keys (`beats` instead of `period` with the beat grid); a number n runs K.p n times over the track's life. Under //@loop on every period closes over the video |
| `enter, exit` | enter 'pop' 0.45 s from `from` · exit 'fade' 0.35 s, ending at `to` | 'pop' 'fade' 'scale' 'none', or { type, at, dur }. A track that lasts to the video's end exits 'none'; under //@loop on one that is there at 0 s enters 'none' |
| `follow` | lag 0.12 s | { track: 'id', lag } or 'id': trails the leader by `lag` seconds, smoothed (it cuts the corners the leader turns); keys.x / keys.y are offsets from there |
| `sfx` | at: 'enter' | [{ at: 'enter' \| 'exit' \| <time>, fx: 'pop', gain, pitch, pan }]: joins the video's sound effects |
| `pulse` | — | `0.06` or { amount, sub: 'beat' \| 'bar' \| 'half' \| 'onset', decay, attack }: its scale breathes with the music's pulse (Reel.beats.drive); needs a beat grid |

#### Track layers

| layer | where it is painted | what a camera does to it |
|---|---|---|
| `under` | in the world, right after the background: beneath the actor, the blocks, draw() and the title. It covers nothing (the contrast check judges a label over it) | moves it at its `depth`: 1 with the content; 0 at infinity — it rolls and shakes with the camera but neither travels nor zooms; 2 twice the travel |
| `over` | in the world, above the actor, the blocks and draw(), beneath the title: its figure on a block label is a layout error. A mask transition (wipe, dissolve, iris, …) draws it in both pictures; one that moves the pictures — push, slide, match and morph, a cut that says `moves: true`, or a function registered with `.moves = true` — holds it out of both and draws it once over the composite | the same as under |
| `hud` | on the frame, once per frame: above the title, beneath the texture pass and the captions (its figure on the title is a layout error) | nothing: it is screen-fixed |

```js
tracks: [
  { id: 'moon', object: 'moon', layer: 'under', depth: 0.4,
    keys: { x: [['@start', 860], ['@end', 220, 'ioSine']], y: [['@start', 700], ['4:@falls', 420, 'outCubic']] } },
  { id: 'trail', object: 'star', size: 90, follow: { track: 'moon', lag: 0.2 }, keys: { y: 90 } },
  { id: 'count', from: '2:0', to: '4:@end', block: { type: 'counter', to: 100, dur: 6, unit: 'metres', at: 0.3 } },
  { id: 'tag', text: 'one path', layer: 'hud', from: '3:0', sfx: [{ at: 'enter', fx: 'pop' }], keys: { x: 540, y: 1250 } },
]

// a track is a function of the video's time: the same in both pictures of a cut, so it never jumps
```

#### Kinetic type (`block: { type: 'kinetic', style }` or a scene's `kinetic: 'slam'`; the scene shows no captions unless the block says `captions: true`)

| style | how a word arrives |
|---|---|
| `pop` | each word pops up in place as it is said (the motion signature’s pop) |
| `slam` | each word slams down from twice its size; an emphasised one jolts the whole page |
| `type` | typewritten: the letters arrive across the word’s own duration, a cursor after them |
| `wave` | each word rises into place and the line keeps a slow wave running through it |
| `stack` | one short line at a time, each sized to fill the stage’s width, stacked down the stage |
| `split` | each word arrives in two halves — the top from the left, the bottom from the right — that meet |

#### Acting rules (`actor: { act: 'auto' }`: the pose track from the say, earlier rules win; a gesture starts 0.25 s before its word, lasts 1.2 s at least, and the actor rests in idle when the next is over 0.6 s away; `pose:` written on the actor wins)

| rule | when | pose |
|---|---|---|
| `greeting` | a word: hi hello hey welcome greetings howdy bye goodbye | wave |
| `list` | a list's items: first firstly second secondly third thirdly…, or a series "a, b and c" | count1 · count2 · count3 in turn (point where the style has none) |
| `question` | a sentence ending in ? (its first word to its last) | think |
| `exclamation` | a sentence ending in ! (its first word to its last) | wow |
| `emphasis` | an emphasised (*starred*) word | wow |
| `pointing` | a word: you your youre yours yourself this these here look see | point |

#### Lip-sync visemes (`actor: { lips: true }`, the default with act: 'auto', and a realistic person's `lips: true`; between words the mouth is the pose's; a vowel opens as wide as the voice is loud)

| viseme | from the phonemes (`reely narrate` aligns them; first choice) | with audio (level, spectral centroid) | without audio (letters) |
|---|---|---|---|
| `closed` | p b m | level under 0.1 | m b p |
| `round` | u: U O: w, and the round half of oU aU OI | centroid under 1100 Hz | o u w |
| `wide` | i: I e E eI; s z S Z tS dZ T D on the teeth | centroid over 2300 Hz | e i y |
| `open` | a A: @ V 3: aI; f v (lower lip on the teeth) and the other consonants a little | anything else, as wide as the voice is loud | a (and, a little, every other letter) |

#### World changes (`worlds: [{ from, to, style, palette, via }]`, a scene's `world:`; `via` — or `out`, back to the video's style — takes these and every transition type)

| via | default length | what it does |
|---|---|---|
| `bloom` | 1.6 s | ink soaking through: the new world spreads from seeded blots with frayed edges and a darker tide line (opts: blots, rim) |
| `pixelate` | 1.2 s | the old world resolves into blocks, the blocks turn into the new world, and shrink until it is sharp (opts: block) |
| `scan` | 1 s | a CRT line: a bright beam sweeps the frame and the new world is on the tube behind it (opts: color, dir up \| down) |
| `paper-tear` | 1.1 s | the old world's sheet is torn away (the engine's tear; alias tear — opts: tilt, jag, rim, paper, shadow) |

#### The mask a world arrives through when its `via` is not written (by the style it enters; any other: dissolve)

| style | via |
|---|---|
| `blueprint` | wipe |
| `chalkboard` | brush |
| `dotmatrix` | scan |
| `flat` | iris |
| `glass` | wipe |
| `glossy` | iris |
| `halftone` | paper-tear |
| `isometric` | isotiles |
| `lineart` | scan |
| `neon` | scan |
| `origami` | paper-tear |
| `papercut` | paper-tear |
| `pixel` | pixelate |
| `retro` | scan |
| `riso` | blinds |
| `stainedglass` | bloom |
| `swiss` | columns |
| `thermal` | scan |
| `watercolor` | bloom |
| `woodcut` | paper-tear |

#### Pin anchors (`block: { type: 'pin', text, to }` in a realistic video; `{ subject: n, part, offset: [x, y, z] }` for another subject or a nudge, a point `[x, y, z]` in metres; in a 2D style `to: [x, y]` in frame px)

| anchor | where |
|---|---|
| `subject` | the subject’s point of interest (its focus: a person’s upper chest, an animal’s head) |
| `head` | the head (a person’s face; an animal’s head) |
| `face` | the same as head |
| `eye` | the eye nearest the lens |
| `eyes` | between the two eyes |
| `hand` | the subject’s right hand (the middle knuckle) |
| `right hand` | the subject’s right hand |
| `left hand` | the subject’s left hand |
| `chest` | the chest (the spine under the collarbones) |
| `hips` | the hips |
| `feet` | the ground under the subject |
| `waveform` | the middle of the shot’s first waveform (shot.graphics) |

#### Graphics in the shot (`shot: { …, graphics: [{ type: 'waveform', … }] }`, //@style realistic; sentence: `a glowing waveform`)

| key | what it does |
|---|---|
| `at` | where it hangs: 'front' (default: before the lead subject's chest, toward the lens), 'beside', 'above', or [x, y, z] in metres |
| `width` | metres across (default 0.6) |
| `height` | metres from crest to trough at full voice (default 0.22) |
| `color` | its light (default '#7fdcff') |
| `glow` | how bright, 0…4 (default 1.6): its core blooms and haloes in the lens |
| `light` | how much it lights the haze and what is near, 0…2 (default 1; a set’s practical lamp or a glowing subject wins) |
| `from` | when it appears (a time or a word anchor; default: there from the first frame) |
| `to` | when it fades away (default: the scene’s end) |
| `turn` | degrees it turns about the vertical (default: square to the lens) |
| `audio` | what it listens to: 'voice' (the narration's measured level; without audio, its words' timings) |

#### Into the diagram (`transition: { type: 'into', target, to, stop, duration }` on the scene the cut leads into)

| key | what it does |
|---|---|
| `target` | what the outgoing camera flies at: a 3D anchor of a realistic shot (default 'head'; a pin's anchors), or a layout mark of a 2D scene ('figure' default, a label's words, { block: n }, [x, y]) |
| `to` | the incoming scene's mark that opens out of it, read on its first frame (default: its figures, else the stage's middle) |
| `stop` | metres short of the target the camera comes to rest (realistic; default: a head fills the frame) |
| `duration` | seconds of the cut (default the style’s, at least 0.9 s is good); the outgoing scene runs on past its end while it plays |

#### Big captions (`captionStyle: 'word'` — one word at a time — or `'phrase'` — two or three; `{ mode, … }` next to `scenes`; a style's own defaults: its `captionStyle.word`)

| key | what it does |
|---|---|
| `mode` | 'word': the word being said, alone · 'phrase': a group of two or three words (never across a comma, a sentence end or a pause), the one being said in the highlight and a little larger · 'chip': the default chip of a few words |
| `size` | the type size in px (default 118, a group 92; a long word or group shrinks to fit 840 px) |
| `upper` | true: in capitals |
| `color` | the words' colour (default white) |
| `highlight` | the colour of a *starred* word (one word at a time) or of the word being said (a group), and of the emphasis mark (default the style's caption highlight, else //@ui; lifted until it reads 4.5 : 1 on the outline) |
| `mark` | how a *starred* word is marked: 'underline' (default: a stroke drawn under it as it is said) · 'box' (a plate in the highlight behind it, the word in ink) · 'none' |
| `scale` | a group: how much larger the word being said is set, 1…1.4 (default 1.12; 1: only its colour changes) |
| `pop` | how hard each word or group pops in, 0…1.5 (default 1; the tension curve drives it) |
| `outline` | the dark outline, × the size (default 0.16) |
| `plate` | true: the style's caption chip behind the words instead of the outline |
| `maxWords · maxChars` | a group: at most this many words (3) and letters (16) |
| `y` | the centre of the type (default: on the caption line, its bottom at y 1500) |

#### Gradient mesh (`mesh: 'auto'` or `{ … }` on a scene, or next to `scenes` for every scene; a scene's `mesh: false` turns the video's off there)

| key | default | what it does |
|---|---|---|
| `colors` | [0, 3, 'accent', 4] | two to six palette roles or colours: the first is the ground, the others drift over it as soft fields |
| `speed` | 0.5 | 0…4: how fast the fields drift (1: a cycle in 24 s; 0: still). Under //@loop on a whole number of cycles fits the video |
| `opacity` | 0.92 | 0…1 over the style's own background (the style's ground, its tiles and scenery, shows through what is left) |
| `points` | 5 | how many colour fields, 3–9 |
| `seed` | 0 | another layout of the fields |
| `from · to` | the whole scene | a scene's mesh only: when it fades in and out (seconds or word anchors) |

#### Spotlight (`spotlight: '@word'` or `{ … }` on a scene; a list for several)

| key | default | what it does |
|---|---|---|
| `at` | 0.4 s | when the frame starts to dim and the light sweeps in (seconds or a word anchor) |
| `on` | 'figure' | what it lands on: 'figure', a label's words, { block: n } or [x, y] |
| `to · toAt` | — · 1.1 s after it lands | a second mark the light moves on to, and when |
| `radius` | the mark's size × 0.72, at least 220 | px of the pool of light |
| `dim` | 0.62 | 0…1: how dark the rest of the frame gets |
| `dur · hold` | 0.6 · 2.2 | seconds it takes to come and to go · seconds it stays ('end': to the cut) |
| `color · soft` | 'white' · 0.45 | the tint of the light inside the pool (false: none) · how soft its edge is, 0.05…1 |

#### Particle kinds (`kind:` of a `particles` block, or of a scene's or the video's `particles: { … }` layer)

| kind | what it is | emitter · count · life · size · speed |
|---|---|---|
| `confetti` | paper squares and strips in the palette that tumble (they flash as they turn), flutter and sway | fall · 140 (burst 170) · 4.5 s · 16–30 px · 140–230 px/s |
| `sparks` | hot streaks that shoot, arc under gravity and cool from white through the accent | fountain · 180 (burst 160) · 0.5–1.2 s · 1.8–4.4 px · 700–1550 px/s |
| `bubbles` | glassy bubbles with a rim and a highlight that rise and wobble | rise · 36 (burst 40) · 6 s · 10–44 px · 90–210 px/s |
| `dust (`motes`)` | motes that drift slowly and glint in the light | area · 110 (burst 60) · 4–9 s · 2–7 px · 4–22 px/s |
| `snow` | soft flakes that fall and sway, the near ones larger, faster and softer | fall · 240 (burst 120) · 9 s · 3–15 px · 60–160 px/s |
| `rain` | thin streaks that fall fast and slanted | fall · 200 (burst 120) · 2 s · 1.6–3.4 px · 1500–2100 px/s |
| `smoke` | billows that roll up from a point — lit on one side, in shade on the other — curl, swell and thin out | point · 38 (burst 20) · 2.4–4.4 s · 84–140 px · 60–125 px/s |
| `steam` | white wisps that rise fast from a point and vanish | point · 20 (burst 14) · 1.6–2.8 s · 60–110 px · 90–170 px/s |
| `stars (`twinkles`)` | four-pointed glints that flare and fade in place | area · 46 (burst 40) · 1.1–2.4 s · 14–40 px · 0–8 px/s |
| `petals` | petals that drift down, turning over and over in a breeze | fall · 60 (burst 60) · 9 s · 32–58 px · 80–150 px/s |
| `leaves` | leaves with a midrib that tumble down in a breeze | fall · 34 (burst 40) · 9 s · 44–78 px · 90–170 px/s |
| `icons` | any library object (`object`, or `objects: [...]`) emitted as particles — hearts, stars, coins of the style | fall · 18 (burst 26) · 7 s · 48–90 px · 110–190 px/s |

#### Emitters (`emit:`)

| emit | where the particles come from |
|---|---|
| `area` | anywhere in the area, moving at `speed` toward `angle` ± `spread` |
| `fall` | from above the area's top edge, falling through it (wider upwind, so a wind never empties a side) |
| `rise` | from below the area's bottom edge, rising through it |
| `point` | from `origin` [x, y] (default: the middle of the area’s foot), toward `angle` ± `spread` |
| `line` | from anywhere along `line: [[x0, y0], [x1, y1]]` |
| `burst` | all at once at each `burst` time ('@word', a list): out of `origin` in every direction (`spread` 180), slowed by drag |
| `fountain` | a jet up out of `origin` (angle −90, spread 32) that falls back under gravity |
| `orbit` | around `center` (default the area’s middle) at `radius` px (a ring ± 15 %), `tilt` 0…1 flattening it into an ellipse; the far half dimmer |
| `attract` | drawn into `target` — a mark ('figure', a label's words, { block: n }) or [x, y] — from the area around it, on a curving path, arriving as they end (`glow`: a light where they land) |

#### Particle layers (`particles: { kind, …, layer }` on a scene — scene-local times — or next to `scenes` — global times; a list for several)

| key | what it does |
|---|---|
| `layer` | 'back' (behind the actor and the blocks; the default for the kinds that fill the air) · 'front' (over them; the default for bursts, confetti, sparks and icons) · 'hud' (over the title) |
| `from · to` | when the field starts (it fades in, full: prewarmed) and when it stops emitting |
| `area` | default: the whole frame for `area` `fall` `rise` fields, the stage for the rest; { x, y, w, h }, 'stage' or 'frame' |
| `…` | every key of the `particles` block (kind, emit, count, …) |

#### Containers (`container:` of a `liquid` block)

| container | what it is |
|---|---|
| `glass` | a tumbler: a little wider at the mouth, a thick base |
| `beaker` | a lab beaker: straight sides, a spout, graduation marks |
| `flask` | an Erlenmeyer flask: a narrow neck over a cone |
| `bottle` | a bottle: a neck, round shoulders, a straight body |
| `jar` | a jar: a wide rounded box |
| `tank` | a tank: a wide box with square corners |
| `round` | a round-bottomed flask: a neck over a sphere |
| `none` | no container: blobs and drops float in the box |

#### Shine and flare (`shine: '@word'` or `flare: '@word'` on any block; a scene's `shine: { on: 'title' | 'blocks' | n, at }`, `flare: { at, on }`)

| key | what it does |
|---|---|
| `shine` | a specular band that sweeps across the block's own shape (drawn again into a buffer, the band laid only where it has paint), a glint at its corner as it leaves: `'@word'` or { at, dur (0.9 s), width (0.16 of the diagonal), angle (24°), color, strength (0.85), glint, every, repeat } |
| `shine.on` | a scene's shine: 'blocks' (every block: the default), a block's number (from 1), or 'title' (the title's letters) |
| `flare` | a lens flare: a bloom, a starburst of rays, an anamorphic streak, a halo and ghosts along the line through the frame's centre — `'@word'` or { at, on (a scene's: 'figure', a label's words, { block: n }, [x, y]), dur (1.3 s), size (300 px), color, rays (12), streak, ghosts, strength } |

#### Effects palettes (`//@sfx <name>`; the four designed ones score the video from the library below — every other value sounds as it always did)

| //@sfx | what it is |
|---|---|
| `(none) · classic` | the style's own cut and title sounds and the director's seeded accents (with `arrange=on` the default is `subtle`) |
| `subtle` | the soft palette: soft clicks, air, soft pops, a quiet chime, 20 % lower, out of the voice’s band |
| `off` | no automatic effects (the video’s own `sfx` still play) |
| `punchy` | tight and forward: snaps, punches and pops — for ads and fast explainers — cut whooshShort · title popSoft · land impactPunch · count chimeUp · slam slamType · turn riserMid → impactSlam |
| `organic` | wood, paper, water and plucked strings: warm, nothing electronic — for nature, food, craft — cut whooshAiry · title impactKnock · land impactKnock · count notify · slam impactThud · turn swellReverse → impactThud |
| `digital` | clean synthetic ui: bells, ticks, zaps — for tech, apps, data — cut whooshSnap · title uiSelect · land uiToggleOn · count uiSuccess · slam impactPunch · turn riserTone → impactSub |
| `cinematic` | long air, sub and tails: few sounds, each with weight — for stories and trailers — cut whooshLong · title impactThud · land impactThud · count chimeLand · slam impactSlam · turn riserLong → impactBoom |

#### The material of a style under a designed palette (the slots it owns; every other slot is the palette’s)

| material | styles | slots |
|---|---|---|
| `paper` | papercut origami watercolor halftone blueprint swiss thermal | cut paperSlide · land paperFlip · item uiTick · unfold paperFold · lens paperSlide |
| `electric` | neon dotmatrix | cut electricZap · title neonFlicker · land uiToggleOn · item uiTick · shine neonHum |
| `pixel` | pixel retro | cut blipDown · title pixelJump · land blipUp · item uiTick · countLand coin · burst powerUp · slam pixelHit · badge blipUp |
| `glass` | glass glossy stainedglass | title glassTap · land glassTap · item glassTap · countLand glassClink · shine glassTap |
| `wood` | chalkboard woodcut isometric | title impactKnock · land impactKnock · item clockTick |

#### A cut’s own sound under a designed palette (by transition type; any other type: the material’s or the palette’s `cut`)

| transition | sound |
|---|---|
| `fold` | paperFold |
| `curl` | paperFlip |
| `tear · paper-tear` | paperRip |
| `brush` | paperSlide |
| `shape · iris` | whooshUp |
| `liquid` | waterSplash |
| `zoom` | whooshPass |
| `flash` | shimmer |
| `panels` | whooshSnap |
| `stripes` | whooshShort |
| `into` | whooshHeavy |
| `pixels · pixelate` | blipDown |
| `scan` | electricZap |
| `bloom · match · morph` | whooshAiry |

#### The effects library (`fx:` names for `sfx`, a track’s `sfx` and `sound.cues`; `reely sfx list | play <name> | sheet`)

| family | what it is | sounds (seconds; ♪ in the score’s key; `reely sfx list` says what each is) |
|---|---|---|
| `ui` | interface sounds: small, dry, in front | uiClick 0.06 · uiTick 0.035 · uiToggleOn 0.2 · uiToggleOff 0.2 · uiType 0.07 · uiSelect 0.22 · uiError 0.32 · uiSuccess 0.6 ♪ · uiHover 0.05 |
| `whoosh` | air that moves: the sound of a cut and of anything that flies | whooshShort 0.3 · whooshLong 0.95 · whooshAiry 0.55 · whooshHeavy 0.7 · whooshUp 0.45 · whooshDown 0.5 · whooshPass 0.8 · whooshSnap 0.17 |
| `impact` | hits with weight: a landing, a slam, the turn | impactThud 0.36 · impactSub 0.95 · impactSlam 0.5 · impactBoom 2 · impactPunch 0.22 · impactKnock 0.22 |
| `riser` | tension in and out: noise and tone that climb to a moment, or fall away from it | riserShort 0.5 ♪ · riserMid 1.5 ♪ · riserLong 3 ♪ · riserTone 1 ♪ · downerShort 0.6 ♪ · downerLong 2 ♪ |
| `tonal` | sparkles, chimes and plucks in the score’s key | sparkleUp 0.95 ♪ · shimmer 1.6 ♪ · chimeUp 0.75 ♪ · chimeLand 1.2 ♪ · bellSoft 1.4 ♪ · pluckNote 0.7 ♪ · harpGliss 0.95 ♪ · notify 0.55 ♪ · notifySoft 0.4 ♪ |
| `liquid` | pops, bubbles, drips, a splash, fizz, a pour — for the liquid and particles blocks | popSoft 0.1 · bubble 0.16 · bubbles 0.9 · drip 0.3 · waterSplash 0.75 · fizz 1.5 · pour 1.6 |
| `paper` | paper handled: a fold, a tear, a page, a crumple — for the fold and curl cuts and the paper styles | paperFold 0.38 · paperRip 0.5 · paperFlip 0.28 · paperCrumple 0.8 · paperSlide 0.4 |
| `glass` | glass and electricity: taps, clinks, a neon tube’s buzz and flicker, a zap | glassTap 0.5 · glassClink 0.85 · neonHum 1 · neonFlicker 0.65 · electricZap 0.3 |
| `pixel` | 8-bit: square-wave blips, a coin, a jump, a power-up | blipUp 0.12 · blipDown 0.12 · coin 0.45 ♪ · pixelJump 0.22 · pixelHit 0.18 · powerUp 0.7 ♪ |
| `misc` | a camera shutter, a heartbeat, a clock, reverse swells, a record scratch, a tape stop, a boing, a notification | shutterClick 0.16 · heartThump 0.75 · clockTick 0.07 · clockTock 0.08 · countTick 0.04 · swellReverse 1.2 ♪ · reverseCymbal 1.5 · recordScratch 0.42 · tapeStop 0.8 ♪ · boingSoft 0.5 · slamType 0.3 |

#### Arranged score (`//@music … arrange=on`, or `music: { arrange: { … } }` next to `scenes`)

| section | what it plays |
|---|---|
| `intro` | the pad and a hint of the motif, a shaker; no kick, no bass |
| `verse` | the groove at rest: kick, backbeat, bass, the motif stated and answered |
| `build` | the filter opens, the hats double, a snare roll and a riser over its last bar |
| `drop` | everything: a crash on its first beat, the full groove, the motif an octave up, doubled |
| `breakdown` | the drums fall away and the pad is filtered down, then opens again; the motif far off |
| `outro` | the groove thins: a kick on one, the motif once more, the pad settles |

#### Feels (`music: { arrange: { feel } }`; default from the mood: dreamy calm → float, playful upbeat → bounce, wonder → glow, tense → pulse, tech → drive)

| feel | what it plays |
|---|---|
| `float` | half time and soft: a low kick on one, a rim on three, a shaker in eighths |
| `bounce` | pop on the beat: a bouncing kick, claps on two and four, eighth hats, a pushed bass |
| `glow` | a soft backbeat: kick on one and the and of three, a rim on two and four, a shaker |
| `pulse` | half time and dark: a heavy kick, a snare on three, sixteenth hats, toms in the fills |
| `drive` | four on the floor: offbeat open hats, claps on two and four, an offbeat bass |

#### Music form (`music: { form: 'auto' }` — from the tension curve or the director's arc — or `[[time, section], …]`, or a scene's `form: 'drop'`)

| section | what the score does |
|---|---|
| `intro` | the pad alone, darker and lower; no sub, a sparse arpeggio |
| `build` | the filter opens, the arpeggio thickens, the sub comes in; the last bar's arpeggio doubles and a riser climbs into the drop |
| `drop` | everything: the brightest pad, the full arpeggio, the sub pumping on every beat; an impact on its first beat after a declared silence |
| `landing` | the afterglow: the pad settles warm, a sparse arpeggio, the sub without its pulse |

#### Form keys (`music: { form: { … } }`)

| key | default | what it does |
|---|---|---|
| `sections` | 'auto' | 'auto' (the drop on the tension peak, else on the director's most intense scene) or rows [[time, section], …]; every section starts on the nearest bar line |
| `silence` | 'beat' | the declared silence before a drop: 'half' · 'beat' · 'bar' · seconds 0.05–2 · false — a mute the judge's dead-air and loudness checks read as on purpose |
| `hush` | 'music' | what the silence mutes: 'music' (the score) or 'all' (the whole mix; refused when it would cut a word) |
| `riser` | true | a riser over the build's last bar, into the drop |
| `impact` | true | a sub drop under the chord on the drop's first beat |

#### Voicescore (`voicescore: { … }` next to `scenes`; `reely narrate … --groove` reads `groove`)

| key | default | what it does |
|---|---|---|
| `follow` | false | the generative score listens to the narration: space under phrases, fills in breaths, harmony after sentences (the duck stays) |
| `space` | 0.7 | 0…1: how far the pad's upper voices fall under a phrase (the arpeggio always steps out) |
| `fill` | true | a pickup of 1–4 notes in every breath of 0.3 s or more, climbing into the next phrase’s chord |
| `harmony` | true | a sentence ending on a rising pitch resolves to a suspended chord, a falling one to the tonic |
| `groove` | — | 'beat' · 'half': `reely narrate` lands the stressed syllables within 40 ms of the grid (phrases nudged in their silences, stretched ±6 %) |

#### Genres (`//@music genre=<name>`, or `music: { genre }` next to `scenes`; a genre implies `arrange=on`)

| genre | tempo · scale | instruments (chords · pad · bass · lead · arp · kit) | what it is |
|---|---|---|---|
| `lofi` | 80 · major | epiano · — · upright · felt · — · lofi | lo-fi hip hop: jazzy seventh chords on an electric piano, an upright bass, a dusty swung kit, felt-piano phrases, vinyl and tape |
| `pop` | 112 · major | piano · strings · synthbass · lead · pluck · pop | modern pop: piano chords and a string pad, a plucked synth bass, a clean punchy kit with claps, a singing synth lead, a little pump |
| `corporate` | 116 · major | mute · strings · finger · mallet · piano · pop | uplifting corporate: a muted-guitar pulse, piano and strings, a finger bass, a mallet hook, a light kit with claps and a shaker |
| `cinematic` | 92 · minor | piano · strings · sub · brass · — · cinematic | cinematic: a string ensemble and brass over a deep sub, a broken piano figure, taikos and a low boom, a slow theme, a long hall |
| `synthwave` | 104 · minor | poly · supersaw · synthbass · lead · pluck · synthwave | synthwave: a chorused analog poly, a supersaw in the drop, a driving eighth-note bass, a sixteenth arpeggio, gated snares, a lead with a dotted delay |
| `house` | 124 · minor | stab · pad · synthbass · vibes · — · house | house: four on the floor with offbeat hats and claps, organ-like chord stabs, an offbeat bass, a pumping pad, a vibraphone hook |
| `trap` | 140 · minor | felt · pad · 808 · bell · — · trap | trap: an 808 that glides under a half-time clap, ticking hats that roll, a dark felt piano and a bell melody |
| `acoustic` | 98 · major | guitar · — · upright · whistle · steel · acoustic | acoustic: a strummed nylon guitar, an upright bass, brushes, a shaker and a tambourine, a whistled tune in a small room |
| `funk` | 104 · dorian | mute · brass · finger · epiano · — · funk | funk: sixteenth-note muted guitar, electric-piano stabs, a syncopated finger bass with octave pops, brass hits, a tight kit with ghost notes |
| `ambient` | 72 · lydian | pad · strings · sub · vibes · harp · ambient | ambient: slow pads that open over two bars a chord, a harp, far vibraphone notes, a sub, almost no drums, a very long hall |
| `chiptune` | 140 · major | — · — · chipbass · square · pulse · chiptune | chiptune: pulse-wave arpeggios for chords, a square lead, a triangle bass that bounces in octaves, a noise-channel kit, dry |
| `orchestral` | 96 · major | harp · strings · upright · bell · — · orchestral | orchestral-lite: strings and brass, a harp, pizzicato bass, glockenspiel, timpani and a field snare in a concert hall |

#### Genre keys (`music: { genre: 'lofi', … }`)

| key | default | what it does |
|---|---|---|
| `genre` | — | lofi pop corporate cinematic synthwave house trap acoustic funk ambient chiptune orchestral (also `orchestral-lite`) |
| `key · tempo · scale` | //@music's, else the genre's | the key (`'D'`, or `'Am'` for a minor key), BPM 40–200, and a scale (major minor dorian lydian mixolydian phrygian harmonic) |
| `feel` | the genre | another genre's groove — its drum and bass patterns and swing — under this genre's instruments and harmony (`feel: 'trap'`) |
| `energy` | 0.6 | 0…1: how hard and how dense it plays — the kit's level, the velocities, the pump; under 0.3 the drop keeps the light groove, from 0.8 the verse opens its hats |
| `swing` | the genre's | 0…0.5 of a sixteenth: how late the off sixteenths fall |
| `instruments` | the genre's | `{ lead, chords, pad, arp, bass, drums }`: an instrument per part (see "Instruments"), a kit for `drums`, `false` to leave a part out |
| `progression` | the genre's | one chord a bar, played exactly: roman numerals in the scale (`['I', 'V', 'vi', 'IV']`, `'i VI III VII'`, `bVII`, `ii7`, `Imaj7`) or names (`'Am F C G'`, `G/B`); the last bar still resolves home (a loop's turns back) |
| `melody` | 'auto' | `'auto'` (written by rules), a whole number (another one), notes as data — `'E4 q, G4 e, r e, A4 h'`: pitch + length w h q e s, dotted `q.`, or beats — played exactly and looped, or `false` (no lead) |
| `motif` | — | the hook: a whole number (another hook) or notes as data; it returns every four bars and an octave up at the drop |
| `sections` | 'auto' | `'auto'` (the drop on the tension peak, the outro on the last scene) or rows `[[time, section], …]` on bar lines: intro verse build drop breakdown outro |

#### Sections of a genre score

| section | what it plays |
|---|---|
| `intro` | the chords alone, a hint of the hook, a shaker; no kick, no bass |
| `verse` | the groove at rest: kick, backbeat, bass, the hook stated and answered |
| `build` | the parts double up and climb: a roll, a riser and a reversed cymbal over the last bar |
| `drop` | everything: an impact and a crash on its first beat, the full groove, the hook an octave up, doubled |
| `breakdown` | the drums fall away: pad, chords and the hook far off, then it opens again |
| `outro` | the groove thins, the hook once more, and the last bar resolves home and rings |

#### Instruments (`music: { instruments: { lead: 'epiano' } }`; all synthesised in modules/instruments.js)

| instrument | parts | what it is |
|---|---|---|
| `808` | bass | 808 bass: a sine that drops into its pitch, rings long, saturates and glides between notes |
| `epiano` | chords lead | electric piano: two-operator FM with a tine, slow beating between two reeds |
| `felt` | chords lead | felt piano: soft, dark partials with two decay rates and a hammer thud |
| `piano` | chords lead | grand piano: inharmonic partials, the low ones doubled a hair apart, hammer noise |
| `guitar` | chords lead arp | nylon guitar: Karplus–Strong strings with a pick position and a body (chords are strummed) |
| `steel` | chords lead arp | steel-string guitar: a brighter, longer string |
| `mute` | chords arp | palm-muted guitar: short, dry strings for funk and pop |
| `harp` | chords arp lead | harp: long, soft plucked strings |
| `pluck` | arp lead chords | synth pluck: a saw and a pulse through a filter that snaps shut |
| `poly` | chords pad lead | analog poly synth: two detuned saws and a sub through a low-pass that opens with each note (chorused in the mix) |
| `stab` | chords | synth stab: a short, bright chord hit (house, funk) |
| `supersaw` | chords pad lead | supersaw: seven saws spread in pitch and across the stereo field |
| `strings` | pad chords | string ensemble: four detuned saws with a slow bow and a late vibrato, in stereo |
| `brass` | pad chords lead | brass section: two saws whose filter blares open on the attack |
| `pad` | pad | warm pad: detuned pulses, a slow swell, a dark filter |
| `bell` | lead arp | FM bell: a struck fundamental with a modulated attack and inharmonic overtones |
| `mallet` | lead arp chords | marimba: a warm bar with a short fourth-partial knock |
| `vibes` | lead chords arp | vibraphone: long bars with a slow tremolo |
| `musicbox` | lead arp | music box: a small bright comb, an octave up |
| `lead` | lead | synth lead: a saw and a pulse, a singing filter, a late vibrato |
| `whistle` | lead | whistle: a breathy sine with a late vibrato |
| `square` | lead arp chords | chip pulse (50 % duty), a late vibrato — an 8-bit lead |
| `pulse` | arp chords lead | chip pulse (25 % duty): thinner, for arpeggios and chords |
| `sub` | bass | sub bass: a sine with a little second harmonic |
| `reese` | bass | reese bass: two detuned saws beating under a low filter |
| `synthbass` | bass | synth bass: a saw and a pulse, the filter plucked shut |
| `finger` | bass | finger bass: a damped low string with a thump (electric bass) |
| `upright` | bass | upright bass: a shorter, woodier string with more thump |
| `chipbass` | bass | chip triangle: the 4-bit stepped triangle of an 8-bit console |

#### Drum kits (`music: { instruments: { drums: 'lofi' } }`)

| kit | what it is |
|---|---|
| `lofi` | dusty and soft: a round kick, a dull snare with a finger snap, short dark hats, a shaker |
| `pop` | clean and punchy: a tight kick, a snare with a clap on top, crisp hats, a tambourine |
| `house` | four on the floor: a long punchy kick, a clap, tight closed and open offbeat hats, a shaker |
| `trap` | an 808 kit: a deep long kick, a crisp snare and clap, ticking hats that roll, a rim |
| `acoustic` | a brushed, roomy kit: a felt kick, a soft snare, a shaker, a tambourine, low toms |
| `funk` | tight and dry: a short kick, a cracking snare with ghost notes, sixteenth hats, a cowbell, congas |
| `synthwave` | an eighties machine: a punchy kick, a big gated snare, bright hats, falling electric toms |
| `cinematic` | drums for a trailer: a taiko, a low boom, a deep snare, metal ticks, big toms, a long cymbal |
| `ambient` | almost no kit: a soft heartbeat kick, a rim, a shaker, a far cymbal |
| `chiptune` | a console’s noise channel: a triangle-sweep kick, noise snares and ticks |
| `orchestral` | orchestral percussion: timpani, a concert bass drum, a field snare, a triangle, a suspended cymbal |

#### Voice presets (`//@voice <preset>`, `reely narrate --preset`, a scene's `voice`; `reely voices presets` prints each one's speaker and numbers, `reely voices sheet` measures them)

| preset | how it reads |
|---|---|
| `explainer` | warm and clear, an even pace: the teacher who likes the subject |
| `hype` | a fast, bright ad read: short pauses, hard emphasis, loud |
| `calm` | slow and soft with long pauses: meditation, luxury |
| `story` | a narrator telling it: the pace wanders, a beat before the word that matters |
| `news` | crisp and authoritative: quick, level, little colour |
| `friendly` | casual and bright, a friend explaining it (a young man) |
| `whisper (`asmr`)` | soft and close, almost a whisper: slow, breathy, right at the microphone |
| `trailer` | deep, slow and dramatic: in a world of long pauses |
| `kid` | bright and young: higher, quicker, a shorter vocal tract |
| `british` | a British reader, measured and clear |
| `natural` | the default speaker, uncoloured: only the directions in the say are honoured (what a video with directions and no preset gets) |
| `dialog` | not one voice but two: `host` (explainer) and `guest` (friendly) take turns scene by scene, or part by part with `say: [{ who, text }]`; `voices: { … }` names others |

#### A voice (`voice: { … }` on a scene, a member of `voices`, or after the preset on the `//@voice` line as `speed=1.1 pitch=-1`)

| key | range | what it does |
|---|---|---|
| `preset` | a name above | where the other fields start from (a scene that writes none keeps the video's) |
| `speaker` | `reely voices list` | who reads: a Kokoro speaker (the espeak-ng draft takes its accent and sex) |
| `speed` | 0.6 … 1.6 | the engine's own speaking speed |
| `pitch` | −3 … 3 | semitones, the formants kept (the draft engine: its own pitch) |
| `energy` | −9 … 6 | dB above or below the level every voice is brought to |
| `pause` | 0.3 … 3 | × every silence: between sentences, at the commas the voice paused on |
| `style` | natural broadcast warm bright deep open close soft | the broadcast chain: equaliser, de-esser, compressor (close and soft add breath) |
| `place` | −1 … 1 | a member of `voices` only: where that voice is panned (modules/mic.js; at most ±0.45, equal power) |

#### Directions to the voice (inside a `say`; never spoken, never shown, never counted by a word anchor)

| write | what the voice does |
|---|---|
| ``[pause]` · `[pause 0.6]` · `[0.6s]`` | a silence there (0.4 s unless it says; 0.05–3 s) |
| ``[slow] … [/slow]` · `[fast] … [/fast]`` | those words × 1.18 / × 0.88 in length, the pitch kept |
| ``[soft] … [/soft]` · `[loud] … [/loud]`` | −4 dB / +2.5 dB |
| ``…` after a word` | a long pause: the thought left hanging |
| ``*word*`` | emphasis: a little longer and louder (and, in story and trailer, a beat of silence before it) — with a preset or any direction; a plain read leaves the stars to the type |

#### The voice (`mic: 'auto'`, `mic: { proximity, place }`, `voiceColor` — on a scene, or next to `scenes` for every scene)

| key | what it does |
|---|---|
| `proximity` | 'auto': a low shelf (+5 dB at 200 Hz) when the realistic camera frames a person's face (close macro portrait headshot) · 0…1 · false |
| `place` | 'auto': the voice panned where its speaker (lips: true) stands — on a shot of two or more, or on a scene whose own `mic` asks (a 2D actor by its x); −1…1: the speaker's screen x; at most ±0.45 pan, equal power |
| `inside` | your voice inside your head: more low end (the bone carries the lows), the highs softened, a little room |
| `tape` | your voice on a recording: band-limited 300 Hz – 3.4 kHz, a slight saturation, the wow of a tape |

#### Time warps (`time: [[clock, world, ease], …]` next to `scenes`, global times; a scene's `rewind`)

| warp | write | the picture | the music and the effects |
|---|---|---|---|
| `freeze` | [['2:@stop', '2:@stop'], ['2:@stop+0.6', '2:@stop']] | holds the frame (a declared hold for `reely judge`) | a tape-stop: pitch and speed fall together over 0.25 s |
| `ramp` | [['3:0', '3:0'], ['3:2', '3:0.8']] | slow motion (0.4×) or, covering more world than clock, a speed-up | varispeed: slower is lower |
| `reverse` | [['3:2', '3:2'], ['3:3', '3:1']] | runs backwards | plays backwards |
| `catch up` | ['4:0', '4:0', 'outExpo'] | brings the world back to the clock (needed before the end of a narrated video) | a fast spin back into step |
| `stutter` | { stutter: { at: '@bar#4', len: 'beat', repeats: 4 } } | repeats [at, at + len) and runs on in step | a grain looped at zero crossings |
| `rewind` | scene: { rewind: { at: '@word', back: 1.5, dur: 0.6 } } | a VHS rewind of the last `back` seconds, then the replay; back on the clock at the next cut | the tape scrubbed backwards |
| `the rewind moment` | video: rewind: '7:@brain' (or { at, what }) | nothing: it names the beat built to be replayed; `reely judge` checks the picture or the sound marks it | the same |

#### Colour script (`colorscript: 'auto'` next to `scenes` — it follows the tension curve — or keys `[[time, { … }, ease], …]`)

| field | range | what it does |
|---|---|---|
| `palette` | a palettes.json name | where the style's palette slots go (six colours, accent, ink, paper), each blended in OKLab between keys; without it the style's own (a world's own) |
| `hue` | −180…180 | degrees the whole picture turns |
| `sat` | 0…2 | chroma × (1 as authored) |
| `light` | −0.5…0.5 | darker … lighter mid-tones |
| `temp` | −1…1 | cool (blue) … warm (amber) |
| `accent` | 0…1 | the accent and the slots of its hue pushed to full chroma, the picture a little richer |
| `grade` | { lift, gamma, gain, contrast, vignette } or 'soft' 'film' 'punch' | lift −0.2…0.2 · gamma 0.5…2 · gain 0.5…1.5 · contrast 0.5…2 (an S-curve) · vignette 0…1; soft: lifted blacks, gentle contrast: a matte, quiet picture; film: a print look: a touch of lift, a firmer S-curve, a soft vignette; punch: deep blacks, hard contrast, bright whites, a strong vignette |
| `auto` | colorscript: 'auto' | calm (low tension): cool, desaturated, soft · the peak: hot, saturated, contrasty, accent-heavy, vignetted · the release after the peak: warm and light |
<!-- catalog:end -->
