/**
 * outfits.test.js — the cast's wardrobe (styles/_cast.js): the named outfits, a seed that dresses a crowd differently, the
 * outfit keys checked with the spelling that works, and the skirt's rings (hung from the widest ring, never narrower
 * below it, flared toward the hem). Run with `reely selftest outfits`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const R = load({ files: ['styles/_models.js', 'styles/_gltf.js', 'styles/_cast.js'] }),
  C = R.real.cast;

test('every member has its own outfit; the named outfits differ in colour, pattern or cut', () => {
  const tops = ['man', 'woman', 'elder', 'child'].map(k => C.humanSpec(k, {}).outfit.top);
  assert.equal(new Set(tops).size, 4);
  assert.equal(C.humanSpec('woman', {}).outfit.skirt, 'knee', 'the woman wears a dress with a skirt');
  assert.equal(C.humanSpec('man', { outfit: 'check' }).outfit.pattern, 'check');
  assert.equal(C.humanSpec('man', { outfit: { base: 'suit', top: '#101010' } }).outfit.top, '#101010');
  for (const [k, o] of Object.entries(C.OUTFITS)) {
    for (const f of ['pattern', 'bottomPattern']) if (o[f]) assert.ok(C.PATTERNS.includes(o[f]), `${k}.${f}`);
    if (o.skirt) assert.ok(C.SKIRTS[o.skirt], `${k}.skirt`);
  }
});

test('a seed picks from the member\'s wardrobe: a crowd does not dress alike; an outfit written wins', () => {
  const worn = [0, 1, 2, 3, 4, 5].map(seed => JSON.stringify(C.humanSpec('man', { seed }).outfit));
  assert.ok(new Set(worn).size >= 5, 'six seeds, at least five outfits');
  assert.deepEqual(load.plain(C.humanSpec('man', { seed: 3 })), load.plain(C.humanSpec('man', { seed: 3 })), 'the same seed, the same clothes');
  assert.equal(C.humanSpec('man', { seed: 3, outfit: 'shirt' }).outfit.top, C.OUTFITS.shirt.top);
  assert.equal(JSON.stringify(C.humanSpec('man', {}).outfit), JSON.stringify(C.humanSpec('man', {}).outfit), 'no seed: the member\'s own');
});

test('the outfit keys are checked: an unknown outfit, key, pattern or skirt length names what works', () => {
  const v = o => C.validate({ object: 'man', options: { outfit: o } }, {}, 'scene 1');
  assert.equal(v('stripes').length, 0);
  assert.match(v('tuxedo').join(), /options\.outfit "tuxedo" — .*stripes/);
  assert.match(v({ colour: '#fff' }).join(), /options\.outfit\.colour — an outfit takes .*top/);
  assert.match(v({ pattern: 'polka' }).join(), /pattern "polka" — plain stripes check denim/);
  assert.match(v({ skirt: 'maxi' }).join(), /skirt "maxi" — mini knee midi/);
});

test('the skirt hangs: no ring below the widest is narrower, the hem flares, every ring is wider than the body', () => {
  const body = y => (y > 0.9 ? { rx: 0.15, zf: 0.1, zb: 0.12 } : { rx: 0.1, zf: 0.07, zb: 0.08 }); // hips, then the legs
  const rings = C.skirtRings(body, 1.0, 0.5, 20, 0.012, 0.05);
  assert.equal(rings.length, 21);
  for (let j = 1; j < rings.length; j++) assert.ok(rings[j].rx >= rings[j - 1].rx && rings[j].zb >= rings[j - 1].zb, `ring ${j}`);
  assert.ok(rings[20].rx > 0.15 + 0.012 + 0.04, 'the hem flares');
  assert.ok(rings.every(r => r.rx > body(r.y).rx), 'a gap everywhere');
});
