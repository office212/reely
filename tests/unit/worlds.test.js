/**
 * worlds.test.js — living styles (modules/worlds.js): the plan a video's `worlds` and its scenes' `world` compile into —
 * the stretches, the changes between them (at a cut: the cut itself; inside a scene: a blend under the running scene),
 * the per-scene entries the player looks up per frame — and every refusal: overlapping worlds, a 3D style, an unknown
 * via with its spelling, a change that cannot fit its scene, a moving cut inside a scene. Pixels are tests/browser/worlds.py's
 * job. Run with `reely selftest worlds`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const META = { scenes: 3, sceneDuration: 4, style: 'flat' };
const fresh = () => load({ meta: META });
const envOf = (R, worlds, scenes = [{}, {}, {}], extra = {}) =>
  Object.assign(
    { video: { scenes, worlds }, base: 'flat', baseId: 'flat', timeAt: R.timeAt, SCENES: R.SCENES, STARTS: R.SCENE_STARTS, DURS: R.SCENE_DURS, DURATION: R.DURATION },
    extra,
  );
const plan = (R, worlds, scenes, extra) => load.plain(R.worlds.compile(envOf(R, worlds, scenes, extra)));
const problems = (R, worlds, scenes, extra) => {
  const out = [];
  R.worlds.compile(envOf(R, worlds, scenes, extra), out);
  return load.plain(out);
};

test('a change on a scene start is the cut; one inside a scene is a blend over its via', () => {
  const R = fresh();
  const p = plan(R, [{ from: '2:0', style: 'pixel' }, { from: '3:1', style: 'watercolor' }]);
  assert.deepEqual(
    p.changes.map(c => [c.T, c.from, c.to, c.cut, c.j, c.via.type, c.via.duration]),
    [
      [4, 'flat', 'pixel', true, 1, 'pixelate', 1.2],
      [9, 'pixel', 'watercolor', false, 2, 'bloom', 1.6],
    ],
    'each world arrives through its own default mask',
  );
  assert.deepEqual(p.scenes[0], [{ a: 0, b: 4, key: 'flat' }]);
  assert.deepEqual(p.scenes[1], [{ a: 0, b: 4, key: 'pixel' }]);
  const s3 = p.scenes[2];
  assert.equal(s3[0].a, 1);
  assert.equal(s3[0].b, 2.6);
  assert.equal(s3[0].change.to, 'watercolor', 'the blend comes first: it wins over the entry under it');
  assert.deepEqual(s3.slice(1), [
    { a: 0, b: 1, key: 'pixel' },
    { a: 1, b: 4, key: 'watercolor' },
  ]);
});

test('`to` hands the video back to its own style, through `out` when written', () => {
  const R = fresh();
  const p = plan(R, [{ from: '1:1', to: '2:2', style: 'neon', via: 'scan', out: { type: 'dissolve', duration: 0.5 } }]);
  assert.deepEqual(
    p.changes.map(c => [c.T, c.from, c.to, c.cut, c.via.type, c.via.duration]),
    [
      [1, 'flat', 'neon', false, 'scan', 1],
      [6, 'neon', 'flat', false, 'dissolve', 0.5],
    ],
  );
  assert.deepEqual(load.plain(p.timeline.map(s => [s.a, s.b, s.key])), [
    [0, 1, 'flat'],
    [1, 6, 'neon'],
    [6, 12, 'flat'],
  ]);
});

test("a scene's own world is its whole length; neighbours in the same world are one stretch", () => {
  const R = fresh();
  const p = plan(R, undefined, [{}, { world: 'pixel' }, { world: { style: 'pixel' } }]);
  assert.equal(p.segments.length, 1);
  assert.deepEqual([p.segments[0].a, p.segments[0].b], [4, 12]);
  assert.equal(p.changes.length, 1, 'one change: into scene 2; none between scenes 2 and 3');
  assert.match(problems(R, undefined, [{}, { world: { style: 'pixel', from: 1 } }, {}])[0], /a scene's world is the whole scene: leave out from \/ to/);
});

test('a world may wear its own palette: the registry key says which', () => {
  const R = fresh();
  assert.equal(R.worlds.keyOf('pixel', null), 'pixel');
  assert.equal(R.worlds.keyOf('pixel', 'arctic'), 'pixel@arctic');
  assert.match(R.worlds.keyOf('pixel', 'a=#ff0000 b=#00ff00'), /^pixel@c[0-9a-z]+$/);
  assert.equal(R.worlds.keyOf('pixel', 'a=#ff0000 b=#00ff00'), R.worlds.keyOf('pixel', 'a=#ff0000 b=#00ff00'), 'the same pairs → the same instance');
  const p = plan(R, [{ from: '2:0', style: 'blueprint', palette: 'arctic' }]);
  assert.equal(p.changes[0].to, 'blueprint@arctic');
  assert.equal(p.changes[0].via.type, 'wipe', "blueprint's own mask");
});

test('overlapping worlds are one problem, and nothing else is said about them', () => {
  const R = fresh();
  const got = problems(R, [{ from: 0, to: 6, style: 'pixel' }, { from: 5, style: 'neon' }]);
  assert.deepEqual(got, ['worlds[1] (neon, from 5.00 s) starts while worlds[0] (pixel) still runs until 6.00 s — worlds take turns: end the first one sooner (`to`) or start this one later']);
});

test('realistic and three3d are refused: a world is a 2D style painted twice through a mask', () => {
  const R = fresh();
  for (const st of ['realistic', 'three3d']) assert.match(problems(R, [{ from: '2:0', style: st }])[0], new RegExp(`^worlds\\[0\\]: style "${st}" is a 3D stage .* choose a 2D style$`));
});

test('an unknown via, ease or key gets its spelling', () => {
  const R = fresh();
  assert.match(problems(R, [{ from: '2:0', style: 'pixel', via: 'pixelat' }])[0], /^worlds\[0\]\.via: unknown type "pixelat" — did you mean 'pixelate'\? \(a world arrives through bloom, pixelate, scan, paper-tear, tear, cut, /);
  assert.match(problems(R, [{ from: '2:0', style: 'pixel', via: { type: 'bloom', ease: 'ioCubc' } }])[0], /ease "ioCubc" is not an ease — did you mean 'ioCubic'\?/);
  assert.match(problems(R, [{ from: '2:0', style: 'pixel', pallete: 'arctic' }])[0], /^worlds\[0\]: unknown key "pallete" — did you mean 'palette'\?/);
  assert.match(problems(R, [{ from: '2:0', style: 'pixel', via: { type: 'bloom', duration: 0 } }])[0], /duration must be seconds above 0/);
});

test("a change that cannot fit its scene says how long it may be; a moving cut inside a scene is refused", () => {
  const R = load({ meta: { scenes: 3, sceneDurations: [4, 2, 4], style: 'flat' } });
  const cut = problems(R, [{ from: '2:0', style: 'watercolor', via: { type: 'bloom', duration: 2.5 } }]);
  assert.match(cut[0], /^worlds\[0\]\.via: the change into watercolor at 4\.00 s is the cut into scene 2, and scene 2 lasts 2\.00 s — its bloom takes 2\.5 s and cannot fit in this short beat: shorten via\.duration to 2 s or less/);
  const mid = problems(R, [{ from: '2:1.2', style: 'watercolor' }]);
  assert.match(mid[0], /runs 1\.6 s \(its bloom\) and scene 2 ends 0\.80 s after it begins \(scene 2 is a short beat of 2\.00 s\) — start it earlier, shorten via\.duration to 0\.8 s, or put it on the cut \('3:0'\)/);
  const push = problems(R, [{ from: '1:1', style: 'pixel', via: 'push' }]);
  assert.match(push[0], /happens inside scene 1, and a push moves two pictures — inside a scene there is one: put the change on a cut \('2:0'\)/);
  assert.deepEqual(problems(R, [{ from: '2:0', style: 'pixel', via: 'push' }]), [], 'on a cut a push is fine');
});

test('a world from the first frame changes nothing; a change at the very end is dropped', () => {
  const R = fresh();
  const p = plan(R, [{ from: 0, to: 12, style: 'pixel' }]);
  assert.equal(p.changes.length, 0);
  assert.deepEqual(p.scenes.map(s => s.map(x => x.key)), [['pixel'], ['pixel'], ['pixel']]);
});

test("the loop's wrap is a change at scene 1 when the last world is not the first", () => {
  const R = fresh();
  const p = plan(R, [{ from: '3:0', style: 'pixel' }], undefined, { loop: true });
  const wrap = p.changes.find(c => c.wrap);
  assert.ok(wrap, 'a wrap change');
  assert.deepEqual([wrap.T, wrap.from, wrap.to, wrap.cut, wrap.j], [0, 'pixel', 'flat', true, 0]);
});

test('a video without worlds: no plan, no key, no fingerprint, and the hook answers nothing', () => {
  const R = fresh();
  assert.equal(R.worlds.active(), false);
  assert.equal(R.worlds.styleFor(0, 1), undefined);
  assert.equal(R.worlds.fingerprint(0), '');
  assert.deepEqual(load.plain(R.worlds.styles({ scenes: [{}] })), []);
  assert.deepEqual(load.plain(R.worlds.validate({ scenes: [{}] })), []);
});

test('styles() names every style the worlds wear, for build.py to bundle', () => {
  const R = fresh();
  const got = load.plain(R.worlds.styles({ scenes: [{}, {}, { world: 'woodcut' }], worlds: [{ from: '2:0', to: '2:2', style: 'pixel', palette: 'arctic' }] }, { meta: META }));
  assert.deepEqual(
    got.map(s => [s.style, s.key, s.palette]),
    [
      ['pixel', 'pixel@arctic', 'arctic'],
      ['woodcut', 'woodcut', null],
    ],
  );
});

test("a scene's own transition is the cut into the new world; written beside a via it is a problem", () => {
  const R = fresh();
  const scenes = [{}, { transition: { type: 'morph', from: 'sun', to: 'globe' } }, {}];
  const p = plan(R, [{ from: '2:0', style: 'pixel' }], scenes);
  assert.deepEqual(
    p.changes.map(c => [c.T, c.to, c.cut, c.own, c.via.type]),
    [[4, 'pixel', true, true, 'morph']],
    "the scene's morph stays the cut: the world's default mask does not replace it",
  );
  const bad = problems(R, [{ from: '2:0', style: 'pixel', via: 'bloom' }], scenes);
  assert.equal(bad.length, 1);
  assert.match(bad[0], /^worlds\[0\]\.via: the change into pixel at 4\.00 s is the cut into scene 2, and scene 2 writes its own transition \("morph"\) — one cut, one transition/);
});
