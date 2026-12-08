"""
Stage 14 of PROGRAM.md on tests/gestures.scene.js: the hands and the face act the say. Scene 1 (the Vitruvian man,
waist up): the plan points on "you", opens both palms on the question, counts the list on the other hand and beats
the stressed words, and the wrists really travel at each stroke (the probe's `body`), held through a unit and back at
rest after it; the count raises one finger more each time (gestureAt's fingers). Scene 2 (the woman, gestures: false):
no hands, but the face grimaces on "cringe", raises one brow on "strange" and smiles through the warm last sentence.
Scene 3: the stylized man (gestures: 'auto' without a face) gestures by the same plan and stays stylized. The realism
part `gesture` grades the speaker from a probe series. Rendering is not needed: the probe series poses each scene.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "tools"))
import realism  # noqa: E402

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def run(h):
    p = h.open("tests/gestures.scene.js", stage3d="draft")
    S = list(p.starts)

    # 1 · the speaker: the plan, the wrists at the strokes, the rest between units
    p.pixels(S[0] + 1.0)
    ts = [round(k / 10, 2) for k in range(95)]
    ser = p.eval("ts => Reel.real.probeSeries(ts)", ts)
    sub = ser[0]["subjects"][0]
    g = sub.get("gesture") or {}
    kinds = [e["kind"] for e in g.get("plan") or []]
    h.check(all(k in kinds for k in ("point", "open", "count", "beat")), f"the plan points, opens, counts and beats: {kinds}")
    r = realism.p_gesture(ser)
    h.check(r is not None and r["score"] >= 0.85, f"the realism part `gesture`: {None if r is None else round(r['score'], 2)} — {None if r is None else r['text']}")
    # the open palms: both wrists up and forward on the question, against their rest at the start
    w = lambda pr, s: pr["subjects"][0]["body"]["hands"][s][0]  # noqa: E731
    open_at = next(e["at"] for e in g["plan"] if e["kind"] == "open")
    k = min(range(len(ts)), key=lambda n: abs(ts[n] - open_at))
    rise = [w(ser[k], s)[1] - w(ser[0], s)[1] for s in (0, 1)]
    fwd = [w(ser[k], s)[2] - w(ser[0], s)[2] for s in (0, 1)]
    h.check(min(rise) > 0.08 and min(fwd) > 0.05, f"a question lifts both hands up and forward: up {[round(x, 3) for x in rise]} m, forward {[round(x, 3) for x in fwd]} m")
    # the count: one finger more each time (the fingers of gestureAt: 0 straight, 2 a fist)
    counts = [e for e in g["plan"] if e["kind"] == "count"][:3]
    up = p.eval("""() => { const C = Reel.real.cast, S = Reel.internals.scene(0), plan = C.actingOf({ act: 'auto' }, S, 21).gestures;
        return plan.filter(e => e.kind === 'count').slice(0, 3).map(e => { const f = C.gestureAt(plan, e.ts + 0.05)[e.side].fingers;
          return ['index', 'middle', 'ring', 'pinky'].filter(n => f[n] < 0.3).length; }); }""")
    h.check(up == [1, 2, 3], f"the count raises one finger more each time: {up}")
    h.check(len(counts) == 3, f"three items counted: {[c['at'] for c in counts]}")

    # 2 · the woman's face: a grimace, one brow, a smile — and no hands (gestures: false)
    p.pixels(S[1] + 1.0)
    ser2 = p.eval("ts => Reel.real.probeSeries(ts)", [round(k / 10, 2) for k in range(78)])
    g2 = ser2[0]["subjects"][0].get("gesture") or {}
    h.check(not g2.get("plan"), f"gestures: false — the hands rest: {g2.get('plan')}")
    emo = {e["id"]: e["at"] for e in g2.get("emotions") or []}
    h.check(set(emo) == {"grimace", "doubt", "warm"}, f"the text's emotions: {sorted(emo)}")
    face = lambda t: ser2[min(range(len(ser2)), key=lambda n: abs(ser2[n]["t"] - t))]["subjects"][0]["face"]  # noqa: E731
    if set(emo) == {"grimace", "doubt", "warm"}:
        h.check(face(emo["grimace"] + 0.4)["brow"] < -0.2, f"a grimace on cringe: brow {face(emo['grimace'] + 0.4)['brow']:.2f}")
        h.check(face(emo["doubt"] + 0.4)["raise"] > 0.5, f"one brow up on strange: {face(emo['doubt'] + 0.4)['raise']:.2f}")
        h.check(face(emo["warm"] + 1.0)["smile"] > 0.3, f"a smile through the warm line: {face(emo['warm'] + 1.0)['smile']:.2f}")
    r2 = realism.p_gesture(ser2)
    h.check(r2 is not None and r2["score"] >= 0.85, f"the part `gesture` on the face alone: {None if r2 is None else r2['text']}")

    # 3 · the stylized man: the same plan moves his hands; he stays stylized (never graded)
    p.pixels(S[2] + 1.0)
    ser3 = p.eval("ts => Reel.real.probeSeries(ts)", [round(k / 10, 2) for k in range(66)])
    s3 = ser3[0]["subjects"][0]
    h.check(s3.get("stylized") and not s3.get("person"), "the stylized body stays stylized")
    plan3 = (s3.get("gesture") or {}).get("plan") or []
    h.check(any(e["kind"] == "count" for e in plan3), f"gestures: 'auto' gives him a plan: {[e['kind'] for e in plan3]}")
    if plan3:
        at = next(e for e in plan3 if e["kind"] == "count")
        k = min(range(len(ser3)), key=lambda n: abs(ser3[n]["t"] - at["at"]))
        s = at["side"]
        d = sum((a - b) ** 2 for a, b in zip(ser3[k]["subjects"][0]["body"]["hands"][s][0], ser3[0]["subjects"][0]["body"]["hands"][s][0])) ** 0.5
        h.check(d > 0.08, f"his counting hand comes up: {d:.3f} m")
