#!/usr/bin/env python3
"""tools/stylized.py and build.py's stylized_assets: the committed assets/stylized/ files (format, roles, only the
attributes the runtime reads, textures within 2048 px as JPEG, the hair pieces with their homes and the heads), a GLB round
trip, the skin mean, and which scenes embed what."""
import io
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import build  # noqa: E402
from tools import stylized as S  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


D = ROOT / "assets" / "stylized"
for name in ("man", "woman", "hair"):
    raw = (D / f"{name}.glb").read_bytes()
    check(len(raw) < 2.5e6, f"{name}.glb is small ({len(raw) / 1e6:.1f} MB)")
    j, b = S.read_glb(raw)
    rx = j["asset"]["extras"]["reely"]
    check(rx["format"] == S.FORMAT and len(rx["source"]) == 64, f"{name}: format and source hash: {rx}")
    for me in j["meshes"]:
        for p in me["primitives"]:
            check(set(p["attributes"]) <= set(S.KEEP), f"{name}/{me['name']}: only {S.KEEP}: {sorted(p['attributes'])}")
    from PIL import Image
    for im in j["images"]:
        bv = j["bufferViews"][im["bufferView"]]
        pic = Image.open(io.BytesIO(b[bv["byteOffset"]:bv["byteOffset"] + bv["byteLength"]]))
        check(im["mimeType"] == "image/jpeg" and pic.format == "JPEG" and max(pic.size) <= 2048, f"{name}/{im['name']}: JPEG ≤ 2048 px: {pic.format} {pic.size}")
    mats = sorted({m["name"] for m in j["materials"]})
    if name == "hair":
        check(mats == ["reely-hair"], f"hair: one role: {mats}")
        check(set(rx["pieces"]) == set(S.HOME) and set(rx["pieces"].values()) == {"man", "woman"}, f"hair pieces and homes: {rx['pieces']}")
        check(abs(rx["heads"]["man"][1] - 1.6) < 0.02 and abs(rx["heads"]["woman"][1] - 1.55) < 0.02, f"the heads at rest: {rx['heads']}")
        check(not any("Eyebrows" in (n.get("name") or "") for n in j["nodes"]), "the brows are left out of the hair set")
    else:
        check(mats == ["reely-body", "reely-brows", "reely-eyes"], f"{name}: roles {mats}")
        check(rx["member"] == name and rx["skin"].startswith("#") and len(rx["skin"]) == 7, f"{name}: member and skin {rx}")
        check(len(j["skins"]) == 1 and len(j["skins"][0]["joints"]) == 65, f"{name}: the 65-joint rig")
    j2, b2 = S.read_glb(S.write_glb(j, b))
    check(j2 == json.loads(json.dumps(j)) and bytes(b2[:len(b)]) == bytes(b), f"{name}: GLB round trip")

check(S.role_of("MI_Eyes", "", False) == "eyes" and S.role_of("MI_Hair_1", "", False) == "brows" and S.role_of("MI_Superhero_Male", "", False) == "body"
      and S.role_of("x", "", True) == "hair", "material roles")
from PIL import Image  # noqa: E402
buf = io.BytesIO()
im = Image.new("RGB", (64, 64), (200, 140, 100))
im.paste((30, 30, 32), (0, 0, 32, 64))
im.save(buf, "PNG")
m = S.skin_mean(buf.getvalue())
check(all(abs(int(m[1 + 2 * i:3 + 2 * i], 16) - v) <= 3 for i, v in enumerate((200, 140, 100))), f"the skin mean leaves the dark cloth out: {m}")

# build.py: what a scene embeds
st = "shot: { subject: { object: 'woman', options: { base: 'stylized' } } }"
out, problems = build.stylized_assets(st)
check(not problems and sorted(out) == ["stylized/hair.glb", "stylized/woman.glb"], f"a stylized woman embeds her body and the hair set: {sorted(out)} {problems}")
check(build.stylized_assets("shot: { subject: { object: 'woman' } }") == ({}, []), "no base: 'stylized', nothing")
_, problems = build.stylized_assets("shot: { subject: { object: 'elder', options: { base: 'stylized' } } }")
check(problems and "a man or a woman" in problems[0], f"an elder is refused: {problems}")

# only stylized people: no Vitruvian and no MakeHuman body; a second, plain person brings them back
check(build.vitruvian_assets(st) == ({}, False), "a stylized woman alone embeds no Vitruvian / MakeHuman file")
both = st + "\nshot: 'woman on snow at dawn'"
check(build.person_bases(both) == {"woman": {"stylized", "other"}}, f"text: the sentence is the other body: {build.person_bases(both)}")
probe = [{"object": "woman", "base": "stylized"}, {"object": "man", "base": None}, {"sentence": "child on sand"}]
check(build.person_bases("", probe) == {"woman": {"stylized"}, "man": {"other"}, "child": {"other"}}, "the probe's subjects are exact")
check(build.person_bases(st, [{"object": "woman", "base": "stylized"}]) == {"woman": {"stylized"}}, "probe: stylized only")

print(f"{'✓' if not bad else '✗'} stylized: {bad} failures")
sys.exit(1 if bad else 0)
