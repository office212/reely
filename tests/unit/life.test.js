// modules/life.js: the phrases and the words it moves on, the framings (the first at rest, a loop's last back at rest),
// the accent's envelope, the switch and the build's checks — all pure.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./_load');

const R = load({ meta: { scenes: 3, sceneDuration: 8 } });
const L = R.life;
const w = (s, t0, t1, more) => Object.assign({ w: s, t0, t1, em: false, stress: false }, more);
const SAY = [
  w('Ice', 0.9, 1.1),
  w('is', 1.15, 1.25),
  w('just', 1.3, 1.5),
  w('solid', 1.55, 1.9),
  w('water.', 1.95, 2.3),
  w('So', 2.7, 2.8),
  w('why', 2.85, 3.0),
  w('does', 3.05, 3.2),
  w('it', 3.25, 3.3),
  w('*float*', 3.35, 3.8, { em: true }),
  w('on', 4.4, 4.5),
  w('top', 4.55, 4.8),
  w('of', 4.85, 4.9),
  w('everything?', 4.95, 5.6),
];

test('phrases start after a pause or a clause', () => {
  assert.deepEqual(load.plain(L.phraseStarts(SAY)), [2.7, 4.4]);
  assert.deepEqual(load.plain(L.phraseStarts([w('one', 0.5, 0.8), w('two,', 0.85, 1), w('three', 1.05, 1.3)])), [1.05], 'after a comma, even without a pause');
});

test('the accent words: starred first, then long words; apart, and not at the edges', () => {
  const got = load.plain(L.accentWords(SAY, 8));
  assert.equal(got[0].word, 'float', 'the starred word is an accent');
  assert.ok(got.some(g => g.word === 'everything'), 'a long content word is one');
  for (let k = 1; k < got.length; k++) assert.ok(got[k].t - got[k - 1].t >= L.ACCENT.gap - 1e-9, 'at least the gap apart');
  assert.ok(got.every(g => g.t >= L.ACCENT.start && g.t <= 8 - L.ACCENT.tail));
  assert.ok(got.length <= Math.floor(8 / L.ACCENT.per));
  assert.deepEqual(load.plain(L.accentWords(SAY, 8)), got, 'deterministic');
});

test('the framings: the first is the authored one, a step a phrase, small, eased', () => {
  const steps = load.plain(L.framings([2.7, 4.4], 8, 1, 0, false));
  assert.equal(steps.length, 3);
  assert.deepEqual(steps[0], { t: 0, len: 0, z: 0, x: 0, y: 0 });
  for (const s of steps.slice(1)) {
    assert.ok(Math.abs(s.z) > 0 && Math.abs(s.z) <= 0.06, `a step in or out, at most 6 %: ${s.z}`);
    assert.ok(Math.abs(s.x) <= 1080 * L.REFRAME.x + 1e-9 && Math.abs(s.y) <= 1920 * L.REFRAME.y + 1e-9);
    assert.ok(s.len >= L.REFRAME.minLen && s.len <= L.REFRAME.len);
  }
  assert.ok(Math.sign(steps[1].x) === -Math.sign(steps[2].x), 'the sides alternate');
  // at rest until the first step, then eased: no jump anywhere
  assert.deepEqual(load.plain(L.framingAt(steps, 2.69)), { z: 0, x: 0, y: 0 });
  let prev = L.framingAt(steps, 0);
  for (let t = 0.01; t <= 8; t += 0.01) {
    const f = L.framingAt(steps, t);
    assert.ok(Math.abs(f.z - prev.z) < 0.002 && Math.abs(f.x - prev.x) < 0.5, `smooth at ${t.toFixed(2)} s`);
    prev = f;
  }
  const done = L.framingAt(steps, 7.9);
  assert.ok(Math.abs(done.z - steps[2].z) < 1e-12, 'held on the last framing');
  // the scene's first 1.1 s (the cut into it) and its last 0.6 s take no step; steps join when they crowd
  assert.equal(L.framings([0.5, 7.7], 8, 1, 0, false).length, 1);
  assert.equal(L.framings([2, 2.3], 8, 1, 0, false).length, 2);
  assert.equal(L.framings([2.7, 4.4], 8, 0.5, 0, false)[1].z, steps[1].z / 2, 'the amount scales the step');
});

test('without words the framing steps on a clock; under a loop the last step returns to rest', () => {
  const clock = load.plain(L.framings([], 8, 1, 1, false));
  assert.ok(clock.length >= 3);
  const loop = load.plain(L.framings([2.7, 4.4], 8, 1, 0, true)),
    end = L.framingAt(loop, 8);
  assert.deepEqual(load.plain(end), { z: 0, x: 0, y: 0 }, 'the loop closes: the scene ends where it began');
});

test('the accent swells on the word and dies away; a style without overshoot does not swing back', () => {
  assert.equal(L.bump(-0.01, true), 0);
  assert.equal(L.bump(0, true), 0);
  assert.ok(Math.abs(L.bump(L.ACCENT.rise, true) - 1) < 1e-9, 'full on the word');
  assert.equal(L.bump(1.5, true), 0, 'gone after 1.4 s');
  let low = 0;
  for (let t = 0; t < 1.5; t += 0.01) low = Math.min(low, L.bump(t, false));
  assert.equal(low, 0, 'a plain swell never dips under rest');
  let swing = 0;
  for (let t = 0; t < 1.5; t += 0.01) swing = Math.min(swing, L.bump(t, true));
  assert.ok(swing < -0.05, 'an overshooting style swings past rest');
  assert.ok(Math.abs(L.bump(1.39, true)) < 0.02, 'it fades out, never ends on a jump');
});

test('the switch: off unless written; a scene opts out; parts scale; the 3D styles never', () => {
  const was = R._video;
  try {
    const blk = { type: 'figure', object: 'sun' };
    R._video = { scenes: [{ block: blk }, { block: blk }] };
    assert.equal(L.settings(0, { id: 'flat' }), null, 'a video that does not write life has none');
    R._video = { life: 'auto', scenes: [{ block: blk }, { block: blk, life: false }, { say: 'x' }] };
    assert.deepEqual(load.plain(L.settings(0, { id: 'flat' })), { reframe: 1, accent: 1 });
    assert.equal(L.settings(1, { id: 'flat' }), null, 'life: false on a scene');
    assert.equal(L.settings(2, { id: 'flat' }), null, 'a scene without blocks');
    assert.equal(L.settings(0, { id: 'realistic' }), null);
    assert.equal(L.settings(0, { id: 'x', gpu: true }), null);
    assert.deepEqual(load.plain(L.settings(0, { id: 'pixel' })), { reframe: 1, accent: 0 }, 'pixel art: no swell');
    R._video = { life: { reframe: 0.5, accent: false }, scenes: [{ block: blk }, { block: blk, punch: 'auto' }] };
    assert.deepEqual(load.plain(L.settings(0, { id: 'flat' })), { reframe: 0.5, accent: 0 });
    assert.equal(L.settings(1, { id: 'flat' }), null, 'a scene that cuts inside itself takes no reframe (and here no accent)');
    R._video = { scenes: [{ block: blk, life: 'auto' }, { block: blk }] };
    assert.ok(L.settings(0, { id: 'flat' }), 'a scene may ask alone');
    assert.equal(L.settings(1, { id: 'flat' }), null);
  } finally {
    R._video = was;
  }
});

test('the build refuses what it cannot read', () => {
  const v = (life, scene) => R.validate({ life, scenes: [Object.assign({ title: 'x', say: 'x', block: { type: 'figure', object: 'sun' } }, scene)] }).filter(m => /life/.test(m));
  assert.equal(v('auto').length, 0);
  assert.equal(v(true).length, 0);
  assert.equal(v({ reframe: 1.5, accent: false }).length, 0);
  assert.match(v('lots')[0], /life is 'auto'/);
  assert.match(v({ refrane: 1 })[0], /unknown life key "refrane"/);
  assert.match(v({ accent: 3 })[0], /life\.accent is 0…2/);
  assert.match(v(undefined, { life: { x: 1 } })[0], /scene 1: unknown life key/);
});
