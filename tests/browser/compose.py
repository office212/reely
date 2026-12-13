"""
blocks.js `compose:` on real pages: tests/compose.scene.js (every composition once, settled from the first frame) drawn in
neon, woodcut and glossy — three styles with their own type, brushes and fills. In each, on a settled frame of every
scene: the layout QA finds nothing (sheet.layout_findings: safe zones, the button column, the captions, labels in their
boxes, contrast against the style's ground), the hero (the largest figure or label) is at least as large as the same
scene's default layout gives it (the file with its `compose:` keys taken out), the frame is a picture, and it is the
same frame after seeking away. The frames are kept in out/selftest/compose/.
"""
import re

import sheet


def run(h):
    src = (h.root / "tests" / "compose.scene.js").read_text(encoding="utf-8")
    plain = h.scene(re.sub(r", compose: '[\w-]+'", "", src), "compose_plain")
    for style in ("neon", "woodcut", "glossy"):
        p, d = h.open("tests/compose.scene.js", style), h.open(plain, style)
        S = list(p.starts)
        for i in range(len(S)):
            t = round(S[i] + 2.6, 3)
            L = p.layout(t)
            errs = [msg for _k, level, msg, _b in sheet.layout_findings(L, t) if level == "error"]
            h.check(not errs, f"{style} scene {i + 1}: no layout error — {errs[:2]}")
            heroes = [max(((it.get("own") or it)["w"] * (it.get("own") or it)["h"] for it in X(t)["items"] if it.get("kind") in ("figure", "text") and it.get("block")), default=0) for X in (p.layout, d.layout)]
            # in the world, before the camera: the safe guard holds a composed hero's push-in back from the margin
            h.check(heroes[0] >= heroes[1] * 0.97, f"{style} scene {i + 1}: the hero {heroes[0]:.0f} px² against the default layout's {heroes[1]:.0f}")
            px = p.pixels(t)[540:1330, 40:1040, :3]
            h.check(px.std() > 12, f"{style} scene {i + 1}: the stage is a picture (std {px.std():.1f})")
            first = p.hash(t)
            p.hash(max(0.0, t - 1.3))
            h.equal(p.hash(t), first, f"{style} scene {i + 1}: the same frame after seeking away")
        p.strip([round(s + 2.6, 3) for s in S], h.out(f"compose-{style}.png"))
        p.close()
        d.close()
