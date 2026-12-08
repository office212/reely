"""
Stage 16 of PROGRAM.md on tests/bodies.scene.js: bodies in the set. Scene 1: the woman walks in from the left — her root
advances along the plan, a planted foot stays where it was set down (the ankle the IK put there, not only the plan's), and
she ends where `to` says, turned to the lens. Scene 2: the man sits on the sofa with a phone — his hips at the seat's
height, the phone in his hand with the fingers closed around it. Scene 3: the woman leans on the lab bench with a cup.
Scene 4: the man holds a microphone at his mouth while the other hand gestures. The probe series poses each scene
without rendering it.
"""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import realism  # noqa: E402

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def run(h):
    p = h.open("tests/bodies.scene.js", stage3d="draft")
    S = list(p.starts)
    ends = S[1:] + [p.duration]

    def series(i, step=0.1):
        p.pixels(S[i] + 0.5)  # one frame, so the probe has the scene
        dur = ends[i] - S[i] - 0.15
        ts = [round(k * step, 3) for k in range(int(dur / step))]
        return p.eval("ts => Reel.real.probeSeries(ts)", ts)

    def d3(a, b):
        return math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))

    # 1 · the walk: the root advances, the planted feet hold, she arrives where `to` says
    ser = series(0, 0.04)
    w0 = ser[0]["subjects"][0]["walk"]
    h.check(w0 is not None, "the walker reports her walk")
    if w0:
        xs = [q["subjects"][0]["walk"]["pos"][0] for q in ser]
        h.check(all(b >= a - 1e-4 for a, b in zip(xs, xs[1:])), "the root never goes back")
        h.check(xs[-1] - xs[0] > 2.5, f"the root advances: {xs[0]:+.2f} → {xs[-1]:+.2f} m")
        last = ser[-1]["subjects"][0]["walk"]
        h.check(math.hypot(last["pos"][0] - last["to"][0], last["pos"][1] - last["to"][1]) < 0.01, f"she ends at `to`: {last['pos']} vs {last['to']}")
        h.check(abs(last["heading"]) < 0.05 and last["moving"] == 0, f"turned to the lens and still: heading {last['heading']:+.3f}")
        slide, steps = 0.0, 0
        for a, b in zip(ser, ser[1:]):
            for k in range(2):
                fa, fb = a["subjects"][0]["walk"]["feet"][k], b["subjects"][0]["walk"]["feet"][k]
                if fa["planted"] and fb["planted"]:
                    slide = max(slide, d3(fa["ankle"], fb["ankle"]))
                if not fa["planted"] and fb["planted"]:
                    steps += 1
        h.check(slide < 0.012, f"a planted foot does not slide: {slide * 100:.2f} cm at most between frames")
        h.check(steps >= 4, f"the feet step: {steps} footfalls")
        # the ankle the IK reached is the plan's ankle (the leg reaches the floor)
        off = max(math.hypot(f["ankle"][0] - f["plan"][0], f["ankle"][2] - f["plan"][1]) for q in ser for f in q["subjects"][0]["walk"]["feet"] if f["planted"])
        h.check(off < 0.03, f"the legs reach the planned footfalls: {off * 100:.1f} cm off at most")
        # the soundscape's footsteps fall on the walk the body walks (the path the shot lays out)
        steps = p.eval("() => ((Reel.audio.describe().soundscape || [])[0] || {}).steps || []")
        falls = [f for f in last["falls"] if 0.05 <= f < ends[0] - S[0] - 0.05]
        h.check(falls and all(any(abs(f - x) < 0.002 for x in steps) for f in falls), f"a footstep on every footfall the body makes: {falls} in {steps}")
        r = realism.p_feet(ser)
        h.check(r is not None and r["score"] >= 0.8, f"the realism part feet: {r and r['text']}")

    # 2 · on the sofa with a phone: the hips at the seat, the phone in the hand
    ser2 = series(1, 0.25)
    sub = ser2[len(ser2) // 2]["subjects"][0]
    h.check(sub["pose"] and sub["pose"]["pose"] == "sit", f"he sits: {sub['pose']}")
    if sub["pose"] and sub["body"]:
        seat, hips = sub["pose"]["seat"], sub["body"]["hips"][1]
        h.check(seat < hips < seat + 0.2, f"the hips at the seat's height: {hips:.3f} m on a {seat:.3f} m seat")
        knees = sub["body"].get("knees")
        if knees:
            h.check(all(k[1] > seat - 0.05 for k in knees), "the knees over the seat's front")
    hold_checks(h, ser2, "phone", 0.02)

    # 3 · leaning back on the bench with a cup: the seat of the hips against the edge, the body inclined back from the
    # heels, the free hand on the edge — and her skirt (seed 7 wears a dress) never lets the legs through
    ser3 = series(2, 0.25)
    sub = ser3[len(ser3) // 2]["subjects"][0]
    P = sub["pose"]
    h.check(P and P["pose"] == "lean" and P["edge"], f"she leans: {P and P['pose']}")
    if P and P["edge"] and sub["body"]:
        hips, edge = sub["body"]["hips"], P["edge"]
        h.check(hips[1] < edge[1], f"the hips under the edge's top: {hips[1]:.3f} m by a {edge[1]:.3f} m edge")
        h.check(0.0 < hips[2] - edge[2] < 0.16, f"the hips against the edge: {(hips[2] - edge[2]) * 100:.1f} cm in front of it")
        sh = [sum(v[k] for v in sub["body"]["shoulders"]) / 2 for k in range(3)]
        lean = math.degrees(math.atan2(hips[2] - sh[2], sh[1] - hips[1]))
        h.check(4 < lean < 20, f"the trunk inclined back: the shoulders {(sh[2] - hips[2]) * 100:+.1f} cm over the hips ({lean:.0f}°)")
        ahead = min(f[2] for f in P["feet"]) - hips[2]
        h.check(ahead > 0.25, f"the feet well forward, the weight on the heels: {ahead * 100:.0f} cm ahead of the hips")
        free = 1 - (sub["hold"]["side"] if sub["hold"] else 1)
        hand = sub["body"]["hands"][free][0]
        h.check(abs(hand[1] - edge[1]) < 0.1 and abs(hand[2] - edge[2]) < 0.2, f"the free hand on the edge: {[round((a - b) * 100) for a, b in zip(hand, edge)]} cm from it")
    hold_checks(h, ser3, "cup", 0.02)
    skirt = [q["subjects"][0]["pose"]["skirt"] for q in ser3]
    h.check(all(k is not None for k in skirt), "her dress is checked in every sample")
    worst = max(skirt, key=lambda k: (k or {}).get("skin", 0)) or {}
    h.check(worst.get("skin", 1) == 0, f"no skin comes through the skirt in any sample: {worst}")

    # 4 · the microphone at the mouth, the other hand free
    ser4 = series(3, 0.2)
    hold_checks(h, ser4, "mic", 0.02)
    q = ser4[len(ser4) // 2]["subjects"][0]
    if q["hold"] and q["body"]:
        top = max(s[1] for s in q["body"]["shoulders"])
        grille = q["hold"]["at"][1] + q["hold"]["axis"][1] * 0.123  # the grille: 12.3 cm up the microphone's axis
        h.check(top + 0.1 < grille < top + 0.3, f"the mic's grille up at the mouth: {(grille - top) * 100:.0f} cm over the shoulders")
    sides = {g["side"] for g in (q.get("gesture") or {}).get("plan", [])}
    h.check(q["hold"] is None or q["hold"]["side"] not in sides, f"the holding hand does not gesture: gestures {sorted(sides)}, the mic in {q['hold'] and q['hold']['side']}")


def hold_checks(h, ser, obj, tip):
    held = [q["subjects"][0]["hold"] for q in ser if q["subjects"][0]["hold"]]
    h.check(len(held) == len(ser) and held[0]["object"] == obj, f"the {obj} is in the hand all through")
    if not held:
        return
    gaps = [x["gap"] for x in held]
    h.check(max(gaps) - min(gaps) < 0.004, f"the {obj} moves with the hand: its distance from the palm {min(gaps) * 100:.1f}–{max(gaps) * 100:.1f} cm")
    h.check(max(gaps) < 0.09, f"the {obj} sits in the palm: {max(gaps) * 100:.1f} cm from it")
    r = realism.p_grip(ser)
    h.check(r is not None and r["score"] >= 0.8, f"the realism part grip: {r and r['text']}")
    tips = [t for t in held[len(held) // 2]["tips"] if t is not None]
    h.check(len(tips) == 4 and sorted(tips)[2] < tip, f"the fingers close around the {obj}: the tips {[round(t * 100, 1) for t in tips]} cm off its surface")
    h.check(min(tips or [0]) > -0.012, f"and not through it: {min(tips or [0]) * 100:.1f} cm")
