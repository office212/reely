"""
push and slide (engine.js TRAVEL) on real pixels — tests/transition_push.scene.js:

  move       mid-push the incoming picture is the incoming scene's own frame, shifted by span × (1 − k) to the whole
             pixel; the outgoing picture is its own frame shifted the other way (k: the cut's eased progress)
  slide      the outgoing picture holds still above the arriving sheet's edge (outside its shadow)
  qa         the incoming scene's labels are reported where the move put them, marked `carried`; the reveal mask says
             what of each label shows (0 on the cut's first frame: Wave 0's rule — not judged for contrast)
  captions   the incoming scene's first caption, which starts inside the cut, travels with the incoming picture
  track      the over track is held out of both pictures and drawn once: hiding it changes pixels only around
             Reel.tracks.state(), not where the pushed pictures would have carried it
  framed     in blueprint (a sheet with a border) the border stays put through the push: the outer ring of the frame mid-cut
             equals a crossfade of the two scenes' rings, never a moved picture
  sfx        the push and the slide each add a whoosh at their cut to the director's automatic score, beside the style's own
"""
import numpy as np

SCENE = "tests/transition_push.scene.js"


def ease(p, i, x):
    """The cut into scene i's eased progress at x (its ease is the style's unless the scene names one: flat's ioQuart)."""
    return p.eval("([i, x]) => Reel.E(Reel.internals.transitionFor(i).ease)(x)", [i, x])


def run(h):
    p = h.open(SCENE)
    s2 = p.starts[1]
    k = ease(p, 1, 0.4 / 0.8)
    span = 1080
    ix = round(span * (1 - k))
    # ── move: the incoming scene's own frame, shifted ──
    own = p.eval("""t => { const c = Reel.internals.buffer('test:own', true); Reel.qa.mute = true;
      Reel.internals.renderScene(c, 1, t); Reel.qa.mute = false; return null; }""", 0.4)
    mid = p.pixels(s2 + 0.4)[..., :3].astype(int)
    ref = p.eval("""() => { const c = Reel.internals.buffer('test:own'); const d = c.getImageData(0, 0, c.canvas.width, c.canvas.height).data;
      let s = ''; const b = new Uint8Array(d.buffer); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }""")
    import base64
    ref = np.frombuffer(base64.b64decode(ref), dtype=np.uint8).reshape(1920, 1080, 4)[..., :3].astype(int)
    # columns of the incoming picture on the frame (away from the over track's column and the captions' rows)
    rows = slice(300, 600)
    got, want = mid[rows, ix + 20 : ix + 120], ref[rows, 20:120]
    h.check(np.abs(got - want).mean() < 3, f"push: the incoming picture is its own frame shifted by {ix} px (mean difference {np.abs(got - want).mean():.1f})")
    h.check(np.abs(mid[rows, ix + 20 : ix + 120] - ref[rows, 30:130]).mean() > np.abs(got - want).mean(), "push: …and not by any other offset")
    # ── qa: carried, and shifted ──
    rest = p.layout("2:1.5")
    L = p.layout(s2 + 0.4)
    lab = lambda L_: next((it for it in L_["items"] if it.get("text") == "scene two"), None)
    a, b = lab(rest), lab(L)
    if h.check(a and b, "the label 'scene two' is reported at rest and mid-push"):
        h.near(b["x"] - a["x"], ix, 1.5, "push: the label is judged where the move put it (x offset)")
        h.check(b.get("carried"), "push: the moved label is marked carried")
    first = p.layout(s2)
    h.check(first.get("cut") == 0, f"the cut's first frame has cut 0 (got {first.get('cut')})")
    rev = p.eval("""t => { player.layout(t); const R = Reel.internals.revealed(); return R ? (R === 'none' ? 'none' : 'canvas') : null; }""", s2 + 0.4)
    h.equal(rev, "canvas", "push: the QA gets a reveal mask mid-cut")
    # ── captions: the incoming scene's first words ride the incoming picture ──
    cap = lambda L_: next((it for it in L_["items"] if it["kind"] == "caption"), None)
    c0, c1 = cap(p.layout(s2 + 0.85)), cap(p.layout(s2 + 0.15))
    if h.check(c0 and c1 and c0.get("text") == c1.get("text"), "the same caption is on screen inside the cut and after it"):
        k1 = ease(p, 1, 0.15 / 0.8)
        h.near((c1["x"] + c1["w"] / 2) - (c0["x"] + c0["w"] / 2), round(span * (1 - k1)), 2, "push: the incoming caption travels with its picture")
        h.check(c1.get("carried") and not c0.get("carried"), "push: the travelling caption is marked carried, the one at rest is not")
    # ── track: held, drawn once ──
    T = s2 + 0.4
    st = p.eval("T => Reel.tracks.state('dot', T)", T)
    with_track = p.pixels(T)[..., :3].astype(int)
    p.eval("() => { Reel.tracks.hide('dot', true); }")
    no_track = p.pixels(T)[..., :3].astype(int)
    p.eval("() => { Reel.tracks.hide('dot', false); }")
    ys, xs = np.nonzero(np.abs(with_track - no_track).sum(2) > 30)
    if h.check(len(xs) > 50, "the over track paints something mid-push"):
        h.near(float(xs.mean()), st["x"], 12, "push: the over track is drawn once where Reel.tracks.state puts it (x)")
        h.near(float(ys.mean()), st["y"], 12, "push: the over track is drawn once where Reel.tracks.state puts it (y)")
    # ── slide: the outgoing picture holds still ──
    s3 = p.starts[2]
    old = p.pixels(s3 - 0.02)[..., :3].astype(int)
    sl = p.pixels(s3 + 0.3)[..., :3].astype(int)
    h.check(np.abs(sl[200:500, 100:900] - old[200:500, 100:900]).mean() < 4, "slide: the outgoing picture holds still above the arriving sheet")
    p.strip([s2 + 0.2, s2 + 0.4, s3 + 0.3, p.starts[3] + 0.4], h.out("push_slide.png"))
    # ── framed: the border of a sheet stays put ──
    q = h.open(SCENE, style="blueprint")
    T = q.starts[1] + 0.4
    kq = ease(q, 1, 0.4 / 0.8)
    out_ = q.pixels(q.starts[1] - 0.02)[..., :3].astype(float)
    inc = q.pixels(q.starts[1] + 0.85)[..., :3].astype(float)
    mid = q.pixels(T)[..., :3].astype(float)
    ring = np.zeros((1920, 1080), bool)
    ring[:40, 200:880] = True  # inside the top border (56 px deep), away from the corner marks
    want = out_ * (1 - kq) + inc * kq
    h.check(np.abs(mid[ring] - want[ring]).mean() < 6, f"blueprint: the border stays put and crossfades (mean difference {np.abs(mid[ring] - want[ring]).mean():.1f})")
    q.strip([q.starts[1] + 0.2, T, q.starts[2] + 0.4], h.out("push_blueprint.png"))
    # ── sfx: the director adds a whoosh at each moving cut (blueprint's own cut sound is a 'slide'; flat's is a whoosh already) ──
    ev = q.eval("Reel.audio.session.events.filter(e => e.type === 'fx').map(e => [e.t, e.fx])")
    for n in (1, 2, 3):
        t0 = q.starts[n]
        h.check(any(fx == "whoosh" and abs(t - t0 - 0.02) < 0.005 for t, fx in ev), f"blueprint: a whoosh at the cut into scene {n + 1}")
        h.check(any(fx == "slide" and abs(t - t0 - 0.02) < 0.005 for t, fx in ev), f"blueprint: the style's own cut sound stays at the cut into scene {n + 1}")
