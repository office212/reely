// modules/morph.js — the pure parts: path alignment and interpolation, Lab colour, objects as shapes, and the build's checks
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./_load');

const R = load({ meta: { scenes: 3, sceneDuration: 3 } });
const M = R.morph;
const circle = (cx, cy, r, n, rev) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(((rev ? -1 : 1) * i * 2 * Math.PI) / n), cy + r * Math.sin(((rev ? -1 : 1) * i * 2 * Math.PI) / n)]);
const square = [[0, 0], [100, 0], [100, 100], [0, 100]];

test('path: the ends are the two shapes, resampled', () => {
  const c = circle(50, 50, 50, 37);
  const a = M.path(square, c, 0),
    b = M.path(square, c, 1);
  assert.equal(a.length, 96);
  assert.deepEqual(load.plain(a[0]), [0, 0], 'k = 0 starts where a starts');
  for (const p of a) assert.ok(p[0] === 0 || p[0] === 100 || p[1] === 0 || p[1] === 100 || Math.abs(p[0] - 100) < 1e-9 || Math.abs(p[1] - 100) < 1e-9, `on the square: ${p}`);
  for (const p of b) assert.ok(Math.abs(Math.hypot(p[0] - 50, p[1] - 50) - 50) < 1.5, `on the circle: ${p}`);
  // halfway: between the two at every point
  const h = M.path(square, c, 0.5);
  h.forEach((p, i) => assert.ok(Math.abs(p[0] - (a[i][0] + b[i][0]) / 2) < 1e-9));
});

test('path: winding and start point are matched, so the shape does not turn inside out', () => {
  const a = circle(0, 0, 10, 40),
    b = circle(0, 0, 10, 40, true); // the same circle, drawn the other way round
  const mid = M.path(a, b, 0.5, { n: 40 });
  // with b reversed and its start matched, every point stays on the circle: nothing collapses through the centre
  for (const p of mid) assert.ok(Math.hypot(p[0], p[1]) > 9.5, `mid-morph point at radius ${Math.hypot(p[0], p[1]).toFixed(2)}`);
  // a rotated start point: the best rotation puts each point on its partner
  const rot = a.slice(13).concat(a.slice(0, 13));
  const m2 = M.path(a, rot, 0.5, { n: 40 });
  for (const p of m2) assert.ok(Math.hypot(p[0], p[1]) > 9.9);
});

test('path: open lines run the way that matches, and bad input says what to pass', () => {
  const a = [[0, 0], [100, 0]],
    b = [[100, 10], [0, 10]];
  const m = M.path(a, b, 0.5);
  assert.equal(m.length, 48, 'two points: an open line, 48 back');
  assert.ok(Math.abs(m[0][0]) < 1e-9 && Math.abs(m[0][1] - 5) < 1e-9, 'b is reversed so its start meets a’s');
  assert.throws(() => M.path([[0, 0]], b, 0.5), /point lists \[\[x, y\], …\] of two points or more/);
  assert.throws(() => M.path(a, b, 'half'), /k is a number/);
  assert.throws(() => M.path(a, b, 0.5, { n: 2 }), /whole number from 3/);
});

test('path: deterministic, and cached — the same call gives the same numbers', () => {
  const c = circle(5, 5, 5, 30);
  assert.deepEqual(load.plain(M.path(square, c, 0.3)), load.plain(M.path(square, c, 0.3)));
});

test('lab: the ends are exact, the middle is the Lab mean', () => {
  assert.equal(M.lab('#ff0000', '#0000ff', 0), '#ff0000');
  assert.equal(M.lab('#ff0000', '#0000ff', 1), '#0000ff');
  assert.equal(M.lab('#808080', '#808080', 0.5), '#808080');
  const toLab = M.core.toLab;
  const mid = toLab(M.lab('#000000', '#ffffff', 0.5));
  assert.ok(Math.abs(mid[0] - 50) < 1, `black–white halfway is L* 50, got ${mid[0]}`);
  assert.equal(M.core.fromLab(toLab('#3b82f6')), '#3b82f6', 'round trip');
});

test('shapes: two objects pair up fill with fill, the unmatched grow in or shrink away', () => {
  const a = M.shapes('sun', 'globe', 0),
    b = M.shapes('sun', 'globe', 1);
  assert.equal(a.length, b.length);
  const fills = a.filter(s => s.kind === 'fill').length,
    strokes = a.filter(s => s.kind === 'stroke').length;
  assert.ok(fills >= 3 && strokes === 12, `sun disc + globe fills, twelve rays: ${fills} fills, ${strokes} strokes`);
  // at 0 the rays are whole and visible; at 1 they have shrunk to points with no alpha
  const rays1 = b.filter(s => s.kind === 'stroke');
  for (const r of rays1) {
    assert.equal(r.alpha, 0);
    assert.ok(r.pts.every(p => Math.abs(p[0] - r.pts[0][0]) < 1e-9 && Math.abs(p[1] - r.pts[0][1]) < 1e-9), 'a ray ends as a point');
  }
  assert.throws(() => M.shapes('sun', 'glob', 0.5), /no library object "glob" — did you mean "globe"\?/);
});

test('core.objectIn finds an object in a figure, a comparison side, a flow step', () => {
  const f = M.core.objectIn;
  assert.deepEqual(load.plain(f({ block: { type: 'figure', object: 'sun' } }, 'sun')), { block: 1, item: 1 });
  assert.deepEqual(load.plain(f({ blocks: [{ type: 'counter', to: 3 }, { type: 'comparison', left: { object: 'moon' }, right: { object: 'sun' } }] }, 'sun')), { block: 2, item: 2 });
  assert.deepEqual(load.plain(f({ block: { type: 'flow', steps: [{ label: 'a' }, { label: 'b', object: 'drop' }] } }, 'drop')), { block: 1, item: 2 });
  assert.equal(f({ block: { type: 'figure', object: 'moon' } }, 'sun'), null);
});

const fig = (o, extra) => Object.assign({ bg: 'day', title: 'x', block: Object.assign({ type: 'figure', object: 'sun', label: 'the sun', at: 0 }, o) }, extra);
const probs = (scenes, meta) => load.plain(R.validate({ scenes }, { meta: meta || {} })).filter(l => /transition/.test(l));

test('validate: a good match and morph pass', () => {
  assert.deepEqual(probs([fig(), fig({ object: 'moon' }, { transition: { type: 'match', from: 'figure', to: 'figure' } })]), []);
  assert.deepEqual(probs([fig(), fig({ object: 'globe' }, { transition: { type: 'morph', from: 'sun', to: 'globe' } })]), []);
  assert.deepEqual(probs([fig(), fig({}, { transition: { type: 'push', dir: 'up' } }), fig({}, { transition: { type: 'slide', shadow: false } })]), []);
});

test('validate: every bad target, object, key and direction is one line with what to write', () => {
  const one = (tr, b2, b1) => probs([fig(b1), fig(b2, { transition: tr })]);
  assert.match(one({ type: 'match', from: 'the moon', to: 'figure' }).join('\n'), /transition match\.from: scene 1 at its end — no label says "the moon"/);
  assert.match(one({ type: 'match', from: 'figure', to: { block: 3 } }).join('\n'), /transition match\.to: scene 2 on its first frame — there is no block 3/);
  assert.match(one({ type: 'match', from: { blok: 1 } }).join('\n'), /unknown target key "blok"/);
  assert.match(one({ type: 'morph', from: 'sunn', to: 'sun' }).join('\n'), /from "sunn" is not a library object — did you mean "sun"\?/);
  assert.match(one({ type: 'morph', from: 'sun', to: 'moon' }).join('\n'), /scene 2 shows no "moon" for the morph to land on — give that scene a block with object: "moon", or say where: to: \{ object: "moon", at: \[x, y\] \}/);
  assert.match(one({ type: 'morph', from: 'sun' }).join('\n'), /to names the library object the morph turns into/);
  assert.match(one({ type: 'push', dirr: 'left' }).join('\n'), /transition push has no key "dirr" — did you mean "dir"\?/);
  assert.match(one({ type: 'slide', dir: 'lfet' }).join('\n'), /dir is where the pictures travel — left, right, up, down — got "lfet" — did you mean "left"\?/);
  assert.match(probs([fig({}, { transition: { type: 'match' } })]).join('\n'), /scene 1: transition match: a match cut carries the scene before into this one, and scene 1 has none/);
});

test('validate: the incoming target must be on its scene’s first frame', () => {
  const late = probs([fig(), fig({ at: 1 }, { transition: { type: 'match' } })]).join('\n');
  assert.match(late, /not on scene 2's first frame yet \(block 1 \(figure\) enters after it\) — .*give that block at: 0 \(or enter: 'none'\)/);
  assert.deepEqual(probs([fig(), fig({ at: undefined, enter: 'none' }, { transition: { type: 'match' } })]), []);
  assert.deepEqual(probs([fig(), fig({ at: '@start' }, { transition: { type: 'match' } })]), []);
  // in a loop blocks are there from their first frame unless told to enter
  assert.deepEqual(probs([fig(), fig({ at: undefined }, { transition: { type: 'match' } })], { loop: 'on' }), []);
  // the outgoing end may enter late: it is read at its scene's end
  assert.deepEqual(probs([fig({ at: 1 }), fig({}, { transition: { type: 'match' } })]), []);
});

test('the moving transitions say so, and carry their own sound', () => {
  for (const k of ['push', 'slide', 'match', 'morph']) {
    assert.equal(R.transitions[k].moves, true, `${k} moves`);
    assert.equal(R.transitions[k].sfx.fx, 'whoosh', `${k} has a whoosh`);
  }
  for (const k of ['wipe', 'iris', 'dissolve', 'brush', 'tear']) assert.ok(!R.transitions[k].moves, `${k} is a mask`);
});
