/**
 * motion.test.js — modules/motion.js: the signatures (classic is exactly the historic outBack pop), the curve (overshoot,
 * anticipation, settle, back-curve), twos, the primitives (anticipate, overshoot, follow, arc, hold), S.move, the
 * blocks' entrance clock under a signature, //@motion / `motion` validation, and the `pulse:` key's checks.
 * Run with `reely selftest motion` (or `node --test tests/unit/motion.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const STYLE = ['styles/_kit.js', 'styles/flat.js'];
const scenes = n => Array.from({ length: n }, (_, i) => ({ bg: 'day', title: `Scene ${i + 1}` }));
/** The engine with the flat style and `meta` as the page's //@ keys, and a video registered. */
function boot(meta, video) {
  const R = load({ meta: Object.assign({ title: 'M', style: 'flat', scenes: 3, sceneDuration: 4 }, meta), files: STYLE });
  R.video(Object.assign({ scenes: scenes(R.SCENES) }, video));
  return R;
}
const K = Array.from({ length: 101 }, (_, i) => i / 100);

test('classic: no signature, and every curve is the historic one', () => {
  const R = boot({});
  assert.equal(R.motion.sig(), null, 'without //@motion the blocks take their old code path');
  for (const k of K) assert.equal(R.motion.shape(k, R.motion.CLASSIC), k <= 0 ? 0 : k >= 1 ? 1 : R.ease.outBack(k), `classic shape at ${k}`);
  const S = { t: 1.3 };
  assert.equal(R.blocks.pop(S, 1, 0.5), Math.min(1, Math.max(0, (1.3 - 1) / 0.5)), 'pop is the linear clock');
  assert.equal(boot({ motion: 'classic' }).motion.sig(), null, '//@motion classic is the same');
});

test('the signatures: every style has one, and each reads like its material', () => {
  const R = boot({ motion: 'style' });
  for (const id of Object.keys(R.styles).concat(Object.keys(R.motion.SIGNATURES))) assert.ok(R.motion.signature(id), id);
  const peak = id => Math.max(...K.map(k => R.motion.shape(k, R.motion.signature(id))));
  const low = id => Math.min(...K.map(k => R.motion.shape(k, R.motion.signature(id))));
  assert.ok(Math.abs(peak('flat') - 1.16) < 0.01, `flat overshoots by its 0.16: ${peak('flat')}`);
  assert.ok(Math.abs(peak('pixel') - 1.12) < 0.01, `pixel's back-curve overshoots by its 0.12: ${peak('pixel')}`);
  assert.equal(peak('noir'), 1, 'noir stops dead');
  assert.equal(peak('watercolor'), 1, 'watercolor flows in');
  assert.ok(low('halftone') < -0.1, `halftone winds up first: ${low('halftone')}`);
  assert.ok(R.motion.signature('noir').enter > R.motion.signature('flat').enter, 'noir is slow');
  assert.equal(R.motion.signature('pixel').n, 3, 'pixel steps on threes');
  assert.equal(R.motion.sig().id, 'flat', '//@motion style: the video\'s style');
  assert.equal(boot({ motion: 'noir' }).motion.sig().id, 'noir', '//@motion noir borrows');
});

test('the curve: continuous, starts at 0, ends at 1', () => {
  const R = boot({});
  for (const id of Object.keys(R.motion.SIGNATURES)) {
    const s = R.motion.signature(id);
    assert.equal(R.motion.shape(0, s), 0);
    assert.equal(R.motion.shape(1, s), 1);
    for (let k = 0; k < 1; k += 0.001) assert.ok(Math.abs(R.motion.shape(k + 0.001, s) - R.motion.shape(k, s)) < 0.05, `${id} jumps at ${k}`);
  }
});

test('twos: hold counts frames of 24 fps, and a signature on twos steps its entrances', () => {
  const R = boot({ motion: 'retro' });
  for (let f = 0; f < 48; f++) assert.equal(R.motion.hold(f / 24, 2), Math.floor(f / 2) * 2 / 24, `frame ${f}`);
  assert.equal(R.motion.hold(0.3, 1), 0.3);
  const S = t => ({ t });
  assert.equal(R.blocks.pop(S(1 + 1 / 24), 1, 0.5), R.blocks.pop(S(1), 1, 0.5), 'frame 1 of the entrance holds frame 0');
  assert.ok(R.blocks.pop(S(1 + 2 / 24), 1, 0.5) > R.blocks.pop(S(1), 1, 0.5), 'frame 2 moves');
});

test('the primitives: anticipate, overshoot, follow, arc', () => {
  const R = boot({});
  assert.ok(Math.min(...K.map(k => R.motion.anticipate(k, 0.2))) < -0.19);
  assert.ok(Math.max(...K.map(k => R.motion.overshoot(k, 0.2, 0.4))) > 1.19);
  assert.ok(Math.abs(Math.max(...K.map(k => R.motion.overshoot(k, 0.2, 0))) - 1.2) < 0.005, 'no settle: a back-curve with that overshoot');
  assert.equal(R.motion.follow(() => 5, 3), 5, 'a still lead: the part is where the lead is');
  const step = t => (t >= 1 ? 100 : 0);
  assert.ok(R.motion.follow(step, 1.05) < 50, 'late');
  assert.ok(Math.max(...K.map(k => R.motion.follow(step, 1 + k * 2, { lag: 0.2, swing: 0.8 }))) > 101, 'and swinging past');
  assert.ok(Math.max(...K.map(k => R.motion.follow(step, 1 + k * 2, { lag: 0.2, swing: 0 }))) <= 100 + 1e-9, 'swing 0: no swing');
  assert.deepEqual(load.plain(R.motion.arc(0, 0, 0, 100, 0)), [0, 0]);
  assert.deepEqual(load.plain(R.motion.arc(1, 0, 0, 100, 0)), [100, 0]);
  assert.ok(R.motion.arc(0.5, 0, 0, 100, 0, 0.2)[1] !== 0, 'bows off the line');
  assert.throws(() => R.motion.follow(5, 1), /fn is the lead/);
  assert.throws(() => R.motion.overshoot(0.5, 2), /overshoot/);
});

test('S.move: offsets from rest, shaped, at rest when done', () => {
  const R = boot({ motion: 'style' }),
    S = { i: 0, t: 0, at: v => (typeof v === 'number' ? v : 0.5) };
  const ext = R.ext('motion');
  ext.scene(S);
  S.t = 5;
  const m = S.move(1, { from: { x: -200, y: 40, scale: 0.5, rot: 1 } });
  assert.deepEqual(load.plain(m), { k: 1, x: 0, y: 0, scale: 1, rot: 0, alpha: 1 });
  S.t = 1.12;
  const mid = S.move(1, { from: { x: -200 } });
  assert.ok(mid.x > -200 && mid.x < 0, `under way: ${mid.x}`);
  S.t = 1.3;
  assert.ok(S.move(1, { from: { x: -200 } }).x > 0, 'flat swings past rest');
  S.t = 1.3;
  assert.ok(S.move(1, { part: 2 }).k < S.move(1).k, 'an attached part trails');
  assert.throws(() => S.move(1, { form: {} }), /unknown option 'form' — did you mean 'from'\?/);
  assert.throws(() => S.move(1, { overshoot: 3 }), /overshoot/);
});

test('validation: //@motion, the video-level motion, the pulse key', () => {
  const lines = (meta, video) => {
    const R = boot(meta, video);
    return load.plain(R.validate(R._video, { meta: R.motion && Object.assign({ title: 'M', style: 'flat' }, meta) }));
  };
  assert.deepEqual(lines({ motion: 'style' }, { motion: { overshoot: 0 } }), []);
  assert.match(lines({ motion: 'nior' }).join('\n'), /\/\/@motion nior: not a motion signature — did you mean 'noir'\?/);
  assert.match(lines({ motion: 'classic' }, { motion: { ease: 'outCubic' } }).join('\n'), /\/\/@motion classic has none/);
  assert.match(lines({}, { motion: { overshot: 0.1 } }).join('\n'), /motion: unknown field 'overshot' — did you mean 'overshoot'\?/);
  assert.match(lines({}, { motion: { twos: 5 } }).join('\n'), /motion\.twos: false \(ones\)/);
  assert.match(lines({}, { motion: { entrance: 'popp' } }).join('\n'), /did you mean 'pop'/);
  const R = boot({}, { scenes: [{ bg: 'day', title: 'a', block: { type: 'figure', object: 'sun', pulse: 2 } }, { bg: 'day', title: 'b' }, { bg: 'day', title: 'c' }] });
  assert.match(load.plain(R.validate(R._video)).join('\n'), /scene 1 block 1 \(figure\)\.pulse: the amount is a share of the size, not 0 and at most 0\.5 either way/);
  const ok = boot({ music: { mood: 'calm' } }, { scenes: [{ bg: 'day', title: 'a', block: { type: 'figure', object: 'sun', pulse: { amount: 0.05, sub: 'bar' } } }, { bg: 'day', title: 'b' }, { bg: 'day', title: 'c' }] });
  assert.deepEqual(load.plain(ok.validate(ok._video)), [], 'a pulse on the score: fine');
  const file = boot({ music: { mood: 'calm', file: 'x.mp3' } }, { scenes: [{ bg: 'day', title: 'a', block: { type: 'figure', object: 'sun', pulse: 0.05 } }, { bg: 'day', title: 'b' }, { bg: 'day', title: 'c' }] });
  assert.match(load.plain(file.validate(file._video)).join('\n'), /scene 1 block 1 \(figure\)\.pulse: this video needs the beat grid of the music file/);
});

test('the pulse spec', () => {
  const R = boot({});
  assert.equal(R.motion.pulseProblem(0.06), '');
  assert.equal(R.motion.pulseProblem({ amount: 0.1, sub: 'half', decay: 0.2 }), '');
  assert.match(R.motion.pulseProblem({ amount: 0.1, sub: 'bars' }), /\.sub is/);
  assert.match(R.motion.pulseProblem({ amont: 0.1 }), /did you mean 'amount'/);
  assert.match(R.motion.pulseProblem('big'), /an amount/);
});

test('loop: phase and noise close over the video; S.cycle; no //@outro in a loop', () => {
  const R = boot({ loop: 'on' }),
    D = R.DURATION;
  assert.equal(R.loop.phase(0, 3), 0);
  assert.ok(Math.abs(R.loop.phase(D - 1e-9, 3) - 1) < 1e-6);
  assert.ok(Math.abs(R.loop.noise(0, { seed: 4 }) - R.loop.noise(D, { seed: 4 })) < 1e-9, 'noise closes');
  assert.ok(Math.abs(R.loop.noise(0.5, { seed: 4 }) - R.loop.noise(0, { seed: 4 })) > 1e-6, 'and moves');
  assert.throws(() => R.loop.phase(1, 1.5), /whole cycles/);
  const S = { i: 0, T: D / 4 };
  R.ext('loop').scene(S);
  assert.equal(S.cycle(2), 0.5);
  const lines = load.plain(R.validate(R._video, { meta: { title: 'M', style: 'flat', loop: 'on', outro: 0.45 } }));
  assert.match(lines.join('\n'), /\/\/@outro 0\.45 fades the last frame .* — remove \/\/@outro/);
});

test('a short beat plays a slow signature at the classic tempo and stagger; its look stays', () => {
  const R = boot({ motion: 'noir', style: 'flat' });
  const g = R.motion.sig();
  assert.ok(g.tempo > 1 && g.stagger > 1, 'noir is slow');
  assert.equal(R.motion.sigIn({ timeScale: 1 }), g, 'a scene of 3.5 s or more: the signature as it is');
  const s = R.motion.sigIn({ timeScale: 0.46 });
  assert.equal(s.tempo, 1);
  assert.equal(s.stagger, 1);
  assert.equal(s.entrance, g.entrance);
  assert.equal(s.ease, g.ease);
  assert.equal(R.motion.sigIn({ timeScale: 0.46 }), s, 'cached: one object per signature and scale');
  const fast = boot({ motion: 'halftone' }).motion;
  assert.equal(fast.sigIn({ timeScale: 0.46 }), fast.sig(), 'a fast signature is kept');
  assert.equal(boot({}).motion.sigIn({ timeScale: 0.46 }), null, 'classic stays null');
  // the blocks' clock: an entrance of 0.5 s at 1.0 is over by 1.5 in a short beat, as in classic
  assert.equal(R.blocks.pop({ t: 1.5, timeScale: 0.46 }, 1, 0.5), 1);
  assert.ok(R.blocks.pop({ t: 1.5, timeScale: 1 }, 1, 0.5) < 1, 'noir takes longer in a full scene');
});
