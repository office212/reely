# Batch 7 · G1 — a settled scene stays alive (`life: 'auto'`, modules/life.js)

After its block lands, a 2D scene under a slow camera measured 0.6–1.2 of directed motion (the retention model wants
1.5). `life: 'auto'` keeps it moving, every move timed by the narration: on each new phrase the content sets off to a new
framing (1–5 % in or out by turns, ≈ 1.6 % of the width to a side, mostly on the camera's hand — the background follows
at 40 %) and slows into it until the next phrase; on the words the voice leans on the content kicks 3 % and the settled
hero pictures swell ≈ 5 %. Opt-in per video (a video without the key renders byte for byte as before); the scaffolds
write it into every new 2D video; tides and battery take it.

Measured with `reely judge` on the proxy (540×960), the same build before and after:

| video | motion (mean a frame) | retention lost to *still* | average watched | at the end | cost estimate | score |
|---|---|---|---|---|---|---|
| tides (woodcut) | 1.44 → 1.67 | 1.02 → 0.72 | 40 % → 44 % | 14 % → 19 % | 8,238 → 9,229 kbit/s (88 → 98 MB) | 97 → 98 |
| battery (neon) | 2.12 → 2.36 | 0.37 → 0.19 | 55 % → 60 % | 30 % → 36 % | 3,059 → 3,303 kbit/s (31 → 33 MB) | 97 → 97 |

Both: 0 layout errors, sync, eyetrace and fill unchanged or better (tides' tension r 0.62 → 0.64, battery's 0.61 → 0.62).
The retention numbers are the judge's heuristic (tools/retention.py), for comparing versions only.

- `tides-s9-strip.webp` — scene 9 (the graph), a settled stretch: before (top) and after (bottom).
- `battery-s2-strip.webp` — scene 2 (the comparison) across its phrases: the steps alternate in and out so the wide
  labels stay inside the safe guard (a step only inward was held back by the guard in this scene: the first version
  moved nothing here).

Weak: the motion measure counts changed pixels, and flat content (bars, labels on a plain ground) changes few even when
it moves — a woodcut graph scene still measures ≈ 0.7 after it lands; tides' cost rises 12 % (its texture boil is still
most of its 9 Mbit/s); a scene whose text fills the safe zone (a pull-out from close) is held by the guard and gets
little re-frame.
