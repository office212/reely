/**
 * stylized.test.js — the stylized people (styles/_cast.js, options.base: 'stylized'): the hair-set piece each style puts
 * on a member, the outfit painted by bone region (sleeves, a coat over the hips, a dress and a skirt over tights, shoes),
 * and the options the body refuses with the ones it takes. Run with `reely selftest stylized`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const R = load({ files: ['styles/_models.js', 'styles/_gltf.js', 'styles/_cast.js'] }),
  C = R.real.cast;

test('a hair style → a piece of the pack\'s hair set (the buzz cut by sex, bald none)', () => {
  assert.equal(C.styHairPiece('man', 'short'), 'Hair_SimpleParted');
  assert.equal(C.styHairPiece('woman', 'long'), 'Hair_Long');
  assert.equal(C.styHairPiece('woman', 'bun'), 'Hair_Buns');
  assert.equal(C.styHairPiece('man', 'buzz'), 'Hair_Buzzed');
  assert.equal(C.styHairPiece('woman', 'buzz'), 'Hair_BuzzedFemale');
  assert.equal(C.styHairPiece('man', 'bald'), null);
  for (const h of C.STY_HAIRS) assert.ok(h === 'bald' || C.styHairPiece('man', h), h);
});

test('an outfit → painted regions: sleeves, a coat over the hips, trousers, shoes', () => {
  const has = (r, b) => r.bones.includes(b);
  const casual = C.styRegions(C.humanSpec('man', { outfit: 'casual' }).outfit),
    tee = C.styRegions(C.humanSpec('man', { outfit: 'tee' }).outfit),
    coat = C.styRegions(C.humanSpec('man', { outfit: 'coat' }).outfit);
  assert.ok(has(casual.top, 'lowerarm_l') && !has(tee.top, 'lowerarm_l'), 'long sleeves reach the wrist, a tee stops at the elbow');
  assert.ok(has(casual.bottom, 'calf_r') && has(casual.bottom, 'pelvis') && casual.legs.bones.length === 0, 'trousers to the ankle');
  assert.equal(casual.bottom.pattern, 'denim');
  assert.ok(has(coat.top, 'pelvis') && !has(casual.top, 'pelvis'), 'a coat hangs over the hips');
  assert.ok(has(casual.shoes, 'foot_l') && has(casual.shoes, 'ball_r'));
  for (const r of ['top', 'bottom', 'legs', 'shoes']) for (const b of casual[r].bones) assert.ok(Object.values(C.STY_BONES).flat().includes(b), b);
});

test('a dress and a skirt: a mesh hangs from the waist, the body painted to the hips, tights below', () => {
  const dress = C.styRegions(C.humanSpec('woman', {}).outfit),
    skirt = C.styRegions(C.humanSpec('woman', { outfit: 'skirt' }).outfit),
    mini = C.styRegions(C.humanSpec('woman', { outfit: { base: 'skirt', skirt: 'mini' } }).outfit);
  assert.ok(dress.top.bones.includes('pelvis') && !dress.top.bones.includes('thigh_l'), 'with the mesh a dress paints the hips only');
  assert.equal(dress.bottom.bones.length, 0);
  assert.ok(dress.legs.bones.includes('calf_l') && dress.legs.bones.includes('thigh_l'), 'tights under it');
  assert.equal(skirt.bottom.color, C.OUTFITS.skirt.skirtColor);
  assert.deepEqual([...mini.bottom.bones], ['root', 'pelvis'], 'a mini skirt: the hips only');
});

test('without the mesh (painted only) the hem follows the length', () => {
  const dress = C.styRegions(C.humanSpec('woman', {}).outfit, false),
    skirt = C.styRegions(C.humanSpec('woman', { outfit: 'skirt' }).outfit, false);
  assert.ok(dress.top.bones.includes('thigh_l') && !dress.top.bones.includes('calf_l'), 'a knee dress covers the thighs');
  assert.ok(skirt.bottom.bones.includes('calf_l'), 'a midi skirt reaches the calf');
});

test('options.base: stylized takes tone, hair, beard, outfit and seed; refuses a face rig, the other members, other hair', () => {
  const v = (name, o) => C.validate({ object: name, options: Object.assign({ base: 'stylized' }, o) }, { say: 'Hello there.' }, 'scene 1').join('\n');
  assert.equal(v('man', { tone: 'dark', hair: 'buzz', beard: true, outfit: 'check', seed: 3, curl: 1.5 }), '');
  assert.match(v('man', { curl: 3 }), /curl/);
  assert.equal(v('woman', { hair: { style: 'bun', color: 'black' }, outfit: 'skirt' }), '');
  assert.match(v('elder', {}), /stylized body is a man or a woman/);
  assert.match(v('man', { lips: true }), /options\.lips: the stylized body has no face rig/);
  assert.match(v('man', { act: 'auto' }), /options\.act: the stylized body has no face rig/);
  assert.match(v('woman', { hair: 'curly' }), /hair "curly" on the stylized body — short long bun buzz bald/);
  assert.match(v('man', { eyes: 'blue' }), /options\.eyes: not on the stylized body/);
  assert.match(v('man', { beard: 'stubble' }), /options\.beard on the stylized body — true/);
  assert.match(C.validate({ object: 'man', options: { base: 'toon' } }, {}, 'scene 1').join(), /'stylized'/);
});
