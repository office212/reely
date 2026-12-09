# Batch 2 · narration styles (`//@voice`, tools/voicestyle.py, tools/prosody.py)

One sentence read in every preset, measured (`reely voices sheet`; `tools/voicestyle.measure`). Nothing here is
judged by ear alone: the numbers are the speaking rate over the voiced span, the median pitch of the voiced
frames, the integrated loudness (BS.1770), the share of the read that is silence, and the spectral tilt
(level above 2 kHz less the level under 500 Hz).

The sentence: `Ice is just *solid* water. So why does it float? Nobody told you this, but 9% of it… stays above the surface.`

## The neural voice (Kokoro, `reely voices sheet`)

| preset | words / min | f0 median (Hz) | loudness (LUFS) | pauses (%) | tilt (dB) |
|---|---|---|---|---|---|
| `explainer` | 157.3 | 196.0 | -19.9 | 18.1 | -21.9 |
| `hype` | 233.6 | 130.8 | -18.4 | 13.1 | -12.3 |
| `calm` | 117.0 | 160.1 | -22.1 | 26.7 | -17.1 |
| `story` | 133.1 | 116.5 | -19.1 | 19.7 | -21.6 |
| `news` | 182.8 | 106.9 | -18.9 | 16.2 | -14.6 |
| `friendly` | 184.1 | 130.8 | -19.2 | 16.5 | -21.4 |
| `whisper` | 124.2 | 138.6 | -21.4 | 20.3 | -11.1 |
| `trailer` | 120.9 | 95.2 | -18.6 | 28.2 | -26.9 |
| `kid` | 192.4 | 226.4 | -19.8 | 15.3 | -10.8 |
| `british` | 148.1 | 207.7 | -19.8 | 12.0 | -15.1 |
| `natural` | 173.9 | 196.0 | -19.8 | 16.3 | -19.2 |

Audio: `sheet-kokoro.opus` (the eleven reads in the table's order), numbers: `sheet-kokoro.json`.
Every pair of presets differs clearly in at least two of the five measures (clear: rate 8 %, pitch 1 semitone,
tilt 2 dB, pause share 8 points, loudness 1.5 LU). The closest pair is story · friendly: rate 28 %,
pitch 2.0 st, tilt 0.2 dB, pauses 3 points.

## The draft voice (espeak-ng, `reely voices sheet --engine espeak`)

| preset | words / min | f0 median (Hz) | loudness (LUFS) | pauses (%) | tilt (dB) |
|---|---|---|---|---|---|
| `explainer` | 122.1 | 196.0 | -19.4 | 19.5 | -10.6 |
| `hype` | 182.6 | 103.8 | -18.0 | 16.0 | -0.4 |
| `calm` | 84.9 | 174.6 | -21.2 | 31.1 | -12.4 |
| `story` | 104.8 | 84.8 | -19.3 | 21.7 | -9.0 |
| `news` | 166.2 | 95.2 | -19.1 | 20.9 | -7.0 |
| `friendly` | 165.2 | 120.0 | -19.5 | 23.3 | -9.3 |
| `whisper` | 106.6 | 103.8 | -23.4 | 18.9 | 9.5 |
| `trailer` | 79.2 | 92.5 | -18.3 | 41.0 | -18.2 |
| `kid` | 158.8 | 285.3 | -19.6 | 18.1 | -0.1 |
| `british` | 129.4 | 185.0 | -19.3 | 18.7 | -6.2 |
| `natural` | 149.7 | 103.8 | -19.4 | 21.9 | -9.9 |

Audio: `sheet-espeak.opus`, numbers: `sheet-espeak.json`. Every pair differs in at least two measures here too
(`tests/unit/voicestyle_test.py` asserts it on every run, without a browser). The closest pair is friendly · natural: rate
9 %, pitch 2.5 st, tilt 0.6 dB.

## Timings

The words and phonemes are measured on the raw voice (tools/align.py) and carried through every step that moves
time (pace, pitch, pauses, the beat before a starred word) by a piecewise-linear time map. Aligning the delivered
audio again puts the words a median 3–5 ms from where the map says they are on the draft voice; on Kokoro
`tests/unit/kokoro_presets_test.py` holds the median under 60 ms (the aligner's own error on a neural voice is
most of that).

A file without `//@voice`, a scene `voice` object, a `say` list or a direction in its say is narrated by the old
path: four committed fixtures narrated again report "already up to date".

## What is still weak

- **whisper** is a soft, breathy, close voice, not a whisper: Kokoro has no unvoiced speaker and the chain cannot
  take the voicing out. Its median pitch is still measurable (see the table).
- **Kokoro is not bit-reproducible** from call to call (sherpa-onnx); the numbers above move by a percent or so
  between runs. The committed manifest and audio are what a build reads, so a build is still deterministic.
- **Pitch**: the shift is a time stretch, a resample and a cepstral envelope restore. Past ±2 semitones it is
  audible as a slightly phasey voice (`kid` at +3, `trailer` at −2.2), and the measured median moves by less than
  the semitones asked on a neural voice.
- **Emphasis** on a starred word is length and level (and a beat before it in `story` and `trailer`); there is no
  pitch accent, so it reads flatter than a person would.
- **Pauses** added inside a sentence are digital silence between words with short fades; over a noisy take the
  cut would be heard (the breaths cover some).
- **explainer and natural** are the same main speaker: they differ in pace and tilt, not in character.
  **story and friendly** differ by the least on Kokoro.
- **The espeak draft** only approximates each preset (a variant, a rate, a pitch, a gap); it is for timing a
  draft, not for judging a voice.
- **Dialog** pans its speakers only when the video asks (`mic: 'auto'` or a scene's `mic`); there is no browser
  test of the panned bounce, only the unit tests of the plan.
- Kokoro reads take about 1.2× real time on 4 CPUs; a sheet of eleven takes about six minutes.
