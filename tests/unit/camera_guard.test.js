/**
 * camera_guard.test.js — the camera's safe guard (modules/camera.js, GUARD): a named move, the tension curve's energy and
 * its peak, a punch-in are held back so that no text mark leaves the safe zone or enters the button column; smoothly; the
 * camera exactly as written when no text comes near its limit; never on keyframes, a whip or `crop: true`.
 * The player side runs through Reel.camera.core.session (see camera.test.js); `marksAt` stands in for Reel.marks(i, { at }).
 * Run with `reely selftest camera_guard` (or `node --test tests/unit/camera_guard.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const META = { scenes: 3, sceneDuration: 6 },
  CUT = 0.9,
  // a label at the stage's lower right: a strong push-in about the stage's middle carries it into the button column
  EDGE = { kind: 'text', text: 'four hundred km/h', x: 600, y: 1150, w: 300, h: 80, scene: 0 },
  MID = { kind: 'text', text: 'tiny molecules', x: 300, y: 900, w: 480, h: 80, scene: 0 },
  FIG = { kind: 'figure', x: 340, y: 600, w: 400, h: 400, scene: 0 };

function session(scenes, o = {}) {
  const R = load({ meta: Object.assign({}, META, o.meta) }),
    video = { titles: scenes.map(() => ''), scenes };
  R.camera.core.session(video, {
    ready: () => true,
    cut: () => CUT,
    marks: () => (o.marks ? o.marks(0, 6) : [FIG, EDGE]),
    marksAt: (i, t) => (o.marks ? o.marks(i, t) : [FIG, EDGE]),
    scene: i => ({ i, stage: R.ZONES.stage }),
    styleOf: () => ({ id: o.style || 'flat' }),
  });
  if (o.mod) R.camera.modify('test', o.mod);
  return R;
}
const at = (R, T, i) => R.camera.core.at(T, i);
/** The upright bounds of a frame box under the content matrix of state st. */
function under(R, st, b) {
  const m = R.camera.core.matrix(st, 1, [0, 0, 0, 0, 0, 0]),
    xs = [],
    ys = [];
  for (const [x, y] of [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]]) {
    xs.push(m[0] * x + m[2] * y + m[4]);
    ys.push(m[1] * x + m[3] * y + m[5]);
  }
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}
/** Is the box inside the safe zone and out of the button column (the layout QA's rules, its 2 px tolerance)? */
function safe(R, b) {
  const s = R.ZONES.safe,
    r = R.ZONES.right;
  return b.x0 >= s.x - 2 && b.y0 >= s.y - 2 && b.x1 <= s.x + s.w + 2 && b.y1 <= s.y + s.h + 2 && !(b.x1 > r.x + 2 && b.y1 > r.y + 2);
}
const times = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

test('a camera that never comes near the limits is exactly the camera as written', () => {
  const guarded = session([{ camera: 'push-in' }, { camera: { move: 'drift', dir: 'left' } }, { camera: 'orbit' }], { marks: () => [FIG, MID] }),
    bare = session([{ camera: 'push-in' }, { camera: { move: 'drift', dir: 'left' } }, { camera: 'orbit' }], { marks: () => [] });
  for (const T of times(0, 18, 90)) {
    assert.deepEqual(load.plain(at(guarded, T)), load.plain(at(bare, T)), `T ${T}`);
    assert.equal(guarded.camera.core.guard(T), 1);
  }
});

test('a strong push-in is held back: the label never enters the button column, and the camera still moves', () => {
  const spec = [{ camera: { move: 'push-in', amount: 0.4 } }, {}, {}],
    R = session(spec),
    free = session(spec, { marks: () => [FIG] });
  let worst = 0,
    held = 0;
  for (const T of times(0, 6.9, 207)) {
    const st = at(R, T, 0),
      b = under(R, st, EDGE);
    assert.ok(safe(R, b), `T ${T.toFixed(2)}: the label at x ${b.x0.toFixed(0)}–${b.x1.toFixed(0)}, y ${b.y0.toFixed(0)}–${b.y1.toFixed(0)}`);
    assert.ok(!safe(R, under(free, at(free, 6.9, 0), EDGE)), 'without the label the push-in carries it into the column (the fixture bites)');
    worst = Math.max(worst, b.x1);
    if (R.camera.core.guard(T, 0) < 1) held++;
  }
  assert.ok(held > 0, 'the guard held the camera back somewhere');
  assert.ok(at(R, 6.9, 0).zoom > 1.1, `it still pushes in (zoom ${at(R, 6.9, 0).zoom.toFixed(3)})`);
  assert.ok(worst > 930, `it goes as far as it may (the label's right edge reaches x ${worst.toFixed(0)})`);
});

test('the guard is smooth: no frame-to-frame step larger than the move itself makes', () => {
  const spec = [{ camera: { move: 'push-in', amount: 0.4 } }, {}, {}],
    R = session(spec),
    free = session(spec, { marks: () => [] }),
    dt = 1 / 30;
  let maxFree = 0,
    maxHeld = 0,
    maxAcc = 0,
    prev = null,
    prevStep = null;
  for (let T = 0; T < 6.9; T += dt) {
    const a = Math.log(at(free, T + dt, 0).zoom / at(free, T, 0).zoom),
      z = Math.log(at(R, T, 0).zoom);
    maxFree = Math.max(maxFree, Math.abs(a));
    if (prev != null) {
      const step = z - prev;
      maxHeld = Math.max(maxHeld, Math.abs(step));
      if (prevStep != null) maxAcc = Math.max(maxAcc, Math.abs(step - prevStep));
      prevStep = step;
    }
    prev = z;
  }
  assert.ok(maxHeld <= maxFree * 1.0001, `the held zoom never steps faster than the free one (${maxHeld} vs ${maxFree})`);
  assert.ok(maxAcc < maxFree * 0.5, `and it never turns on a frame (the largest change of a step: ${maxAcc}, the move's step ${maxFree})`);
});

test("a modifier's energy (the tension peak's hand, a punch) is guarded too", () => {
  const R = session([{ camera: 'static' }, {}, {}], {
    mod: st => {
      st.hz = 1.35;
      st.hx = 60;
      st.hy = 30;
      return st;
    },
  });
  for (const T of times(0, 6.9, 40)) assert.ok(safe(R, under(R, at(R, T, 0), EDGE)), `T ${T}`);
  const st = at(R, 3, 0);
  assert.ok(st.hz > 1 && st.hz < 1.35, `the hand is held back, not dropped (hz ${st.hz})`);
  assert.equal(st.x, 540, 'a static camera keeps its own framing');
});

test('keyframes, a whip and crop: true are not guarded', () => {
  const keys = [[0, { zoom: 1 }], [3, { zoom: 1.6, look: [900, 1200] }, 'ioCubic']];
  for (const spec of [keys, { move: 'push-in', amount: 0.4, crop: true }, { move: 'whip', dir: 'left', amount: 0.6 }]) {
    const R = session([{ camera: spec }, {}, {}]),
      bare = session([{ camera: spec }, {}, {}], { marks: () => [FIG] });
    for (const T of times(0, 6.9, 30)) assert.deepEqual(load.plain(at(R, T, 0)), load.plain(at(bare, T, 0)), `${JSON.stringify(spec)} at ${T}`);
  }
  // keyframes plus a modifier: the keys as written, only what the modifier adds is held back
  const WIDE = { kind: 'text', text: 'a wide line of words', x: 200, y: 1000, w: 680, h: 80 },
    R = session([{ camera: [[0, { zoom: 1.2 }]] }, {}, {}], { mod: st => ((st.hz = 1.4), st), marks: () => [FIG, WIDE] }),
    st = at(R, 3, 0);
  assert.equal(st.zoom, 1.2, 'the key');
  assert.ok(st.hz > 1 && st.hz < 1.4 && safe(R, under(R, st, WIDE)), `the hand (hz ${st.hz})`);
});

test('a box counts around the time it is there: before it, the camera runs free', () => {
  // the label lands at 3 s; samples every 0.5 s: from 2 s (two steps before) the guard knows it, fully from 2.5 s
  const spec = [{ camera: { move: 'push-in', amount: 0.4 } }, {}, {}],
    R = session(spec, { marks: (i, t) => (t >= 3 ? [FIG, EDGE] : [FIG]) }),
    free = session(spec, { marks: () => [FIG] });
  for (const T of times(0, 1.95, 20)) assert.deepEqual(load.plain(at(R, T, 0)), load.plain(at(free, T, 0)), `T ${T}: before the label, unguarded`);
  for (const T of times(2.5, 6.9, 40)) assert.ok(safe(R, under(R, at(R, T, 0), EDGE)), `T ${T}: the label safe from a step before it lands`);
});

test('a label the authored framing already puts outside is the layout QA\'s, not the camera\'s', () => {
  const OUT = { kind: 'text', text: 'too far', x: 900, y: 1300, w: 200, h: 60 },
    R = session([{ camera: { move: 'push-in', amount: 0.4 } }, {}, {}], { marks: () => [FIG, OUT] }),
    free = session([{ camera: { move: 'push-in', amount: 0.4 } }, {}, {}], { marks: () => [FIG] });
  assert.deepEqual(load.plain(at(R, 6.5, 0)), load.plain(at(free, 6.5, 0)));
});

test('a 3D style is not guarded', () => {
  const R = session([{ camera: { move: 'push-in', amount: 0.4 } }, {}, {}], { style: 'three3d' }),
    free = session([{ camera: { move: 'push-in', amount: 0.4 } }, {}, {}], { style: 'three3d', marks: () => [FIG] });
  assert.deepEqual(load.plain(at(R, 6.5, 0)), load.plain(at(free, 6.5, 0)));
});

test("the hand gives way first: the move itself is held back only when the hand alone is not enough", () => {
  // a push-in that is safe by itself, a hand on top that is not: the push-in runs exactly as written, the hand is cut
  const hand = st => ((st.hz = 1.3), st),
    R = session([{ camera: { move: 'push-in', amount: 0.1 } }, {}, {}], { mod: hand }),
    bare = session([{ camera: { move: 'push-in', amount: 0.1 } }, {}, {}], { marks: () => [FIG] });
  for (const T of times(0.5, 6.9, 30)) {
    const st = at(R, T, 0),
      free = at(bare, T, 0);
    assert.equal(st.zoom, free.zoom, `T ${T}: the move's own zoom`);
    assert.equal(st.x, free.x, `T ${T}: the move's own x`);
    assert.ok(safe(R, under(R, st, EDGE)), `T ${T}: safe`);
  }
  assert.ok(at(R, 6.9, 0).hz < 1.3, 'the hand is cut');
});

test('a push-in a wide label would freeze is reframed: it keeps moving, panned, the label safe, no step', () => {
  // a figure label as wide as the stage, low beside the button column (the batch-5 video moon, scene 10): the push-in
  // about the stage's middle carries its right end into the column at once — held, it stopped 1 % in and the scene was dead
  const WIDE = { kind: 'text', text: 'the light behind every phase', x: 150, y: 1180, w: 800, h: 70, scene: 0 },
    spec = [{ camera: { move: 'push-in', amount: 0.12 } }, {}, {}],
    R = session(spec, { marks: () => [FIG, WIDE] }),
    free = session(spec, { marks: () => [FIG] }),
    dt = 1 / 30;
  let prev = null,
    maxStep = 0,
    maxFree = 0,
    panned = 0;
  for (let T = 0; T < 6.9; T += dt) {
    const st = at(R, T, 0),
      b = under(R, st, WIDE);
    assert.ok(safe(R, b), `T ${T.toFixed(2)}: the label at x ${b.x0.toFixed(0)}–${b.x1.toFixed(0)}`);
    if (R.camera.core.rig(0) && R.camera.core.rig(0).pan) panned++;
    const z = Math.log(st.zoom);
    if (prev != null) maxStep = Math.max(maxStep, Math.abs(z - prev));
    maxFree = Math.max(maxFree, Math.abs(Math.log(at(free, T + dt, 0).zoom / at(free, T, 0).zoom)));
    prev = z;
  }
  assert.ok(at(R, 6.9, 0).zoom > 1.08, `it still pushes in (zoom ${at(R, 6.9, 0).zoom.toFixed(4)}; ${at(free, 6.9, 0).zoom.toFixed(4)} free)`);
  assert.ok(at(R, 6.9, 0).x > 540 && panned > 0, `by panning the picture left, away from the column (x ${at(R, 6.9, 0).x.toFixed(1)})`);
  assert.ok(maxStep <= maxFree * 1.0001, `never faster than the move itself (${maxStep} vs ${maxFree})`);
});

test("a composition's parts stay inside a framed style's border (woodcut: 48 px + 16) through a push-in; plain text keeps the safe zone", () => {
  // a label a composition sets against the left margin (blocks.js area(): 76 px in woodcut), and one a plain block wrote there
  const COMPOSED = { kind: 'text', text: 'in, out, in, out', x: 76, y: 1000, w: 420, h: 80, scene: 0, compose: true },
    PLAIN = Object.assign({}, COMPOSED, { compose: undefined }),
    run = (mark, style) => session([{ camera: { move: 'push-in', amount: 0.3 } }, {}, {}], { marks: () => [mark], style });
  const R = run(COMPOSED, 'woodcut');
  for (const T of times(0.5, 6, 30)) {
    const b = under(R, at(R, T), COMPOSED);
    assert.ok(b.x0 >= 48 + 16 - 2, `T ${T}: the composed label at x ${b.x0.toFixed(1)}, inside the border`);
  }
  // in an unframed style, and for text no composition set, the limit is the safe zone as before
  for (const [mark, style] of [[COMPOSED, 'flat'], [PLAIN, 'woodcut']]) {
    const Q = run(mark, style);
    let low = Infinity;
    for (const T of times(0.5, 6, 30)) low = Math.min(low, under(Q, at(Q, T), mark).x0);
    assert.ok(low < 48 + 16 - 2 && low >= Q.ZONES.safe.x - 2, `${style}: the safe zone's limit (${low.toFixed(1)})`);
  }
});
