/**
 * extend.test.js — the extension backbone without a browser: Reel.extend's registry (order, lookups, what it refuses
 * and what it says instead), Reel.validate (the blocks' problems + every extension's, one crash = one line), anchor heads
 * an extension brings, and a scene file that registers its own extension. The hooks that draw are measured on real
 * pixels by tests/browser/extend.py.
 * Run with `reely selftest extend` (or `node --test tests/unit/extend.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const META = {
  scenes: 3,
  narration: {
    scenes: [
      { duration: 4, words: [['Ice', 0.9, 1.1], ['floats.', 1.2, 1.7]] },
      { duration: 5, words: [['Tiny', 4.9, 5.2], ['molecules', 5.25, 5.9]] },
      { duration: 4, words: [['Done.', 9.9, 10.4]] },
    ],
  },
};
const message = fn => {
  try {
    fn();
  } catch (e) {
    return e.message;
  }
  return null;
};
// The engine modules in modules/ are loaded too (as in the build): the tests use ids of their own ('t-…') and look at those.
const ids = R => load.plain(R.ext.all().map(d => d.id)).filter(id => id.startsWith('t-'));

test('the registry orders by order, then id; the default order is 100', () => {
  const R = load(),
    modules = R.ext.all().length;
  const a = R.extend({ id: 't-tracks', order: 30 });
  R.extend({ id: 't-video' }); // a scene file's extension: no order → after the engine modules
  R.extend({ id: 't-camera', order: 20 });
  R.extend({ id: 't-beta', order: 20 });
  R.extend({ id: 't-motion', order: 10 });
  assert.equal(a, R.ext('t-tracks'), 'Reel.extend returns the def, Reel.ext finds it');
  assert.deepEqual(ids(R), ['t-motion', 't-beta', 't-camera', 't-tracks', 't-video']);
  const orders = load.plain(R.ext.all().map(d => d.order));
  assert.deepEqual(orders, orders.slice().sort((x, y) => x - y), 'the modules interleave by order');
  assert.equal(R.ext('t-video').order, 100);
  assert.equal(R.ext('t-nope'), undefined, 'a module that is not in this build: undefined, never a throw');
  const all = R.ext.all();
  all.pop();
  assert.equal(R.ext.all().length, modules + 5, 'ext.all() is a copy');
  assert.equal(R.ext.source('t-camera'), null, 'no document in node: the registering script is unknown');
});

test('hooks are called with the def as `this`, in order', () => {
  const R = load({ meta: META }),
    seen = [];
  R.extend({ id: 't-late', order: 50, validate() { seen.push(this.id); } }); // prettier-ignore
  R.extend({ id: 't-early', order: 5, validate() { seen.push(this.id); } }); // prettier-ignore
  R.validate({ scenes: [{}, {}, {}], titles: ['', '', ''] });
  assert.deepEqual(seen, ['t-early', 't-late']);
});

test('Reel.extend refuses what would be silently ignored, and says what to write', () => {
  const R = load();
  assert.match(message(() => R.extend()), /Reel\.extend needs one object \{ id, order, …hooks \} — got undefined/);
  assert.match(message(() => R.extend([])), /got an array/);
  assert.match(message(() => R.extend({ order: 2 })), /the id must be a name — a letter, then letters, digits, '-' or '_' \(e\.g\. id: 'camera'\)/);
  assert.match(message(() => R.extend({ id: '9lives' })), /the id must be a name/);
  assert.match(message(() => R.extend({ id: 'x', order: 'first' })), /order must be a number \(lower = earlier \/ outermost; motion 10, camera 20, tracks 30\) — got "first"/);
  assert.match(message(() => R.extend({ id: 'x', order: NaN })), /order must be a number/);
  assert.match(message(() => R.extend({ id: 'x', world: true })), /the hook 'world' must be a function — got boolean/);
  assert.match(message(() => R.extend({ id: 'x', time: 2 })), /the hook 'time' must be a function — got number/, 'the time warp is a hook now (modules/timewarp.js)');
  assert.match(message(() => R.extend({ id: 'x', styleFor: 'pixel' })), /the hook 'styleFor' must be a function — got string/, 'living styles: styleFor is a hook now (modules/worlds.js)');
  // the planned hooks are refused by name: a module written for them must not believe it runs
  for (const k of ['sceneTime']) assert.match(message(() => R.extend({ id: 'x', [k]: () => 0 })), new RegExp(`the hook '${k}' — .* — is planned and not built yet`), k);
  // a near miss of a hook name is a typo, unless it is plainly a name of its own
  assert.match(message(() => R.extend({ id: 'x', udner() {} })), /'udner' is not a hook — did you mean 'under'\?/);
  assert.match(message(() => R.extend({ id: 'x', wrold() {} })), /did you mean 'world'\?/);
  assert.match(message(() => R.extend({ id: 'x', Frame() {} })), /did you mean 'frame'\?/);
  assert.match(message(() => R.extend({ id: 'x', valdate() {} })), /did you mean 'validate'\?/);
  assert.match(message(() => R.extend({ id: 'x', anchor: { beat: () => 1 } })), /'anchor' is not a hook — did you mean 'anchors'\?/);
  assert.match(message(() => R.extend({ id: 'x', sceneTiem() {} })), /did you mean 'sceneTime'\?/);
  assert.doesNotThrow(() => R.extend({ id: 't-own', frames() {}, scenes() {}, style() {}, pop() {}, stop() {}, cover() {}, at() {}, host() {}, tops: 3 }), 'API names of its own (a plural or singular of a hook too)');
  const refused = { id: 't-z', udner() {} };
  message(() => R.extend(refused));
  assert.equal(refused.order, undefined, 'a refused def is left as it was (no default order written into it)');
  assert.match(message(() => R.extend({ id: 't-y', anchors: { beat: 3 } })), /anchors must be an object of functions \{ head\(arg, ctx\) → seconds \}/);
  assert.match(message(() => R.extend({ id: 't-y', anchors: { tick: () => 1, Beat: () => 1 } })), /Reel\.extend\("t-y"\): "Beat" cannot be an anchor head — use one lower-case word other than start \/ end/);
  assert.equal(R.anchors.has('tick'), false, 'a refused def defines none of its heads');
  assert.match(message(() => R.extend({ id: 't-y', about: ['two', 'lines'] })), /about must be one line of text/);
  assert.match(message(() => R.extend({ id: 't-y', keys: ['camera'] })), /keys must be \{ scene: \['…'\], video: \['…'\], mix: \['…'\], meta: \['…'\], audio: \['…'\] \}/);
  assert.match(message(() => R.extend({ id: 't-y', keys: { scenes: ['camera'] } })), /keys must be/);
  assert.deepEqual(ids(R), ['t-own'], 'nothing refused was registered');
});

test('a taken id fails the build (node has no document: this is the probe); so does a taken anchor head', () => {
  const R = load();
  R.extend({ id: 't-camera', order: 20, anchors: { tock: () => 1 } });
  assert.match(message(() => R.extend({ id: 't-camera' })), /Reel\.extend\("t-camera"\): an extension with this id is already registered \(by a module or earlier in this file\) — give this one another id, or remove the other/);
  assert.equal(R.ext('t-camera').order, 20, 'the first one stays');
  assert.match(message(() => R.extend({ id: 't-other', anchors: { tock: () => 2 } })), /Reel\.extend\("t-other"\): the anchor head '@tock' is already provided by the extension 't-camera' — one head, one meaning/);
  R.anchors.define('tack', () => 3);
  assert.match(message(() => R.extend({ id: 't-other', anchors: { tack: () => 2 } })), /the anchor head '@tack' is already provided by Reel\.anchors\.define/);
  assert.equal(R.ext('t-other'), undefined);
});

test('Reel.validate: the blocks, then every extension; a throw is one line naming the extension', () => {
  const R = load({ meta: META }),
    video = { scenes: [{ blocks: [{ type: 'nope' }] }, {}, {}], titles: ['', '', ''] },
    seenEnv = [];
  const blocks = load.plain(R.blocks.validate(video));
  assert.equal(blocks.length, 1);
  assert.deepEqual(load.plain(R.validate(video)).slice(0, 1), blocks, "the blocks' problems come first");
  const before = R.validate(video).length; // (and whatever the engine modules of this build say)
  R.extend({ id: 't-b-checker', order: 1e6 + 2, validate: (v, env) => (seenEnv.push(env), ['scene 2: camera must be a move name — got 3', null, '']) });
  R.extend({ id: 't-a-crash', order: 1e6 + 1, validate: () => { throw new Error('cannot read x of undefined'); } }); // prettier-ignore
  R.extend({ id: 't-c-odd', order: 1e6 + 3, validate: () => 'one string' });
  R.extend({ id: 't-d-quiet', order: 1e6 + 4, validate: () => undefined });
  const out = load.plain(R.validate(video, { meta: { title: 'T', beats: 'x.beats.json' } })).slice(before);
  assert.match(out[0], /^extension 't-a-crash' failed while checking the video: cannot read x of undefined — its validate\(video, env\) threw: a bug in that extension/);
  assert.equal(out[1], 'scene 2: camera must be a move name — got 3', 'the lines as written; null and empty lines are dropped');
  assert.match(out[2], /^extension 't-c-odd': validate\(video, env\) must return an array of problem lines \(or nothing\) — it returned string/);
  assert.equal(out.length, 3, 'one crash costs one line, and the checks after it still run');
  const env = seenEnv[0];
  assert.equal(env.SCENES, 3);
  assert.deepEqual(load.plain(env.DURS), [4, 5, 4]);
  assert.deepEqual(load.plain(env.STARTS), [0, 4, 9, 13]);
  assert.equal(env.DURATION, 13);
  assert.equal(env.W, 1080);
  assert.equal(env.meta.beats, 'x.beats.json', "the page's meta as the build passes it");
  assert.equal(env.timeOf(1, '@molecules'), 1.25, 'timeOf / timeAt resolve anchors the way the player will');
  assert.equal(env.timeAt('2:@molecules'), 5.25);
  assert.equal(env.narration.scenes.length, 3);
});

test('Reel.extend from inside a hook is refused, and the hook that tried is named', () => {
  const R = load({ meta: META });
  R.extend({ id: 't-sneaky', order: 1e6, validate: () => (R.extend({ id: 't-late', under() {} }), []) });
  const out = load.plain(R.validate({ scenes: [{}, {}, {}], titles: ['', '', ''] }));
  assert.match(out[out.length - 1], /^extension 't-sneaky' failed while checking the video: Reel\.extend\("t-late"\) was called from inside a hook — the hook lists cannot change while they run\. Register every extension up front/);
  assert.equal(R.ext('t-late'), undefined, 'nothing was registered');
  assert.doesNotThrow(() => R.extend({ id: 't-after' }), 'and once the hooks are done, Reel.extend works again');
});

test("an extension's anchor heads are known at build time, in scenes and at video level", () => {
  const R = load({ meta: META });
  // a tick every half second: scene-local inside a scene, global at video level (ctx.i === null)
  R.extend({ id: 't-ticks', anchors: { tick: (arg, ctx) => { const k = (ctx.nth || 1) - 1, len = ctx.i == null ? ctx.DURATION : ctx.DURS[ctx.i]; return k * 0.5 < len ? k * 0.5 : undefined; } } }); // prettier-ignore
  assert.ok(R.anchors.has('tick'));
  assert.equal(R.timeOf(1, '@tick#3'), 1);
  assert.equal(R.timeOf(1, '@tick#3+0.2'), 1.2);
  assert.equal(R.timeAt('@tick#5'), 2);
  assert.equal(R.timeOf(0, '@tick~@floats'), 1, "'~': the tick nearest to the word");
  assert.match(message(() => R.timeOf(0, '@tick#9')), /scene 1: the anchor "@tick#9" names nothing: this scene has 8 '@tick' events \(#1–#8\)/);
  // the build's audit walks every time in a video: a block at '@tick#2' passes, '@tick#40' is a problem
  const ok = R.anchors.audit({ scenes: [{ blocks: [{ type: 'figure', object: 'sun', at: '@tick#2' }] }, {}, {}], titles: ['', '', ''] }, []);
  assert.deepEqual(load.plain(ok), []);
  const bad = R.anchors.audit({ scenes: [{ blocks: [{ type: 'figure', object: 'sun', at: '@tick#40' }] }, {}, {}], titles: ['', '', ''] }, []);
  assert.equal(bad.length, 1);
  assert.match(bad[0], /@tick#40/);
  // a reserved head ('@beat' waits for modules/beats.js) becomes real when an extension provides it
  R.anchors.reserve('pulse', 'needs a pulse module');
  assert.match(message(() => R.timeOf(0, '@pulse')), /needs a pulse module/);
  R.extend({ id: 't-grid', anchors: { pulse: (arg, ctx) => ((ctx.nth || 1) - 1) * 0.75 } });
  assert.equal(R.timeOf(0, '@pulse#3'), 1.5);
});

test('a scene file may register its own extension above Reel.video (tests/extend_hooks.scene.js)', () => {
  const box = load.context({ meta: { scenes: 3, sceneDurations: [3, 3, 3] }, files: ['styles/_kit.js', 'styles/flat.js', 'tests/extend_hooks.scene.js'] }),
    R = box.Reel;
  assert.ok(R._video, 'the scene file registered its video');
  const fx = R.ext.all().filter(d => d.id.startsWith('fixture'));
  assert.deepEqual(load.plain(fx.map(d => d.id)), ['fixture-outer', 'fixture', 'fixture-inner'], 'its extensions, in hook order');
  const every = ['boot', 'scene', 'anchors', 'transition', 'frame', 'world', 'under', 'over', 'hud', 'post', 'top', 'validate', 'qa'];
  assert.deepEqual(every.filter(h => !fx.some(d => d[h] != null)), [], 'between them the fixture uses every hook that is built');
  assert.deepEqual(load.plain(R.validate(R._video, { style: R.styles.flat })), [], 'its own validate finds nothing wrong with it');
  assert.equal(R.timeOf(2, '@tick#3'), 1, "and its '@tick' head resolves in the scenes");
});

test('the player-only utilities say so before the player is ready', () => {
  const R = load();
  assert.match(message(() => R.marks(0)), /Reel\.marks\(0\): the player is not ready — ask while a frame is drawn \(a world \/ under \/ over \/ hud hook, draw\(\)\), not in boot or scene hooks/);
  assert.match(message(() => R.marks(10)), /Reel\.marks\(10\): scenes count from 0 here — this video has 0–9/);
  assert.match(message(() => R.marks(-1)), /scenes count from 0/);
  assert.match(message(() => R.internals.renderScene(null, 0, 1)), /Reel\.internals\.renderScene: no scene 0 — scenes count from 0 \(0–9\), after boot/);
  assert.equal(R.internals.sceneAt(17), 2, 'the pure ones work anywhere');
  assert.equal(R.internals.styleOf(0), null, 'no style before boot');
});
