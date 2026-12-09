# Batch 2 · music by genre — what was measured

`//@music genre=<name>` (modules/musicgenres.js, modules/instruments.js): twelve genres composed as data and rendered in
pure JS into one stereo buffer on the music bus. Everything below is measured on the audio, by `reely music sheet --check`
(Node, no browser; `tools/music.py`) and by `tests/browser/genres.py` (Chromium's offline bounce). Nobody listened: these
are listening proxies — spectrograms, onsets against the grid, chroma against the written scale.

![spectrograms](spectrograms.webp)

## Every genre, 30 s, seed 1 (`reely music sheet --check`: passes)

| genre | written | measured tempo | measured key (in scale) | LUFS | peak dBFS | low / mid / high share | onsets/s | on grid | width | render (30 s) |
|---|---|---|---|---|---|---|---|---|---|---|
| trap | 140 BPM, Cm | 140.05 (×1) | Cm (0.853) | -15.97 | -3.53 | 0.86 / 0.13 / 0.016 | 5.6 | 100% | 0.13 | 3.4 s |

- **Tempo** is the comb of the onset strength's autocorrelation; ×0.5 / ×2 means the measure locked on the half or double
  time (lofi, cinematic, ambient: the eighths are stronger than the beat), which the check accepts as the written tempo.
- **Key**: Krumhansl–Schmuckler on a chromagram; "in scale" is the share of the chroma on the written scale's notes (noise:
  0.58; the bar is 0.75). The key estimate names the dominant for pop, corporate (G for C) and the lydian ambient (Bm):
  the same seven notes, the wrong home — the check asks for the notes (six of seven), not the tonic.
- **Loudness** −16 ± 0.5 LUFS, peak ≤ −0.9 dBFS, no sample at full scale, for every genre.
- **On grid**: measured onsets within 30 ms of a written note or a sixteenth line. Lofi's 79 % is its vinyl crackle, which
  the detector hears as onsets (its bar is 70 %, the others' 80 %).
- **Alike**: the closest pairs on the feature vector (octave-band spectrum, onsets, width, tempo, dynamics, major / minor):
   — the bar is 0.35.

## In a video (`tests/browser/genres.py`, Chromium)

| measure | value |
|---|---|
| the music stem against the score Reel.instruments renders | correlation 0.9993 at 6.0 ms (the bus compressor's look-ahead) |
| lofi in D, a written `ii9 V7 Imaj7 vi7` and motif: chroma on D major | 0.90 (measured key A: the dominant again) |
| its onsets on the swung sixteenth grid | 92% of 85 |
| a 70 s pop score in the page: composed · rendered | 5 ms · 5.7 s (1789 notes; Node: ≈ 6 s) — the budget was 20 s |
| under a phrase: the stem at 2.2 kHz against 400 Hz, against the raw score | -4.61 dB (six phrases: -5.2 … -4.5) |
| in a breath | -0.71 dB |
| a `//@loop on` house loop: bars · the seam's step against the steps around it | 4 · 0.044 against 0.207; `Reel.audio.seam()` ok |
| two bounces of the stem | at most 3 16-bit steps apart on 0.11% of the samples (Chromium's bounce is not bit-stable; the score's own buffer is bit-identical) |

A video without `genre`: the composed events of four sessions (classic, arranged, an arranged loop, a form) hash to what
they did before this work (`tests/unit/musicgenres.test.js`), and `reely golden against origin/main` on ice, sky,
tests/loop2, tests/musicform and tests/smoke — see the line at the end of this file.

## What is still weak — plainly

- **Nobody has heard it.** Every number here is a proxy. The instruments are synthesis, not samples: the electric piano,
  the plucks, the chip voices and the synths are the convincing ones; the piano, strings and brass are plainly synthetic
  (`orchestral` is "lite" for a reason), and the acoustic kit is the weakest drum set.
- **Low end**: trap (0.86 of the power under 200 Hz) and cinematic (0.71) are bass-heavy by design, but that is at the top
  of what a phone speaker forgives; nothing here measures translation to small speakers.
- **Onset density reads low** (pop 3.6 /s with eighth-note hats): the detector hears the strong onsets only; hats and
  shakers sit far under the kick and snare. The onset bounds in `tools/music.py` were calibrated on this detector, not on
  reference tracks.
- **acoustic · orchestral** and **pop · corporate** are the closest genres; they clear the bar by little.
- **The key estimate** finds the right notes and often the wrong tonic: the pop and corporate progressions spend as long on V
  as on I.
- **Melodies are rule-written** (chord tones on strong notes, call / answer / varied call, the hook back in the drop): they
  are tidy, not memorable. A written `melody` or `motif` is the way to a real tune.
- **Level against the voice** was not tuned by ear: the score sits at −16 LUFS × `mix.music` (0.42) and ducks 9 dB like every
  score, plus the 5 dB carve.
- `music.form`'s riser and impact are the genre's own (the classic form voices are not added), and `voicescore.harmony` is
  refused with a genre; fills in the breaths are not played by a genre score (space only).
- The rendered buffer costs memory: 70 s of stereo float is 27 MB in the page, and the first bounce or play waits ≈ 6 s for it.

`reely golden against origin/main ice sky tests/loop2 tests/musicform tests/smoke`: 147 samples (142 frames, 5 audio
bounces compared window by window) identical, 0 differences. `reely loopqa` passes on tests/loop2 and tests/loop2_bare.
