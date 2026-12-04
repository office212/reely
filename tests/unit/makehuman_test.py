#!/usr/bin/env python3
"""
makehuman_test.py — tools/makehuman.py on a tiny synthetic MakeHuman tree written here (no MakeHuman checkout needed):
a body of two quads with a UV seam, a tights helper, a joint cube and a genital helper (both dropped), one ethnic macro
target, one universal target, one expression unit, a three-bone skeleton and its weights (one vertex with five).

  determinism  two runs → the same bytes (and the same LICENSE.txt)
  counts       parts, split vertices (a vertex on a UV seam is two), triangles, bones, targets
  glTF         a valid GLB header; KHR_mesh_quantization; SHORT positions in 0.1 mm; sparse SHORT targets whose
               values are the target's deltas in 0.1 mm at the right vertices; an empty target is plain zeros
  skin         at most four joints a vertex, weights summing to 255; inverse bind matrices carry the dequantization

Run: python3 tests/unit/makehuman_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import json
import struct
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import makehuman as M  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


OBJ = """# a tiny hm08
v 0 0 0
v 1 0 0
v 2 0 0
v 0 1 0
v 1 1 0
v 2 1 0
v 0 0 1
v 1 0 1
v 1 1 1
v 9 9 9
v 9 9 8
v 9 8 9
v 5 5 5
v 5 5 6
v 5 6 5
vt 0 0
vt 0.5 0
vt 1 0
vt 0 1
vt 0.5 1
vt 1 1
vt 0.25 0.25
g body
f 1/1 2/2 5/5 4/4
f 2/7 3/3 6/6 5/5
g helper-tights
f 7/1 8/2 9/5
g joint-head
f 10/1 11/2 12/3
g helper-genital
f 13/1 14/2 15/3
"""


def write_tree(d):
    data = d / "makehuman" / "data"
    for sub in ("3dobjs", "targets/macrodetails", "targets/expression/units/caucasian", "rigs"):
        (data / sub).mkdir(parents=True, exist_ok=True)
    (data / "3dobjs" / "base.obj").write_text(OBJ)
    (data / "targets/macrodetails/caucasian-male-young.target").write_text("# t\n0 .001 0 0\n4 0 .002 0\n7 0 0 -.003\n12 1 1 1\n")
    (data / "targets/macrodetails/universal-male-young-averagemuscle-maxweight.target").write_text("1 0 0 .010\n")
    (data / "targets/expression/units/caucasian/mouth-open.target").write_text("5 0 -.0126 0\n")
    sk = {
        "bones": {
            "root": {"head": "root____head", "tail": "root____tail", "parent": None},
            "spine": {"head": "spine____head", "tail": "spine____tail", "parent": "root"},
            "head": {"head": "head____head", "tail": "head____tail", "parent": "spine"},
        },
        "joints": {"root____head": [0, 1], "root____tail": [3], "spine____head": [3], "spine____tail": [4], "head____head": [4, 5], "head____tail": [5]},
    }
    (data / "rigs" / "default.mhskel").write_text(json.dumps(sk))
    w = {"weights": {"root": [[0, 1.0], [1, 0.5], [4, 0.1]], "spine": [[1, 0.5], [4, 0.2]], "head": [[4, 0.3], [5, 1.0]], "missing": [[4, 0.9]]}}
    w["weights"]["root"].append([2, 1.0])  # an unknown bone ("missing") is ignored
    (data / "rigs" / "default_weights.mhw").write_text(json.dumps(w))
    (d / "LICENSE.ASSETS.md").write_text("CC0 1.0 test\n")
    return d


def parse(glb):
    magic, ver, total = struct.unpack("<4sII", glb[:12])
    jl, jt = struct.unpack("<I4s", glb[12:20])
    doc = json.loads(glb[20:20 + jl])
    bl, bt = struct.unpack("<I4s", glb[20 + jl:28 + jl])
    return magic, ver, total, jt, bt, doc, glb[28 + jl:28 + jl + bl]


def view(doc, bin_, vi, dt, n):
    import numpy as np
    v = doc["bufferViews"][vi]
    return np.frombuffer(bin_[v["byteOffset"]:v["byteOffset"] + v["byteLength"]], dtype=dt)[:n]


with tempfile.TemporaryDirectory() as t:
    t = Path(t)
    src = write_tree(t / "src")
    outs = []
    for k in range(2):
        o = t / f"out{k}"
        rc = M.main(["--source", str(src), "--out", str(o), "--commit", "abc123"])
        check(rc == 0, f"run {k} exits 0 (got {rc})")
        outs.append(((o / "human.glb").read_bytes(), (o / "LICENSE.txt").read_text()))
    check(outs[0][0] == outs[1][0], "two runs give byte-identical human.glb")
    check(outs[0][1] == outs[1][1] and "abc123" in outs[0][1] and "CC0 1.0 test" in outs[0][1], "LICENSE.txt carries the source's licence and the commit")
    glb = outs[0][0]
    magic, ver, total, jt, bt, doc, bin_ = parse(glb)
    check(magic == b"glTF" and ver == 2 and total == len(glb) and jt == b"JSON" and bt == b"BIN\x00", "a valid GLB header and chunks")
    check(len(glb) % 4 == 0, "the GLB is 4-byte aligned")
    check(doc.get("extensionsRequired") == ["KHR_mesh_quantization"], "KHR_mesh_quantization is required")
    meta = doc["asset"]["extras"]["reely"]
    check(meta["format"] == "reely-makehuman/1" and meta["commit"] == "abc123" and meta["quant"] == 1e-4, "asset.extras.reely: format, commit, quant")
    check(meta["parts"] == ["body", "tights"], f"the joint cube and the genital helper are dropped (parts {meta['parts']})")
    prims = doc["meshes"][0]["primitives"]
    check(len(prims) == 2, "one primitive per kept part")
    acc = doc["accessors"]
    body, tights = prims
    nb = acc[body["attributes"]["POSITION"]]["count"]
    check(nb == 7, f"body: 6 vertices + 1 split on the UV seam = 7 (got {nb})")
    check(acc[body["indices"]]["count"] == 12 and acc[tights["indices"]]["count"] == 3, "two quads → four triangles; a triangle stays one")
    check(acc[body["attributes"]["POSITION"]]["componentType"] == M.SHORT, "positions are SHORT")
    check(acc[body["attributes"]["POSITION"]]["max"] == [2000, 1000, 0], f"positions in 0.1 mm: 2 dm → 2000 (got {acc[body['attributes']['POSITION']]['max']})")
    names = doc["meshes"][0]["extras"]["targetNames"]
    check(names == ["caucasian-male-young", "universal-male-young-averagemuscle-maxweight", "expr-mouth-open"], f"target order (got {names})")
    check(len(body["targets"]) == 3 and len(tights["targets"]) == 3, "every primitive carries every target")
    # the macro target on the body: base vertices 0 and 4 → split vertices 0 and 2
    import numpy as np
    a = acc[body["targets"][0]["POSITION"]]
    sp = a["sparse"]
    idx = view(doc, bin_, sp["indices"]["bufferView"], "<u2", sp["count"])
    vals = view(doc, bin_, sp["values"]["bufferView"], "<i2", sp["count"] * 3).reshape(-1, 3)
    check(a["componentType"] == M.SHORT and "bufferView" not in a, "a sparse SHORT accessor over zeros")
    check(idx.tolist() == [0, 2] and vals.tolist() == [[1, 0, 0], [0, 2, 0]], f"the target's deltas in 0.1 mm at its vertices (got {idx.tolist()} {vals.tolist()})")
    e = acc[tights["targets"][2]["POSITION"]]
    check("sparse" not in e and "bufferView" not in e and e["count"] == 3, "a target that does not touch a part is plain zeros there")
    t1 = acc[tights["targets"][0]["POSITION"]]
    check(t1["sparse"]["count"] == 1, "the macro target reaches the tights helper too")
    # the expression on the seam vertex: base 5 appears once in the body
    ex = acc[body["targets"][2]["POSITION"]]
    check(ex["sparse"]["count"] == 1 and ex["min"][1] == -13, f"an expression unit's delta rounds to 0.1 mm (min {ex.get('min')})")
    # skin
    J = view(doc, bin_, acc[body["attributes"]["JOINTS_0"]]["bufferView"], "<u1", nb * 4).reshape(-1, 4)
    W = view(doc, bin_, acc[body["attributes"]["WEIGHTS_0"]]["bufferView"], "<u1", nb * 4).reshape(-1, 4)
    check(all(int(w.sum()) == 255 for w in W), f"weights sum to 255 per vertex (got {W.sum(axis=1).tolist()})")
    check(doc["skins"][0]["joints"] and len(doc["skins"][0]["joints"]) == 3 and len(meta["bones"]) == 3, "three bones, one skin")
    names_b = [b["name"] for b in meta["bones"]]
    check(names_b.index("root") < names_b.index("spine") < names_b.index("head"), f"bones parent-first ({names_b})")
    ibm = acc[doc["skins"][0]["inverseBindMatrices"]]
    m = view(doc, bin_, ibm["bufferView"], "<f4", 48).reshape(3, 4, 4)
    check(abs(m[0][0][0] - 1e-4) < 1e-9, "inverse bind matrices carry the 0.1 mm dequantization")
    # vertex 1: root 0.5 + spine 0.5 → two joints, ≈ half each
    check(sorted(W[1].tolist(), reverse=True)[:2] in ([128, 127], [127, 128]), f"split weights round by largest remainder (got {W[1].tolist()})")

# the four-weight limit on a vertex with five influences
J, W = M.skin_weights({"a": [[0, 0.1]], "b": [[0, 0.2]], "c": [[0, 0.3]], "d": [[0, 0.25]], "e": [[0, 0.15]]}, 1, {k: i for i, k in enumerate("abcde")})
check(sorted(J[0].tolist()) == [1, 2, 3, 4] and int(W[0].sum()) == 255, f"five influences → the four largest, renormalised (got {J[0].tolist()} {W[0].tolist()})")

if bad:
    print(f"{bad} failure(s)")
sys.exit(1 if bad else 0)
