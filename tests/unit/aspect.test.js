// engine.js — //@aspect: the frame and its zones per aspect, and the aspect map (the identity at 9:16)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./_load');

const inside = (b, Z) => b.x >= Z.x - 1e-9 && b.y >= Z.y - 1e-9 && b.x + b.w <= Z.x + Z.w + 1e-9 && b.y + b.h <= Z.y + Z.h + 1e-9;
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('9:16 is the default: 1080×1920, the zones as they always were, the map is the identity (the same object)', () => {
  const R = load({ meta: { scenes: 2, sceneDuration: 3 } });
  assert.equal(R.ASPECT, '9:16');
  assert.equal(R.W, 1080);
  assert.equal(R.H, 1920);
  assert.deepEqual(load.plain(R.ZONES.stage), { x: 120, y: 540, w: 840, h: 790 });
  assert.equal(R.aspect.same, true);
  const b = { x: 100, y: 600, w: 300, h: 200 };
  assert.equal(R.aspect.box(b), b);
  assert.equal(R.aspect.x(123.4), 123.4);
  assert.equal(R.aspect.y(1777), 1777);
  assert.deepEqual(load.plain(R.aspect.actor(220, 1390, 0.6)), [220, 1390, 0.6]);
});

for (const [a, w, h] of [['16:9', 1920, 1080], ['1:1', 1080, 1080]]) {
  test(`${a}: a ${w}×${h} frame whose zones lie inside it and inside the safe area, none on another`, () => {
    const R = load({ meta: { scenes: 2, sceneDuration: 3, aspect: a } });
    const Z = R.ZONES;
    assert.equal(R.ASPECT, a);
    assert.equal(R.W, w);
    assert.equal(R.H, h);
    for (const k of ['title', 'stage', 'stageActor', 'captions']) assert.ok(inside(Z[k], Z.safe), `${k} inside the safe area`);
    assert.ok(inside(Z.safe, { x: 0, y: 0, w, h }), 'safe inside the frame');
    assert.ok(!overlap(Z.title, Z.stage), 'title and stage apart');
    assert.ok(!overlap(Z.stage, Z.captions), 'stage and captions apart');
    assert.ok(inside(Z.stageActor, Z.stage), 'the actor stage is part of the stage');
  });

  test(`${a}: the map carries the 9:16 zones onto this frame's, monotone, and boxes stay boxes`, () => {
    const R = load({ meta: { scenes: 2, sceneDuration: 3, aspect: a } });
    const Z9 = R.aspect.zones['9:16'], Z = R.ZONES, M = R.aspect;
    assert.equal(M.same, false);
    const s = M.box(Z9.stage);
    for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(s[k] - Z.stage[k]) < 1e-6, `stage.${k}: ${s[k]} vs ${Z.stage[k]}`);
    assert.ok(Math.abs(M.y(Z9.title.y) - Z.title.y) < 1e-6);
    assert.equal(M.x(0), 0);
    assert.equal(M.x(1080), w);
    assert.equal(M.y(1920), h);
    let last = -Infinity;
    for (let v = 0; v <= 1920; v += 40) {
      const y = M.y(v);
      assert.ok(y >= last, `monotone at ${v}`);
      last = y;
    }
    const b = { x: 200, y: 700, w: 400, h: 300, keep: 1 };
    const m = M.box(b);
    assert.notEqual(m, b);
    assert.equal(m.keep, 1);
    assert.ok(m.w > 0 && m.h > 0 && inside(m, Z.stage));
    assert.deepEqual(load.plain(M.point([540, 935, 'x'])).slice(2), ['x'], 'a point keeps its extra fields');
  });

  test(`${a}: the actor stands inside the frame, its feet below the stage's top`, () => {
    const R = load({ meta: { scenes: 2, sceneDuration: 3, aspect: a } });
    for (const x of [140, 220, 540, 860]) {
      const [X, Y, sc] = R.aspect.actor(x, 1390, 0.6);
      assert.ok(X > 0 && X < R.W && Y > R.ZONES.stage.y && Y < R.H, `actor at ${x} → ${X}, ${Y}`);
      assert.ok(sc > 0);
    }
    if (a === '16:9') {
      assert.ok(R.aspect.actor(220, 1390, 0.6)[0] < R.ZONES.stageActor.x, 'written on the left: the column left of the stage');
      assert.ok(R.aspect.actor(860, 1390, 0.6)[0] > R.ZONES.stageActor.x + R.ZONES.stageActor.w, 'on the right: the column right of it');
    }
  });
}
