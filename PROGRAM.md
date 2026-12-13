# PROGRAM.md — the program

Reely's long program, over as many sessions as it takes. **Read this file first in every session and resume from
"Next step" (at the end) without waiting.** Parts one and two (below the line) raised the realistic cast; they are done.
**Part three is the program now.**

## Part three — premium stylized videos, rendered fast (the direction since 2026-12-08)

**Decision.** No more work on photoreal people. The realistic code (`styles/realistic.js`, `_cast.js`, `_skin.js`,
`_hair.js`, `_models.js`, `_sets.js`, `_world.js`, `_grammar.js`, `_acoustics.js`, the cast assets) is **frozen**: kept,
still built and tested, but no stage spends anything on it, and nothing new depends on it. The engine is built for
stylized videos that render fast and look premium — explainers, ads, short social videos: flat vector, glossy, origami,
papercut, watercolor, neon, blueprint, isometric, kinetic typography, icons, charts, objects, particles, liquids, simple
stylized characters. No realistic faces.

**Goals, in order.**

1. **Speed.** A 70 s 1080×1920 video renders in minutes on a plain CPU machine with no GPU. Per-frame time is measured per
   style and published; every style has a budget; the build fails when a style exceeds it.
2. **Visual quality.** Every scene dense and alive: many objects, constant motion, strong palettes, real camera moves,
   clean typography, word-by-word captions. New styles and new building blocks (transitions, particle systems, liquid,
   paper folds, depth of field, light sweeps). Judged by rendered frames at full size, never by a score alone.
3. **Variety.** Each new video can look completely different from the one before: a style library, and a test that no two
   styles look alike.
4. **Perfect loops.** A first-class option where the last scene flows into the first, picture and sound matching at the seam.
5. **Audio.** Music with real structure, subtle effects, a clean mix, no dips at a loop's seam.
6. **The studio.** A topic in, a finished video out, with no code.

**Protocol (part three).**

- Work is split into independent tasks; each goes to its own agent on its own branch (`sNN`), six to eight at once.
  Agents never edit PROGRAM.md: the orchestrator keeps it, the single source of truth.
- PRs merge one at a time. Before each merge the **full** selftest passes — CI's six sharded `reely selftest` jobs on
  the PR's head (the whole suite but `--slow`) plus `./reely selftest --quick` locally on the branch merged with main.
  After a merge the next PR merges main in before its own run.
- **After every batch:** two real test videos on different topics in different styles are rendered at full quality,
  their frames looked at at full size (1080×1920), and what looks weak is fixed before the next batch starts.
- Guardrails: a 9:16 render of an existing video stays byte for byte unless a task changes a look on purpose and says
  so; the 16 MB / 80 s / −16 LUFS checks keep passing; heavy jobs run under `flock /tmp/reely-heavy.lock` (a shared
  4-core machine); everything runs on Python 3.10.
- **At a usage limit:** commit everything, write the exact resume point under "Next step", and resume from it the moment
  the limit resets (the hourly check-in does this) without waiting to be asked.

### Batch 1

| task | branch | what | status |
|---|---|---|---|
| P1 speed: measure and budget | s28 | `reely bench`: per-frame draw / capture / encode time per style at 1080×1920, published (`docs/perf/`); a budget per style; the build / check / CI fail a style over its budget | ✓ #70 (19 of 21 styles record 70 s in under 100 s; three3d 240 s, space 119 s) |
| P2 speed: the recorder | s29 | the record pipeline's throughput on a CPU (capture path, workers, encoder, the static layers cached) so a 70 s 2D video records in minutes; measured before / after | ✓ #67 |
| P3 new styles | s30 | three premium styles that do not exist yet — `isometric`, a kinetic-typography poster style, a modern gradient / glass ad style — every aspect, inside their budget | ✓ #68 |
| P4 variety | s31 | a style-distance measure over rendered frames (colour, texture, shape, layout) and a test that fails when two styles look alike; the style library sheet | ✓ #62 |
| P5 particles, liquid, light | s32 | building blocks: particle systems (confetti, sparks, bubbles, dust, snow, smoke as a block, a track and a scene layer), liquid (fill, pour, wave, drops), light sweeps | ✓ #66 |
| P6 transitions and folds | s33 | new cuts (paper fold, page curl, shape and liquid wipes, zoom-through, a light-leak flash) and paper folds as a block (fold / unfold reveals) | ✓ #65 |
| P7 loops and audio | s34 | the loop as a first-class option (the last scene flows into the first: a carried mark, matched motion, the music on a bar seam, no level dip); music with structure, subtle effects, a clean mix checked by QA | ✓ #63 |

### Batch 1's test videos (2026-12-09)

`videos/fizz.scene.js` (papercut + citrus, 60 s, recorded in 97 s) and `videos/tap.scene.js` (isometric + ocean, a loop,
48 s, recorded in 45 s; loopqa passes). Full-size frames showed: sparse scenes with a small hero and an empty lower frame;
papercut's sun and clouds behind the hero; isometric objects flat, floating over the same platform every scene; the
isometric title's double shadow reads as blur; small labels; dim unspoken caption words; the kinetic fitter overflowing
its box; a dull grey fold card; smoke a smear; lookalike styles; six styles ignoring `//@palette`.

### Batch 2 (2026-12-09, done; the user's emphases: visuals, sound effects, kinds of narration, custom music — all much higher)

From the evening of 2026-12-09 the program runs in economy mode at the user's request: at most two agents at a time.

| task | branch | what it delivered | PR |
|---|---|---|---|
| B1 density and life | s35 | figures fill the stage, decoration kept off the hero, an ambient layer: entering heroes breathe and settle, `ambient: true` adds particles (opt-in: a field over the frame made the delta encoder send 81 % whole frames), a sparse-scene warning | ✓ #76 |
| B2 typography and captions | s36 | the kinetic fitter's pages, caption colours ≥ 4.5 : 1 and a phrase mode, a label size floor that yields to its box, the isometric title, title line breaks, the caption chip held through a short pause | ✓ #77 |
| B3 variety | s37 | every 2D style honours `//@palette`, six new palettes, the closest two styles 0.38 apart (was 0.31), `BAR` 0.25 → 0.32, every title and label ≥ 4.5 : 1 in every style × palette × mood, `tests/browser/palettes_all.py` (SLOW) | ✓ #80 |
| B4 isometric world + fx polish | s38 | objects on a platform that varies per scene; smoke, liquid colour, the fold sheet, neon stripes, glass at night | ✓ #72 |
| B5 sound effects | s39 | `Reel.synth` blocks (tone, fm, pluck, modal, granular, sweep, plate, passby …), a library of 70 designed sounds in families, `//@sfx punchy` / `organic` / `digital` / `cinematic` | ✓ #75 |
| B6 narration kinds | s40 | `//@voice` presets (explainer, hype, calm, story, news, whisper, trailer, kid, british … dialog), prosody marks, a broadcast chain, `reely voices presets / sheet`; every two presets differ clearly (#78 set british apart from explainer) | ✓ #73, #78 |
| B7 custom music | s41 | genres played on real instruments (`Reel.instruments`), the score carved under the voice only while it speaks, `reely music list / demo / sheet` | ✓ #74 |
| B8 studio | s42 | a topic in → a finished video out; voice preset, style, palette, aspect, length and loop controls; scene cards; the dev preview's reload race fixed | ✓ #79 |

Weak after batch 2: lineart 0.58 from genome:thermal (target 0.6); desert · vintage 0.28 apart (existing palettes, left as
they are); glossy in pastel reads pale; lip-sync and kinetic type do not wrap a loop.

### Batch 3 (2026-12-09, done, economy mode)

| task | branch | what it delivered | PR |
|---|---|---|---|
| C1 speed II | s44 | three3d's WebGL readback, blueprint and stainedglass backgrounds cached, space profiled; budgets tightened to what is measured | ✓ #84 |
| C2 loops II | s45 | `reely direct --loop` (a loop step, a loopqa step: exit 10 on a failed seam); narration across the wrap (`loop: { narration: 'across' }`) | ✓ #81 |
| C3 polish | s46 | `cross_wave4_director_reverse` 76 → 92; a hero there from frame 0 wakes at 2.5 s; the studio's proxy-only message; `studio_flow` run (a fold card under `rise` fixed) | ✓ #82 |
| C4 variety leftovers | s47 | lineart apart from thermal, glossy under light palettes, the first run of `palettes_all.py` | ✓ #85 |
| test videos + fixes | s49 | `videos/honey.scene.js` (watercolor, 87/100, tension r 0.35), `videos/neuron.scene.js` (neon, 89/100, r 0.39); fixes from their frames | ✓ #86 |
| PROGRAM | s48 | batch 3 recorded, batch 4 planned | ✓ #83 |

### Batch 4 (2026-12-10, done; the user's target is YouTube)

| task | branch | what it delivered | PR |
|---|---|---|---|
| README redesign | s50 | an animated hero, a reel of real renders, a style wall, feature cards; `readme_links_test` keeps every link and picture alive | ✓ #87 |
| D1 frame fill | s51 | `reely framefill` and the judge's `fill` (span, cover, centre per scene); the neon horizon, fuller blocks (a counter shares its stack with its icon). neuron s02 fill 0.86 → 0.94, honey's flow 0.67 → 0.72, the mean over the showreel 0.76 → 0.78 | ✓ #89 |
| D2 tension | s52 | the curve drives the peak's camera (a punch and a sway), the particles, the mix (music −5…+2.5 dB, fx −8…+3 dB), the duck, the stingers and the genre score. Tension r: honey 0.35 → 0.60, neuron 0.39 → 0.58, showreel 02-hit 0.45 → 0.65, 10-director 0.44 → 0.62 | ✓ #91 |
| D3 kinetic poster | s53 | kinetic type set as a poster: lines sized to the stage, no lone word on a page (frames with one word alone 26 % → 0 %), `stack` overflow 59–82 % → 0 | ✓ #88 |
| D4 YouTube delivery | s54 | scaffolds target `shorts`; `reely encode --to shorts | youtube` (crf 18 under a 24 Mbit/s cap, AAC 384 kbit/s, the cover art); minor keys; the cost model calibrated on records: projected / recorded neuron 1.73 → 0.99, scenes within ±30 % 49 % → 89 % | ✓ #90 |
| test videos + fixes | s55 | `videos/volcano.scene.js` (origami + sunset, story voice, cinematic score, 82.75 s: judge 87, tension r 0.66, fill 0.94, rendered in 69 s, `volcano.shorts.mp4` 58 MB) and `videos/hiccup.scene.js` (halftone + candy, a loop on the beat, funk, 71.5 s: 84, r 0.56, fill 0.92, 64 s, 84 MB); fixed: long titles above the safe zone, the peak's sway moved the background (13.7 → 5.0 Mbit/s), loud effects over words, a loop's seam at half scale in framed styles, the cost wording and judge for shorts, grid narration into dead air; honey 87 → 92, neuron 89 → 93 (`docs/quality/batch4-videos/`) | ✓ #92 |

Weak after batch 4: both test videos are a loudness wall (short-term range 2.5–2.8 LU, 4 wanted); hiccup's tension r
0.56 — the judge proposes a music lane that `reely perfect` will not write beside a master lane; tension amplifies push-ins
and the peak's punch into the button column (a per-scene amount or box was needed in volcano and neuron); a beat-grid
loop is not a whole number of frames and keeps 1.7 s without a word at the wrap, and the music sits ~10 dB under the voice
in pauses (the wrap dips without a master lane); the caption chip fades through an empty plate between phrases; even
scene lengths cost taste; the cost model under-projects halftone (65 vs 82 MB); origami's globe in sunset is a purple
ball; `reely check` calls a slow lava-lamp scene dead while the judge's motion passes.

### Batch 5 (2026-12-11 – 12-13, done; the batch-4 weak list)

| task | branch | what it delivered | PR |
|---|---|---|---|
| F0 nightly | s56 | the nightly CI green again: the counter label keeps its place under a grown icon; concepts draw one number per decision (no reshuffle on a new style) | ✓ #93 |
| E3 safe guard | s59 | the camera's safe guard: named moves, tension energy, the peak and punch-ins hold back so text stays in the safe zone and out of the button column; volcano and neuron without their workarounds | ✓ #94 |
| E2 captions | s58 | no ghost plate: the chip is drawn in full or not at all, swaps cleanly between phrases, eases its width; the layout QA's ghost check | ✓ #95 |
| E4 variety | s60 | the director varies scene lengths (beats carry a hold, scaffolds budget by it, taste proposes `pace: 'tight'`); the cost model refit on seventeen records (halftone, origami no longer under-projected); semantic object colours (sea and land, water, leaves, sun, ice, fire keep their hue in every palette) | ✓ #96 |
| E1 mix breathes | s57 | the tension curve shapes the loudness (a master lane), a beat's declared drop before the peak, `reely perfect` composes with written lanes (`mix.breathe.add`); hiccup 84 → 93 | ✓ #97 |
| test videos + fixes | s61 | `videos/trees.scene.js` (glossy + ocean, Kokoro af_heart, 73.0 s: judge **94**, tension r 0.72, range 6.4 LU, fill 0.90, rendered in 72 s, `trees.shorts.mp4` 22.8 MB) and `videos/moon.scene.js` (lineart + luxe, am_michael, 72.1 s: **97**, r 0.64, 5.8 LU, fill 0.95, 60 s, 31.8 MB); both qa clean. Batch 4 re-judged on the new main: volcano 87 → **97**, hiccup 84 → **92**. Fixed: tension dropped every typed cut's keys (a push's `dir`, a morph's objects); the safe guard froze push-ins (now it reframes first: moon s10 zoom 1.013 → 1.107); thin-glyph contrast false positives; scaffold word budgets timed for espeak (an 80 s concept spoke 64 s with Kokoro); the judge's hook advice on a camera already written (`docs/quality/batch5-videos/`) | this branch |

Weak after batch 5: the classic director's accents are not ducked under words (qa: +3.2 / +3.6 LU fx over the voice at
the peak; the videos took a designed `//@sfx` — the classic path is a byte-for-byte contract); at the peak the music sits
only ~5 dB under the voice (≈ 10 in the calm) and a bus stem clips before the limiter (music +1.8 dBFS); a scene-1
push-in eases in from rest, so the hook reads still until `ease: 'outCubic'` is written; lineart draws objects as paper
cut-outs, so semantic colours barely show; no moon-phase / disc object — moon's timeline shows the same crescent for
"sliver", "half" and "full"; the caption chip splits a number across phrases ("four" | "hundred litres"); a flow and a
timeline still enter their last item after 65 % of the scene (trees s6, s9) and the eyetrace says trees' flow never
settles; template drift in the ledger (trees s10 91 % like yawn s5, moon s9 89 % like sky s8); hiccup's tension r 0.60
and volcano's cut-rhythm taste 61 %; the predicted retention sits at 38–39 % watched on average.

### Batch 6 (2026-12-13, done; the batch-5 weak list)

| task | branch | what it delivered | PR |
|---|---|---|---|
| F1 peak mix | s62 | the voice band carved out of the music at the peak, the classic accents step under words (opt-in), stems share one trim and never clip; mixqa's `peak_margin` and the judge's voice-at-peak line | ✓ #102 |
| F2 objects | s63 | `moonphase` (new … full) and twelve more library objects; lineart shows semantic colour | ✓ #99 |
| F3 pacing | s64 | a block's items land by 55 % of the scene, a hook that moves from frame 0, a 0.45 s tail; the retention curve names its causes | ✓ #101 |
| F4 captions + layout | s65 | the phraser keeps numbers and names in one phrase; `tools/relayout.py` proposes layouts away from the ledger | ✓ #100 |
| test videos + fixes | s66 | `videos/battery.scene.js` (neon + berry, Kokoro am_fenrir, 76.0 s: judge **97**, tension r 0.61, range 5.0 LU, fill 0.94, voice 14.5 dB over the music at the peak, rendered in 95 s, `battery.shorts.mp4` 31.3 MB) and `videos/tides.scene.js` (woodcut + vintage, bf_emma, arranged score, 83.6 s: **97**, r 0.62, 4.2 LU, fill 0.98, 15.3 dB, 97 s, 82.6 MB); both qa clean, no stem clips, no equal layout. Moon re-judged 93 → **97** (scene 4: a moonphase figure, eyetrace ✓). Fixed: neon's large discs were white blobs; origami creased curves into angular polygons; a liquid's readout over its label; an across timeline's icons over its row; relayout proposed off-centre heroes; a sound cue edit re-rendered every scene (audio-only keys); woodcut's sky disc behind the title (`docs/quality/batch6-videos/`) | this branch |

Weak after batch 6: stillness is the biggest retention loss — a settled scene under a slow camera measures 0.6–1.2 of
motion against the 1.5 the model wants (tides: 62 of 83 s under it, 40 % watched on average); template drift against the
ledger is everywhere (80–98 % shared cells on most scenes) and relayout's proposals shrink the hero, so the test videos
broke only the equal layouts by hand; the tension fit sits at ≈ 0.6 on every video (moon 0.64 → 0.58 after F1's carve);
tides' loudness range 4.2 LU is marginal; woodcut costs ≈ 8 Mbit/s (82.6 MB for 84 s, far over a WhatsApp budget); the
judge measures the proxy, not the full record; neon still blooms large light fills; origami flattens inner arcs; the
liquid readout fix moves pixels in older liquid videos where the readout lay over the label at a low level.

---

# Parts one and two — the realism program (done; frozen)


## Protocol (never broken)

- Stages run one at a time, strictly in order. A stage is done only when its PR is merged.
- Per stage: implement → `./reely selftest` (full) + the relevant browser tests → ONE PR for that stage alone → wait
  for checks → merge → rebase onto main → only then the next stage.
- Every PR shows the before / after proof: `./reely frames against origin/main --publish docs/quality/stage-NN`
  (the three frames of the frozen `tests/quality.scene.js`: close-up, medium, wide, each graded for character realism),
  committed with the stage and embedded in the PR description.
- Every stage updates README, CLAUDE.md and the guide (`docs/guide/parts/*.html` → `python3 tools/guide.py`), and ships with tests.
- Guardrails: golden targets a stage does not aim at stay stable (`./reely golden against origin/main <targets>`;
  material / lighting changes in `_skin.js` or the rigs must prove the non-target scenes unchanged); the WhatsApp
  budget (16 MB), the 80 s and −16 LUFS checks keep passing; the stylized cast stays stylized (realism work targets the
  Vitruvian / realistic cast only; the probe marks stylized subjects and the grade never counts them).
- At the usage limit: commit everything, write the exact resume point below, and resume when the window resets.
  Until the limit is hit, keep going stage after stage.

## Stages

| # | stage | status |
|---|---|---|
| 0 | Quality gate: `reely frames` (before / after frames per PR) and the graded `realism` measure in judge.bar.json | merged (#27) |
| 1 | Portrait lighting and camera: 3/4 portrait presets (side key, weak fill, rim), autofocus on the near eye, 50–85 mm on close-ups, never wide on a face; eyes: catchlights shaped like the source, slight pupil asymmetry, gaze / saccade support | merged (#30) |
| 2 | Per-person skin and de-beautification: region tint per seed (nose, cheeks, ears, lips redness; under-eye darkness; moles, freckles; beard shadow); Generic_Asymmetry toward 0.4–0.5; natural eye size; nose and brow variation | merged (#31) |
| 3 | Hair and skin optics: frizz, flyaways, non-uniform density, darker roots, anisotropic specular; thickness-aware SSS (ears, nostrils, lips glow when backlit) | merged (#32) |
| 4 | Body idle: breathing, weight shifts, non-periodic head / shoulder drift, finger micro-motion, no stiff fingers; the procedural idle on the stylized cast too | merged (#33) |
| 5 | Micro-expressions and gaze moods: irregular blinks (3–6 s ± variance), saccades, gaze to the speaker / side / subject, a breath before speaking, lip-sync from words.json | merged (#34) |
| 6 | Cloth: verlet for skirts, scarves, sleeves driven by the body; wrinkle normals that follow joint bends | merged (#35) |
| 7 | Sets: room / street / lab presets with props, three depth layers, air dust, floor reflections, contact shadows | merged (#36) |
| 8 | Camera language: subtle handheld, slow push-ins, rack focus on key words, beat-driven cuts, the 180° rule, gaze continuity across cuts | merged (#37) |
| 9 | Post: exposure-reactive grain, subtle halation, skin-tone protection under strong grades, gamut checks | merged (#38) |
| 10 | Audio: ducking under narration, procedural synced SFX (footsteps, cloth, room tone), a short reverb matched to the set, true-peak / clipping checks in QA | merged (#39) |
| 11 | QC hardening: golden + selftest render one face frame per character base, hash stability for untouched scenes, automatic failure on black / NaN frames, files over 16 MB, wrong durations | merged (#40) |
| ★ | Finish line: one showcase video exercising everything, judged 95+, in the README | merged (#41) |

## Part two — the director's program (asked for on 2026-12-08)

The same protocol, the same proof per PR, after the finish line above is merged. The order puts speed and the voice
first, because every later stage is cheaper with them; the no-code studio comes last, on top of everything.

| # | stage | status |
|---|---|---|
| 12 | Speed: the picture and the sound cached apart (a mix-only change re-renders no frame of the proxy or the record); the judge reuses the record's frames when they are newer; the stall after the last frame found and fixed | ✓ #42 |
| 13 | The voice: a neural TTS engine behind `reely narrate` (offline, licence-clean), breaths and room on the voice, lip-sync from phonemes (forced alignment), stress measured on the real voice | ✓ #43 |
| 14 | Gestures and emotion: hand and arm gestures timed to the phrases and the stressed words (beats, points, counts, open palms); emotion from the text (`cringe` a grimace, `strange` a raised brow, a soft smile on a warm line) | ✓ #44 |
| 15 | Interaction: a pair that looks at each other, a listener that nods and reacts, a speaker that glances at the graphic as it lands, a flinch when a title slams | ✓ #45 |
| 16 | Bodies in the set: walking into and across the frame, sitting on the sofa, leaning on the bench; objects held in the hand (a phone, a cup, a microphone) with a real grip | ✓ #54 |
| 17 | The world alive: time of day and weather that change inside a scene (sunset, rain that starts), practicals that switch on a word, a phone screen lighting a face, glass and water that refract, breath vapour in the cold, an animal that watches the speaker | ✓ #55 |
| 18 | Graphics in the world: labels and arrows tracked onto the set (they move with the camera), realistic blocks (a glowing waveform in the air), a move from the shot into a diagram (into the head, the skull cut open), one-word TikTok captions | ✓ #51 |
| 19 | Music with a form: intro, build, a drop on the peak, the landing; silence as an effect; the proximity effect of a close mic; the voice placed where its speaker stands; the "inside / on the tape" voice demo as a sound recipe | ✓ #46 |
| 20 | The director's eye: a storyboard pass (cheap frames of every scene before any real render), coverage (two angles of one scene and an automatic edit between them), punch-ins and jump cuts on stressed words, B-roll inserts, hook variants for realistic videos | ✓ #47 |
| 21 | A harder judge: every scene with a person graded, `reely perfect` writes the mix lanes from the tension curve, a taste measure (cut rhythm, shot-size variety, no repeated rig in a row), a fix as a diff for every failed measure, a predicted-retention curve, equal quality across skin tones (a 20-face fairness set) | ✓ #48 |
| 22 | Delivery and growth: 16:9 and 1:1 from the same scene file (the 1080×1920-only rule changes with it), the poster on every delivery, analytics imported from a file (views, retention) to reweight the judge, series (a bible: cast, set, opening), a ranked topic library, time-of-day variants, the next episode from a file of viewers' questions | ✓ #53 |
| 23 | Infrastructure: scenes rendered in parallel across machines (shards merged by the scene cache), a live editor in `reely dev` (a timeline, click a scene, change a light or an angle, see it at once) | ✓ #49 |
| 24 | A likeness from a photo: appearance parameters (tone, hair, eye colour, face-shape morphs) measured from one photo of the user, behind an explicit consent flag in the scene file; refused for a photo without it, never a named public figure | ✓ #50 |
| 25 | The studio: a no-code app (`reely studio`) on top of everything — a topic in, the director's concepts, scenes edited as cards (say, shot, block, music) with live preview, judge and render buttons, the delivery file out; accessible (keyboard throughout, screen-reader labels, contrast, captions, reduced motion), installable and documented for people who never write code | ✓ #52 |
| ★★ | Finish line two: a showcase made entirely in the studio, judged 95+, in the README | ✓ #60 |

## The gate's baseline (stage 0, `reely frames` on main 9b87c1c)

Character realism 91 / 100 (close-up 90, medium 91; the wide frame is far and does not count). Proof: `docs/quality/stage-00/`.
The probe is read-only: `reely golden against origin/main` on the 12 realistic targets — 116 samples identical.
The weakest parts, which the stages own:

- `catchlight` (stage 1): the cornea shows two round dots, not the softbox; the close-up's second eye is under the hair.
- `pupils` (stage 1): both pupils exactly the same size.
- `modeling` (stage 1): the studio key leaves the fill side ≈ 7 : 1 on the close-up — no deliberate portrait ratio.
- `clean` (stage 3): stippled brows and sparkling strands on the medium shot.
- Not yet measured, seen on the frames: the long hair falls over the woman's eye like a helmet (stage 3), the engine's
  `medium` size frames the whole body (stage 1 / 8: a medium shot should be waist up), the wide shot's figures dissolve
  in the golden haze (stage 7).

Each stage that adds a capability adds the realism part that measures it (tools/realism.py + tests/unit/realism_test.py).

## Merged

- Stage 0 — PR #27: `reely frames`, the realism grade, the probe.
- Side quest — PR #29: CI in parallel shards (≈ 10 min instead of 25–47), `selftest --quick` on main, the `cast`-tagged
  tests by path filter (`tools/ci_scope.py`), a nightly run of everything. **A new heavy realistic-character test gets
  `// tags: cast`** (browser test: `TAGS = ("cast",)`). Known: the SLOW test `cross_wave4.py` fails on main (seen by
  the nightly run; not the program's).
- Stage 1 — PR #30: portrait rigs loop / rembrandt / window, 3/4 views, near-eye focus, ≥ 50 mm on faces, waist-up
  medium, shaped catchlights, pupil asymmetry, gaze tracks and irregular saccades; parts `key` and `saccades`. 91 → 93.
- Stage 2 — PR #31: a per-person complexion on the Vitruvian cast (blood, under-eyes, beard shadow, moles, a seeded
  asymmetry), `options.complexion`, the part `flush`. 93 → 94.
- Stage 3 — PR #32: a head of hair grows unevenly (`patchy`, `flyaway`, `strandVar`, `shiftVar`; head styles only),
  thin flesh glows when backlit (`thicknessAt`, `earAt` — the ears found by their shape), `translucent: false`, the
  probe's `translucency`, the part `flyaway`. 90 → 95 under the new part.
- Stage 4 — PR #33: one idle for every body (`idleAt`: a wandering breath, seeded weight shifts, non-periodic arm and
  wrist drift, relaxed curled hands with living fingers), the probe's `body`, the part `idle`. 95 → 97.
- Stage 5 — PR #34: irregular blinks (`blinkPlan`), phrases with a breath before each and a blink after, brow flashes,
  a drifting face (`microAt`, `micro: false`), `gaze: 'conversation'`; the part `micro`; the gate's `periodicity` asks a
  loop to come back twice. 97 → 97 with the new part.
- Stage 6 — PR #35: long sleeves on the Vitruvian body (`sleeveRings`), creases at elbows, knees and ankles
  (`creaseVerts`, the `crease` patch, `creaseAt`), a skirt on a damped spring with a turn's flare (`clothAt`, `spin`),
  the probe's `cloth`, the part `cloth`. 97 → 97. Deferred: scarves (no scarf garment yet), cloth on the MakeHuman tights
  and the sculpted body.
- Stage 7 — PR #36: `styles/_sets.js` builds `room`, `lab` and `street` in three depth layers with their light, air and
  practical lamp; contact shadows (an orthographic depth pass from under the floor); floor reflections (a mirrored camera,
  rendered with this frame's uniforms so any order gives the same frame); the aerial cap; the probe's `set` and
  `grounded`, the part `ground`. 97 → 97 (the wide frame clearer).
- Stage 8 — PR #37: `styles/_grammar.js` — the operator's hands (`operatorAt`, `camera.handheld`, 0.25 by default on a
  moving shot of a person), the coverage plan (screen sides, the eyeline match, the 180° rule as a build warning through
  the style's new `warnings(video)` channel; `line: 'cross' | false`), the key-word rack; the probe's `camera`,
  `coverage`, `keyWord`; the part `operator`. 97 → 97 (the quality fixture is locked off). A full `golden against main`
  flags some static realistic scenes that match main when run alone: a known noise of the full run.

- Stage 9 — PR #38: the final pass — halation as a halo around a highlight, the grade twice with skin keeping the
  rig's by `protect`, grain after `isoOf` (the push) in the lower mids, the gamut compressed after the grain; `mono`
  neutral; the probe's `post`, the part `gamut`. 97 → 97. A full `golden against main` differs only in the realistic
  targets (every realistic frame passes the new post).

- Stage 10 — PR #39: `styles/_acoustics.js` — room tone per set on the bed bus (ducked, crossfaded at the cuts), a
  cloth rustle and a shuffle on every weight shift (the body's own `weightPlan` through `acoustics.idleSeed`, the probe's
  `idleSeed`), an animal's footfalls on its walk clip, each in the set's short room (`Reel.synth.room`); synth types
  `step rustle roomtone`; `soundscape: false | { tone, cloth, steps, room }`; `reely qa` fails a flat top in the decoded
  audio. The picture is unchanged (97 → 97); `golden` differs only in the realistic targets' audio.
- Stage 11 — PR #40: `record.py`'s frame guard (every captured frame: black, flat, the NaN mark — exact magenta painted
  by the realistic final pass where the light is not a number) fails the run and keeps the broken scene out of the cache
  (`--no-guard`); the file must be the build's length (`duration_problems`); `reely golden` and `reely check` count the
  mark. `tests/bases.scene.js`: one face per character base, order- and rebuild-stable, a change to one scene moves only
  it. Golden identical to main, frames 97 → 97.
- Finish line — PR #41: `videos/voice.scene.js` ("Why Does Your Voice Sound Weird?"), every stage in one video,
  judged 97/100 (loudness range 7.1 LU, tension r 0.65, realism 97) — in the README (`readme-showcase.webp`), the guide
  and CLAUDE.md. Part one is complete; part two (stages 12–25) follows.

- Stage 12 — PR #42: speed. `Reel.marks()` no longer lights the realistic shot (`qa.marking`: foley samples in
  milliseconds; the showcase's bounce from over an hour to minutes), a function an engine module installs carries
  `.engine` and does not tie a scene's fingerprint to the file (a mix-only change re-renders no frame), the grain holds
  still under `Reel.texture.force`, the judge reuses a full record of the same build (measured at the proxy's size).

- Stage 13 — PR #43: the voice. Kokoro-82M (int8, sherpa-onnx, 28 English speakers; `reely voices install kokoro`)
  behind `reely narrate`, numbers and symbols spelled out, breaths in the pauses and a booth room; `tools/align.py`
  (espeak-ng's own events warped onto the take by MFCC + DTW) writes `phones` into the manifest; the lips read the
  phonemes (the cast's rig and the 2D actor); a scene's `voice:`. The showcase narrated by four speakers, judged 97.
  Selftest 371/371, frames 97 → 97.

- Stages 14–25 — built in parallel (one branch each, s14–s25) and merged as a chain, each PR containing the one before:
  - 14 (#44) gestures and emotion: `gesturePlan` (points, open palms, counts, beats on stressed words), `armRig`,
    `emotionPlan`; the part `gesture`.
  - 15 (#45) interaction: a listener nods after a phrase and mirrors a warm line, a speaker glances at a block as it
    lands, a flinch on a slammed title (`listenPlan`, `glancePlan`, `flinchAt`; the probe's `face.nod`).
  - 19 (#46) music with a form: intro, build, drop, landing; silence as an effect; a close mic's proximity; the voice
    placed where its speaker stands.
  - 20 (#47) the director's eye: a storyboard pass, coverage and an automatic edit (`modules/edit.js`), punch-ins,
    B-roll inserts, hook variants for realistic videos.
  - 21 (#48) a harder judge: every scene with a person graded, mix lanes from the tension curve, a taste measure, a fix
    for every failed measure, a retention curve, the 20-face fairness set. Known: dark and deep-skinned women grade
    87–89, a gap the renderer still owes.
  - 23 (#49) infrastructure: scenes rendered in parallel across machines, a live editor in `reely dev`.
  - 24 (#50) a likeness from a photo behind `//@likeness … consent=yes` (tone, hair, eyes, face shape; never a named
    public figure).
  - 18 (#51) graphics in the world: tracked labels and arrows, a glowing waveform in the air, the shot into a diagram,
    one-word captions.
  - 22 (#53) delivery and growth: 16:9 and 1:1 from one file, the poster on every delivery, analytics, series, a topic
    library, time-of-day variants.
  - 16 (#54) bodies in the set: `walk`, `pose: 'sit' | 'lean'`, `hold` (a phone, a cup, a mic) with IK feet and a closed
    grip; the parts `feet` and `grip`.
  - 17 (#55) the world alive: `light` tracks and `twilight`, `weather`, `practical`, `screen`, `glass`, `cold` breath, an
    animal that watches the speaker.
  - 25 (#52) the studio: `reely studio`, a no-code, accessible app over all of it.
  Fixed on the way: the judge's tension component adds up to the headline as printed; a cast fixture's layout check
  gets 40 minutes in CI (the fairness set runs on a shard of its own). Frames 97 → 97 through every stage.
  Open: two scene-file editors (`tools/_scenefile.py` for the studio, `tools/_scenesrc.py` for `reely dev`) to unify;
  the voice showcase's scene 9 scores 0 on `life`.
- ★★ — PR #60 (branch s26): finish line two. `videos/rain.scene.js`, *Why Does Rain Smell So Good?* (10
  scenes, 79 s, the Kokoro voice), made entirely in `reely studio` by its own page (`tools/studio_showcase.py`: topic →
  concept 1 → the video's form → ten cards → Narrate → Check → Perfect until 95 → Render → Encode); judged 95/100 (realism
  96, loudness 5.0 LU, tension r = 0.52 the one partial measure). What the studio gained on the way: the shot sentence
  reads `talking to camera`, hair, `rain starts at @w`, `turning to twilight at @w`, `the lamp switches on at @w`,
  `breath vapour`, `phone screen lights her face at @w`; a pin block; a card's tension; a block's `land`; switches for
  the music form, voicescore, foley, the tension arc and the mix lanes; Perfect (with `--score`) and a draft render.
  `reely perfect` makes a sixth edit: mix.lanes.master from the curve on a loudness wall (the voice holds a music lane
  still). Open: the tension fit (0.52) — the wide block shots measure calmer than any curve that keeps the story.

- ★★ merged as #60. Parts one and two are complete; their open items (the fairness gap, scene 9 `life`, the studio
  showcase's tension fit) are frozen with the realistic code. Still open and not frozen: one scene-file editor for the
  studio and `reely dev` (`tools/_scenefile.py` / `tools/_scenesrc.py`).

## Next step

**Where things stand (2026-12-13).** Batches 1–6 are merged (batch 6: #99–#102); its test videos and fixes are on s66
(`docs/quality/batch6-videos/`), pushed without a PR. The user's target is YouTube (Shorts first), up to four agents in
parallel.

**Next:** plan batch 7 with the user — candidates from "Weak after batch 6": motion that keeps a settled scene alive
(secondary motion, the stillness term of retention), layouts that drift from the ledger without shrinking the hero, a
tension fit above 0.7, a cheaper woodcut (static grain), judging the full record, and YouTube's long form (16:9,
chapters). An agent cut off by a usage limit leaves a WIP commit and a note on its branch: start a fresh agent on the
same worktree from that note.
