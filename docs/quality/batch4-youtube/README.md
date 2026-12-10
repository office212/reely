# Batch 4 · D4 — YouTube as the default target

**Scaffolds.** `reely new`, `reely concepts --scaffold`, `reely topics --scaffold`, `reely series episode` and the studio
write `//@deliver shorts` (`youtube` at 16:9; a series bible that names a target keeps it). `reely concepts` scores cost
against `shorts` by default. A file without `//@deliver` is still held to the 16 MB reference: the judge's cost measure
is required, so moving that default would change the verdict of every video written before.

**The upload file** (`reely encode --to shorts | youtube`), measured on `videos/neuron.scene.js`:
the master's picture copied bit for bit (2,547 kbit/s H.264 High, yuv420p; re-encoded at crf 18 slow, capped at 24 Mbit/s
with a closed half-second GOP only past that), the sound AAC-LC 384 kbit/s, 48 kHz stereo from the lossless bounce
(`.record/audio.wav`), true peak −2.6 dBTP, −16.0 LUFS, moov before mdat. `reely qa` passes it. The 16–20 kHz band of the
sound, relative to its total: bounce −32.70 dB, master (AAC 192 from the bounce) −33.46, upload −32.85.

**The cost estimate** (`calibration-and-minor-key.webp`, top): `reely check`'s per-video projection ÷ the recorded
bitrate, before → after the records correction (`_cost.RECORDS_FIT`), on eleven full records (crf 18, 1080×1920):
neuron 1.73 → 0.99 · 02-hit 1.69 → 1.07 · 07-pulse 1.50 → 0.96 · 01-lighthouse 1.47 → 1.29 · 05-camera 1.35 → 1.10 ·
10-director 1.33 → 1.14 · 04-stop 1.21 → 1.02 · retro weave (boil) 1.21 → 0.88 · seed 1.09 → 1.13 · 09-invented 0.95 → 0.82 ·
honey 0.90 → 0.90. Per scene within ± 30 %: 49 % → 89 %; within ± 50 %: 74 % → 96 %. Leave one video out, the squared log
error of the projections falls by more than half (tests/unit/cost_calibration_test.py). End to end, `reely check
videos/neuron.scene.js` now projects 2,512 kbit/s of picture (was 4,413) against the record's 2,549.

**Minor keys** (bottom): `tests/minorkey.scene.js` (`key=Am`, mood wonder) against the same file with `key=A`, the proxy's
soundtrack folded into pitch classes (60 Hz–2 kHz): A lydian's C# D# F# G# fall to the floor in A minor and C, F, G take
their place; A, E, B (shared) hold.
