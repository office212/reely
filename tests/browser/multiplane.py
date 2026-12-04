"""The multiplane camera on real pixels (modules/multiplane.js).

· A scene with no planes and no lens — and one that writes `planes: []` and `lens: { aperture: 0 }` — is byte-identical
  to the same scene without the keys, with and without a camera move: the module stays out of the paint.
· tests/multiplane.scene.js (flat): the rack focus goes from the leaves (2.6) to the cabin (1); the cabin is soft at the
  start and sharp at the end, the near plane the other way round; the cabin's label is sharp at every focus. The frame
  is the same whichever frame was drawn before it (a plane's cached blur is keyed on everything it depends on).
· A label on a far plane (depth 0.4) under a push-in: the layout QA sees it where it lands — the plane's matrix times
  where it was written — and it stays sharp while its plane is blurred.
· tests/multiplane_papercut.scene.js: the rack written as camera keys racks the same focus; a paper style is not
  blurred (the cabin is as sharp at the start as at the end) and its planes cast shadows.
· tests/multiplane_loop.scene.js: frame(D) is frame(0) and tools/loopqa.py's measurement passes.
· A track shown on a plane (planes: [{ track: 'moon', depth }]): the plane paints it in its scene and the track's own layer
  leaves it out there (one mark, not two); in a scene without the plane the track is in its own layer as before.
"""
import numpy as np

PROBE = r"""//@title Multiplane Probe
//@bg #ffffff
//@ui #000000
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4, 4
//@texture static
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'Far and *near*', camera: 'push-in', transition: { intro: false },
        KEYS1
        block: { type: 'figure', object: 'tree', label: 'an oak', at: 0 } },
      { bg: 'soft', title: 'Still', transition: { type: 'cut' }, KEYS2
        block: { type: 'figure', object: 'sun', label: 'a sun', at: 0 } },
    ],
  });
})();
"""

LABEL = r"""//@title Far Label
//@bg #ffffff
//@ui #000000
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 5
//@texture static
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: '', camera: { move: 'push-in', amount: 0.3 }, transition: { intro: false },
        lens: { focus: 'figure', aperture: APERTURE },
        planes: [{ id: 'sign', depth: 0.4, draw(ctx, S) {
          ctx.fillStyle = '#2f6f4f'; ctx.fillRect(200, 760, 680, 300); S.mark('figure', 200, 760, 680, 300);
          S.text(ctx, 'far away', 540, 1180, { size: 64, align: 'center', color: '#101820' });
        } }],
        block: { type: 'figure', object: 'sun', size: 200, at: 0, box: { x: 760, y: 560, w: 200, h: 200 } } },
    ],
  });
})();
"""

TRACK = r"""//@title Track Plane
//@bg #ffffff
//@ui #000000
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4, 4
//@texture static
(function () {
  'use strict';
  Reel.video({
    tracks: [{ id: 'moon', object: 'moon', size: 200, keys: { x: [[0, 300], [8, 800]], y: 700 } }],
    scenes: [
      { bg: 'day', title: 'Moon far', camera: { move: 'push-in', amount: 0.3 }, transition: { intro: false },
        lens: { aperture: 0.8 }, PLANES
        block: { type: 'figure', object: 'tree', label: 'an oak', at: 0 } },
      { bg: 'day', title: 'Moon near', camera: { move: 'push-in', amount: 0.3 }, transition: { type: 'cut' },
        block: { type: 'figure', object: 'tree', label: 'an oak', at: 0 } },
    ],
  });
})();
"""


def sharp(px, box):
    """The sharpness of a region: the 99th percentile of its horizontal + vertical luma gradient."""
    x, y, w, h = (int(round(v)) for v in box)
    a = px[max(0, y):y + h, max(0, x):x + w, :3].astype(np.float32).mean(-1)
    g = np.abs(np.diff(a, axis=1))[:-1, :] + np.abs(np.diff(a, axis=0))[:, :-1]
    return float(np.percentile(g, 99))


def run(h):
    # ── no planes, no lens: byte-identical ──
    plain = h.open(h.scene(PROBE.replace("KEYS1", "").replace("KEYS2", ""), "mp_plain"))
    empty = h.open(h.scene(PROBE.replace("KEYS1", "planes: [], lens: { aperture: 0 },").replace("KEYS2", "planes: [], lens: false,"), "mp_empty"))
    for t in (0.0, 1.3, 3.1, "2:0.6", "2:3.0"):
        h.equal(empty.hash(t), plain.hash(t), f"no planes and no lens: byte-identical at {t}")
    lens = h.open(h.scene(PROBE.replace("KEYS1", "lens: { aperture: 0.8 },").replace("KEYS2", ""), "mp_lens"))
    h.check(lens.hash(1.3) != plain.hash(1.3), "…and a lens is not")
    h.equal(lens.hash("2:0.6"), plain.hash("2:0.6"), "a lens on scene 1 leaves scene 2 alone")

    # ── the forest: the rack focus, on pixels ──
    p = h.open("tests/multiplane.scene.js")
    f = {t: p.eval("t => Reel.multiplane.focus(0, t)", t) for t in (0.5, 2.8, 4.5)}
    h.near(f[0.5], 2.6, 1e-9, "focus on the leaves at 0.5 s")
    h.check(1 < f[2.8] < 2.6, f"racking at 2.8 s ({f[2.8]:.3f})")
    h.near(f[4.5], 1.0, 1e-9, "focus on the cabin at 4.5 s")
    fig = lambda t: next(it for it in p.layout(t)["items"] if it["kind"] == "figure" and it.get("block") is not None or it["kind"] == "figure" and "plane" not in it)
    early, late = p.pixels(0.5), p.pixels(4.5)
    cab0, cab1 = fig(0.5), fig(4.5)
    s0, s1 = sharp(early, (cab0["x"], cab0["y"], cab0["w"], cab0["h"])), sharp(late, (cab1["x"], cab1["y"], cab1["w"], cab1["h"]))
    h.check(s1 > 2.5 * s0, f"the cabin comes sharp: its edges {s0:.1f} → {s1:.1f}")
    corner = (0, 1560, 260, 320)  # the leaves at the lens, bottom left
    n0, n1 = sharp(early, corner), sharp(late, corner)
    h.check(n0 > 2 * n1, f"the leaves at the lens go soft: their edges {n0:.1f} → {n1:.1f}")
    labels = [it for it in p.layout(0.5)["items"] if it["kind"] == "text" and "cabin" in it.get("text", "")]
    h.equal(len(labels), 1, "the cabin's label is one text item")
    if labels:
        lb = labels[0]
        box = (lb["x"], lb["y"], lb["w"], lb["h"])
        l0, l1 = sharp(early, box), sharp(late, box)
        h.check(l0 > 0.8 * l1 and l0 > 40, f"the label is sharp with the cabin soft behind it ({l0:.1f} against {l1:.1f} in focus)")
    # bokeh: the fireflies open into discs once the leaves are out of focus
    h.check(p.eval("() => Reel.multiplane.radius(2.6, Reel.multiplane.focus(0, 4.5), 0.6)") > 20, "the leaves are 20+ px out of focus at 4.5 s")
    # the same frame whatever was drawn before it
    a = p.hash(2.8)
    p.hash(4.5)
    p.hash("2:1.0")
    h.equal(p.hash(2.8), a, "a frame does not depend on the frame drawn before it")
    h.equal(p.hash(2.8), a, "…nor on itself drawn before it (a cache hit)")
    h.check(not p.errors, f"no console errors: {p.errors}")
    p.strip([0.5, 2.0, 2.8, 3.6, 4.5, "2:1.5"], h.out("flat_rack.png"))

    # ── a label on a far plane: where it lands, and sharp ──
    for ap in ("0", "0.9"):
        q = h.open(h.scene(LABEL.replace("APERTURE", ap), f"mp_label_{ap.replace('.', '')}"))
        at0 = [it for it in q.layout(0.0)["items"] if it["kind"] == "text" and it.get("text") == "far away"]
        h.equal(len(at0), 1, f"aperture {ap}: the far label is one text item")
        if not at0:
            continue
        b0 = at0[0]
        for t in (2.5, 4.0):
            it = next(x for x in q.layout(t)["items"] if x["kind"] == "text" and x.get("text") == "far away")
            m = q.eval("t => Reel.multiplane.matrix(Reel.camera.at(t), 0.4)", t)
            m0 = q.eval("() => Reel.multiplane.matrix(Reel.camera.at(0), 0.4)")
            # back to where it was written (at 0 s), then through the plane's matrix now
            inv = lambda X, Y: ((X - m0[4]) / m0[0], (Y - m0[5]) / m0[3])
            ax, ay = inv(b0["x"], b0["y"])
            want = (m[0] * ax + m[4], m[3] * ay + m[5], b0["w"] * m[0] / m0[0], b0["h"] * m[3] / m0[3])
            got = (it["x"], it["y"], it["w"], it["h"])
            h.check(all(abs(g - w) < 1.0 for g, w in zip(got, want)), f"aperture {ap}, {t} s: the QA sees the far label where it lands — {tuple(round(v, 1) for v in got)} vs {tuple(round(v, 1) for v in want)}")
            h.check(abs(m[0] - q.eval("t => Reel.camera.at(t).zoom", t) ** 0.4) < 1e-9, f"…zoom^0.4 at {t} s")
        if ap == "0.9":
            sharp_q = sharp(q.pixels(4.0), (it["x"], it["y"], it["w"], it["h"]))
            board = sharp(q.pixels(4.0), (it["x"] - 40, it["y"] - 330, it["w"] + 80, 40))
            h.check(sharp_q > 60, f"the far label stays sharp on its blurred plane ({sharp_q:.1f})")
            h.check(board < sharp_q / 3, f"…while the board it is written under is blurred (its edge {board:.1f})")
            q.save(4.0, h.out("far_label.png"))

    # ── papercut: the rack as camera keys; paper is layered, not lensed ──
    pc = h.open("tests/multiplane_papercut.scene.js")
    h.near(pc.eval("() => Reel.multiplane.focus(0, 0.5)"), 2.6, 1e-9, "papercut: the camera's keys focus on the leaves at 0.5 s")
    h.near(pc.eval("() => Reel.multiplane.focus(0, 4.5)"), 1.0, 1e-9, "…and on the cabin at 4.5 s")
    e0, e1 = pc.pixels(0.5), pc.pixels(4.5)
    c0 = next(it for it in pc.layout(0.5)["items"] if it["kind"] == "figure" and "plane" not in it)
    c1 = next(it for it in pc.layout(4.5)["items"] if it["kind"] == "figure" and "plane" not in it)
    t0, t1 = sharp(e0, (c0["x"], c0["y"], c0["w"], c0["h"])), sharp(e1, (c1["x"], c1["y"], c1["w"], c1["h"]))
    h.check(t0 > 0.6 * t1, f"papercut: the cabin is not blurred out of focus — the paper keeps its edges ({t0:.1f} against {t1:.1f})")
    h.check(sharp(e1, corner) > 0.6 * sharp(e0, corner), "papercut: nor are the leaves")
    h.check(pc.hash(0.5) != pc.hash(4.5), "the planes move")
    h.check(not pc.errors, f"no console errors: {pc.errors}")
    pc.strip([0.5, 2.8, 4.5], h.out("papercut.png"))

    # ── the loop closes ──
    from tools import loopqa
    lp = h.open("tests/multiplane_loop.scene.js")
    h.equal(lp.hash(lp.duration), lp.hash(0.0), "frame(D) is frame(0)")
    rep = loopqa.measure(lp, {}, pairs=12, out=h.out(""))
    h.check(rep["ok"], f"loopqa passes on the multiplane loop: {rep['errors']}")
    lp.strip([0.0, 2.0, 4.0, 6.0, lp.duration - 1 / 24], h.out("loop.png"))

    # ── a track on a plane ──
    tp = h.open(h.scene(TRACK.replace("PLANES", "planes: [{ depth: 0.3, track: 'moon' }],"), "mp_track"))
    tn = h.open(h.scene(TRACK.replace("PLANES", ""), "mp_track_none"))
    h.check(tp.eval("() => Reel.multiplane.claimed('moon', 0)") and not tp.eval("() => Reel.multiplane.claimed('moon', 1)"), "the plane claims the track in scene 1 only")
    for t in (1.0, 3.5, "2:1.0"):
        moons = [it for it in tp.layout(t)["items"] if it.get("track") == "moon"]
        h.equal(len(moons), 1, f"one moon at {t} (the plane's, not the layer's as well)")
    a = next(it for it in tp.layout(3.5)["items"] if it.get("track") == "moon")
    b = next(it for it in tn.layout(3.5)["items"] if it.get("track") == "moon")
    h.check(a["w"] < b["w"] - 20, f"on the far plane the moon zooms less than on its own layer at depth 1 ({a['w']:.0f} against {b['w']:.0f} px)")
    h.equal(tp.hash("2:1.0"), tn.hash("2:1.0"), "scene 2 (no plane): the track paints as before, byte for byte")
    h.check(not tp.errors, f"no console errors: {tp.errors}")
