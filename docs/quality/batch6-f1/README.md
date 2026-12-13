# Batch 6 · F1 — the mix at the peak

Measured on the stems (`Reel.audio.bounce({ stem })` at the mix's gain), origin/main against s62. The margin is the median
of voice − (music + effects + bed) in 300 Hz – 4 kHz on the frames where a word is spoken. "Loudness r" is the judge's
tension measure, half of it: the designed curve against the short-term loudness of the mix less its voice.

| video | margin at the peak (≥ 0.75) | margin in the calm (< 0.4) | loudness r | peak − calm loudness |
|---|---|---|---|---|
| trees (organic) | 3.66 → **8.38** dB | 12.12 → 12.12 | 0.901 → 0.871 | 13.18 → 11.36 dB |
| moon (cinematic) | 5.49 → **11.38** | 12.75 → 12.75 | 0.765 → 0.728 | 13.31 → 12.43 |
| volcano (genre cinematic) | 8.28 → **12.48** | 18.26 → 18.26 | 0.862 → 0.847 | 14.53 → 14.05 |
| hiccup (genre funk, punchy) | 9.43 → **15.91** | 22.49 → 22.49 | 0.671 → 0.625 | 14.62 → 13.72 |

The classic accents (the same files without their `//@sfx` line), the worst effect over a word (`mixqa.fx_over_voice`,
momentary LU of fx over voice): trees +3.24 (a warning at 48.7 s) → −3.80, moon +2.16 → −1.14.

Stems: before, the music stem bounced at the mix's gain peaked at +1.77 dBFS (trees, classic) and +0.53 (moon, classic);
`reely render --stems` now trims all four by one shared gain so the loudest sits at −1 dBFS (`trimDb` in the stats);
the mix itself is untouched (−16 LUFS / −1 dBTP).

The fixture `tests/peakmix.scene.js` (tests/browser/peakmix.py) against itself with `breathe: { peak: false }`: margin
at the peak 7.77 → 12.62 dB, the calm 21.17 → 21.17; the music below 250 Hz under the phrases at the peak −0.79 dB; between
the phrases at the peak the music is 16.8 dB over the calm; over 5 kHz 0.13 % → 0.20 % of the music; side − mid −10.45 →
−7.47 dB; the classic step 7.88 dB, the stem otherwise identical to −101 dB.

`trees-margin.webp`, `hiccup-margin.webp`: the margin while a word is spoken (1 s medians), before grey, after red, over
the tension curve.
