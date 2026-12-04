"""The droste on real pixels and real sound (modules/droste.js).

tests/droste.scene.js — a hand holds a phone that shows the video, zoom 'loop' over a //@loop on video of 6 s with the
Shepard bed: frame(D) is frame(0) byte for byte, tools/loopqa.py's own measurement passes on picture and sound (the wrap
is an ordinary step, the bed's seam does not click), the bed is in the mix, the levels nest (the screen holds the frame,
scaled), and the layout QA hears the outer level once (one title, the inner levels one figure). tests/droste_turn.scene.js
— no loop, three turned levels, and a lagged scene: depth 0 is byte-identical to no droste at all, the lagged levels
show the ball where it was earlier, and Reel.internals.renderWorld paints the world without the title and leaves the
scene as it was.
"""
import numpy as np

FPS = 24


def run(h):
    from tools import loopqa

    p = h.open("tests/droste.scene.js")
    D = p.duration
    h.equal(int(round(D * FPS)), 144, "the fixture is 6 s = 144 frames")
    h.equal(p.hash(D), p.hash(0.0), "frame(D) is frame(0), byte for byte: one level of zoom carries the picture onto itself")
    rep = loopqa.measure(p, {}, pairs=16, out=h.out(""))
    h.check(rep["ok"], f"loopqa passes on the droste loop: {rep['errors']}")
    h.check(rep["step"]["wrap"] <= rep["step"]["median"] * 1.2, f"the wrap is an ordinary step: {rep['step']}")
    h.check(rep.get("audio", {}).get("ok") is True, f"the sound's seam is clean (Reel.audio.seam): {rep.get('audio')}")
    beds = p.eval("() => Reel.audio.session.events.filter(e => e.type === 'buffer' && e.bus === 'bed').map(e => ({ t: e.t, end: e.end, key: e.key }))")
    h.check(len(beds) == 1 and abs(beds[0]["t"]) < 1e-9 and abs(beds[0]["end"] - D) < 1e-9, f"one Shepard bed from 0 to D: {beds}")
    # a turned zoom over two levels closes too: the turned frame is contained in its rect, so level 2 at D fills the
    # screen exactly as level 0 did at 0
    turn = h.open(h.scene((h.root / "tests/droste.scene.js").read_text().replace("zoom: 'loop', sound", "zoom: 2, rot: 15, sound"), "droste_turn_loop"))
    h.equal(turn.hash(turn.duration), turn.hash(0.0), "a turned two-level zoom: frame(D) is frame(0)")

    # the levels nest: the screen (level 1, the frame contained in the screen rect) holds frame(0) scaled — its world,
    # without the title, so compare away from the title's rows
    sol = p.eval("() => { const f = Reel.droste; const d = f.specOf(Reel._video, 0); const m = Reel.marks(0).find(m => m.kind === 'figure'); "
                 "const r = [m.x + 0.3 * m.w, m.y + 0.16 * m.h, 0.4 * m.w, 0.64 * m.h]; return f.solve(r, 0); }")
    f0 = p.pixels(0.0)
    x0, y0 = sol["m"][4], sol["m"][5]
    w, hh = int(round(1080 * sol["s"])), int(round(1920 * sol["s"]))
    crop = f0[int(y0) + 1:int(y0) + hh - 1, int(x0) + 1:int(x0) + w - 1, :3].astype(np.float32)
    from PIL import Image
    small = np.asarray(Image.fromarray(f0[..., :3]).resize((w, hh), Image.LANCZOS), dtype=np.float32)[1:hh - 1, 1:w - 1]
    rows = slice(int(hh * 0.3), None)  # below the title's rows (the title is on the outer level only)
    a, b = crop[rows].mean(-1).ravel(), small[rows].mean(-1).ravel()
    corr = float(np.corrcoef(a, b)[0, 1])
    h.check(corr > 0.9, f"the screen shows the frame, scaled by s = {sol['s']:.3f} (correlation {corr:.3f} below the title)")
    top_in, top_out = crop[: int(hh * 0.25)].std(), small[: int(hh * 0.25)].std()
    h.check(top_in < top_out * 0.6, f"the inner level has no title (its title rows are calm: σ {top_in:.1f} against {top_out:.1f} with the title)")
    Image.fromarray(np.concatenate([crop, small], 1).astype(np.uint8)).save(h.out("level1_vs_frame.png"))
    p.strip([0.0, 1.5, 3.0, 4.5, (143) / FPS], h.out("zoom.png"))

    items = p.layout(2.0)["items"]
    titles = [it for it in items if it["kind"] == "title"]
    inner = [it for it in items if it.get("droste")]
    h.equal(len(titles), 1, "the layout QA hears one title (the outer level's)")
    h.equal(len(inner), 1, "the inner levels are one figure mark")
    if inner:
        it = inner[0]
        h.check(abs(it["x"] - x0) < 1 and abs(it["w"] - 1080 * sol["s"]) < 1, f"…over the screen, where the author put it (authored, not zoomed): {it}")

    # ── no loop: turned levels, a lag, and depth 0 ──
    q = h.open("tests/droste_turn.scene.js")
    q.save(2.0, h.out("turn.png"))
    q.save("2:1.2", h.out("lag.png"))
    src = (h.root / "tests/droste_turn.scene.js").read_text(encoding="utf-8")
    zero = h.open(h.scene(src.replace("depth: 3, rot: 9", "depth: 0, rot: 9").replace("depth: 3, rot: -6, lag: 0.4", "depth: 0, rot: -6, lag: 0.4"), "droste_depth0"))
    none = h.open(h.scene(src.replace("        droste: { frame: 'figure', depth: 3, rot: 9 },\n", "").replace("        droste: { frame: [300, 620, 480, 640], depth: 3, rot: -6, lag: 0.4 },\n", ""), "droste_none"))
    for t in (0.0, 1.0, 2.6, "2:0.5", "2:1.2", "2:3.2"):
        h.equal(zero.hash(t), none.hash(t), f"depth 0 is byte-identical to no droste at {t}")
    h.check(q.hash(2.0) != none.hash(2.0), "and depth 3 is not")
    # the lag: level 1 shows the ball 0.4 s earlier — before it starts to fall (0.3 s) it is at its top in every level
    ball = q.eval("() => { const S = Reel.internals.scene(1); return [S.at(0.3), S.at(1.6)]; }")
    h.check(ball == [0.3, 1.6], f"the fixture's ball falls from 0.3 s to 1.6 s: {ball}")
    late, early = q.pixels("2:1.0"), none.pixels("2:1.0")
    diff = np.abs(late[..., :3].astype(int) - early[..., :3].astype(int)).sum(-1) > 30
    ys, xs = np.nonzero(diff)
    h.check(len(xs) and xs.min() >= 290 and xs.max() <= 790, "only the wall frame's inside changes with the droste (the outer level is the world as it was)")

    # Reel.internals.renderWorld: the world alone — no title — and the scene is left as it was
    before = q.hash("1:2.0")
    got = q.eval("""() => { const B = Reel.internals.buffer('test:world', true); Reel.internals.renderWorld(B, 0, 2.0);
      const d = B.getImageData(0, 0, B.canvas.width, 520).data; let s = 0; for (let k = 0; k < d.length; k += 4) s += d[k];
      return { mean: s / (d.length / 4), t: Reel.internals.scene(0).t }; }""")
    h.equal(q.hash(None), before, "renderWorld leaves the frame on the stage untouched")
    top_frame = float(q.pixels("1:2.0")[:520, :, 0].astype(np.float32).std())
    h.check(top_frame > 20, f"the frame's top rows carry the title (σ {top_frame:.1f})")
    h.check(got["t"] == 2.0, f"renderWorld leaves the scene's own time as it was: {got}")
    world_top = q.eval("""() => { const B = Reel.internals.buffer('test:world', true); Reel.internals.renderWorld(B, 0, 2.0);
      const d = B.getImageData(0, 220, B.canvas.width, 260).data; let s = 0, s2 = 0, n = d.length / 4;
      for (let k = 0; k < d.length; k += 4) { s += d[k]; s2 += d[k] * d[k]; } const m = s / n; return Math.sqrt(s2 / n - m * m); }""")
    h.check(world_top < top_frame * 0.5, f"renderWorld paints no title: the title's rows are calm (σ {world_top:.1f})")

    # a frame that pops in: the inner picture waits until the phone has landed (blocks.js timing), then fades in
    pop = src.replace("label: 'three levels down', at: 0 }", "label: 'three levels down', at: 1 }")
    a = h.open(h.scene(pop, "droste_pop"))
    b = h.open(h.scene(pop.replace("        droste: { frame: 'figure', depth: 3, rot: 9 },\n", ""), "droste_pop_none"))
    h.check(all(a.hash(t) == b.hash(t) for t in (0.5, 1.2, 1.7)), "while the phone pops in (1.0–1.85 s) the droste waits: the frames are the plain world's")
    h.check(all(a.hash(t) != b.hash(t) for t in (2.0, 3.0)), "once it has landed, the screen holds the video")
    a.strip([0.5, 1.2, 1.9, 2.3], h.out("pop.png"))
