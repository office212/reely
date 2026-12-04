# Credits

Third-party assets bundled with Reely, and what their licences ask.

## The human cast (`assets/makehuman/human.glb`)

- MakeHuman 1.x (www.makehumancommunity.org, <https://github.com/makehumancommunity/makehuman>, commit a8bc2d5): the hm08
  base mesh, its proxy / helper geometry (tights, skirt, hair, eyes, teeth, tongue, lashes), the macro and expression
  targets and the default skeleton with its weights — CC0 1.0 (the licence as shipped: `assets/makehuman/LICENSE.txt`).
  Converted by `tools/makehuman.py` (quantized, sparse targets); no attribution is required.

## Skin detail (`assets/makehuman/skin_*.jpg`)

- Infinite, 3D Head Scan by Lee Perry-Smith, CC BY 3.0, based on a work at www.triplegangers.com
  (<https://creativecommons.org/licenses/by/3.0/>; the licence note as shipped: `assets/makehuman/LICENSE-scan.txt`).
  The maps are derived from it by `tools/bake_scan.py`: its displacement, normal, albedo and specular maps, reduced to
  high-frequency, identity-free detail and transferred into MakeHuman's UV space.
- The MakeHuman base mesh (hm08, `base.obj`) and its UV layout: CC0, MakeHuman (www.makehumancommunity.org).
  `tests/skinscan_head.glb` is its head and neck.
