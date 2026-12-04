/**
 * foley.test.js — modules/foley.js as pure functions (no canvas, no AudioContext): the `foley` spec and its one-line
 * problems, the pan law and the distance, event extraction from a synthetic timeline (blocks, counter ticks, graph bars,
 * flow arrows, a whip, a track's start, travel and stop), the density, the dedup against the video's own sfx, the sounds,
 * and audio.init: with foley the director's accents give way (the moving cuts' whooshes stay); without foley or spatial
 * the session is exactly what it was before the module existed. The picture side is tests/browser/foley.py.
 * Run with `reely selftest foley`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path'),
  load = require('./_load');

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);
const plain = load.plain;

test('the spec: auto, an object, off — and every mistake is one line that says what to write', () => {
  const F = load().foley;
  assert.deepEqual(plain(F.read('auto')), { cfg: { density: 0.6, palette: null, gain: 1 }, problems: [] });
  assert.deepEqual(plain(F.read(true).cfg), { density: 0.6, palette: null, gain: 1 });
  assert.equal(F.read(undefined).cfg, null);
  assert.equal(F.read(false).cfg, null);
  assert.deepEqual(plain(F.read({ density: 0.3, palette: 'glass', gain: 2 }).cfg), { density: 0.3, palette: 'glass', gain: 2 });
  assert.deepEqual(plain(F.read('loud').problems), ["foley: 'auto' or { density: 0.6, palette: 'paper', gain: 1 } — got 'loud'"]);
  assert.match(F.read({ densty: 0.5 }).problems[0], /^foley: no key 'densty' — did you mean 'density'\?/);
  assert.match(F.read({ density: 2 }).problems[0], /^foley\.density: 0…1 — .* — got 2$/);
  assert.match(F.read({ palette: 'glas' }).problems[0], /^foley\.palette: no palette 'glas' — did you mean 'glass'\? \(use one of soft paper glass wood digital/);
  assert.match(F.read({ gain: -1 }).problems[0], /^foley\.gain: a linear level 0–4/);
  assert.equal(F.read({ gain: -1 }).cfg, null, 'a spec with a problem is not half-applied');
});

test('validate: mix.spatial, and a `source` names a track or a point — not on the voice, not with spatial off', () => {
  const R = load({ meta: { scenes: 2, sceneDuration: 4 } });
  const v = (extra, mix) => Object.assign({ titles: ['', ''], scenes: [{ bg: 'day' }, { bg: 'day' }], tracks: [{ id: 'moon', object: 'moon' }], mix }, extra);
  const got = x => plain(R.validate(x)).filter(p => /foley|spatial|source/.test(p));
  assert.deepEqual(got(v({ foley: 'auto', sfx: [{ at: 1, fx: 'pop', source: 'moon' }] })), []);
  assert.deepEqual(got(v({}, { spatial: 'yes' })), ["mix.spatial: true or false — sound panned where its source is on screen (on with foley) — got 'yes'"]);
  assert.match(got(v({ sfx: [{ at: 1, fx: 'pop', source: 'mon' }] }))[0], /^sfx\[0\]\.source: no track 'mon' — did you mean 'moon'\?/);
  assert.match(got(v({ sfx: [{ at: 1, fx: 'pop', source: { x: 2000 } }] }))[0], /^sfx\[0\]\.source\.x: frame px 0–1080/);
  assert.match(got(v({ sfx: [{ at: 1, fx: 'pop', source: 'moon' }] }, { spatial: false }))[0], /mix\.spatial is false — drop the source, or mix\.spatial$/);
  assert.match(got(v({ sound: { cues: [{ at: 1, fx: 'pop', bus: 'voice', source: 'moon' }] } }))[0], /the voice stays centred/);
});

test('spatial is on with foley or a source, off without both, and mix.spatial wins', () => {
  const F = load().foley;
  assert.equal(F.spatialOn({ scenes: [] }, null), false);
  assert.equal(F.spatialOn({ scenes: [] }, { density: 0.6 }), true);
  assert.equal(F.spatialOn({ scenes: [], mix: { spatial: false } }, { density: 0.6 }), false);
  assert.equal(F.spatialOn({ scenes: [], mix: { spatial: true } }, null), true);
  assert.equal(F.spatialOn({ scenes: [], sfx: [{ at: 1, fx: 'pop', source: { x: 100 } }] }, null), true);
});

test('the pan law: linear in screen x, centre 0, the frame edges ±0.8, clamped outside; the distance law', () => {
  const F = load().foley;
  assert.equal(F.panOf(540), 0);
  near(F.panOf(0), -0.8, 1e-12, 'left edge');
  near(F.panOf(1080), 0.8, 1e-12, 'right edge');
  near(F.panOf(810), 0.4, 1e-12, 'three quarters across');
  near(F.panOf(-500), -0.8, 1e-12, 'off the frame: held at the edge');
  assert.equal(F.panOf(undefined), 0, 'no x: centred');
  // monotonic and symmetric
  for (let x = 0; x < 1080; x += 60) {
    assert.ok(F.panOf(x + 60) > F.panOf(x));
    near(F.panOf(x), -F.panOf(1080 - x), 1e-12, `symmetric at ${x}`);
  }
  assert.deepEqual(plain(F.distance(1, 1)), { gain: 1, lowpass: 0 }, 'the content at rest is as made');
  const far = F.distance(0, 1),
    mid = F.distance(0.5, 1),
    close = F.distance(2, 1);
  near(20 * Math.log10(far.gain), -9, 1e-9, 'at infinity −9 dB');
  assert.ok(far.lowpass > 0 && far.lowpass < mid.lowpass, 'farther is duller');
  near(20 * Math.log10(close.gain), 1.5, 1e-9, 'a foreground plane +1.5 dB');
  near(20 * Math.log10(F.distance(1, 2).gain), 3, 1e-9, 'a 2× push-in brings the content 3 dB closer');
  near(20 * Math.log10(F.distance(1, 16).gain), 4, 1e-9, 'at most ±4 dB from the zoom');
});

test('project mirrors the camera: at rest the identity; travel × depth; zoom ^ depth about the frame centre', () => {
  const F = load().foley;
  assert.deepEqual(plain(F.project(null, 1, 100, 200)), [100, 200]);
  const rest = { x: 540, y: 960, zoom: 1, rot: 0 };
  assert.deepEqual(plain(F.project(rest, 1, 100, 200)), [100, 200]);
  // the camera looks 100 px to the right: the content moves 100 px left, a plane at depth 0.5 50 px
  near(F.project({ x: 640, y: 960, zoom: 1 }, 1, 540, 960)[0], 440, 1e-9, 'depth 1');
  near(F.project({ x: 640, y: 960, zoom: 1 }, 0.5, 540, 960)[0], 490, 1e-9, 'depth 0.5');
  near(F.project({ x: 540, y: 960, zoom: 2 }, 1, 640, 960)[0], 740, 1e-9, 'zoom 2 doubles the distance from the centre');
});

// ── a synthetic timeline: what listen() would read off the player ──
const mark = (kind, block, x, y, w, h, more) => Object.assign({ kind, block, x, y, w, h }, more);
function timeline() {
  const step = 0.5,
    scene0 = [
      { t: 0, items: [] },
      { t: 0.5, items: [mark('figure', 'figure', 340, 600, 400, 400)] },
      { t: 1.0, items: [mark('figure', 'figure', 340, 600, 400, 400), mark('text', 'figure', 400, 1020, 280, 60, { text: 'the sun' })] },
      { t: 1.5, items: [mark('figure', 'figure', 340, 600, 400, 400), mark('text', 'figure', 400, 1020, 280, 60, { text: 'the sun', settled: true })] },
    ],
    scene1 = [
      { t: 0, items: [] },
      { t: 0.5, items: [mark('text', 'graph', 200, 1200, 60, 40, { text: 'a' })] },
      { t: 1.0, items: [mark('text', 'graph', 200, 1200, 60, 40, { text: 'a' }), mark('text', 'graph', 500, 1200, 60, 40, { text: 'b' })] },
      { t: 1.5, items: [mark('text', 'graph', 200, 1200, 60, 40, { text: 'a' }), mark('text', 'graph', 500, 1200, 60, 40, { text: 'b' }), mark('text', 'graph', 800, 1200, 60, 40, { text: 'c' })] },
    ],
    scene2 = [
      { t: 0, items: [] },
      { t: 0.5, items: [mark('text', 'counter', 440, 800, 200, 120, { text: '3' })] },
      { t: 1.0, items: [mark('text', 'counter', 440, 800, 200, 120, { text: '7' })] },
    ],
    scene3 = [
      { t: 0, items: [] },
      { t: 0.5, items: [mark('text', 'flow', 500, 600, 50, 50, { text: '1', plate: true })] },
      { t: 1.5, items: [mark('text', 'flow', 500, 600, 50, 50, { text: '1', plate: true }), mark('text', 'flow', 500, 800, 50, 50, { text: '2', plate: true })] },
    ];
  // the camera of scene 5 (starts at 12 s): still, then a whip of 2400 px/s to the left for 0.25 s, then still again
  const camera = [];
  let cx = 540;
  for (let n = 0; n <= 48; n++) {
    const T = 12 + n / 24;
    if (n > 12 && n <= 18) cx += 100;
    camera.push({ T, i: 5, x: cx, y: 960, zoom: 1, rot: 0, sx: 0, sy: 0, sr: 0, shake: 0 });
  }
  // a track at depth 1 that appears at 10 s, crosses from x 100 to x 980 over one second (the camera at rest), stops dead
  // there (a hit) and leaves at 11.5 s
  const samples = [];
  for (let n = 0; n <= 60; n++) {
    const T = 9.5 + n / 24,
      u = Math.min(1, Math.max(0, (T - 10) / 1));
    samples.push({ T, x: 100 + 880 * u, y: 1400, scale: 1, visible: T >= 10 && T < 11.5 });
  }
  return {
    scenes: [
      { i: 0, start: 0, dur: 2, samples: scene0 },
      { i: 1, start: 2, dur: 2, samples: scene1 },
      { i: 2, start: 4, dur: 2, samples: scene2 },
      { i: 3, start: 6, dur: 2, samples: scene3 },
    ],
    camera,
    tracks: [{ id: 'moon', depth: 1, layer: 'over', size: 120, samples }],
    cuts: [{ T: 2, i: 1, type: 'wipe', duration: 0.6 }, { T: 4, i: 2, type: 'cut', duration: 0 }],
    worlds: [{ T: 6.5, i: 3, duration: 1, cut: false }, { T: 8, i: 4, duration: 1, cut: true }],
    step,
  };
}
const pick = (ev, what) => ev.filter(e => e.what === what);

test('extraction from a synthetic timeline: entrances, labels, landings, bars, ticks, arrows, a whip, a track, cuts and worlds', () => {
  const F = load().foley,
    ev = plain(F.extract(timeline(), { density: 1 }));
  // scene 1: the figure is the block's entrance (a knock where it is), its label a tap, the label's landing a thump
  const s0 = ev.filter(e => e.scene === 0);
  assert.deepEqual(s0.map(e => [e.t, e.kind, e.what]), [[0.5, 'knock', 'block'], [1.0, 'tap', 'label'], [1.5, 'thump', 'land']]);
  near(s0[0].x, 540, 1e-9, 'the figure is centred');
  near(s0[1].x, 540, 1e-9, 'its label too');
  // scene 2: three bars, each a knock; the first is the block's entrance; each later bar two semitones higher (LEAD 0.1 s)
  const s1 = ev.filter(e => e.scene === 1 && e.block === 'graph');
  assert.deepEqual(s1.map(e => [Math.round(e.t * 100) / 100, e.kind, e.what]), [[2.4, 'knock', 'block'], [2.9, 'knock', 'bar'], [3.4, 'knock', 'bar']]);
  near(s1[1].pitch, Math.pow(2, 2 / 12), 1e-12, 'the second bar');
  near(s1[2].pitch, Math.pow(2, 4 / 12), 1e-12, 'the third bar');
  assert.ok(s1[0].x < s1[1].x && s1[1].x < s1[2].x, 'each bar where it stands');
  // scene 3: the counter enters, then its digits tick
  assert.deepEqual(ev.filter(e => e.scene === 2).map(e => [e.t, e.what]), [[4.5, 'block'], [5.0, 'tick']]);
  // scene 4: the first step enters; the second step's arrow swishes 0.35 s before it, ending as it lands; a world change
  const s3 = ev.filter(e => e.scene === 3);
  assert.deepEqual(s3.map(e => [Math.round(e.t * 100) / 100, e.kind, e.what]), [[6.4, 'knock', 'block'], [6.5, 'swish', 'world'], [7.05, 'swish', 'arrow'], [7.4, 'tap', 'item']]);
  // the whip: one swish from where it starts, a pan path across the frame, its landing a thump; speed sets the gain
  const [whip] = pick(ev, 'whip'),
    [land] = pick(ev, 'whip-land');
  near(whip.t, 12 + 12 / 24, 1e-9, 'the whip starts where the camera does');
  near(land.t, 12 + 19 / 24, 1e-9, 'and lands when it stops');
  assert.ok(whip.path.length > 6 && whip.path[0][1] === 0 && whip.path[whip.path.length - 1][1] < -0.5, 'the content swings from the centre to the left');
  near(whip.speed, 2400, 1e-6, 'the whip speed');
  near(whip.gain, 0.6, 1e-9, 'its gain: the speed / 4000, at least 0.4');
  // the track: it appears, travels (air whose pan follows its x), and leaves
  const [start] = pick(ev, 'track-start'),
    [move] = pick(ev, 'track-move'),
    [stop] = pick(ev, 'track-stop');
  near(start.t, 10, 1e-9, 'track start');
  near(stop.t, 11.5, 1e-9, 'track stop');
  const [hit] = pick(ev, 'track-hit');
  near(hit.t, 11, 1e-9, 'stopped dead from 880 px/s: a hit');
  near(hit.x, 980, 1e-9, 'where it hit');
  assert.equal(move.kind, 'air');
  for (const [T, p] of move.path) near(p, F.panOf(100 + 880 * Math.min(1, Math.max(0, (T - 10) / 1))), 1e-9, `the pan at ${T}`);
  assert.ok(move.path.some(([T, p]) => p < -0.6) && move.path.some(([T, p]) => p > 0.6), 'left to right');
  // cuts: a wipe is a swish, a hard cut is silent; a world change through a cut is the cut's
  assert.deepEqual(pick(ev, 'cut').map(e => e.t), [2]);
  assert.deepEqual(pick(ev, 'world').map(e => e.t), [6.5]);
  // pure: the same timeline, the same events
  assert.deepEqual(plain(F.extract(timeline(), { density: 1 })), ev);
});

test('the refine hooks move an onset between samples; a figure whose pixels never change is not heard', () => {
  const F = load().foley,
    tl = timeline();
  tl.refine = { mark: (i, t, a, b) => a + 0.2, onset: (i, m, t) => (i === 0 ? null : t) };
  const ev = plain(F.extract(tl, { density: 1 })).filter(e => e.scene === 0);
  // the figure is dropped (a phantom mark); the label (0.5 → 1.0) is the block's entrance now, at 0.5 + 0.2
  assert.deepEqual(ev.map(e => [Math.round(e.t * 100) / 100, e.what]), [[0.7, 'block'], [1.2, 'land']]);
});

test('density: the big moves at 0.3, every label at 1; no flam within 70 ms of one source; ticks no faster than allowed', () => {
  const F = load().foley,
    ev = F.extract(timeline(), { density: 1 }),
    whats = d => [...new Set(F.thin(ev, d).map(e => e.what))].sort();
  assert.deepEqual(whats(0.1), ['cut', 'track-hit', 'whip', 'world']);
  assert.deepEqual(whats(0.3), ['bar', 'block', 'cut', 'figure', 'track-hit', 'track-start', 'whip', 'world'].filter(w => ev.some(e => e.what === w)), 'priority ≥ 0.7');
  assert.ok(!whats(0.3).includes('label') && !whats(0.3).includes('tick'));
  assert.ok(whats(1).includes('label') && whats(1).includes('tick') && whats(1).includes('land'));
  const E = (t, what, more) => Object.assign({ t, what, kind: 'tap', scene: 0, block: 'flow', priority: F.PRIORITY[what] }, more);
  assert.deepEqual(plain(F.thin([E(1, 'block'), E(1.05, 'label'), E(1.1, 'label')], 1).map(e => e.t)), [1, 1.1], 'a flam is one sound');
  assert.deepEqual(plain(F.thin([E(1, 'item'), E(1.02, 'arrow', { kind: 'swish' })], 1).map(e => e.what)), ['item', 'arrow'], 'a swish and a tap at once are two gestures');
  const ticks = Array.from({ length: 20 }, (_, n) => E(n * 0.05, 'tick', { block: 'counter' }));
  assert.equal(F.thin(ticks, 1).length, 10, 'at density 1 a tick every 0.06 s at most');
  assert.ok(F.thin(ticks, 0.6).length < 10);
});

test('dedup: no foley sound within ±0.1 s of one the video already makes; the continuous air stays', () => {
  const F = load().foley,
    ev = [{ t: 0.95, kind: 'tap' }, { t: 1.05, kind: 'tap' }, { t: 1.15, kind: 'tap' }, { t: 1.0, kind: 'air' }, { t: 3, kind: 'knock' }, { t: 3.25, kind: 'knock' }];
  assert.deepEqual(plain(F.dedup(ev, [{ t: 1.0 }, { t: 3.05 }]).map(e => [e.t, e.kind])), [[1.15, 'tap'], [1.0, 'air'], [3.25, 'knock']]);
  assert.equal(F.dedup(ev, []).length, ev.length, 'nothing to double: everything stays');
  assert.deepEqual(plain(F.dedup(ev, [{ t: 1 }], 0.2).map(e => e.t)), [1.0, 3, 3.25], 'the window is a parameter');
});

test('the sounds: every palette × kind, pure, peak −3 dBFS; an unknown one says what there is', () => {
  const R = load(),
    F = R.foley;
  for (const p of F.PALETTES)
    for (const k of F.KINDS) {
      const a = F.voice(p, k, 0.4, 7),
        b = F.voice(p, k, 0.4, 7),
        x = a.channels[0];
      assert.ok(x.length > 100, `${p}:${k} has samples`);
      assert.deepEqual(Array.from(x), Array.from(b.channels[0]), `${p}:${k} is the same every time`);
      let peak = 0;
      for (const v of x) peak = Math.max(peak, Math.abs(v));
      near(20 * Math.log10(peak), -3, 0.05, `${p}:${k} peak`);
    }
  assert.throws(() => F.voice('paper', 'clang'), /no sound 'clang' in the 'paper' palette — the palettes: soft paper glass wood digital; the kinds: /);
});

// ── audio.init as Reel.boot calls it ──
function session(video, opts = {}) {
  const meta = { scenes: 3, sceneDuration: 4, title: 'Foley', style: 'flat', music: { mood: 'playful' } };
  const files = opts.without
    ? fs.readdirSync(path.join(load.ROOT, 'modules')).filter(f => f.endsWith('.js') && f !== opts.without).sort().map(f => 'modules/' + f)
    : [];
  const box = load.context({ meta, modules: opts.without ? false : undefined, files: files.concat(['styles/_kit.js', 'styles/flat.js']) }),
    R = box.Reel;
  R.video(Object.assign({ scenes: [0, 1, 2].map(i => ({ bg: 'day', title: `Scene ${i + 1}`, draw() {} })) }, video));
  const beats = R.director.plan('Foley', null, { seed: 1, scenes: R.SCENES, sceneDuration: R.SCENE_DUR, durations: R.SCENE_DURS });
  R.audio.init({ meta: box.__VIDEO_META__, style: R.styles.flat, video: R._video, beats, duration: R.DURATION, sceneDuration: R.SCENE_DUR, sceneStarts: R.SCENE_STARTS, words: [], seed: 1 });
  return { R, S: R.audio.session };
}

test('a video without foley or spatial composes exactly as it did without the module: the same events, recipes, uses', () => {
  const v = { mix: { music: 0.5, fx: 1.2 }, sound: { cues: [{ at: '2:1', fx: 'pop' }] } },
    a = session(v).S,
    b = session(v, { without: 'foley.js' }).S;
  assert.equal(a.foley, null);
  assert.equal(a.spatial, false);
  assert.deepEqual(plain(a.events), plain(b.events));
  assert.deepEqual(plain(a.recipes), plain(b.recipes));
  assert.deepEqual(plain(a.uses), plain(b.uses));
  assert.ok(a.events.every(e => !('src' in e) && !('source' in e) && !('panAt' in e)), 'no spatial fields at all');
  assert.equal(plain(a.events).length, plain(b.events).length);
  const sfx = { sfx: [{ at: 1, fx: 'pop' }] };
  assert.deepEqual(plain(session(sfx).S.events), plain(session(sfx, { without: 'foley.js' }).S.events), 'nor with the video\'s own sfx');
});

test('with foley the director\'s accents give way to the picture; the cuts\' own sounds and the score stay', () => {
  const off = session({}).S,
    on = session({ foley: 'auto' }).S;
  assert.equal(on.foley.cfg.density, 0.6);
  assert.equal(on.foley.done, false, 'heard once the player can be read (hear())');
  assert.equal(on.spatial, true);
  const fx = S => plain(S.events.filter(e => e.type === 'fx')),
    rest = S => plain(S.events.filter(e => e.type !== 'fx')).map(e => (delete e.id, e));
  assert.ok(fx(on).length < fx(off).length, `fewer effects: ${fx(on).length} vs ${fx(off).length}`);
  // what stays is what the cuts and titles sound like (the style's palette), at the same times
  const key = e => `${e.t.toFixed(3)}:${e.fx}`;
  const offKeys = new Set(fx(off).map(key));
  assert.ok(fx(on).every(e => offKeys.has(key(e))), 'nothing new is invented by the director');
  assert.deepEqual(rest(on), rest(off), 'the music is untouched');
  // spatial off: the foley still scores, nothing is placed
  const flat = session({ foley: 'auto', mix: { spatial: false } }).S;
  assert.equal(flat.spatial, false);
  assert.ok(flat.events.every(e => !('src' in e)));
  // a bad spec stops the session with its line
  assert.throws(() => session({ foley: { density: 5 } }), /^Error: foley\.density: 0…1/);
});
