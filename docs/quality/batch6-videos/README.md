# Batch 6's test videos (2026-12-13)

Two new Shorts, made on main after batch 6 (F2 #99, F4 #100, F3 #101, F1 #102) with the whole pipeline:
`reely concepts` → scaffold → scenes → `reely narrate --engine kokoro` → check → judge → perfect → render → `encode --to shorts`
→ qa → fingerprint. Frames were judged at full size from the encoded upload files. Neither style was used by a video before
(neon by an older demo only; woodcut by none).

| | `videos/battery.scene.js` | `videos/tides.scene.js` |
|---|---|---|
| topic | How does a battery store energy? | How do tides work? |
| look | neon · berry | woodcut · vintage |
| sound | Kokoro `am_fenrir`, `//@music mood=tech key=D tempo=118 arp=on sub=on`, `//@sfx digital`, a sub and a whoosh after the peak word | Kokoro `bf_emma`, `//@music mood=calm key=F tempo=88 arrange=on`, a swell bed |
| batch 6 used | peak mix (F1), counters and a timeline that land by mid-scene (F3), "1,991"-style numbers kept in one caption phrase (F4) | `moonphase` new / quarter / full (F2), clock timeline, "384,000 km" in one phrase (F4), items landing by 55 % (F3) |
| tension | points, peak on scene 7 `@phone` | points, peak on scene 7 `@nothing` |
| length | 76.0 s, 10 scenes | 83.6 s, 10 scenes |
| render (full, 4 CPUs, `--stems`) | 113 s (95 s without stems) | 103 s (97 s without stems) |
| upload file | `out/battery/battery.shorts.mp4` 31.3 MB · 3,294 kbit/s | `out/tides/tides.shorts.mp4` 82.6 MB · 7,906 kbit/s |
| qa | passes: −16.0 LUFS, −1.5 dBTP, every frame, no fx over a word | passes: −16.0 LUFS, −1.5 dBTP, every frame |
| voice over music at the peak (mixqa) | 14.5 dB (calm 18.7) | 15.3 dB (calm 19.2) |
| stems before the limiter | music −1.2, fx −3.5, voice −2.6 dBFS: none clip | music −1.0, fx −2.6, voice −4.4, bed −23.3 dBFS |
| judge | **97** / 100, clears | **97** / 100, clears |
| tension | ✓ r 0.61 | ✓ r 0.62 |
| loudness range | ✓ 5.0 LU | ✓ 4.2 LU |
| frame fill | ✓ 0.94 | ✓ 0.98 |
| eyetrace | ✓ | ✓ |
| predicted retention | 55 % watched on average (88 % at 3 s) | 40 % (82 % at 3 s) |
| fingerprint | no equal layout (drift 81–90 % on seven scenes) | no equal layout (drift 80–98 % on eight scenes) |

**Moon, judged again:** 93.0 (after F3) → **97**. Its scene 4 was a flow whose last step the eye never settled on; it is
now one `moonphase` figure (quarter, "one half always lit", a ½ badge) landing on "Sun": eyetrace ✓. Its tension fit
is 0.58 (0.64 in batch 5; F1's peak carve moved the measured loudness) — a music lane did not raise it and was taken out.

## What was looked at

- One frame at 65 % into every scene of each `.shorts.mp4`: `battery-scenes.webp`, `tides-scenes.webp`; full size
  `battery-scene4.webp` (the jar filling, its readout above the label) and `tides-scene5.webp` (the clock timeline beside
  the globe).
- `moon-scene4.webp`: moon's new scene 4.
- `objects-neon-origami.webp`: top, before — neon's bee head a white disc, origami's magnet creased into a bent polygon;
  below, after.
- The sound from `render --stems` and `reely qa`: the voice margin at the peak, each stem's peak, no clipped run.

## Fixed on the way (s66)

- **Neon drew large discs as white blobs.** A dot over 26 px is now a glass pane with a tube rim like every other neon
  shape (`styles/neon.js`); a liquid in a glass style is drawn at 40 % so the bloom does not whiten the jar (`modules/fx.js`).
- **Origami creased curved outlines into angular polygons.** When the even creasing strays more than 10 % of the box,
  the crease keeps the shape's corners and creases between them (`styles/origami.js`): the magnet's U is clean.
- **A liquid's readout lay over its label at a low level** (the "0 %" frame). The readout is clamped above the label
  (`modules/fx.js`). It moves pixels only where they overlapped.
- **An across timeline's icons overflowed the `when` row.** Icons are sized to the room above the line
  (`blocks.js`; fixture `tests/timeline_icons.scene.js`). No existing video draws icons in an across timeline.
- **relayout proposed off-centre heroes.** `choose()` prefers centred candidates; a side slot only as a fallback
  (`tools/relayout.py`, `tests/unit/relayout_test.py`).
- **A sound cue edit re-rendered every scene.** `sound`, `foley` and `voicescore` are now audio-only keys, out of the
  scene fingerprint (`tests/browser/speed.py`: a cue or foley change keeps every fingerprint).
- **Woodcut's sky disc sat behind the title.** It now prints to one side (`styles/woodcut.js`; a look change, used by
  no video before tides).
- The retention plot's subtitle used a glyph the font lacks (`tools/retention.py`).
