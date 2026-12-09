/**
 * loop.test.js — modules/loop.js: phases that close over the video, and what record.py's scene cache must know in a loop
 * (scene 1 is cut into from the last scene). Run with `reely selftest loop` (or `node --test tests/unit/loop.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const STYLE = ['styles/_kit.js', 'styles/flat.js'];
function boot(meta, scenes) {
  const R = load({ meta: Object.assign({ title: 'L', style: 'flat', scenes: scenes.length, sceneDuration: 2 }, meta), files: STYLE });
  R.video({ scenes });
  return R;
}
const three = last => [{ bg: 'day', title: 'One' }, { bg: 'cool', title: 'Two' }, { bg: 'warm', title: last }];

test('Reel.loop.phase closes over the video', () => {
  const R = boot({ loop: 'on' }, three('Three'));
  assert.equal(R.loop.phase(0, 2), 0);
  assert.equal(R.loop.phase(R.DURATION, 2), 0);
  assert.ok(Math.abs(R.loop.phase(R.DURATION / 4, 2) - 0.5) < 1e-12);
  assert.throws(() => R.loop.phase(1, 1.5), /whole cycles/);
});

test("in a loop scene 1's fingerprint carries the last scene: an edit there re-records the wrap", () => {
  const a = boot({ loop: 'on' }, three('Three')),
    b = boot({ loop: 'on' }, three('Three, again'));
  assert.notEqual(a.loop.fingerprint(0), b.loop.fingerprint(0), 'scene 1 changes with the last scene');
  assert.equal(a.loop.fingerprint(1), '', 'the other scenes do not');
  assert.equal(boot({}, three('Three')).loop.fingerprint(0), '', 'outside a loop nothing is added: the caches stay valid');
  assert.equal(boot({ loop: 'on' }, [{ bg: 'day', title: 'Alone' }]).loop.fingerprint(0), '', 'a one-scene loop has no cut into it');
});

// ── the seam (`loop: { seam }`): what the wrap from the last scene into the first is ──────────────────────────────
const fig = (object, extra) => ({ type: 'figure', object, label: object, ...(extra || {}) });
test("loop.seam 'auto': a morph between two library objects, a match between figures, else the style's own cut", () => {
  const R = boot({ loop: 'on' }, three('Three'));
  const has = n => R.objects.has(n),
    S = (a, b) => ({ loop: { seam: 'auto' }, scenes: [{ block: a }, { title: 'mid' }, { block: b }] });
  let got = R.loop.seamFor(S(fig('sun'), fig('moon')), has);
  assert.equal(got.spec.type, 'morph');
  assert.equal(got.spec.from, 'moon', "from the last scene's object…");
  assert.equal(got.spec.to, 'sun', "…to scene 1's");
  got = R.loop.seamFor(S(fig('sun'), fig('sun')), has);
  assert.equal(got.spec.type, 'match', 'the same object: a match carries it');
  got = R.loop.seamFor(S({ type: 'counter', to: 5 }, fig('sun')), has);
  assert.equal(got.spec.type, 'match', 'figures without a shared object: a match');
  got = R.loop.seamFor(S(fig('sun', { at: 1.2 }), fig('moon')), has);
  assert.equal(got.spec, null, "scene 1's figure enters late: nothing to land on — the style's cut");
  got = R.loop.seamFor({ loop: { seam: 'auto' }, scenes: [{ title: 'a' }, { title: 'b' }] }, has);
  assert.equal(got.spec, null);
  got = R.loop.seamFor({ loop: { seam: 'auto' }, scenes: [{ block: fig('sun'), transition: { type: 'iris' } }, { block: fig('moon') }] }, has);
  assert.equal(got.spec, null, "scene 1's own transition wins");
});

test("loop.seam: 'match', 'morph', 'cut', a transition by name or spec, and the problems", () => {
  const R = boot({ loop: 'on' }, three('Three'));
  const has = n => R.objects.has(n),
    V = (seam, a = fig('sun'), b = fig('moon')) => ({ loop: { seam }, scenes: [{ block: a, transition: { intro: false } }, { block: b }] });
  assert.equal(R.loop.seamFor(V('cut'), has).spec.type, 'cut');
  assert.equal(R.loop.seamFor(V('match'), has).spec.type, 'match');
  assert.equal(R.loop.seamFor(V('match'), has).spec.intro, false, 'what scene 1 writes of its cut is kept');
  assert.deepEqual(load.plain(R.loop.seamFor(V({ type: 'push', dir: 'left' }), has).spec), { intro: false, type: 'push', dir: 'left' });
  assert.equal(R.loop.seamFor(V('iris'), has).spec.type, 'iris');
  assert.match(R.loop.seamFor(V('morph', { type: 'counter', to: 3 }), has).problems[0], /library object/);
  assert.match(R.loop.seamFor(V('match', Object.assign(fig('sun'), { at: 2 })), has).problems[0], /first frame/);
  assert.match(R.loop.seamFor({ loop: { seem: 'auto' }, scenes: [{}, {}] }, has).problems[0], /no key 'seem'/);
});

test("loop.narration: 'across' or { across: '@word' } (tools/across.py lays it out); anything else is a problem", () => {
  const R = boot({ loop: 'on' }, three('Three'));
  const has = n => R.objects.has(n),
    N = (narration, n = 2) => ({ loop: { seam: 'cut', narration }, scenes: Array.from({ length: n }, () => ({ title: 'x' })) });
  assert.deepEqual(load.plain(R.loop.seamFor(N('across'), has).problems), []);
  assert.deepEqual(load.plain(R.loop.seamFor(N({ across: '@starts' }), has).problems), []);
  assert.deepEqual(load.plain(R.loop.seamFor(N(false), has).problems), []);
  assert.match(R.loop.seamFor(N('round'), has).problems[0], /loop\.narration: 'across'/);
  assert.match(R.loop.seamFor(N({ across: 'starts' }), has).problems[0], /\{ across: '@word' \}/);
  assert.match(R.loop.seamFor(N({ over: '@x' }), has).problems[0], /loop\.narration/);
  assert.match(R.loop.seamFor(N('across', 1), has).problems[0], /one scene/);
});

test('the seam is laid under scene 1 when the video registers, and validated by the build', () => {
  const R = boot({ loop: 'on' }, [{ bg: 'day', block: fig('sun') }, { bg: 'cool' }, { bg: 'warm', block: fig('moon') }]);
  // boot() registered a video without `loop`: nothing changes
  assert.equal(R._video.scenes[0].transition, undefined);
  const L = load({ meta: { title: 'L', style: 'flat', scenes: 3, sceneDuration: 2, loop: 'on' }, files: STYLE });
  L.video({ loop: { seam: 'auto' }, scenes: [{ bg: 'day', block: fig('sun') }, { bg: 'cool' }, { bg: 'warm', block: fig('moon') }] });
  assert.equal(L._video.scenes[0].transition.type, 'morph');
  assert.equal(L.validate(L._video).length, 0);
  assert.equal(L.loop.seam().spec.type, 'morph');
  const N = load({ meta: { title: 'L', style: 'flat', scenes: 2, sceneDuration: 2 }, files: STYLE });
  N.video({ loop: { seam: 'auto' }, scenes: [{ bg: 'day' }, { bg: 'cool' }] });
  assert.match(N.validate(N._video).join('\n'), /no \/\/@loop on/);
});
