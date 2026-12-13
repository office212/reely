/**
 * semantic_colors.test.js — objects.js: a library object whose colour is what it shows (`semantic`: the globe's sea and
 * land, a drop of water, a leaf, a tree, a seed, the sun, ice, a snowflake, a flame) keeps its hue in every palette of
 * palettes.json; every other object takes the palette colour nearest its natural one, as before.
 * Run with `reely selftest semantic` (or `node --test tests/unit/semantic_colors.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  path = require('path'),
  load = require('./_load');

const PALETTES = require(path.join(__dirname, '..', '..', 'palettes.json'));
const R = load();
const S = p => ({ pal: { list: p.colors, white: p.paper, accent: p.accent }, ink: p.ink });

function lch(hex) {
  const s2l = v => ((v /= 255) <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const n = parseInt(hex.slice(1), 16),
    r = s2l(n >> 16),
    g = s2l((n >> 8) & 255),
    b = s2l(n & 255),
    l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    q = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b),
    A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * q,
    B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * q;
  return { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * q, C: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}
const gap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
// the hues each semantic slot must keep (objects.js HUES: from → to round the wheel)
const WATER = [195, 275], GREEN = [100, 192], SUNNY = [40, 110], ICY = [170, 275], FIRE = [350, 115];
const WANT = {
  'globe.a': [WATER, 'the sea'], 'globe.b': [GREEN, 'the land'], 'drop.a': [WATER, 'water'], 'leaf.a': [GREEN, 'a leaf'], 'tree.a': [GREEN, 'the crown'],
  'seed.b': [GREEN, 'the sprout'], 'sun.a': [SUNNY, 'the sun'], 'snowflake.a': [ICY, 'ice'], 'ice.a': [ICY, 'ice'], 'flame.a': [FIRE, 'fire'], 'flame.b': [FIRE, 'fire'],
  // the library, grown (tests/unit/objects_grown.test.js)
  'moonphase.a': [SUNNY, 'moonlight'], 'bee.a': [SUNNY, 'a bee'], 'flower.b': [SUNNY, "the flower's heart"], 'flower.c': [GREEN, 'the stem'],
  'volcano.b': [FIRE, 'lava'], 'bottle.b': [WATER, 'the water'], 'tap.b': [WATER, 'the water'], 'battery.a': [GREEN, 'the charge'],
};
const inRange = (h, [a, b]) => (h - a + 362) % 360 <= ((b - a + 360) % 360) + 2;
const families = list => {
  const hs = [];
  for (const c of list) {
    const z = lch(c);
    if (z.C >= 0.045 && !hs.some(h => gap(h, z.h) < 35)) hs.push(z.h);
  }
  return hs.length;
};

test('every semantic slot keeps its hue in every palette (a tint in a palette of one or two inks)', () => {
  for (const [name, p] of Object.entries(PALETTES)) {
    for (const [slot, [range, what]] of Object.entries(WANT)) {
      const [obj, role] = slot.split('.'),
        c = R.objects.colour(S(p), obj, role),
        z = lch(c);
      assert.ok(inRange(z.h, range), `${name}: ${what} (${slot}) is ${c}, hue ${z.h.toFixed(0)}° — wanted ${range[0]}…${range[1]}°`);
      if (families(p.colors) < 3 && !p.colors.includes(c)) assert.ok(z.C <= 0.045, `${name} is a palette of few inks: ${slot} only a tint (${c}, chroma ${z.C.toFixed(3)})`);
    }
  }
});

test("the globe's sea and land always differ, and the sunset globe is no longer one purple ball", () => {
  for (const [name, p] of Object.entries(PALETTES)) assert.notEqual(R.objects.colour(S(p), 'globe', 'a'), R.objects.colour(S(p), 'globe', 'b'), name);
  const sea = lch(R.objects.colour(S(PALETTES.sunset), 'globe', 'a'));
  assert.ok(gap(sea.h, 260) <= 30 && sea.C >= 0.06, `sunset's sea is blue: ${JSON.stringify(sea)}`);
});

test('a palette colour of the right hue is used as it is; a hint keeps the lightness of the nearest colour', () => {
  assert.equal(R.objects.colour(S(PALETTES.ocean), 'drop', 'a'), '#0077b6');
  assert.equal(R.objects.colour(S(PALETTES.electric), 'leaf', 'a'), '#00e5a0');
  assert.equal(R.objects.colour(S(PALETTES.sunset), 'sun', 'a'), '#ffc857');
  const sea = lch(R.objects.colour(S(PALETTES.sunset), 'globe', 'a'));
  assert.ok(Math.abs(sea.L - lch('#8e7dbe').L) < 0.02, `the hint keeps the lavender's lightness: ${sea.L}`);
});

test('objects that are not semantic, and white or grey slots, take the nearest palette colour as before', () => {
  for (const p of Object.values(PALETTES)) {
    for (const [obj, role] of [['heart', 'a'], ['house', 'b'], ['fish', 'a'], ['person', 'a'], ['cloud', 'a'], ['ice', 'b'], ['mountain', 'a']]) {
      const c = R.objects.colour(S(p), obj, role);
      assert.ok(p.colors.includes(c), `${obj}.${role} is a palette colour: ${c}`);
    }
  }
});

test('a palette of greys alone (a black-and-white look) is left as it is', () => {
  const greys = { pal: { list: ['#d8d8d4', '#8f9096', '#f4f3ee', '#6c6d74', '#18181c', '#b3b4b9'] } };
  for (const [obj, role] of [['globe', 'a'], ['globe', 'b'], ['sun', 'a'], ['leaf', 'a'], ['drop', 'a']]) assert.ok(greys.pal.list.includes(R.objects.colour(greys, obj, role)), `${obj}.${role}`);
});

test('deterministic: the same palette list gives the same colours, a new list is computed afresh', () => {
  const a = R.objects.colour(S(PALETTES.berry), 'globe', 'a');
  assert.equal(R.objects.colour(S(PALETTES.berry), 'globe', 'a'), a);
  assert.equal(R.objects.colour({ pal: { list: PALETTES.berry.colors.slice() } }, 'globe', 'a'), a);
});
