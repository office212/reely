/**
 * multiplane.test.js — modules/multiplane.js without a browser: the plane transform (the camera's layer matrix at the
 * plane's depth: travel × depth, zoom^depth), the blur radius per depth and its cap, the haze and the paper shadow per
 * depth, the separable blur (its variance is σ², it keeps the total, it is the same twice), the scale-down factor, the
 * bokeh finder, the rack focus curve, which planes and lens apply to a scene, and every bad spec as one build line.
 * The pixels are tests/browser/multiplane.py's job.
 * Run with `reely selftest multiplane` (or `node --test tests/unit/multiplane.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const W = 1080,
  H = 1920;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);
const apply = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

const R = load({ meta: { scenes: 2, sceneDuration: 4 } }),
  M = R.multiplane;
const ST = (o = {}) => Object.assign({ x: W / 2, y: H / 2, zoom: 1, rot: 0, sx: 0, sy: 0, sr: 0, shake: 0 }, o);
/** The build's validation of a video in style `style` (and meta): the lines it says. */
function problems(video, style = 'flat', meta = {}) {
  return load.plain(M.validatePlanes(video, { style: { id: style }, meta, timeOf: () => 0, timeAt: () => 0 }));
}
const says = (lines, text) => assert.ok(lines.some(l => l.includes(text)), `expected a line with "${text}" in:\n  ${lines.join('\n  ')}`);

test('the module registers: id multiplane, order 18 (wraps the camera, under the droste), keys planes and lens', () => {
  assert.equal(R.ext('multiplane'), M);
  assert.equal(M.order, 18);
  assert.deepEqual(load.plain(M.keys.scene), ['planes', 'lens']);
  assert.deepEqual(load.plain(M.keys.video), ['planes', 'lens']);
});

test('the plane transform: depth 1 is the content matrix, depth 0 is at infinity, zoom^depth and travel × depth', () => {
  const st = ST({ x: 640, y: 900, zoom: 1.3 });
  const m1 = M.matrix(st, 1),
    c1 = R.camera.core.matrix(st, 1, [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(load.plain(m1), load.plain(c1), 'depth 1 moves exactly like the content (and like a track at depth 1)');
  const m0 = M.matrix(st, 0);
  near(Math.hypot(m0[0], m0[1]), 1, 1e-12, 'depth 0 does not zoom');
  const p0 = apply(m0, [123, 456]);
  near(p0[0], 123, 1e-9, 'depth 0 does not travel (x)');
  near(p0[1], 456, 1e-9, 'depth 0 does not travel (y)');
  for (const d of [0.25, 0.5, 2, 3]) {
    const m = M.matrix(st, d);
    near(Math.hypot(m[0], m[1]), Math.pow(1.3, d), 1e-12, `zoom^depth at depth ${d}`);
    // the world point the frame centre shows: the centre plus depth × the camera's offset from it
    const look = [W / 2 + d * (640 - W / 2), H / 2 + d * (900 - H / 2)],
      at = apply(m, look);
    near(at[0], W / 2, 1e-9, `travel × depth at ${d} (x)`);
    near(at[1], H / 2, 1e-9, `travel × depth at ${d} (y)`);
  }
  // a roll is shared by every plane: perspective scales and shifts, it does not turn planes against each other
  const r = ST({ rot: 4 }),
    a = M.matrix(r, 0.3),
    b = M.matrix(r, 2.4);
  near(Math.atan2(a[1], a[0]), Math.atan2(b[1], b[0]), 1e-12, 'the roll is the same at every depth');
  // without a camera state: identity
  assert.deepEqual(load.plain(M.matrix(null, 2.5)), [1, 0, 0, 1, 0, 0]);
});

test('the blur radius per depth: |depth − focus| × aperture × 24 px, capped at 64', () => {
  assert.equal(M.BLUR_PER_DEPTH, 24);
  assert.equal(M.BLUR_MAX, 64);
  assert.equal(M.radius(1, 1, 0.8), 0, 'the plane in focus is sharp');
  near(M.radius(0.35, 1, 0.6), 0.65 * 0.6 * 24, 1e-12, 'a far plane behind the figure');
  near(M.radius(2.6, 1, 0.6), 1.6 * 0.6 * 24, 1e-12, 'a near plane in front of it');
  near(M.radius(0.35, 2.6, 0.6), 2.25 * 0.6 * 24, 1e-12, 'focused near: the far plane is softer still');
  assert.equal(M.radius(0, 3, 1), 64, 'the cap');
  assert.equal(M.radius(2, 1, 0), 0, 'aperture 0: everything sharp');
  near(M.radius(2, 1), 0.5 * 24, 1e-12, 'the default aperture is 0.5');
  // symmetric, and growing with the distance from the focus
  near(M.radius(0.5, 1, 0.7), M.radius(1.5, 1, 0.7), 1e-12, 'symmetric about the focus');
  let last = -1;
  for (let d = 1; d <= 3; d += 0.25) {
    const r = M.radius(d, 1, 0.5);
    assert.ok(r >= last, `grows with the distance (${d})`);
    last = r;
  }
});

test('haze tints only what is behind the content, more the farther; paper shadows grow with the distance from focus', () => {
  assert.equal(M.haze(1, 0.5), 0);
  assert.equal(M.haze(2.4, 0.5), 0, 'near planes are not hazed');
  near(M.haze(0, 0.5), 0.5, 1e-12, 'infinity takes the whole amount');
  near(M.haze(0.35, 0.5), 0.65 * 0.5, 1e-12, 'a plane at 0.35');
  assert.equal(M.haze(0.2, 0), 0, 'amount 0: no haze');
  assert.ok(M.shadow(2.6, 1, 0.6) > M.shadow(1.7, 1, 0.6) && M.shadow(1.7, 1, 0.6) > M.shadow(1, 1, 0.6), 'shadows grow with the distance from focus');
  assert.deepEqual(load.plain(M.STYLE_BLUR), { papercut: 'shadow', origami: 'shadow' }, 'the paper styles default to shadows');
});

test('boxRadius: three box passes of that radius have the variance σ²', () => {
  for (const s of [0.5, 1, 2.5, 6, 13]) {
    const r = M.boxRadius(s),
      n = Math.floor(r),
      f = r - n;
    let v = f * (n + 1) ** 2 * 2;
    for (let k = 1; k <= n; k++) v += 2 * k * k;
    near((3 * v) / (2 * n + 1 + 2 * f), s * s, 1e-9, `σ = ${s}: three passes of the kernel (1 on |k| ≤ n, f at n + 1)`);
  }
  assert.equal(M.boxRadius(0), 0);
});

test('the separable blur: an impulse spreads with variance σ², the total is kept, the same every time', () => {
  const w = 81,
    h = 61,
    sigma = 3.2,
    buf = new Float32Array(w * h * 4),
    tmp = new Float32Array(w * h * 4),
    cx = 40,
    cy = 30;
  buf.set([255, 128, 64, 255], 4 * (cy * w + cx));
  M.blur(buf, w, h, sigma, tmp);
  let sum = 0,
    vx = 0,
    vy = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = buf[4 * (y * w + x) + 3];
      sum += a;
      vx += a * (x - cx) ** 2;
      vy += a * (y - cy) ** 2;
    }
  near(sum, 255, 1e-2, 'the total (alpha) is kept away from the edges');
  near(vx / sum, sigma * sigma, 0.05, 'variance across');
  near(vy / sum, sigma * sigma, 0.05, 'variance down');
  // rows and columns: symmetric about the impulse, the colour channels in proportion
  const k = 4 * (cy * w + cx + 3),
    k2 = 4 * (cy * w + cx - 3);
  near(buf[k], buf[k2], 1e-3, 'symmetric');
  near(buf[k + 1] / buf[k], 128 / 255, 1e-4, 'channels keep their proportion');
  const again = new Float32Array(w * h * 4);
  again.set([255, 128, 64, 255], 4 * (cy * w + cx));
  M.blur(again, w, h, sigma, new Float32Array(w * h * 4));
  assert.ok(again.every((v, n) => v === buf[n]), 'deterministic: the same arithmetic, the same floats');
  // a flat field stays flat (the edges clamp, they do not darken)
  const flat = new Float32Array(20 * 10 * 4).fill(100);
  M.blur(flat, 20, 10, 4, new Float32Array(20 * 10 * 4));
  assert.ok(flat.every(v => Math.abs(v - 100) < 1e-3), 'a flat field stays flat to the edges');
  // σ 0: untouched
  const z = new Float32Array([1, 2, 3, 4]);
  M.blur(z, 1, 1, 0, new Float32Array(4));
  assert.deepEqual(Array.from(z), [1, 2, 3, 4]);
});

test('chooseQ: the blur runs at about 1.25 px σ after the scale-down, within its bounds', () => {
  assert.equal(M.chooseQ(1, 2), 2, 'never under the minimum');
  assert.equal(M.chooseQ(5, 1), 4);
  assert.equal(M.chooseQ(40, 1), 8, 'at most 8');
  for (const s of [3, 6, 9]) near(s / M.chooseQ(s, 1), 1.25, 0.6, `σ ${s} at its scale`);
});

test('bokeh: an isolated bright point is found, a bright wall is not, the brightest first', () => {
  const w = 60,
    h = 40,
    buf = new Float32Array(w * h * 4);
  const px = (x, y, r, g, b, a) => buf.set([r, g, b, a], 4 * (y * w + x));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px(x, y, 30, 40, 30, 255); // a dark wood
  px(12, 10, 255, 250, 220, 255); // a firefly
  px(40, 28, 235, 235, 220, 255); // a dimmer one
  for (let y = 0; y < h; y++) for (let x = 50; x < w; x++) px(x, y, 250, 250, 250, 255); // a bright wall
  const out = new Float32Array(24 * 6),
    n = M.bokeh(buf, w, h, { ring: 3 }, out);
  assert.equal(n, 2, 'two highlights, the wall is not one');
  assert.deepEqual([out[0], out[1]], [12, 10], 'the brightest first');
  assert.deepEqual([out[6], out[7]], [40, 28]);
  assert.ok(out[5] > out[11], 'its strength is larger');
});

test('focusAt: held at the ends, eased into each key', () => {
  const keys = [
    { t: 0, v: 2.6 },
    { t: 2, v: 2.6 },
    { t: 4, v: 1, e: 'linear' },
  ];
  assert.equal(M.focusAt(keys, -1), 2.6);
  assert.equal(M.focusAt(keys, 1), 2.6);
  near(M.focusAt(keys, 3), 1.8, 1e-12, 'halfway, linear');
  assert.equal(M.focusAt(keys, 9), 1);
  const io = [
    { t: 0, v: 0 },
    { t: 1, v: 1 },
  ];
  assert.ok(M.focusAt(io, 0.25) < 0.25, 'ioCubic by default: slow out of the first key');
  assert.equal(M.focusAt([], 3), 1, 'no keys: the content');
});

test('specOf: video planes and lens apply to every scene; a scene adds planes, replaces the lens, or turns them off', () => {
  const video = {
    planes: [{ depth: 0.2, object: 'mountain' }],
    lens: { aperture: 0.4 },
    scenes: [{}, { planes: [{ depth: 2, object: 'leaf' }], lens: { aperture: 0.9 } }, { planes: false, lens: false }],
  };
  const s = load.plain(M.norm(video));
  assert.deepEqual(s[0].planes.map(p => p.level), ['video']);
  assert.equal(s[0].lens.spec.aperture, 0.4);
  assert.deepEqual(s[1].planes.map(p => [p.level, p.spec.depth]), [['video', 0.2], ['scene', 2]]);
  assert.equal(s[1].lens.spec.aperture, 0.9, "the scene's lens replaces the video's");
  assert.deepEqual(s[2].planes, []);
  assert.equal(s[2].lens, null);
});

test('a good spec says nothing', () => {
  assert.deepEqual(
    problems({
      lens: { focus: [[0, 'near'], [2, 'figure'], [4, 'near']], aperture: 0.5, bokeh: 'hex', haze: { color: '#cde', amount: 0.3 }, vignette: 0.2 },
      planes: [{ id: 'hills', depth: 0.1, objects: [{ object: 'mountain', at: [300, 1000], size: 700 }] }, { depth: 2.2, draw() {} }],
      scenes: [{ planes: [{ depth: 0.5, block: { type: 'figure', object: 'tree', at: 0 } }] }, { lens: { aperture: 0.5 }, camera: [[0, { zoom: 1, focus: 'hills' }], [2, { zoom: 1.1, focus: 1 }]] }],
    }),
    [],
  );
});

test('every bad spec is one line that says what to write instead', () => {
  const v = scenes => ({ scenes });
  says(problems(v([{ planes: [{ depth: 4, object: 'tree' }] }])), '0 (infinity) … 1 (the content) … 3 (close foreground)');
  says(problems(v([{ planes: [{ depth: 0.5, objekt: 'tree' }] }])), "did you mean 'object'");
  says(problems(v([{ planes: [{ depth: 0.5 }] }])), 'nothing to show');
  says(problems(v([{ planes: [{ depth: 0.5, object: 'tree', draw() {} }] }])), 'give one');
  says(problems(v([{ planes: [{ depth: 0.5, object: 'tre' }] }])), "'tree'");
  says(problems(v([{ planes: [{ id: 'far', depth: 0.5, object: 'tree' }] }])), "'far' is a focus word");
  says(problems(v([{ planes: [{ id: 'a', depth: 0.5, object: 'tree' }, { id: 'a', depth: 0.7, object: 'tree' }] }])), "'a'");
  says(problems(v([{ planes: [{ depth: 0.5, track: 'moon' }] }])), 'this video has no tracks');
  says(problems({ planes: [{ depth: 0.5, block: { type: 'figure' } }], scenes: [{}] }), "a block lives on a scene's clock");
  says(problems(v([{ lens: { aperture: 0.5, focus: 'nowhere' } }])), 'focus');
  says(problems(v([{ lens: { apperture: 0.5 } }])), "did you mean 'aperture'");
  says(problems(v([{ camera: [[0, { zoom: 1, focus: 'figure' }]], lens: { focus: [[0, 'far'], [2, 'figure']] } }])), 'the focus racks twice');
  says(problems(v([{ camera: [[0, { zoom: 1, focus: 'figure' }]] }])), 'this scene has no lens');
  says(problems({ lens: { focus: [[0, 'near'], [2, 'figure']] }, scenes: [{}] }, 'flat', { loop: 'on' }), 'must end where it starts');
  says(problems(v([{ lens: { aperture: 0.5 } }]), 'realistic'), '3D stage');
  // each is one line
  for (const l of problems(v([{ planes: [{ depth: 4, objekt: 'tree' }], lens: { apperture: 1 } }]))) assert.ok(!l.includes('\n'), `one line: ${l}`);
});
