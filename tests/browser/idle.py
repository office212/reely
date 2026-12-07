"""
Stage 4 of PROGRAM.md on tests/idle.scene.js: the body's idle (styles/_cast.js idleAt) — a breath at its own uneven
rate, the weight passed from leg to leg at irregular holds, shoulders and arms that wander, fingers that rest curled and
live a little — on the Vitruvian man and woman, the man at a medium shot, the MakeHuman body, and the stylized body
(the same idle; it stays stylized: the grade never counts it). The realism part `idle` measures it from a probe series.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "tools"))
import realism  # noqa: E402

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def run(h):
    p = h.open("tests/idle.scene.js")
    S = list(p.starts)

    # 1 · the idle is a pure function of time, and nothing in it ticks like a clock
    q = p.eval("""(() => { const C = Reel.real.cast, seed = 5, ts = [];
        for (let i = 0; i <= 1200; i++) ts.push(i * 0.05);
        const a = ts.map(t => C.idleAt(t, seed, 0)), b = ts.map(t => C.idleAt(t, seed, 0));
        const same = a.every((x, i) => x.br === b[i].br && x.weight === b[i].weight && x.hand(0, 2) === b[i].hand(0, 2));
        const plan = C.weightPlan(seed, 60).filter(k => k[0] > 0 && k[0] < 60), holds = [];
        for (let i = 1; i < plan.length; i++) holds.push(plan[i][0] - plan[i - 1][0]);
        const br = ts.map(t => C.breathAt(t, seed, 0)), peaks = [];
        for (let i = 1; i < br.length - 1; i++) if (br[i] > br[i - 1] && br[i] >= br[i + 1] && br[i] > 0.4) peaks.push(ts[i]);
        const iv = []; for (let i = 1; i < peaks.length; i++) iv.push(peaks[i] - peaks[i - 1]);
        const talk = ts.map(t => C.breathAt(t, seed, 1));
        return { same, holds, iv, talkMax: Math.max(...talk), max: Math.max(...br) }; })()""")
    h.check(q["same"], "the idle is a pure function of its time and seed")
    hv = q["holds"]
    h.check(len(hv) >= 4 and min(hv) >= 3.4 and max(hv) <= 10.1 and max(hv) - min(hv) > 1.5, f"the weight changes leg every 3.5–10 s, irregularly: {[round(x, 1) for x in hv]}")
    iv = q["iv"]
    mean = sum(iv) / max(1, len(iv))
    cv = (sum((x - mean) ** 2 for x in iv) / max(1, len(iv))) ** 0.5 / max(mean, 1e-9)
    h.check(3.0 <= mean <= 5.0 and cv >= 0.06, f"≈ 15 breaths a minute, never one period: every {mean:.2f} s ± {cv * 100:.0f} %")
    h.check(q["talkMax"] < q["max"] * 0.8, f"talking breathes shallower: {q['talkMax']:.2f} vs {q['max']:.2f}")

    # 2 · every person stands like a body: the realism part `idle` on a 20 s probe series of each scene
    ts = [round(k / 10, 2) for k in range(201)]
    for i, name in ((0, "the Vitruvian man"), (1, "the Vitruvian woman"), (2, "the man at a medium shot"), (3, "the MakeHuman man")):
        p.pixels(S[i] + 1.0)
        ser = p.eval("ts => Reel.real.probeSeries(ts)", ts)
        r = realism.p_idle(realism.body_track(ser))
        h.check(r is not None and r["score"] >= 0.95, f"{name}: idle {None if r is None else round(r['score'], 2)} — {None if r is None else r['text']}")

    # 3 · the stylized body: the same idle (its hips travel, its fingers curl and live), never a person for the grade
    p.pixels(S[4] + 1.0)
    ser = p.eval("ts => Reel.real.probeSeries(ts)", ts)
    sub = ser[0]["subjects"][0]
    h.check(sub.get("stylized") and not sub.get("person"), "the stylized body stays stylized (not graded)")
    bt = [(pr["t"], pr["subjects"][0]["body"]) for pr in ser if pr["subjects"][0].get("body")]
    r = realism.p_idle(bt)
    h.check(r is not None and r["score"] >= 0.9, f"the stylized body idles too: {None if r is None else r['text']}")
