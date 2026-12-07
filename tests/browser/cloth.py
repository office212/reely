"""
Stage 6 of PROGRAM.md on tests/cloth.scene.js: the cloth moves with the body under it (styles/_cast.js) — a turning
woman's midi skirt flares and trails the turn and a standing woman's dress sways as her weight shifts (clothAt: a damped
spring on the hips' own motion, morph targets on the skirt mesh); a long-sleeved outfit wears real sleeves to the wrist
(sleeveRings: fitted to the arm, skinned like it) that gather at the elbows, and trousers crease at the knees and break
over the shoes (creaseVerts, creaseAt: a crease attribute per garment and its amounts per frame). The realism part
`cloth` measures it from a probe series.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "tools"))
import realism  # noqa: E402

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def run(h):
    p = h.open("tests/cloth.scene.js")
    S = list(p.starts)
    ts = [round(k / 10, 2) for k in range(201)]
    got = {}
    for i in range(4):
        p.pixels(S[i] + 1.0)
        ser = p.eval("ts => Reel.real.probeSeries(ts)", ts)
        ct = realism.cloth_track(ser)
        got[i] = (ct, realism.p_cloth(ct))

    # 1 · a turning skirt flares and trails the turn
    ct, r = got[0]
    sk = [c["skirt"] for _, c in ct if c.get("skirt")]
    h.check(sk and min(x["flare"] for x in sk) > 0.05 and max(x["twist"] for x in sk) < 0, f"the turning midi skirt flares out and trails the turn: {sk[0] if sk else None}")
    h.check(r is not None and r["score"] >= 0.99, f"the turning woman: cloth {None if r is None else r['text']}")

    # 2 · a standing woman's dress sways with her weight; a dress asks for no sleeves
    ct, r = got[1]
    xs = [c["skirt"]["x"] for _, c in ct if c.get("skirt")]
    sd = (sum((x - sum(xs) / len(xs)) ** 2 for x in xs) / len(xs)) ** 0.5 if xs else 0
    h.check(0.0003 <= sd <= 0.01, f"the dress's hem sways a few millimetres as the weight shifts: sd {sd * 1000:.2f} mm")
    h.check(ct and ct[-1][1].get("want") == 0 and ct[-1][1].get("sleeves") == 0, "a dress keeps its short sleeves")

    # 3 · a long-sleeved shirt wears sleeves to the wrist, creased at the elbows; trousers crease at knees and ankles
    for i, name in ((2, "the man in a shirt (medium)"), (3, "the man in casual clothes (full)")):
        ct, r = got[i]
        c = ct[-1][1] if ct else {}
        names = {g["name"]: g["creased"] for g in c.get("garments") or []}
        h.check(c.get("sleeves") == 2 and names.get("sleeve.L", 0) > 100 and names.get("sleeve.R", 0) > 100, f"{name}: both sleeves to the wrist, creased at the elbow: {names}")
        h.check(any(n not in ("sleeve.L", "sleeve.R") and v > 1000 for n, v in names.items()), f"{name}: the trousers crease at the knees and ankles")
        h.check(r is not None and r["score"] >= 0.99, f"{name}: cloth {None if r is None else r['text']}")
        cr = c.get("crease") or []
        h.check(len(cr) == 6 and all(0 < x <= 1 for x in cr), f"{name}: every joint keeps a crease: {cr}")

    # 4 · the stylized body's skirt turns on the same spring, and the body stays stylized (never graded)
    p.pixels(S[4] + 1.0)
    pr = p.eval("() => Reel.real.probe()")
    sub = pr["subjects"][0]
    sk = (sub.get("cloth") or {}).get("skirt") or {}
    h.check(sub.get("stylized") and not sub.get("person"), "the stylized woman stays stylized (not graded)")
    h.check(sk.get("flare", 0) > 0.05 and sk.get("twist", 0) < 0, f"the stylized skirt flares and trails the turn: {sk}")
