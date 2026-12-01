# The realistic render mode

`//@style realistic` turns a scene into a **shot**: a subject on a set, lit by a light rig, seen through a lens.
It is one more style, so everything else stays as it is — titles, word-anchored captions, blocks, the director,
the sound, the CLI — and the other seventeen styles are not touched.

```js
//@style realistic
{
  bg: 'cool',
  title: 'A coat of *feathers*',
  say: 'First, the coat. A penguin wears more feathers than almost any other bird, packed tight like roof tiles.',
  shot: 'penguin on snow at dawn, snow falling, slow push-in, close, rack focus on @feathers',
}
```

The same shot as an object, with everything it can carry:

```js
shot: {
  subject: 'penguin',                       // or { object: 'penguin', at: [x, z], scale, turn, spin, options } — or a list (a huddle)
  set: 'snow',                              // studio · void · snow · ice · sand · rock · water
  light: 'dawn',                            // day · dawn · golden · overcast · night · studio · dramatic · lab
  particles: 'snow',                        // snow · dust · light · mist · rain · embers · spores — one or several
  camera: { move: 'push-in', size: ['full', 'close'], lens: 85, fstop: 2.8, angle: 0, height: 'eye' },
  focus: [['@start', 'background'], ['@feathers', 'subject']],   // a rack focus when the narrator says "feathers"
  haze: 0.8, gobo: 'blinds',                // light you can see: haze, and blinds / window / leaves in front of the key
  look: 'teal-orange',                      // natural · teal-orange · bleach · warm · cold · mono
}
```

A scene may carry a `shot` *and* a `block`: the diagram is drawn over the shot, which is dimmed a little behind it.
A scene with only a block gets a quiet out-of-focus backdrop. `./reely real` prints every name; a name or a word
the shot does not know, or a focus anchor the narration never says, fails the build like any other anchor.

| what | how it is done |
|---|---|
| **Materials** | physically based (GGX; clear coat and sheen where a material needs them) with procedural surface detail from a 3D noise volume: bump, roughness and colour variation. A wrap + back-scatter term stands in for subsurface light in skin, snow and wax; snow glitters |
| **Light** | a shadow-casting key, a rim and sky fill, plus image-based reflections from the same procedural sky. Shadows are soft (wider under a low sun) |
| **Volumetric light** | the view ray is marched through height fog and tested against the key light's own depth map, so shafts appear wherever something — the subject, a `gobo` — stands in the light. `dust` particles are lit the same way and only show inside the beams |
| **Depth of field** | a real circle of confusion from focal length, f-stop and focus distance; highlights keep their weight (bokeh), a blurred foreground covers what is behind it, a blurred background never bleeds over a sharp subject. Out-of-focus particles grow into bokeh discs |
| **Motion blur** | every frame is the average of several moments inside a 180° shutter, each a sub-pixel apart — motion blur and anti-aliasing from the same samples |
| **Film** | bloom, halation, vignette, a trace of chromatic fringe, ACES tone mapping, a grade per light rig, and grain that follows the exposure |
| **Camera** | `push-in` `pull-out` `drift` `orbit` `rise` `descend` `tilt-up` `static` `handheld`: slow, across the whole scene, never quite stopping; the air always moves a little |
| **Subjects** | `eye` `brain` `hand` `face` `penguin` `bear` `fish` `bird` (+ `sphere` `cube` `boulder` `iceberg` `orb`), sculpted in code — see below. Each one is alive in a small way: it breathes, blinks, shifts its weight, looks around |

**What "realistic" means here, plainly.** The picture is a lit, lensed 3D render — closer to a stop-motion or
clay-render look than to photography. The subjects are sculpted from soft primitives in code, not scanned or
hand-modelled: the eye, the brain and the bird read well, the penguin and the bear read as a careful model, the
face is the weakest and looks like a mannequin bust. There are no hair or feather strands, no ray-traced
reflections and no fluid simulation. If a shot needs a photoreal animal, it needs a model file or footage; a
new subject is the place to add either.

## Fur, a practical light, living eyes (second pass)

Added after comparing the mode with a reference clip of a penguin chick in a snowstorm:

```js
shot: {
  subject: ['chick', { object: 'star', at: [0.05, 0.4], options: { height: 0.1 } }],   // the first subject is the hero; a star beside it is a prop
  set: 'tundra', light: 'storm', particles: ['blizzard', 'snow'],
  camera: { move: 'push-in', size: 'medium', lens: 85, fstop: 2.8 },
}
```

| what | how it is done |
|---|---|
| **Fur and down** | shells: the coat's mesh is drawn 8–24 times (by tier), each copy a little further out; a copy keeps only the pixels where a strand is still alive at that height. Lit with a wrapped key, sky fill, shade at the roots and light through the tips. `fur(mesh, { length, droop, wind, freq, thin, tip, lenAt })` in a subject's `build`; `lenAt(x, y, z)` shortens or removes it (a face, the skin round an eye). Used by `chick`, `bear`, `bird`, and for the hair of `face` |
| **A practical light** | a subject may return `light: { color, intensity, at, flicker }` (the `star` does): one point light that lights the set and the fur, and hangs a halo in the haze |
| **Catchlights** | every eyeball keeps two small bright reflections between the camera and the key light, and its iris carries a little light of its own, so eyes never go dead in a dark shot |
| **Sky** | `light: 'aurora'` (polar night, green curtains, stars) and `light: 'storm'` (flat, cold, desaturated) |
| **Weather** | `particles: 'blizzard'`: wind-driven snow drawn as streaks; `set: 'tundra'`: packed snow with angular rocks |

What still separates it from that reference, plainly: the reference has groomed strand fur with soft self-shadowing, a
character sculpted and rigged by hand (lids, brows and beak that act), and light that bounces. Here the down is a
stack of shells — it reads as soft clumps, and thins out when the lens is very close; the chick can blink, look
around and shiver, but it cannot act; and the star's light does not cast shadows. Fur is also the most expensive
thing in the mode: a close-up filled with down costs about 4 s per frame at `full` on a 4-core CPU, a wide shot about 2 s
(see the table below).

## Quality tiers and speed

One browser on a software renderer already uses every core, so realistic frames are paid for in time, not in
parallelism. Measured per frame on a 4-core machine without a GPU (December 2026), for a shot without fur (the
penguin example) and for shots with the down-covered `chick`:

| tier | shading | shutter samples | no fur | with fur | for |
|---|---|---|---|---|---|
| `preview` | 50 % | 1 | ≈ 0.4 s | 0.3–0.65 s | `reely preview` — one frame in about 7–15 s including the build and the browser |
| `draft` | 60 % | 2 | 0.85–1.0 s | 0.6–1.2 s | `reely check` on a CPU; `reely render --quality draft` |
| `full` | 80 %, lens and grain at 1080×1920 | 3 | 2.2–2.7 s | 1.7–4.0 s | `reely render` (the default) |
| `ultra` | 100 % | 4 | ≈ 2.5–5 s | more | `reely render --quality ultra`, or a GPU |

Fur costs the most in a close-up, where every one of its shells covers a large part of the frame (the 4.0 s above);
a furry subject far away is cheap, because the number of shells follows its size on screen. **These numbers scale
with the machine:** on a slower or shared CPU a frame takes three to four times as long — a draft chick shot was
measured at 4.4 s per frame on such a machine before the fur was made cheaper. Time one frame with
`reely preview --quality draft` before planning a record.

With two or more CPUs the recorder runs two browsers for a 3D style; on a single CPU (or a container quota of one),
or with less than about 3 GB of free memory, it runs one, because two would only share the same core. It reports
progress on every frame, and says so when no frame arrives for five minutes.

The example video (84 s, 2 015 frames) recorded in 77 minutes at `full` on that machine — 2.3 s per frame overall, with
other jobs sharing the CPU for part of the run. After that, only changed scenes are rendered again: re-assembling it
with every scene unchanged took one minute. `--gpu` on a machine with a real GPU takes the software rasteriser out of
the loop; that path is implemented the same way as for `three3d` but has not been timed on GPU hardware here.

## Adding a subject

Subjects are sculpted in `styles/_models.js`: a list of soft parts is blended into one distance field, meshed
once (surface nets), coloured per vertex and given a material.

```js
Reel.real.subject('seal', {
  about: 'a seal resting on the ice',
  height: 0.7, focus: [0, 0.45, 0.5], turn: 40,
  build({ T3, mat }) {
    const body = Reel.real.sculpture(T3, 'seal', {
      res: 96, min: [-0.5, 0, -1], max: [0.5, 0.8, 1],
      parts: [
        { s: 'ell', at: [0, 0.3, 0], r: [0.3, 0.28, 0.75], color: '#8a8f96' },                 // body
        { s: 'sph', at: [0, 0.45, 0.7], r: 0.2, color: '#8a8f96', k: 0.12 },                   // head, melted in
        { s: 'ell', at: [0.3, 0.12, 0.2], r: [0.2, 0.04, 0.12], color: '#70757c', mirror: true }, // flippers, both sides
        { s: 'ell', at: [0, 0.18, 0], r: [0.25, 0.2, 0.7], color: '#c9ccd0', paint: 0.8 },      // pale belly: colour only
      ],
    }, mat('wet', { color: '#ffffff', vertexColors: true }));
    return { root: body, update(t) { body.scale.y = 1 + Math.sin(t * 1.2) * 0.01; } };   // breathing; must be a pure function of t
  },
});
```

Parts: `ell` (ellipsoid), `sph`, `cap` (a rounded cone from `at` to `to`), `box`; `k` is how softly a part melts
into the rest, `cut` carves, `paint` only colours, `mirror` repeats at −x, `limb` keeps fingers from fusing.
Materials: `skin` `feather` `fur` `wet` `snow` `ice` `rock` `sand` `water` `metal` `plastic` `matte` `horn`
`leaf` `cornea` `glow`, each with overrides (`mat('skin', { color: '#8d5a3c' })`). To use a model file instead,
return its `root` from `build` — the renderer does not care where a mesh comes from.
