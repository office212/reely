# Credits

Third-party assets bundled with Reely, and what their licences ask.

## The human cast (`assets/makehuman/human.glb`)

- MakeHuman 1.x (www.makehumancommunity.org, <https://github.com/makehumancommunity/makehuman>, commit a8bc2d5): the hm08
  base mesh, its proxy / helper geometry (tights, skirt, hair, eyes, teeth, tongue, lashes), the macro and expression
  targets and the default skeleton with its weights — CC0 1.0 (the licence as shipped: `assets/makehuman/LICENSE.txt`).
  Converted by `tools/makehuman.py` (quantized, sparse targets); no attribution is required.

## The Vitruvian cast (`assets/vitruvian/`: `man.glb`, `woman.glb`, `elder.glb`, `child.glb`, `skin_*.jpg`, `mouth.jpg`)

- Vitruvian for CharMorph (<https://github.com/Upliner/CharMorph-Vitruvian>, commit c252d1f) — CC0 1.0. By Sean Buckley
  (shape, morphs, blendshapes, UVs, textures, rigging) and Olaf Delgado-Friedrichs (the original Antonia, topology), with
  SirMaxim (skin LUT), Upliner (the original Antonia rigging), AgentA1CR (node help, the eyebrows' conversion), Benjamin
  McDonnell (feedback) and Mindfront (the original eyebrow geometry). Based on a modified version of Antonia Polygon
  (<https://sites.google.com/site/antoniapolygon/>), relicensed CC0 with its original author's permission. Used: the
  character mesh and its morphs, the FACS / phoneme expression shape keys (baked into ARKit and viseme blendshapes), the
  modified Rigify rig and its weights, the particle eyelashes and the default eyebrows (`mind_eyebrows_11_Default`,
  geometry by Mindfront), and the 4K UDIM skin and mouth textures (resampled into one atlas).
- The clothing `Pants` and `Shirt` (Vitruvian's `assets/Pants.blend`, `assets/Shirt.blend`) — CC0, by Hope
  (`assets/authors.yaml`). Fitted and decimated; their own textures are not used.
- CharMorph (<https://github.com/Upliner/CharMorph>, commit ec5e13d, GPL-3.0): the Blender add-on `tools/vitruvian.py`
  drives to morph, fit, finalize and rig the character. It is a build tool only: no CharMorph code is bundled with Reely.
  Converted by `tools/vitruvian.py` (Blender's glTF exporter, then gltfpack: quantized, meshopt-compressed); no
  attribution is required by CC0 — it is given gladly.

## The stylized cast (`assets/stylized/`: `man.glb`, `woman.glb`, `hair.glb`)

- Universal Base Characters (Standard: Superhero Male, Superhero Female, the hair set) by Quaternius (quaternius.com) —
  <https://quaternius.itch.io/universal-base-characters>, CC0 1.0 (<https://creativecommons.org/publicdomain/zero/1.0/>).
  Repacked by `tools/stylized.py` (unused attributes dropped, textures as JPEG at 2048 / 1024 / 512 px); no attribution
  is required.

## Skin detail (`assets/makehuman/skin_*.jpg`)

- Infinite, 3D Head Scan by Lee Perry-Smith, CC BY 3.0, based on a work at www.triplegangers.com
  (<https://creativecommons.org/licenses/by/3.0/>; the licence note as shipped: `assets/makehuman/LICENSE-scan.txt`).
  The maps are derived from it by `tools/bake_scan.py`: its displacement, normal, albedo and specular maps, reduced to
  high-frequency, identity-free detail and transferred into MakeHuman's UV space.
- The MakeHuman base mesh (hm08, `base.obj`) and its UV layout: CC0, MakeHuman (www.makehumancommunity.org).
  `tests/skinscan_head.glb` is its head and neck.

## Licensed animals (`assets/animals/`)

Models imported by `tools/animal_import.py`; each keeps its own licence.

<!-- animal:fox -->
- `assets/animals/fox.glb`: Fox: model by PixelMannen (CC0 1.0), rigging and animation by tomkranis (CC BY 4.0), glTF conversion by @AsoboStudio and @scurest (CC BY 4.0), from the Khronos glTF Sample Assets — <https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Fox>, CC BY 4.0 (<https://creativecommons.org/licenses/by/4.0/>).
  576 triangles, textures at most 512×512, clips kept: Walk → walk, Survey → look by `tools/animal_import.py`. Attribution is required wherever the video is published.
<!-- /animal:fox -->
<!-- animal:dog -->
- `assets/animals/dog.glb`: Husky (Animated Animal Pack) by Quaternius (quaternius.com) — <https://quaternius.com/packs/animatedanimals.html>, CC0 1.0 (<https://creativecommons.org/publicdomain/zero/1.0/>).
  1920 triangles, clips kept: Idle → idle, Walk → walk, Idle_2 → look by `tools/animal_import.py`.
<!-- /animal:dog -->
<!-- animal:horse -->
- `assets/animals/horse.glb`: Horse (Animated Animal Pack) by Quaternius (quaternius.com) — <https://quaternius.com/packs/animatedanimals.html>, CC0 1.0 (<https://creativecommons.org/publicdomain/zero/1.0/>).
  2182 triangles, clips kept: Idle → idle, Walk → walk, Idle_2 → look by `tools/animal_import.py`.
<!-- /animal:horse -->
<!-- animal:shiba -->
- `assets/animals/shiba.glb`: Shiba Inu (Animated Animal Pack) by Quaternius (quaternius.com) — <https://quaternius.com/packs/animatedanimals.html>, CC0 1.0 (<https://creativecommons.org/publicdomain/zero/1.0/>).
  1950 triangles, clips kept: Idle → idle, Walk → walk, Idle_2 → look by `tools/animal_import.py`.
<!-- /animal:shiba -->
<!-- animal:wolf -->
- `assets/animals/wolf.glb`: Wolf (Animated Animal Pack) by Quaternius (quaternius.com) — <https://quaternius.com/packs/animatedanimals.html>, CC0 1.0 (<https://creativecommons.org/publicdomain/zero/1.0/>).
  1962 triangles, clips kept: Idle → idle, Walk → walk, Idle_2 → look by `tools/animal_import.py`.
<!-- /animal:wolf -->

## The neural voice (not bundled: `reely voices install kokoro` fetches it into `~/.cache/reely/voices`)

- Kokoro-82M v1.0 by hexgrad (<https://huggingface.co/hexgrad/Kokoro-82M>) — Apache License 2.0; the int8 ONNX export
  and voice table packaged by the sherpa-onnx project (k2-fsa, <https://github.com/k2-fsa/sherpa-onnx>, release
  `tts-models/kokoro-int8-multi-lang-v1_0`, sha256 `72c34723…0653`, its LICENSE shipped inside). Run through the
  sherpa-onnx Python package (Apache License 2.0). Narration audio made with it is the user's own output.
- espeak-ng (<https://github.com/espeak-ng/espeak-ng>, GPL-3.0) is called as an installed program and library (the draft
  voice and the phoneme aligner's reference); none of it is bundled.
