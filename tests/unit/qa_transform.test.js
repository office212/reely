/**
 * qa_transform.test.js — the layout QA's transform maths (engine.js: Reel.qa.base / matrix / place / add).
 * A report is made in the coordinates it is drawn with; the QA stores where it lands in the frame. No canvas here:
 * a context is anything with getTransform() and the engine's ctx.__scale.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const W = 1080,
  H = 1920;
/** 2×3 matrices as [a, b, c, d, e, f], composed the way canvas calls compose: mul(m, n) = "m, then n inside it". */
const I = [1, 0, 0, 1, 0, 0],
  mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]],
  translate = (x, y) => [1, 0, 0, 1, x, y],
  rotate = r => [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0],
  scale = (x, y = x) => [x, 0, 0, y, 0, 0],
  chain = (...ms) => ms.reduce(mul, I),
  at = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
/** A frame context: a canvas `s` times the frame, set up as the engine does, with `m` drawn on top. */
const frameCtx = (m = I, s = 1, cw = Math.round(W * s), ch = Math.round(H * s)) => {
  const d = mul([cw / W, 0, 0, ch / H, 0, 0], m);
  return { __scale: cw / W, canvas: { width: cw, height: ch }, getTransform: () => ({ a: d[0], b: d[1], c: d[2], d: d[3], e: d[4], f: d[5] }) };
};
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: expected ${b} ± ${tol}, got ${a}`);
const nearQuad = (quad, want, tol, what) => quad.forEach((p, i) => (near(p[0], want[i][0], tol, `${what}: corner ${i} x`), near(p[1], want[i][1], tol, `${what}: corner ${i} y`)));
const box = (x, y, w, h, more) => Object.assign({ kind: 'text', scene: 0, x, y, w, h }, more);
const corners = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

test('identity: the numbers are exactly the ones reported', () => {
  const { qa } = load();
  const x = 540 - 371.3984375 / 2,
    y = 1180 - 59.28 / 2; // the kind of unrounded numbers a label reports
  const it = qa.place(box(x, y, 371.3984375, 59.28), qa.matrix(frameCtx()));
  assert.equal(it.x, x);
  assert.equal(it.y, y);
  assert.equal(it.w, 371.3984375);
  assert.equal(it.h, 59.28);
  assert.deepEqual(load.plain(it.quad), corners(x, y, 371.3984375, 59.28));
  assert.equal(it.rot, 0);
  assert.equal(it.sx, 1);
  assert.equal(it.sy, 1);
  assert.equal(it.own, undefined, 'a box that did not move has no `own`');
});

test('identity at any canvas size: the base scale of the frame context is removed exactly', () => {
  const { qa } = load();
  for (const [cw, ch] of [[1080, 1920], [540, 960], [886, 1574], [712, 1267], [2160, 3840]]) {
    const ctx = frameCtx(I, cw / W, cw, ch); // setTransform(cw / W, 0, 0, ch / H, 0, 0), as render() and the transition buffers do
    assert.deepEqual(load.plain(qa.matrix(ctx)), I, `${cw}×${ch}`);
    const it = qa.place(box(123.456, 789.012, 300.5, 60.25), qa.matrix(ctx));
    assert.deepEqual([it.x, it.y, it.w, it.h, it.rot, it.sx, it.sy], [123.456, 789.012, 300.5, 60.25, 0, 1, 1], `${cw}×${ch}`);
  }
});

test('identity on a canvas that keeps its matrix in single precision (Chromium): a base scale of 1/3 is still nothing', () => {
  const { qa } = load();
  for (const [cw, ch] of [[360, 640], [720, 1280], [1000, 1778], [1079, 1919], [333, 592]]) {
    const single = { __scale: cw / W, canvas: { width: cw, height: ch }, getTransform: () => ({ a: Math.fround(cw / W), b: 0, c: 0, d: Math.fround(ch / H), e: 0, f: 0 }) };
    const it = qa.place(box(123.456, 789.012, 300.5, 60.25), single);
    assert.deepEqual([it.x, it.y, it.w, it.h, it.rot, it.sx, it.sy, it.own], [123.456, 789.012, 300.5, 60.25, 0, 1, 1, undefined], `${cw}×${ch}`);
    assert.deepEqual(load.plain(it.quad), corners(123.456, 789.012, 300.5, 60.25), `${cw}×${ch}`);
  }
  // …and the smallest move a quad can show is still a move: 0.01 px to the right
  const nudged = qa.place(box(100, 200, 300, 60), translate(0.01, 0));
  assert.deepEqual([nudged.x, nudged.w, nudged.own.x], [100.01, 300, 100]);
});

test('translate moves the box and keeps its size; `own` remembers what was reported', () => {
  const { qa } = load();
  const it = qa.place(box(-188, -36, 376, 72), qa.matrix(frameCtx(translate(540, 700))));
  assert.deepEqual([it.x, it.y, it.w, it.h], [352, 664, 376, 72]);
  assert.deepEqual(load.plain(it.own), { x: -188, y: -36, w: 376, h: 72 });
  assert.deepEqual([it.rot, it.sx, it.sy], [0, 1, 1]);
  assert.deepEqual(load.plain(it.quad), corners(352, 664, 376, 72));
  // place() takes the context itself as well as a matrix
  const direct = qa.place(box(-188, -36, 376, 72), frameCtx(translate(540, 700)));
  assert.deepEqual([direct.x, direct.y, direct.w, direct.h], [352, 664, 376, 72]);
});

test('scale: bounds and scale factors, also when it is not uniform', () => {
  const { qa } = load();
  const half = qa.place(box(-526, -68, 1052, 136), qa.matrix(frameCtx(chain(translate(540, 760), scale(0.5)))));
  assert.deepEqual([half.x, half.y, half.w, half.h, half.sx, half.sy, half.rot], [277, 726, 526, 68, 0.5, 0.5, 0]);
  const squash = qa.place(box(100, 100, 200, 50), qa.matrix(frameCtx(scale(2, 0.5))));
  assert.deepEqual([squash.x, squash.y, squash.w, squash.h, squash.sx, squash.sy], [200, 50, 400, 25, 2, 0.5]);
});

test('rotate: the quad turns, the bounds grow around it', () => {
  const { qa } = load();
  const quarter = qa.place(box(-300, -30, 600, 60), qa.matrix(frameCtx(chain(translate(540, 960), rotate(Math.PI / 2)))));
  near(quarter.rot, Math.PI / 2, 1e-5, 'rot');
  assert.deepEqual([quarter.x, quarter.y, quarter.w, quarter.h], [510, 660, 60, 600]);
  // 30°: a 600 × 80 label occupies about 560 × 370 (the number SKILL.md quotes)
  const r = Math.PI / 6,
    it = qa.place(box(-300, -40, 600, 80), qa.matrix(frameCtx(chain(translate(540, 960), rotate(r)))));
  near(it.w, 600 * Math.cos(r) + 80 * Math.sin(r), 0.02, 'bounds width');
  near(it.h, 600 * Math.sin(r) + 80 * Math.cos(r), 0.02, 'bounds height');
  near(it.rot, r, 1e-5, 'rot');
  assert.deepEqual([it.sx, it.sy], [1, 1]);
  nearQuad(it.quad, corners(-300, -40, 600, 80).map(([x, y]) => at(chain(translate(540, 960), rotate(r)), x, y)), 0.006, '30°');
  // the quad keeps its drawing order: top-left, top-right, bottom-right, bottom-left of the text
  near(Math.hypot(it.quad[1][0] - it.quad[0][0], it.quad[1][1] - it.quad[0][1]), 600, 0.02, 'top edge length');
  near(Math.hypot(it.quad[3][0] - it.quad[0][0], it.quad[3][1] - it.quad[0][1]), 80, 0.02, 'left edge length');
});

test('composition: translate · rotate · scale in canvas order, on a half-resolution canvas', () => {
  const { qa } = load();
  const m = chain(translate(300, 1200), rotate(-0.35), scale(1.5, 0.8), translate(-40, 25));
  for (const s of [1, 0.5, 0.82]) {
    const it = qa.place(box(10, 20, 400, 90), qa.matrix(frameCtx(m, s)));
    nearQuad(it.quad, corners(10, 20, 400, 90).map(([x, y]) => at(m, x, y)), 0.006, `scale ${s}`);
    near(it.rot, -0.35, 1e-5, 'rot');
    near(it.sx, 1.5, 1e-4, 'sx');
    near(it.sy, 0.8, 1e-4, 'sy');
    const xs = it.quad.map(p => p[0]),
      ys = it.quad.map(p => p[1]);
    assert.deepEqual([it.x, it.y], [Math.min(...xs), Math.min(...ys)], 'x, y are the bounds of the quad');
    near(it.w, Math.max(...xs) - Math.min(...xs), 0.011, 'w');
    near(it.h, Math.max(...ys) - Math.min(...ys), 0.011, 'h');
  }
});

test('a flip is a negative sx: the bounds of a box that is symmetric about the flip axis do not move', () => {
  const { qa } = load();
  const m = chain(translate(540, 0), scale(-1, 1), translate(-540, 0)),
    it = qa.place(box(340, 1000, 400, 70), qa.matrix(frameCtx(m)));
  assert.deepEqual([it.x, it.y, it.w, it.h, it.sx, it.sy, it.rot], [340, 1000, 400, 70, -1, 1, 0]);
  assert.deepEqual(load.plain(it.quad[0]), [740, 1000], 'the text’s top-left corner is now on the right');
  // flipped and turned: still a mirror, and the turn is the one that was applied on top of the flip
  const ft = qa.place(box(-100, -20, 200, 40), qa.matrix(frameCtx(chain(translate(500, 500), rotate(0.4), scale(-1, 1)))));
  assert.ok(ft.sx < 0 && ft.sy > 0, `sx ${ft.sx}, sy ${ft.sy}`);
  near(ft.rot, 0.4, 1e-5, 'rot under a flip');
});

test('turn: a box that is itself rotated about a pivot (a title with rot, a leaning actor)', () => {
  const { qa } = load();
  // a 600 × 100 title centred on (540, 330), turned by 0.1 about its centre
  const it = qa.place(box(240, 280, 600, 100, { kind: 'title' }), null, { rot: 0.1, x: 540, y: 330 }),
    m = chain(translate(540, 330), rotate(0.1), translate(-540, -330));
  nearQuad(it.quad, corners(240, 280, 600, 100).map(([x, y]) => at(m, x, y)), 0.006, 'title');
  near(it.rot, 0.1, 1e-5, 'rot');
  near((it.quad[0][0] + it.quad[2][0]) / 2, 540, 0.01, 'the centre stays put (x)');
  near((it.quad[0][1] + it.quad[2][1]) / 2, 330, 0.01, 'the centre stays put (y)');
  // an actor leaning 0.3 about its feet at (220, 1390), inside a context that is itself moved
  const cm = chain(translate(40, -100), scale(0.9)),
    actor = qa.place(box(220 - 81, 1390 - 210, 162, 210, { kind: 'actor' }), qa.matrix(frameCtx(cm)), { rot: 0.3, x: 220, y: 1390 }),
    whole = chain(cm, translate(220, 1390), rotate(0.3), translate(-220, -1390));
  nearQuad(actor.quad, corners(139, 1180, 162, 210).map(([x, y]) => at(whole, x, y)), 0.006, 'actor');
  near(actor.rot, 0.3, 1e-5, 'actor rot');
  near(actor.sx, 0.9, 1e-4, 'actor sx');
  // the feet do not move when the actor leans
  const feet = at(cm, 220, 1390);
  near((actor.quad[2][0] + actor.quad[3][0]) / 2, feet[0], 0.01, 'feet x');
  near((actor.quad[2][1] + actor.quad[3][1]) / 2, feet[1], 0.01, 'feet y');
  // no turn and no transform: untouched
  const same = qa.place(box(1, 2, 3, 4), null, null);
  assert.deepEqual([same.x, same.y, same.w, same.h, same.rot], [1, 2, 3, 4, 0]);
});

test('a placed box can be placed again (a still shown through a transform): quads compose, `own` survives', () => {
  const { qa } = load();
  const inner = chain(translate(100, 200), rotate(0.2)),
    outer = chain(translate(540, 960), scale(1.2), translate(-540, -960)),
    it = qa.place(box(0, 0, 300, 60), qa.matrix(frameCtx(inner)));
  qa.place(it, qa.matrix(frameCtx(outer)));
  // each placement rounds to 0.01 px, so the second starts from rounded corners
  nearQuad(it.quad, corners(0, 0, 300, 60).map(([x, y]) => at(chain(outer, inner), x, y)), 0.02, 'twice');
  near(it.rot, 0.2, 1e-5, 'rot adds up');
  near(it.sx, 1.2, 1e-4, 'sx multiplies');
  assert.deepEqual(load.plain(it.own), { x: 0, y: 0, w: 300, h: 60 });
  // an untransformed record placed later under a transform gets its `own` then
  const rec = qa.place(box(10, 10, 100, 40), qa.matrix(frameCtx()));
  qa.place(rec, qa.matrix(frameCtx(translate(5, 7))));
  assert.deepEqual([rec.x, rec.y, rec.w, rec.h], [15, 17, 100, 40]);
  assert.deepEqual(load.plain(rec.own), { x: 10, y: 10, w: 100, h: 40 });
});

test('base(): only a canvas that covers the whole frame at its base scale is a frame context', () => {
  const { qa } = load();
  assert.deepEqual(load.plain(qa.base(frameCtx())), [1, 1]);
  assert.deepEqual(load.plain(qa.base(frameCtx(I, 0.5))), [0.5, 0.5]);
  const odd = qa.base(frameCtx(I, 886 / W, 886, 1574)); // a governor step: the two axes round differently
  assert.equal(odd[0], 886 / W);
  assert.equal(odd[1], 1574 / H);
  assert.equal(qa.base({ canvas: { width: 1080, height: 1920 }, getTransform: () => ({}) }), null, 'no __scale: a canvas the scene made itself');
  assert.equal(qa.base({ __scale: 0.5, canvas: { width: 300, height: 300 }, getTransform: () => ({}) }), null, 'a sprite with its own __scale is not the frame');
  assert.deepEqual(load.plain(qa.base({ __scale: 1 })), [1, 1], 'a stub without a canvas');
  assert.deepEqual(load.plain(qa.matrix({})), I, 'nothing to read (Node): identity');
  assert.deepEqual(load.plain(qa.matrix(null)), I);
});

test('add(): who is heard — off, on, muted, a sprite bake, a still, an offscreen canvas', () => {
  const { qa } = load();
  const moved = frameCtx(translate(0, 700));
  qa.add(box(1, 2, 3, 4), moved);
  assert.equal(qa.items.length, 0, 'off: nothing is kept');
  qa.on = true;
  qa.add(box(440, 850, 200, 60, { text: 'a' }), moved);
  assert.deepEqual([qa.items[0].x, qa.items[0].y], [440, 1550], 'on: stored where it lands');
  const raw = box(1, 2, 3, 4);
  qa.add(raw);
  assert.equal(qa.items[1], raw, 'no context, and no scene of that number being drawn: stored as it is');
  assert.equal(qa.items[1].quad, undefined);
  const frame = box(9, 8, 7, 6);
  qa.add(frame, null);
  assert.equal(qa.items.pop(), frame, 'null: these numbers are frame coordinates — stored as they are');
  qa.add(box(5, 6, 7, 8), {}); // a context with nothing to read (Node, a stub)
  assert.deepEqual([qa.items[2].x, qa.items[2].y, qa.items[2].rot], [5, 6, 0]);
  qa.mute = true;
  qa.add(box(0, 0, 10, 10), moved);
  qa.mute = false;
  assert.equal(qa.items.length, 3, 'muted (the outgoing scene of a transition): not kept');
  // a canvas the scene made itself: nobody knows where it is blitted
  qa.add(box(0, 0, 10, 10, { text: 'lost' }), { canvas: { width: 400, height: 300 }, getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) });
  assert.deepEqual(load.plain(qa.items[3]), { kind: 'offscreen', scene: 0, of: 'text', text: 'lost', x: 0, y: 0, w: 0, h: 0 });
  // while a sprite is painted, reports are dropped — whatever context they name
  qa.bake = 1;
  qa.add(box(0, 0, 10, 10), moved);
  qa.add(box(0, 0, 10, 10));
  assert.equal(qa.items.length, 4, 'sprite bake: dropped');
  // …unless a still is recording at exactly this depth; then they go to the still, not to the frame
  qa.rec = { depth: 1, items: [] };
  qa.add(box(100, 100, 50, 50, { text: 'plate' }), frameCtx(translate(10, 20)));
  qa.bake = 2; // a sprite painted while the still is painted
  qa.add(box(0, 0, 10, 10, { text: 'nested' }), frameCtx());
  qa.bake = 1;
  assert.equal(qa.items.length, 4);
  assert.deepEqual(qa.rec.items.map(i => [i.text, i.x, i.y]), [['plate', 110, 120]]);
  qa.on = false; // a still records even when nobody is asking: it is painted once
  qa.add(box(0, 0, 10, 10, { text: 'later' }), frameCtx());
  assert.equal(qa.rec.items.length, 2);
});

test('actor.rot (the lean the QA follows) is checked when the video is built', () => {
  const R = load();
  const problems = R.blocks.validate({ scenes: [{ actor: { pose: 'idle', rot: 'a bit' } }, { actor: { pose: 'idle', rot: -0.2 } }, { actor: { pose: 'idle' } }] });
  assert.deepEqual(load.plain(problems), ['scene 1 actor.rot: must be a number of radians, e.g. rot: -0.2 for a lean to the left (got "a bit")']);
});
