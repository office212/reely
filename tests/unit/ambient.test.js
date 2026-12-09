// modules/ambient.js: the idle motion is small, pure and closes over the video; the switch; the build's checks;
// Reel.blocks.keepout
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./_load');

const R = load({ meta: { scenes: 3, sceneDuration: 6 } });
const A = R.ambient;
/** A stand-in scene: what of() and life() read. */
const scene = (o = {}) => Object.assign({ i: 1, T: 7.3, t: 1.3, dur: 6, def: {}, blocks: [{ type: 'figure', object: 'sun' }], style: { id: 'flat' }, stage: { x: 120, y: 540, w: 840, h: 790 } }, o);

test('the idle motion is at most 1 % of the size and 0.5 % of scale, at every time', () => {

  for (let T = 0; T <= 18; T += 0.05) {
    const m = A.life(scene({ T, t: T % 6 }), 560, 0, -100);
    if (!m) continue;
    assert.ok(Math.abs(m.dy) <= 560 * A.IDLE.bob * 0.5 + 1e-9, `dy ${m.dy} at ${T}`);
    assert.ok(Math.abs(m.s - 1) <= A.IDLE.breath * 0.5 + 1e-9, `scale ${m.s} at ${T}`);
    assert.equal(m.rot, 0);
  }
});

test('it is a pure function of time and closes over the video', () => {
  const D = R.DURATION;
  assert.ok(D > 0);
  const a = A.life(scene({ T: 3.21 }), 400, 1, -100),
    b = A.life(scene({ T: 3.21 }), 400, 1, -100),
    c = A.life(scene({ T: 3.21 + D }), 400, 1, -100);
  assert.deepEqual(a, b);
  assert.ok(Math.abs(a.dy - c.dy) < 1e-6 && Math.abs(a.s - c.s) < 1e-9);
});

test('a picture rocks once after it lands, and not when it was always there', () => {

  const S = scene({ t: 1.15 });
  const m = A.life(S, 560, 0, 1.0);
  assert.ok(m && Math.abs(m.rot) > 0.001 && Math.abs(m.rot) <= A.SETTLE.amp);
  assert.equal(A.life(scene({ t: 1.0 + A.SETTLE.len + 0.01 }), 560, 0, 1.0).rot, 0);
  assert.equal(A.life(scene({ t: 0.9 }), 560, 0, 1.0).rot, 0);
  assert.equal(A.life(S, 560, 0, -Infinity), null, 'a picture there from the first frame holds still (frame 0 is the picture)');
});

test('a picture there from the first frame wakes: still through the opening, then its breath eases in', () => {
  const W = A.WAKE;
  for (let t = 0; t <= W.from; t += 0.05) assert.equal(A.life(scene({ t, T: 6 + t }), 560, 0, -Infinity), null, `still at ${t.toFixed(2)} s`);
  // the eased amplitude: below the full one while waking, the full one after; never a rock
  let peak = 0;
  for (let t = W.from + W.len; t <= 6; t += 0.05) {
    const m = A.life(scene({ t, T: 6 + t }), 560, 0, -Infinity),
      f = A.life(scene({ t, T: 6 + t }), 560, 0, -100);
    assert.ok(m && f, `awake at ${t.toFixed(2)} s`);
    assert.ok(Math.abs(m.dy - f.dy) < 1e-9 && Math.abs(m.s - f.s) < 1e-12 && m.rot === 0, `fully awake at ${t.toFixed(2)} s`);
    peak = Math.max(peak, Math.abs(m.dy));
  }
  assert.ok(peak > 560 * A.IDLE.bob * 0.5 * 0.5, `it really breathes (${peak.toFixed(2)} px)`);
  for (let t = W.from + 0.05; t < W.from + W.len; t += 0.05) {
    const m = A.life(scene({ t, T: 6 + t }), 560, 0, -Infinity),
      f = A.life(scene({ t, T: 6 + t }), 560, 0, -100);
    if (m) assert.ok(Math.abs(m.dy) <= Math.abs(f.dy) + 1e-9 && m.rot === 0, `eased in at ${t.toFixed(2)} s`);
  }
  assert.equal(A.life(scene({ t: 4.5, def: { ambient: false } }), 560, 0, -Infinity), null, 'ambient: false keeps it still');
  assert.equal(A.life(scene({ t: 4.5, def: { punch: 'auto' } }), 560, 0, -Infinity), null, 'a scene with punch-ins keeps it still');
  assert.equal(A.life(scene({ t: 4.5, def: { coverage: ['wide', 'close'] } }), 560, 0, -Infinity), null, 'a scene with coverage keeps it still');
  assert.ok(A.life(scene({ t: 4.5, def: { punch: 'auto' } }), 560, 0, -100), 'a hero that entered still breathes there');
});

test('small pictures (a flow node) hold still', () => {
  assert.equal(A.life(scene(), 90, 0, -100), null);
});

test('the switch: the video, a scene, a scene over the video', () => {
  const was = R._video;
  try {
    R._video = {};
    assert.ok(A.of(scene()));
    assert.equal(A.of(scene()).particles, false, 'the particles are opt-in: a video that does not ask has none');
    assert.ok(A.of(scene({ def: { ambient: true } })).particles, 'ambient: true asks for them');
    assert.ok(A.of(scene({ def: { ambient: { particles: { kind: 'snow', count: 20 } } } })).particles.kind === 'snow');
    assert.equal(A.of(scene({ def: { ambient: false } })), null);
    assert.equal(A.of(scene({ blocks: [] })), null, 'a scene without blocks has none');
    assert.equal(A.of(scene({ style: { id: 'realistic' } })), null);
    assert.equal(A.of(scene({ style: { id: 'pixel' } })), null);
    assert.equal(A.of(scene({ style: { id: 'flat', ambient: false } })), null, "a style's own ambient wins");
    assert.equal(A.of(scene({ def: { ambient: { idle: 0 } } })).idle, 0);
    assert.equal(A.of(scene({ def: { ambient: true, particles: { kind: 'snow' } } })).particles, false, "the scene's own air replaces the ambient one");
    assert.ok(A.of(scene({ def: { ambient: true, particles: { kind: 'confetti', burst: 1 } } })).particles, 'a front burst is not the air');
    R._video = { ambient: true };
    assert.ok(A.of(scene()).particles, "the video's ambient: true reaches every scene");
    assert.equal(A.of(scene({ def: { ambient: { idle: 0 } } })).particles.kind, 'dust', "a scene that tunes the idle keeps the video's particles");
    assert.equal(A.of(scene({ def: { ambient: { particles: false } } })).particles, false);
    R._video = { ambient: false };
    assert.equal(A.of(scene()), null);
    assert.ok(A.of(scene({ def: { ambient: true } })));
  } finally {
    R._video = was;
  }
});

test('the build refuses a bad ambient with one line', () => {
  const bad = v => R.ambient.validate({ ambient: v, scenes: [] });
  assert.deepEqual(load.plain(bad(false)), []);
  assert.deepEqual(load.plain(bad({ idle: 0.5, settle: false, particles: { kind: 'snow', count: 20 } })), []);
  assert.match(bad('off')[0], /ambient is false/);
  assert.match(bad({ idel: 1 })[0], /unknown ambient key "idel"/);
  assert.match(bad({ idle: 5 })[0], /0…2/);
  assert.match(bad({ particles: { kind: 'snwo' } })[0], /snow/);
  assert.match(R.ambient.validate({ scenes: [{ ambient: 3 }] })[0], /^scene 1: ambient/);
});

test("every style's ambient particles are a valid particles spec", () => {
  for (const [id, a] of Object.entries(A.STYLES)) {
    if (!a || !a.particles) continue;
    const problems = [];
    R.fx.checkParticles(a.particles, m => problems.push(m), id);
    assert.deepEqual(problems, [], id);
    assert.ok((a.particles.count || 99) <= 40, `${id}: a few particles, not a storm`);
  }
});

test('Reel.blocks.keepout: the union of the blocks’ boxes, null without blocks', () => {
  const st = { x: 120, y: 540, w: 840, h: 790 };
  assert.equal(R.blocks.keepout({ blocks: [], stage: st }), null);
  assert.equal(R.blocks.keepout({ blocks: [{ type: 'particles' }], stage: st }), null);
  assert.deepEqual(load.plain(R.blocks.keepout({ blocks: [{ type: 'figure' }], stage: st })), st);
  const k = R.blocks.keepout({ blocks: [{ type: 'figure', slot: 'top' }], stage: st });
  assert.ok(k.h < st.h && k.y === st.y);
});
