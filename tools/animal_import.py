#!/usr/bin/env python3
"""
animal_import.py — a licensed animal model (.glb) → assets/animals/<name>.glb + <name>.json for the realistic cast

    python tools/animal_import.py <in.glb> --name horse --tris 30000 --tex 1024 \\
        --credit "Akhal-Teke Stallion by Animal Animator (animalanimator.com)" --license CC-BY-4.0 --source <url> \\
        [--height 1.6] [--clips idle=Idle,walk=Walk,look=LookAround] [--hairless] [--kind horse] [--out assets/animals]

Runs offline with Blender's Python module (`pip install bpy` into a Python 3.13 venv outside the repository: the
bpy wheel is not a dependency of Reely). The pure parts (the channel map, the clip choice, the sidecar, the CREDITS.md
entry) need no bpy and are unit-tested (tests/unit/animal_import_test.py); this file still parses on Python 3.10.

What it does, in order (deterministic: the same input and options give the same bytes):
  1. imports the glTF; drops what is not the animal (bone display shapes, empties, cameras, lights);
  2. decimates every mesh by one ratio to the triangle budget (--tris; collapse, the skin weights interpolated). A mesh
     with shapekeys is decimated without them and each key is carried over as the inverse-distance mean of the deltas
     of its three nearest source vertices, so a blink or a jaw shape survives the new topology;
  3. scales every texture down to --tex px on its long side (1024 or 2048 is the useful range);
  4. keeps the clips named for idle, walk and look (found by name, or --clips role=Clip), renamed to the role; drops
     the rest;
  5. maps the rig's bones and shapekeys to the Reel channels head neck jaw ears eyes eyelids tail breath (channel_map);
  6. measures the rest pose: the height and length (metres, after --height's scale), the ground, the centre, which way
     the head faces (the runtime turns the animal to face +z) and where the head is;
  7. writes <out>/<name>.glb, <out>/<name>.json (`reely-animal/1`) and the CREDITS.md entry (replaced in place when the
     name is imported again).

styles/_cast.js plays it: the dog, cat and horse use assets/animals/<kind>.glb when it is there (build.py embeds it)
and their procedural sculpture when not; `options: { model: '<name>' }` names another file (the Fox test).
"""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FORMAT = "reely-animal/1"
CHANNELS = ("head", "neck", "jaw", "ears", "eyes", "eyelids", "tail", "breath")
ROLES = ("idle", "walk", "look")
# a clip's role → the words its name may hold, best first
CLIP_WORDS = {
    "idle": ["idle", "stand", "standing", "breathe", "breathing", "breath", "rest", "wait", "still"],
    "walk": ["walk", "walking", "walkcycle", "trot", "amble"],
    "look": ["look", "lookaround", "looking", "survey", "around", "alert", "sniff", "turnhead"],
}
LICENSES = {
    "CC0-1.0": ("CC0 1.0", "https://creativecommons.org/publicdomain/zero/1.0/"),
    "CC-BY-4.0": ("CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"),
    "CC-BY-3.0": ("CC BY 3.0", "https://creativecommons.org/licenses/by/3.0/"),
}


# ── pure parts ─────────────────────────────────────────────────────────────
def tokens(name):
    """A bone or shapekey name → its lower-case words, without rig prefixes or numbers: 'b_LeftLeg01_015' → ['b', 'left', 'leg']."""
    s = re.sub(r"^(mixamorig\d*|def|org|mch|bip\d*|bone)[:_\-. ]", "", str(name), flags=re.I)
    s = re.sub(r"([a-z])([A-Z])", r"\1 \2", s)
    s = re.sub(r"([A-Za-z])(\d)", r"\1 \2", s)
    return [w for w in re.split(r"[^a-z0-9]+", s.lower()) if w and not w.isdigit()]


def side_of(name):
    """'L', 'R' or None: Left / Right / L / R as a word, or a .l / _r suffix."""
    w = tokens(name)
    if "left" in w or "l" in w or re.search(r"[._\-]l(\.\d+)?$", str(name), re.I):
        return "L"
    if "right" in w or "r" in w or re.search(r"[._\-]r(\.\d+)?$", str(name), re.I):
        return "R"
    return None


def _has(name, *words):
    w = tokens(name)
    return any(x in w for x in words)


def channel_map(bones, shapekeys=()):
    """
    The rig → Reel channels: { channel: { bones: [...], shapekeys: [...] } } for the channels found (CHANNELS order).
    `bones` in hierarchy order (parents first), `shapekeys` as the meshes have them. Pairs (ears, eyes, eyelids) are
    left first; a chain (neck, tail) runs from the root outwards; head, jaw and breath are one bone. Pure.
    """
    bones = [str(b) for b in bones]
    keys = sorted(dict.fromkeys(str(k) for k in shapekeys if str(k).lower() not in ("basis", "reference")))
    out = {}

    def pair(cands):
        firsts = []
        for s in ("L", "R"):
            got = [b for b in cands if side_of(b) == s]
            if got:
                firsts.append(got[0])
        return firsts or cands[:1]

    def put(ch, b=(), k=()):
        b, k = [x for x in b if x], [x for x in k if x]
        if b or k:
            out[ch] = {"bones": b, "shapekeys": k}

    head = [b for b in bones if _has(b, "head") and not _has(b, "end", "top", "nub", "tip")]
    put("head", head[:1])
    put("neck", [b for b in bones if _has(b, "neck") and not _has(b, "end", "nub")])
    put("jaw", [b for b in bones if _has(b, "jaw", "mandible", "lowerjaw")][:1], [k for k in keys if _has(k, "jaw") or re.search(r"mouth.?open", k, re.I)])
    put("ears", pair([b for b in bones if (_has(b, "ear") or any(w.startswith("ear") and w not in ("earth",) for w in tokens(b))) and not _has(b, "end", "nub")]))
    lid = lambda n: _has(n, "lid", "eyelid", "blink", "lids") or re.search(r"eyelid|blink|eyes?close", n, re.I)
    put("eyes", pair([b for b in bones if _has(b, "eye", "eyeball") and not lid(b) and not _has(b, "brow", "lash", "end", "nub")]))
    lids = [b for b in bones if lid(b) and not _has(b, "end", "nub")]
    put("eyelids", [b for b in lids if not _has(b, "lower", "bottom", "low")] or lids, [k for k in keys if lid(k)])
    put("tail", [b for b in bones if _has(b, "tail") and not _has(b, "end", "nub", "tip")])
    rigging = lambda n: _has(n, "pole", "target", "ik", "ctrl", "control", "helper")  # IK poles / controls: not the body
    bones = [b for b in bones if not rigging(b)]
    limb = lambda n: _has(n, "leg", "foot", "paw", "hoof", "arm", "hand", "shoulder", "thigh", "shin", "knee", "elbow")
    chest = [b for b in bones if _has(b, "chest", "ribcage", "ribs", "thorax")]
    spine = [b for b in bones if _has(b, "spine", "back", "torso") and not limb(b)]
    put("breath", (chest[:1] or spine[-1:]), [k for k in keys if re.search(r"breath|inhale", k, re.I)])
    return {ch: out[ch] for ch in CHANNELS if ch in out}


def parse_clips(arg):
    """'idle=Idle,look=Survey' → {'idle': 'Idle', 'look': 'Survey'}; an unknown role raises ValueError."""
    out = {}
    for part in [p for p in (arg or "").split(",") if p.strip()]:
        if "=" not in part:
            raise ValueError(f"--clips {part!r}: write role=Clip (roles: {' '.join(ROLES)})")
        role, clip = (x.strip() for x in part.split("=", 1))
        if role not in ROLES:
            raise ValueError(f"--clips {role!r}: the roles are {' '.join(ROLES)}")
        out[role] = clip
    return out


def pick_clips(names, want=None):
    """The source clip for each role: {role: clip name} (a role without one is left out). `want` (parse_clips) wins;
    a name it gives that the file does not have raises ValueError with the names there are. Pure."""
    names = [str(n) for n in names]
    want = want or {}
    out = {}
    for role in ROLES:
        if role in want:
            if want[role] not in names:
                raise ValueError(f"--clips {role}={want[role]}: the file has no clip of that name (have: {', '.join(names) or 'none'})")
            out[role] = want[role]
            continue
        for word in CLIP_WORDS[role]:
            hit = [n for n in names if n.lower() == word] or [n for n in names if word in tokens(n) or word in n.lower().replace(" ", "")]
            if hit:
                out[role] = sorted(hit, key=lambda n: (len(n), n))[0]
                break
    return out


def tex_size(w, h, cap):
    """An image's size scaled down so its long side is at most `cap` (never up), each side at least 1."""
    if max(w, h) <= cap:
        return int(w), int(h)
    k = cap / float(max(w, h))
    return max(1, int(round(w * k))), max(1, int(round(h * k)))


def facing(head, hip):
    """The turn (radians, about +y) that makes an animal whose head is at `head` and hips at `hip` (glTF x, z) face +z."""
    import math

    dx, dz = head[0] - hip[0], head[1] - hip[1]
    if abs(dx) < 1e-9 and abs(dz) < 1e-9:
        return 0.0
    return r6(-math.atan2(dx, dz))


def r6(v):
    return float(f"{v:.6f}") + 0.0


def sidecar(name, *, source, credit, license, url, sha256, measure, clips, channels, shapekeys, tris_in, tris, textures, hairless=False, kind=None):
    """The <name>.json the runtime and the credits read (format reely-animal/1). Pure; keys in a fixed order."""
    lic = LICENSES.get(license, (license, ""))
    d = {
        "format": FORMAT,
        "name": name,
        "file": f"{name}.glb",
        "kind": kind,
        "credit": credit,
        "license": license,
        "licenseName": lic[0],
        "licenseUrl": lic[1],
        "source": url,
        "sourceSha256": sha256,
        "hairless": bool(hairless),
        "scale": float(f"{measure['scale']:.9g}"),
        "height": r6(measure["height"]),
        "length": r6(measure["length"]),
        "ground": r6(measure["ground"]),
        "center": [r6(v) for v in measure["center"]],
        "facing": r6(measure["facing"]) if abs(measure["facing"]) > 1e-4 else 0.0,
        "focus": [r6(v) for v in measure["focus"]],
        "clips": {role: {"from": c["from"], "seconds": r6(c["seconds"])} for role, c in sorted(clips.items(), key=lambda x: ROLES.index(x[0]))},
        "channels": channels,
        "shapekeys": sorted(shapekeys),
        "triangles": {"source": int(tris_in), "kept": int(tris)},
        "textures": [[n, int(w), int(h)] for n, w, h in textures],
        "importer": "tools/animal_import.py",
    }
    return d


def credits_entry(meta):
    """The CREDITS.md block of one animal, between markers so a second import replaces it."""
    n = meta["name"]
    lic = meta["licenseName"] + (f" (<{meta['licenseUrl']}>)" if meta.get("licenseUrl") else "")
    src = f" — <{meta['source']}>" if meta.get("source") else ""
    lines = [
        f"<!-- animal:{n} -->",
        f"- `assets/animals/{n}.glb`: {meta['credit']}{src}, {lic}.",
        "  "
        + (f"Decimated from {meta['triangles']['source']} to {meta['triangles']['kept']} triangles" if meta["triangles"]["kept"] < meta["triangles"]["source"] else f"{meta['triangles']['kept']} triangles")
        + (", textures at most " + " · ".join(f"{w}×{h}" for _n, w, h in meta["textures"]) if meta["textures"] else "")
        + (f", clips kept: {', '.join(c['from'] + ' → ' + r for r, c in meta['clips'].items())}" if meta["clips"] else ", no clips")
        + " by `tools/animal_import.py`." + (" Attribution is required wherever the video is published." if meta["license"].startswith("CC-BY") else ""),
        f"<!-- /animal:{n} -->",
    ]
    return "\n".join(lines) + "\n"


CREDITS_HEAD = "## Licensed animals (`assets/animals/`)"


def update_credits(text, meta):
    """CREDITS.md with this animal's entry put in (replacing an older one of the same name). Pure."""
    entry = credits_entry(meta)
    n = re.escape(meta["name"])
    pat = re.compile(rf"<!-- animal:{n} -->.*?<!-- /animal:{n} -->\n?", re.S)
    if pat.search(text):
        return pat.sub(lambda _m: entry, text)
    if CREDITS_HEAD not in text:
        text = text.rstrip("\n") + f"\n\n{CREDITS_HEAD}\n\nModels imported by `tools/animal_import.py`; each keeps its own licence.\n\n"
        return text + entry
    i = text.index(CREDITS_HEAD)
    nxt = text.find("\n## ", i + len(CREDITS_HEAD))
    end = len(text) if nxt < 0 else nxt + 1
    body = text[:end].rstrip("\n") + "\n" + entry
    return body + ("\n" + text[end:] if nxt >= 0 else "")


# ── the Blender part ───────────────────────────────────────────────────────
def blender_import(src, out_glb, *, tris_budget, tex_cap, want_clips, height=None):
    """Run steps 1–6 in bpy and export the GLB. Returns what sidecar() needs. Imports bpy here: the tool's pure parts
    (and its tests) run without Blender."""
    import bpy  # noqa: the bpy wheel, Python 3.13
    import bmesh  # noqa
    import mathutils
    from mathutils import kdtree

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src))
    shapes = {pb.custom_shape for o in bpy.data.objects if o.type == "ARMATURE" for pb in o.pose.bones if pb.custom_shape}
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and o not in shapes]
    for o in list(bpy.data.objects):
        if o not in arms and o not in meshes and o.type != "EMPTY":
            bpy.data.objects.remove(o, do_unlink=True)
    meshes.sort(key=lambda o: o.name)
    arm = arms[0] if arms else None

    def ntris(o):
        return sum(len(p.vertices) - 2 for p in o.data.polygons)

    tris_in = sum(ntris(o) for o in meshes)
    ratio = min(1.0, tris_budget / float(max(1, tris_in)))
    keynames = set()
    for o in meshes:
        bpy.context.view_layer.objects.active = o
        sk = o.data.shape_keys
        saved = []
        if sk and len(sk.key_blocks) > 1:
            basis = [v.co.copy() for v in sk.key_blocks[0].data]
            for kb in sk.key_blocks[1:]:
                saved.append((kb.name, [kb.data[i].co - basis[i] for i in range(len(basis))]))
                keynames.add(kb.name)
            tree = kdtree.KDTree(len(basis))
            for i, co in enumerate(basis):
                tree.insert(co, i)
            tree.balance()
            o.shape_key_clear()
        if ratio < 1.0:
            m = o.modifiers.new("reely_decimate", "DECIMATE")
            m.decimate_type = "COLLAPSE"
            m.ratio = ratio
            m.use_collapse_triangulate = True
            bpy.ops.object.modifier_move_to_index(modifier=m.name, index=0)
            bpy.ops.object.modifier_apply(modifier=m.name)
        if saved:
            o.shape_key_add(name="Basis", from_mix=False)
            for kname, delta in saved:
                kb = o.shape_key_add(name=kname, from_mix=False)
                for i, v in enumerate(o.data.vertices):
                    near = tree.find_n(v.co, 3)
                    wsum, acc = 0.0, mathutils.Vector((0.0, 0.0, 0.0))
                    for _co, j, d in near:
                        w = 1.0 / max(d, 1e-6)
                        acc += delta[j] * w
                        wsum += w
                    kb.data[i].co = v.co + acc / max(wsum, 1e-12)
    tris = sum(ntris(o) for o in meshes)

    textures = []
    for img in sorted(bpy.data.images, key=lambda i: i.name):
        if img.size[0] == 0:
            continue
        w, h = tex_size(img.size[0], img.size[1], tex_cap)
        if (w, h) != tuple(img.size):
            img.scale(w, h)
        textures.append((img.name, w, h))

    # the clips: the roles' sources, renamed to the role (a source serving two roles is copied); the rest removed
    actions = sorted(bpy.data.actions, key=lambda a: a.name)
    roles = pick_clips([a.name for a in actions], want_clips)
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    clips, keep = {}, []
    for role in ROLES:
        if role not in roles:
            continue
        a = bpy.data.actions[roles[role]]
        a = a.copy() if a in keep else a
        clips[role] = {"from": roles[role], "seconds": (a.frame_range[1] - a.frame_range[0]) / fps}
        keep.append(a)
    for a in actions:
        if a not in keep:
            bpy.data.actions.remove(a)
    for a, role in zip(keep, [r for r in ROLES if r in roles]):
        a.name = role
    if arm is not None:
        if arm.animation_data:
            for tr in list(arm.animation_data.nla_tracks):
                arm.animation_data.nla_tracks.remove(tr)
            arm.animation_data.action = None
            for a in keep:
                tr = arm.animation_data.nla_tracks.new()
                tr.name = a.name
                st = tr.strips.new(a.name, int(a.frame_range[0]), a)
                st.name = a.name
                tr.mute = True

    # the rest pose, measured (Blender is z-up; glTF is y-up: (x, y, z)_gltf = (x, z, -y)_blender)
    bones = []
    if arm is not None:
        def walk(b):
            bones.append(b.name)
            for c in sorted(b.children, key=lambda c: c.name):
                walk(c)
        for b in sorted([b for b in arm.data.bones if b.parent is None], key=lambda b: b.name):
            walk(b)
        arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    lo = mathutils.Vector((1e9, 1e9, 1e9))
    hi = -lo
    for o in meshes:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        for v in me.vertices:
            p = o.matrix_world @ v.co
            lo = mathutils.Vector(map(min, lo, p))
            hi = mathutils.Vector(map(max, hi, p))
        ev.to_mesh_clear()
    if arm is not None:
        arm.data.pose_position = "POSE"
    raw_h = hi.z - lo.z
    scale = (height / raw_h) if height else 1.0
    channels = channel_map(bones, keynames)

    def g(p):  # blender world → glTF metres
        return (p.x * scale, p.z * scale, -p.y * scale)

    cx, cz = (lo.x + hi.x) / 2 * scale, -(lo.y + hi.y) / 2 * scale
    headb = channels.get("head", {}).get("bones", [None])[0] if channels.get("head") else None
    hipb = next((b for b in bones if _has(b, "hip", "hips", "pelvis", "root")), bones[0] if bones else None)
    fc, focus = 0.0, (0.0, raw_h * scale * 0.8, 0.0)
    if arm is not None and headb and hipb:
        hp = g(arm.matrix_world @ arm.data.bones[headb].head_local)
        pp = g(arm.matrix_world @ arm.data.bones[hipb].head_local)
        fc = facing((hp[0], hp[2]), (pp[0], pp[2]))
        import math

        x, z = hp[0] - cx, hp[2] - cz
        c, s = math.cos(fc), math.sin(fc)
        focus = (x * c + z * s, hp[1] - lo.z * scale, -x * s + z * c)
    ext = sorted([(hi.x - lo.x) * scale, (hi.y - lo.y) * scale])
    measure = {"scale": scale, "height": raw_h * scale, "length": ext[-1], "ground": lo.z * scale, "center": (cx, cz), "facing": fc, "focus": focus}

    for o in bpy.context.view_layer.objects:
        o.select_set(o in meshes or o is arm)
    out_glb.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb), export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
        export_skins=True, export_morph=True, export_animations=bool(keep), export_animation_mode="NLA_TRACKS",
        export_image_format="AUTO", export_extras=False, export_cameras=False, export_lights=False,
    )
    return {"measure": measure, "clips": clips, "channels": channels, "shapekeys": sorted(keynames), "tris_in": tris_in, "tris": tris, "textures": textures}


def main(argv=None):
    ap = argparse.ArgumentParser(prog="animal_import.py", description="a licensed animal .glb → assets/animals/<name>.glb + .json (run with bpy's Python)")
    ap.add_argument("src", help="the source .glb / .gltf")
    ap.add_argument("--name", required=True, help="the asset's name: dog, cat, horse (what the cast looks for) or your own (options.model)")
    ap.add_argument("--tris", type=int, default=30000, help="the triangle budget (default 30000)")
    ap.add_argument("--tex", type=int, default=1024, help="the textures' long side at most, px (default 1024)")
    ap.add_argument("--credit", required=True, help='who made it, as the licence asks to credit ("… by …")')
    ap.add_argument("--license", required=True, help="an SPDX id: CC0-1.0, CC-BY-4.0, CC-BY-3.0")
    ap.add_argument("--source", default="", help="where the model came from (a URL)")
    ap.add_argument("--height", type=float, help="the animal's standing height in metres (default: the file's own units are metres)")
    ap.add_argument("--clips", default="", help="role=Clip overrides: idle=…,walk=…,look=…")
    ap.add_argument("--hairless", action="store_true", help="no fur groom over the model (a sphynx cat)")
    ap.add_argument("--kind", choices=["dog", "cat", "horse"], help="the cast animal it plays (informational)")
    ap.add_argument("--out", default=str(ROOT / "assets" / "animals"), help="the folder (default assets/animals)")
    ap.add_argument("--credits", default=str(ROOT / "CREDITS.md"), help="the CREDITS.md to update ('' for none)")
    a = ap.parse_args(argv)
    if not re.fullmatch(r"[a-z][a-z0-9_-]*", a.name):
        ap.error("--name: lower-case letters, digits, - and _")
    if a.license not in LICENSES:
        print(f"note: licence {a.license!r} is not one of {', '.join(LICENSES)} — written as given", file=sys.stderr)
    try:
        want = parse_clips(a.clips)
    except ValueError as e:
        ap.error(str(e))
    src = Path(a.src)
    out = Path(a.out)
    got = blender_import(src, out / f"{a.name}.glb", tris_budget=a.tris, tex_cap=a.tex, want_clips=want, height=a.height)
    meta = sidecar(a.name, source=a.source, credit=a.credit, license=a.license, url=a.source, sha256=hashlib.sha256(src.read_bytes()).hexdigest(), hairless=a.hairless, kind=a.kind, **got)
    (out / f"{a.name}.json").write_text(json.dumps(meta, indent=1) + "\n", encoding="utf-8")
    if a.credits:
        cp = Path(a.credits)
        cp.write_text(update_credits(cp.read_text(encoding="utf-8") if cp.is_file() else "# Credits\n", meta), encoding="utf-8")
    size = (out / f"{a.name}.glb").stat().st_size
    clips_txt = ", ".join(r + "←" + c["from"] for r, c in meta["clips"].items()) or "none"
    print(f"{a.name}.glb  {size / 1e3:.0f} KB · {got['tris']} triangles (from {got['tris_in']}) · clips: {clips_txt}")
    print("channels: " + (", ".join(f"{k} {'+'.join(v['bones'] + v['shapekeys'])}" for k, v in meta["channels"].items()) or "none"))
    print(f"height {meta['height']:.3f} m · length {meta['length']:.3f} m · facing {meta['facing']:.3f} rad · textures {', '.join(f'{w}×{h}' for _, w, h in meta['textures']) or 'none'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
