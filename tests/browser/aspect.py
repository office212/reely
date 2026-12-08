"""//@aspect: one scene file (tests/aspect.scene.js, written in the 9:16 frame) at 9:16, 16:9 and 1:1 — the canvas is the
frame's size, the layout QA (sheet.py's own checks, on frames sampled across every scene) finds nothing, the actor of
a wide frame stands beside the stage on the side it was written on, and at 9:16 the aspect map is the identity: the page
carries no aspect key and every zone is where it always was."""
import sheet
from tools import aspect as A

ZONES_916 = {"safe": [40, 200, 1000, 1320], "title": [90, 215, 900, 285], "stage": [120, 540, 840, 790], "stageActor": [120, 540, 840, 560]}


def run(h):
    for a in ("9:16", "16:9", "1:1"):
        W, H = A.size(a)
        p = h.open("tests/aspect.scene.js", aspect_override=None if a == "9:16" else a)
        h.equal(A.frame_of(p.html), (W, H), f"{a}: the page's frame")
        h.equal(tuple(p.pixels(p.starts[0] + 2.0).shape), (H, W, 4), f"{a}: the stage canvas")
        info = p.eval("() => ({ aspect: Reel.ASPECT, w: Reel.W, h: Reel.H, same: Reel.aspect.same, meta: (window.__VIDEO_META__ || {}).aspect || null, "
                      "zones: Object.fromEntries(['safe', 'title', 'stage', 'stageActor'].map(k => [k, [Reel.ZONES[k].x, Reel.ZONES[k].y, Reel.ZONES[k].w, Reel.ZONES[k].h]])), "
                      "ident: (() => { const b = { x: 1, y: 2, w: 3, h: 4 }; return Reel.aspect.box(b) === b; })() })")
        h.equal((info["aspect"], info["w"], info["h"]), (a, W, H), f"{a}: Reel.ASPECT, W, H")
        if a == "9:16":
            h.check(info["same"] and info["ident"] and info["meta"] is None, f"9:16: the identity map and no aspect key in the page ({info})")
            for k, v in ZONES_916.items():
                h.equal(info["zones"][k], v, f"9:16: ZONES.{k} as it always was")
        else:
            h.check(not info["same"] and not info["ident"] and info["meta"] == a, f"{a}: the aspect map is on ({info})")
        errors, seen = [], 0
        for i in range(len(p.starts) - 1):
            a0, b0 = p.starts[i], p.starts[i + 1]
            for t in (a0 + 1.2, (a0 + b0) / 2, b0 - 0.35):
                L = p.eval(sheet.LAYOUT_JS, t)
                seen += len(L["items"])
                errors += [f"t={t:.2f}: {m}" for _, level, m, _ in sheet.layout_findings(L, t) if level == "error"]
        h.check(seen > 20, f"{a}: the layout QA saw the frames ({seen} items)")
        h.check(not errors, f"{a}: layout errors:\n    " + "\n    ".join(errors[:8]))
        L = p.eval(sheet.LAYOUT_JS, p.starts[1] + 3.0)  # scene 2: the actor written on the left
        actor = [it for it in L["items"] if it["kind"] == "actor"]
        h.check(actor, f"{a}: the actor of scene 2 is reported")
        if actor and a == "16:9":
            st = L["zones"]["stage"]
            h.check(actor[0]["x"] + actor[0]["w"] <= st["x"] + 40, f"16:9: the actor stands in the column left of the stage ({actor[0]} vs {st})")
        if actor:
            h.check(0 <= actor[0]["x"] and actor[0]["x"] + actor[0]["w"] <= W and actor[0]["y"] + actor[0]["h"] <= H, f"{a}: the actor is inside the frame ({actor[0]})")
        p.save(p.starts[2] + 4.0, h.out(f"aspect-{A.slug(a)}.png"))
