"""
modules/life.js on tests/life.scene.js: `life: 'auto'` keeps a settled scene moving, every move a pure function of time.
Scene 1 (life on): frame 0 of the scene is the authored picture, the content re-frames on a phrase while the background
holds still, the hero swells on an accent word, a frame is the same after seeking away. Scene 2 (`life: false`): the
settled picture holds. Scene 3 (`accent: false`): it re-frames, its pictures do not swell. The text stays in the safe
zone (the camera's guard).
"""
import numpy as np


def run(h):
    p = h.open("tests/life.scene.js")
    S = list(p.starts)
    plan = p.eval("() => [0, 1, 2].map(i => { const q = Reel.life.planOf(i); return q ? { steps: q.steps.map(s => [s.t, s.z]), words: q.words.map(w => [w.t, w.word]), accent: q.accent } : null; })")
    h.check(plan[0] and len(plan[0]["steps"]) >= 2, f"scene 1 re-frames on its phrases: {plan[0]}")
    h.check(plan[0] and any(w[1] == "climbs" for w in plan[0]["words"]), f"…and swells on the starred word: {plan[0] and plan[0]['words']}")
    h.equal(plan[1], None, "scene 2 (life: false) has no life")
    h.check(plan[2] and len(plan[2]["steps"]) >= 2 and not plan[2]["words"], f"scene 3: the reframe alone (accent: false): {plan[2]}")

    # determinism: a frame again after seeking away
    for t in (S[0] + 3.3, S[2] + 5.1):
        first = p.hash(t)
        p.hash(t - 1.9)
        p.hash(t + 0.7)
        h.equal(p.hash(t), first, f"the frame at {t:.2f} s again after seeking away")

    # the hero's box at rest, read on the layout before the first step
    first_step = plan[0]["steps"][1][0]
    figs = [it for it in p.layout(S[0] + first_step - 0.2)["items"] if it.get("kind") == "figure"]
    if h.check(figs, "the hero reports its figure"):
        f = figs[0]
        x0, y0, x1, y1 = int(f["x"]), int(f["y"]), int(f["x"] + f["w"]), int(f["y"] + f["h"])
        # flat's background shapes drift: hold the background at the scene's first instant, so only the content can differ
        p.eval("() => { for (const i of [0, 1, 2]) { const Z0 = Reel.internals.scene(i), st = Z0.style, bg = st.background; if (bg._held) continue; st.background = (ctx, Z, k) => { const T = Z.T; Z.T = Z.start; try { bg(ctx, Z, k); } finally { Z.T = T; } }; st.background._held = true; } }")
        px = lambda t: p.pixels(t)[..., :3].astype(int)  # noqa: E731
        hero = lambda t: px(t)[y0:y1, x0:x1]  # noqa: E731
        # over a re-frame (the step and the swells): the picture moves far more than the idle breath alone
        a, b = S[0] + first_step - 0.05, S[0] + first_step + 0.95
        moved = float(np.abs(hero(a) - hero(b)).mean())
        h.check(moved > 2.0, f"scene 1: the content re-frames on a phrase (hero mean diff {moved:.2f} over the step)")
        h.check(moved < 40, f"…a re-frame, not a new picture (mean diff {moved:.2f})")
        # the background holds still under the hand: a corner of the frame outside the content barely changes
        corner = lambda t: px(t)[1560:1700, 40:200]  # noqa: E731
        bg = float(np.abs(corner(a) - corner(b)).mean())
        h.check(bg < 1.0, f"scene 1: the background holds still while the content re-frames (corner mean diff {bg:.2f})")

    # the camera's hand: scene 1 leaves the authored framing after its first step, scene 2 (life: false) never does (its
    # picture moves only by flat's idle breath)
    hand = lambda T, i: p.eval("([T, i]) => { const c = Reel.camera.at(T, i); return [c.hz == null ? 1 : c.hz, c.hx || 0, c.hy || 0]; }", [T, i])  # noqa: E731
    h1 = hand(S[0] + first_step + 1.0, 0)
    h.check(abs(h1[0] - 1) > 0.005 or abs(h1[1]) > 3, f"scene 1 is re-framed after its first step: {h1}")
    h.check(hand(S[0] + first_step - 0.3, 0) == [1, 0, 0], "scene 1 holds the authored framing before its first step")
    for t in (1.5, 3.0, 4.5, 6.0):
        h.equal(hand(S[1] + t, 1), [1, 0, 0], f"scene 2 (life: false): the authored framing at {t} s")

    # the accent: at the word the hero is larger than just before it
    w0 = next((w[0] for w in plan[0]["words"] if w[1] == "climbs"), None)
    if w0 is not None:
        sw = p.eval("([t]) => { const S = Reel.internals.scene(0); const was = S.t; S.t = t; try { const m = Reel.blocks.life.fn(S, 560, 0, 1.2); return m ? m.s : 1; } finally { S.t = was; } }", [w0 + 0.04])
        h.check(sw > 1.03, f"scene 1: the hero swells on 'climbs' (scale {sw:.3f})")

    # the guard: every label stays in the safe zone under the re-frame (the fixture's `reely check` judges the rest)
    for t in (S[0] + 5.0, S[0] + 8.0, S[2] + 4.0, S[2] + 7.0):
        bad = [it.get("text") for it in p.layout(t)["items"] if it.get("kind") == "label" and not (40 <= it["x"] and it["x"] + it["w"] <= 1040 and 200 <= it["y"] and it["y"] + it["h"] <= 1520)]
        h.check(not bad, f"every label in the safe zone at {t:.2f} s: {bad}")
    p.close()
