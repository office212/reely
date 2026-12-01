# Realism audit (step 1)

What stops the engine from producing a cinematic, realistic picture today. Measured on the repo as of
`80433da`; 15 of the 17 styles are Canvas 2D, two (`three3d`, `space`) are Three.js r187.

| area | today | what limits realism |
|---|---|---|
| **Renderer** | Canvas 2D paths and sprites; a scene is ten flat layers | no geometry, so no perspective, parallax, occlusion or real light |
| **Lighting** | 2D styles fake it with gradients. `three3d`: one hemisphere + one shadowed key + a rim, a blurry studio environment | no area / practical lights, no light that changes during a shot, no visible light in air (shafts, haze), no contact occlusion |
| **Materials** | `three3d`: `MeshStandardMaterial` with a flat colour, roughness and metalness | no surface detail (bump / roughness variation), no skin or snow scattering, no clear coat (wet eyes), no fur / sheen, no translucency |
| **Shadows** | `three3d`: one 2048² PCF map, radius 4.5 | hard-ish, one size everywhere: no penumbra that widens with distance, no ambient occlusion where things touch |
| **Camera** | 2D: none. `three3d`: orbit / dolly / crane keyframes, fixed 24 fps shutter-less sampling | no lens model (focal length, f-stop), no slow push-in / drift presets, no handheld breathing, moves are chosen by the beat rather than the shot |
| **Depth of field** | `three3d`: 30-tap disc, focus is one number per keyframe | focus cannot follow a subject or be racked on a word; highlights do not bloom into bokeh; foreground blur leaks |
| **Motion blur** | none anywhere | every frame is an instant: fast motion strobes at 24 fps |
| **Particles** | `three3d`: one sprite cloud of floating dots | no snow, dust in a light beam, breath or mist; particles are not lit and not depth-sorted against fog |
| **Atmosphere** | linear fog colour | no height fog, no light scattering toward the sun, no aerial perspective |
| **Grain / lens** | 2D styles: paper textures. `three3d`: white-noise grain, vignette, fringe | grain is the same at every brightness and not film-like (no size, no luminance response); no halation, no anamorphic softness |
| **Colour** | sRGB palette colours written straight to the frame (2D) or ACES with no grade (3D) | no scene-referred pipeline for 2D, no look (lift / gamma / gain, teal-orange, bleach) per video |
| **Subjects** | 33 objects, all flat SVG paths in a 100×100 box; `three3d` props are boxes, spheres, tori | nothing organic: no eye, brain, hand, face or animal that can be lit and turned |
| **Scene description** | blocks describe *diagrams*; a 3D shot needs raw `stage: { cam, props }` keyframes | no way to say "a penguin on snow at dawn, slow push-in, rack focus on *feathers*" in a few lines |
| **Speed** | `three3d` at full quality on a CPU: ≈ 1.0 s per frame (≈ 0.24 s in half-resolution draft). Workers are capped at 4, scenes are handed out in file order, and a re-record repeats every scene unless `--scenes` is given by hand | realistic frames cost more than 2D ones, so unchanged scenes must not be rendered twice and every core has to be used |
| **QA** | contact sheet + layout checks on sampled frames; loudness is printed by `record.py` but never checked; nothing looks at the recorded file | a black, frozen or blown-out frame, or a mix that missed −16 LUFS, is only found by watching the video |

What is already right and stays: `render(t)` is a pure function of time, narration-first timing and word
anchors, the block catalog, the layout QA, per-scene segments, deterministic CPU rendering.
