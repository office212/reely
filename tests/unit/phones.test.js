/**
 * phones.test.js — stage 13's lip-sync from phonemes (modules/kinetic.js), without a browser: espeak-ng's phonemes as
 * visemes (p b m close the lips, f v put the lower lip on the teeth, s z S Z on the teeth, u: and w round, i: spread, a
 * open; a diphthong turns half way), the lips 30 ms ahead of the sound, a vowel as open as the voice is loud, and the mouth
 * of a scene that carries phonemes in its narration (S.phones) read from them first; the cast's rig takes the phoneme's
 * own consonant. Run with `reely selftest phones` (or `node --test tests/unit/phones.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const ph = list => list.map(([p, t0, t1]) => ({ p, t0, t1 }));
// "Maybe five blue moons" as espeak-ng says it (the phonemes as tools/align.py writes them)
const MAYBE = ph([
  ['m', 1.0, 1.08], ['eI', 1.08, 1.25], ['b', 1.25, 1.31], ['i', 1.31, 1.4],
  ['f', 1.45, 1.55], ['aI', 1.55, 1.8], ['v', 1.8, 1.88],
  ['b', 1.9, 1.96], ['l', 1.96, 2.02], ['u:', 2.02, 2.2],
  ['m', 2.25, 2.33], ['u:', 2.33, 2.5], ['n', 2.5, 2.56], ['z', 2.56, 2.7],
]);

test('every phoneme has a mouth: closed, the teeth, round, wide and open', () => {
  const K = load({ files: ['styles/_kit.js', 'styles/flat.js'] }).kinetic,
    at = t => K.visemePhone(MAYBE, t - 0.03, null); // the lips lead by 30 ms: ask for the instant the sound is at t
  assert.equal(at(1.04).shape, 'closed', 'm closes the lips');
  assert.equal(at(1.28).shape, 'closed', 'b closes the lips');
  assert.equal(at(1.5).cons, 'fv', 'f: the lower lip on the teeth');
  assert.equal(at(1.84).cons, 'fv', 'v too');
  assert.equal(at(2.1).shape, 'round', 'u: rounds the lips');
  assert.equal(at(2.6).cons, 'teeth', 'z on the teeth');
  assert.equal(at(1.6).shape, 'open', 'aI opens…');
  assert.equal(at(1.75).shape, 'wide', '…and spreads in its second half');
  assert.equal(at(1.12).shape, 'wide', 'eI is spread');
  assert.equal(K.visemePhone(MAYBE, 0.5, null), null, 'nothing before the first phoneme');
  assert.equal(K.visemePhone(MAYBE, 1.42 - 0.03, null), null, 'nothing in a gap between phonemes');
  // stress and length marks a phoneme may carry fall back to its bare name
  assert.equal(K.phoneOf("a#")[0], 'open');
  assert.equal(K.phoneOf('O2')[0], 'round');
  assert.equal(K.phoneOf('r-')[0], 'open');
});

test('the lips lead the sound by 30 ms, and a vowel opens as wide as the voice is loud', () => {
  const K = load({ files: ['styles/_kit.js', 'styles/flat.js'] }).kinetic;
  assert.equal(K.visemePhone(MAYBE, 1.06, null).phone, 'eI', '30 ms before eI sounds, the mouth is already on it');
  const soft = K.visemePhone(MAYBE, 2.1, 0.1).open,
    loud = K.visemePhone(MAYBE, 2.1, 1).open;
  assert.ok(loud > soft + 0.2, `a loud u: is more open (${loud}) than a soft one (${soft})`);
  const a = K.visemePhone(MAYBE, 1.6, null).open,
    b = K.visemePhone(MAYBE, 1.56, null).open;
  assert.ok(a > b, 'without audio a vowel opens on a sine over its length');
  assert.equal(K.visemePhone(MAYBE, 1.02, 1).open, 0, 'a closed consonant stays closed however loud');
});

test("a scene's mouth reads its phonemes first: the letters and the level only without them", () => {
  const meta = {
    scenes: 1,
    title: 'Lips',
    style: 'flat',
    narration: { scenes: [{ duration: 4, words: [['Maybe', 1, 1.4], ['five', 1.45, 1.88], ['blue', 1.9, 2.2], ['moons.', 2.25, 2.7]], phones: MAYBE.map(x => [x.p, x.t0, x.t1]) }] },
  };
  const R = load.context({ meta, files: ['styles/_kit.js', 'styles/flat.js'] }).Reel;
  R.video({ scenes: [{ bg: 'day', title: 'A', say: 'Maybe five blue moons.' }] });
  const phones = R.scenePhones(0);
  assert.equal(phones.length, MAYBE.length, 'Reel.scenePhones (S.phones): the scene-local phonemes of the manifest');
  assert.deepEqual(load.plain(phones[0]), { p: 'm', t0: 1, t1: 1.08 });
  const mouth = R.kinetic.mouthOf({ start: 0, words: R.sceneWords(0), phones });
  assert.equal(mouth(1.03).shape, 'closed', '"maybe": m');
  assert.equal(mouth(1.48).cons, 'fv', '"five": f');
  assert.equal(mouth(2.08).shape, 'round', '"blue": u:');
  assert.equal(mouth(0.3), null, 'silent before the first word');
  // the letters still speak without phonemes
  const plain = load.context({ meta: { ...meta, narration: { scenes: [{ duration: 4, words: meta.narration.scenes[0].words }] } }, files: ['styles/_kit.js', 'styles/flat.js'] }).Reel;
  plain.video({ scenes: [{ bg: 'day', title: 'A', say: 'Maybe five blue moons.' }] });
  assert.equal(plain.scenePhones(0).length, 0, 'no phonemes in an older manifest');
  assert.ok(plain.kinetic.mouthOf({ start: 0, words: plain.sceneWords(0), phones: [] })(1.2), 'the letters move the mouth');
});

test("the cast's rig takes the phoneme's own consonant (f on the lower lip) over the letters'", () => {
  const R = load({ files: ['styles/_kit.js', 'styles/_cast.js'] }),
    C = R.real && R.real.cast;
  assert.ok(C && C.faceAt, 'the cast is loaded');
  // the word's letters say "x" here (no consonant), the phoneme says f: the rig follows the phoneme
  const rig = { mouth: () => ({ shape: 'open', open: 0.1, cons: 'fv' }), words: [{ w: 'xxxx', t0: 0, t1: 1 }], seed: 1, blink: false, micro: false },
    w = C.faceAt(rig, 0.5).weights;
  assert.ok(w.mouthFV > 0.9, `the lower lip on the teeth: mouthFV ${w.mouthFV}`);
  const rig2 = { mouth: () => ({ shape: 'open', open: 0.1, cons: null }), words: [{ w: 'ffff', t0: 0, t1: 1 }], seed: 1, blink: false, micro: false },
    w2 = C.faceAt(rig2, 0.5).weights;
  assert.ok(!(w2.mouthFV > 0.1), 'a phoneme with no consonant is not overruled by the letters');
});
