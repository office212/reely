#!/usr/bin/env python3
"""
animal_import_test.py — the pure parts of tools/animal_import.py (no Blender needed) and build.py's animal embedding.

  channels  the Fox's rig, a Mixamo-style rig and a facial rig with shapekeys → the Reel channels
  clips     roles found by name, overrides, an override naming a missing clip
  sidecar   fixed keys, rounding; the CREDITS.md entry put in and replaced in place
  build     a cast animal with no file is left out; options.model names a file; a missing one is a problem

Run: python3 tests/unit/animal_import_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import animal_import as A  # noqa: E402
import build  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


FOX = ["_rootJoint", "b_Root_00", "b_Hip_01", "b_Spine01_02", "b_Spine02_03", "b_Neck_04", "b_Head_05", "b_RightUpperArm_06",
       "b_LeftUpperArm_09", "b_Tail01_012", "b_Tail02_013", "b_Tail03_014", "b_LeftLeg01_015", "b_RightLeg01_019"]
m = A.channel_map(FOX)
check(m["head"]["bones"] == ["b_Head_05"], f"fox head {m.get('head')}")
check(m["neck"]["bones"] == ["b_Neck_04"], "fox neck")
check(m["tail"]["bones"] == ["b_Tail01_012", "b_Tail02_013", "b_Tail03_014"], "fox tail chain in order")
check(m["breath"]["bones"] == ["b_Spine02_03"], "fox breath: the spine bone nearest the neck")
check("ears" not in m and "jaw" not in m, "fox: no ears, no jaw")
check(list(m) == [c for c in A.CHANNELS if c in m], "channels in CHANNELS order")

RIG = ["Hips", "Spine", "Chest", "Neck1", "Neck2", "Head", "HeadTop_End", "Jaw", "Ear.L", "Ear_tip.L", "Ear.R", "Eye_L", "Eye_R",
       "UpperLid_L", "LowerLid_L", "UpperLid_R", "Tail1", "Tail2", "Tail_end"]
m = A.channel_map(RIG, ["Basis", "eyeBlink_L", "eyeBlink_R", "jawOpen", "breathe"])
check(m["head"]["bones"] == ["Head"], "HeadTop_End is not the head")
check(m["neck"]["bones"] == ["Neck1", "Neck2"], "neck chain")
check(m["jaw"] == {"bones": ["Jaw"], "shapekeys": ["jawOpen"]}, f"jaw {m.get('jaw')}")
check(m["ears"]["bones"] == ["Ear.L", "Ear.R"], f"ears L then R {m.get('ears')}")
check(m["eyes"]["bones"] == ["Eye_L", "Eye_R"], f"eyes {m.get('eyes')}")
check(m["eyelids"]["bones"] == ["UpperLid_L", "UpperLid_R"] and m["eyelids"]["shapekeys"] == ["eyeBlink_L", "eyeBlink_R"], f"eyelids {m.get('eyelids')}")
check(m["tail"]["bones"] == ["Tail1", "Tail2"], "tail without its end")
check(m["breath"] == {"bones": ["Chest"], "shapekeys": ["breathe"]}, f"breath {m.get('breath')}")
check(A.tokens("mixamorig:LeftEar") == ["left", "ear"] and A.side_of("ear_r") == "R" and A.side_of("Head") is None, "tokens / sides")

c = A.pick_clips(["Run", "Survey", "Walk"])
check(c == {"walk": "Walk", "look": "Survey"}, f"fox clips {c}")
c = A.pick_clips(["Idle_02", "Idle", "WalkCycle", "LookAround", "Jump"])
check(c == {"idle": "Idle", "walk": "WalkCycle", "look": "LookAround"}, f"named clips {c}")
check(A.pick_clips(["Run", "Survey"], A.parse_clips("idle=Survey")) == {"idle": "Survey", "look": "Survey"}, "an override; one clip may serve two roles")
for argv, msg in ((["Run"], "idle=Nope"), (["Run"], "gallop=Run"), (["Run"], "idle")):
    try:
        A.pick_clips(argv, A.parse_clips(msg))
        check(False, f"--clips {msg} should fail")
    except ValueError as e:
        check("--clips" in str(e), f"--clips {msg}: {e}")

check(A.tex_size(4096, 2048, 1024) == (1024, 512) and A.tex_size(512, 512, 1024) == (512, 512), "tex_size never scales up")
check(A.facing((0, 1), (0, 0)) == 0.0 and abs(A.facing((1, 0), (0, 0)) + 1.570796) < 1e-6, "facing: +z is 0; a head toward +x turns −90°")

meas = {"scale": 0.0053148, "height": 0.42, "length": 0.8222601, "ground": -0.0006, "center": (0, -0.057), "facing": 1e-7, "focus": (0, 0.32, 0.25)}
meta = A.sidecar("fox", source="u", credit="by X", license="CC-BY-4.0", url="https://x", sha256="ab", measure=meas, clips={"look": {"from": "Survey", "seconds": 3.4166667}, "walk": {"from": "Walk", "seconds": 0.7}},
                 channels={"head": {"bones": ["b_Head_05"], "shapekeys": []}}, shapekeys=[], tris_in=576, tris=400, textures=[("Image_0", 512, 512)])
check(meta["format"] == "reely-animal/1" and list(meta["clips"]) == ["walk", "look"], "sidecar: clips in role order")
check(meta["facing"] == 0.0 and meta["length"] == 0.82226 and meta["clips"]["look"]["seconds"] == 3.416667, "sidecar rounding")
txt = A.update_credits("# Credits\n\n## Other\n\ntext\n", meta)
check("## Licensed animals" in txt and txt.count("<!-- animal:fox -->") == 1 and "Decimated from 576 to 400" in txt, "credits: section added")
meta2 = dict(meta, credit="by Y")
txt2 = A.update_credits(txt, meta2)
check(txt2.count("<!-- animal:fox -->") == 1 and "by Y" in txt2 and "by X" not in txt2, "credits: an entry replaced in place")
txt3 = A.update_credits(txt2, dict(meta, name="cat"))
check(txt3.count("<!-- animal:") == 2 and txt3.index("animal:fox") < txt3.index("animal:cat"), "credits: a second animal appended")

# build.py: a cast animal is embedded only when its file is there; options.model names one
out, probs = build.animal_assets("shot: 'dog on snow at dawn'", root="/nonexistent")
check(out == {} and probs == [], "no file: the sculpture, no problem")
out, probs = build.animal_assets("shot: { subject: { object: 'dog', options: { model: 'fox' } } }")
check("animals/fox.glb" in out and out["animals/fox.glb"]["animal"]["name"] == "fox", f"model: 'fox' embeds assets/animals/fox.glb ({list(out)} {probs})")
out, probs = build.animal_assets("shot: { subject: { object: 'cat', options: { model: 'zebra' } } }")
check(len(probs) == 1 and "no assets/animals/zebra.glb (have: " in probs[0] and "fox" in probs[0], f"a missing model is named: {probs}")
check(build.animal_assets("model: 'fox'")[0] == {}, "no cast animal named: nothing embedded")

# Quaternius's AnimalArmature: an IK pole target or a back leg is not the chest
q2 = A.channel_map(["Body", "Back", "Torso", "Torso2", "Torso3", "BackLowerLeg.R", "BackLeg.R", "PoleTargetBack.R", "Neck1", "Head"])
check(q2.get("breath", {}).get("bones") == ["Torso3"], f"breath is the last torso bone: {q2.get('breath')}")
Q = ["Body", "Hips", "Spine1", "Spine2", "PoleTargetBack.R", "Neck1", "Head", "Tail1", "Tail2"]
q = A.channel_map(Q)
check(q.get("breath", {}).get("bones") == ["Spine2"], f"breath skips the IK pole: {q.get('breath')}")

print(f"{'✓' if not bad else '✗'} animal_import: {bad} failures")
sys.exit(1 if bad else 0)
