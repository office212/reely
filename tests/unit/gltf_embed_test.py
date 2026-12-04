#!/usr/bin/env python3
"""
gltf_embed_test.py — build.py's model embedding (model_assets): a .glb beside the scene is embedded as base64, a .gltf
brings the buffers and images it names, and a missing file, a folder, a bad header or a video over the size limit is
one clear problem line.
"""
import base64
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))
import build as builder  # noqa: E402
from model_glb import make_glb  # noqa: E402

failures = []


def check(ok, what):
    if not ok:
        failures.append(what)
        print("✗ " + what)


with tempfile.TemporaryDirectory() as d:
    d = Path(d)
    scene = d / "x.scene.js"
    glb = make_glb()
    (d / "a.glb").write_bytes(glb)
    (d / "b.bin").write_bytes(b"\1\2\3\4")
    (d / "tex.png").write_bytes(b"\x89PNG....")
    (d / "c.gltf").write_text(json.dumps({"asset": {"version": "2.0"}, "buffers": [{"uri": "b.bin", "byteLength": 4}], "images": [{"uri": "tex.png"}]}))
    (d / "bad.glb").write_bytes(b"nope")

    out, probs = builder.model_assets(scene, "shot: { subject: { model: 'a.glb' } }, { model: \"c.gltf\" }, { model: 'a.glb' }")
    check(not probs, f"two good models embed without problems: {probs}")
    check(list(out) == ["a.glb", "c.gltf"], f"each file once, in order: {list(out)}")
    check(base64.b64decode(out["a.glb"]["data"]) == glb and out["a.glb"]["type"] == "glb", "the .glb's bytes, base64")
    files = out["c.gltf"].get("files", {})
    check(set(files) == {"b.bin", "tex.png"}, f"a .gltf brings what it names: {set(files)}")
    check(files.get("tex.png", "").startswith("data:image/png;base64,"), "an image as a data: URL with its type")

    _, probs = builder.model_assets(scene, "model: 'missing.glb'")
    check(len(probs) == 1 and "no such file" in probs[0], f"a missing model: {probs}")
    _, probs = builder.model_assets(scene, "model: 'sub/a.glb'")
    check(len(probs) == 1 and "no folders" in probs[0], f"a model in a folder: {probs}")
    _, probs = builder.model_assets(scene, "model: 'bad.glb'")
    check(len(probs) == 1 and "not a binary glTF" in probs[0], f"a bad header: {probs}")

    # the size check: over the limit is one line with the total and the biggest files
    _, probs = builder.model_assets(scene, "model: 'a.glb'", limit_mb=len(glb) / 2e6)
    check(len(probs) == 1 and "over the" in probs[0] and "a.glb" in probs[0] and "MB" in probs[0], f"over the size limit: {probs}")
    _, probs = builder.model_assets(scene, "model: 'a.glb'", limit_mb=len(glb) / 1e6 + 0.001)
    check(not probs, "just under the limit is fine")
    check(builder.MODEL_LIMIT_MB >= 16, "the default limit leaves room for a real character")

print("gltf_embed: " + ("ok" if not failures else f"{len(failures)} failure(s)"))
sys.exit(1 if failures else 0)
