"""Loop mode on real pixels (modules/loop.js): tests/loop_seam.scene.js closes — frame(D) is frame(0), the wrap's step is
an ordinary step, scene 1 is cut into from the last scene (no intro wipe from the page colour), and the end does not
fade. Then a loop that does not close: a track that travels and a camera push-in are named by Reel.loop.audit(), and
the seam measured on pixels opens. tools/loopqa.py's own judgement (its pure functions) is applied to the measurements."""

FPS = 24


def run(h):
    from tools import loopqa

    p = h.open("tests/loop_seam.scene.js")
    D = p.duration
    n = int(round(D * FPS))
    h.equal(n, 144, "the fixture is 6 s = 144 frames")
    h.equal(p.hash(D), p.hash(0.0), "frame(D) is frame(0): the frame after the last one is the first")
    f0, fL = p.pixels(0.0), p.pixels((n - 1) / FPS)
    wrap = loopqa.mad(fL, f0)
    steps = [loopqa.mad(p.pixels(k / FPS), p.pixels((k + 1) / FPS)) for k in loopqa.pair_frames(n, 24)]
    med = loopqa.median_step(steps)
    ok, limit, rule = loopqa.judge_step(wrap, med, [], False)
    h.check(ok, f"the wrap (frame {n - 1} → 0) changes the picture by {wrap:.3f}, more than {limit:.3f} ({rule})")
    h.equal(p.eval("Reel.loop.audit()"), [], "every layer of the fixture closes (Reel.loop.audit)")
    # no fade at the end: the last frame is as bright as the one a second before
    last, before = float(p.luma((n - 1) / FPS).mean()), float(p.luma((n - 1) / FPS - 1).mean())
    h.check(last > before * 0.9, f"no outro fade: the last frame's mean luma {last:.1f} against {before:.1f} a second before")
    # scene 1 is cut into from scene 2: early in the cut, the frame holds scene 2's picture, not the page colour
    tr = p.eval("(() => { const t = Reel.internals.transitionFor(0); return { type: t.type, duration: t.duration }; })()")
    h.check(tr["duration"] > 0, f"scene 1 has a cut into it in a loop: {tr}")
    early = p.pixels(1 / FPS)
    page_bg = (0x0D, 0x1B, 0x2A)
    flat_bg = float(((abs(early[..., 0].astype(int) - page_bg[0]) + abs(early[..., 1].astype(int) - page_bg[1]) + abs(early[..., 2].astype(int) - page_bg[2])) < 6).mean())
    h.check(flat_bg < 0.05, f"frame 1 shows the last scene under the cut, not the page colour ({flat_bg:.0%} of it is //@bg)")
    lastscene = loopqa.mad(p.pixels(1 / FPS), p.pixels(D - 1 / FPS))
    h.check(lastscene < loopqa.mad(p.pixels(1 / FPS), p.pixels(1.5)), "frame 1 is nearer the last frame than the middle of scene 1")
    p.strip([(n - 2) / FPS, (n - 1) / FPS, 0.0, 1 / FPS, 3 / FPS], h.out("seam.png"))

    # ── a loop that does not close ──
    src = (h.root / "tests/loop_seam.scene.js").read_text(encoding="utf-8")
    bad = src.replace("camera: 'handheld',", "camera: 'push-in',").replace(
        "tracks: [{ id: 'bob',", "tracks: [{ id: 'drift', object: 'moon', size: 80, keys: { x: [[0, 200], ['@end', 860]], y: 560 } }, { id: 'bob',")
    q = h.open(h.scene(bad, "loop_open"))
    audit = q.eval("Reel.loop.audit()")
    text = "\n".join(f"{a['layer']}: {a['what']}" for a in audit)
    h.check("drift" in text, f"the audit names the track that travels without coming back:\n{text}")
    h.check("camera" in text, f"the audit names the video's push-in, which ends closer than it starts:\n{text}")
    h.check(all(a["what"] and " — " in a["what"] for a in audit), f"every audit line says what to do: {text}")
    seam = loopqa.mad(q.pixels(q.duration), q.pixels(0.0))
    h.check(seam <= loopqa.SEAM_MEAN, f"even an open loop shows frame(0) at D (the wrap is time, not content): {seam:.3f}")
    jump = loopqa.mad(q.pixels((n - 1) / FPS), q.pixels(0.0))
    qsteps = [loopqa.mad(q.pixels(k / FPS), q.pixels((k + 1) / FPS)) for k in loopqa.pair_frames(n, 24)]
    h.check(not loopqa.judge_step(jump, loopqa.median_step(qsteps), [], False)[0],
            f"the open loop's wrap jumps: {jump:.3f} against a median step of {loopqa.median_step(qsteps):.3f}")

    # //@outro in a loop is a build error that says what to write
    probs = "\n".join(h.problems(h.scene(src.replace("//@loop on", "//@loop on\n//@outro 0.5"), "loop_outro")))
    h.check("//@outro" in probs and "remove //@outro" in probs, f"//@outro with //@loop on fails the build: {probs[:300]}")
