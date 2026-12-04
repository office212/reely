/**
 * makehuman.test.js — the pure parts of the MakeHuman cast in styles/_cast.js: MakeHuman's macro weighting (age, the
 * three-level split, the ethnic mix from a tone) and the rig channels → expression units.
 * Run with `reely selftest makehuman` (or `node --test tests/unit/makehuman.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const R = load({ files: ['styles/_models.js', 'styles/_gltf.js', 'styles/_cast.js'] }),
  C = R.real.cast;
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test('years → MakeHuman age value, and the age split (no baby: the youngest shape is 10 years)', () => {
  near(C.mhAgeValue(1), 0);
  near(C.mhAgeValue(10), 0.1875);
  near(C.mhAgeValue(25), 0.5);
  near(C.mhAgeValue(90), 1);
  const a25 = C.mhAges(0.5);
  near(a25.young, 1);
  near(a25.child + a25.old, 0);
  const a8 = C.mhAges(C.mhAgeValue(8)); // clamped to 10 years: all child
  near(a8.child, 1, 1e-4); // MakeHuman's own 5.333 for 1 / 0.1875
  const a74 = C.mhAges(C.mhAgeValue(74));
  near(a74.young + a74.old, 1);
  assert.ok(a74.old > 0.7 && a74.old < 0.8);
});

test('the three-level split sums to 1 and is MakeHuman\'s', () => {
  for (const x of [0, 0.2, 0.5, 0.7, 1]) {
    const l = C.mhLevels(x);
    near(l.min + l.average + l.max, 1);
  }
  near(C.mhLevels(0.75).max, 0.5);
  near(C.mhLevels(0.25).min, 0.5);
  near(C.mhLevels(0.5).average, 1);
});

test('the ethnic mix follows the tone, sums to 1, and options.ethnicity wins', () => {
  const fair = C.ethnicMix({ tone: 'fair' }, '#eac3a6'),
    deep = C.ethnicMix({ tone: 'deep' }, '#43291b');
  near(fair.african + fair.asian + fair.caucasian, 1);
  assert.ok(fair.caucasian > 0.8 && deep.african > 0.8);
  assert.deepEqual(load.plain(C.ethnicMix({ tone: 'deep', ethnicity: 'asian' }, '#43291b')), { african: 0, asian: 1, caucasian: 0 });
  const hex = C.ethnicMix({ tone: '#45291c' }, '#45291c'); // a hex tone: the nearest named tone
  assert.ok(hex.african > 0.8);
});

const TARGETS = [];
for (const g of ['female', 'male'])
  for (const a of ['child', 'young', 'old']) {
    for (const e of ['african', 'asian', 'caucasian']) TARGETS.push({ name: `${e}-${g}-${a}`, ethnic: e, gender: g, age: a });
    for (const u of ['averagemuscle-minweight', 'averagemuscle-maxweight', 'maxmuscle-averageweight']) TARGETS.push({ name: `universal-${g}-${a}-${u}` });
  }
TARGETS.push({ name: 'expr-mouth-open', expression: 'mouth-open' });
const W = (m) => Object.fromEntries(load.plain(C.macroWeights(TARGETS, m)).map((w, i) => [TARGETS[i].name, w]).filter(([, w]) => w));

test('macro weights: gender × age × ethnicity, as humanmodifier.py weighs them', () => {
  const w = W({ gender: 1, age: 0.5, ethnic: { african: 0.2, asian: 0.3, caucasian: 0.5 }, weight: 0.5, muscle: 0.5 });
  assert.deepEqual(Object.keys(w).sort(), ['african-male-young', 'asian-male-young', 'caucasian-male-young']);
  near(w['caucasian-male-young'], 0.5);
  const sum = Object.values(W({ gender: 0.3, age: 0.7, ethnic: { african: 0.1, asian: 0.2, caucasian: 0.7 }, weight: 0.5, muscle: 0.5 })).reduce((a, b) => a + b, 0);
  near(sum, 1); // the race targets of every gender × age corner add up to one
  assert.equal(W({ gender: 1, age: 0.5, ethnic: { african: 0, asian: 0, caucasian: 1 }, weight: 0.5, muscle: 0.5 })['expr-mouth-open'], undefined);
});

test('macro weights: weight and muscle; a corner the asset lacks is its muscle target plus its weight target', () => {
  const w = W({ gender: 1, age: 0.5, ethnic: { african: 0, asian: 0, caucasian: 1 }, weight: 0.9, muscle: 0.5 });
  near(w['universal-male-young-averagemuscle-maxweight'], 0.8);
  const both = W({ gender: 1, age: 0.5, ethnic: { african: 0, asian: 0, caucasian: 1 }, weight: 0.75, muscle: 0.75 });
  // max muscle 0.5 × max weight 0.5 = 0.25 (missing corner) → +0.25 to each of its sides; plus the exact sides 0.25 each
  near(both['universal-male-young-maxmuscle-averageweight'], 0.5);
  near(both['universal-male-young-averagemuscle-maxweight'], 0.5);
});

test('the cast members map to MakeHuman macros: a woman is female, an elder old, a child a child', () => {
  assert.equal(C.mhMacro('woman', {}).gender, 0);
  assert.equal(C.mhMacro('man', {}).gender, 1);
  assert.ok(C.mhAges(C.mhMacro('elder', {}).age).old > 0.7);
  near(C.mhAges(C.mhMacro('child', {}).age).child, 1, 1e-4);
  assert.ok(C.mhMacro('man', { build: 'heavy' }).weight > 0.9 && C.mhMacro('man', { build: 'slim' }).weight < 0.2);
});

test('rig channels → expression units: visemes, blinks, brows, smile', () => {
  const u = load.plain(C.mhUnitWeights({ jawOpen: 1, blinkL: 0.5, smile: 1, browUp: 1, mouthRound: 1 }));
  near(u['mouth-open'], 0.85);
  near(u['eye-left-closure'], 0.5);
  assert.equal(u['eye-right-closure'], undefined);
  assert.ok(u['mouth-corner-puller'] > 0.7 && u['mouth-elevation'] > 0.3);
  assert.ok(u['eyebrows-left-up'] > 0 && u['eyebrows-right-up'] > 0);
  assert.ok(u['mouth-pursing'] > 0 && u['mouth-protusion'] > 0);
  for (const v of Object.values(u)) assert.ok(v >= 0 && v <= 1);
  // every channel of the rig maps to units
  for (const ch of C.RIG) assert.ok(C.MH_UNITS[ch], ch);
});
