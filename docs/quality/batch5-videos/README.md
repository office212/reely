# Batch 5's test videos (2026-12-13)

Two new Shorts, made on main after batch 5 (F0 #93, E3 #94, E2 #95, E4 #96, E1 #97) with the whole pipeline:
`reely concepts` → scaffold → scenes → `reely narrate --engine kokoro` → check → perfect → render → `encode --to shorts`
→ qa → judge. Frames were judged at full size from the encoded upload files. Both use styles no batch 3/4 video used.

| | `videos/trees.scene.js` | `videos/moon.scene.js` |
|---|---|---|
| topic | How do trees drink water from the ground? | Why does the Moon change shape every night? |
| look | glossy · ocean | lineart · luxe |
| sound | Kokoro `af_heart`, `//@music mood=upbeat key=G tempo=104`, `//@sfx organic` | Kokoro `am_michael`, `//@music mood=wonder key=Eb tempo=96`, `//@sfx cinematic`, a Shepard bed into the peak, `mix: { duckDb: 12 }` |
| tension | `rise-break-release` (peak: scene 7, "one long rope") | points, the peak on scene 7's `@always` ("always full") |
| semantic colour (E4) | drop, leaf, tree, sun, globe | sun, moon (lineart draws objects as paper cut-outs: the semantic fill hardly shows) |
| length | 73.0 s, 10 scenes | 72.1 s, 10 scenes |
| render (full, 4 CPUs) | 72 s | 60 s |
| upload file | `out/trees/trees.shorts.mp4` 22.8 MB · 2,504 kbit/s | `out/moon/moon.shorts.mp4` 31.8 MB · 3,530 kbit/s |
| qa | passes: −16.0 LUFS, −1.5 dBTP, every frame, no fx over a word | passes: −16.0 LUFS, −1.7 dBTP, every frame, no masking |
| judge (full record) | **94** / 100, clears | **97** / 100, clears |
| hook | ✓ 5/5 | ✓ 5/5 |
| tension | ✓ r 0.72 (11.2 of 12.5 points) | ✓ r 0.64 (9.9 of 12.5) |
| frame fill | ✓ 0.90 | ✓ 0.95 |
| loudness | ✓ short-term range 6.4 LU | ✓ 5.8 LU |
| taste | ✓ 100 % | ✓ 100 % |
| eyetrace | ! scene 6's flow never settles | ✓ |
| predicted retention | 39 % watched on average (79 % at 3 s) | 38 % (81 % at 3 s) |

The batch 4 videos, judged again on the new main: **volcano 87 → 97** (tension r 0.71, range 5.2 LU; taste 61 %:
scene lengths) and **hiccup 84 → 92** (range 4.4 LU; tension r 0.60, just under its pass; eyetrace: scene 3).

## What was looked at

- One frame at 65 % into every scene of each `.shorts.mp4`: `trees-scenes.webp`, `moon-scenes.webp`; full size
  `trees-scene8.webp` (the graph at the peak's release) and `moon-scene2.webp` (the timeline, the weakest scene).
- The caption chip just before and after three phrase changes (scenes 2, 5 and 8): `trees-captions.webp`,
  `moon-captions.webp`. The chip is drawn in full, swaps cleanly and keeps the highlight on the spoken word. No ghost
  plate (E2).
- The drop before the peak (E1), from `render --stems` on trees: the music and bed are silent for 43.95–44.50 s (one
  beat, after the last word "pores." at 43.80). A whoosh rises −47 → −14 dB into the cut. At 44.5 the music comes back
  at −10 to −13 dB RMS and settles about 5 dB under the voice once the words start (about 10 dB in the calm scenes).

## Fixed on the way (s61)

- **Tension dropped every typed cut's keys.** The tension hook returned `{ duration }`, and a replacement without a
  `type` was rebuilt from type/duration/ease only. A push lost its `dir`, and a morph failed with "shows no undefined".
  A hook may now tweak a cut and keep every key (`engine.js` `transitionHooks`; `tests/browser/tension.py` "typed").
- **The camera's safe guard froze push-ins.** A label wider than the zoomed safe zone held the zoom at 1.01, so the
  scene looked dead. The guard now reframes (pans the hold away from the edge it would cross) before it gives up zoom.
  Moon scene 10 went from 1.013 → 1.107 (`modules/camera.js`; `tests/unit/camera_guard.test.js`,
  `tests/browser/camera_guard.py`).
- **Contrast false positives on thin glyphs.** A plated "!" or "1" measured its percentile on the plate, not the ink.
  The QA now finds the painted ink by its colour (`sheet.py`; fixture `tests/thin_glyph.scene.js`: 2 errors → 0).
- **The scaffold's word budgets were timed for espeak (155 wpm).** With Kokoro (about 210 wpm) an 80 s concept spoke
  for 64 s. Budgets now count the neural voice and the leads and tails (`tools/_rhythm.py` `spoken`,
  `tests/unit/rhythm_test.py`).
- **The judge's hook advice on a still opening.** When scene 1 already writes a camera, the advice is now an ease that
  starts at speed, not a second push-in. Trees went 82 → 94 and moon 85 → 97 with `ease: 'outCubic'`.
- **Effects over the voice at the peak** (qa: trees +3.2 LU, moon +3.6 LU). These were the classic director's accents,
  which are not ducked under words; the designed palettes are. The videos now use `//@sfx organic` and
  `//@sfx cinematic`, and the warning is gone. The classic path is a byte-for-byte contract, so it was left alone.
