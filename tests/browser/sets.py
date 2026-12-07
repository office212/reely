"""
Stage 7 of PROGRAM.md on tests/sets.scene.js: the sets a person stands in (styles/_sets.js) — a room, a lab and a street
built in three depth layers (a background, the floor the subject stands on, an out-of-focus foreground element at the
lens' side); contact shadows under every grounded subject (an orthographic depth pass from below, blurred in metres);
reflections in polished, wet and tiled floors (a mirrored camera clipped at the ground, blurred); the set's own air and
practical lights; and the aerial cap that keeps a wide figure from dissolving into haze. The probe's `set` reports it.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "tools"))
import realism  # noqa: E402

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def run(h):
    p = h.open("tests/sets.scene.js")
    S = list(p.starts)
    got, img = {}, {}
    for i in range(6):
        img[i] = np.asarray(p.pixels(S[i] + 2.0), dtype=np.float32)
        got[i] = p.eval("() => Reel.real.probe()")

    # 1 · the three new sets: three layers, their air, their floors
    for i, name, air in ((0, "room", "dust"), (1, "lab", "dust"), (2, "street", "rain")):
        st = got[i]["set"]
        h.check(st["name"] == name and st["layers"] == {"back": True, "fg": True}, f"the {name}: a background and a foreground layer: {st['layers']}")
        h.check(air in st["air"], f"the {name}'s air carries {air}: {st['air']}")
        h.check(st["mirror"] > 0.3, f"the {name}'s floor reflects: mirror {st['mirror']}")
        h.check(0.5 <= st["contact"] <= 0.9, f"the {name}: contact shadows on: {st['contact']}")
        h.check(all(s["grounded"] for s in got[i]["subjects"]), f"the {name}: every person stands on the floor")
    h.check(got[0]["set"]["practical"], "the room's floor lamp is a practical light")
    h.check(got[2]["set"]["mirror"] >= 0.8, f"a rainy street is a wet mirror: {got[2]['set']['mirror']}")
    h.check(got[5]["set"]["mirror"] < 0.1 and not got[5]["set"]["air"], "a dry street at day: no mirror, no rain")

    # 2 · the wide street shot keeps its figures out of the haze
    h.check(got[2]["set"]["aerial"]["capped"], f"the wide street: aerial perspective capped: {got[2]['set']['aerial']}")

    # 3 · contact shadow under the dog (scene 4) and none with contact: false (scene 5)
    a, b = got[3], got[4]
    h.check(a["set"]["contact"] > 0.5 and b["set"]["contact"] == 0 and b["set"]["mirror"] == 0, "contact: false and reflections: false turn both off")
    h.check(a["subjects"][0]["grounded"] and not b["subjects"][0]["grounded"], "the dog is grounded only where contact is on")
    box = a["subjects"][0]["box"]
    x0, x1 = int(box["x"] + box["w"] * 0.2), int(box["x"] + box["w"] * 0.8)
    y1 = int(min(1919, box["y"] + box["h"]))
    band = (slice(max(0, y1 - 40), min(1920, y1 + 20)), slice(max(0, x0), min(1080, x1)))
    la, lb = img[3][band][..., :3].mean(), img[4][band][..., :3].mean()
    h.check(la < lb * 0.97, f"the ground under the dog's feet is darker with a contact shadow: {la:.1f} vs {lb:.1f}")
    h.check(not a["set"]["layers"]["fg"], "the studio has no foreground element")

    # 4 · the realism part `ground`: the woman in the room and the people on the wet street stand in the floor
    for i, name in ((0, "the woman in the room"), (2, "the man on the night street")):
        r = realism.p_ground(img[i][..., :3].astype(np.uint8), got[i]["subjects"][0])
        h.check(r is not None and r["score"] >= 0.99, f"{name}: ground {None if r is None else r['text']}")
