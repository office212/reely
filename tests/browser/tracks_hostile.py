"""
Tracks (modules/tracks.js) where they are easiest to break — a fixture generated here:

  camera       a stand-in camera (a world hook that zooms 1.25× about the centre and pans 40 px/s, the content only):
               depth 0 stays put on the frame, depth 1 moves with the content, depth 2 twice as much (zoom², 2 × the
               pan), an under track at depth 0.5 half — measured on the QA marks and on the pixels
  hold         a push into a 1.6 s scene, under that camera: the held over tracks are drawn after the composite with the
               camera of the scene that owns the frame, where its own render would have put them
  sprites      playing every frame makes one sprite per object, ink and size seen — none per frame of a cut
  actor        a scene with the style's character: the tracks still draw, the QA still sees them
  short        a 1.6 s scene between two cuts: the tracks stay continuous through both
  mark         a hud track that flies to the figure of scene 3 lands on it, to the pixel, at the moment it was measured
  graph        a graph block on a track: its bars grow by the track's clock, its labels report to the QA as the track's
  sfx          a track's sound effect joins the director's automatic score when the video has no sfx list, and the
               list when it has one (and the director's then stays off, as without tracks)
  validation   a broken track fails `reely build` with every problem named by its track
  styles       the main fixture in two more styles (noir's iris, pixel's blocks): the sun stays on its path at every cut
"""
import base64

import numpy as np

FPS = 30
DT = 1 / FPS
THR = 24

FIXTURE = r"""//@title Tracks Hostile
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 1.6, 3
(function () {
  'use strict';
  // a stand-in camera: the content zooms 1.25x about the centre and pans right 40 px a second (scene time)
  Reel.extend({ id: 'test-cam', order: 20, world(ctx, S, local, draw) {
    draw.background();
    ctx.translate(540 + 40 * local, 960); ctx.scale(1.25, 1.25); ctx.translate(-540, -960);
    draw.content();
    draw.decorate();
  } });
  Reel.transitions.push = function (ctx, B, env) { const old = env.snapshot(), y = -env.H * env.k;
    ctx.drawImage(old, 0, y, env.W, env.H); ctx.drawImage(B, 0, y + env.H, env.W, env.H); };
  Reel.transitions.push.moves = true;
  Reel.video({
    scenes: [
      { bg: 'day', title: 'Hostile *one*', actor: { pose: 'idle', x: 220, y: 1390, scale: 0.6 }, block: { type: 'figure', object: 'cloud', label: 'a cloud', at: 0.3 } },
      { bg: 'night', title: 'Short', transition: { type: 'push', duration: 0.6 }, block: { type: 'figure', object: 'globe', label: 'a globe', at: 0.2 } },
      { bg: 'cool', title: 'Three', block: { type: 'figure', object: 'drop', label: 'a drop', slot: 'left', at: 0.3 } },
    ],
    /*SFX*/
    tracks: [
      { id: 'd0', object: 'star', size: 60, depth: 0, keys: { x: 300, y: 640 }, enter: 'none' },
      { id: 'd1', object: 'star', size: 60, keys: { x: 540, y: 640 }, enter: 'none' },
      { id: 'd2', object: 'star', size: 60, depth: 2, keys: { x: 700, y: 640 }, enter: 'none' },
      { id: 'u', layer: 'under', object: 'snowflake', size: 90, depth: 0.5, keys: { x: 400, y: 800 }, enter: 'none' },
      { id: 'fly', layer: 'hud', object: 'heart', size: 70, enter: 'none',
        keys: { x: [['1:0.5', 860], ['3:1', { at: 'figure', scene: 3, when: 1 }]], y: [['1:0.5', 1200], ['3:1', { at: 'figure', scene: 3, when: 1 }]] } },
      { id: 'land', object: 'star', size: 50, enter: 'none', keys: { x: { at: 'figure', scene: 3, when: 1 }, y: { at: 'figure', scene: 3, when: 1 } } },
      { id: 'g', from: '2:0', block: { type: 'graph', data: [{ label: 'a', value: 2 }, { label: 'b', value: 5 }], at: 0.2, box: { x: 600, y: 860, w: 340, h: 420 } } },
      { id: 'tick', layer: 'hud', from: 2.5, to: 6, text: 'tick', size: 48, textStyle: { plate: true }, keys: { x: 540, y: 1420 }, sfx: [{ at: 'enter', fx: 'pop', gain: 0.8 }, { at: 5, fx: 'chime' }] },
    ],
  });
})();
"""



REACH = 160  # a track is looked for this far around where it should be (a window of the frame, not all of it: speed)
REGION_JS = """([t, x, y, w, h]) => { window.seek(t); const d = document.getElementById('rl-stage').getContext('2d').getImageData(x, y, w, h).data;
  let s = ''; for (let k = 0; k < d.length; k += 0x8000) s += String.fromCharCode.apply(null, d.subarray(k, k + 0x8000)); return btoa(s); }"""


def pair(p, t, tid, cx, cy, others=()):
    """The window around (cx, cy) at t with the track and without it (`others` left out of both) → (a, b, x0, y0)."""
    w = 2 * REACH
    x0, y0 = int(min(max(0, cx - REACH), p.width - w)), int(min(max(0, cy - REACH), p.height - w))

    def grab():
        raw = p.eval(REGION_JS, [t, x0, y0, w, w])
        return np.frombuffer(base64.b64decode(raw), dtype=np.uint8).reshape(w, w, 4)[..., :3].astype(np.int16)

    p.eval("ids => { Reel.tracks.hide(null); for (const x of ids) Reel.tracks.hide(x); }", list(others))
    a = grab()
    p.eval("id => Reel.tracks.hide(id)", tid)
    b = grab()
    p.eval("Reel.tracks.hide(null)")
    return a, b, x0, y0


def body(p, t, tid, cx, cy, others=()):
    """The centre of a track's own pixels at t, looked for around (cx, cy): what changes when it is left out, and of
    that only its commonest colour (the fill — a style's drop shadow shows on some grounds and not on others)
    → (x, y, n) or None."""
    a, b, x0, y0 = pair(p, t, tid, cx, cy, others)
    m = np.abs(a - b).max(axis=2) > THR
    if not m.any():
        return None
    vals, counts = np.unique(a[m] // 8, axis=0, return_counts=True)
    fill = vals[counts.argmax()] * 8 + 4
    m &= np.abs(a - fill).max(axis=2) < 48
    ys, xs = np.nonzero(m)
    return (float(xs.mean()) + x0, float(ys.mean()) + y0, int(len(xs))) if len(xs) else None


def run(h):
    p = h.open(h.scene(FIXTURE.replace("/*SFX*/", ""), "tracks_hostile"))
    starts = p.starts[:-1]
    h.equal(len(starts), 3, "three scenes")

    def marks(t):
        out = {}
        for it in p.layout(t)["items"]:
            if it.get("track") and it["kind"] == "figure":
                out.setdefault(it["track"], []).append(it)
        return out

    def centre(it):
        return (it["x"] + it["w"] / 2, it["y"] + it["h"] / 2)

    def expect(x, y, d, dx, z=1.25):
        """where the camera puts world point (x, y) for a track of depth d (the module's parallax)"""
        zd = z ** d
        return (540 + d * dx + zd * (x - 540), 960 + zd * (y - 960)), 60 * zd

    def pix(t, tid, cx, cy):
        return body(p, t, tid, cx, cy)

    # ── the camera: depth 0, 1, 2 (QA marks and pixels) and an under track at 0.5 ──
    for t, i in ((1.5, 0), (starts[2] + 1.2, 2)):
        dx = 40 * (t - starts[i])
        M = marks(t)
        for tid, x, y, d in (("d0", 300, 640, 0), ("d1", 540, 640, 1), ("d2", 700, 640, 2), ("u", 400, 800, 0.5)):
            (ex, ey), size = expect(x, y, d, dx)
            if tid == "u":
                size *= 1.5
            its = M.get(tid, [])
            if h.check(len(its) == 1, f"t={t:.2f}: the {tid} track reports {len(its)} figure marks — expected one"):
                cx, cy = centre(its[0])
                h.check(abs(cx - ex) < 0.6 and abs(cy - ey) < 0.6 and abs(its[0]["w"] - size) < 0.6, f"t={t:.2f}: the depth-{d} track {tid} is marked at ({cx:.1f}, {cy:.1f}) × {its[0]['w']:.1f}; the camera puts it at ({ex:.1f}, {ey:.1f}) × {size:.1f}")
        for tid, x, y, d in (("d0", 300, 640, 0), ("d2", 700, 640, 2)):
            (ex, ey), _ = expect(x, y, d, dx)
            c = pix(t, tid, ex, ey)
            h.check(c is not None and abs(c[0] - ex) < 3 and abs(c[1] - ey) < 3, f"t={t:.2f}: the depth-{d} star {tid} is painted at {c and tuple(round(v, 1) for v in c)}, the camera puts it at ({ex:.1f}, {ey:.1f})")
    p.save(1.5, h.out("camera.png"))

    # ── the push into the short scene: held tracks drawn in post with the owner's camera ──
    c1 = starts[1]
    for t in (c1 + DT, c1 + 0.3, c1 + 0.6 - DT):
        dx = 40 * (t - c1)
        M = marks(t)
        for tid, x, y, d in (("d0", 300, 640, 0), ("d1", 540, 640, 1), ("d2", 700, 640, 2)):
            (ex, ey), size = expect(x, y, d, dx)
            its = M.get(tid, [])
            if h.check(len(its) == 1, f"mid-push t={t:.3f}: the {tid} track reports {len(its)} figure marks — expected one"):
                cx, cy = centre(its[0])
                h.check(abs(cx - ex) < 0.6 and abs(cy - ey) < 0.6, f"mid-push t={t:.3f}: the held {tid} track is marked at ({cx:.1f}, {cy:.1f}); scene 2's camera puts it at ({ex:.1f}, {ey:.1f})")
        (ex, ey), _ = expect(540, 640, 1, dx)
        c = pix(t, "d1", ex, ey)
        h.check(c is not None and abs(c[0] - ex) < 3 and abs(c[1] - ey) < 3, f"mid-push t={t:.3f}: the held d1 star is painted at {c and tuple(round(v, 1) for v in c)}, scene 2's camera puts it at ({ex:.1f}, {ey:.1f})")
    p.strip([c1 - DT, c1 + DT, c1 + 0.3, c1 + 0.6 - DT, c1 + 0.6 + DT], h.out("push_camera.png"))

    # ── the actor's scene: tracks drawn, QA marks present, the actor reported too ──
    L = p.layout(1.5)["items"]
    h.check(any(it["kind"] == "actor" for it in L), "scene 1 has its actor in the layout")

    # ── through the short scene: the heart (hud) moves continuously across both cuts ──
    for c in (starts[1], starts[2]):
        prev = None
        for t in (c - DT, c, c + DT):
            s = p.eval("t => Reel.tracks.state('fly', t)", t)
            it = marks(t).get("fly", [None])[0]
            if h.check(it is not None, f"t={t:.3f}: the fly track is marked"):
                cx, cy = centre(it)
                h.check(abs(cx - s["x"]) < 0.6 and abs(cy - s["y"]) < 0.6, f"t={t:.3f}: the fly track is marked at ({cx:.1f}, {cy:.1f}), its state says ({s['x']:.1f}, {s['y']:.1f})")
                if prev:
                    h.check(np.hypot(cx - prev[0], cy - prev[1]) < 40, f"t={t:.3f}: the fly track jumps {np.hypot(cx - prev[0], cy - prev[1]):.1f} px in a frame")
                prev = (cx, cy)

    # ── the mark: the heart lands on scene 3's figure at 1 s into it ──
    T = starts[2] + 1
    fig = [it for it in p.layout(T)["items"] if it["kind"] == "figure" and not it.get("track") and it.get("block") == "figure"]
    s = p.eval("t => Reel.tracks.state('fly', t)", T)
    if h.check(len(fig) == 1, f"scene 3 at 1 s has one figure block's figure: {fig}"):
        fx, fy = centre(fig[0])
        h.check(abs(s["x"] - fx) < 0.01 and abs(s["y"] - fy) < 0.01, f"the fly track lands at ({s['x']:.2f}, {s['y']:.2f}); scene 3's figure (under its camera) is at ({fx:.2f}, {fy:.2f})")
    # a world track on the same mark takes it from the scene's own layout: the camera moves both alike
    land = marks(T).get("land", [None])[0]
    if h.check(land is not None and len(fig) == 1, "the land track is marked"):
        lx, ly = centre(land)
        h.check(abs(lx - fx) < 0.01 and abs(ly - fy) < 0.01, f"the world track on scene 3's figure is at ({lx:.2f}, {ly:.2f}) under the camera; the figure at ({fx:.2f}, {fy:.2f})")
    p.save(T, h.out("mark.png"))

    # ── the graph block on a track: QA sees its labels as the track's; its bars grow by the track's clock ──
    gl = [it for it in p.layout(starts[1] + 1.5)["items"] if it.get("track") == "g"]
    h.check(any(it["kind"] == "block" for it in gl) and sum(1 for it in gl if it.get("text")) >= 2, f"the graph track reports its box and its labels: {[(it['kind'], it.get('text')) for it in gl]}")
    h.check(all(it.get("block", "").startswith("track 'g'") for it in gl), f"the graph track's QA items are named for it: {sorted(set(it.get('block') for it in gl))}")
    g0, g1 = p.hash(starts[1] + 0.25), p.hash(starts[1] + 1.4)
    h.check(g0 != g1, "the graph grows")

    # ── sfx: joins the automatic score (no sfx list) ──
    ev = p.eval("Reel.audio.session.events.filter(e => e.type === 'fx').map(e => [Math.round(e.t * 1000) / 1000, e.fx])")
    auto = p.eval("Reel.audio.session.events.filter(e => e.type === 'fx').length")
    h.check([2.5, "pop"] in ev and [5, "chime"] in ev, f"the tracks' sounds are in the score: {ev}")
    h.check(auto > 2 + 3, f"…beside the director's automatic sounds ({auto} effects in all)")
    q = h.open(h.scene(FIXTURE.replace("/*SFX*/", "sfx: [{ at: '1:@start+1', fx: 'whoosh' }],"), "tracks_hostile_sfx"))
    ev2 = q.eval("Reel.audio.session.events.filter(e => e.type === 'fx').map(e => [Math.round(e.t * 1000) / 1000, e.fx])")
    h.check([2.5, "pop"] in ev2 and [5, "chime"] in ev2 and [1, "whoosh"] in ev2, f"with an sfx list the tracks' sounds join it: {ev2}")
    # the director's suggestions stay off with a list, exactly as without tracks: the style's cut / title sounds + the list
    no_tracks = FIXTURE.replace("/*SFX*/", "sfx: [{ at: '1:@start+1', fx: 'whoosh' }],")
    no_tracks = no_tracks[: no_tracks.index("    tracks: [")] + "  });\n})();\n"
    r = h.open(h.scene(no_tracks, "tracks_hostile_none"))
    ev3 = r.eval("Reel.audio.session.events.filter(e => e.type === 'fx').map(e => [Math.round(e.t * 1000) / 1000, e.fx])")
    h.equal(sorted(map(tuple, ev2)), sorted(map(tuple, ev3 + [[2.5, "pop"], [5, "chime"]])), "with an sfx list: the same score as without tracks, plus the tracks' two sounds")

    # ── no canvas per frame: playing every frame makes a sprite per object, ink and size seen — not one per frame of a
    # cut whose ink is a mix (the hud heart and the held stars of the push paint live while the ink moves) ──
    n, keys = p.eval("""() => { const keys = new Set(), sp = Reel.sprite;
      Reel.sprite = function (key) { if (String(key).startsWith('track:')) keys.add(key); return sp.apply(this, arguments); };
      try { const n = Math.round(player.duration * 30); for (let k = 0; k < n; k++) window.seek(k / 30); return [n, Array.from(keys)]; }
      finally { Reel.sprite = sp; } }""")
    h.check(len(keys) <= 12, f"playing all {n} frames made {len(keys)} track sprites — expected 12 at most (6 objects × 2 inks): {keys[:16]}")

    # ── determinism with a camera, a hold and a mark ──
    probe = [1.5, c1 + 0.3, starts[2] + 1, starts[2] + 0.2]
    first = [p.hash(t) for t in probe]
    h.equal([p.hash(t) for t in reversed(probe)][::-1], first, "the same frames, sought in the other order")
    q2 = h.open(p.html)
    h.equal([q2.hash(t) for t in probe], first, "the same frames in a new page")

    # ── validation: every broken track named, the build refuses ──
    bad = FIXTURE.replace("/*SFX*/", "").replace("{ id: 'd1', object: 'star',", "{ id: 'd1', object: 'starr', text: 'x',").replace("layer: 'under'", "layer: 'below'").replace("id: 'tick', layer: 'hud', from: 2.5, to: 6", "id: 'tick', layer: 'hud', from: 6, to: 2.5")
    lines = h.problems(h.scene(bad, "tracks_hostile_bad"))
    joined = "\n".join(lines)
    for want in ("track 'd1'", "`object` and `text`", "track 'u'", "below", "track 'tick'", "before it starts"):
        h.check(want in joined, f"the build names {want!r}: {joined[:600]}")

    # ── two more styles: the sun on its path at every cut, in both pictures of a mask, held out of a push ──
    # (pixel identity of the two pictures is proven in flat by tracks.py; a style may outline an object in its ink —
    # pixel does — which shows on a light ground and not on a dark one, so here the sun's box is measured, loosely)
    ASIDE = """([T, i, local, outLocal]) => {
      window.seek(T);
      const shot = (n, at, hide) => { Reel.tracks.hide(null); Reel.tracks.hide('trail'); if (hide) Reel.tracks.hide('dot');
        const b = Reel.internals.buffer('tracks-test', true);
        Reel.qa.mute = true; Reel.internals.renderScene(b, n, at); Reel.qa.mute = false;
        const d = b.getImageData(0, 0, b.canvas.width, b.canvas.height).data; let s = '';
        for (let k = 0; k < d.length; k += 0x8000) s += String.fromCharCode.apply(null, d.subarray(k, k + 0x8000));
        return btoa(s); };
      const out = [shot(i - 1, outLocal, false), shot(i - 1, outLocal, true), shot(i, local, false), shot(i, local, true)];
      Reel.tracks.hide(null);
      return out; }"""

    def box(m, x0=0, y0=0):
        ys, xs = np.nonzero(m)
        return ((xs.min() + xs.max()) / 2 + x0, (ys.min() + ys.max()) / 2 + y0, len(xs)) if len(xs) > 200 else None

    def without(s_, t, sd):
        """the box of what the sun changes at t, looked for around its path"""
        a, b, x0, y0 = pair(s_, t, "dot", sd["x"], sd["y"], ["trail"])
        return box(np.abs(a - b).max(axis=2) > THR, x0, y0)

    def near(b, sd, tol=10):
        return b is not None and abs(b[0] - sd["x"]) < tol and abs(b[1] - sd["y"]) < tol

    for style in ("noir", "pixel"):
        s_ = h.open("tests/tracks_across.scene.js", style=style)
        st, W_, H_ = s_.starts[:-1], s_.width, s_.height
        sun = lambda t: s_.eval("t => Reel.tracks.state('dot', t)", t)  # noqa: E731
        for i in (1, 2, 3):
            kind, dur, moving = s_.eval("i => { const c = Reel.internals.transitionFor(i); return [c.type, c.duration, Reel.tracks.moves(c)]; }", i)
            # every sampled frame: the QA mark of the sun is on its path, once, and so are its pixels
            for t in (st[i] - DT, st[i], st[i] + DT, st[i] + dur / 2, st[i] + dur + DT):
                its = [it for it in s_.layout(t)["items"] if it.get("track") == "dot"]
                sd = sun(t)
                h.check(len(its) == 1 and abs(its[0]["x"] + its[0]["w"] / 2 - sd["x"]) < 1 and abs(its[0]["y"] + its[0]["h"] / 2 - sd["y"]) < 1, f"{style}: at t={t:.3f} the sun's QA marks {its} — expected one, centred on ({sd['x']:.1f}, {sd['y']:.1f})")
                b = without(s_, t, sd)
                h.check(near(b, sd), f"{style}: at t={t:.3f} (cut into scene {i + 1}, {kind}) the sun's pixels are boxed around {b and (round(b[0], 1), round(b[1], 1))}, its path at ({sd['x']:.1f}, {sd['y']:.1f})")
            # mid-cut: a mask has the sun in both pictures; a push in neither (it is drawn once on top: above)
            local = dur / 2
            r = s_.eval(ASIDE, [st[i] + local, i, local, st[i] - st[i - 1] + local])
            old, old_, new, new_ = (np.frombuffer(base64.b64decode(v), dtype=np.uint8).reshape(H_, W_, 4)[..., :3].astype(np.int16) for v in r)
            mo, mn = np.abs(old - old_).max(axis=2) > THR, np.abs(new - new_).max(axis=2) > THR
            sd = sun(st[i] + local)
            if moving:
                h.check(mo.sum() == 0 and mn.sum() == 0, f"{style}: mid-{kind} (it moves the pictures) the sun should be held out of both: {mo.sum()} and {mn.sum()} px of it there")
            else:
                h.check(near(box(mo), sd) and near(box(mn), sd), f"{style}: mid-{kind} the sun should be on its path ({sd['x']:.1f}, {sd['y']:.1f}) in both pictures: {box(mo)} and {box(mn)}")
        s_.strip([st[3] - DT, st[3] + 0.4, st[2] + 0.45], h.out(f"style_{style}.png"))
