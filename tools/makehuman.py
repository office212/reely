#!/usr/bin/env python3
"""
makehuman.py — the realistic cast's human from the MakeHuman CC0 base mesh → assets/makehuman/human.glb

    python3 tools/makehuman.py --source /path/to/makehuman-repo --out assets/makehuman/

Reads (CC0 1.0, LICENSE.ASSETS.md of the MakeHuman repository):
  makehuman/data/3dobjs/base.obj                    the hm08 base mesh: 19 158 vertices, the body and its helpers
  makehuman/data/targets/macrodetails/*.target      the macro targets: {ethnic}-{gender}-{age} and
                                                    universal-{gender}-{age}-{muscle}-{weight}
  makehuman/data/targets/expression/units/caucasian/*.target   the 33 FACS-like expression units
  makehuman/data/rigs/default.mhskel + default_weights.mhw     the default skeleton (163 bones) and its skin weights

Writes, byte for byte the same for the same source:
  human.glb     one skinned mesh, one primitive per part (body, tights, skirt, hair, eye.L, eye.R, teeth.upper,
                teeth.lower, tongue, lashes.L, lashes.R; the joint cubes and the genital helper are dropped);
                KHR_mesh_quantization: positions SHORT in 0.1 mm (the source's own precision), normals BYTE, UVs
                USHORT (MakeHuman's default UV map, v flipped for glTF), JOINTS_0 UBYTE, WEIGHTS_0 UBYTE (≤ 4 per vertex,
                summing to 255); the skeleton as nodes (bones without rotation: the frame of the world, heads from the
                mhskel joint groups) with inverse bind matrices that also carry the dequantization; morph targets as
                sparse SHORT accessors in the same 0.1 mm units — the macro targets for gender × age (child young old) ×
                ethnicity and the universal weight / muscle targets, then the expression units (face only).
                mesh.extras.targetNames names them; asset.extras.reely holds what the runtime (styles/_cast.js) needs:
                the quantization, the bones with the vertices whose mean is each joint, the factor of every macro target.
  LICENSE.txt   the source's LICENSE.ASSETS.md with the commit it was read from

A pure function of the files: no time stamps, sorted inputs, fixed float formatting. numpy only; Python 3.10.
"""
import argparse
import json
import shutil
import struct
import subprocess
import sys
from pathlib import Path

import numpy as np

FORMAT = "reely-makehuman/1"
Q = 1e-4  # metres per quantization unit: 0.1 mm = 0.001 dm, the precision MakeHuman's files are written in
# the parts kept, in order: the obj group(s) → the primitive's name
PARTS = [
    ("body", ["body"]),
    ("tights", ["helper-tights"]),
    ("skirt", ["helper-skirt"]),
    ("hair", ["helper-hair"]),
    ("eye.L", ["helper-l-eye"]),
    ("eye.R", ["helper-r-eye"]),
    ("teeth.upper", ["helper-upper-teeth"]),
    ("teeth.lower", ["helper-lower-teeth"]),
    ("tongue", ["helper-tongue"]),
    ("lashes.L", ["helper-l-eyelashes-1", "helper-l-eyelashes-2"]),
    ("lashes.R", ["helper-r-eyelashes-1", "helper-r-eyelashes-2"]),
]
ETHNIC = ["african", "asian", "caucasian"]
GENDER = ["female", "male"]
AGES = ["child", "young", "old"]  # baby is left out: the cast's youngest shape is MakeHuman's child (10 years)
# the universal targets kept per gender × age (MakeHuman's averagemuscle-averageweight is the base: empty). A combination
# not kept (maxmuscle-maxweight …) is approximated at runtime by the sum of its muscle and its weight target.
UNIVERSAL = ["averagemuscle-minweight", "averagemuscle-maxweight", "maxmuscle-averageweight"]
EXPRESSION_ETHNIC = "caucasian"

# glTF constants
BYTE, UBYTE, SHORT, USHORT, UINT, FLOAT = 5120, 5121, 5122, 5123, 5125, 5126
ARRAY_BUFFER, ELEMENT_ARRAY_BUFFER = 34962, 34963


def data_dir(source):
    """The repository root or its makehuman/data → the data folder."""
    s = Path(source)
    for d in (s / "makehuman" / "data", s / "data", s):
        if (d / "3dobjs" / "base.obj").is_file():
            return d
    raise SystemExit(f"makehuman: no 3dobjs/base.obj under {source} (give the MakeHuman repository or its makehuman/data)")


# ── reading ───────────────────────────────────────────────────────────────────
def read_obj(path):
    """base.obj → (positions (N, 3) dm, uvs (M, 2), { group: [faces] }) with a face a list of (v, vt) pairs, 0-based."""
    vs, vts, groups, cur = [], [], {}, None
    with open(path, encoding="utf-8") as f:
        for line in f:
            if line.startswith("v "):
                vs.append([float(x) for x in line.split()[1:4]])
            elif line.startswith("vt "):
                vts.append([float(x) for x in line.split()[1:3]])
            elif line.startswith("g "):
                cur = line.split(None, 1)[1].strip()
                groups.setdefault(cur, [])
            elif line.startswith("f "):
                face = []
                for tok in line.split()[1:]:
                    p = tok.split("/")
                    face.append((int(p[0]) - 1, int(p[1]) - 1 if len(p) > 1 and p[1] else -1))
                groups.setdefault(cur, []).append(face)
    return np.array(vs, dtype=np.float64).reshape(-1, 3), np.array(vts, dtype=np.float64).reshape(-1, 2), groups


def read_target(path, n):
    """A .target file → { vertex: (dx, dy, dz) in 0.1 mm units (ints) } for vertices < n."""
    out = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            s = line.strip()
            if not s or s.startswith("#"):
                continue
            p = s.split()
            i = int(p[0])
            if i >= n:
                continue
            d = tuple(int(round(float(x) * 1000)) for x in p[1:4])  # dm → 0.1 mm
            if d != (0, 0, 0):
                out[i] = d
    return out


def target_list(data):
    """[(name, path, factors)] of every target the asset carries, in a fixed order; factors name the macro variables."""
    out = []
    md = data / "targets" / "macrodetails"
    for g in GENDER:
        for a in AGES:
            for e in ETHNIC:
                out.append((f"{e}-{g}-{a}", md / f"{e}-{g}-{a}.target", {"ethnic": e, "gender": g, "age": a}))
            for u in UNIVERSAL:
                m, w = u.split("-")
                out.append((f"universal-{g}-{a}-{u}", md / f"universal-{g}-{a}-{u}.target", {"gender": g, "age": a, "muscle": m, "weight": w}))
    ex = data / "targets" / "expression" / "units" / EXPRESSION_ETHNIC
    if ex.is_dir():
        for p in sorted(ex.glob("*.target")):
            out.append((f"expr-{p.stem}", p, {"expression": p.stem}))
    return [t for t in out if t[1].is_file()]


# ── geometry ──────────────────────────────────────────────────────────────────
def build_parts(pos, uvs, groups):
    """The kept parts → [{ name, base (split vertex → base vertex), uv (K, 2), tris (T, 3) }], each vertex a unique
    (v, vt) pair in the order the faces first name it."""
    parts = []
    for name, gnames in PARTS:
        faces = [f for g in gnames for f in groups.get(g, [])]
        if not faces:
            continue
        key, base, uv, tris = {}, [], [], []
        for face in faces:
            ids = []
            for v, t in face:
                k = (v, t)
                if k not in key:
                    key[k] = len(base)
                    base.append(v)
                    uv.append(uvs[t] if t >= 0 else (0.0, 0.0))
                ids.append(key[k])
            for j in range(1, len(ids) - 1):  # a fan: a quad (a b c d) → (a b c) (a c d)
                tris.append((ids[0], ids[j], ids[j + 1]))
        parts.append({"name": name, "base": np.array(base, dtype=np.int64), "uv": np.array(uv, dtype=np.float64).reshape(-1, 2), "tris": np.array(tris, dtype=np.int64).reshape(-1, 3)})
    return parts


def vertex_normals(pos, base, tris):
    """Area-weighted normals of a part, accumulated on the base vertices (smooth across its UV seams)."""
    p = pos[base]
    a, b, c = p[tris[:, 0]], p[tris[:, 1]], p[tris[:, 2]]
    fn = np.cross(b - a, c - a)
    acc = np.zeros((int(base.max()) + 1, 3))
    for k in range(3):
        np.add.at(acc, base[tris[:, k]], fn)
    n = acc[base]
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    return np.where(ln > 0, n / np.maximum(ln, 1e-12), np.array([0.0, 1.0, 0.0]))


def skin_weights(weights, n_base, bone_index):
    """mhw weights { bone: [[v, w], …] } → (joints (n, 4) uint8, weights (n, 4) uint8 summing to 255): the four largest
    per vertex (ties by bone order), renormalised and rounded by largest remainder."""
    per = [[] for _ in range(n_base)]
    for bone in sorted(weights):
        if bone not in bone_index:
            continue
        for v, w in weights[bone]:
            if 0 <= v < n_base and w > 0:
                per[v].append((-float(w), bone_index[bone]))
    J = np.zeros((n_base, 4), dtype=np.uint8)
    W = np.zeros((n_base, 4), dtype=np.uint8)
    for v, lst in enumerate(per):
        if not lst:
            W[v, 0] = 255  # unweighted: on the root (bone 0)
            continue
        lst.sort()
        top = lst[:4]
        ws = np.array([-w for w, _ in top])
        ws = ws / ws.sum() * 255
        q = np.floor(ws).astype(int)
        rem = 255 - int(q.sum())
        for k in np.argsort(-(ws - q), kind="stable")[:rem]:
            q[k] += 1
        for k, (_, b) in enumerate(top):
            J[v, k] = b
            W[v, k] = q[k]
    return J, W


def skeleton(data, pos):
    """default.mhskel → bones in parent-first order: [{ name, parent (index or -1), head (m), tail (m), headVerts, tailVerts }]."""
    sk = json.loads((data / "rigs" / "default.mhskel").read_text(encoding="utf-8"))
    bones, joints = sk["bones"], sk["joints"]
    order, seen = [], set()

    def visit(n):
        if n in seen:
            return
        p = bones[n].get("parent")
        if p:
            visit(p)
        seen.add(n)
        order.append(n)

    for n in sorted(bones):
        visit(n)
    idx = {n: i for i, n in enumerate(order)}
    out = []
    for n in order:
        b = bones[n]
        hv, tv = joints[b["head"]], joints[b["tail"]]
        out.append({"name": n, "parent": idx[b["parent"]] if b.get("parent") else -1, "head": pos[hv].mean(axis=0) * 0.1, "tail": pos[tv].mean(axis=0) * 0.1, "headVerts": [int(v) for v in hv], "tailVerts": [int(v) for v in tv]})
    return out, idx


def joint_anchor(pos, verts, first, pool, k=6):
    """A joint (the mean of its vertices, which may be the dropped joint cubes) as the inverse-distance mix of the k
    nearest kept vertices plus an offset: { v: [[part, vertex, weight], …], off: [x, y, z] (m) } — so a macro target
    that moves the skin moves the joint with it. Ties are broken by vertex number."""
    c = pos[verts].mean(axis=0)
    d = np.linalg.norm(pos[pool] - c, axis=1)
    order = np.lexsort((pool, d))[:k]
    near, dist = pool[order], d[order]
    w = 1.0 / np.maximum(dist, 1e-3)
    w = w / w.sum()
    w = np.round(w, 6)
    w[0] += 1.0 - w.sum()
    off = (c - (pos[near] * w[:, None]).sum(axis=0)) * 0.1
    return {"v": [[int(first[int(v)][0]), int(first[int(v)][1]), float(f"{x:.6f}")] for v, x in zip(near, w)], "off": r6(off)}


# ── writing ───────────────────────────────────────────────────────────────────
class GLB:
    """Accumulates bufferViews and accessors into one binary buffer, every view 4-byte aligned."""

    def __init__(self):
        self.bin = bytearray()
        self.views, self.accessors = [], []

    def view(self, raw, target=None, stride=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {"buffer": 0, "byteOffset": len(self.bin), "byteLength": len(raw)}
        if stride:
            v["byteStride"] = stride
        if target:
            v["target"] = target
        self.bin += raw
        self.views.append(v)
        return len(self.views) - 1

    def accessor(self, d):
        self.accessors.append(d)
        return len(self.accessors) - 1

    def attr(self, arr, ctype, typ, normalized=False, pad=0, minmax=False):
        """A vertex attribute (n, k) of numpy ints, padded to a 4-byte stride with `pad` extra components."""
        dt = {BYTE: "<i1", UBYTE: "<u1", SHORT: "<i2", USHORT: "<u2", FLOAT: "<f4"}[ctype]
        a = np.asarray(arr)
        if pad:
            a = np.concatenate([a, np.zeros((a.shape[0], pad), dtype=a.dtype)], axis=1)
        raw = a.astype(dt).tobytes()
        stride = a.shape[1] * np.dtype(dt).itemsize
        d = {"bufferView": self.view(raw, ARRAY_BUFFER, stride if stride % 4 == 0 and pad else None), "componentType": ctype, "count": int(a.shape[0]), "type": typ}
        if normalized:
            d["normalized"] = True
        if minmax:
            k = a.shape[1] - pad
            d["min"] = [int(x) for x in np.asarray(arr)[:, :k].min(axis=0)]
            d["max"] = [int(x) for x in np.asarray(arr)[:, :k].max(axis=0)]
        return self.accessor(d)

    def sparse_vec3(self, count, idx, vals):
        """A SHORT VEC3 accessor of `count` zeros with `vals` at `idx` (sparse); no sparse part when there is nothing."""
        d = {"componentType": SHORT, "count": int(count), "type": "VEC3"}
        if len(idx):
            d["sparse"] = {
                "count": int(len(idx)),
                "indices": {"bufferView": self.view(np.asarray(idx).astype("<u2" if count < 65536 else "<u4").tobytes()), "componentType": USHORT if count < 65536 else UINT},
                "values": {"bufferView": self.view(np.asarray(vals).astype("<i2").tobytes())},
            }
            d["min"] = [int(min(0, x)) for x in np.asarray(vals).min(axis=0)]
            d["max"] = [int(max(0, x)) for x in np.asarray(vals).max(axis=0)]
        else:
            d["min"] = [0, 0, 0]
            d["max"] = [0, 0, 0]
        return self.accessor(d)

    def write(self, doc):
        doc["bufferViews"] = self.views
        doc["accessors"] = self.accessors
        while len(self.bin) % 4:
            self.bin.append(0)
        doc["buffers"] = [{"byteLength": len(self.bin)}]
        js = json.dumps(doc, separators=(",", ":"), ensure_ascii=True).encode("utf-8")
        js += b" " * ((4 - len(js) % 4) % 4)
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        return b"glTF" + struct.pack("<II", 2, total) + struct.pack("<I", len(js)) + b"JSON" + js + struct.pack("<I", len(self.bin)) + b"BIN\x00" + bytes(self.bin)


def r6(v):
    return [float(f"{x:.6f}") for x in v]


def build(data, commit="unknown"):
    """The data folder → (glb bytes, a summary dict)."""
    pos, uvs, groups = read_obj(data / "3dobjs" / "base.obj")
    n_base = len(pos)
    parts = build_parts(pos, uvs, groups)
    bones, bidx = skeleton(data, pos) if (data / "rigs" / "default.mhskel").is_file() else ([], {})
    wfile = data / "rigs" / "default_weights.mhw"
    weights = json.loads(wfile.read_text(encoding="utf-8"))["weights"] if wfile.is_file() else {}
    J, W = skin_weights(weights, n_base, bidx) if bones else (None, None)
    tlist = target_list(data)
    targets = [(name, read_target(path, n_base), f) for name, path, f in tlist]
    qpos = np.round(pos * 1000).astype(np.int64)  # dm → 0.1 mm
    g = GLB()
    prims, first = [], {}
    for pi, part in enumerate(parts):
        base = part["base"]
        for k, b in enumerate(base.tolist()):
            first.setdefault(b, (pi, k))  # the first split copy of each base vertex: where a joint reads it
        nrm = np.clip(np.round(vertex_normals(pos, base, part["tris"]) * 127), -127, 127).astype(np.int64)
        uv = np.clip(np.round(np.stack([part["uv"][:, 0], 1 - part["uv"][:, 1]], axis=1) * 65535), 0, 65535).astype(np.int64)
        attrs = {
            "POSITION": g.attr(qpos[base], SHORT, "VEC3", pad=1, minmax=True),
            "NORMAL": g.attr(nrm, BYTE, "VEC3", normalized=True, pad=1),
            "TEXCOORD_0": g.attr(uv, USHORT, "VEC2", normalized=True),
        }
        if J is not None:
            attrs["JOINTS_0"] = g.attr(J[base].astype(np.int64), UBYTE, "VEC4")
            attrs["WEIGHTS_0"] = g.attr(W[base].astype(np.int64), UBYTE, "VEC4", normalized=True)
        tris = part["tris"]
        ict = USHORT if len(base) < 65535 else UINT
        ind = g.accessor({"bufferView": g.view(tris.reshape(-1).astype("<u2" if ict == USHORT else "<u4").tobytes(), ELEMENT_ARRAY_BUFFER), "componentType": ict, "count": int(tris.size), "type": "SCALAR"})
        # the morph targets: every primitive carries all of them, in one order (glTF); empty ones are plain zeros
        local = {b: k for k, b in enumerate(base.tolist())}
        tg = []
        for _, tdict, _ in targets:
            idx, vals = [], []
            for k, b in enumerate(base.tolist()):
                d = tdict.get(b)
                if d is not None:
                    idx.append(k)
                    vals.append(d)
            tg.append({"POSITION": g.sparse_vec3(len(base), np.array(idx, dtype=np.int64), np.array(vals, dtype=np.int64).reshape(-1, 3))})
        del local
        prim = {"attributes": attrs, "indices": ind, "mode": 4, "extras": {"name": part["name"]}}
        if tg:
            prim["targets"] = tg
        prims.append(prim)
    mesh = {"name": "human", "primitives": prims}
    if targets:
        mesh["weights"] = [0] * len(targets)
        mesh["extras"] = {"targetNames": [t[0] for t in targets]}
    nodes = [{"name": "human", "children": [1]}, {"name": "human-mesh", "mesh": 0}]
    doc = {"asset": {"version": "2.0", "generator": "reely tools/makehuman.py"}, "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"], "scene": 0, "scenes": [{"nodes": [0]}], "meshes": [mesh]}
    rig = []
    if bones:
        b0 = len(nodes)
        for i, b in enumerate(bones):
            par = bones[b["parent"]]["head"] if b["parent"] >= 0 else np.zeros(3)
            nd = {"name": b["name"], "translation": r6(b["head"] - par)}
            kids = [b0 + j for j, c in enumerate(bones) if c["parent"] == i]
            if kids:
                nd["children"] = kids
            nodes.append(nd)
        nodes[0]["children"].append(b0)
        ibm = []
        for b in bones:
            m = np.eye(4)
            m[0, 0] = m[1, 1] = m[2, 2] = Q
            m[:3, 3] = -b["head"]
            ibm.extend(float(f"{x:.9g}") for x in m.T.reshape(-1))  # column-major
        acc = g.accessor({"bufferView": g.view(np.array(ibm, dtype="<f4").tobytes()), "componentType": FLOAT, "count": len(bones), "type": "MAT4"})
        nodes[1]["skin"] = 0
        doc["skins"] = [{"name": "makehuman-default", "joints": [b0 + i for i in range(len(bones))], "skeleton": b0, "inverseBindMatrices": acc}]
        kept = np.array(sorted(first), dtype=np.int64)
        body_kept = np.array(sorted(v for v, (pi, _) in first.items() if parts[pi]["name"] == "body"), dtype=np.int64)
        for b in bones:
            rig.append({"name": b["name"], "parent": b["parent"], "head": joint_anchor(pos, b["headVerts"], first, body_kept if len(body_kept) else kept), "tail": joint_anchor(pos, b["tailVerts"], first, body_kept if len(body_kept) else kept)})
    doc["nodes"] = nodes
    doc["asset"]["extras"] = {
        "reely": {
            "format": FORMAT,
            "source": "MakeHuman hm08 base mesh, CC0 1.0 (makehumancommunity/makehuman)",
            "commit": commit,
            "quant": Q,
            "parts": [p["name"] for p in parts],
            "bones": rig,
            "targets": [dict({"name": t[0]}, **t[2]) for t in targets],
            "ages": {"child": 10, "young": 25, "old": 90},
        }
    }
    glb = g.write(doc)
    summary = {
        "bytes": len(glb),
        "vertices": int(sum(len(p["base"]) for p in parts)),
        "triangles": int(sum(len(p["tris"]) for p in parts)),
        "parts": {p["name"]: int(len(p["base"])) for p in parts},
        "bones": len(bones),
        "targets": len(targets),
        "macro": sum(1 for t in targets if "expression" not in t[2]),
        "expressions": sum(1 for t in targets if "expression" in t[2]),
    }
    return glb, summary


def source_commit(source):
    try:
        r = subprocess.run(["git", "-C", str(source), "rev-parse", "HEAD"], capture_output=True, text=True, check=True)
        return r.stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def main(argv=None):
    ap = argparse.ArgumentParser(prog="makehuman.py", description="MakeHuman CC0 base mesh → assets/makehuman/human.glb (the realistic cast's humans)")
    ap.add_argument("--source", required=True, help="the MakeHuman repository (or its makehuman/data)")
    ap.add_argument("--out", default="assets/makehuman/", help="the folder to write human.glb and LICENSE.txt into")
    ap.add_argument("--commit", help="the source commit to record (default: git rev-parse HEAD in --source)")
    a = ap.parse_args(argv)
    data = data_dir(a.source)
    commit = a.commit or source_commit(a.source)
    glb, s = build(data, commit)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "human.glb").write_bytes(glb)
    lic = None
    for cand in (Path(a.source) / "LICENSE.ASSETS.md", data.parent.parent / "LICENSE.ASSETS.md"):
        if cand.is_file():
            lic = cand
            break
    head = f"MakeHuman assets used by Reely (assets/makehuman/human.glb, made by tools/makehuman.py)\nSource: https://github.com/makehumancommunity/makehuman at commit {commit}\n\n"
    (out / "LICENSE.txt").write_text(head + (lic.read_text(encoding="utf-8") if lic else "CC0 1.0 Universal (see the source repository's LICENSE.ASSETS.md)\n"), encoding="utf-8")
    print(f"human.glb  {s['bytes'] / 1e6:.2f} MB · {s['vertices']} vertices · {s['triangles']} triangles · {s['bones']} bones · {s['macro']} macro + {s['expressions']} expression targets")
    print("parts: " + ", ".join(f"{k} {v}" for k, v in s["parts"].items()))
    if lic is None:
        print("note: no LICENSE.ASSETS.md found in the source; LICENSE.txt names CC0 only", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
