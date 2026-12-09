"""
The premium cuts and the fold block (modules/cuts.js) on real pixels — tests/cuts.scene.js (flat → papercut → neon):

  every cut  in the middle of each new cut the frame is a picture (not flat, not black) and neither the outgoing
             scene's last frame nor the incoming scene's settled one; the cut is the type the scene wrote, with that
             type's own length, and its sound is in the score at the cut
  alone      a frame inside a cut is the same bytes rendered twice, and after the player has drawn other frames
             (any frame alone: nothing carries over from the frame before)
  qa         the layout QA gets a reveal mask inside every cut; the zoom-through carries the incoming labels
             (`carried`), and the fold and the panels report the incoming picture where it is
  fold block every facet stage is drawn (the gatefold, the accordion, the corner): a frame mid-unfold differs from the
             open card, and the open card reports its label to the QA (the folded face is a sprite: muted)
  rack       a near plane is blurred while the figure is sharp after the rack's word
  loop       tests/cuts_loop.scene.js: a fold is the cut at the seam — frame(D) is frame(0), the wrap's step no larger
             than the step at the other cut
  aspects    16:9 and 1:1: a frame inside a fold, a shape and a panels cut is a picture in that frame
  framed     blueprint (a sheet with a border): mid-fold the border's ring stays a border
  cost       ms per frame inside each cut against a dissolve of its length at the same frames (the median of 5 runs at
             30 / 50 / 70 % of the cut; printed; at most 4× it, or 60 ms more)
"""
import numpy as np

SCENE = "tests/cuts.scene.js"
LOOP = "tests/cuts_loop.scene.js"
FPS = 24


def mad(a, b):
    return float(np.mean(np.abs(a[..., :3].astype(np.int16) - b[..., :3].astype(np.int16))))


def cut_of(p, i):
    return p.eval("i => { const t = Reel.internals.transitionFor(i); return { type: t.type, duration: t.duration, ease: t.ease }; }", i)


def run(h):
    p = h.open(SCENE)
    types = p.eval("Reel.cuts.core.TYPES")
    sfx = p.eval("Reel.audio.session.events.filter(e => e.type === 'fx').map(e => [e.t, e.fx])")
    mids = {}
    N = len(p.starts) - 1  # starts ends with the video's end
    for i in range(1, N):
        tr = cut_of(p, i)
        if tr["type"] not in types:
            continue
        s, d = p.starts[i], tr["duration"]
        h.near(d, types[tr["type"]]["duration"], 1e-6, f"scene {i + 1}: the {tr['type']} cut takes its own length")
        T = s + d * 0.5
        mid = p.pixels(T)
        a, b = p.pixels(s - 1 / FPS), p.pixels(s + d + 0.4)
        lum = mid[..., :3].astype(float).mean(2)
        h.check(lum.std() > 6 and lum.mean() > 8, f"scene {i + 1} ({tr['type']}): the middle of the cut is a picture (luma {lum.mean():.0f} ± {lum.std():.0f})")
        h.check(mad(mid, a) > 3 and mad(mid, b) > 3, f"scene {i + 1} ({tr['type']}): the middle of the cut is neither picture ({mad(mid, a):.1f}, {mad(mid, b):.1f})")
        fx = types[tr["type"]]["sfx"]["fx"]
        h.check(any(f == fx and abs(t - s) < 0.12 for t, f in sfx), f"scene {i + 1}: the {tr['type']} cut's {fx} is in the score at {s:.2f} s")
        rev = p.eval("t => { player.layout(t); const R = Reel.internals.revealed(); return R ? (R === 'none' ? 'none' : 'canvas') : null; }", T)
        h.check(rev in ("canvas", "none"), f"scene {i + 1} ({tr['type']}): the QA is told what of the incoming scene shows (got {rev})")
        mids[i] = (tr["type"], T)
    h.equal(sorted({t for t, _ in mids.values()}), sorted(types), "the fixture uses every new cut")

    # ── any frame alone ──
    for i, (t, T) in list(mids.items())[:5]:
        first = p.hash(T)
        p.hash(p.starts[N - 1] + 1.0)
        p.hash(T - 0.3)
        h.equal(p.hash(T), first, f"{t}: the frame inside the cut is the same after other frames")

    # ── qa: the zoom carries the incoming labels ──
    zi = next(i for i, (t, _) in mids.items() if t == "zoom")
    tr = cut_of(p, zi)
    L = p.layout(p.starts[zi] + tr["duration"] * 0.7)
    inc = [it for it in L["items"] if it.get("scene") == zi and it["kind"] in ("label", "figure")]
    h.check(inc and all(it.get("carried") for it in inc if it["kind"] == "label"), f"zoom: the incoming labels are marked carried ({len(inc)} items)")

    # ── the fold block ──
    for sc, word, style in ((2, "@folds", "gatefold"), (5, "@wave", "accordion"), (9, "@stripes", "corner")):
        at = p.eval("([i, w]) => Reel.timeOf(i, w)", [sc - 1, word])
        s = p.starts[sc - 1]
        mid, open_ = p.pixels(s + at + 0.55), p.pixels(s + at + 1.6)
        h.check(mad(mid, open_) > 2, f"fold block ({style}): mid-unfold differs from the open card ({mad(mid, open_):.1f})")
        L = p.layout(s + at + 1.6)
        h.check(any(it.get("block") == "fold" and it["kind"] == "text" for it in L["items"]), f"fold block ({style}): the open card's label is reported to the QA")
        L = p.layout(s + at + 0.55)
        h.check(any(it.get("block") == "fold" and it["kind"] == "figure" for it in L["items"]), f"fold block ({style}): the folding card is reported as a figure")

    # ── rack: the near leaves are sharp before the word, blurred after it ──
    s3 = p.starts[2]
    at = p.eval("() => Reel.timeOf(2, '@next')")

    def sharp(img, y0, y1, x0, x1):
        g = img[y0:y1, x0:x1]
        return float(np.abs(np.diff(g, axis=1)).mean() + np.abs(np.diff(g, axis=0)).mean())

    box = p.eval("t => { const L = player.layout(t); const q = L.items.find(it => it.kind === 'plane'); return q && [q.x, q.y, q.w, q.h]; }", s3 + at + 1.0)
    h.check(box is not None, "rack: the near plane is reported to the QA")
    if box:
        x0, y0 = max(0, int(box[0]) + 20), max(0, int(box[1]) + 20)
        x1, y1 = int(box[0] + box[2]) - 20, int(box[1] + box[3]) - 20
        before, after = sharp(p.luma(s3 + min(1.5, at - 0.5)), y0, y1, x0, x1), sharp(p.luma(s3 + at + 1.0), y0, y1, x0, x1)
        h.check(after < before * 0.75, f"rack: the near leaves blur once the lens racks onto the figure ({before:.2f} → {after:.2f})")
    focus = p.eval("() => Reel._video.scenes[2].lens.focus")
    h.check(focus[0][1] == "near" and focus[-1][1] == "figure", f"rack: the lens racks from near onto the figure ({focus})")

    # ── cost: ms a frame inside each cut against a plain dissolve of the same length at the same frames (both pictures are
    # drawn either way) — each the median of five runs at 30, 50 and 70 % of the cut, so one slow run decides nothing ──
    TIME = """ts => { const one = t => { const r = []; for (let n = 0; n < 5; n++) { window.seek(t - 0.25); const t0 = performance.now(); window.seek(t + n * 0.002); r.push(performance.now() - t0); } r.sort((a, b) => a - b); return r[2]; };
      const m = ts.map(one).sort((a, b) => a - b); return m[(m.length - 1) >> 1]; }"""
    rest = float(np.median([p.eval(TIME, [p.starts[i] + 2.2]) for i in range(N)]))
    for i, (t, T) in mids.items():
        d = cut_of(p, i)["duration"]
        pts = [p.starts[i] + d * x for x in (0.3, 0.5, 0.7)]
        own = p.eval(TIME, pts)
        keep = p.eval("([i, d]) => { const s = player.scenes[i].def, k = s.transition; s.transition = Object.assign({}, k, { type: 'dissolve', duration: d }); return k; }", [i, d])
        base = p.eval(TIME, pts)
        p.eval("([i, k]) => { player.scenes[i].def.transition = k; }", [i, keep])
        print(f"    cost: {t:<8} {own:6.1f} ms a frame inside the cut · a dissolve of its length {base:5.1f} ms ({own / max(base, 0.1):.1f}×) · at rest {rest:.1f} ms")
        h.check(own < max(4 * base, base + 60), f"{t}: a frame inside the cut costs {own:.1f} ms against a dissolve's {base:.1f} ms")
    p.strip([T for _, T in mids.values()][:6], h.out("cuts_mid.png"))

    # ── loop: a fold at the seam ──
    q = h.open(LOOP)
    D = q.duration
    n = int(round(D * FPS))
    h.equal(cut_of(q, 0)["type"], "fold", "the loop's scene 1 is cut into by a fold")
    h.equal(q.hash(D), q.hash(0.0), "loop: frame(D) is frame(0)")
    wrap = mad(q.pixels((n - 1) / FPS), q.pixels(0.0))
    s2 = q.starts[1]
    other = mad(q.pixels(s2 - 1 / FPS), q.pixels(s2))
    h.check(wrap <= max(other * 1.5, 2.0), f"loop: the wrap's step {wrap:.2f} is no larger than the step at the other cut ({other:.2f})")
    q.strip([(n - 1) / FPS, 0.0, 0.25, 0.5, 0.75], h.out("cuts_loop.png"))

    # ── aspects ──
    for asp, (w, hh) in (("16:9", (1920, 1080)), ("1:1", (1080, 1080))):
        r = h.open(SCENE, aspect_override=asp)
        h.equal((r.width, r.height), (w, hh), f"{asp}: the frame")
        for i in (1, 3, 5):
            tr = cut_of(r, i)
            px = r.pixels(r.starts[i] + tr["duration"] * 0.5)
            lum = px[..., :3].astype(float).mean(2)
            h.check(lum.std() > 6, f"{asp}: the {tr['type']} cut's middle is a picture (± {lum.std():.0f})")
        r.strip([r.starts[i] + cut_of(r, i)["duration"] * 0.5 for i in (1, 3, 5)], h.out(f"cuts_{asp.replace(':', 'x')}.png"), height=360)

    # ── framed: blueprint's border stays put through a fold ──
    b = h.open(SCENE, style="blueprint")
    tr = cut_of(b, 1)
    s = b.starts[1]
    out_, inc, mid = (b.pixels(t)[..., :3].astype(float) for t in (s - 0.02, s + tr["duration"] + 0.3, s + tr["duration"] * 0.5))
    ring = np.zeros(mid.shape[:2], bool)
    ring[:34, 200:880] = True
    best = min(np.abs(mid[ring] - x[ring]).mean() for x in (out_, inc, (out_ + inc) / 2))
    h.check(best < 8, f"blueprint: the border stays a border mid-fold (mean difference {best:.1f})")
    b.strip([s + tr["duration"] * x for x in (0.25, 0.5, 0.75)], h.out("cuts_blueprint.png"))
