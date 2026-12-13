/**
 * objects_grown.test.js — objects.js, the library grown for the topics: `moonphase` (a parametric Moon, new → full → new,
 * by number or by name), bee, flower, bacteria, brain, volcano, bottle, tap, magnet, battery, cup, atom, clock. Every one
 * is in the catalog, stays inside its 100 × 100 box in every parameter, and the Moon is lit by the right share on the
 * right side. A semantic slot hands the style `semantic: true` (lineart shows it its own way); every other part's brush
 * options are as they were.
 * Run with `reely selftest objects_grown` (or `node --test tests/unit/objects_grown.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const R = load();
const NEW = ['moonphase', 'bee', 'flower', 'bacteria', 'brain', 'volcano', 'bottle', 'tap', 'magnet', 'battery', 'cup', 'atom', 'clock'];
const PARAMS = {
  moonphase: Array.from({ length: 21 }, (_, i) => ({ phase: i / 20 })).concat(['new', 'crescent', 'quarter', 'gibbous', 'full', 'waning gibbous', 'last quarter', 'waning crescent'].map(phase => ({ phase }))),
  battery: [{}, { charge: 0 }, { charge: 0.2 }, { charge: 0.5 }, { charge: 1 }, { charge: 7 }],
  clock: [{}, { h: 3, m: 0 }, { h: 6, m: 30 }, { h: 23, m: 59 }],
};

/** Every point an object paints, with the half width of a stroke or the radius of a dot as slack. */
function extent(parts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y, r) => ((x0 = Math.min(x0, x - r)), (y0 = Math.min(y0, y - r)), (x1 = Math.max(x1, x + r)), (y1 = Math.max(y1, y + r)));
  for (const p of parts) {
    if (p.dot) add(p.dot[0], p.dot[1], p.dot[2]);
    for (const s of p.subs || []) for (const [x, y] of s.pts) add(x, y, p.stroke != null ? (p.width || 5) / 2 : 0);
  }
  return [x0, y0, x1, y1];
}
const area = pts => Math.abs(pts.reduce((a, [x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]; return a + x * v - u * y; }, 0)) / 2;
const cx = pts => pts.reduce((a, p) => a + p[0], 0) / pts.length;

test('every new object is in the library and the catalog, with a line about it', () => {
  const cat = Object.fromEntries(R.objects.catalog().map(c => [c.name, c]));
  for (const n of NEW) {
    assert.ok(R.objects.has(n), n);
    assert.ok(cat[n] && cat[n].about.length > 10, `${n}: an about line`);
  }
  for (const n of ['moonphase', 'battery', 'clock']) assert.ok(cat[n].parametric, `${n} is parametric`);
});

test('every new object stays inside its 100 × 100 box, in every parameter', () => {
  for (const n of NEW)
    for (const params of PARAMS[n] || [{}]) {
      const parts = R.objects.parts(n, params);
      assert.ok(parts.length >= 2, `${n} has parts`);
      const [x0, y0, x1, y1] = extent(parts);
      assert.ok(x0 >= -0.5 && y0 >= -0.5 && x1 <= 100.5 && y1 <= 100.5, `${n} ${JSON.stringify(params)} paints ${[x0, y0, x1, y1].map(v => v.toFixed(1))}`);
      assert.ok(x1 - x0 >= 60 || y1 - y0 >= 60, `${n} fills its box (${(x1 - x0).toFixed(0)} × ${(y1 - y0).toFixed(0)})`);
    }
});

test("the Moon is lit by the month's share — waxing on the right, waning on the left", () => {
  const disc = Math.PI * 41 * 41;
  for (let i = 0; i <= 20; i++) {
    const p = i / 20,
      want = (1 - Math.cos(2 * Math.PI * p)) / 2,
      lit = R.objects.parts('moonphase', { phase: p }).find(q => q.fill === 'a' && q.alpha == null && q.subs);
    if (want < 0.004) {
      assert.equal(lit, undefined, `phase ${p}: a new moon has no lit part`);
      continue;
    }
    const pts = lit.subs[0].pts;
    assert.ok(Math.abs(area(pts) / disc - want) < 0.03, `phase ${p}: lit ${(area(pts) / disc).toFixed(3)}, want ${want.toFixed(3)}`);
    if (want < 0.9) assert.ok(p < 0.5 ? cx(pts) > 50 : cx(pts) < 50, `phase ${p}: lit on the ${p < 0.5 ? 'right' : 'left'} (centroid x ${cx(pts).toFixed(1)})`);
  }
  const named = n => JSON.stringify(R.objects.parts('moonphase', { phase: n }).map(q => q.subs && q.subs.map(s => s.pts)));
  assert.equal(named('full'), named(0.5));
  assert.equal(named('quarter'), named(0.25));
  assert.equal(named('last quarter'), named(0.75));
  assert.equal(named(1), named(0));
  assert.throws(() => R.objects.parts('moonphase', { phase: 'blue' }), /unknown phase "blue".*crescent/);
  const craters = n => R.objects.parts('moonphase', { phase: n }).filter(q => q.dot).length;
  assert.equal(craters('new'), 0);
  assert.ok(craters('full') >= 3 && craters('crescent') < craters('full'), 'the craters show where the light has reached');
});

test('a battery shows its charge in bars, red at a quarter or less; a clock its time', () => {
  const bars = c => R.objects.parts('battery', { charge: c }).filter(q => q.fill === 'a' || q.fill === 'c');
  assert.equal(bars(0).length, 0);
  assert.equal(bars(0.2).length, 1);
  assert.equal(bars(0.2)[0].fill, 'c');
  assert.equal(bars(0.75).length, 3);
  assert.equal(bars(1).length, 4);
  assert.notEqual(JSON.stringify(R.objects.parts('clock', { h: 3, m: 0 })), JSON.stringify(R.objects.parts('clock', { h: 9, m: 0 })));
});

/** Draw an object through a recording style: the options each brush receives. */
function brushOptions(name, colors) {
  const seen = [],
    rec = kind => (...a) => seen.push({ kind, o: a[a.length - 1] });
  const S = { pal: { list: ['#ff6b57', '#3ecfa8', '#ffd36b', '#8fe3d0', '#1f6f66', '#ffb3a3'], white: '#ffffff', accent: '#f2553f' }, ink: '#143a36', paint: { fill: rec('fill'), stroke: rec('stroke'), dot: rec('dot') } };
  const ctx = { save() {}, restore() {}, globalAlpha: 1 };
  R.objects.draw(ctx, S, name, 540, 900, 300, { colors });
  return seen;
}

test('a semantic slot tells the brush (semantic: true); no other part carries the key', () => {
  const globe = brushOptions('globe');
  assert.ok(globe.length >= 3 && globe.every(b => b.o.semantic === true), 'the globe: sea and land are semantic');
  const leaf = brushOptions('leaf');
  assert.equal(leaf.filter(b => b.o.semantic).length, 1, "the leaf's body, not its ink midrib");
  for (const name of ['house', 'heart', 'person', 'magnet', 'cup', 'clock']) for (const b of brushOptions(name)) assert.ok(!('semantic' in b.o), `${name}: ${b.kind} options as before`);
  assert.ok(brushOptions('globe', { a: 2 }).filter(b => b.o.semantic).length === 2, 'a slot the call recolours is no longer semantic');
});
