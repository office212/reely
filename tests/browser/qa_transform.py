"""Layout QA under canvas transforms, measured on real pixels: every box the QA is told about is where the ink is.

A label drawn in a colour nothing else has (magenta), a filled rectangle (green) and the style's character are drawn
under translate / rotate / scale / flip; the reported quad must contain those pixels and be no larger than they are.
Also here: who may report at all (a sprite bake may not, a still's plate may, an offscreen canvas becomes a warning),
blocks under a transform someone else set (what a camera does), the transition buffer and a half-resolution stage."""
import math

import numpy as np

import sheet

SCENE = r"""//@title QA Transform Probe
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@scenes 8
//@sceneDuration 3
(function () {
  'use strict';
  const INK = '#ff00ff', FILL = '#00ff00';
  Reel.video({
    layout: 'safe',
    scenes: [
      { bg: 'night', title: '',                                   // 1: a label and a mark under translate · rotate · scale
        draw(ctx, S) {
          ctx.save();
          ctx.translate(420, 760);
          ctx.rotate(-0.35);
          ctx.scale(1.4, 1.4);
          S.text(ctx, 'where the ink is', 30, 10, { size: 50, maxLines: 1, color: INK });
          ctx.restore();
          ctx.save();
          ctx.translate(600, 1250);
          ctx.rotate(0.5);
          ctx.scale(0.75, 1.2);
          ctx.fillStyle = FILL;
          ctx.fillRect(-200, -60, 400, 120);
          S.mark(ctx, 'figure', -200, -60, 400, 120);
          Reel.qa.add({ kind: 'figure', scene: S.i, x: -200, y: -60, w: 400, h: 120, note: 'only its scene' });   // a reporter that names no context
          ctx.restore();
          S.mark(null, 'figure', 100, 1600, 50, 40, { note: 'frame coordinates' });   // no context: the numbers as they are
          S.mark('figure', 123.456, 1404.25, 60.5, 30.125, { note: 'plain' });        // no transform: reported exactly as given
        } },
      { bg: 'night', title: '', actor: { pose: 'idle', x: 400, y: 1300, scale: 0.9, enter: 0 }, draw() {} },                 // 2: the actor as it is
      { bg: 'night', title: '', actor: { pose: 'idle', x: 400, y: 1300, scale: 0.9, enter: 0, flip: true }, draw() {} },     // 3: flipped
      { bg: 'night', title: '', actor: { pose: 'idle', x: 540, y: 1300, scale: 0.9, enter: 0, rot: 0.6 }, draw() {} },       // 4: leaning about its feet
      { bg: 'night', title: 'Who may *report*',                                                                           // 5: stills, sprites, offscreen canvases
        setup: () => ({ layer: Reel.makeCanvas(400, 120, true) }),
        draw(ctx, S, st) {
          S.still(ctx, 'plate', 1.5, c => {
            c.save();
            c.translate(540, 640);
            c.rotate(0.2);
            S.text(c, 'on the plate', 0, 0, { size: 56, maxLines: 1, color: INK });
            S.mark('figure', -220, 60, 440, 30);
            c.restore();
            c.drawImage(S.sprite('stamp', 200, 60, d => S.text(d, 'in a sprite', 100, 30, { size: 40, maxLines: 1 })), 440, 1150);   // a sprite baked while the plate is
          });
          const sp = S.sprite('chip', 420, 100, c => {
            S.text(c, 'in a sprite', 210, 50, { size: 48, maxLines: 1 });   // sprite coordinates: not a place in the frame
            S.mark('figure', 0, 0, 420, 100);
          });
          ctx.drawImage(sp, 80, 800);
          S.mark('figure', 80, 800, 420, 100);                             // …so it is reported where it is blitted
          const lc = st.layer.getContext('2d');
          lc.clearRect(0, 0, 400, 120);
          S.text(lc, 'on a layer', 200, 60, { size: 44, maxLines: 1 });
          ctx.drawImage(st.layer, 600, 790);
        } },
      { bg: 'day', title: 'A *block*', block: { type: 'figure', object: 'star', label: 'a block label', badge: '!', at: 0.2 } },   // 6: a block, to be moved by a camera
      { bg: 'night', title: { text: 'A tilted *title*', rot: -0.3 }, draw() {} },                                        // 7: a title turned by its own `rot`
      { bg: 'night', title: '',                                   // 8: a shear, nothing at all, a vertical flip, half a turn
        draw(ctx, S) {
          const under = (m, str) => { ctx.save(); ctx.transform(...m); S.text(ctx, str, 0, 0, { size: 56, maxLines: 1 }); ctx.restore(); };
          under([1, 0, 0.5, 1, 540, 800], 'sheared');
          under([0, 0, 0, 0, 540, 1000], 'vanished');
          under([1, 0, 0, -1, 540, 1150], 'flipped upside down');
          under([-1, 0, 0, -1, 540, 1300], 'half a turn');
        } },
    ],
  });
})();
"""


def inside(quad, xs, ys, grow=0.0):
    """Which points lie inside a quad (a parallelogram: corners 0-1-2-3), grown by `grow` px on every side."""
    (x0, y0), (x1, y1), _, (x3, y3) = quad
    ux, uy, vx, vy = x1 - x0, y1 - y0, x3 - x0, y3 - y0
    det = ux * vy - uy * vx
    px, py = xs - x0, ys - y0
    u, v = (px * vy - py * vx) / det, (ux * py - uy * px) / det
    gu, gv = grow / math.hypot(ux, uy), grow / math.hypot(vx, vy)
    return (u >= -gu) & (u <= 1 + gu) & (v >= -gv) & (v <= 1 + gv), u, v


def area(quad):
    return abs(sum(quad[i][0] * quad[(i + 1) % 4][1] - quad[(i + 1) % 4][0] * quad[i][1] for i in range(4))) / 2


def one(items, what, **want):
    got = [it for it in items if all(it.get(k) == v for k, v in want.items())]
    if len(got) != 1:
        raise AssertionError(f"{what}: expected exactly one item with {want}, found {len(got)} among {[(i.get('kind'), i.get('text')) for i in items]}")
    return got[0]


def run(h):
    p = h.open(h.scene(SCENE, "qa_transform_probe"))

    # ── 1 · a label under translate · rotate · scale: the quad is where the magenta is ──
    t = p.at("1:2.0")
    items, px = p.layout(t)["items"], p.pixels(t).astype(np.int16)
    label = one(items, "the transformed label", kind="text", text="where the ink is")
    ys, xs = np.nonzero((px[..., 0] > 200) & (px[..., 1] < 90) & (px[..., 2] > 200))
    if h.check(len(xs) > 2000, f"the magenta label is not on the frame ({len(xs)} px found)"):
        ok, u, v = inside(label["quad"], xs + 0.5, ys + 0.5, grow=3)
        h.check(ok.mean() > 0.995, f"only {ok.mean():.1%} of the label's ink is inside its reported quad {label['quad']}")
        h.check(u.max() - u.min() > 0.9 and v.max() - v.min() > 0.5, f"the reported quad is much larger than the ink: the ink spans {u.max() - u.min():.2f} of its width and {v.max() - v.min():.2f} of its height")
        own = label["own"]  # what the QA used to be told: the raw arguments
        raw = (xs >= own["x"]) & (xs <= own["x"] + own["w"]) & (ys >= own["y"]) & (ys <= own["y"] + own["h"])
        h.check(raw.mean() < 0.05, f"the test is void: {raw.mean():.0%} of the ink lies inside the raw box, so the transform is not being tested")
        h.near(label["x"], xs.min(), 14, "label bounds: left edge vs the leftmost ink")
        h.near(label["x"] + label["w"], xs.max(), 14, "label bounds: right edge vs the rightmost ink")
    h.near(label["rot"], -0.35, 1e-4, "label rot")
    h.near(label["sx"], 1.4, 1e-3, "label sx")
    h.near(label["sy"], 1.4, 1e-3, "label sy")
    h.equal(label["size"], 50, "the label's size stays the type size it was drawn with")

    # ── a mark under rotate · non-uniform scale, context named: the quad is the green rectangle ──
    mark = one([it for it in items if it.get("rot") and not it.get("note")], "the transformed mark", kind="figure")
    gy, gx = np.nonzero((px[..., 1] > 200) & (px[..., 0] < 80) & (px[..., 2] < 80))
    if h.check(len(gx) > 10000, f"the green rectangle is not on the frame ({len(gx)} px found)"):
        ok, _, _ = inside(mark["quad"], gx + 0.5, gy + 0.5, grow=1.5)
        h.check(ok.mean() > 0.999, f"only {ok.mean():.2%} of the marked rectangle is inside its reported quad")
        h.near(area(mark["quad"]) / len(gx), 1.0, 0.02, "area of the reported quad / painted pixels")
        h.near(mark["x"], gx.min(), 1.5, "mark bounds: left")
        h.near(mark["y"], gy.min(), 1.5, "mark bounds: top")
        h.near(mark["x"] + mark["w"], gx.max() + 1, 1.5, "mark bounds: right")
        h.near(mark["y"] + mark["h"], gy.max() + 1, 1.5, "mark bounds: bottom")
    h.near(mark["rot"], 0.5, 1e-4, "mark rot")
    h.near(mark["sx"], 0.75, 1e-3, "mark sx")
    h.near(mark["sy"], 1.2, 1e-3, "mark sy")
    # a report that names no context is placed by the one its scene is being drawn into: the same place
    bare = one(items, "the report that names no context", kind="figure", note="only its scene")
    h.equal([bare["quad"], bare["rot"], bare["sx"], bare["sy"], bare["own"]], [mark["quad"], mark["rot"], mark["sx"], mark["sy"], mark["own"]], "Reel.qa.add(item) without a context vs S.mark(ctx, …) in the same transform")
    flat = one(items, "the mark without a context", kind="figure", note="frame coordinates")
    h.equal([flat["x"], flat["y"], flat["w"], flat["h"], "quad" in flat], [100, 1600, 50, 40, False], "S.mark(null, …) is stored as given")

    # ── half resolution and the transition buffer: still frame coordinates ──
    # (a third of the frame, and a stage whose two scales differ: a canvas keeps its matrix in single precision, so these
    # base scales do not come back as the numbers that went in — an untransformed report must not notice)
    quads = {it["text"]: it["quad"] for it in items if it["kind"] == "text"}
    for cw, ch in ((540, 960), (360, 640), (1000, 1778)):
        p.eval("s => { const c = document.getElementById('rl-stage'); c.width = s[0]; c.height = s[1]; }", [cw, ch])
        small = p.layout(t)["items"]
        got = {it["text"]: it["quad"] for it in small if it["kind"] == "text"}
        h.check(got.keys() == quads.keys() and all(abs(a - b) <= 0.011 for k in quads for pa, pb in zip(quads[k], got[k]) for a, b in zip(pa, pb)),
                f"on a {cw} × {ch} stage the label is reported at {got}, not at {quads}: the base scale of the canvas leaked into the report")
        h.equal(one(small, f"{cw} × {ch}: the mark without a transform", kind="figure", note="plain"), one(items, "the mark without a transform", kind="figure", note="plain"),
                f"on a {cw} × {ch} stage an untransformed mark is reported exactly as on the full-size one")
    p.eval("() => { const c = document.getElementById('rl-stage'); c.width = 1080; c.height = 1920; }")

    # ── 2–4 · the actor: as it is, flipped, leaning — the box follows the character ──
    shots = {}
    for n in (2, 3, 4):
        ta = p.at(f"{n}:2.0")
        shots[n] = (one(p.layout(ta)["items"], f"scene {n}: the actor", kind="actor"), p.pixels(ta).astype(np.int16))
    p.eval("() => { for (const S of player.scenes) S.def.actor = null; }")  # the same frames without the character
    part = {}
    for n in (2, 3, 4):
        actor, with_actor = shots[n]
        changed = (np.abs(with_actor - p.pixels(p.at(f"{n}:2.0")).astype(np.int16))[..., :3].max(axis=2) > 24)
        ys, xs = np.nonzero(changed)
        if not h.check(len(xs) > 5000, f"scene {n}: the character is not on the frame ({len(xs)} px differ without it)"):
            return
        ok, _, _ = inside(actor["quad"], xs + 0.5, ys + 0.5)
        part[n] = (float(ok.mean()), xs, ys, actor)
    plain, flipped, leaning = part[2][3], part[3][3], part[4][3]
    h.check(part[2][0] > 0.8, f"the test is void: only {part[2][0]:.0%} of the character is inside its box even untransformed")
    h.equal([flipped[k] for k in "xywh"], [plain[k] for k in "xywh"], "a flipped actor stands in the same box")
    h.check(abs(part[3][0] - part[2][0]) < 0.03, f"flipped: {part[3][0]:.1%} of the character inside its box, unflipped {part[2][0]:.1%}")
    h.near(leaning["rot"], 0.6, 1e-4, "leaning actor: rot")
    h.check(part[4][0] > part[2][0] - 0.03, f"leaning: only {part[4][0]:.1%} of the character is inside its reported quad (upright: {part[2][0]:.1%})")
    xs, ys = part[4][1], part[4][2]
    up = {"x": 540 - 135 * 0.9, "y": 1300 - 350 * 0.9, "w": 270 * 0.9, "h": 350 * 0.9}  # the box that ignores the lean
    in_up = ((xs >= up["x"]) & (xs <= up["x"] + up["w"]) & (ys >= up["y"]) & (ys <= up["y"] + up["h"])).mean()
    h.check(in_up < part[4][0] - 0.15, f"the test is void: the upright box holds {in_up:.0%} of the leaning character, the quad {part[4][0]:.0%}")
    feet = [(leaning["quad"][2][0] + leaning["quad"][3][0]) / 2, (leaning["quad"][2][1] + leaning["quad"][3][1]) / 2]
    h.check(abs(feet[0] - 540) < 0.02 and abs(feet[1] - 1300) < 0.02, f"a leaning actor turns about its feet (540, 1300); its box has them at {feet}")

    # ── 5 · who may report: the still's plate (live, then baked), not the sprite, not the layer ──
    p2 = h.open(p.html)  # a fresh page: nothing is baked yet
    live = p2.layout(p2.at("5:1.0"))["items"]  # before readyAt: painted live on the frame
    for name, page, when in (("baked", p2, "5:2.0"), ("baked, asked again", p2, "5:2.5"), ("baked on a page that rendered it before the QA asked", p, "5:2.2")):
        if page is p:
            page.pixels(page.at("5:2.0"))  # the plate is baked here, with the QA off
        got = page.layout(page.at(when))["items"]
        a, b = one(live, "live plate label", kind="text", text="on the plate"), one(got, f"{name}: plate label", kind="text", text="on the plate")
        h.equal([b["quad"], b["rot"], b["x"], b["y"], b["w"], b["h"]], [a["quad"], a["rot"], a["x"], a["y"], a["w"], a["h"]], f"the still's label, {name}, vs painted live")
        h.near(b["rot"], 0.2, 1e-4, f"{name}: plate label rot")
        figs = sorted((round(f["x"]), round(f["y"])) for f in got if f["kind"] == "figure" and f.get("block") is None)
        want = sorted((round(f["x"]), round(f["y"])) for f in live if f["kind"] == "figure" and f.get("block") is None)
        h.equal(figs, want, f"{name}: the scene's own figure marks (the plate's, and the sprite where it is blitted)")
        h.check(not any(f.get("text") == "in a sprite" for f in got), f"{name}: a label painted into a sprite was reported as if it were on the frame")
        h.check(not any(f["kind"] == "figure" and abs(f["x"]) < 1 and abs(f["y"]) < 1 for f in got), f"{name}: a mark made inside a sprite bake was reported in sprite coordinates")
        off = [f for f in got if f["kind"] == "offscreen"]
        h.equal([(f.get("of"), f.get("text")) for f in off], [("text", "on a layer")], f"{name}: the label drawn into the scene's own canvas")
    plate = one(p2.layout(p2.at("5:2.0"))["items"], "plate label", kind="text", text="on the plate")
    px = p2.pixels(p2.at("5:2.0")).astype(np.int16)
    ys, xs = np.nonzero((px[..., 0] > 200) & (px[..., 1] < 90) & (px[..., 2] > 200))
    if h.check(len(xs) > 1500, f"the plate's magenta label is not on the frame ({len(xs)} px)"):
        ok, _, _ = inside(plate["quad"], xs + 0.5, ys + 0.5, grow=3)
        h.check(ok.mean() > 0.995, f"only {ok.mean():.1%} of the baked label's ink is inside the quad the still reports")
    # the transition into scene 5 draws it into a buffer: the same places as on the main canvas
    cut = {it["text"]: it["quad"] for it in p2.layout(p2.at("5:0.3"))["items"] if it["kind"] == "text" and it["text"] == "on the plate"}
    h.equal(cut.get("on the plate"), plate["quad"], "the label reported from the transition buffer (0.3 s into the scene) vs from the main canvas")

    # ── blocks under a transform someone else set (a camera): every report of the block moves with it ──
    t6 = p2.at("6:2.6")
    before = [it for it in p2.layout(t6)["items"] if it.get("block") or it["kind"] == "block"]
    p2.eval("""() => { const draw = Reel.blocks.render;
      Reel.blocks.render = (ctx, S) => { ctx.save(); ctx.translate(540, 935); ctx.rotate(0.1); ctx.scale(0.8, 0.8); ctx.translate(-540, -935); draw(ctx, S); ctx.restore(); }; }""")
    after = [it for it in p2.layout(t6)["items"] if it.get("block") or it["kind"] == "block"]
    co, si = math.cos(0.1) * 0.8, math.sin(0.1) * 0.8
    move = lambda x, y: (540 + co * (x - 540) - si * (y - 935), 935 + si * (x - 540) + co * (y - 935))  # noqa: E731
    h.check(len(before) >= 4 and {it["kind"] for it in before} >= {"text", "figure", "block"}, f"the block should report its box, its figure, its label and its badge, got {[it['kind'] for it in before]}")
    h.equal([(it["kind"], it.get("text")) for it in after], [(it["kind"], it.get("text")) for it in before], "the same reports, in the same order, under the transform")
    for a, b in zip(before, after):
        want = [move(x, y) for x, y in a["quad"]]
        h.check(all(abs(g[0] - w[0]) < 0.02 and abs(g[1] - w[1]) < 0.02 for g, w in zip(b["quad"], want)), f"the block's {a['kind']} report under the transform: {b['quad']} — expected {[(round(x, 2), round(y, 2)) for x, y in want]}")
        h.near(b["rot"], 0.1, 1e-4, f"block {a['kind']}: rot")
        h.near(b["sx"], 0.8, 1e-3, f"block {a['kind']}: sx")
        h.equal(b["own"], {k: a[k] for k in "xywh"}, f"block {a['kind']}: `own` is the untransformed report")

    # ── 7 · a title turned by its own `rot`: the quad turns with the lettering ──
    t7 = p2.at("7:2.5")
    title = one(p2.layout(t7)["items"], "the tilted title", kind="title")
    bare = h.open(h.scene(SCENE.replace("{ text: 'A tilted *title*', rot: -0.3 }", "''"), "qa_transform_no_title"))  # the same frame without it
    ys, xs = np.nonzero(np.abs(p2.pixels(t7).astype(np.int16) - bare.pixels(t7).astype(np.int16))[..., :3].max(axis=2) > 24)
    h.near(title["rot"], -0.3, 1e-4, "title rot")
    if h.check(len(xs) > 8000 and "own" in title, f"the tilted title is not on the frame ({len(xs)} px differ without it), or its report has no `own`"):
        ok, _, _ = inside(title["quad"], xs + 0.5, ys + 0.5, grow=16)  # the lettering has an outline and a drop shadow
        own = title["own"]
        up = (xs >= own["x"] - 16) & (xs <= own["x"] + own["w"] + 16) & (ys >= own["y"] - 16) & (ys <= own["y"] + own["h"] + 16)
        h.check(ok.mean() > 0.97, f"only {ok.mean():.1%} of the tilted title's pixels are inside its reported quad")
        h.check(up.mean() < ok.mean() - 0.04, f"the test is void: the upright box holds {up.mean():.1%} of the tilted title, the quad {ok.mean():.1%}")
        h.near((title["quad"][0][0] + title["quad"][2][0]) / 2, 540, 0.02, "the title turns about its centre (x)")
        h.near((title["quad"][0][1] + title["quad"][2][1]) / 2, 330, 0.02, "the title turns about its centre (y)")

    # ── 8 · the odd ones: a shear is a parallelogram, a zero scale is nothing (and no NaN), a vertical flip is a mirror, half a turn is not ──
    odd = {it["text"]: it for it in p2.layout(p2.at("8:2.0"))["items"] if it["kind"] == "text"}
    if h.check(set(odd) == {"sheared", "vanished", "flipped upside down", "half a turn"}, f"scene 8 should report its four labels, got {sorted(odd)}"):
        sh, gone, flip, turn = odd["sheared"], odd["vanished"], odd["flipped upside down"], odd["half a turn"]
        h.near(sh["quad"][3][0] - sh["quad"][0][0], 0.5 * sh["own"]["h"], 0.02, "shear: the bottom edge is shifted by half the height")
        h.equal([sh["quad"][0][1], sh["quad"][2][1], sh["rot"], sh["sx"]], [sh["quad"][1][1], sh["quad"][3][1], 0, 1], "shear: top and bottom stay level, no turn, no scale along the line")
        flat = [gone[k] for k in ("x", "y", "w", "h", "rot", "sx", "sy")] + [c for q in gone["quad"] for c in q]
        h.check(all(isinstance(v, (int, float)) and math.isfinite(v) for v in flat) and gone["w"] == 0 and gone["h"] == 0, f"a label under a zero scale should be an empty box of finite numbers, got {flat}")
        h.check(flip["sx"] < 0 and turn["sx"] > 0, f"scale(1, −1) is a mirror (sx {flip['sx']}), rotate(π) is not (sx {turn['sx']})")
        h.near(abs(turn["rot"]), math.pi, 1e-4, "half a turn: rot")
        for it, what in ((turn, "half a turn"), (flip, "a flip")):  # about the label's own centre: a box of the same size (corners are kept to 0.01 px)
            h.near(it["w"], it["own"]["w"], 0.011, f"{what}: width of the box")
            h.near(it["h"], it["own"]["h"], 0.011, f"{what}: height of the box")

    # ── contrast is measured where the letters are: the slanted ribbons of the two fixtures, inside the quad and — with
    #    that switched off — over the upright bounds, which are two thirds something else and say the opposite ──
    bounds_js = sheet.LAYOUT_JS.replace("const q = it.quad,", "const q = null,")
    h.check(bounds_js != sheet.LAYOUT_JS, "the test is void: sheet.LAYOUT_JS no longer reads `it.quad` the way this test switches it off")
    for scene, when, text, readable in (("tests/qa_transform_ok.scene.js", "3:2.5", "white type on a dark ribbon", True), ("tests/qa_transform_bad.scene.js", "1:2.5", "white type on a pale ribbon", False)):
        f = h.open(scene)
        quad, bounds = (one(f.eval("t => (%s)(t)" % js, f.at(when))["items"], f"{scene}: the ribbon's label", kind="text", text=text).get("contrast") for js in (sheet.LAYOUT_JS, bounds_js))
        if h.check(quad is not None and bounds is not None, f"{scene}: no contrast was measured for “{text}” (inside the quad {quad}, over the bounds {bounds})"):
            h.check((quad >= sheet.MIN_CONTRAST) == readable, f"{scene}: “{text}” is {'readable' if readable else 'unreadable'}, but inside its quad the contrast is {quad} : 1")
            h.check((bounds >= sheet.MIN_CONTRAST) != readable, f"the test is void: over the upright bounds “{text}” measures {bounds} : 1, the same verdict as inside the quad ({quad} : 1)")

    # ── a real video, nothing transformed: every report is its own rectangle, with nothing added ──
    ice = h.open("videos/ice.scene.js")
    seen = set()
    for t in (ice.at("1:3.0"), ice.at("2:4.0"), ice.at("5:0.5")):
        for it in ice.layout(t)["items"]:
            seen.add(it["kind"])
            x, y, w, hh = it["x"], it["y"], it["w"], it["h"]
            h.check(it.get("quad") == [[x, y], [x + w, y], [x + w, y + hh], [x, y + hh]] and (it.get("rot"), it.get("sx"), it.get("sy")) == (0, 1, 1) and "own" not in it,
                    f"ice at {t:.2f} s: an untransformed {it['kind']} report is not its own rectangle: {it}")
    h.check({"title", "caption", "actor", "text", "figure", "block"} <= seen, f"ice should report every kind of box, saw {sorted(seen)}")
