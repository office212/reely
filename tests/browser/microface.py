"""
Stage 5 of PROGRAM.md on tests/microface.scene.js: the face's own life. Blinks come on a renewal process (2.2–6.8 s,
irregular, doubles and half blinks) and a speaker blinks at the ends of phrases; before a phrase the speaker breathes
in (the lips part); long words bring brow flashes; smile, brows and squint drift and never repeat; the 'conversation'
gaze looks away at a phrase's start and comes back; `micro: false` keeps the old still face. The realism part `micro`
measures the drift from a probe series.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "tools"))
import realism  # noqa: E402

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def run(h):
    p = h.open("tests/microface.scene.js")
    S = list(p.starts)

    # 1 · blinks: a renewal process, never a clock
    q = p.eval("""(() => { const C = Reel.real.cast, f = C.blinkPlan(11, 120).filter(b => b[0] > 0 && b[0] < 120);
        const iv = []; for (let i = 1; i < f.length; i++) iv.push(f[i][0] - f[i - 1][0]);
        return { iv, half: f.filter(b => b[1] < 1).length, same: C.blinkAt(7.31, 11) === C.blinkAt(7.31, 11), animal: C.slotBlinkAt(1.0, 4) }; })()""")
    single = [x for x in q["iv"] if x > 1.0]
    mean = sum(single) / len(single)
    cv = math.sqrt(sum((x - mean) ** 2 for x in single) / len(single)) / mean
    h.check(q["same"] and 3.0 <= mean <= 5.5 and cv >= 0.2 and min(single) >= 2.1, f"blinks every {mean:.1f} s ± {cv * 100:.0f} %, never closer than {min(single):.1f} s")
    h.check(len(q["iv"]) > len(single) and q["half"] > 0, f"now and then a double ({len(q['iv']) - len(single)}) or a half blink ({q['half']})")

    # 2 · the words: phrases, a blink at their ends, a breath before them
    ph = p.eval("""(() => { const C = Reel.real.cast, sc = Reel.sceneWords(0); if (!sc || !sc.length) return null;
        const P = C.phrasesOf(sc), sb = C.speechBlinks(sc, 6), inh = P.map(x => [C.inhaleAt(sc, x.t0 - 0.08), C.inhaleAt(sc, (x.t0 + x.t1) / 2)]);
        const conv = C.conversationGaze(sc, 6);
        return { n: P.length, P, sb, inh, conv }; })()""")
    h.check(ph is not None and ph["n"] >= 3, f"the say is read as phrases: {ph and ph['n']}")
    if ph:
        ends = [x["t1"] for x in ph["P"]]
        h.check(all(any(0.05 < b[0] - e < 0.35 for e in ends) for b in ph["sb"]), f"a speaker's blinks fall just after a phrase ends: {[round(b[0], 2) for b in ph['sb']]}")
        h.check(all(a > 0.8 and b < 0.05 for a, b in ph["inh"][1:]), f"a breath before each phrase after a pause, none inside it: {ph['inh']}")
        h.check(len(ph["conv"]) >= 3, f"the conversation gaze leaves the lens at least once: {ph['conv']}")

    # 3 · the series: a living face, a mask without micro, a listener that still lives
    ts = [round(k / 10, 2) for k in range(101)]
    grades = {}
    for i, name in ((0, "the speaking woman"), (1, "the speaking man"), (2, "micro: false"), (3, "the listener")):
        p.pixels(S[i] + 1.0)
        ser = p.eval("ts => Reel.real.probeSeries(ts)", ts)
        tr = realism.track(ser)
        grades[i] = (realism.p_micro(tr), ser, tr)
    for i, name in ((0, "the speaking woman"), (1, "the speaking man"), (3, "the listener")):
        r = grades[i][0]
        h.check(r is not None and r["score"] >= 0.95, f"{name}: micro {None if r is None else r['text']}")
    r = grades[2][0]
    h.check(r is not None and r["score"] < 0.2, f"micro: false is the still face it was: {None if r is None else r['text']}")
    # the conversation gaze: the eyes leave the lens (≥ 5°) and come back
    dirs = [x[4][0].get("dir") for x in grades[1][2] if x[4] and x[4][0].get("dir")]
    d0 = dirs[0]
    off = [math.degrees(math.acos(max(-1, min(1, sum(a * b for a, b in zip(d, d0)) / (math.sqrt(sum(a * a for a in d)) * math.sqrt(sum(b * b for b in d0)) or 1))))) for d in dirs]
    h.check(max(off) > 5 and off[-1] < max(off), f"the speaker looks away while finding the words and comes back: up to {max(off):.1f}°")
    # brows lift with words on the speaker, the listener has no flashes
    b_speak = max(x[5]["brow"] for x in grades[1][2] if x[5])
    b_listen = max(x[5]["brow"] for x in grades[3][2] if x[5])
    h.check(b_speak > 0.15 and b_listen < 0.1, f"brow flashes on long words ({b_speak:.2f}), none on a listener ({b_listen:.2f})")
