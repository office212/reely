"""
Stage 9 of PROGRAM.md on tests/post.scene.js: the realistic post chain (the final pass of styles/realistic.js). A strong
look leaves a face near the light rig's own grade (skin protection: the skin's hue moves less than with protect: 0), a
mono look stays black and white, a pushed night frame carries more grain than a lit studio (the film's push, `iso`), and
the colours fit the screen — the realism part `gamut` (no channel clipped while the colour is still a colour).
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "tools"))
import realism  # noqa: E402

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def face_lab(img, pr):
    """The median a*, b* of the lit cheeks and forehead between and under the eyes."""
    eyes = pr["subjects"][0]["eyes"]
    cx = sum(e["x"] for e in eyes) / 2
    cy = sum(e["y"] for e in eyes) / 2
    io = abs(eyes[0]["x"] - eyes[1]["x"])
    box = img[int(cy + 0.3 * io):int(cy + 1.1 * io), int(cx - 0.6 * io):int(cx + 0.6 * io), :3].astype(np.uint8)
    L, a, b = realism.lab(box)
    use = (L > 35) & (L < 92)
    return float(np.median(a[use])), float(np.median(b[use])), box


def run(h):
    p = h.open("tests/post.scene.js")
    S = list(p.starts)
    img, got = {}, {}
    for i in range(5):
        img[i] = np.asarray(p.pixels(S[i] + 1.5), dtype=np.float32)
        got[i] = p.eval("() => Reel.real.probe()")

    # 1 · the probe's post: the protection per look and the push
    post = [got[i]["post"] for i in range(5)]
    h.check(post[0]["protect"] == 0.65 and post[1]["protect"] == 0.65 and post[2]["protect"] == 0 and post[3]["protect"] == 0,
            f"protect: 0.65 by default, 0 as written, 0 under mono: {[x['protect'] for x in post]}")
    h.check(post[0]["iso"] == 0 and post[4]["iso"] > 0.3, f"the night is pushed, the lit studio is not: iso {post[0]['iso']} · {post[4]['iso']}")
    h.check(post[4]["grain"] > post[0]["grain"] * 1.15, f"…so it carries more grain: {post[0]['grain']} → {post[4]['grain']}")

    # 2 · skin under the teal-orange look: protected, the face's colour stays nearer the rig's own grade
    a0, b0, _ = face_lab(img[0], got[0])
    a1, b1, _ = face_lab(img[1], got[1])
    a2, b2, _ = face_lab(img[2], got[2])
    d1, d2 = float(np.hypot(a1 - a0, b1 - b0)), float(np.hypot(a2 - a0, b2 - b0))
    h.check(d1 < d2 * 0.8, f"the protected face moves less under the look: Δab {d1:.2f} (protected) vs {d2:.2f} (protect: 0)")
    h.check(d2 > 1.0, f"…and the look does move an unprotected face: Δab {d2:.2f}")

    # 3 · mono stays black and white, the face included
    _, _, box = face_lab(img[3], got[3])
    sat = float(np.abs(box.astype(np.int16) - box.mean(axis=2, keepdims=True)).max())
    h.check(sat <= 3, f"mono: the face is grey (largest channel spread {sat:.0f})")

    # 4 · the gamut: every frame's subject fits the screen
    for i in range(5):
        sub = got[i]["subjects"][0]
        b = sub["box"]
        r = realism.p_gamut(img[i][..., :3].astype(np.uint8), (max(0, b["x"]), max(0, b["y"]), min(1080, b["x"] + b["w"]), min(1920, b["y"] + b["h"])))
        h.check(r is not None and r["score"] >= 0.99, f"scene {i + 1}: gamut {None if r is None else r['text']}")
