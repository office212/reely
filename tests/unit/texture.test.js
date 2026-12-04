/**
 * texture.test.js — the texture pass as data: modes, accent windows, drivers, build-time validation (Reel.texture).
 * The pixels are tests/browser/texture.py's job; here are the pure functions.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: expected ${b}, got ${a}`);
// Three scenes of 4 s; scene 2 says "the grain boils now" (words on the video's timeline).
const META = {
  scenes: 3,
  narration: {
    scenes: [
      { duration: 4, words: [] },
      { duration: 4, words: [['the', 4.9, 5.0], ['grain', 5.1, 5.4], ['boils', 5.5, 5.9], ['now', 6.0, 6.3]] },
      { duration: 4, words: [] },
    ],
  },
};

test('resolve: no key takes the video mode; a mode string overrides it', () => {
  const { texture } = load({ meta: META });
  assert.equal(texture.resolve(undefined, 'static', 0).mode, 'static');
  assert.equal(texture.resolve(undefined, undefined, 0).mode, 'live', 'no mode anywhere is the historic behaviour');
  for (const m of ['static', 'live', 'off']) assert.equal(texture.resolve(m, 'live', 0).mode, m);
});

test('resolve: an accent window in seconds and in word anchors', () => {
  const { texture } = load({ meta: META });
  assert.deepEqual(load.plain(texture.resolve({ accent: 0.4, from: 1, to: 2.5 }, 'static', 0)), { mode: 'accent', accent: 0.4, from: 1, to: 2.5, fade: 0 });
  const s = texture.resolve({ from: '@boils-0.2', to: '@now.end', fade: 0.1 }, 'static', 1);
  near(s.from, 1.3, 'from (@boils is 1.5 s into scene 2)');
  near(s.to, 2.3, 'to (@now ends 2.3 s into scene 2)');
  assert.equal(s.accent, 1, 'accent defaults to the full weave');
  const whole = texture.resolve({ accent: 0.5 }, 'static', 2);
  assert.deepEqual([whole.from, whole.to], [0, 4], 'no window is the whole scene');
});

test('resolve: every wrong key is one line that names the scene and what to write', () => {
  const { texture } = load({ meta: META });
  const bad = [
    ['boil', /scene 2: texture must be 'static', 'live', 'off' or \{ accent: 0…1, from, to \} — got "boil"/],
    [true, /scene 2: texture must be/],
    [{ accent: 2 }, /scene 2: texture\.accent must be a number from 0 to 1 — got 2/],
    [{ accent: 0.5, amount: 1 }, /scene 2: texture has no key "amount"/],
    [{ from: 3, to: 1 }, /scene 2: texture\.from .* must come before texture\.to/],
    [{ fade: -1 }, /scene 2: texture\.fade must be seconds/],
    [{ from: '@nowhere' }, /scene 2: the word anchor "@nowhere" matches nothing/],
  ];
  for (const [key, re] of bad) assert.throws(() => texture.resolve(key, 'static', 1), re, JSON.stringify(key));
});

test('amountOf: live is 1, static and off are 0, a window is its accent inside and 0 outside', () => {
  const { texture } = load({ meta: META });
  assert.equal(texture.amountOf({ mode: 'live' }, 1.2), 1);
  assert.equal(texture.amountOf({ mode: 'static' }, 1.2), 0);
  assert.equal(texture.amountOf({ mode: 'off' }, 1.2), 0);
  const w = { mode: 'accent', accent: 0.6, from: 1, to: 2, fade: 0 };
  assert.deepEqual([0.99, 1, 1.5, 1.999, 2, 3].map(t => texture.amountOf(w, t)), [0, 0.6, 0.6, 0.6, 0, 0]);
  const f = Object.assign({}, w, { fade: 0.25 });
  near(texture.amountOf(f, 1), 0, 'a faded window starts at 0');
  near(texture.amountOf(f, 1.125), 0.3, 'half way up the fade');
  near(texture.amountOf(f, 1.5), 0.6, 'the plateau');
  near(texture.amountOf(f, 1.9375), 0.15, 'a quarter of the way from the end');
});

test('validate: the problems of a whole video, scene by scene; a clean video has none', () => {
  const { texture } = load({ meta: META });
  assert.deepEqual(load.plain(texture.validate({ scenes: [{}, { texture: 'static' }, { texture: { accent: 0.5, from: 1, to: 2 } }] })), []);
  const out = load.plain(texture.validate({ scenes: [{ texture: 'on' }, { texture: { from: '@missing' } }, { texture: { accent: -1 } }] }));
  assert.equal(out.length, 3);
  assert.match(out[0], /^scene 1: texture must be/);
  assert.match(out[1], /^scene 2: the word anchor "@missing".*\(in its texture window\)$/);
  assert.match(out[2], /^scene 3: texture\.accent/);
});

test('drive: a driver moves the amount, sees what was resolved, and can be removed; off stays off', () => {
  const Reel = load({ meta: META, files: ['styles/_kit.js', 'styles/retro.js'] }),
    { texture } = Reel;
  assert.equal(Reel.styles.retro.textureMode, 'static', "retro's own default is static grain");
  assert.equal(typeof Reel.styles.retro.identity, 'function');
  assert.equal(typeof Reel.styles.retro.accent, 'function');
  assert.equal(texture.amount(0, 1), 1, 'before boot there is no style and no meta: the historic live mode');
  const seen = [];
  const undo = texture.drive((i, local, amount, spec) => {
    seen.push([i, local, amount, spec.mode]);
    return i === 0 ? 0.25 : undefined; // an opinion about scene 1 only
  });
  assert.equal(texture.amount(0, 1), 0.25);
  assert.equal(texture.amount(1, 2), 1, 'undefined keeps the resolved amount');
  assert.deepEqual(seen, [
    [0, 1, 1, 'live'],
    [1, 2, 1, 'live'],
  ]);
  texture.force('off');
  assert.equal(texture.amount(0, 1), 0, 'a forced mode is a measurement: drivers are not asked');
  texture.force('static');
  assert.equal(texture.amount(0, 1), 0);
  texture.force(null);
  undo();
  assert.equal(texture.amount(0, 1), 1, 'the driver is gone');
  assert.throws(() => texture.force('boil'), /not one of static, live, off/);
  assert.throws(() => texture.drive(0.5), /Reel\.texture\.drive needs a function/, 'a driver that is not a function is refused when it is added, not on every frame');
  const odd = [texture.drive(() => NaN), texture.drive(() => 'much'), texture.drive(() => 7)];
  assert.equal(texture.amount(0, 1), 1, 'NaN and words are no opinion; 7 is clamped to 1');
  odd.forEach(off => off());
  assert.equal(texture.drivers.length, 0);
});

test('styles: textureMode must be static or live, and identity / accent come as a pair', () => {
  const Reel = load({ files: ['styles/_kit.js', 'styles/flat.js'] }),
    flat = Reel.styles.flat;
  assert.equal(flat.textureMode, undefined, 'a style without the key keeps the live default');
  assert.throws(() => Reel.style(Object.assign({}, flat, { id: 'x', textureMode: 'boil' })), /textureMode must be 'static' or 'live'/);
  assert.throws(() => Reel.style(Object.assign({}, flat, { id: 'y', identity() {} })), /needs both identity\(ctx, env\) and accent/);
  assert.doesNotThrow(() => Reel.style(Object.assign({}, flat, { id: 'z', textureMode: 'static', identity() {}, accent() {} })));
});

test('styles: identity + accent may stand in for texture; the stand-in draws both at full amount', () => {
  const Reel = load({ files: ['styles/_kit.js', 'styles/flat.js'] }),
    calls = [],
    ctx = { save() {}, restore() {} },
    def = Object.assign({}, Reel.styles.flat, { id: 'split', texture: undefined });
  def.identity = (c, env) => calls.push(['identity', env.amount]);
  def.accent = (c, t, amount) => calls.push(['accent', t, amount]);
  assert.throws(() => Reel.style(Object.assign({}, def, { identity: undefined, accent: undefined })), /is missing: texture/, 'no texture and no identity');
  const st = Reel.style(def);
  assert.equal(typeof st.texture, 'function', 'a split style still answers texture(ctx, t)');
  st.texture(ctx, 1.25);
  assert.deepEqual(calls, [['identity', 1], ['accent', 1.25, 1]]);
});
