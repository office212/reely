/**
 * droste.test.js — modules/droste.js without a browser: the similarity that nests the frame in its own frame rect and its
 * fixed point, the zoom solve (M^−u: zoom(t) = s^(−t / D) about the fixed point, and one level of zoom carries the
 * picture onto itself), the levels painted at a phase (the set at u → 1 is the set at 0 shifted by one level, the deepest
 * fading in so it never pops), the Shepard bed the sound module plans for it, and every bad spec as one build line.
 * Run with `reely selftest droste` (or `node --test tests/unit/droste.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const W = 1080,
  H = 1920;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);
const apply = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const mul = (p, q) => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
const same = (a, b, tol, what) => a.forEach((v, n) => near(v, b[n], tol, `${what}[${n}]`));

function video(meta, v) {
  const R = load({ meta: Object.assign({ title: 'D', style: 'flat' }, meta), files: ['styles/_kit.js', 'styles/flat.js'] });
  R.video(v);
  return R;
}
const R0 = video({ scenes: 1, sceneDuration: 6 }, { scenes: [{ bg: 'day', title: 'x' }] }),
  D = R0.droste;

test('solve: the frame lands contained and centred in the rect, and the fixed point stays put', () => {
  const rect = [380, 738, 320, 512],
    sol = D.solve(rect, 0);
  near(sol.s, Math.min(320 / W, 512 / H), 1e-12, 's = min(w / W, h / H)');
  const [x0, y0] = apply(sol.m, [0, 0]),
    [x1, y1] = apply(sol.m, [W, H]);
  near((x0 + x1) / 2, 380 + 160, 1e-9, 'centred across');
  near((y0 + y1) / 2, 738 + 256, 1e-9, 'centred down');
  assert.ok(x0 >= 380 - 1e-9 && x1 <= 700 + 1e-9 && y0 >= 738 - 1e-9 && y1 <= 1250 + 1e-9, 'contained in the rect');
  for (const rot of [0, 9, -33]) {
    const s2 = D.solve(rect, rot),
      p = apply(s2.m, [s2.px, s2.py]);
    near(p[0], s2.px, 1e-9, `M(p*) = p* at ${rot}° (x)`);
    near(p[1], s2.py, 1e-9, `M(p*) = p* at ${rot}° (y)`);
    same(D.power(s2, 1), s2.m, 1e-9, `M^1 is M at ${rot}°`);
    same(mul(D.power(s2, -1), D.power(s2, 1)), [1, 0, 0, 1, 0, 0], 1e-9, `M^−1 · M = I at ${rot}°`);
    same(mul(D.power(s2, 0.3), D.power(s2, 0.7)), s2.m, 1e-9, `M^0.3 · M^0.7 = M at ${rot}°`);
    // a turned frame is contained too (so the level needs no clip and the loop's seam is exact), touching R on one axis
    const cs = [[0, 0], [W, 0], [W, H], [0, H]].map(c => apply(s2.m, c)),
      xs = cs.map(c => c[0]),
      ys = cs.map(c => c[1]);
    assert.ok(Math.min(...xs) >= 380 - 1e-9 && Math.max(...xs) <= 700 + 1e-9 && Math.min(...ys) >= 738 - 1e-9 && Math.max(...ys) <= 1250 + 1e-9, `turned frame contained at ${rot}°`);
    assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 320) < 1e-6 || Math.abs(Math.max(...ys) - Math.min(...ys) - 512) < 1e-6, `as large as fits at ${rot}°`);
  }
  assert.throws(() => D.solve([0, 0, 0, 10]), /\[x, y, w, h\] with w, h above 0/);
});

test('the zoom solve: zoom(t) = s^(−t / D) about the fixed point, and one level carries the picture onto itself', () => {
  const sol = D.solve([300, 620, 480, 640], 12),
    Dur = 6;
  for (const t of [0, 1.5, 3, 4.5, 6]) {
    const u = t / Dur,
      z = D.power(sol, -u), // the view at t: everything under M^(−u)
      mag = Math.hypot(z[0], z[1]);
    near(mag, Math.pow(sol.s, -t / Dur), 1e-12, `magnification at ${t} s`);
    const p = apply(z, [sol.px, sol.py]);
    near(p[0], sol.px, 1e-9, `the fixed point holds still at ${t} s (x)`);
    near(p[1], sol.py, 1e-9, `the fixed point holds still at ${t} s (y)`);
  }
  // at t = D level k stands exactly where level k − 1 stood at t = 0: frame(D) is frame(0), one level along
  const uD = 6 / Dur; // the phase at t = D
  for (const k of [1, 2, 3, 4]) same(D.power(sol, k - uD), D.power(sol, k - 1 - 0), 0, `level ${k} at u = 1 is exactly level ${k - 1} at u = 0`);
  same(D.power(sol, 0), [1, 0, 0, 1, 0, 0], 0, 'M^0 is exactly the identity (the outer level at u = 0 is a 1:1 blit)');
});

test('levels: depth levels at rest; under a zoom the deepest fades in, and the set at u → 1 is the set at 0 shifted', () => {
  const sol = D.solve([380, 738, 320, 512], 0),
    at = (u, depth, moving) => load.plain(D.levels(u, depth, sol, moving));
  assert.deepEqual(at(0, 4, false).map(L => [L.k, L.alpha]), [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]], 'no zoom: levels 0…depth');
  assert.deepEqual(at(0, 0, false).map(L => L.k), [0], 'depth 0: the outer level alone');
  const mid = at(0.5, 3, true);
  assert.deepEqual(mid.map(L => L.k), [0, 1, 2, 3, 4], 'at u = 0.5: the outer level covers, three inner, and one fading in');
  near(mid[4].alpha, 0.5, 1e-12, 'the deepest level fades in with frac(u)');
  assert.ok(mid[0].scale > 1 && mid[1].scale < 1, 'the outer level is magnified, the next is not');
  const end = at(1 - 1e-9, 3, true),
    start = at(0, 3, true);
  assert.deepEqual(end.map(L => L.k - 1), [-1, 0, 1, 2, 3], 'at u → 1: shifted by one level (−1 is the outer one, off screen)');
  assert.equal(start.length, 4, 'at u = 0: four levels, nothing fading');
  start.forEach((L, n) => near(end[n + 1].scale, L.scale, 1e-6, `level ${L.k} at u = 0 matches level ${L.k + 1} at u → 1 in size`));
  near(end[end.length - 1].alpha, 1, 1e-6, 'and the deepest has faded in all the way');
  const tiny = at(0, 8, false);
  assert.ok(tiny.length < 9 && tiny.every(L => L.scale * W >= 0.5), 'a level under half a pixel is not painted');
  // a turn leaves the corners of the frame open: the level outside the outer one is painted too
  const turned = D.solve([108, 192, 864, 1536], 40);
  assert.ok(load.plain(D.levels(0.5, 2, turned, true))[0].k < 0, 'with a 40° turn of a large frame the level around the outer one covers the corners');
  assert.ok(D.covers(sol, 0, 0, []), 'at rest the outer level covers the frame');
});

test('phase: a video-level zoom runs over the video, a scene-level one over its scene; past D it runs on', () => {
  const R = video({ scenes: 2, sceneDuration: 3 }, { scenes: [{ bg: 'day', title: 'a' }, { bg: 'day', title: 'b' }] }),
    v = R.droste.norm({ zoom: 'loop' }, 'video'),
    s = R.droste.norm({ zoom: 2 }, 'scene');
  near(R.droste.phase(v, 1, 4.5, 1.5), 0.75, 1e-12, 'video level: T / D');
  near(R.droste.phase(v, 1, 6.2, 3.2), 6.2 / 6, 1e-12, 'the outgoing scene of the loop cut runs past D (u past 1: the same picture as u − 1)');
  near(R.droste.phase(s, 1, 4.5, 1.5), 1, 1e-12, 'scene level: n · local / its length');
  assert.equal(R.droste.phase(R.droste.norm({ depth: 3 }, 'scene'), 0, 2, 2), 0, 'no zoom: phase 0');
});

test('the sound: a Shepard bed over the span that rises one octave per level, planned by modules/sound.js', () => {
  const R = video({ scenes: 1, sceneDuration: 6, loop: 'on' }, { droste: { zoom: 'loop', sound: 'shepard' }, scenes: [{ bg: 'day', title: 'x' }] }),
    plan = load.plain(R.sound.plan(R._video, { DURATION: 6, loop: true })),
    beds = plan.events.filter(e => e.type === 'buffer' && e.bus === 'bed');
  assert.deepEqual(plan.problems, []);
  assert.equal(beds.length, 1, 'one bed');
  near(beds[0].t, 0, 1e-12, 'from the start');
  near(beds[0].end, 6, 1e-12, 'to the end: its loop point is the video');
  const spec = Object.values(plan.recipes)[0].spec;
  assert.equal(spec.type, 'shepard');
  assert.equal(spec.direction, 'up');
  assert.equal(spec.octaves, 1, 'one level of zoom: one octave');
  const out = R.droste.bedOf(R.droste.norm({ zoom: -2, sound: { gain: 0.3, partials: 8, base: 25 } }, 'scene'));
  assert.deepEqual(load.plain(out.synth), { type: 'shepard', partials: 8, base: 25, direction: 'down', octaves: 2 }, 'flying out falls');
  near(out.gain, 0.3, 0, 'its gain');
  const plainVideo = { scenes: [{ bg: 'day' }] };
  assert.equal(R.droste.withBeds(plainVideo), plainVideo, 'a video without droste sound is planned as it is');
  const scene = load.plain(R.droste.withBeds({ scenes: [{ droste: { zoom: 1, sound: 'shepard' }, sound: { beds: [{ synth: { type: 'noise' } }] } }] }).scenes[0].sound.beds);
  assert.equal(scene.length, 2, "a scene's droste adds its bed beside the scene's own");
});

test('validate: every bad droste is one line that says what to write', () => {
  const R = video({ scenes: 2, sceneDuration: 3 }, { scenes: [{ bg: 'day', title: 'a' }, { bg: 'day', title: 'b' }] }),
    probs = (v, meta) => load.plain(R.validate(Object.assign({ scenes: [{ bg: 'day', block: { type: 'figure', object: 'phone' } }, { bg: 'day' }] }, v), { meta: meta || {} })).filter(l => /droste/.test(l));
  const good = { droste: { frame: 'figure', depth: 3, zoom: 'loop', sound: 'shepard' } };
  assert.deepEqual(probs(Object.assign({ scenes: [{ bg: 'day', block: { type: 'figure', object: 'phone' } }, { bg: 'day', droste: false }] }, good)), [], 'a good video-level droste');
  assert.ok(
    probs(good).some(l => /^scene 2: droste\.frame \(the video's droste\) 'figure' — this scene has no block and no draw\(\) to show one: .* or droste: false on this scene$/.test(l)),
    "a video-level 'figure' frame on a scene with nothing to frame",
  );
  assert.ok(
    probs({ droste: { depth: 2 }, react: { camera: { shake: 'bass' } }, scenes: [{ bg: 'day', block: { type: 'figure', object: 'phone' }, react: { block: { scale: 'onset' } } }, { bg: 'day', droste: false }] }).some(l =>
      /^scene 1: react\.camera shakes the camera/.test(l),
    ),
    "the video's react camera still applies to a scene whose react names other parts",
  );
  const R3 = load({ meta: { title: 'D', style: 'three3d', scenes: 1, sceneDuration: 3 } });
  R3.video({ scenes: [{ bg: 'day' }] });
  assert.ok(
    load.plain(R3.validate({ droste: { frame: [300, 600, 480, 640] }, scenes: [{ bg: 'day' }] }, { meta: {}, style: { id: 'three3d' } })).some(l => /^droste: \/\/@style three3d is a 3D stage/.test(l)),
    'no droste in a 3D style',
  );
  assert.deepEqual(probs({ scenes: [{ bg: 'day', droste: { frame: [300, 600, 480, 640], depth: 3, rot: -6, lag: 0.4 } }, { bg: 'day', droste: false }] }), []);
  const lines = [
    [{ droste: { frmae: 'figure' } }, /no key 'frmae' — did you mean 'frame'\?/],
    [{ droste: { frame: 'phone' } }, /droste\.frame: 'figure', \{ block: n \} \(n from 1\) or \[x, y, w, h\]/],
    [{ droste: { frame: [900, 100, 400, 400] } }, /reaches outside the 1080×1920 frame/],
    [{ droste: { frame: [0, 0, 1080, 1920] } }, /holds the picture at 100 % — make it smaller/],
    [{ droste: { depth: 12 } }, /depth: a whole number of levels 0…8/],
    [{ droste: { zoom: 'forever' } }, /zoom: 'loop' \(one level over the span: an endless zoom\) or a number/],
    [{ droste: { spiral: true } }, /spiral: the Escher log-polar spiral is not built.*write rot: <degrees per level>/],
    [{ droste: { zoom: 1, lag: 0.3 } }, /lag shows each level at another time.*use lag without a zoom/],
    [{ droste: { zoom: 1, at: 1 } }, /a zoom runs from the first frame.*leave at out, or zoom: 0/],
    [{ droste: { at: '@nothing' } }, /droste\.at: /],
    [{ droste: { sound: 'organ' } }, /sound: 'shepard' or \{ gain, partials, base \}/],
    [{ droste: { zoom: 1.5, sound: 'shepard' } }, /zoom 1\.5 is not whole — write zoom: 2/],
    [{ droste: { sound: { base: 60, partials: 10 } } }, /reaches 61440 Hz.*lower base/],
    [{ scenes: [{ bg: 'day', droste: { zoom: 'loop' } }, { bg: 'day' }] }, /scene 1: droste\.zoom: 'loop' closes over the video.*zoom: 1/],
    [{ scenes: [{ bg: 'day', droste: { frame: { block: 2 } } }, { bg: 'day' }] }, /scene 1: droste\.frame: \{ block: 2 \} — this scene has 0 blocks/],
    [{ droste: { depth: 3 }, camera: 'push-in' }, /scene 1: a droste paints this scene's world itself, so the video's camera would not move it/],
    [{ scenes: [{ bg: 'day', camera: 'drift', droste: { depth: 2 } }, { bg: 'day' }] }, /scene 1: a droste paints this scene's world itself.*remove camera here, or droste: false/],
    [{ droste: false }, /at video level leave droste out/],
  ];
  for (const [v, re] of lines) {
    const got = probs(v);
    assert.ok(got.some(l => re.test(l)), `${JSON.stringify(v)} → ${re}\n  got: ${got.join('\n       ')}`);
  }
  assert.deepEqual(probs({ droste: { depth: 0 } }), [], 'depth 0 is allowed (no droste at all)');
  assert.equal(R.droste.specOf({ droste: { depth: 0 }, scenes: [{}] }, 0).depth, 0);
  assert.equal(R.droste.specOf({ droste: { depth: 3 }, scenes: [{ droste: false }] }, 0), null, 'droste: false on a scene turns it off there');
});

test("record.py's scene cache: a lagged scene depends on every scene (its levels show earlier times); others add nothing", () => {
  const R = video({ scenes: 2, sceneDuration: 3 }, { scenes: [{ bg: 'day', title: 'a' }, { bg: 'day', droste: { frame: [300, 620, 480, 640], depth: 2, lag: 0.5 } }] });
  assert.equal(R.droste.fingerprint(0), '', 'a scene without a droste');
  assert.match(R.droste.fingerprint(1), /^\|droste-lag:\[/, 'the lagged scene carries the scenes');
  const S = video({ scenes: 1, sceneDuration: 3 }, { droste: { frame: [300, 620, 480, 640] }, scenes: [{ bg: 'day' }] });
  assert.equal(S.droste.fingerprint(0), '', 'a video-level droste is in the fingerprint already (keys.video)');
});
