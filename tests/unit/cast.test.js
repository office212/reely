/**
 * cast.test.js — the pure parts of styles/_cast.js and styles/_gltf.js: the specs and the mesh generator (deterministic,
 * vertex counts in range, the narrow band the same as the full grid near the surface), the facial rig (viseme → weights,
 * consonants, seeded blinks, expressions cross-faded, the voice's mouth winning over the expression's), the blendshape
 * fields (the jaw drops the chin, leaves the brow), and a model's morph names mapped onto the rig.
 * Run with `reely selftest cast` (or `node --test tests/unit/cast.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const R = load({ files: ['styles/_models.js', 'styles/_gltf.js', 'styles/_cast.js'] }),
  C = R.real.cast;

test('the cast is registered, with a height per member; a child is shorter than an adult', () => {
  for (const n of ['man', 'woman', 'elder', 'child', 'dog', 'cat', 'horse']) assert.ok(R.real.subjects[n] && R.real.subjects[n].cast, n);
  assert.ok(C.humanSpec('child', {}).H < 1.4 && C.humanSpec('man', {}).H > 1.7);
  assert.ok(C.humanSpec('man', { age: 70 }).hair.color !== C.humanSpec('man', {}).hair.color, 'age greys the hair');
  assert.equal(C.humanSpec('woman', { tone: 'deep' }).skin, C.TONES.deep);
  assert.deepEqual(load.plain(C.humanSpec('man', { build: 'heavy' })), load.plain(C.humanSpec('man', { build: 'heavy' })));
});

test('the mesh generator is deterministic and its vertex counts are in range', () => {
  const sp = C.humanSpec('woman', {}),
    hp = C.headParts(sp),
    def = { band: true, res: 36, min: hp.min, max: hp.max, parts: hp.parts },
    a = R.real.sculpt(def),
    b = R.real.sculpt(def);
  assert.deepEqual(Array.from(a.position), Array.from(b.position));
  assert.deepEqual(Array.from(a.index), Array.from(b.index));
  const n = a.position.length / 3;
  assert.ok(n > 1500 && n < 8000, `head at res 36: ${n} vertices`);
  // the narrow band gives the same mesh as the full grid (the same vertices, within 2 % of a cell: the culled parts)
  const full = R.real.sculpt(Object.assign({}, def, { band: false })),
    cell = Math.max(...hp.max.map((v, i) => v - hp.min[i])) / 36;
  assert.equal(full.position.length, a.position.length);
  assert.deepEqual(Array.from(full.index), Array.from(a.index));
  for (let i = 0; i < a.position.length; i++) assert.ok(Math.abs(full.position[i] - a.position[i]) < cell * 0.02, `vertex coordinate ${i}`);
  const body = R.real.sculpt(Object.assign({ band: true, res: 32 }, C.bodyParts(C.humanSpec('man', {}))));
  assert.ok(body.position.length / 3 > 500, 'a body');
  for (const k of ['dog', 'cat', 'horse']) assert.ok(R.real.sculpt(Object.assign({ band: true }, C.animalParts(k, {}).head, { res: 24 })).position.length > 0, k);
});

test('blendshape weights from a viseme track', () => {
  assert.deepEqual(load.plain(C.visemeWeights(null)), {});
  assert.equal(C.visemeWeights({ shape: 'closed', open: 0 }).mouthClose, 1);
  const open = C.visemeWeights({ shape: 'open', open: 1 });
  assert.ok(open.jawOpen > 0.7);
  assert.ok(C.visemeWeights({ shape: 'round', open: 0.5 }).mouthRound > 0.5);
  assert.ok(C.visemeWeights({ shape: 'wide', open: 0.5 }).mouthWide > 0.5);
  assert.equal(C.visemeWeights({ shape: 'open', open: 1 }, 'fv').mouthFV, 1);
  assert.ok(C.visemeWeights({ shape: 'open', open: 1 }, 'teeth').mouthTeeth > 0.5);
  const words = [{ w: 'five', t0: 1, t1: 1.4 }];
  assert.equal(C.consonantAt(words, 1.01), 'fv');
  assert.equal(C.consonantAt(words, 2), null);
  // through faceAt: the mouth over a word, at rest outside it; smoothing never overshoots
  const mouth = t => (t >= 1 && t < 1.4 ? { shape: 'open', open: 1 } : null),
    rig = { mouth, words: [{ w: 'ah', t0: 1, t1: 1.4 }], blink: false };
  assert.ok(C.faceAt(rig, 1.2).weights.jawOpen > 0.7);
  assert.equal(C.faceAt(rig, 3).weights.jawOpen || 0, 0);
  for (let t = 0; t < 2; t += 0.01) for (const v of Object.values(C.faceAt(rig, t).weights)) assert.ok(v >= 0 && v <= 1);
  // the voice's mouth wins over a held smile's mouth channels, the smile stays
  const both = C.faceAt(Object.assign({}, rig, { face: { smile: 0.6, mouthClose: 1 } }), 1.2).weights;
  assert.ok(both.smile > 0.5 && both.mouthClose < 0.2);
});

test('blinks are seeded, 2–5 s apart, and closed only briefly', () => {
  const at = t => C.blinkAt(t, 42);
  assert.equal(at(7.3), C.blinkAt(7.3, 42));
  let closed = 0,
    blinks = 0,
    was = false;
  for (let t = 0; t < 60; t += 0.01) {
    const b = at(t) > 0.9;
    if (b) closed++;
    if (b && !was) blinks++;
    was = b;
  }
  assert.ok(blinks >= 12 && blinks <= 30, `${blinks} blinks a minute`);
  assert.ok(closed / 6000 < 0.06, 'the eyes are mostly open');
  const sum = seed => Array.from({ length: 2000 }, (_, i) => C.blinkAt(i * 0.01, seed)).reduce((x, y) => x + y, 0);
  assert.notEqual(sum(1), sum(2), 'another seed blinks at other times');
});

test('act expressions cross-fade; the jaw field drops the chin and leaves the brow', () => {
  const track = [[0, 'idle'], [1, 'wow'], [3, 'wave']];
  assert.equal(C.expressionAt(track, 0.5).browUp || 0, 0);
  assert.ok(C.expressionAt(track, 1.5).browUp > 0.9);
  const mid = C.expressionAt(track, 3.15);
  assert.ok(mid.smile > 0 && mid.smile < 0.85, 'half way into the smile');
  const chin = C.morphAt('jawOpen', 0, 0.72, 0.25),
    brow = C.morphAt('jawOpen', 0.1, 1.13, 0.28),
    lip = C.morphAt('jawOpen', 0, 0.84, 0.33);
  assert.ok(chin[1] < -0.03, 'the chin goes down');
  assert.ok(Array.from(brow).every(v => Math.abs(v) < 1e-9), 'the brow stays');
  assert.ok(Math.abs(lip[1]) < 0.005, 'the upper lip stays');
  assert.ok(C.morphAt('smile', 0.075, 0.82, 0.3)[1] > 0.01, 'a smile lifts the corners');
});

test('a model file: its morph names are found for the rig', () => {
  const m = load.plain(R.real.gltf.rigMap(['jawOpen', 'eyeBlinkLeft', 'eyeBlinkRight', 'mouthSmileLeft', 'mouthSmileRight', 'viseme_O']));
  assert.deepEqual(m.jawOpen, ['jawOpen']);
  assert.deepEqual(m.smile, ['mouthSmileLeft', 'mouthSmileRight']);
  assert.deepEqual(m.mouthRound, ['viseme_O']);
  assert.deepEqual(m.blinkL, ['eyeBlinkLeft']);
  assert.equal(m.browUp, undefined);
});

test('stage 5: phrases, a breath before each, blinks at their ends, a gaze that leaves at a phrase start', () => {
  const words = [['I', 0.9, 1.0], ['wanted', 1.05, 1.4], ['to', 1.45, 1.55], ['say.', 1.6, 1.9], ['It', 2.4, 2.5], ['took', 2.55, 2.8], ['me', 2.85, 2.95], ['long.', 3.0, 3.4]].map(([w, t0, t1]) => ({ w, t0, t1 }));
  const P = C.phrasesOf(words);
  assert.equal(P.length, 2);
  assert.ok(C.inhaleAt(words, 2.33) > 0.8 && C.inhaleAt(words, 1.3) === 0, 'a breath in the pause before a phrase, none inside one');
  for (const [c] of C.speechBlinks(words, 6)) assert.ok(P.some(p => c - p.t1 > 0.05 && c - p.t1 < 0.3), `a speaker's blink just after a phrase: ${c}`);
  const plan = C.blinkPlan(6, 60);
  assert.deepEqual(plan, C.blinkPlan(6, 60), 'the blink plan is a pure function of its seed');
  const g = C.conversationGaze(words, 6);
  assert.equal(g[0][1], 'camera');
  for (let i = 1; i < g.length; i += 2) assert.ok(Array.isArray(g[i][1]) && g[i + 1][1] === 'camera', 'every glance away comes back to the lens');
  const m = C.microAt(5, 6, null).weights;
  assert.ok(m.smile >= 0 && m.browUp >= 0 && m.browDown >= 0 && m.squint >= 0 && !('jawOpen' in m), 'a listener drifts, no breath before words');
});

test('stage 6: a skirt swings on the hips, a turning skirt flares, creases fold up as a joint bends, sleeves fit the arm', () => {
  const xs = [];
  for (let k = 0; k <= 400; k++) xs.push(C.clothAt(k / 10, 7, { drop: 0.5 }).x);
  assert.deepEqual(xs, Array.from({ length: 401 }, (_, k) => C.clothAt(k / 10, 7, { drop: 0.5 }).x), 'the swing is a pure function of time');
  const mx = Math.max(...xs.map(Math.abs));
  assert.ok(mx > 0.0005 && mx < 0.02, `a standing skirt sways a few millimetres as the weight shifts: ${(mx * 1000).toFixed(2)} mm`);
  const still = C.clothAt(5, 7, { drop: 0.5, spin: 0 }),
    turn = C.clothAt(5, 7, { drop: 0.5, spin: 180 });
  assert.ok(still.flare === 0 && turn.flare > 0.05 && turn.twist < 0, 'a turning skirt flares out and trails the turn');
  assert.ok(C.clothAt(5, 7, { drop: 0.5, spin: 90 }).flare < turn.flare / 3, 'the flare grows with the square of the turn');
  const rest = C.creaseAt([0, 0, 0, 0, 0, 0]),
    bent = C.creaseAt([1.4, 0, 0, 0, 0, 0]);
  assert.ok(rest.every(v => v > 0) && bent[0] > 0.9 && bent[1] === rest[1], 'a garment keeps a little crease and folds up as its joint bends');
  // a straight limb along y: the band peaks at the joint and on its inner side
  const pts = [], joint = { id: 1, at: [0, 0, 0], axis: [0, -1, 0], fwd: [0, 0, 1], width: 0.07, inner: 1 };
  for (const y of [0.2, 0, -0.02]) for (const z of [0.04, -0.04]) pts.push([0, y, z]);
  const cv = C.creaseVerts(pts, () => 1, [joint]);
  assert.equal(cv[0 * 4], 0, 'far from the joint: no crease');
  assert.ok(cv[2 * 4 + 1] > cv[3 * 4 + 1], 'the inner side folds more than the outer');
  // a sleeve wraps the T-shirt's sleeve, then closes onto the arm and runs to the wrist
  const arm = [], shirt = [];
  for (let s = 0; s <= 0.6; s += 0.005) for (let a = 0; a < 24; a++) arm.push([s, 0.04 * Math.cos((a / 24) * 2 * Math.PI), 0.04 * Math.sin((a / 24) * 2 * Math.PI)]);
  for (let s = 0; s <= 0.18; s += 0.005) for (let a = 0; a < 24; a++) shirt.push([s, 0.055 * Math.cos((a / 24) * 2 * Math.PI), 0.055 * Math.sin((a / 24) * 2 * Math.PI)]);
  const rings = C.sleeveRings(arm, shirt, 0, 0.18, 0.58, 0.3);
  assert.ok(rings[0].r.every(r => r >= 0.054), 'it starts over the T-shirt sleeve');
  const last = rings[rings.length - 1];
  assert.ok(last.s > 0.55 && last.r.every(r => r > 0.045 && r < 0.06), `it ends at the wrist, eased over the arm: ${last.r[0].toFixed(3)}`);
});
