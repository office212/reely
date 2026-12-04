// modules/colorscript.js: the OKLab blend, the palette fit, the tension → colour map, the keys, the pixel pass and the
// contrast clamp. The frames themselves: tests/browser/colorscript.py.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const load = require('./_load');

const META = { scenes: 4, sceneDuration: 3 };
const PALS = {
  ocean: { paper: '#eef8fb', ink: '#0b2545', accent: '#ff7f51', colors: ['#0077b6', '#48cae4', '#ffd166', '#2a9d8f', '#023e8a', '#90e0ef'] },
  sunset: { paper: '#fff3e4', ink: '#2a1a3a', accent: '#f25c54', colors: ['#f25c54', '#f7996e', '#ffc857', '#8e7dbe', '#432371', '#f4a5ae'] },
};
const make = (video, meta = META) => {
  const R = load({ meta, globals: { __PAGE_META__: { palettes: PALS } } });
  R.video(Object.assign({ scenes: [{ bg: 'day' }, { bg: 'day' }, { bg: 'day' }, { bg: 'day' }] }, video));
  return R;
};
const near = (a, b, eps, what = '') => assert.ok(Math.abs(a - b) <= eps, `${what} ${a} ≠ ${b} (±${eps})`);
const problems = (R, video) => R.validate(Object.assign({ scenes: [{ bg: 'day' }, { bg: 'day' }, { bg: 'day' }, { bg: 'day' }] }, video));

test('OKLab round trip and the blend: ends exact, the middle in Lab', () => {
  const C = make({}).colorscript;
  for (const c of [
    [0, 0, 0],
    [1, 1, 1],
    [0.2, 0.5, 0.9],
    [0.95, 0.3, 0.1],
  ]) {
    const back = C.fromLab(C.toLab(c));
    c.forEach((v, i) => near(back[i], v, 1e-6, 'round trip'));
  }
  const a = [1, 0, 0],
    b = [0, 0, 1];
  assert.deepStrictEqual(Array.from(C.blendLab(a, b, 0)), a);
  assert.deepStrictEqual(Array.from(C.blendLab(a, b, 1)), b);
  const mid = C.toLab(C.blendLab(a, b, 0.5)),
    A = C.toLab(a),
    B = C.toLab(b);
  for (let i = 0; i < 3; i++) near(mid[i], (A[i] + B[i]) / 2, 0.01, `Lab channel ${i}`);
  // slot by slot
  const s = C.blendSlots([a, b], [b, a], 0.25);
  assert.strictEqual(s.length, 2);
  near(C.toLab(s[0])[0], C.toLab(C.blendLab(a, b, 0.25))[0], 1e-9);
});

test('palette slots: six colours, accent, ink, paper — from any palette shape', () => {
  const C = make({}).colorscript;
  const s = C.slotsOf(PALS.ocean);
  assert.strictEqual(s.length, 9);
  assert.strictEqual(C.hexOf(s[7]), '#0b2545');
  assert.strictEqual(C.hexOf(s[8]), '#eef8fb');
  assert.strictEqual(C.hexOf(s[6]), '#ff7f51');
  assert.strictEqual(C.slotsOf({ list: ['#fff'] }), null); // no ink: not a palette
  const flatLike = { ink: '#1f2340', white: '#ffffff', accent: '#ff5d73', list: ['#ff5d73', '#4cc9f0'] };
  assert.strictEqual(C.slotsOf(flatLike).length, 9);
});

test('the fit carries the slots onto their targets (and is the identity on identical palettes)', () => {
  const C = make({}).colorscript;
  const A = C.slotsOf(PALS.ocean),
    B = C.slotsOf(PALS.sunset);
  const same = C.fit(A, A);
  [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0].forEach((v, i) => near(same[i], v, 1e-9, `identity [${i}]`));
  const m = C.fit(A, B);
  // the affine fit alone is a grade, not a warp: the ink and the paper (weighted) land close
  const err = (x, y) => Math.hypot(...C.toLab(x).map((v, i) => v - C.toLab(y)[i]));
  for (const j of [7, 8])
    assert.ok(err(C.affine(m, A[j]), B[j]) < 0.08, `slot ${j} lands near its target (ΔE ${err(C.affine(m, A[j]), B[j]).toFixed(3)})`);
  // with the local lattice every slot lands much closer to its target than it started
  const X = C.transformOf(Object.assign({}, C.NEUTRAL, { pal: B }), A);
  const before = A.reduce((s, a, j) => s + err(a, B[j]), 0),
    affineOnly = A.reduce(
      (s, a, j) =>
        s +
        err(
          C.affine(m, a).map(v => Math.min(1, Math.max(0, v))),
          B[j],
        ),
      0,
    ),
    after = A.reduce((s, a, j) => s + err(C.gradeColor(X, a), B[j]), 0);
  assert.ok(
    after < before * 0.35 && after < affineOnly,
    `the slots move onto the target palette (ΣΔE ${before.toFixed(2)} → affine ${affineOnly.toFixed(2)} → ${after.toFixed(2)})`,
  );
  // far from every slot the lattice adds nothing: a mid grey only takes the affine step
  const grey = [0.5, 0.5, 0.5];
  C.affine(X.m, grey).forEach((v, i) => assert.ok(Math.abs(C.gradeColor(X, grey)[i] - v) < 0.06, 'the lattice stays local'));
});

test('the tone curve is neutral at its rest values and monotone', () => {
  const C = make({}).colorscript;
  const N = C.NEUTRAL;
  for (let x = 0; x <= 1; x += 0.05) near(C.curve(x, N), x, 1e-12, `neutral at ${x}`);
  const g = Object.assign({}, N, { lift: 0.05, gamma: 1.1, light: 0.2, contrast: 1.3, gain: 1.04 });
  let prev = -1;
  for (let x = 0; x <= 1; x += 0.01) {
    const y = C.curve(x, g);
    assert.ok(y >= prev - 1e-12 && y >= 0 && y <= 1, `monotone at ${x}`);
    prev = y;
  }
  assert.ok(C.curve(0, Object.assign({}, N, { lift: 0.1 })) > 0.09, 'lift raises the black level');
});

test('auto: calm is cool, soft and desaturated; the peak hot, saturated, contrasty and accented; the release warm and light', () => {
  const C = make({}).colorscript;
  const calm = C.autoLook(0.1, 0),
    peak = C.autoLook(1, 0),
    rel = C.autoLook(0.15, 0.85);
  assert.ok(calm.temp < -0.4 && calm.sat < 0.8 && calm.contrast < 1 && calm.lift > 0, 'calm: cool, desaturated, soft');
  assert.ok(
    peak.temp > 0.4 && peak.sat > 1.2 && peak.contrast > 1.2 && peak.accent > 0.9 && peak.vignette > 0.3,
    'peak: hot, saturated, contrasty, accent',
  );
  assert.ok(rel.temp > 0.2 && rel.light > 0.05 && rel.accent < 0.1, 'release: warm and light');
  // continuous through the peak: release 0 there
  assert.deepStrictEqual(C.autoLook(1, 0), C.autoLook(1, 0));
  for (const k of ['temp', 'sat', 'contrast', 'lift', 'light']) near(C.autoLook(0.999, 0)[k], C.autoLook(0.999, 0.001)[k], 0.01, k);
});

test("auto follows the video's tension curve, and the release begins after its peak", () => {
  const R = make({ tension: 'rise-break-release', colorscript: 'auto' });
  const C = R.colorscript;
  assert.strictEqual(C.active(), true);
  const D = R.DURATION,
    early = C.at(0),
    peak = C.at(0.64 * D),
    late = C.at(D);
  assert.ok(early.temp < 0 && early.sat < 1, 'the calm opening is cool');
  assert.ok(peak.temp > 0.5 && peak.contrast > 1.25, 'the peak is hot');
  assert.ok(late.temp > 0.3 && late.light > 0.05, 'the release is warm and light (not cool, although the tension is low)');
  near(early.temp, C.autoLook(R.tension.at(0), 0).temp, 1e-12);
});

test('keys: palettes blend in OKLab between keys, fields left out are neutral, the ease shapes the segment', () => {
  const R = make({
    colorscript: [
      [0, { palette: 'ocean', temp: -0.5 }],
      ['3:0', { palette: 'sunset', grade: 'punch' }, 'linear'],
    ],
  });
  const C = R.colorscript,
    base = C.slotsOf(PALS.ocean);
  const a = C.at(0, base),
    b = C.at(R.SCENE_STARTS[2], base),
    m = C.at(R.SCENE_STARTS[2] / 2, base);
  near(a.temp, -0.5, 1e-12);
  near(b.temp, 0, 1e-12);
  near(m.temp, -0.25, 1e-9, 'linear into the second key');
  near(b.contrast, C.GRADES.punch.v.contrast, 1e-12);
  assert.strictEqual(C.hexOf(b.pal[0]), PALS.sunset.colors[0]);
  const want = C.blendLab(C.slotsOf(PALS.ocean)[0], C.slotsOf(PALS.sunset)[0], 0.5);
  m.pal[0].forEach((v, i) => near(v, want[i], 1e-9, 'the middle slot is the OKLab blend'));
  near(C.at(-3, base).temp, -0.5, 1e-12, 'before the first key: the first');
  near(C.at(99, base).contrast, C.GRADES.punch.v.contrast, 1e-12, 'after the last: the last');
});

test('a video without a colorscript: neutral everywhere, nothing installed', () => {
  const R = make({});
  assert.strictEqual(R.colorscript.active(), false);
  assert.strictEqual(R.colorscript.at(3), R.colorscript.NEUTRAL);
  assert.strictEqual(R.colorscript.transformOf(R.colorscript.NEUTRAL, null).identity, true);
});

test('errors name the key, the field and what to write', () => {
  const R = make({});
  const one = v => problems(R, v).filter(p => /colorscript/.test(p));
  assert.match(one({ colorscript: 'auto' })[0], /'auto' follows the tension curve, and this video has none — add tension:/);
  assert.match(one({ colorscript: 'atuo', tension: 'pulse' })[0], /did you mean 'auto'/);
  assert.match(one({ colorscript: [[0, { palete: 'ocean' }]] })[0], /colorscript\[0\]: unknown field 'palete' — did you mean 'palette'\?/);
  assert.match(one({ colorscript: [[0, { palette: 'oceann' }]] })[0], /no palette named "oceann" — did you mean 'ocean'\?/);
  assert.match(one({ colorscript: [[0, { sat: 3 }]] })[0], /colorscript\[0\]\.sat: a number from 0 to 2 — got 3/);
  assert.match(one({ colorscript: [[0, { contrast: 1.2 }]] })[0], /contrast belongs inside grade/);
  assert.match(one({ colorscript: [[0, { grade: 'punchy' }]] })[0], /no grade "punchy" — did you mean 'punch'\?/);
  assert.match(one({ colorscript: [[0, { grade: { vignete: 0.2 } }]] })[0], /grade: unknown field 'vignete' — did you mean 'vignette'\?/);
  assert.match(
    one({
      colorscript: [
        ['3:0', {}],
        [0, {}],
      ],
    })[0],
    /comes before the key above it/,
  );
  assert.match(one({ colorscript: [[0, {}, 'bouncy']] })[0], /no ease "bouncy"/);
  assert.match(one({ colorscript: [[99, {}]] })[0], /outside the video/);
  assert.deepStrictEqual(load.plain(one({ colorscript: [[0, { palette: 'ocean', grade: 'film' }]] })), []);
});

test('the pixel pass: exact at neutral, deterministic, the affine step and the curve as the exact colour path says', () => {
  const C = make({}).colorscript;
  const w = 64,
    h = 48,
    d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) d.set([(i * 7) & 255, (i * 13) & 255, (i * 29) & 255, 255], i * 4);
  const same = d.slice();
  C.gradePixels(same, w, h, C.transformOf(C.NEUTRAL, null));
  assert.deepStrictEqual(same, d, 'a neutral look leaves every byte');
  const X = C.transformOf(Object.assign({}, C.NEUTRAL, { temp: 0.6, sat: 1.3, lift: 0.03, contrast: 1.2 }), null);
  const a = d.slice(),
    b = d.slice();
  C.gradePixels(a, w, h, X);
  C.gradePixels(b, w, h, X);
  assert.deepStrictEqual(a, b, 'the same pixels grade the same way');
  let worst = 0;
  for (let i = 0; i < w * h; i++) {
    const want = C.gradeColor(X, [d[i * 4] / 255, d[i * 4 + 1] / 255, d[i * 4 + 2] / 255]);
    for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(a[i * 4 + c] - want[c] * 255));
    assert.strictEqual(a[i * 4 + 3], 255, 'alpha untouched');
  }
  assert.ok(worst <= 2.5, `the table path is within 2.5 levels of the exact colour (worst ${worst.toFixed(2)})`);
  // the vignette darkens the corners, not the centre
  const g = new Uint8ClampedArray(w * h * 4).fill(200);
  C.gradePixels(g, w, h, C.transformOf(Object.assign({}, C.NEUTRAL, { vignette: 1 }), null));
  const at = (x, y) => g[(y * w + x) * 4];
  assert.ok(at(w / 2, h / 2) >= 199 && at(0, 0) < 150, `vignette: centre ${at(w / 2, h / 2)}, corner ${at(0, 0)}`);
});

test("the contrast measure is the layout QA's, and the clamp pulls back just as far as it must", () => {
  const C = make({}).colorscript;
  // a box of dark ink on a light ground
  const n = 400,
    box = Array.from({ length: n }, (_, i) => (i % 5 === 0 ? [20, 20, 30] : [235, 235, 230]));
  const c = C.contrastOf(i => box[i], n, [20, 20, 30]);
  assert.ok(c > 12, `ink on paper reads (${c.toFixed(2)})`);
  assert.strictEqual(
    C.contrastOf(i => [100, 100, 100], 10, null),
    null,
    'too little to read: null',
  );
  const pct = C.contrastOf(i => box[i], n, null);
  assert.ok(pct > 12, 'the percentile measure on the same box');
  // a grade that washes the box out: contrast falls linearly with strength s
  const washed = s => 12 - 10 * s; // 12 : 1 drawn, 2 : 1 at full strength
  const r = C.clampOf(washed);
  assert.strictEqual(r.k, 0.8, 'the largest strength that still reads 3.3 : 1');
  assert.ok(r.at >= 3.3 && r.after === 2);
  assert.strictEqual(C.clampOf(s => 8 - s).k, 1, 'a grade that leaves it readable keeps full strength');
  assert.strictEqual(C.clampOf(s => 2 + s).k, 1, 'a grade that adds contrast keeps full strength');
  assert.strictEqual(C.clampOf(s => 2.5 - s).k, 0, 'text that did not read before keeps what it had: the grade is pulled back completely');
});

test('S.ink: a dark ink the grade would lift is drawn darker, so that the graded ink is as deep as authored', () => {
  const C = make({}).colorscript;
  const X = C.transformOf(Object.assign({}, C.NEUTRAL, { lift: 0.15, light: 0.3 }), null);
  const ink = '#3a3a48',
    L0 = C.toLab(C.rgbOf(ink))[0];
  assert.ok(C.toLab(C.gradeColor(X, C.rgbOf(ink)))[0] > L0 + 0.05, 'the grade lifts the ink');
  const got = C.deriveInk(ink, X);
  assert.notStrictEqual(got, ink);
  assert.ok(C.toLab(C.gradeColor(X, C.rgbOf(got)))[0] <= L0 + 0.006, 'the re-derived ink, graded, is as deep as the authored one');
  const light = '#f4f4ee',
    Xd = C.transformOf(Object.assign({}, C.NEUTRAL, { gain: 0.8 }), null);
  const lg = C.deriveInk(light, Xd);
  assert.ok(
    C.toLab(C.gradeColor(Xd, C.rgbOf(lg)))[0] > C.toLab(C.gradeColor(Xd, C.rgbOf(light)))[0] + 0.01,
    'a light ink the grade would sink is drawn lighter (as light as it can: the gain caps it)',
  );
  assert.strictEqual(
    C.deriveInk(ink, C.transformOf(Object.assign({}, C.NEUTRAL, { contrast: 1.3 }), null)),
    ink,
    'a grade that deepens the ink leaves it',
  );
});
