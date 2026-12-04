// The pure parts of the realistic renderer's grooms and skin (styles/_hair.js, styles/_skin.js): groom generation is
// deterministic, the guide count follows the masked area × density, the LOD picks strands or cards, the springs rest.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const load = require('./_load');

const Reel = load({ files: ['styles/_hair.js', 'styles/_skin.js'] });
const H = Reel.real.hair,
  SK = Reel.real.skin;

/** A UV sphere of radius r at c: the surface a groom grows on. */
function sphere(r = 0.3, c = [0, 1.2, 0], N = 32) {
  const pos = [], nor = [], idx = []; // prettier-ignore
  for (let i = 0; i <= N; i++)
    for (let j = 0; j <= N; j++) {
      const th = (i / N) * Math.PI, ph = (j / N) * 2 * Math.PI; // prettier-ignore
      const x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph); // prettier-ignore
      pos.push(c[0] + x * r, c[1] + y * r, c[2] + z * r);
      nor.push(x, y, z);
    }
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const a = i * (N + 1) + j, b = a + N + 1; // prettier-ignore
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  return { position: new Float32Array(pos), normal: new Float32Array(nor), index: new Uint32Array(idx) };
}
const top = (x, y) => (y > 1.2 ? 1 : 0);

test('a groom is the same strands every time, and another seed is another groom', () => {
  const s = sphere(),
    a = H.grow(s, { style: 'bob', region: top, center: [0, 1.2, 0], collide: { at: [0, 1.2, 0], r: [0.3, 0.3, 0.3] }, seed: 4 }),
    b = H.grow(s, { style: 'bob', region: top, center: [0, 1.2, 0], collide: { at: [0, 1.2, 0], r: [0.3, 0.3, 0.3] }, seed: 4 }),
    c = H.grow(s, { style: 'bob', region: top, center: [0, 1.2, 0], collide: { at: [0, 1.2, 0], r: [0.3, 0.3, 0.3] }, seed: 5 });
  assert.strictEqual(a.count, b.count);
  assert.deepStrictEqual(Array.from(a.points), Array.from(b.points));
  assert.deepStrictEqual(Array.from(a.data), Array.from(b.data));
  assert.notDeepStrictEqual(Array.from(a.points.slice(0, 60)), Array.from(c.points.slice(0, 60)));
  assert.ok(a.points.every(Number.isFinite), 'no NaN in the strands');
});

test('every style grows finite strands', () => {
  const s = sphere();
  for (const style of H.styles) {
    const g = H.grow(s, { style, region: top, center: [0, 1.2, 0], bunAt: [0, 1.5, -0.2], collide: { at: [0, 1.2, 0], r: [0.3, 0.3, 0.3] } });
    assert.ok(g.count > 0, style);
    assert.strictEqual(g.points.length, g.count * (g.seg + 1) * 3, style);
    assert.ok(g.points.every(Number.isFinite), style);
  }
  assert.throws(() => H.spec({ style: 'mohawk' }), /hair style "mohawk" is unknown \(have: short, crop/);
});

test('the guide count is the masked area × the style density × density, the strands guides × children', () => {
  const s = sphere(0.3),
    half = 2 * Math.PI * 0.3 * 0.3, // a hemisphere's area
    g1 = H.grow(s, { style: 'short', region: top }),
    g2 = H.grow(s, { style: 'short', region: top, density: 2 }),
    g0 = H.grow(s, { style: 'short', region: () => 0 });
  assert.ok(Math.abs(g1.area - half) / half < 0.02, `area ${g1.area} vs ${half}`);
  assert.strictEqual(g1.guides, Math.round(g1.area * H.STYLES.short.gd));
  assert.strictEqual(g2.guides, Math.round(g1.area * H.STYLES.short.gd * 2));
  assert.strictEqual(g1.count, g1.guides * H.STYLES.short.children);
  assert.strictEqual(g0.count, 0);
  // explicit roots (lashes): one guide each
  const lash = H.grow(null, { style: 'lash', roots: [{ p: [0, 0, 0], n: [0, 0, 1] }, { p: [0.01, 0, 0], n: [0, 0, 1] }] });
  assert.strictEqual(lash.guides, 2);
});

test('the strands rest on the collider', () => {
  const g = H.grow(sphere(), { style: 'long', region: top, center: [0, 1.2, 0], collide: { at: [0, 1.2, 0], r: [0.3, 0.3, 0.3] } });
  let inside = 0;
  for (let i = 0; i < g.points.length; i += 3) if (Math.hypot(g.points[i], g.points[i + 1] - 1.2, g.points[i + 2]) < 0.3 * 0.97) inside++;
  assert.ok(inside / (g.points.length / 3) < 0.03, `${inside} points inside the head`);
});

test('LOD: close at a recording tier draws strands, far or cheap draws fewer, wider cards', () => {
  const close = H.lod({ frac: 0.9, tier: 'ultra', total: 10000 }),
    full = H.lod({ frac: 0.9, tier: 'full', total: 10000 }),
    far = H.lod({ frac: 0.08, tier: 'full', total: 10000 }),
    prev = H.lod({ frac: 0.9, tier: 'preview', total: 10000 });
  assert.deepStrictEqual(load.plain(close), { mode: 'strands', count: 10000, width: 1 });
  assert.strictEqual(full.mode, 'strands');
  assert.strictEqual(full.count, 8000);
  assert.strictEqual(far.mode, 'cards');
  assert.ok(far.count < full.count && far.width > 1);
  assert.strictEqual(prev.mode, 'cards');
  assert.ok(prev.count <= 2500 && prev.width <= 6);
  assert.strictEqual(H.lod({ frac: 0.01, tier: 'preview', total: 40 }).count, 40, 'a tiny groom is drawn whole');
  // smaller on screen never draws more
  let last = Infinity;
  for (const f of [1, 0.6, 0.4, 0.2, 0.1, 0.05]) {
    const l = H.lod({ frac: f, tier: 'draft', total: 5000 });
    assert.ok(l.count <= last);
    last = l.count;
  }
});

test('springs: a still root hangs at rest, a moving one lags behind it', () => {
  const still = H.swing(() => [0, 0, 0]);
  assert.deepStrictEqual(load.plain(still), [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]);
  // the root moved +x over the last second: where it was is −x of where it is now, so the tips trail toward −x
  const moved = H.swing(tau => [-tau * 0.1, 0, 0]);
  for (const v of moved) assert.ok(v[0] < 0, 'trails behind');
  assert.deepStrictEqual(load.plain(H.swing(tau => [-tau * 0.1, 0, 0])), load.plain(moved), 'pure');
});

test('skin: Fitzpatrick tones, colours pass through, params by age and oil', () => {
  assert.strictEqual(SK.tone(1), SK.FITZPATRICK[0]);
  assert.strictEqual(SK.tone(6), SK.FITZPATRICK[5]);
  assert.strictEqual(SK.tone('#8D5A3C'), '#8d5a3c');
  const mid = parseInt(SK.tone(3.5).slice(1, 3), 16);
  assert.ok(mid < parseInt(SK.tone(3).slice(1, 3), 16) && mid > parseInt(SK.tone(4).slice(1, 3), 16));
  const young = SK.params({ tone: 2, age: 20, oil: 0 }),
    old = SK.params({ tone: 2, age: 80, oil: 1 });
  assert.ok(old.wrinkle > young.wrinkle && old.pore < young.pore && old.sheen < young.sheen);
  assert.ok(old.clearcoat > young.clearcoat && old.clearcoatRoughness < young.clearcoatRoughness, 'oil: a stronger, tighter lobe');
  assert.strictEqual(young.patch, 'skin');
  assert.strictEqual(young.freckleAt.length, 4);
  assert.ok(Reel.real.patches.skin && Reel.real.patches.weave);
  assert.strictEqual(H.melanin(1), '#080605');
  assert.ok(parseInt(H.melanin(0).slice(1, 3), 16) > 200, 'no melanin: blond');
});
