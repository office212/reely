// modules/accents.js: the ribbon's path, the mosaic's tile order, the mesh's closed orbits, the spotlight's envelope, and
// the build's checks of the two blocks and the two keys
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./_load');

const R = load({ meta: { scenes: 2, sceneDuration: 6 } });
const A = R.accents;

test('ribbon: the path runs from its first point to its last, its length grows monotonically, a bend bows it to one side', () => {
  const pts = A.ribbonPoints([100, 500], [900, 500], null, 0.25),
    path = A.pathOf(pts, 9);
  assert.equal(pts.length, 3);
  assert.equal(pts[1][1], 500 + 800 * 0.25, 'the middle point is bowed by bend × length, across the line');
  assert.deepEqual(Array.from(path.P[0]), [100, 500]);
  assert.deepEqual(Array.from(path.P[path.P.length - 1]).map(Math.round), [900, 500]);
  for (let i = 1; i < path.L.length; i++) assert.ok(path.L[i] >= path.L[i - 1]);
  assert.ok(path.total > 800, 'a bowed path is longer than the straight line');
  const a = A.along(path, 0),
    m = A.along(path, path.total / 2),
    b = A.along(path, path.total * 2);
  assert.deepEqual([a.x, a.y], [100, 500]);
  assert.ok(Math.abs(m.x - 500) < 12 && m.y > 600, `half way it is over the middle, bowed down: ${m.x}, ${m.y}`);
  assert.ok(Math.abs(b.x - 900) < 1e-6, 'past the end is the end');
  assert.equal(A.ribbonPoints([0, 0], [10, 0], [[5, 5]], 0.3).length, 3, 'waypoints replace the bend');
});

test('mosaic: every order gives every tile a delay in 0…1, the first tile starts at once and the last one ends with the reveal', () => {
  for (const order of ['diagonal', 'center', 'rows', 'columns', 'random']) {
    let lo = Infinity,
      hi = -Infinity;
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 7; i++) {
        const d = A.tileDelay(order, i, j, 7, 5, 3);
        assert.ok(d >= 0 && d <= 1.0001, `${order}: delay ${d}`);
        lo = Math.min(lo, d);
        hi = Math.max(hi, d);
        assert.equal(A.tileK(1, d, 0.34), 1, `${order}: every tile is done when the reveal is`);
        assert.equal(A.tileK(0, d, 0.34), 0);
      }
    assert.ok(hi - lo > 0.5, `${order}: the tiles are spread over the reveal (${lo}…${hi})`);
  }
  assert.ok(A.tileDelay('diagonal', 0, 0, 6, 6) < A.tileDelay('diagonal', 5, 5, 6, 6));
  assert.ok(A.tileDelay('center', 3, 3, 7, 7) < A.tileDelay('center', 0, 0, 7, 7));
  assert.equal(A.tileDelay('random', 2, 3, 6, 6, 9), A.tileDelay('random', 2, 3, 6, 6, 9), 'seeded');
});

test('mesh: the colour fields ride closed orbits — phase 1 is phase 0 — and are seeded', () => {
  const a = load.plain(A.meshPoints(5, 4, 0)),
    b = load.plain(A.meshPoints(5, 4, 1)),
    m = load.plain(A.meshPoints(5, 4, 0.37));
  for (let i = 0; i < 5; i++) {
    assert.ok(Math.abs(a[i].x - b[i].x) < 1e-9 && Math.abs(a[i].y - b[i].y) < 1e-9 && Math.abs(a[i].r - b[i].r) < 1e-9, 'closed');
    assert.ok(Math.hypot(a[i].x - m[i].x, a[i].y - m[i].y) > 1e-4, 'it moves in between');
  }
  assert.notDeepEqual(a, load.plain(A.meshPoints(5, 5, 0)), 'another seed, another field');
  assert.deepEqual(m, load.plain(A.meshPoints(5, 4, 0.37)), 'pure');
});

test('spotlight: nothing before `at`, on its mark after `dur`, moved on to the second mark, lifted after the hold', () => {
  const p0 = { x: 300, y: 900, w: 200, h: 200 },
    p1 = { x: 800, y: 1200, w: 100, h: 60 },
    o = { dur: 0.5, hold: 2 };
  assert.equal(A.spotAt(o, 0.9, 1, null, p0, null, 1080, 1920), null);
  const on = A.spotAt(o, 1.5, 1, null, p0, null, 1080, 1920);
  assert.ok(on && Math.abs(on.a - 1) < 1e-9 && Math.abs(on.x - 300) < 1e-6 && Math.abs(on.y - 900) < 1e-6 && Math.abs(on.r - 220) < 1e-6, JSON.stringify(on));
  const coming = A.spotAt(o, 1.2, 1, null, p0, null, 1080, 1920);
  assert.ok(coming.a > 0 && coming.a < 1 && coming.r > on.r && coming.x < on.x, 'it sweeps in from the upper left, closing down');
  const moved = A.spotAt(o, 3.2, 1, 2.2, p0, p1, 1080, 1920);
  assert.ok(Math.abs(moved.x - 800) < 1e-6 && Math.abs(moved.y - 1200) < 1e-6, 'on the second mark');
  assert.equal(A.spotAt(o, 4.1, 1, null, p0, null, 1080, 1920), null, 'lifted');
  assert.ok(A.spotAt({ dur: 0.5, hold: 'end' }, 30, 1, null, p0, null, 1080, 1920).a === 1, "hold: 'end' stays");
});

const problems = video => {
  for (const sc of video.scenes) if (sc.block) (sc.blocks = [sc.block]), delete sc.block; // as Reel.video normalises a scene
  return R.validate(video).concat(R.blocks.validate(video)).map(String);
};
test('the build names a wrong key or value of a ribbon, a mosaic, a mesh and a spotlight', () => {
  const scene = more => Object.assign({ bg: 'day', title: 't', say: 'One two three.' }, more),
    bad = (more, re) => {
      const p = problems({ scenes: [scene(more)] }).join('\n');
      assert.match(p, re, p || '(no problem reported)');
    };
  bad({ block: { type: 'ribbon', from: 7 } }, /`from` is a point/);
  bad({ block: { type: 'ribbon', bend: 3 } }, /`bend` is/);
  bad({ block: { type: 'mosaic' } }, /needs an `object`/);
  bad({ block: { type: 'mosaic', object: 'sun', order: 'spiral' } }, /order must be/);
  bad({ block: { type: 'mosaic', object: 'sun', cols: 40 } }, /`cols` is a whole number 2–14/);
  bad({ mesh: { colours: [1, 2] } }, /mesh has no key 'colours'/);
  bad({ mesh: { speed: 9 } }, /mesh.speed/);
  bad({ spotlight: { at: 1, dim: 4 } }, /spotlight.dim/);
  bad({ spotlight: { at: 1, onto: 'figure' } }, /spotlight has no key 'onto'/);
  const ok = problems({ mesh: 'auto', scenes: [scene({ spotlight: '@two', block: { type: 'ribbon', from: [100, 900], to: 'figure' } }), scene({ mesh: false, block: { type: 'mosaic', value: 42, order: 'random' } })] });
  assert.equal(ok.filter(l => /ribbon|mosaic|mesh|spotlight/.test(l)).join('\n'), '');
});
