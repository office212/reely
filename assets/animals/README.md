# Licensed animal models

`styles/_cast.js` plays `assets/animals/<kind>.glb` for the realistic cast's `dog`, `cat` and `horse` when the file is
here (build.py embeds it into every realistic video that names that animal), and the sculpted animal when it is not.
`options: { model: '<name>' }` on one of them plays another file of this folder (`tests/animalmodel.scene.js` plays
`fox.glb` as the dog). Every file here is written by `tools/animal_import.py`, with its `<name>.json` sidecar
(`reely-animal/1`) and its entry in `CREDITS.md`.

**Shelved:** the realistic Sphynx cat and Akhal-Teke horse (Animal Animator, CC BY 4.0) are on hold and may come back
later. Until then the `cat` is the sculpted one and the `horse` plays Quaternius's CC0 `horse.glb`. Their commands below
stay as examples of the importer's options.

## Adding a licensed model

1. Download the .glb (Sketchfab: "Download 3D model" → glTF → the .glb) into `assets/incoming/` (not committed).
2. Once, outside the repository: `python3.13 -m venv ~/bpy-venv && ~/bpy-venv/bin/pip install bpy` (Blender as a module).
3. Import it (deterministic; run it again any time):

   ```
   # shelved: the two Animal Animator models (see the top of this file)
   ~/bpy-venv/bin/python tools/animal_import.py assets/incoming/akhal-teke.glb --name horse --kind horse \
       --tris 30000 --tex 1024 --height 1.6 \
       --credit "Akhal-Teke Stallion by Animal Animator (animalanimator.com)" --license CC-BY-4.0 \
       --source https://sketchfab.com/3d-models/…
   ~/bpy-venv/bin/python tools/animal_import.py assets/incoming/sphynx.glb --name cat --kind cat --hairless \
       --tris 20000 --tex 1024 --height 0.3 --credit "Sphynx Cat by Animal Animator (animalanimator.com)" \
       --license CC-BY-4.0 --source https://sketchfab.com/3d-models/…
   ~/bpy-venv/bin/python tools/animal_import.py assets/incoming/terrier.glb --name dog --kind dog \
       --tris 25000 --tex 1024 --height 0.4 --credit "Realistic Terrier by 3Dima" --license CC-BY-4.0 --source …
   ```

   It prints the triangles kept, the clips kept (`idle ← …`, `walk ← …`, `look ← …`), the channels it found
   (head neck jaw ears eyes eyelids tail breath) and the measured height / length. A clip it guessed wrong:
   `--clips idle=Idle_Breathe,look=Look_Around` (the names in the file). No idle clip: the animal idles on its channels.
4. Look at it: `./reely preview tests/animalmodel.scene.js --scene 1` after pointing the fixture at the new name, or any
   realistic scene with `shot: 'horse on tundra, golden hour, medium'`.
5. Commit `assets/animals/<name>.glb`, `<name>.json` and `CREDITS.md`. A CC BY model must be credited wherever the video
   is published: the entry in CREDITS.md is the text.

Budgets: a model under ~3 MB (30 k triangles, 1K textures) keeps the page light and the frame near the sculpted
animal's cost; build.py refuses all models of a video together over 48 MB.
