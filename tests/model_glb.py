"""
model_glb.py — writes tests/model.glb, the fixture of styles/_gltf.js: a small skinned, morphing model made in code.

A tapered column (8 sides, 6 rings) skinned to two joints, with two morph targets (`jawOpen`: the top ring opens out;
`eyeBlinkLeft`: a dent), a material named "skin", and an animation clip "Sway" that bends the upper joint. Every byte
is a function of this file:  python3 tests/model_glb.py  rewrites it.
"""
import json
import math
import struct
from pathlib import Path


def make_glb():
    sides, rings, height = 8, 6, 1.6
    pos, nrm, joints, weights, jaw, blink = [], [], [], [], [], []
    for r in range(rings):
        y = height * r / (rings - 1)
        rad = 0.32 - 0.12 * r / (rings - 1)
        for s in range(sides):
            a = 2 * math.pi * s / sides
            x, z = math.cos(a) * rad, math.sin(a) * rad
            pos += [x, y, z]
            nrm += [math.cos(a), 0.0, math.sin(a)]
            w1 = min(1.0, max(0.0, (y - 0.5) / 0.6))
            joints += [0, 1, 0, 0]
            weights += [1 - w1, w1, 0.0, 0.0]
            top = 1.0 if r == rings - 1 else 0.0
            jaw += [x * 0.6 * top, 0.12 * top, z * 0.6 * top]
            front = 1.0 if (r == rings - 2 and abs(a - math.pi / 2) < 0.5) else 0.0
            blink += [0.0, -0.05 * front, -0.06 * front]
    idx = []
    for r in range(rings - 1):
        for s in range(sides):
            a, b = r * sides + s, r * sides + (s + 1) % sides
            c, d = a + sides, b + sides
            idx += [a, c, b, b, c, d]
    n = len(pos) // 3
    # inverse bind matrices (column-major): joint 0 at the origin, joint 1 at y = 0.8
    ibm = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] + [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -0.8, 0, 1]
    times = [0.0, 1.0, 2.0]
    rots = [0, 0, 0, 1] + [0, 0, math.sin(0.2), math.cos(0.2)] + [0, 0, 0, 1]
    chunks = [
        ("f", pos, 5126, "VEC3", 34962), ("f", nrm, 5126, "VEC3", 34962), ("H", joints, 5123, "VEC4", 34962),
        ("f", weights, 5126, "VEC4", 34962), ("f", jaw, 5126, "VEC3", 34962), ("f", blink, 5126, "VEC3", 34962),
        ("H", idx, 5123, "SCALAR", 34963), ("f", ibm, 5126, "MAT4", None), ("f", times, 5126, "SCALAR", None),
        ("f", rots, 5126, "VEC4", None),
    ]
    blob, views, accessors = b"", [], []
    size = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}
    for fmt, data, ctype, kind, target in chunks:
        while len(blob) % 4:
            blob += b"\0"
        raw = struct.pack("<%d%s" % (len(data), fmt), *data)
        view = {"buffer": 0, "byteOffset": len(blob), "byteLength": len(raw)}
        if target:
            view["target"] = target
        views.append(view)
        acc = {"bufferView": len(views) - 1, "componentType": ctype, "count": len(data) // size[kind], "type": kind}
        if kind in ("VEC3",) and fmt == "f":
            acc["min"] = [min(data[i::3]) for i in range(3)]
            acc["max"] = [max(data[i::3]) for i in range(3)]
        if kind == "SCALAR" and fmt == "f":
            acc["min"], acc["max"] = [min(data)], [max(data)]
        accessors.append(acc)
        blob += raw
    while len(blob) % 4:
        blob += b"\0"
    doc = {
        "asset": {"version": "2.0", "generator": "reely tests/model_glb.py"},
        "scene": 0,
        "scenes": [{"nodes": [0, 2]}],
        "nodes": [{"name": "root", "children": [1]}, {"name": "upper", "translation": [0, 0.8, 0]},
                  {"name": "column", "mesh": 0, "skin": 0}],
        "skins": [{"joints": [0, 1], "inverseBindMatrices": 7}],
        "meshes": [{"name": "column", "primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "JOINTS_0": 2, "WEIGHTS_0": 3},
                                                       "indices": 6, "material": 0, "targets": [{"POSITION": 4}, {"POSITION": 5}]}],
                    "weights": [0, 0], "extras": {"targetNames": ["jawOpen", "eyeBlinkLeft"]}}],
        "materials": [{"name": "skin", "pbrMetallicRoughness": {"baseColorFactor": [0.78, 0.55, 0.45, 1], "metallicFactor": 0, "roughnessFactor": 0.55}}],
        "animations": [{"name": "Sway", "channels": [{"sampler": 0, "target": {"node": 1, "path": "rotation"}}],
                        "samplers": [{"input": 8, "output": 9, "interpolation": "LINEAR"}]}],
        "buffers": [{"byteLength": len(blob)}],
        "bufferViews": views,
        "accessors": accessors,
    }
    js = json.dumps(doc, separators=(",", ":")).encode()
    while len(js) % 4:
        js += b" "
    body = struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(blob), 0x004E4942) + blob
    return struct.pack("<III", 0x46546C67, 2, 12 + len(body)) + body


if __name__ == "__main__":
    out = Path(__file__).with_name("model.glb")
    out.write_bytes(make_glb())
    print(f"wrote {out} ({out.stat().st_size} bytes)")
