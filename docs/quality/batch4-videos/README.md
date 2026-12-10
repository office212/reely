# Batch 4's test videos (2026-12-10)

Two new videos, made with the whole pipeline (narrate with the neural voice → build → check → judge → render → encode
`--to shorts` → qa, loopqa for the loop), their frames judged at full size from the encoded upload files.

| | `videos/volcano.scene.js` | `videos/hiccup.scene.js` |
|---|---|---|
| topic | How does a volcano erupt? | Why do we hiccup? |
| look | origami · sunset | halftone · candy |
| sound | `//@voice story`, `//@music genre=cinematic key=Dm`, `//@sfx cinematic` | `//@voice friendly`, `//@music genre=funk key=E`, `//@sfx punchy`, `//@loop on` (`loop: { seam: 'auto' }`: a morph fish → person) |
| batch 4 | a tension curve per scene (0.2 … 1.0), kinetic `slam` at the peak (D3), frame fill (D1), `--to shorts` (D4) | the same, narrated on the beat grid (`--grid beat --tail 0.3`): 31 whole bars at 104 BPM |
| length | 82.75 s, 10 scenes | 71.54 s, 10 scenes |
| render | 69 s for 1986 frames (28.7 fps; 75 s without the cache) | 64 s for 1717 frames (26.8 fps) |
| upload file | `out/volcano/volcano.shorts.mp4` 58.1 MB · 5,616 kbit/s | `out/hiccup/hiccup.shorts.mp4` 83.8 MB · 9,373 kbit/s |
| qa | passes: −16.0 LUFS, −1.0 dBTP, no fx over a word, every frame | passes: −16.1 LUFS, −1.0 dBTP, every frame; loopqa passes (seam 0, level −1.0 LU at the wrap, 31 bars) |
| judge (proxy) | **87** / 100, clears | **84** / 100, clears |
| hook | ✓ mean change 0.58 | ✓ 4.87 |
| motion | ✓ 1.84 a frame | ✓ 2.27 |
| cost | ✓ 4,338 kbit/s (cap 12,000) | ✓ 7,105 kbit/s |
| tension | ✓ r 0.66 (10.8 of 13 points) | ! r 0.56 (8.4 of 12) |
| frame fill | ✓ 0.94 (span 0.80, cover 0.42, centre 0.47) | ✓ 0.92 (span 0.77, cover 0.36) |
| loudness | ! short-term range 2.8 LU (a wall) | ! 2.5 LU |
| taste | ! 61 % (scene lengths 7.3–8.9 s: cut rhythm 22 %) | ✓ 85 % |
| eyetrace | ✓ | ! scene 3's flow never settles (2 stretches) |
| predicted retention | 37 % watched on average | 53 % |

Frames: `volcano-scenes.webp`, `hiccup-scenes.webp` (one frame 70 % into every scene, from the `.shorts.mp4`),
full-size `volcano-scene3.webp` (the lava flask), `volcano-scene7.webp` (kinetic slam at the peak),
`hiccup-scene1.webp`, `hiccup-scene4.webp` (kinetic slam + confetti); `hiccup-seam-audio.webp` (the loop's level at the wrap).

## The batch-3 videos judged again (this branch)

| video | batch 3 | after D2 (#91) | now |
|---|---|---|---|
| honey (watercolor) | 87, tension r 0.35 | r 0.60 | **92**, r 0.64, fill 0.87 |
| neuron (neon) | 89, r 0.39 | r 0.58 | 81 on main: a layout error (D2's peak punch carries the kinetic “fires!” into the button column, x 972) → scene 5's kinetic box narrowed: **93**, r 0.62, fill 0.91 |

## Found and fixed (each with a test)

| what | before | after |
|---|---|---|
| a long title placed by the style starts above the safe zone (halftone, noir, pixel, thermal, chalkboard, glossy) | title tops at y 148–193 | moved down to the title band (engine.js `fitTop`; `tests/browser/titles.py` checks every style) |
| the tension peak's punch and sway moved the background too: a patterned ground (halftone) became a new frame every frame | hiccup scene 8: 13,743 kbit/s, over the shorts cap | the peak moves the content only (`hx hy hz`, modules/camera.js): 4,966 kbit/s (unit + browser tests) |
| the judge's cost failed a video under the platform cap for its motion-stretch warnings | ✗ with 4,345 kbit/s of a 12,000 cap | a stretch in a scene under the cap passes (`tests/unit/judge_test.py`) |
| `reely narrate --grid bar` padded tails into dead air (up to 3 s) and a loop's beat grid broke its whole bars | build refused the manifest | a loop's last scene snaps to a bar line; narrate warns when a pad is dead air (`short_beats_test.py`) |
| loud, long designed effects (impactBoom, impactThud) masked the first words | qa: fx 16.4 / 11.1 / 6.3 LU over the voice | ducked by their level and length under nearby words (modules/sfx.js); qa counts only frames inside a word, not the breath before it (`mixqa_test.py`, `sfx.test.js`): none |
| a loop with a match / morph seam in a framed style failed the judge's seam at the proxy's half scale | hiccup 76 (seam mean 0.07, max 26 along the border) | the clip inside the border on whole pixels (modules/morph.js): seam 0, 84 (`tests/browser/loop2.py`) |
| `reely check` / `qa` called a `//@deliver shorts` budget "the 16 MB a WhatsApp video may have" | "3.5× the 16 MB a WhatsApp video may have" | "under the 12,000 kbit/s picture cap of //@deliver shorts (no size limit)" (`texture_cost_test.py`) |

The look changes on purpose: long titles in those six styles sit lower; under a tension curve above 0.5 the background
no longer sways with the peak (the content does as before); designed effects near words are quieter.

## Still weak

- Both videos are a loudness wall (short-term range 2.5–2.8 LU, at least 4 wanted); hiccup's tension r 0.56 (the judge
  proposes a music lane, `reely perfect` makes no edit because the video writes its own master lane).
- Tension amplifies a scene's push-in and the peak's punch into the margins: volcano scene 6 needed `amount: 0.04`,
  neuron scene 5 a narrower kinetic box — the engine does not keep text out of the button column under the punch.
- A loop narrated on the beat grid is not a whole number of frames (71.5385 s = 1716.92 frames) and keeps 1.73 s
  without a word across the wrap; the music sits ~10 dB under the voice in the pauses, so the wrap dips unless a master
  lane lifts it (hiccup writes one).
- The caption chip fades through an empty plate between phrases (volcano scene 2, hiccup scenes 6 and 7).
- Even scene lengths (7.3–8.9 s) cost taste; the cost model under-projects halftone (65 MB projected, 82 MB recorded).
- origami's globe is a purple ball (no blue in sunset); `reely check` calls volcano's lava-lamp scene dead for 3.9 s
  while the judge's motion passes.
