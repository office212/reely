"""
Stage 15 of PROGRAM.md on tests/interaction.scene.js: people react to each other and to the picture. Scene 1 (a
two-shot): the woman speaks, the man listens — his eyes turn toward her and hers toward him, he nods just after her
phrase ends (the probe's `face.nod`) and smiles through her warm line. Scene 2: the man speaks, and as the counter lands
under him (`at: '@forty'`) his eyes drop to it and come back. Scene 3: the title lands with a "!" and the woman flinches —
the lids shut and the head pulls back for a moment. The probe series poses each scene without rendering it.
"""

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def run(h):
    p = h.open("tests/interaction.scene.js", stage3d="draft")
    S = list(p.starts)

    def series(i, dur, step=0.1):
        p.pixels(S[i] + 0.5)  # one frame, so the probe has the scene
        ts = [round(k * step, 2) for k in range(int(dur / step))]
        return p.eval("ts => Reel.real.probeSeries(ts)", ts)

    def nearest(ser, t):
        return ser[min(range(len(ser)), key=lambda n: abs(ser[n]["t"] - t))]

    # 1 · the two-shot: they look at each other, the listener nods and smiles with her
    ser = series(0, S[1] - S[0] - 0.2)
    subs = ser[10]["subjects"]
    woman, man = subs[0], subs[1]
    ex = lambda s: sum(e["x"] for e in s["eyes"]) / max(1, len(s["eyes"]))  # noqa: E731
    dx = lambda s: sum(e["dir"][0] for e in s["eyes"]) / max(1, len(s["eyes"]))  # noqa: E731
    h.check(woman["eyes"] and man["eyes"], "both faces are in the frame")
    if woman["eyes"] and man["eyes"]:
        side = 1 if ex(woman) > ex(man) else -1
        h.check(dx(man) * side > 0.08, f"the listener looks toward the speaker: his eyes' x {dx(man):+.2f} (she is to the {'right' if side > 0 else 'left'})")
        h.check(dx(woman) * side < -0.08, f"the speaker looks back at him: her eyes' x {dx(woman):+.2f}")
    words = p.eval("() => Reel.internals.scene(0).words.map(w => [w.w, w.t0, w.t1])")
    ends = [w[2] for w in words if w[0].rstrip()[-1:] in ".?!,"]
    nod = [(q["t"], q["subjects"][1]["face"].get("nod", 0)) for q in ser]
    peaks = [t for k, (t, v) in enumerate(nod) if v > 0.05 and v >= nod[max(0, k - 1)][1] and v >= nod[min(len(nod) - 1, k + 1)][1]]
    h.check(len(peaks) >= 2, f"the listener nods: {len(peaks)} nod(s) at {[round(t, 1) for t in peaks]}")
    h.check(all(any(0 < t - e < 1.1 for e in ends) for t in peaks), f"each nod just after a phrase end ({[round(e, 2) for e in ends]})")
    thank = next(w for w in words if w[0].lower().startswith("thank"))
    h.check(nearest(ser, thank[1] + 1.0)["subjects"][1]["face"]["smile"] > 0.15, f"he smiles with her warm line: {nearest(ser, thank[1] + 1.0)['subjects'][1]['face']['smile']:.2f}")

    # 2 · a glance down at the block as it lands
    ser2 = series(1, S[2] - S[1] - 0.2)
    forty = p.eval("() => Reel.internals.scene(1).at('@forty')")
    dy = lambda q: sum(e["dir"][1] for e in q["subjects"][0]["eyes"]) / max(1, len(q["subjects"][0]["eyes"]))  # noqa: E731
    before, during, after = dy(nearest(ser2, forty - 0.6)), dy(nearest(ser2, forty + 0.5)), dy(nearest(ser2, forty + 1.6))
    h.check(during < before - 0.08, f"his eyes drop to the counter as it lands: {before:+.2f} → {during:+.2f}")
    h.check(after > during + 0.05, f"and come back: {during:+.2f} → {after:+.2f}")

    # 3 · the flinch on the title's "!"
    ser3 = series(2, 3.0, 0.05)
    blink = [(q["t"], q["subjects"][0]["face"]["blink"], q["subjects"][0]["face"].get("nod", 0)) for q in ser3]
    shut = [t for t, b, _ in blink if b > 0.8]
    h.check(shut and min(shut) < 1.5, f"the lids shut as the title lands: {[round(t, 2) for t in shut[:6]]}")
    back = min(n for _, _, n in blink)
    h.check(back < -0.05, f"the head pulls back: nod {back:+.3f}")
    h.check(blink[-1][1] < 0.5 and abs(blink[-1][2]) < 0.03, "and it is over in a moment")
