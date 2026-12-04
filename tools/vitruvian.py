#!/usr/bin/env python3
"""
vitruvian.py — the realistic cast's people from the CC0 Vitruvian character → assets/vitruvian/

    bpy-python tools/vitruvian.py --vitruvian /path/to/CharMorph-Vitruvian --charmorph /path/to/CharMorph \\
        --out assets/vitruvian/ [--only man,woman] [--gltfpack /path/to/gltfpack] [--skip-textures]

An OFFLINE build tool: it runs in Blender's Python (`pip install bpy` into a Python 3.13 venv; tested with bpy 5.3) with
the CharMorph add-on (github.com/Upliner/CharMorph) and the Vitruvian character (github.com/Upliner/CharMorph-Vitruvian,
CC0; its *.blend files are Git LFS objects). The renderer never imports it: what it writes is committed. The file parses
on Python 3.10 like every tracked file.

For each member of CAST it drives CharMorph as a person would in its panel: import the character, set the L2 morphs
(sex, age, body type, the face: CAST[name]['morphs'], with a little asymmetry), fit the CC0 clothing (Pants, Shirt — by
Hope), finalize (apply the morphs, import the expression shape keys for the character, add the modified Rigify rig).
Then it
  · bakes the ARKit 52 blendshapes and the 15 Oculus visemes as sums of Vitruvian's FACS keys (ARKIT, VISEMES) and drops
    every other shape key; a key that moves nothing once the eyeballs are gone is dropped too (the eyeLook* keys: the
    runtime's eyeballs aim themselves);
  · removes the eyeballs (Iris, Pupil, Sclera_Cornea, Tearline: styles/_cast.js puts Reel.real.eyeball in each socket,
    whose centre and radius ride in the file's extras) and the body faces the clothes cover (CharMorph's own masks);
  · turns the particle lashes and brows into thin tapering ribbons skinned to the head, each strand carrying the shape
    keys of the skin under its root (they close with the lids and rise with the brows);
  · re-parents the deform bones into one tree (a DEF bone whose Rigify parent is an ORG / MCH bone gets the DEF bone of
    its ORG twin's nearest ancestor: the palms under the hand, the shoulders under the chest), so the exported skeleton
    — deform bones only — poses as one chain;
  · moves the skin's UDIM tiles 1001–1004 into one 2×2 atlas and the mouth's tile 1008 into [0, 1];
  · exports a GLB (Y up, deform bones only, ≤ 4 weights a vertex, morph normals, no images) and runs gltfpack on it
    (KHR_mesh_quantization + EXT_meshopt_compression, which vendor/gltf.min.js decodes), names kept.
The shared textures (once, unless --skip-textures) from the 4K UDIM EXRs, linear → the atlas layout above:
  skin_light.jpg · skin_dark.jpg   albedo 2048² (sRGB): Vitruvian's two skin colours; the runtime blends them by tone
  skin_rough.jpg                   roughness 1024² (× 0.9, Vitruvian's own multiplier)
  skin_normal.jpg                  tangent-space normal 2048² from Skin_Height
  skin_normal_old.jpg              the same with Skin_Age_Height added (the elder's skin)
  mouth.jpg                        the teeth, gums and tongue 512²
  cast.json                        what was made: the sizes, the morphs of each member, the hashes of the inputs

Deterministic: random and numpy are seeded, inputs are read in sorted order, the GLB is written by Blender's exporter and
gltfpack (both deterministic for the same input). Re-running gives byte-identical files (`--check` says which differ).
"""
import argparse
import hashlib
import json
import os
import random
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

FORMAT = "reely-vitruvian/1"

# ── the cast: CharMorph L2 morphs (Vitruvian's morphs/L2 names; most 0…1, a few −1…1) ──────────────────────
CAST = {
    "man": {
        "about": "a man in his thirties",
        "morphs": {
            "Gender_Male": 1.0, "Race_White": 0.35, "Race_MiddleEastern": 0.25, "BodyType_MesoMorph": 0.35,
            "BodyType_Lean": 0.15, "Jaw_Width": 0.3, "Jaw_Definition": 0.35, "Chin_Height": 0.15,
            "Nose_BridgeProminence": 0.3, "Nose_Potrusion": 0.15, "Eyes_EyelidsCrease": 0.2,
            "Face_BrowRidge_Raise": 0.15, "Cheeks_BoneDefinition": 0.25, "Neck_Girth": 0.2, "Generic_Assymetry": 0.22,
        },
    },
    "woman": {
        "about": "a woman in her thirties",
        "morphs": {
            "Gender_Female": 1.0, "Race_Hispanic": 0.3, "Race_White": 0.25, "BodyType_Lean": 0.2,
            "Mouth_Lips_Height": 0.25, "Mouth_Lips_UpperLipArch": 0.2, "Eyes_Size": 0.12, "Cheeks_UpperCheek_Bone": 0.2,
            "Nose_NoseHeight": -0.15, "Chin_Width": -0.15, "Jaw_Mandible": -0.1, "Eyes_EyelidsAngle": 0.1,
            "Generic_Assymetry": -0.18,
        },
    },
    "elder": {
        "about": "a man in his seventies",
        "morphs": {
            "Gender_Male": 1.0, "Age_Old": 0.9, "Race_White": 0.45, "BodyType_EndoMorph": 0.3,
            "Eyes_EyeBagsProminence": 0.45, "Eyes_EyeBagsSize": 0.3, "Ears_Length": 0.35, "Ears_Lobe": 0.3,
            "Nose_Potrusion": 0.2, "Nose_Tip_Potrusion": 0.15, "Jaw_Width": 0.15, "Generic_Assymetry": 0.3,
        },
        "old": True,
    },
    "child": {
        "about": "a child of about eight (Vitruvian's Age_Baby at 0.55 reads as one)",
        "morphs": {"Age_Baby": 0.55, "Gender_Female": 0.25, "Race_White": 0.3, "Race_Hispanic": 0.15, "Generic_Assymetry": 0.15},
    },
}

# ── the ARKit 52 as sums of Vitruvian's FACS keys (CharMorph imports them as Exp_<name>) ───────────────────
ARKIT = {
    "browDownLeft": [("Eyebrows_Lower_Left", 1.0)],
    "browDownRight": [("Eyebrows_Lower_Right", 1.0)],
    "browInnerUp": [("Eyebrows_InnerBrow_Raised_Left", 1.0), ("Eyebrows_InnerBrow_Raised_Right", 1.0)],
    "browOuterUpLeft": [("Eyebrows_OuterBrow_Raised_Left", 1.0)],
    "browOuterUpRight": [("Eyebrows_OuterBrow_Raised_Right", 1.0)],
    "cheekPuff": [("Cheeks_Puffed", 1.0)],
    "cheekSquintLeft": [("Cheeks_Raised_Left", 1.0)],
    "cheekSquintRight": [("Cheeks_Raised_Right", 1.0)],
    "eyeBlinkLeft": [("Eyes_Closed_Left", 1.0)],
    "eyeBlinkRight": [("Eyes_Closed_Right", 1.0)],
    "eyeLookDownLeft": [("Look_Dwn_Left", 1.0)],
    "eyeLookDownRight": [("Look_Dwn_Right", 1.0)],
    "eyeLookInLeft": [("Look_In_Left", 1.0)],
    "eyeLookInRight": [("Look_In_Right", 1.0)],
    "eyeLookOutLeft": [("Look_Out_Left", 1.0)],
    "eyeLookOutRight": [("Look_Out_Right", 1.0)],
    "eyeLookUpLeft": [("Look_Up_Left", 1.0)],
    "eyeLookUpRight": [("Look_Up_Right", 1.0)],
    "eyeSquintLeft": [("Lower_Eyelid_Up_Left", 1.0)],
    "eyeSquintRight": [("Lower_Eyelid_Up_Right", 1.0)],
    "eyeWideLeft": [("Eyes_Opened_Max_Left", 1.0)],
    "eyeWideRight": [("Eyes_Opened_Max_Right", 1.0)],
    "jawForward": [("Jaw_Out", 1.0)],
    "jawLeft": [("Mouth_Closed_Move_Left", 0.6), ("Chew_DIrectional", -0.5)],
    "jawRight": [("Mouth_Closed_Move_Right", 0.6), ("Chew_DIrectional", 0.5)],
    "jawOpen": [("Opened_GLOBAL_Left", 1.0), ("Opened_GLOBAL_Right", 1.0)],
    "mouthClose": [("Mouth_Closed_Jaw_Move", 1.0)],
    "mouthDimpleLeft": [("Lips_Dimple_Left", 1.0)],
    "mouthDimpleRight": [("Lips_Dimple_Right", 1.0)],
    "mouthFrownLeft": [("Frown_Left", 1.0)],
    "mouthFrownRight": [("Frown_Right", 1.0)],
    "mouthFunnel": [("Lips_Up_Funnel", 1.0), ("Lips_Dn_Funnel", 1.0)],
    "mouthLeft": [("Mouth_Closed_Move_Left", 1.0)],
    "mouthLowerDownLeft": [("Lips_Dn_Lower_Left", 1.0)],
    "mouthLowerDownRight": [("Lips_Dn_Lower_Right", 1.0)],
    "mouthPressLeft": [("Lips_Up_Corner_Tight_Left", 1.0), ("Lips_Dn_Corner_Tight_Left", 1.0)],
    "mouthPressRight": [("Lips_Up_Corner_Tight_Right", 1.0), ("Lips_Dn_Corner_Tight_Right", 1.0)],
    "mouthPucker": [("Kiss", 1.0)],
    "mouthRight": [("Mouth_Closed_Move_Right", 1.0)],
    "mouthRollLower": [("Lips_Dn_In", 1.0)],
    "mouthRollUpper": [("Lips_Up_In", 1.0)],
    "mouthShrugLower": [("Lips_Dn_Raised", 1.0)],
    "mouthShrugUpper": [("Lips_Up_Raised_M", 1.0)],
    "mouthSmileLeft": [("Smile_Lips_Closed_Left", 1.0)],
    "mouthSmileRight": [("Smile_Lips_Closed_Right", 1.0)],
    "mouthStretchLeft": [("Lips_Up_Corner_Wide_Left", 1.0), ("Lips_Dn_Corner_Wide_Left", 1.0)],
    "mouthStretchRight": [("Lips_Up_Corner_Wide_Right", 1.0), ("Lips_Dn_Corner_Wide_Right", 1.0)],
    "mouthUpperUpLeft": [("Lips_Up_Raised_Left", 1.0)],
    "mouthUpperUpRight": [("Lips_Up_Raised_Right", 1.0)],
    "noseSneerLeft": [("Nostrils_Corners_Raise_GLOBAL_Left", 1.0)],
    "noseSneerRight": [("Nostrils_Corners_Raise_GLOBAL_Right", 1.0)],
    "tongueOut": [("Tongue_Forward", 1.0)],
}
# the Oculus / ReadyPlayerMe visemes from Vitruvian's phoneme keys (viseme_sil is the rest pose: no key)
VISEMES = {
    "viseme_PP": [("p_b_m_21", 1.0)],
    "viseme_FF": [("f_v_18", 1.0)],
    "viseme_TH": [("th_dh_17", 1.0)],
    "viseme_DD": [("d_t_n_19", 1.0)],
    "viseme_kk": [("k_g_ng_20", 1.0)],
    "viseme_CH": [("sh_ch_jh_zh_16", 1.0)],
    "viseme_SS": [("s_z_15", 1.0)],
    "viseme_nn": [("l_14", 1.0)],
    "viseme_RR": [("r_13", 1.0)],
    "viseme_aa": [("aa_02", 1.0)],
    "viseme_E": [("ey_eh_uh_04", 1.0)],
    "viseme_I": [("y_iy_ih_ix_06", 1.0)],
    "viseme_O": [("ow_08", 1.0)],
    "viseme_U": [("w_uw_07", 1.0)],
}
EYE_MATERIALS = ("Iris", "Pupil", "Sclera_Cornea", "Tearline")
SKIN_TILES = (1001, 1002, 1003, 1004)  # → the atlas: tile i at column i % 2, row i // 2
MOUTH_TILE = 1008
NORMAL_STRENGTH = 30.0  # the height maps' slope → the normal's tilt (the heights are in Vitruvian's own units)
AGE_HEIGHT = 0.3  # Skin_Age_Height (centred on 0.5) added to Skin_Height at this weight for the elder's skin
MIN_DELTA = 1e-4  # metres: a shape key that moves no vertex further than this is empty


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# ── Blender side ─────────────────────────────────────────────────────────────────────────────────────────────
def setup_charmorph(charmorph, vitruvian, work):
    """A scripts dir with CharMorph as an add-on and Vitruvian in its data/characters; enable it and Rigify."""
    import addon_utils
    import bpy

    addons = Path(work) / "scripts" / "addons"
    addons.mkdir(parents=True, exist_ok=True)
    cm = addons / "CharMorph"
    if not cm.exists():
        shutil.copytree(charmorph, cm, ignore=shutil.ignore_patterns(".git", "data"))
    chars = cm / "data" / "characters"
    chars.mkdir(parents=True, exist_ok=True)
    link = chars / "Vitruvian"
    if not link.exists():
        os.symlink(os.path.realpath(vitruvian), link)
    sys.path.insert(0, str(addons))

    def fail(e):
        raise e

    addon_utils.enable("rigify", default_set=True, handle_error=fail)
    addon_utils.enable("CharMorph", default_set=True, handle_error=fail)
    bpy.context.preferences.addons["CharMorph"].preferences.adult_mode = True  # no censor assets: the clothes cover


def clear_scene():
    import bpy

    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.armatures, bpy.data.materials, bpy.data.images, bpy.data.particles, bpy.data.curves):
        for d in list(coll):
            coll.remove(d)


def keys_np(obj):
    import numpy as np

    kb = obj.data.shape_keys.key_blocks
    n = len(obj.data.vertices)
    out = {}
    for k in kb:
        a = np.empty(n * 3, dtype=np.float64)
        k.data.foreach_get("co", a)
        out[k.name] = a.reshape(n, 3)
    return out


def bake_facial_keys(obj, log):
    """Replace every shape key by the ARKit 52 + visemes, made as sums of the Exp_ keys. Returns the names kept."""
    import numpy as np

    K = keys_np(obj)
    basis = K[obj.data.shape_keys.key_blocks[0].name]
    for k in obj.data.shape_keys.key_blocks[1:]:
        if k.relative_key.name != obj.data.shape_keys.key_blocks[0].name:
            raise SystemExit("shape key %s is relative to %s, not the basis" % (k.name, k.relative_key.name))
    want = {}
    for table in (ARKIT, VISEMES):
        for name, parts in table.items():
            d = np.zeros_like(basis)
            for src, w in parts:
                key = "Exp_" + src
                if key not in K:
                    raise SystemExit("Vitruvian has no shape key %s (for %s)" % (key, name))
                d += (K[key] - basis) * w
            want[name] = d
    # drop every key, then add the baked ones in a fixed order
    obj.active_shape_key_index = 0
    for k in list(obj.data.shape_keys.key_blocks)[1:]:
        obj.shape_key_remove(k)
    return want, basis


def apply_keys(obj, want, basis, keep_vertices, log):
    """Add the baked keys (only on `keep_vertices`, the indices left after the eyes and masks went) that still move."""
    import numpy as np

    kept = []
    for name in sorted(want):
        d = want[name][keep_vertices]
        if float(np.abs(d).max()) < MIN_DELTA:
            log("  key %s moves nothing once the eyes are gone: dropped" % name)
            continue
        sk = obj.shape_key_add(name=name, from_mix=False)
        co = basis[keep_vertices] + d
        sk.data.foreach_set("co", co.reshape(-1).astype(np.float64))
        kept.append(name)
    return kept


def main_blender(args):
    import bpy
    import numpy as np

    random.seed(1729)
    np.random.seed(1729)
    log = print
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix="vitruvian-"))
    setup_charmorph(args.charmorph, args.vitruvian, work)
    from CharMorph import common  # noqa: E402  (the add-on, enabled above)

    report = {"format": FORMAT, "members": {}}
    if not args.skip_textures:
        report["textures"] = bake_textures(Path(args.vitruvian), out, log)
    only = args.only.split(",") if args.only else list(CAST)
    for name in [n for n in CAST if n in only]:
        report["members"][name] = build_member(name, CAST[name], args, out, work, log, common)
    old = out / "cast.json"
    if old.exists() and (args.only or args.skip_textures):
        prev = json.loads(old.read_text())
        prev.get("members", {}).update(report["members"])
        if "textures" in report:
            prev["textures"] = report["textures"]
        report = prev
    old.write_text(json.dumps(report, indent=1, sort_keys=True) + "\n")
    shutil.rmtree(work, ignore_errors=True)


def build_member(name, spec, args, out, work, log, common):
    import bpy
    import numpy as np

    random.seed(1729)
    np.random.seed(1729)
    log("── %s" % name)
    clear_scene()
    ui = bpy.context.window_manager.charmorph_ui
    ui.base_model = "Vitruvian"
    ui.fitting_mask = "SEPR"
    if bpy.ops.charmorph.import_char() != {"FINISHED"}:
        raise SystemExit("CharMorph could not import Vitruvian")
    m = common.manager.morpher
    for k, v in sorted(spec["morphs"].items()):
        m.core.prop_set(k, v)
    m.update()
    char = m.core.char
    m.fitter.fit_import([char.assets[a] for a in ("Pants", "Shirt")])
    m.update()
    obj = m.core.obj
    # finalize: the morphs applied, the expression keys for the character, the rig
    ui.fin_morph = "AL"
    ui.fin_expressions = "CH"
    ui.fin_rig = True
    ui.fin_subdivision = "NO"
    ui.fin_csmooth = False
    ui.fin_vg_cleanup = False
    if bpy.ops.charmorph.finalize() != {"FINISHED"}:
        raise SystemExit("CharMorph could not finalize %s" % name)
    rig = [md.object for md in obj.modifiers if md.type == "ARMATURE"][0]
    clothes = sorted([o for o in obj.children if o.type == "MESH" and "charmorph_fit_id" in o.data], key=lambda o: o.name)
    return export_member(name, spec, obj, rig, clothes, args, out, work, log)


def export_member(name, spec, obj, rig, clothes, args, out, work, log):
    import bmesh
    import bpy
    import numpy as np
    from mathutils import kdtree

    me = obj.data
    nv = len(me.vertices)
    co0 = np.empty(nv * 3)
    me.vertices.foreach_get("co", co0)
    co0 = co0.reshape(nv, 3)
    mat_names = [m.name for m in me.materials]
    poly_mat = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get("material_index", poly_mat)
    # the eyes: centre and radius per side from the sclera (Blender frame: x left of the figure is +x, z up, −y forward)
    eye_verts = {}
    for p in me.polygons:
        if mat_names[p.material_index] == "Sclera_Cornea":
            for v in p.vertices:
                eye_verts[v] = 1
    ev = co0[sorted(eye_verts)]
    eyes = {}
    for side, sel in (("L", ev[:, 0] > 0), ("R", ev[:, 0] < 0)):
        e = ev[sel]
        lo, hi = e.min(0), e.max(0)
        c = (lo + hi) / 2
        r = float((hi[0] - lo[0]) / 2)
        eyes[side] = [float(c[0]), float(c[1]), float(c[2]), r]
    # the strands (lashes, brows): ribbons before anything is deleted, so their roots find the skin
    head_c = np.array([0.0, (eyes["L"][1] + eyes["R"][1]) / 2 + 0.07, (eyes["L"][2] + eyes["R"][2]) / 2])
    strands = strand_ribbons(obj, head_c, log)
    # the facial keys (on the whole mesh, before the cut)
    want, basis = bake_facial_keys(obj, log)
    # the cut: the eyeballs, and the skin under the clothes (CharMorph's masks)
    drop_v = np.zeros(nv, dtype=bool)
    eye_mi = [i for i, n in enumerate(mat_names) if n in EYE_MATERIALS]
    drop_f = np.isin(poly_mat, eye_mi)
    masks = [g.index for g in obj.vertex_groups if g.name.startswith("cm_mask_")]
    hidden = np.zeros(nv, dtype=bool)
    for v in me.vertices:
        for g in v.groups:
            if g.group in masks and g.weight > 0.5:
                hidden[v.index] = True
    for p in me.polygons:
        if all(hidden[v] for v in p.vertices):
            drop_f[p.index] = True
    # delete the faces, then the loose vertices; remember which vertices are kept (their order is kept by Blender)
    obj.shape_key_clear()
    used = np.zeros(nv, dtype=bool)
    for p in me.polygons:
        if not drop_f[p.index]:
            used[list(p.vertices)] = True
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(drop_f)[0]], context="FACES_ONLY")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(me)
    bm.free()
    keep = np.nonzero(used)[0]
    if len(me.vertices) != len(keep):
        raise SystemExit("the cut kept %d vertices, expected %d" % (len(me.vertices), len(keep)))
    obj.shape_key_add(name="Basis", from_mix=False)
    kept = apply_keys(obj, want, basis, keep, log)
    # the facial keys on the strands: each strand vertex moves with the skin vertex nearest its root
    tree = kdtree.KDTree(nv)
    for i in range(nv):
        tree.insert(co0[i], i)
    tree.balance()
    for s in strands:
        roots = s["roots"]
        idx = np.array([tree.find(tuple(r))[1] for r in roots], dtype=np.int64)
        so = s["obj"]
        so.shape_key_add(name="Basis", from_mix=False)
        sco = np.empty(len(so.data.vertices) * 3)
        so.data.vertices.foreach_get("co", sco)
        sco = sco.reshape(-1, 3)
        for k in kept:
            d = want[k][idx]
            if float(np.abs(d).max()) < MIN_DELTA:
                continue
            sk = so.shape_key_add(name=k, from_mix=False)
            sk.data.foreach_set("co", (sco + d).reshape(-1))
    # the clothes: their fitted shape baked in, decimated (the assets are dense: ~75 000 vertices each)
    for c in clothes:
        prep_cloth(c, CLOTH_RATIO, log)
    for o in [obj] + clothes + [s["obj"] for s in strands]:
        for a in list(o.data.color_attributes):
            o.data.color_attributes.remove(a)
    # materials: one per role, no images (the runtime brings the shared maps)
    remap_uvs(obj, log)
    role_materials(obj, clothes, strands)
    def_tree(rig, log)
    # the rig on everything that rides it
    for o in [s["obj"] for s in strands]:
        o.parent = rig
        md = o.modifiers.new("rig", "ARMATURE")
        md.object = rig
    # export
    extras = {
        "format": FORMAT,
        "member": name,
        "eyes": {k: [round(x, 5) for x in v] for k, v in eyes.items()},
        "morphs": spec["morphs"],
        "keys": kept,
        "frame": "blender: x left of the figure, z up, -y forward (the glTF exporter turns it to y up, +z forward)",
    }
    bpy.context.scene["reely"] = json.dumps(extras, sort_keys=True)
    tmp = work / (name + ".raw.glb")
    for o in bpy.data.objects:
        o.select_set(False)
    sel = [obj, rig] + clothes + [s["obj"] for s in strands]
    for o in sel:
        o.hide_set(False)
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(tmp), export_format="GLB", use_selection=True, export_extras=True, export_yup=True,
        export_apply=False, export_skins=True, export_def_bones=True, export_all_influences=False,
        export_morph=True, export_morph_normal=True, export_morph_tangent=False, export_animations=False,
        export_image_format="NONE", export_materials="EXPORT", export_texcoords=True, export_normals=True,
        export_tangents=False, export_attributes=False, export_cameras=False, export_lights=False,
        export_rest_position_armature=True, export_try_sparse_sk=True,
    )
    dst = out / (name + ".glb")
    if args.gltfpack:
        subprocess.run([args.gltfpack, "-i", str(tmp), "-o", str(dst), "-cc", "-kn", "-km", "-ke", "-kv", "-vp", "14", "-vtf"], check=True)
    else:
        shutil.copyfile(tmp, dst)
    size = dst.stat().st_size
    log("  %s: %d bytes, %d keys, %d strands meshes" % (dst.name, size, len(kept), len(strands)))
    return {"bytes": size, "sha256": sha256(dst), "keys": len(kept), "vertices": int(len(keep)), "eyes": extras["eyes"]}


SEGMENTS = {"lashes": 4, "brows": 3}  # points along a strand's ribbon


def resample(keys, n):
    """n points evenly along a polyline (by length)."""
    import numpy as np

    k = np.array(keys)
    seg = np.linalg.norm(np.diff(k, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    if s[-1] <= 0:
        return [k[0], k[-1]]
    t = np.linspace(0, s[-1], n)
    return [np.array([np.interp(x, s, k[:, j]) for j in range(3)]) for x in t]


CLOTH_RATIO = 0.3  # the share of a garment's triangles kept


def prep_cloth(c, ratio, log):
    """Bake the fitted shape (the mix of its shape keys) into the vertices, then decimate (collapse) to `ratio`."""
    import bpy
    import numpy as np

    me = c.data
    if me.shape_keys:
        mix = c.shape_key_add(name="__mix", from_mix=True)
        co = np.empty(len(me.vertices) * 3)
        mix.data.foreach_get("co", co)
        c.shape_key_clear()
        me.vertices.foreach_set("co", co)
        me.update()
    n0 = len(me.vertices)
    md = c.modifiers.new("decimate", "DECIMATE")
    md.ratio = ratio
    md.use_collapse_triangulate = False
    with bpy.context.temp_override(object=c, active_object=c):
        bpy.ops.object.modifier_move_to_index(modifier=md.name, index=0)
        bpy.ops.object.modifier_apply(modifier=md.name)
    log("  %s: %d → %d vertices" % (c.name, n0, len(me.vertices)))


def strand_ribbons(obj, head_c, log):
    """The particle lashes and brows → ribbon meshes (2 vertices a hair key, tapering), each a new object."""
    import bpy
    import numpy as np

    out = []
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    head = None
    for psys in ev.particle_systems:
        nm = psys.name
        kind = "lashes" if "lash" in nm.lower() else "brows" if "brow" in nm.lower() else None
        if not kind:
            continue
        mod = [md for md in ev.modifiers if md.type == "PARTICLE_SYSTEM" and md.particle_system.name == nm][0]
        width = 0.00011 if kind == "lashes" else 0.00012
        every = 1 if kind == "lashes" else 2  # every other brow hair: the ribbons are wider than a hair
        verts, faces, roots = [], [], []
        for pi, p in enumerate(psys.particles):
            if pi % every:
                continue
            keys = [np.array(k.co_object(ev, mod, p)) for k in p.hair_keys]
            if len(keys) < 2:
                continue
            keys = resample(keys, SEGMENTS[kind])
            base = len(verts)
            n = len(keys)
            for i, c in enumerate(keys):
                t = keys[min(i + 1, n - 1)] - keys[max(i - 1, 0)]
                t = t / (np.linalg.norm(t) + 1e-12)
                nrm = keys[0] - head_c
                side = np.cross(t, nrm / (np.linalg.norm(nrm) + 1e-12))
                if np.linalg.norm(side) < 1e-6:
                    side = np.array([1.0, 0.0, 0.0])
                side = side / np.linalg.norm(side)
                w = width * (1.0 - 0.85 * i / (n - 1))
                verts.append(tuple(c - side * w))
                verts.append(tuple(c + side * w))
                roots.append(keys[0])
                roots.append(keys[0])
            for i in range(n - 1):
                a = base + i * 2
                faces.append((a, a + 1, a + 3, a + 2))
        if not faces:
            continue
        me = bpy.data.meshes.new(kind)
        me.from_pydata(verts, [], faces)
        me.update()
        so = bpy.data.objects.new(kind, me)
        bpy.context.scene.collection.objects.link(so)
        vg = so.vertex_groups.new(name="DEF-spine.006")
        vg.add(list(range(len(verts))), 1.0, "REPLACE")
        log("  %s: %d strands, %d vertices" % (kind, len(psys.particles), len(verts)))
        out.append({"obj": so, "roots": roots, "kind": kind})
    return out


def def_tree(rig, log):
    """Every DEF bone under a DEF bone: the nearest DEF twin up its ORG twin's (or its own) parent chain."""
    import bpy

    bpy.context.view_layer.objects.active = rig
    for o in bpy.context.selected_objects:
        o.select_set(False)
    rig.hide_set(False)
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = rig.data.edit_bones
    moved = 0
    for b in sorted(eb, key=lambda x: x.name):
        if not b.name.startswith("DEF-") or (b.parent and b.parent.name.startswith("DEF-")):
            continue
        twin = eb.get("ORG-" + b.name[4:]) or b
        p = twin.parent
        while p is not None:
            base = p.name.split("-", 1)[1] if "-" in p.name else p.name
            cand = eb.get("DEF-" + base)
            if cand is not None and cand != b:
                break
            p = p.parent
        if p is not None:
            b.use_connect = False
            b.parent = cand
            moved += 1
    bpy.ops.object.mode_set(mode="OBJECT")
    log("  skeleton: %d deform bones re-parented under deform bones" % moved)


def remap_uvs(obj, log):
    """UDIM → [0, 1]: the skin tiles into a 2×2 atlas, the mouth tile alone."""
    import numpy as np

    me = obj.data
    for layer in me.uv_layers:
        if layer != me.uv_layers.active:
            continue
        uv = np.empty(len(layer.data) * 2)
        layer.data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        tile = np.floor(uv[:, 0] + 1e-6).astype(np.int64)
        tile = np.clip(tile, 0, 7)
        out = uv.copy()
        skin = tile <= 3
        col, row = tile % 2, tile // 2
        out[skin, 0] = (uv[skin, 0] - tile[skin] + col[skin]) / 2
        out[skin, 1] = (uv[skin, 1] - np.floor(uv[skin, 1] + 1e-6)[...] + row[skin]) / 2
        mouth = tile == MOUTH_TILE - 1001
        out[mouth, 0] = uv[mouth, 0] - tile[mouth]
        layer.data.foreach_set("uv", out.reshape(-1))
    # only the active UV map goes out
    for layer in list(me.uv_layers):
        if layer != me.uv_layers.active:
            me.uv_layers.remove(layer)


def role_materials(obj, clothes, strands):
    """Plain glTF materials named by role: skin, mouth, lashes, brows, shirt, pants (no images)."""
    import bpy

    def mat(name, rgb, rough):
        m = bpy.data.materials.get("reely-" + name) or bpy.data.materials.new("reely-" + name)
        m.use_nodes = True
        nt = m.node_tree
        for n in list(nt.nodes):
            nt.nodes.remove(n)
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        outn = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs[0], outn.inputs[0])
        bsdf.inputs["Base Color"].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
        bsdf.inputs["Roughness"].default_value = rough
        return m

    me = obj.data
    names = [m.name if m else "" for m in me.materials]
    roles = []
    for n in names:
        roles.append("mouth" if n == "Mouth" else "lashes" if n == "EyeHair" else "skin")
    mats = {r: mat(r, (0.8, 0.6, 0.5) if r == "skin" else (0.7, 0.4, 0.4), 0.5) for r in sorted(set(roles))}
    for slot in obj.material_slots:
        slot.link = "DATA"
    for i, r in enumerate(roles):  # in place: the faces keep their slot, the slot gets its role's material
        me.materials[i] = mats[r]
    for c in clothes:
        role = "pants" if "pant" in c.name.lower() else "shirt"
        for slot in c.material_slots:
            slot.link = "DATA"
        for i in range(len(c.data.materials)):
            c.data.materials[i] = mat(role, (0.3, 0.3, 0.35), 0.85)
        c.name = role
    for s in strands:
        s["obj"].data.materials.append(mat(s["kind"], (0.05, 0.04, 0.03), 0.6))


# ── textures: the 4K UDIM EXRs → the atlas JPEGs ────────────────────────────────────────────────────────────
def load_exr(path, size):
    """An EXR as a float32 array (h, w, 4), bottom row first, box-downsampled to size × size."""
    import bpy
    import numpy as np

    img = bpy.data.images.load(str(path), check_existing=False)
    img.colorspace_settings.name = "Non-Color"
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    a = a.reshape(h, w, 4)
    f = h // size
    if f > 1:
        a = a.reshape(size, f, size, f, 4).mean(axis=(1, 3))
    return a


def save_jpeg(path, rgb, quality):
    """rgb: (h, w, 3) floats 0…1, bottom row first (Blender's order) → a JPEG with its top row first."""
    import bpy
    import numpy as np

    h, w = rgb.shape[:2]
    img = bpy.data.images.new("tmp-save", w, h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color"
    px = np.ones((h, w, 4), dtype=np.float32)
    px[..., :3] = np.clip(rgb, 0, 1)
    # quantize here so the encoder's input is exactly the same bytes every run
    px[..., :3] = np.round(px[..., :3] * 255) / 255
    img.pixels.foreach_set(px.reshape(-1))
    img.filepath_raw = str(path)
    img.file_format = "JPEG"
    img.save(filepath=str(path), quality=quality)
    bpy.data.images.remove(img)


def srgb(x):
    import numpy as np

    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def atlas(vit, stem, cell, channels=3, extra=None, extra_weight=1.0):
    """The four skin tiles of textures/4K/<stem>.<tile>.exr in a 2×2 atlas of cell² tiles (bottom row first)."""
    import numpy as np

    out = np.zeros((cell * 2, cell * 2, channels), dtype=np.float32)
    for i, t in enumerate(SKIN_TILES):
        a = load_exr(vit / "textures" / "4K" / ("%s.%d.exr" % (stem, t)), cell)[..., :channels]
        if extra:
            a = a + (load_exr(vit / "textures" / "4K" / ("%s.%d.exr" % (extra, t)), cell)[..., :channels] - 0.5) * extra_weight
        col, row = i % 2, i // 2
        out[row * cell:(row + 1) * cell, col * cell:(col + 1) * cell] = a
    return out


def height_normal(h, cell, strength):
    """A tangent-space normal map (OpenGL: +y up the v axis) from a height atlas, each tile on its own (no seams)."""
    import numpy as np

    out = np.zeros(h.shape[:2] + (3,), dtype=np.float32)
    for row in range(2):
        for col in range(2):
            t = h[row * cell:(row + 1) * cell, col * cell:(col + 1) * cell, 0]
            t = np.pad(t, 1, mode="edge")
            dx = (t[1:-1, 2:] - t[1:-1, :-2]) * 0.5
            dy = (t[2:, 1:-1] - t[:-2, 1:-1]) * 0.5
            n = np.stack([-dx * strength, -dy * strength, np.ones_like(dx)], -1)
            n /= np.linalg.norm(n, axis=-1, keepdims=True)
            out[row * cell:(row + 1) * cell, col * cell:(col + 1) * cell] = n * 0.5 + 0.5
    return out


def bake_textures(vit, out, log):
    import numpy as np

    made = {}
    for stem, name in (("Light_Skin_Color", "skin_light.jpg"), ("Dark_Skin_Color", "skin_dark.jpg")):
        a = atlas(vit, stem, 1024)
        save_jpeg(out / name, srgb(a), 88)
        made[name] = float(np.mean(a))
    r = atlas(vit, "Skin_Roughness", 512, 1)
    save_jpeg(out / "skin_rough.jpg", np.repeat(np.clip(r * 0.9, 0, 1), 3, -1), 85)
    h = atlas(vit, "Skin_Height", 1024, 1)
    st = NORMAL_STRENGTH
    save_jpeg(out / "skin_normal.jpg", height_normal(h, 1024, st), 90)
    ho = atlas(vit, "Skin_Height", 1024, 1, extra="Skin_Age_Height", extra_weight=AGE_HEIGHT)
    save_jpeg(out / "skin_normal_old.jpg", height_normal(ho, 1024, st), 90)
    mo = load_exr(vit / "textures" / "4K" / ("Mouth_Color.%d.exr" % MOUTH_TILE), 512)[..., :3]
    save_jpeg(out / "mouth.jpg", srgb(mo), 88)
    res = {}
    for f in sorted(["skin_light.jpg", "skin_dark.jpg", "skin_rough.jpg", "skin_normal.jpg", "skin_normal_old.jpg", "mouth.jpg"]):
        res[f] = {"bytes": (out / f).stat().st_size, "sha256": sha256(out / f)}
        log("  %s: %d bytes" % (f, res[f]["bytes"]))
    res["height_range"] = [float(h.min()), float(h.max())]
    return res


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0], formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--vitruvian", required=True, help="the CharMorph-Vitruvian checkout (with its LFS .blend files)")
    ap.add_argument("--charmorph", required=True, help="the CharMorph add-on checkout")
    ap.add_argument("--out", default="assets/vitruvian/")
    ap.add_argument("--only", default="", help="comma-separated members (default: all of " + " ".join(CAST) + ")")
    ap.add_argument("--gltfpack", default=shutil.which("gltfpack") or "", help="the gltfpack binary (quantization + meshopt)")
    ap.add_argument("--skip-textures", action="store_true")
    args = ap.parse_args(argv)
    try:
        import bpy  # noqa: F401
    except ImportError:
        raise SystemExit("tools/vitruvian.py runs in Blender's Python: pip install bpy (Python 3.13) and run it with that python")
    main_blender(args)


if __name__ == "__main__":
    main()
