# Batch 2 — designed sound effects: what was measured

- `library-spectrogram.webp` · `library-sheet.mp3` — `reely sfx sheet`: all 72 sounds in a row, each tile with its
  length, peak, attack and spectral centroid (the mp3 is the sheet at 32 kbit/s, for the ear).
- `fixture-stems.webp` — `tests/sfx.scene.js` (`//@sfx punchy`, 30.7 s) bounced by `tests/browser/sfx.py`: the voice,
  fx and mix stems, and under them where each sound was placed. `fixture-fx-stem.mp3`, `fixture-mix.mp3` to listen.

Measured on that bounce: 31 sounds placed, each found in the fx stem at its time; the counter's landing chime at
1174.8 Hz (D6, 0.2 cents off, score in D); the fx stem 3.6 dB lower at 2 kHz under words than with the dip held open;
the loudest effect on a spoken word 2.55 LU over the voice (bound 3); mix peak −3.3 dBFS; with `//@sfx classic` the same
file plays no library sound, and an engine without `modules/sfx.js` composes the same events field for field.

Still weak, by the numbers: under the narration the small sounds are very quiet in the fx stem (count ticks ≈ −48 dBFS
RMS, `uiClick` items −50, `drip` −46, `pour` −41) — the duck, the 6 dB "under a word" rule and the 2 kHz dip add up;
`impactSub` has 0.5 % of its energy above 200 Hz (a phone speaker plays almost none of it), `heartThump` ≈ 6 %. The
paper sounds and the reverse cymbal were judged on spectrograms and measurements only, not by ear.
