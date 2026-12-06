/**
 * vitruvian.test.js — the pure parts of the Vitruvian cast in styles/_cast.js: the rig's channels → the ARKit / viseme
 * blendshapes of assets/vitruvian/<member>.glb, the tone's place between the light and the dark albedo, and which body a
 * person gets (Vitruvian, MakeHuman with options.base: 'makehuman', the sculpt).
 * Run with `reely selftest vitruvian` (or `node --test tests/unit/vitruvian.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const R = load({ files: ['styles/_models.js', 'styles/_gltf.js', 'styles/_cast.js'] }),
  C = R.real.cast;
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

// the names tools/vitruvian.py bakes (ARKIT + VISEMES there)
const ARKIT = 'browDownLeft browDownRight browInnerUp browOuterUpLeft browOuterUpRight cheekPuff cheekSquintLeft cheekSquintRight eyeBlinkLeft eyeBlinkRight eyeLookDownLeft eyeLookDownRight eyeLookInLeft eyeLookInRight eyeLookOutLeft eyeLookOutRight eyeLookUpLeft eyeLookUpRight eyeSquintLeft eyeSquintRight eyeWideLeft eyeWideRight jawForward jawLeft jawRight jawOpen mouthClose mouthDimpleLeft mouthDimpleRight mouthFrownLeft mouthFrownRight mouthFunnel mouthLeft mouthLowerDownLeft mouthLowerDownRight mouthPressLeft mouthPressRight mouthPucker mouthRight mouthRollLower mouthRollUpper mouthShrugLower mouthShrugUpper mouthSmileLeft mouthSmileRight mouthStretchLeft mouthStretchRight mouthUpperUpLeft mouthUpperUpRight noseSneerLeft noseSneerRight tongueOut'.split(' '),
  VISEMES = 'PP FF TH DD kk CH SS nn RR aa E I O U'.split(' ').map(v => 'viseme_' + v);

test('every rig channel drives blendshapes the tool bakes (ARKit 52 + Oculus visemes)', () => {
  assert.equal(ARKIT.length, 52);
  for (const ch of C.RIG) assert.ok(C.VIT_RIG[ch], `channel ${ch} has no Vitruvian mapping`);
  for (const ch in C.VIT_RIG) for (const n in C.VIT_RIG[ch]) assert.ok(ARKIT.includes(n) || VISEMES.includes(n), `${ch} → ${n}: not a baked name`);
});

test('vitWeights: weights scale, add up and clamp to 0…1; nothing for silence', () => {
  assert.equal(JSON.stringify(C.vitWeights({})), '{}');
  const w = C.vitWeights({ blinkL: 0.5, smile: 1, squint: 1 });
  near(w.eyeBlinkLeft, 0.5);
  assert.equal(w.eyeBlinkRight, undefined);
  near(w.mouthSmileLeft, 0.85);
  near(w.eyeSquintLeft, 0.95); // squint's 0.8 + smile's 0.15
  const all = C.vitWeights(Object.fromEntries(C.RIG.map(k => [k, 1])));
  for (const n in all) assert.ok(all[n] >= 0 && all[n] <= 1, n);
});

test('tone → light / dark mix: monotone in darkness, 0 at the light albedo, 1 at the dark one', () => {
  near(C.vitToneMix('#d9ab93'), 0);
  near(C.vitToneMix('#6b4532'), 1);
  near(C.vitToneMix('#ffffff'), 0);
  near(C.vitToneMix('#000000'), 1);
  const order = ['porcelain', 'fair', 'light', 'medium', 'olive', 'tan', 'brown', 'dark', 'deep'].map(t => C.vitToneMix(C.TONES[t]));
  for (let i = 1; i < order.length; i++) assert.ok(order[i] >= order[i - 1], `tone ${i} lighter than ${i - 1}`);
  assert.ok(order[order.length - 1] === 1 && order[0] === 0);
});

test('which body: Vitruvian when its GLB is parsed, MakeHuman / sculpt on request, an adult under 14 is not Vitruvian', () => {
  assert.equal(C.useVitruvian('woman', {}), false); // nothing parsed in node
  R.real.gltf.parsed[C.vitFile('woman')] = { scene: {} };
  R.real.gltf.parsed[C.vitFile('child')] = { scene: {} };
  try {
    assert.equal(C.useVitruvian('woman', {}), true);
    assert.equal(C.useVitruvian('woman', { base: 'makehuman' }), false);
    assert.equal(C.useVitruvian('woman', { body: 'sculpt' }), false);
    assert.equal(C.useVitruvian('woman', { age: 9 }), false);
    assert.equal(C.useVitruvian('child', { age: 9 }), true);
    assert.equal(C.useVitruvian('dog', {}), false);
    assert.equal(C.VIT_MEMBERS.join(' '), 'man woman elder child');
  } finally {
    delete R.real.gltf.parsed[C.vitFile('woman')];
    delete R.real.gltf.parsed[C.vitFile('child')];
  }
});

test('validate: options.base is vitruvian, makehuman or sculpt', () => {
  const sc = { say: '' };
  assert.equal(C.validate({ object: 'man', options: { base: 'makehuman' } }, sc, 'scene 1').length, 0);
  const bad = C.validate({ object: 'man', options: { base: 'mannequin' } }, sc, 'scene 1');
  assert.equal(bad.length, 1);
  assert.match(bad[0], /options\.base "mannequin"/);
});

test('build is a body morph: the trunk most, the limbs less, the head, hands and feet not at all; average changes nothing', () => {
  const g = C.vitBuildGain;
  for (const b of ['DEF-spine003', 'DEF-thigh.L'.replace('.', ''), 'DEF-forearmL', 'DEF-head', 'DEF-handL', 'DEF-footL']) assert.equal(g(b, 0.45), 0, b);
  assert.ok(g('DEF-spine002', 0.85) > g('DEF-thighL', 0.85) && g('DEF-thighL', 0.85) > g('DEF-shinL', 0.85) && g('DEF-shinL', 0.85) > 0);
  assert.ok(g('DEF-upper_armL', 0.15) < 0, 'slim pulls in');
  for (const b of ['DEF-spine006', 'DEF-spine004', 'DEF-handL', 'DEF-footL', 'DEF-f_index01L']) assert.equal(g(b, 0.85), 0, b);
  assert.ok(C.vitBellyGain('DEF-spine001', 0.85) > 0 && C.vitBellyGain('DEF-spine001', 0.15) === 0 && C.vitBellyGain('DEF-thighL', 0.85) === 0);
});
