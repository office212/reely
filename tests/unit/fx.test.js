// modules/fx.js: particles (closed-form physics, determinism, any frame alone, loop closure), the liquid's surface and
// blobs, and the build's checks of particles, liquid, shine and flare
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./_load');

const R = load({ meta: { scenes: 3, sceneDuration: 6 } });
const FX = R.fx;
const BOX = { x: 120, y: 540, w: 840, h: 790 };
const COLORS = ['#ff0000', '#00ff00', '#0000ff'];
const field = (spec, env = {}) => FX.compile(spec, Object.assign({ box: BOX, t0: -Infinity, period: 0, seed: 7, colors: COLORS }, env));
/** The live particles as sorted rows (order-free comparison). */
const rows = P => {
  const out = [];
  for (let n = 0; n < P.n; n++) out.push([P.x[n], P.y[n], P.s[n], P.a[n], P.c[n]].map(v => Math.round(v * 1e4) / 1e4).join(','));
  return out.sort();
};

test('every kind and every emitter compiles and gives particles inside a sane range', () => {
  for (const kind of Object.keys(FX.KINDS))
    for (const emit of Object.keys(FX.EMITS)) {
      const spec = { kind, emit, object: kind === 'icons' ? 'star' : undefined };
      if (emit === 'burst') spec.burst = 1;
      const F = field(spec, { target: { x: 540, y: 900, w: 200, h: 200 } }),
        P = FX.simulate(F, 1.4);
      assert.ok(P.n > 0, `${kind} / ${emit}: no particles at 1.4 s`);
      for (let n = 0; n < P.n; n++) {
        assert.ok(Number.isFinite(P.x[n]) && Number.isFinite(P.y[n]), `${kind} / ${emit}: a position that is not a number`);
        assert.ok(P.a[n] > 0 && P.a[n] <= 1.0001, `${kind} / ${emit}: alpha ${P.a[n]}`);
        assert.ok(P.s[n] > 0, `${kind} / ${emit}: size ${P.s[n]}`);
      }
    }
});

test('pure: the same field at the same time is the same, whatever was asked before (any frame alone)', () => {
  const spec = { kind: 'confetti', burst: [0.5, 2], count: 120 };
  const a = rows(FX.simulate(field(spec), 2.3));
  const F = field(spec);
  for (const t of [9, 0.1, 4.4, 2.29, 7]) FX.simulate(F, t);
  assert.deepEqual(rows(FX.simulate(F, 2.3)), a);
  const snow = field({ kind: 'snow', count: 300 });
  const s1 = rows(FX.simulate(snow, 5.5));
  FX.simulate(snow, 1);
  assert.deepEqual(rows(FX.simulate(snow, 5.5)), s1);
  assert.ok(s1.length > 150, `a prewarmed snow field is full: ${s1.length}`);
  // another seed is another field
  assert.notDeepEqual(rows(FX.simulate(field({ kind: 'snow', count: 300 }, { seed: 8 }), 5.5)), s1);
});

test('loop: under a period the field at t + P is the field at t (continuous emitters and bursts)', () => {
  const P = 6.4;
  for (const spec of [{ kind: 'snow' }, { kind: 'dust' }, { kind: 'bubbles', emit: 'orbit' }, { kind: 'sparks', emit: 'fountain' }, { kind: 'smoke' }, { kind: 'confetti', burst: 5.9 }, { kind: 'icons', object: 'heart', emit: 'attract' }]) {
    const F = field(spec, { period: P, target: { x: 540, y: 900 } });
    assert.ok(Number.isInteger(Math.round(F.rate * P * 1e9) / 1e9) || !F.cont, `${spec.kind}: the rate is a whole number a period`);
    for (const t of [0, 0.37, 3.1]) {
      const a = rows(FX.simulate(F, t)),
        b = rows(FX.simulate(F, t + P));
      assert.ok(a.length > 0, `${spec.kind}: particles at ${t}`);
      assert.deepEqual(b, a, `${spec.kind}: frame ${t} + P differs from frame ${t}`);
    }
  }
});

test('physics: the closed form matches a fine numerical integration (gravity, drag, wind)', () => {
  const F = field({ kind: 'sparks', emit: 'point', origin: [500, 1000], gravity: 900, drag: 1.3, wind: [40, -10], turbulence: 0, count: 1, life: 3 });
  const P = FX.simulate(F, 2.0);
  const n = 0,
    key = P.j[n],
    age = P.g[n];
  // numeric: from the particle's own velocity and position at age − 0.5, integrate forward 0.5 s
  const Q = FX.simulate(F, 2.0 - 0.5);
  let m = -1;
  for (let i = 0; i < Q.n; i++) if (Q.j[i] === key) m = i;
  assert.ok(m >= 0, 'the same particle half a second earlier');
  let x = Q.x[m],
    y = Q.y[m],
    vx = Q.vx[m],
    vy = Q.vy[m];
  const dt = 1e-4;
  for (let s = 0; s < 0.5 / dt; s++) {
    const ax = 1.3 * (40 - vx),
      ay = 900 + 1.3 * (-10 - vy);
    x += vx * dt + 0.5 * ax * dt * dt;
    y += vy * dt + 0.5 * ay * dt * dt;
    vx += ax * dt;
    vy += ay * dt;
  }
  assert.ok(Math.abs(x - P.x[n]) < 0.5 && Math.abs(y - P.y[n]) < 0.5, `numeric ${x.toFixed(2)}, ${y.toFixed(2)} vs closed form ${P.x[n].toFixed(2)}, ${P.y[n].toFixed(2)} (age ${age.toFixed(2)})`);
});

test('bursts: count particles at the burst, none before it, gone after their life', () => {
  const F = field({ kind: 'confetti', burst: 2, count: 90, life: 3 });
  assert.equal(FX.simulate(F, 1.99).n, 0);
  assert.equal(FX.simulate(F, 2.05).n, 90);
  assert.equal(FX.simulate(F, 5.5).n, 0);
});

test('attract: the particles end on the target; the arrivals glow counts them', () => {
  const tg = { x: 540, y: 900, w: 200, h: 200 };
  const F = field({ kind: 'dust', emit: 'attract', count: 40, life: 2, turbulence: 0 }, { target: tg });
  const P = FX.simulate(F, 6);
  let nearEnd = 0;
  for (let n = 0; n < P.n; n++)
    if (P.k[n] > 0.93) {
      nearEnd++;
      assert.ok(Math.hypot(P.x[n] - tg.x, P.y[n] - tg.y) < 150, `a particle at ${P.k[n].toFixed(2)} of its life is ${Math.hypot(P.x[n] - tg.x, P.y[n] - tg.y).toFixed(0)} px off`);
    }
  assert.ok(nearEnd > 0);
  assert.ok(FX.arrivals(F, 6, 0.35) > 0);
});

test('a field that starts late emits from its start; one that is prewarmed is full and fades in', () => {
  const late = field({ kind: 'sparks', emit: 'fountain' }, { t0: 3 });
  assert.equal(FX.simulate(late, 2.9).n, 0);
  assert.ok(FX.simulate(late, 3.3).n > 0);
  const warm = field({ kind: 'snow' }, { t0: 3 });
  const P = FX.simulate(warm, 3.05);
  assert.ok(P.n > 50, 'prewarmed: full at once');
  assert.ok(Math.max(...Array.from(P.a.slice(0, P.n))) < 0.1, 'and faded in');
  const until = field({ kind: 'sparks', emit: 'fountain', until: 4 }, { t0: 3 });
  assert.equal(FX.simulate(until, 6).n, 0, 'until: no new particles, the last ones dead');
});

test('liquid: the surface rests at the level, sloshes after a change and calms; it closes over a loop', () => {
  const geo = { w: 600 };
  const ev = [{ t: 1, x: null, amp: 0.05, sign: 1 }];
  const amp = t => Math.max(...[0, 0.25, 0.5, 0.75, 1].map(u => Math.abs(FX.surface(geo, ev, u, t, 0))));
  assert.ok(amp(1.2) > 10, `sloshing just after the change: ${amp(1.2)}`);
  assert.ok(amp(4.9) < 8, `calm again: ${amp(4.9)}`);
  // the slow wave alone closes over a period
  for (const u of [0.1, 0.6]) assert.ok(Math.abs(FX.surface(geo, [], u, 0.3, 5.2) - FX.surface(geo, [], u, 0.3 + 5.2, 5.2)) < 1e-6);
});

test('liquid: metaballs trace closed loops; two far blobs are two loops, two close ones merge into one', () => {
  const far = FX.metaballs([{ x: 200, y: 300, r: 40 }, { x: 500, y: 300, r: 40 }], 0, 0, 700, 600, 8);
  assert.equal(far.length, 2);
  const close = FX.metaballs([{ x: 330, y: 300, r: 40 }, { x: 390, y: 300, r: 40 }], 0, 0, 700, 600, 8);
  assert.equal(close.length, 1);
  for (const L of far.concat(close)) assert.ok(L.length > 8);
});

const problems = video => R.validate(video).map(String);
test('the build: a good video passes; every bad key, kind, emitter, container and shine is one line with what to write', () => {
  const ok = problems({
    particles: { kind: 'snow' },
    scenes: [
      { particles: [{ kind: 'confetti', burst: 1 }, { kind: 'dust', layer: 'front' }], shine: { on: 'title', at: 1 }, flare: 2, block: { type: 'liquid', container: 'glass', level: 0.5, pour: true, shine: 1.5 } },
      { blocks: [{ type: 'particles', kind: 'icons', object: 'heart', emit: 'attract', target: 'figure' }, { type: 'figure', object: 'heart', flare: 1 }] },
      {},
    ],
  });
  assert.equal(ok.length, 0, ok.join('\n'));
  const bad = problems({
    particles: { kind: 'snw' },
    scenes: [
      { particles: { kind: 'dust', emit: 'fontain', layer: 'top' }, shine: { on: 'titel' } },
      { blocks: [{ type: 'particles', kind: 'icons' }, { type: 'liquid', container: 'beeker', level: 2, blobs: { mode: 'boil' } }] },
      { block: { type: 'figure', object: 'sun', shine: { at: 1, angel: 20 } } },
    ],
  }).join('\n');
  for (const re of [/kind "snw" is not a particle kind — did you mean "snow"\?/, /emit "fontain" is not an emitter — did you mean "fountain"\?/, /layer is "back", "front", "hud"/, /shine.on is 'title', 'blocks'/, /kind 'icons' emits library objects/, /container "beeker" is not a container — did you mean "beaker"\?/, /level is 0…1/, /blobs.mode is 'lava'/, /unknown shine key "angel" — did you mean "angle"\?/])
    assert.ok(re.test(bad), `${re} not in:\n${bad}`);
});

test('the catalog: the blocks and the module tables are there', () => {
  assert.ok(R.blocks.names().includes('particles') && R.blocks.names().includes('liquid'));
  const ext = R.ext('fx');
  assert.ok(ext.catalog.length >= 4 && ext.about);
  assert.deepEqual(Array.from(ext.keys.scene).sort(), ['flare', 'particles', 'shine']);
});
