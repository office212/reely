// modules/reactive.js: the readers of an embedded analysis (reely-audio/1) — interpolation, the waveform, silence, the
// `react` checks and the errors that name `reely analyze`.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const load = require('./_load');

const b64 = a => Buffer.from(Uint8Array.from(a)).toString('base64');
const i8 = a => Buffer.from(Int8Array.from(a).buffer).toString('base64');
/** A tiny analysis: 5 frames at 24 fps, 2 waveform columns, a mix and a music stem, the rest silent. */
function analysis(o = {}) {
  const st = {
    scale: { level: 0.5, bass: 1, mid: 1, high: 1, onset: 1, wave: 0.8 },
    level: b64([0, 255, 0, 128, 255]),
    bass: b64([255, 0, 0, 0, 0]),
    mid: b64([0, 0, 255, 0, 0]),
    high: b64([0, 0, 0, 0, 255]),
    onset: b64([0, 0, 255, 0, 0]),
    wave: i8([-127, 127, -10, 10, 0, 0, 0, 0, -64, 64, -1, 1, -127, 0, 0, 127, -5, 5, -6, 6]),
  };
  return Object.assign(
    { format: 'reely-audio/1', audioSignature: 'x'.repeat(64), fps: 24, frames: 5, columns: 2, duration: 4 / 24, streams: { mix: st, music: st, fx: { silent: true } } },
    o,
  );
}
const withData = (o, meta) => load({ meta: meta || { scenes: 1, sceneDuration: 4 / 24 }, globals: { __AUDIO__: analysis(o) } });

test('level, bands and onset interpolate between frames', () => {
  const R = withData();
  assert.strictEqual(R.reactive.level(0), 0);
  assert.strictEqual(R.reactive.level(1 / 24), 1);
  assert.ok(Math.abs(R.reactive.level(0.5 / 24) - 0.5) < 1e-9);
  assert.strictEqual(R.reactive.band(0, 'bass'), 1);
  assert.strictEqual(R.reactive.band(2 / 24, 'mid'), 1);
  assert.strictEqual(R.reactive.onset(2 / 24, 'music'), 1);
  assert.strictEqual(R.reactive.level(-3), 0, 'before the start: the first frame');
  assert.strictEqual(R.reactive.level(99), 1, 'after the end: the last frame');
  assert.strictEqual(R.reactive.level(1 / 24, 'fx'), 0, 'a silent stem reads 0');
});

test('db and silent read the stored scale', () => {
  const R = withData();
  assert.ok(Math.abs(R.reactive.db(1 / 24) - 20 * Math.log10(0.5)) < 1e-9);
  assert.strictEqual(R.reactive.db(0), -120);
  assert.strictEqual(R.reactive.silent(0), true);
  assert.strictEqual(R.reactive.silent(1 / 24), false);
  assert.strictEqual(R.reactive.silent(1 / 24, -3), true, 'a threshold above the level');
  assert.strictEqual(R.reactive.silent(1 / 24, null, 'fx'), true);
});

test('wave: n columns of the last span seconds, min / max in −1…1, one array per (n, bus)', () => {
  const R = withData();
  // stored columns: 48 a second; the second of frame 0 is columns 0 (−1, 1) and 1 (−10/127, 10/127)
  const w = R.reactive.wave(2 / 48, 2, 'mix', 2 / 48);
  assert.ok(Math.abs(w[0] + 1) < 1e-9 && Math.abs(w[1] - 1) < 1e-9);
  assert.ok(Math.abs(w[2] + 10 / 127) < 1e-9 && Math.abs(w[3] - 10 / 127) < 1e-9);
  const again = R.reactive.wave(4 / 48, 2, 'mix', 2 / 48);
  assert.strictEqual(again, w, 'the same array is refilled');
  assert.strictEqual(w[1], 0, 'columns 2 and 3 are flat');
  const before = R.reactive.wave(0, 4, 'mix', 1);
  assert.deepStrictEqual(Array.from(before), [0, 0, 0, 0, 0, 0, 0, 0], 'before the start there is nothing');
  assert.throws(() => R.reactive.wave(0, 0), /n is how many columns/);
});

test('a loop reads across its wrap', () => {
  const R = withData({}, { scenes: 1, sceneDuration: 5 / 24, loop: 'on' });
  assert.ok(Math.abs(R.reactive.level(4.5 / 24) - 0.5) < 1e-9, 'halfway from the last frame (1) back to the first (0)');
  assert.strictEqual(R.reactive.level(5 / 24), 0);
});

test('without an analysis every reader names reely analyze', () => {
  const R = load({ meta: { scenes: 1, sceneDuration: 2 } });
  assert.strictEqual(R.reactive.has(), false);
  assert.throws(() => R.reactive.level(0), /no audio analysis — run `reely analyze .*` .*\/\/@analysis/);
  const R2 = withData({ streams: { mix: analysis().streams.mix } });
  assert.throws(() => R2.reactive.level(0, 'music'), /no music stream \(it was made with --mix-only\)/);
  assert.throws(() => R2.reactive.level(0, 'drums'), /no bus "drums"/);
  assert.throws(() => R2.reactive.band(0, 'treble'), /no band "treble"/);
});

test('react: every part, key and value is checked, and it needs //@analysis', () => {
  const R = load({ meta: { scenes: 2, sceneDuration: 2 } });
  const v = s => ({ titles: ['', ''], scenes: [{ bg: 'day' }, { bg: 'day', react: s }] });
  const lines = x => R.validate(v(x), { meta: { analysis: 'x.audio.json' } }).join('\n');
  assert.strictEqual(lines({ camera: { shake: 'bass', amount: 0.4 }, block: { scale: 'onset', amount: 0.05 }, world: { freeze: 'silence' } }), '');
  assert.match(lines({ cam: {} }), /scene 2: react\.cam: react has camera, block and world/);
  assert.match(lines({ camera: { shake: 'treble' } }), /react\.camera\.shake: the feature it follows — level, bass, mid, high, onset/);
  assert.match(lines({ camera: { shake: 'bass', amount: 5 } }), /react\.camera\.amount/);
  assert.match(lines({ block: { scale: 'onset', bus: 'drums' } }), /react\.block\.bus: one of mix, music, fx, voice, bed/);
  assert.match(lines({ world: { freeze: 'quiet' } }), /react\.world\.freeze: write 'silence'/);
  assert.match(lines({ world: { freeze: 'silence', threshold: 3 } }), /react\.world\.threshold/);
  assert.match(lines({ camera: { shake: 'bass', ampunt: 1 } }), /no key "ampunt"/);
  const none = R.validate(v({ camera: { shake: 'bass' } }), { meta: {} }).join('\n');
  assert.match(none, /react: reads the soundtrack, and this video has no audio analysis — run `reely analyze/);
});
