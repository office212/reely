/**
 * The mix at the peak (audio.js): a narrated, breathing mix keeps the words' margin where the music is loudest — the
 * duck under a phrase deepens with the curve's lift (Reel.audio.duckDepth) — and the classic effects step under the
 * words they sound on (S.fxUnder), nowhere else. Pure: the session's plan, no AudioContext.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path'),
  os = require('os'),
  load = require('./_load');

const ROOT = path.resolve(__dirname, '..', '..'),
  N = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'breath.narration.json'), 'utf8')),
  SRC = fs.readFileSync(path.join(ROOT, 'tests', 'breath.scene.js'), 'utf8');

/** tests/breath.scene.js in a vm (its narration, its curve), `edit` applied to the source first → { R, S, D }. */
function session(edit = s => s, meta = {}) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'reely-peakmix-')), 'peakmix.scene.js');
  fs.writeFileSync(file, edit(SRC));
  const box = load.context({ globals: 'narration' in meta && meta.narration === undefined ? {} : { __NARRATION__: 'data:audio/mpeg;base64,' }, meta: Object.assign({ title: 'Peak', style: 'flat', scenes: N.scenes.length, music: { mood: 'tense', key: 'D', tempo: '120', arp: 'on', sub: 'on' }, narration: N }, meta), files: ['styles/_kit.js', 'styles/flat.js', file] }),
    R = box.Reel;
  const beats = R.director.plan('P', R._video.beats, { seed: 1, scenes: R.SCENES, sceneDuration: R.SCENE_DUR, durations: R.SCENE_DURS }),
    words = R.type.words(N.scenes.flatMap(s => s.words || []));
  R.audio.init({ meta: box.__VIDEO_META__, style: R.styles.flat, video: R._video, beats, duration: R.DURATION, sceneDuration: R.SCENE_DUR, sceneStarts: R.SCENE_STARTS, words, seed: 1 });
  return { R, S: R.audio.session, D: R.audio.describe() };
}

test('a breathing narrated mix deepens the duck at the peak by the lane it lifted, and a little more', () => {
  const { R, S, D } = session();
  assert.ok(D.peakMix && D.peakMix.lane, 'the peak mix is on, the music lane is the curve’s');
  const st = R.SCENE_STARTS,
    calm = 2.0,
    peak = st[3] + 1.5,
    z = R.tension.at(peak),
    L = R.tension.drivers.lift(z),
    want = S.mix.duckDb + Math.max(0, R.tension.drivers.laneDb('music', z)) + D.peakMix.under * L;
  assert.ok(z > 0.9 && L > 0.9, `the fixture peaks in scene 4: ${z}`);
  assert.equal(R.audio.duckDepth(calm), S.mix.duckDb, 'in the calm: the written duck');
  assert.ok(Math.abs(R.audio.duckDepth(peak) - want) < 1e-9, `at the peak: ${R.audio.duckDepth(peak)} dB, want ${want}`);
  assert.ok(R.audio.duckDepth(peak) >= S.mix.duckDb + 5, 'at least 5 dB deeper than written: the lane’s 2.5 and the margin’s 3');
  // monotone in the curve: never shallower where the curve is higher
  const ts = Array.from({ length: 200 }, (_, k) => (R.DURATION * k) / 199);
  for (let k = 1; k < ts.length; k++)
    if (R.tension.at(ts[k]) > R.tension.at(ts[k - 1]) + 1e-9) assert.ok(R.audio.duckDepth(ts[k]) >= R.audio.duckDepth(ts[k - 1]) - 1e-9, `deeper as the curve climbs at ${ts[k]}`);
});

test('breathe: false, no curve or no narration: the duck as written, no peak mix', () => {
  const off = session(s => s.replace('    scenes: [', '    mix: { breathe: false },\n    scenes: [', 1));
  assert.equal(off.D.peakMix, null);
  assert.equal(off.R.audio.duckDepth(off.R.SCENE_STARTS[3] + 1.5), off.S.mix.duckDb);
  const flat = session(s => s.slice(0, s.indexOf('    tension:')) + s.slice(s.indexOf('    scenes:')));
  assert.equal(flat.D.peakMix, null);
  const silent = session(s => s, { narration: undefined });
  assert.equal(silent.D.peakMix, null, 'no narration, no words to keep a margin for');
});

test('the classic effects step under the words they sound on, and only those', () => {
  const { S, D } = session();
  assert.equal(S.designed, null, 'the classic palette');
  const fx = S.events.filter(e => e.type === 'fx').map(e => e.t);
  assert.ok(fx.length > 0 && D.fxUnder.length > 0, `effects ${fx.length}, spans ${D.fxUnder.length}`);
  const touched = w => fx.some(t => w.t1 > t - 0.1 && w.t0 < t + 0.8);
  for (const r of D.fxUnder) {
    assert.equal(r.db, 8);
    assert.ok(S.words.some(w => touched(w) && Math.abs(w.t0 - 0.04 - r.t0) < 1e-3), `a span opens on a word an effect sounds on: ${JSON.stringify(r)}`);
    assert.ok(S.words.some(w => touched(w) && Math.abs(w.t1 + 0.04 - r.t1) < 1e-3), `and closes on one: ${JSON.stringify(r)}`);
  }
  for (const w of S.words) if (touched(w)) assert.ok(D.fxUnder.some(r => r.t0 <= w.t0 && r.t1 >= w.t1), `a word an effect sounds on is covered: ${w.w}`);
  // a word no effect touches keeps the bus as it was — unless it sits in a gap of under 0.2 s between two that are
  const free = S.words.filter(w => !touched(w));
  assert.ok(free.length > 0, 'the fixture has words no effect reaches');
  for (const w of free) {
    const covered = D.fxUnder.some(r => r.t0 < (w.t0 + w.t1) / 2 && r.t1 > (w.t0 + w.t1) / 2);
    if (covered) assert.ok(S.words.some(v => touched(v) && v.t1 <= w.t0 + 1e-6) && S.words.some(v => touched(v) && v.t0 >= w.t1 - 1e-6), `a free word stays free: ${w.w}`);
  }
});

test('mix.fxUnder sets the step or turns it off; a designed palette places its own sounds', () => {
  const six = session(s => s.replace('    scenes: [', '    mix: { fxUnder: 6 },\n    scenes: [', 1));
  assert.ok(six.D.fxUnder.length && six.D.fxUnder.every(r => r.db === 6));
  const none = session(s => s.replace('    scenes: [', '    mix: { fxUnder: 0 },\n    scenes: [', 1));
  assert.deepEqual(load.plain(none.D.fxUnder), []);
  const designed = session(s => s, { sfx: 'punchy' });
  assert.deepEqual(load.plain(designed.D.fxUnder), [], 'punchy: modules/sfx.js sets its sounds under the voice itself');
  const R = load({ meta: { scenes: 2, sceneDuration: 4 } });
  const bad = R.audio.resolveMix({ fxUnder: 30 }, { timeAt: () => 0, DURATION: 8 }).problems;
  assert.match(bad[0], /^mix\.fxUnder: dB the effects step down under a word they sound on, 0…24/);
});

test('the events themselves are untouched: the step is on the bus, not on the sounds', () => {
  const a = session(),
    b = session(s => s.replace('    scenes: [', '    mix: { fxUnder: 0 },\n    scenes: [', 1));
  assert.deepEqual(load.plain(a.S.events), load.plain(b.S.events));
});
