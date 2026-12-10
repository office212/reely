# Batch 4 · frame fill

`reely framefill` (tools/framefill.py) measures how much of the band between the title and the captions
(x 40–1040, y 500–1410 at 9:16) a scene's content uses: span, cover, vertical / horizontal balance and pixel ink in
the band's lower half. `fill` is the graded mix (0…1); `reely judge` reports it as the measure `fill`
(not required, weight 5, passes at 0.8). Each pair below is before | after, a full-size frame at half size.

| video | before | after |
|---|---|---|
| videos/neuron (neon · electric) | 0.89 | 0.90 |
| videos/honey (watercolor · forest) | 0.81 | 0.82 |
| tests/fill (neon · electric, new fixture) | — | 0.94 |
| showreel 01–10 mean | 0.74 | 0.74 |
| everything measured, mean | 0.76 | 0.78 |

Per scene: neuron s02 0.86 → 0.94, s05 0.87 → 0.91; honey s03 (flow) 0.67 → 0.72 (horizontal centre 0.29 → 0.40).
The neon showreel videos (02, 06) lose a little `low` because the perspective grid, which the metric counted as ink
inside the band, now lies under the captions — the frame reads fuller (see 06-matchcut-s01.webp).

- neon-s01/s02, 06-matchcut-s01, 02-hit-s03: neon's horizon moved from y≈1330 to 1525 (9:16 only), a larger sun and
  glow — the sky reaches the captions instead of an empty grid under half the frame.
- honey-s03: a short-label vertical flow is centred in its box.
- honey-s04: a counter with an icon shares its stack (icon 38 %, number 34 % of the box).
- fill-fixture: tests/fill.scene.js after — vivid × electric no longer olive, kinetic accent ≥ 3:1 on neon's sky,
  zoom source larger, watercolor/neon hexagon with straight sides.
