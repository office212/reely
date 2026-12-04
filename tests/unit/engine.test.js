/**
 * engine.test.js — the pure core of engine.js: easing, the seeded rng, word anchors.
 * Run with `reely selftest` (or `node --test tests/unit/`). _load.js explains how the engine gets here without a browser.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: expected ${b}, got ${a}`);

test('easing: every curve starts at 0 and ends at 1', () => {
  const { ease } = load();
  const names = Object.keys(ease).filter(n => n !== 'spring'); // ease.spring is a factory: (stiffness, damping, mass) → a curve
  assert.ok(names.length >= 39, `only ${names.length} easings found`);
  for (const n of names) {
    near(ease[n](0), 0, `ease.${n}(0)`);
    near(ease[n](1), 1, `ease.${n}(1)`);
  }
  const custom = ease.spring(220, 9);
  near(custom(0), 0, 'ease.spring(220, 9)(0)');
  near(custom(1), 1, 'ease.spring(220, 9)(1)');
});

test('easing: the plain curves never leave 0…1 and never go backwards', () => {
  const { ease } = load();
  const plain = ['linear', 'smoothstep', 'smootherstep', 'in', 'out', 'io'];
  for (const fam of ['Quad', 'Cubic', 'Quart', 'Quint', 'Sine', 'Expo', 'Circ']) plain.push('in' + fam, 'out' + fam, 'io' + fam);
  for (const n of plain) {
    let last = 0;
    for (let i = 0; i <= 200; i++) {
      const v = ease[n](i / 200);
      assert.ok(v >= -1e-12 && v <= 1 + 1e-12, `ease.${n}(${i / 200}) = ${v} is outside 0…1`);
      assert.ok(v >= last - 1e-12, `ease.${n} goes backwards at ${i / 200}`);
      last = v;
    }
  }
  // the overshooting families are allowed out of range — that is their point
  assert.ok(Math.max(...Array.from({ length: 101 }, (_, i) => ease.outBack(i / 100))) > 1, 'outBack should overshoot');
  assert.ok(Math.min(...Array.from({ length: 101 }, (_, i) => ease.inBack(i / 100))) < 0, 'inBack should dip below 0');
});

test('easing: E() resolves names and functions, and falls back to ioCubic', () => {
  const R = load();
  assert.equal(R.E('outQuad'), R.ease.outQuad);
  assert.equal(R.E('no-such-curve'), R.ease.ioCubic);
  const f = k => k * k;
  assert.equal(R.E(f), f);
});

test('rng: the same seed gives the same sequence — in one context and in a fresh one', () => {
  const R = load();
  const take = (r, n = 64) => Array.from({ length: n }, () => r());
  const a = take(R.rng(42)),
    b = take(R.rng(42)),
    c = take(R.rng(43));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.ok(a.every(v => v >= 0 && v < 1), 'every value is in [0, 1)');
  assert.deepEqual(take(load().rng(42)), a, 'a fresh context has no hidden state');
  // pinned: a change to the generator itself would change every video — it must be a decision, never an accident
  assert.deepEqual(take(R.rng(1), 3), [0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
});

test('rng: a text seed is its hash, and the helpers are deterministic too', () => {
  const R = load();
  assert.equal(R.hashStr('reel'), 988367189);
  assert.equal(R.rng('reel')(), R.rng(R.hashStr('reel'))());
  assert.equal(R.seedOf('a', 3, 'tr'), R.hashStr('a|3|tr'));
  const roll = seed => {
    const r = R.rng(seed);
    return [r.int(1, 6), r.range(2, 3), r.pick(['a', 'b', 'c']), load.plain(r.shuffle([1, 2, 3, 4, 5])), r.sign(), r.chance(0.5), r.gauss()];
  };
  assert.deepEqual(roll(7), roll(7));
  assert.deepEqual(roll(7), [1, 2.061958257574588, 'c', [5, 1, 2, 3, 4], -1, false, -0.038958691625816895]);
  const r = R.rng(9);
  for (let i = 0; i < 200; i++) {
    const n = r.int(3, 5);
    assert.ok(n >= 3 && n <= 5 && Number.isInteger(n), `int(3, 5) gave ${n}`);
  }
  assert.deepEqual(load.plain(r.shuffle([1, 2, 3, 4])).sort(), [1, 2, 3, 4], 'shuffle keeps every element');
});

// A tiny narration, as build.py writes it into __VIDEO_META__: three scenes of 4, 5 and 4 s; word times are on the video's timeline.
const NARRATED = {
  scenes: 3,
  sceneDurations: [4, 5, 4],
  narration: {
    scenes: [
      { duration: 4, words: [['Ice', 0.9, 1.1], ['floats.', 1.2, 1.7], ['Ice', 2.0, 2.2], ['is', 2.25, 2.4], ['lighter.', 2.5, 3.2]] },
      { duration: 5, words: [['Tiny', 4.9, 5.2], ['molecules', 5.25, 5.9], ['lock', 6.0, 6.3], ['together.', 6.35, 7.0]] },
      { duration: 4, words: [] },
    ],
  },
};

test('timing: a narration gives every scene its own length', () => {
  const R = load({ meta: NARRATED });
  assert.equal(R.SCENES, 3);
  assert.deepEqual(load.plain(R.SCENE_STARTS), [0, 4, 9, 13]);
  assert.equal(R.DURATION, 13);
  assert.equal(R.sceneAt(3.999), 0);
  assert.equal(R.sceneAt(4), 1, 'a boundary belongs to the scene that starts there');
  assert.equal(R.sceneAt(13), 2);
  assert.deepEqual(load.plain(R.sceneWords(1).map(w => [w.w, w.key, w.t0, w.t1])), [
    ['Tiny', 'tiny', 0.9, 1.2],
    ['molecules', 'molecules', 1.25, 1.9],
    ['lock', 'lock', 2, 2.3],
    ['together.', 'together', 2.35, 3],
  ]);
});

test('timeOf: numbers pass through, word anchors resolve to scene-local seconds', () => {
  const R = load({ meta: NARRATED });
  assert.equal(R.timeOf(0, 1.5), 1.5);
  assert.equal(R.timeOf(0, '2.5'), 2.5);
  assert.equal(R.timeOf(0, null), 0);
  assert.equal(R.timeOf(0, '@ice'), 0.9);
  assert.equal(R.timeOf(0, '@Ice#2'), 2, 'the second occurrence; case does not count');
  assert.equal(R.timeOf(0, '@floats'), 1.2, 'punctuation does not count');
  assert.equal(R.timeOf(0, '@floats.end'), 1.7);
  assert.equal(R.timeOf(0, '@ice+0.4'), 1.3);
  assert.equal(R.timeOf(0, '@ice-0.3'), 0.6);
  assert.equal(R.timeOf(0, '@is lighter.end+0.25'), 3.45, 'a phrase ends when its last word ends');
  assert.equal(R.timeOf(0, '@start'), 0);
  assert.equal(R.timeOf(0, '@end'), 4);
  assert.equal(R.timeOf(1, '@end-1'), 4, 'the second scene lasts 5 s');
  assert.equal(R.timeOf(1, '@tiny molecules'), 0.9, 'scene-local: 4.9 s on the timeline, 0.9 s into the scene');
  assert.equal(R.timeOf(1, '@tiny molecules.end'), 1.9);
  assert.equal(R.timeOf(1, '@together.end'), 3);
});

test('timeOf: an anchor that names nothing throws — an event can move, never vanish', () => {
  const R = load({ meta: NARRATED });
  assert.throws(() => R.timeOf(0, '@water'), /scene 1: the word anchor "@water" matches nothing/);
  assert.throws(() => R.timeOf(0, '@ice#3'), /matches nothing/, 'there is no third "ice"');
  assert.throws(() => R.timeOf(2, '@ice'), /scene 3: .*matches nothing/, 'a scene only hears its own words');
  assert.throws(() => R.timeOf(0, 'soon'), /cannot read the time "soon"/);
  const plain = load({ meta: { scenes: 3, sceneDuration: 4 } }); // no narration manifest
  assert.throws(() => plain.timeOf(0, '@ice'), /needs a narration manifest/);
  assert.equal(plain.timeOf(0, '@end-1'), 3, '@start and @end need no narration');
  assert.deepEqual(load.plain(plain.SCENE_STARTS), [0, 4, 8, 12]);
});
