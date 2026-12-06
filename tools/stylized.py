#!/usr/bin/env python3
"""
stylized.py — the Quaternius Universal Base Characters (CC0) → assets/stylized/ for the cast's `base: 'stylized'`

    python3 tools/stylized.py --man superhero-male.glb --woman superhero-female.glb --hair hair-set.glb [--out assets/stylized]

Reads the three files of the pack's Standard set (quaternius.itch.io/universal-base-characters, CC0 1.0): a male and a
female body (one skinned mesh each with its eyes and brows, a 65-joint humanoid rig, a T pose, no clips, no blendshapes)
and the hair set (unrigged pieces, each placed on the head of the body it was made for).

Writes, byte for byte the same for the same input (numpy + Pillow, no Blender; Python 3.10):
  man.glb, woman.glb   the body, eyes and brows, only the attributes the runtime reads (POSITION NORMAL TEXCOORD_0
                       JOINTS_0 WEIGHTS_0: the extra UV sets and vertex colours are dropped), the materials named by their
                       role (reely-body, reely-eyes, reely-brows), the textures re-encoded as JPEG: the body's colour at
                       2048 px, its normal map at 1024, its roughness at 512, the eyes as they are (256)
  hair.glb             the hair pieces (the brows are left out: each body has its own), material reely-hair, textures at
                       1024 px; each node's extras say which body it sits on ({ "home": "man" | "woman" })
asset.extras.reely is { format: 'reely-stylized/1', source: the input's sha256, member, skin: the texture's mean skin colour
(the runtime's `tone` multiplies the skin by tone / skin) } on a body and { …, pieces: { node:
home }, heads: { man: [x, y, z], woman: … } } on the hair set: where each body's Head bone is at rest (the runtime moves a
piece from its home's head onto the head it is worn on).

styles/_cast.js plays them: `man` / `woman` with `options: { base: 'stylized' }` (build.py embeds the member's GLB and
hair.glb when a realistic scene says `stylized`).
"""
import argparse
import hashlib
import io
import json
import struct
import sys
from pathlib import Path

FORMAT = "reely-stylized/1"
KEEP = ("POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0")
# a hair piece → the body it was modelled on (by its node name); the brows are not hair pieces
HOME = {"Hair_Beard": "man", "Hair_Buzzed": "man", "Hair_SimpleParted": "man",
        "Hair_Buns": "woman", "Hair_BuzzedFemale": "woman", "Hair_Long": "woman"}
# texture size (long side) by the slot it fills and the material's role
SIZES = {("body", "baseColorTexture"): 2048, ("body", "normalTexture"): 1024, ("body", "metallicRoughnessTexture"): 512}
DEFAULT_SIZE = 1024
QUALITY = 88


def read_glb(raw):
    """A .glb's bytes → (json, bin)."""
    if raw[:4] != b"glTF":
        raise ValueError("not a binary glTF")
    n = struct.unpack("<I", raw[12:16])[0]
    j = json.loads(raw[20:20 + n])
    off = 20 + n
    bn = struct.unpack("<I", raw[off:off + 4])[0]
    return j, raw[off + 8:off + 8 + bn]


def write_glb(j, b):
    """(json, bin) → .glb bytes (chunks padded to 4 bytes: json with spaces, bin with zeros)."""
    js = json.dumps(j, separators=(",", ":"), sort_keys=True).encode("utf-8")
    js += b" " * (-len(js) % 4)
    b = bytes(b) + b"\0" * (-len(b) % 4)
    total = 12 + 8 + len(js) + 8 + len(b)
    return (struct.pack("<4sII", b"glTF", 2, total) + struct.pack("<I4s", len(js), b"JSON") + js
            + struct.pack("<I4s", len(b), b"BIN\0") + b)


def role_of(material_name, mesh_name, hair_set):
    """The role a material plays: body, eyes, brows (the body's own) or hair (a piece of the hair set)."""
    m = (material_name or "").lower()
    if hair_set:
        return "hair"
    if "eye" in m:
        return "eyes"
    if "hair" in m:
        return "brows"
    return "body"


def recode(data, size, normal=False):
    """An image's bytes → JPEG bytes, its long side at most `size` px (Lanczos), RGB."""
    from PIL import Image
    im = Image.open(io.BytesIO(data))
    im = im.convert("RGB")
    w, h = im.size
    if max(w, h) > size:
        k = size / max(w, h)
        im = im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
    out = io.BytesIO()
    im.save(out, "JPEG", quality=95 if normal else QUALITY, optimize=True, progressive=False, subsampling=0 if normal else 2)
    return out.getvalue()


def prune(j, reachable):
    """Keep only the reachable nodes (renumbered), the meshes they hold, the materials those use and their textures."""
    nodes = sorted(reachable)
    nmap = {o: n for n, o in enumerate(nodes)}
    j["nodes"] = [j["nodes"][i] for i in nodes]
    for n in j["nodes"]:
        if "children" in n:
            n["children"] = [nmap[c] for c in n["children"] if c in nmap]
    j["scenes"] = [{**sc, "nodes": [nmap[i] for i in sc["nodes"] if i in nmap]} for sc in j["scenes"]]
    meshes = sorted({n["mesh"] for n in j["nodes"] if "mesh" in n})
    mmap = {o: n for n, o in enumerate(meshes)}
    j["meshes"] = [j["meshes"][i] for i in meshes]
    for n in j["nodes"]:
        if "mesh" in n:
            n["mesh"] = mmap[n["mesh"]]
    mats = sorted({p["material"] for me in j["meshes"] for p in me["primitives"] if "material" in p})
    matmap = {o: n for n, o in enumerate(mats)}
    j["materials"] = [j["materials"][i] for i in mats]
    for me in j["meshes"]:
        for p in me["primitives"]:
            if "material" in p:
                p["material"] = matmap[p["material"]]
    refs = []
    for m in j["materials"]:
        refs += [r for r in m.get("pbrMetallicRoughness", {}).values() if isinstance(r, dict) and "index" in r]
        refs += [m[k] for k in ("normalTexture", "occlusionTexture", "emissiveTexture") if k in m]
    texs = sorted({r["index"] for r in refs})
    tmap = {o: n for n, o in enumerate(texs)}
    j["textures"] = [j["textures"][i] for i in texs]
    for r in refs:
        r["index"] = tmap[r["index"]]


def skin_mean(data):
    """The mean colour (#rrggbb) of a body texture's skin: its pixels that are neither the dark underwear nor background."""
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(io.BytesIO(data)).convert("RGB").resize((256, 256), Image.BILINEAR)).reshape(-1, 3).astype(float)
    lum = a @ [0.299, 0.587, 0.114]
    warm = (a[:, 0] > a[:, 2] + 25) & (lum > 70)
    m = a[warm].mean(0) if warm.any() else a.mean(0)
    return "#" + "".join(f"{int(round(v)):02x}" for v in m)


def repack(raw, kind, member=None, heads=None):
    """One input .glb → the repacked .glb's bytes. kind: 'body' or 'hair'."""
    j, b = read_glb(raw)
    hair_set = kind == "hair"
    # ── nodes: the hair set drops the brows (each body has its own) and marks every piece with its home
    if hair_set:
        keep_roots = [i for i in j["scenes"][0]["nodes"] if j["nodes"][i].get("name") in HOME]
        j["scenes"][0]["nodes"] = keep_roots
        for i in keep_roots:
            j["nodes"][i]["extras"] = {"home": HOME[j["nodes"][i]["name"]]}
    # ── materials: by role; every texture slot sized for it
    roles = {}
    for mi, m in enumerate(j.get("materials", [])):
        mesh_name = next((me.get("name") for me in j["meshes"] for p in me["primitives"] if p.get("material") == mi), "")
        roles[mi] = role_of(m.get("name"), mesh_name, hair_set)
        m["name"] = "reely-" + roles[mi]
    tex_size, tex_normal = {}, {}
    for mi, m in enumerate(j.get("materials", [])):
        pbr = m.get("pbrMetallicRoughness", {})
        for slot, ref in list(pbr.items()) + [(k, m[k]) for k in ("normalTexture", "occlusionTexture", "emissiveTexture") if k in m]:
            if not isinstance(ref, dict) or "index" not in ref:
                continue
            img = j["textures"][ref["index"]]["source"]
            size = SIZES.get((roles[mi], slot), DEFAULT_SIZE if roles[mi] != "eyes" else 256)
            tex_size[img] = max(tex_size.get(img, 0), size)
            tex_normal[img] = tex_normal.get(img, False) or slot == "normalTexture"
            ref.pop("texCoord", None)  # every texture reads TEXCOORD_0
    # ── primitives: only the attributes the runtime reads
    for me in j["meshes"]:
        for p in me["primitives"]:
            p["attributes"] = {k: v for k, v in p["attributes"].items() if k in KEEP}
            p.pop("targets", None)
        r = {roles.get(p.get("material")) for p in me["primitives"]} - {None}
        if len(r) == 1:
            me["name"] = r.pop()
    # ── the new buffer: the accessors still used, then the images (re-encoded), each view 4-aligned
    used_acc = set()
    for me in j["meshes"]:
        for p in me["primitives"]:
            used_acc.update(p["attributes"].values())
            if "indices" in p:
                used_acc.add(p["indices"])
    for s in j.get("skins", []):
        if "inverseBindMatrices" in s:
            used_acc.add(s["inverseBindMatrices"])
    for a in j.get("animations", []):
        for smp in a["samplers"]:
            used_acc.update((smp["input"], smp["output"]))
    reachable = set()
    stack = list(j["scenes"][0]["nodes"])
    while stack:
        i = stack.pop()
        if i in reachable:
            continue
        reachable.add(i)
        stack.extend(j["nodes"][i].get("children", []))
    for s in j.get("skins", []):
        reachable.update(s["joints"])
    if hair_set:  # the pieces left out go, with their meshes, materials, textures and accessors
        prune(j, reachable)
        used_acc = set()
        for me in j["meshes"]:
            for p in me["primitives"]:
                used_acc.update(p["attributes"].values())
                if "indices" in p:
                    used_acc.add(p["indices"])
    out = bytearray()
    views = []

    def put(data, extra=None):
        out.extend(b"\0" * (-len(out) % 4))
        v = {"buffer": 0, "byteOffset": len(out), "byteLength": len(data)}
        if extra:
            v.update(extra)
        out.extend(data)
        views.append(v)
        return len(views) - 1

    acc_map, accessors = {}, []
    for ai in sorted(used_acc):
        a = dict(j["accessors"][ai])
        bv = j["bufferViews"][a["bufferView"]]
        comp = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[a["componentType"]]
        ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]]
        stride = bv.get("byteStride", comp * ncomp)
        start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        rows = [b[start + r * stride:start + r * stride + comp * ncomp] for r in range(a["count"])]
        extra = {"target": bv["target"]} if "target" in bv else None
        a["bufferView"] = put(b"".join(rows), extra)
        a.pop("byteOffset", None)
        acc_map[ai] = len(accessors)
        accessors.append(a)
    body_color = {j["textures"][m["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]
                  for m in j.get("materials", []) if m.get("name") == "reely-body" and "baseColorTexture" in m.get("pbrMetallicRoughness", {})}
    skin = None
    used_img = sorted({j["textures"][t]["source"] for t in range(len(j.get("textures", [])))} & set(tex_size))
    img_map, images = {}, []
    for ii in used_img:
        im = j["images"][ii]
        bv = j["bufferViews"][im["bufferView"]]
        data = b[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]]
        jpg = recode(data, tex_size[ii], tex_normal[ii])
        if ii in body_color:
            skin = skin_mean(data)
        img_map[ii] = len(images)
        name = Path(im.get("name") or f"image{ii}").stem.replace("_png", "")
        images.append({"name": name + ".jpg", "mimeType": "image/jpeg", "bufferView": put(jpg)})
    # ── renumber
    for me in j["meshes"]:
        for p in me["primitives"]:
            p["attributes"] = {k: acc_map[v] for k, v in p["attributes"].items()}
            if "indices" in p:
                p["indices"] = acc_map[p["indices"]]
    for s in j.get("skins", []):
        if "inverseBindMatrices" in s:
            s["inverseBindMatrices"] = acc_map[s["inverseBindMatrices"]]
    for a in j.get("animations", []):
        for smp in a["samplers"]:
            smp["input"], smp["output"] = acc_map[smp["input"]], acc_map[smp["output"]]
    for t in j.get("textures", []):
        t["source"] = img_map.get(t["source"], 0)
    j["accessors"], j["bufferViews"], j["images"] = accessors, views, images
    j["buffers"] = [{"byteLength": len(out)}]
    j["asset"] = {"version": "2.0", "generator": "reely tools/stylized.py",
                  "extras": {"reely": {"format": FORMAT, "source": hashlib.sha256(raw).hexdigest(),
                                       **({"member": member, "skin": skin} if member else {}),
                                       **({"pieces": {n["name"]: n["extras"]["home"] for n in j["nodes"] if "extras" in n and "home" in n.get("extras", {})},
                                           "heads": heads or {}} if hair_set else {})}}}
    return write_glb(j, out)


def node_world(j, name):
    """The rest-pose world position [x, y, z] (metres, glTF's frame) of the node called `name`: its chain of TRS composed."""
    import numpy as np

    def trs(n):
        if "matrix" in n:
            return np.array(n["matrix"], dtype=float).reshape(4, 4).T
        x, y, z, w = n.get("rotation", [0, 0, 0, 1])
        r = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                      [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                      [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        m = np.eye(4)
        m[:3, :3] = r * np.array(n.get("scale", [1, 1, 1]))
        m[:3, 3] = n.get("translation", [0, 0, 0])
        return m
    parent = {c: i for i, n in enumerate(j["nodes"]) for c in n.get("children", [])}
    i = next(k for k, n in enumerate(j["nodes"]) if n.get("name") == name)
    m = np.eye(4)
    while i is not None:
        m = trs(j["nodes"][i]) @ m
        i = parent.get(i)
    return [round(float(v), 5) for v in m[:3, 3]]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0], formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--man", required=True, help="the pack's male body (.glb)")
    ap.add_argument("--woman", required=True, help="the pack's female body (.glb)")
    ap.add_argument("--hair", required=True, help="the pack's hair set (.glb)")
    ap.add_argument("--out", default=str(Path(__file__).resolve().parents[1] / "assets" / "stylized"))
    a = ap.parse_args(argv)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    heads = {m: node_world(read_glb(Path(src).read_bytes())[0], "Head") for m, src in (("man", a.man), ("woman", a.woman))}
    for src, name, kind, member in ((a.man, "man.glb", "body", "man"), (a.woman, "woman.glb", "body", "woman"), (a.hair, "hair.glb", "hair", None)):
        raw = Path(src).read_bytes()
        glb = repack(raw, kind, member, heads)
        (out / name).write_bytes(glb)
        print(f"  {name:10s} {len(raw) / 1e6:5.1f} MB → {len(glb) / 1e6:4.1f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
