"""Frame 0 is a picture: what `at <= 0`, `enter: 'none'`, `land`, `title: { at: 0 }`, `actor: { enter: 0 }` and
`transition: { intro: false }` put on the first frame of a scene — measured on the rendered pixels and on what the
layout QA is told at scene-local t = 0. (tests/unit/frame0.test.js has the timing maths; tests/frame0.scene.js the fixture.)"""
import math

# One scene per block type. Each gets `enter: 'none'` and nothing else that times it: all of it is there at t = 0.
EVERY_BLOCK = {
    "figure": "{ type: 'figure', object: 'sun', label: 'white light', note: 'all colours', badge: '?' }",
    "comparison": "{ type: 'comparison', left: { object: 'drop', label: 'water', value: '1.00' }, right: { object: 'ice', label: 'ice', value: '0.92', note: 'lighter' }, highlight: 'right' }",
    "cutaway": "{ type: 'cutaway', layers: [{ label: 'ice', note: '0 °C', color: 'white' }, { label: 'cold water', color: 5, object: 'fish' }, { label: 'deep water', color: 4 }] }",
    "flow": "{ type: 'flow', steps: [{ label: 'Light enters' }, { label: 'Blue scatters' }, { label: 'Red goes on' }] }",
    "counter": "{ type: 'counter', to: 38, suffix: '×', unit: 'more air', label: 'at sunset', object: 'sun' }",
    "timeline": "{ type: 'timeline', events: [{ when: 'dawn', label: 'red sky' }, { when: 'noon', label: 'blue sky' }, { when: 'dusk', label: 'red again' }] }",
    "zoom": "{ type: 'zoom', object: 'cloud', sourceLabel: 'a cloud', detail: { object: 'molecule', count: 5, arrange: 'ring' }, label: 'molecules' }",
    "graph": "{ type: 'graph', title: 'Scatter', data: [{ label: 'red', value: 1 }, { label: 'green', value: 3 }, { label: 'blue', value: 4.9 }], unit: '×', highlight: 2, axis: 'colour' }",
}
HEAD = """//@title Frame Zero Blocks
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@scenes {n}
//@sceneDuration 3
{extra}(function () {{
  'use strict';
  Reel.video({{ scenes: [
{scenes}
  ] }});
}})();
"""
STAGE = (120, 540, 960, 1330)

# Measured in the page, so that no 8 MB frame has to travel for a number:
#   grab(i, local, bare, frozen)  the frame of scene i at scene-local `local`. bare: with nothing but its background
#                                 (blocks, title and actor taken away). frozen: with the style's background held at the
#                                 scene's first instant (the flat style's shapes drift) — two frozen frames differ only
#                                 where the CONTENT differs.
#   differ(a, b, box)             share of the pixels inside box (x0, y0, x1, y1) that differ between two frames
PAGE = """() => { window.__f0 = {
  grab(i, local, bare, frozen) {
    const S = player.scenes[i], st = S.style, bg = st.background, keep = [S.blocks, S.def.actor, Reel._video.titles[i]];
    if (bare) { S.blocks = null; S.def.actor = null; Reel._video.titles[i] = ''; }
    if (frozen) st.background = (ctx, Z) => { const T = Z.T; Z.T = Z.start; try { bg(ctx, Z, 0); } finally { Z.T = T; } };
    try { window.seek(player.sceneStarts[i] + local); } finally { [S.blocks, S.def.actor, Reel._video.titles[i]] = keep; st.background = bg; }
    const c = document.getElementById('rl-stage');
    return c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  },
  differ(a, b, box) {
    const W = player.width, x0 = Math.max(0, box[0]), y0 = Math.max(0, box[1]), x1 = Math.min(W, box[2]), y1 = Math.min(player.height, box[3]);
    let n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const k = (y * W + x) * 4;
      if (Math.abs(a[k] - b[k]) > 12 || Math.abs(a[k + 1] - b[k + 1]) > 12 || Math.abs(a[k + 2] - b[k + 2]) > 12) n++; }
    return x1 > x0 && y1 > y0 ? n / ((x1 - x0) * (y1 - y0)) : 0;
  } }; }"""


def source(scenes, extra=""):
    return HEAD.format(n=len(scenes), extra=extra, scenes=",\n".join("    " + s for s in scenes))


def box_of(item):
    return [int(item["x"]), int(item["y"]), math.ceil(item["x"] + item["w"]), math.ceil(item["y"] + item["h"])]


def shown(p, scene, boxes, local=0.0):
    """For each box: the share of its pixels where the scene's content is at scene-local `local` — where the frame differs
    from the same instant drawn with nothing but the background."""
    return p.eval("a => { const f = __f0.grab(a.i, a.t, false, false), b = __f0.grab(a.i, a.t, true, false); return a.boxes.map(x => __f0.differ(f, b, x)); }", {"i": scene, "t": local, "boxes": list(boxes)})


def moved(p, scene, a, b, box):
    """Share of the pixels inside box whose CONTENT differs between scene-local a and b (the background is held still)."""
    return p.eval("a => __f0.differ(__f0.grab(a.i, a.a, false, true), __f0.grab(a.i, a.b, false, true), a.box)", {"i": scene, "a": a, "b": b, "box": list(box)})


def opening(h, p, style):
    """`transition: { type, intro: false }` on scene 1: frame 0 is the composed scene for EVERY transition type the build
    has — and without `intro: false` the same type opens the video with its wipe. That half is judged 0.3 s in, not on
    frame 0: a mask that has not started (the kit's pixels and diamonds at k = 0) cuts nothing out of the incoming scene.
    → the types tried."""
    types = p.eval("Object.keys(Reel.transitions)")
    want, later = p.hash(0.0), p.hash(0.3)  # as the fixture is written: { intro: false }
    for name in types:
        p.eval("n => { player.scenes[0].def.transition = { type: n, intro: false }; }", name)
        h.equal(p.hash(0.0), want, f"{style}: frame 0 with transition: {{ type: '{name}', intro: false }} on scene 1")
        if name == "cut":  # a hard cut (bug 3) has no wipe to be inside of: it opens on the composed scene, intro or not
            continue
        p.eval("n => { player.scenes[0].def.transition = { type: n }; }", name)
        h.check(p.hash(0.3) != later, f"{style}: 0.3 s into the video with transition: {{ type: '{name}' }} on scene 1 should be inside the opening wipe (is `intro` read at all?)")
    p.eval("() => { player.scenes[0].def.transition = { intro: false }; }")
    return types


def kinds(items, kind, block=None):
    return [i for i in items if i.get("kind") == kind and (block is None or i.get("block") == block)]


def texts(items):
    return {i.get("text"): i for i in items if i.get("kind") == "text"}


def run(h):
    p = h.open("tests/frame0.scene.js")
    p.eval(PAGE)
    # A cut into scene 2…4 shows the outgoing scene through the mask for 0.9 s. A scene's own first instant is judged
    # with that cut switched off (its duration set to 0 in the page): exactly what the scene draws at local t = 0.
    p.eval("() => player.scenes.forEach((S, i) => { if (i) S.def.transition = Object.assign({}, S.def.transition, { duration: 0 }); })")

    # ── scene 1: the poster frame — frame 0 of the FILE is the composed scene ──
    L = p.layout(0.0)["items"]
    title, actor, fig = kinds(L, "title"), kinds(L, "actor"), kinds(L, "figure", "figure")
    h.check(title, "scene 1, t = 0: the layout QA is told about no title (title: { at: 0 })")
    h.check(actor, "scene 1, t = 0: the layout QA is told about no actor standing in place (actor: { enter: 0 })")
    h.check(fig, "scene 1, t = 0: the layout QA is told about no figure (enter: 'none')")
    if title and actor and fig:
        on = shown(p, 0, [box_of(title[0]), box_of(actor[0]), box_of(fig[0])])
        h.check(on[0] > 0.08, f"scene 1, t = 0: no title pixels inside the title's box ({on[0]:.3f} of it is drawn)")
        h.near(actor[0]["x"] + actor[0]["w"] / 2, 230, 1, "scene 1, t = 0: the actor's x (it should stand at its place, not be on its way in)")
        h.check(on[1] > 0.1, f"scene 1, t = 0: no actor pixels where the actor stands ({on[1]:.3f})")
        h.check(on[2] > 0.1, f"scene 1, t = 0: the figure's box shows only the background ({on[2]:.3f}; enter: 'none')")
        h.near(moved(p, 0, 0, 1.0, box_of(fig[0])), 0, 0.001, "scene 1: share of the figure's box that changes between 0 s and 1.0 s (enter: 'none' must not animate it)")
    lab = texts(L).get("on the poster")
    h.check(lab and lab.get("settled"), f"scene 1, t = 0: the figure's label is not reported as settled: {lab}")
    p.save(0.0, h.out("poster.png"))

    # ── intro: false works for every transition type: the engine's own (a flat build has no others) and the style kit's ──
    seen = set(opening(h, p, "flat")) | set(opening(h, h.open("tests/frame0.scene.js", style="pixel"), "pixel"))
    h.check({"wipe", "dissolve", "pixels", "diamonds"} <= seen, f"transition types tried: {sorted(seen)} — the engine's and the kit's were expected")

    # ── …and no sound for a picture that is not there: the style's whoosh for the wipe (0.02 s into a scene), its pop for a title (0.58 s) ──
    fx = {round(t, 3) for t in p.eval("Reel.audio.session.events.filter(e => e.type === 'fx').map(e => e.t)")}
    # the title's sound lands with the title: 0.58 s in, sooner in a short beat (these scenes last 3 s: × Reel.timeScale)
    cut, pop = (lambda i: round(p.starts[i] + 0.02, 3)), (lambda i: round(p.starts[i] + 0.58 * p.eval("i => Reel.timeScale(i)", i), 3))
    h.check(cut(1) in fx and pop(2) in fx, f"the style's own sounds are expected 0.02 s into scene 2 (the cut) and 0.58 s into scene 3 (its title): fx at {sorted(fx)}")
    h.check(cut(0) not in fx, "intro: false on scene 1 — the opening wipe is gone, its sound at 0.02 s is still there")
    h.check(pop(0) not in fx and pop(1) not in fx, "title: { at: 0 } — the title is simply there, its entrance sound at 0.58 s is still played (scene 1 or 2)")

    # ── scene 2: at: 0 — object, label, note and badge are there, settled ──
    L = p.layout(p.starts[1])["items"]
    fig, tx, title = kinds(L, "figure", "figure"), texts(L), kinds(L, "title")
    labels = [x for x in ("no entrance", "label, note and badge", "!") if h.check(x in tx, f"scene 2, t = 0: the label “{x}” is not reported (at: 0)")]
    for x in labels:
        h.check(tx[x].get("settled"), f"scene 2, t = 0: the label “{x}” is still on its way in (at: 0 means no entrance)")
    if h.check(fig and title, f"scene 2, t = 0: figure and title reported (at: 0, title: {{ at: 0 }}): {len(fig)} figure(s), {len(title)} title(s)"):
        on = shown(p, 1, [box_of(fig[0]), box_of(title[0])] + [box_of(tx[x]) for x in labels])
        h.check(on[0] > 0.1, f"scene 2, t = 0: the figure's box shows only the background ({on[0]:.3f}; at: 0)")
        h.check(on[1] > 0.08, f"scene 2, t = 0: the title is not on the frame ({on[1]:.3f}; title: {{ at: 0 }})")
        for x, v in zip(labels, on[2:]):
            h.check(v > 0.03, f"scene 2, t = 0: no pixels of the label “{x}” inside its box ({v:.3f})")
        h.near(moved(p, 1, 0, 1.5, box_of(fig[0])), 0, 0.001, "scene 2: share of the figure's box that changes between 0 s and 1.5 s (at: 0 must not animate it)")

    # ── scene 3: enter: 'none' with a staged item — the left side is there, the right one enters at its own `at` ──
    t = p.starts[2]
    L = p.layout(t)["items"]
    figs, tx = kinds(L, "figure", "comparison"), texts(L)
    h.equal(len(figs), 1, "scene 3, t = 0: figures reported (only the left side is present)")
    h.check(tx.get("here") and tx["here"].get("settled"), f"scene 3, t = 0: the left label should be settled: {tx.get('here')}")
    h.check("later" not in tx and "vs" not in tx, f"scene 3, t = 0: the right side has its own `at: 1.4` and must not be there yet: {sorted(tx)}")
    if figs:
        x0, y0, x1, y1 = box_of(figs[0])
        on = shown(p, 2, [[x0, y0, x1, y1], [1080 - x1, y0, 1080 - x0, y1]])
        h.check(on[0] > 0.1, f"scene 3, t = 0: the left figure's box shows only the background ({on[0]:.3f})")
        h.check(on[1] < 0.01, f"scene 3, t = 0: something is drawn where the right side will enter ({on[1]:.3f})")
    h.equal(len(kinds(p.layout(t + 1.3)["items"], "figure", "comparison")), 1, "scene 3, 1.3 s: figures (the right side starts at 1.4)")
    L = p.layout(t + 2.4)["items"]
    h.equal(len(kinds(L, "figure", "comparison")), 2, "scene 3, 2.4 s: figures (both sides)")
    h.check(texts(L).get("later", {}).get("settled"), "scene 3, 2.4 s: the right label should have landed")

    # ── scene 4: land: 2 on a counter with dur: 1.2 — the count runs from 0.8 s and is over at 2.0 s ──
    t = p.starts[3]
    number = lambda at: next((i["text"] for i in p.layout(t + at)["items"] if i.get("kind") == "text" and i.get("block") == "counter" and i["text"].endswith("×")), None)
    h.equal(number(0.8), "0×", "scene 4, 0.8 s: the number (land − dur: the count starts now)")
    h.equal(number(1.0), "16×", "scene 4, 1.0 s: the number (0.2 s into a 1.2 s ease-out count to 38)")
    h.equal(number(2.0), "38×", "scene 4, 2.0 s: the number (land: 2 — the count is over)")

    # ── every block type with `enter: 'none'`: all of it at t = 0, settled, and it stays exactly as it is ──
    names = list(EVERY_BLOCK)
    q = h.open(h.scene(source([f"{{ bg: 'day', title: '', decor: false, transition: {{ duration: 0{', intro: false' if not k else ''} }}, block: Object.assign({EVERY_BLOCK[n]}, {{ enter: 'none' }}) }}" for k, n in enumerate(names)]), "every"))
    q.eval(PAGE)
    for i, n in enumerate(names):
        t = q.starts[i]
        L = q.layout(t)["items"]
        mine = [it for it in L if it.get("block") == n and it.get("kind") in ("figure", "text")]
        if not h.check(kinds(mine, "figure") and kinds(mine, "text"), f"{n}, enter: 'none', t = 0: figures and labels reported: {[(it['kind'], it.get('text')) for it in mine]}"):
            continue
        unsettled = [it["text"] for it in kinds(mine, "text") if not it.get("settled") and it["text"] != "colour"]  # the graph's axis caption is drawn at 80 % alpha: never "settled"
        h.check(not unsettled, f"{n}, enter: 'none', t = 0: labels still on their way in: {unsettled}")
        empty = [it.get("text") or "figure" for it, v in zip(mine, shown(q, i, [box_of(it) for it in mine])) if v < 0.02]
        h.check(not empty, f"{n}, enter: 'none', t = 0: nothing is drawn inside the box of: {empty}")
        sig = lambda items: sorted((it["kind"], it.get("text") or "", box_of(it)) for it in items if it.get("block") == n and it.get("kind") in ("figure", "text"))
        h.equal(sig(L), sig(q.layout(t + 2.4)["items"]), f"{n}, enter: 'none': what the layout QA is told at t = 0 vs at 2.4 s")
        h.near(moved(q, i, 0, 2.4, STAGE), 0, 0.0005, f"{n}, enter: 'none': share of the stage that changes between t = 0 and 2.4 s")  # not the scene's end: the last one closes the video in a fade
    q.strip([q.starts[i] for i in range(len(names))], h.out("every-block-at-0.png"))

    # ── //@loop on: nothing enters unless it is told to ──
    r = h.open(h.scene(source(["{ bg: 'day', title: 'Loop *title*', actor: { pose: 'idle', x: 230, y: 1390, scale: 0.6, from: 'left' }, block: { type: 'figure', object: 'star', label: 'in a loop' } }",
                               "{ bg: 'cool', title: { text: 'Asked to *pop*', enter: 'pop' }, actor: { pose: 'idle', x: 230, y: 1390, scale: 0.6, from: 'left', enter: 'pop' }, block: { type: 'figure', object: 'drop', label: 'pops', enter: 'pop' } }",
                               "{ bg: 'night', title: '', block: { type: 'counter', to: 7, at: 1.5 } }"], "//@loop on\n"), "loop"))
    r.eval(PAGE)
    r.eval("() => { player.scenes.forEach(S => { S.def.transition = { duration: 0, intro: false }; }); }")
    L = r.layout(r.starts[0])["items"]
    h.check(kinds(L, "figure", "figure") and texts(L).get("in a loop", {}).get("settled"), "//@loop on, t = 0: a block without `at` should be present")
    if h.check(kinds(L, "title") and kinds(L, "actor"), "//@loop on, t = 0: a plain title and an actor without `enter` should be reported"):
        on = shown(r, 0, [box_of(kinds(L, "title")[0]), box_of(kinds(L, "actor")[0])])
        h.check(on[0] > 0.08, f"//@loop on, t = 0: a plain title should be on the frame ({on[0]:.3f})")
        h.check(on[1] > 0.1, f"//@loop on, t = 0: an actor without `enter` should stand in place ({on[1]:.3f})")
    L = r.layout(r.starts[1])["items"]
    h.check(not kinds(L, "figure", "figure"), "//@loop on: enter: 'pop' should bring the block's entrance back (at 1.0 s)")
    h.near(shown(r, 1, [[0, 200, 1080, 500]])[0], 0, 0.001, "//@loop on, t = 0: share of the title strip that is drawn (title: { enter: 'pop' } brings its entrance back)")
    h.near(shown(r, 1, [[60, 1100, 400, 1400]])[0], 0, 0.001, "//@loop on, t = 0: share of the actor's place that is drawn (actor: { enter: 'pop' } brings its entrance back)")
    L = r.layout(r.starts[1] + 2.5)["items"]
    h.check(kinds(L, "figure", "figure") and kinds(L, "title") and kinds(L, "actor"), "//@loop on: the enter: 'pop' block, title and actor never arrived")
    h.check(not kinds(r.layout(r.starts[2] + 1.0)["items"], "text", "counter"), "//@loop on: a block WITH an `at` keeps its entrance (at: 1.5)")
