# Batch 3 · the after-batch test videos

Two complete videos made with the real pipeline (narrate → build → check → judge → perfect → render → qa → loopqa), their
frames looked at full size (1080×1920) from the recorded mp4s, their sound measured. Narration: the neural voice
(Kokoro-82M through sherpa-onnx), each in a `//@voice` preset.

| | `videos/honey.scene.js` — How Do Bees Make Honey? | `videos/neuron.scene.js` — How Does a Neuron Fire? |
|---|---|---|
| look | watercolor · forest | neon · electric |
| voice | `explainer` (af_heart·70 + af_bella·30) | `hype` (am_puck·60 + am_fenrir·40) |
| music · sfx | `genre=acoustic key=G` (98 BPM) · `//@sfx organic` | `genre=synthwave key=A` (102.3 BPM: bent to 30 bars) · `//@sfx digital` |
| what it uses | kinetic type (slam, a `pace: 'tight'` scene), cuts curl · push · fold · slide · shape · liquid · zoom · flash, zoom, flow, counter + petal burst, graph, liquid jar with pour and shine, timeline, petals | `//@loop on`, `loop: { seam: 'auto', narration: 'across' }` (a match seam; the last sentence runs 0.82 s past the wrap), kinetic slam, stripes · push · flash · zoom · panels · curl · slide · shape cuts, counters, line graph, cutaway, comparison, zoom, sparks burst |
| length | 71.33 s, 10 scenes | 70.375 s, 10 scenes |
| `reely judge` | **87** / 100, clears the bar (tension r 0.36, one eyetrace stretch) | **89** / 100, clears the bar (tension r 0.39, two eyetrace stretches) |
| `reely qa` | passed · −16.0 LUFS, true peak −2.0 dBTP · voice over the rest: median 20.8 dB, 10 % of spoken frames under 6 dB · one warning: an effect 5.8 LU over a breath at 65.2 s | passed · −16.0 LUFS, true peak −2.5 dBTP · voice: median 22.8 dB, 3 % under 6 dB |
| `reely loopqa` | — | all pass: seam 0.0, wrap step 1.56 (limit 1.92), level −0.9 LU, the voice across the wrap |
| full record (4 CPUs, fresh) | 65.4 s | 66.1 s |
| file | 44.9 MB, 5.0 Mbit/s (`//@deliver shorts`) | 24.3 MB, 2.8 Mbit/s (`//@deliver shorts`) |

Frames: `honey-sceneNN.webp`, `neuron-sceneNN.webp` (75 % into the scene, from the mp4), `neuron-loop-seam.webp` (the
two frames before the wrap, the wrap, the two after). `before-*.webp`: what the first previews showed before the fixes.

## What the videos showed, and what was fixed in the engine

- **A genre lost its tempo** in every narrated video: `lock=on` (the default) rounded the tempo to whole bars of an 8 s
  scene — a multiple of 30 BPM — so synthwave 104 played at 90 (88.7 after the loop's fit), lofi 80 at 90, trap 140 at
  150. A genre now keeps its tempo when the scenes have lengths of their own (`//@music lock=on` still asks for the lock;
  the mood scores are unchanged). `tests/unit/musicgenres.test.js`.
- **The wrapped caption chip jumped** at a loop's wrap (narration across): through a moving seam cut (a match) the chip of
  the last sentence rode scene 1's scaled picture — at y 1650 on frame 0, y 1388 on the frame before. It rides the last
  scene's picture now (frame 0: y 1388).
- **`Reel.audio.seam()` failed a word as a seam**: with the narration across the wrap, the 100 ms either side is one
  take, and a word's rise there read as a 13.6 dB "level jump". It is reported, never a fault, with speech across
  (the click and the dip still are). `tests/unit/sound.test.js`.
- **A designed sound over a word**: `reely qa` failed honey on a title knock 0.36 s before scene 10's first word (6.7 LU over
  the voice; 3.7 LU at two more). The sfx library ducked only 0.3 s ahead of a word while qa hears 0.4 s windows: now
  0.45 s. `tests/unit/sfx.test.js`.
- **`//@deliver shorts` was held to 16 MB** by `reely judge` (a required measure) although `reely check` holds a platform
  target to its 12 Mbit/s cap. The judge now does what the check does. `tests/unit/judge_test.py`.
- **An orphan caption chip**: "honey hardly ever | spoils." — a phrase the limits broke left one word in a chip of its
  own; it now takes the word before it ("honey hardly | ever spoils."). `tests/unit/captions.test.js`.
- **A widow kinetic page**: "the sugar." alone on the last page; a one-line page of one or two words that the height (not
  a sentence end) turned to now takes the line before it. `tests/unit/kinetic.test.js`.
- **Labels out of their box**: the zoom's label under its off-centre lens ("chemical messengers" 20 px over), a line
  graph's last value ("−55 mV" 41 px over); and **two bars were 150 px posts** on an 840 px stage (now 230 px; three:
  190). `tests/unit/blocklabels.test.js`.
- The build told a narration across the wrap to `reely narrate --grid bar`, which refuses it; it names the snap tails now.

These change the look or sound of existing videos only where they used the feature: captions where a chunk was an
orphan, kinetic pages with a widow, zoom labels and graph value labels that overflowed, graphs of two or three bars,
designed-sfx videos (a sound 0.3–0.45 s ahead of a word is 6 dB lower), genre videos with narration (their tempo).

## Still weak (not fixed here)

- **The cost estimate against WhatsApp**: both masters project ≈ 41 MB at crf 18 (2.5× 16 MB); both were delivered as
  `//@deliver shorts`. For neon the estimate is 1.7× the recorded file (40.5 MB projected, 24.3 MB recorded); for
  watercolor it is close (40.7 / 44.9). Watercolor's paper costs ~5 Mbit/s even on a held card.
- **Tension fit**: r 0.36 / 0.39 even after `reely perfect`'s mix lanes and a curve written per scene from the content.
- **Neon uses the top 55 % of the frame**: the grid floor below y ≈ 1050 is empty in every scene; blocks sit small above it.
- **Neon's cutaway rings** read as one white glowing ball (the three layers indistinguishable): the video uses bands.
- **Neon's `vivid` mood under `electric`** is a muddy olive, and a kinetic emphasis in the accent drops to 2.9 : 1 on it
  (the kinetic accent is not made legible against its ground as the captions are).
- **Watercolor's hexagon** is drawn as a lumpy round loop (the brush smooths the corners away) with the badge over an atom.
- **Small heroes**: the zoom's source picture (a drop, a bulb) is small in the top-left; the vertical flow hugs the left
  with the right half of the stage empty.
- One qa warning left: a knock 0.36 s before scene 10's first word is still 5.8 LU over the breath before it.
- `//@music key=Am` fails ("not a note name") while `music: { key: 'Am' }` is the documented form — one spelling should do.
