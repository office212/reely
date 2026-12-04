/**
 * castanatomy.test.js — the anatomy of styles/_cast.js as data: the head's canons (the eye line, the thirds, the eye a
 * fifth of the face, the ears from brow to nose base), the differences of sex and age, the almond lids and the dental
 * arch, the body's figure canons and its clothes, the animals' breed standards. Pure: no browser.
 * Run with `reely selftest castanatomy` (or `node --test tests/unit/castanatomy.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const R = load({ files: ['styles/_models.js', 'styles/_gltf.js', 'styles/_cast.js'] }),
  C = R.real.cast;

test('the head follows the canons: the eye line halves the head, the thirds, the eye a fifth of the face, the ears brow to nose', () => {
  const K = C.CANON,
    y = mm => 0.655 + mm * C.MM;
  assert.ok(Math.abs(C.EYE.y - (0.655 + 1.45) / 2) < 0.002, 'the eye line at half the head');
  for (const t of [K.trichion - K.glabella, K.glabella - K.subnasale, K.subnasale]) assert.ok(Math.abs(t - 62) <= 4, `a third of the face: ${t} mm`);
  const faceW = 2 * K.zygion[0],
    eyeW = K.exocanthion - K.endocanthion;
  assert.ok(Math.abs(eyeW / faceW - 1 / 5) < 0.03, 'the eye is a fifth of the face');
  assert.ok(Math.abs(2 * K.endocanthion - eyeW) <= 3, 'the eyes are an eye apart');
  assert.ok(Math.abs(K.earTop - K.brow) < 6 && Math.abs(K.earLobe - K.subnasale) < 4, 'the ear spans brow to nose base');
  assert.ok(Math.abs(C.MOUTH.y - y(K.stomion)) < 1e-3 && C.MOUTH.y < y(K.subnasale));
});

test('a woman and a man differ where real faces do; a child has a larger cranium; an elder is lined', () => {
  const hp = k => C.headParts(C.humanSpec(k, {})),
    man = hp('man'),
    woman = hp('woman'),
    brow = h => h.parts.find(p => p.rot && p.rot[2] === -0.1 && p.mirror && !p.cut && p.s === 'ell').r[1],
    jaw = h => h.parts.find(p => p.s === 'ell' && !p.cut && !p.paint && Math.abs(p.at[1] - 0.79) < 0.02).r[0];
  assert.ok(brow(man) > brow(woman), 'a heavier brow ridge on a man');
  assert.ok(jaw(man) > jaw(woman), 'a wider jaw on a man');
  const lipH = h => h.parts.filter(p => p.lip).reduce((s, p) => s + p.r[1], 0);
  assert.ok(lipH(woman) > lipH(man), 'fuller lips on a woman');
  assert.ok(lipH(hp('elder')) < lipH(man), 'thinner lips with age');
  assert.ok(C.headSpan(C.humanSpec('child', {})) > C.headSpan(C.humanSpec('man', {})), "a child's cranium is larger against its face");
  assert.ok(hp('elder').warp && !man.warp, 'an old forehead is lined');
});

test('the lids open as an almond and the teeth sit on an arch inside the lips', () => {
  assert.ok(C.lidEdge(0, true) < Math.PI / 2 - 0.3 && C.lidEdge(0, false) > Math.PI / 2 + 0.4);
  assert.ok(Math.abs(C.lidEdge(C.LID.span, true) - C.lidEdge(C.LID.span, false)) < 1e-9, 'the corners meet');
  assert.ok(C.lidEdge(C.LID.span, true, 1) < C.lidEdge(-C.LID.span, true, 1), 'the outer corner is higher');
  for (let ph = -1.4; ph <= 1.4; ph += 0.2) assert.ok(C.lidEdge(ph, true) <= C.lidEdge(ph, false) + 1e-9, 'never crossed');
  const up = C.dentalArch(true),
    lo = C.dentalArch(false);
  assert.equal(up.length, 7);
  assert.ok(up[0].z > up[6].z + 0.1, 'the molars are far behind the incisors');
  assert.ok(up[6].x > up[0].x, 'the arch widens toward the back');
  assert.ok(lo[0].z < up[0].z, 'the lower incisors behind the upper (the overjet)');
  assert.ok(up[0].z + up[0].d / 2 < C.MOUTH.z, 'inside the lips');
  assert.ok(up[0].y - up[0].h / 2 < C.MOUTH.y, 'the upper incisors show under a parted lip');
  assert.deepEqual(load.plain(C.dentalArch(true)), load.plain(C.dentalArch(true)));
});

test('the body follows the figure canons and every person is dressed', () => {
  for (const k of ['man', 'woman', 'elder', 'child']) {
    const bp = C.bodyParts(C.humanSpec(k, {})),
      names = bp.garments.map(g => g.name);
    assert.ok(names.includes('shoes') && (names.includes('dress') || (names.includes('top') && names.includes('bottom'))), `${k} wears ${names}`);
    for (const g of bp.garments) assert.ok(R.real.sculpt({ band: true, res: 40, min: g.min, max: g.max, parts: g.parts }).position.length > 0, `${k} ${g.name}`);
  }
  const sp = C.humanSpec('man', {}),
    bp = C.bodyParts(sp),
    wrist = bp.parts.find(p => p.g === 'armLow' && p.s === 'cap').to[1];
  assert.ok(Math.abs(wrist / sp.H - C.BODY.adult.wrist) < 0.01 && Math.abs(bp.shY / sp.H - C.BODY.adult.shoulder) < 0.01);
  assert.ok(C.BODY.hipW[1] > C.BODY.acromion[1] && C.BODY.hipW[0] < C.BODY.acromion[0], "a woman's hips are wider than her shoulders");
});

test('animals from their breed standards: jointed legs, paws or hooves, lids, a tail', () => {
  const dog = C.animalParts('dog', {}),
    horse = C.animalParts('horse', {}),
    top = A => A.body.parts.filter(p => !p.cut && !p.paint).reduce((m, p) => Math.max(m, p.at[1] + (p.s === 'sph' ? p.r : p.s === 'ell' ? p.r[1] : 0)), 0);
  assert.ok(Math.abs(top(dog) - C.BREED.dog.withers) < 0.06, `the dog's withers: ${top(dog)}`);
  assert.ok(dog.body.parts.filter(p => p.limb === 0).length >= 8, 'a foreleg of joints, not a tube');
  assert.ok(horse.body.parts.some(p => p.color === '#2a2420'), 'hooves');
  for (const k of ['dog', 'cat', 'horse']) assert.ok(C.animalParts(k, {}).eyes.lid, `${k} has lids`);
  assert.ok(dog.tail && horse.tail, 'tails');
});
