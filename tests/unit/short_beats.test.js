/**
 * short_beats.test.js — scenes shorter than 3.5 s: the scaling rules that keep a short beat from being eaten by timings
 * made for a full-length scene, and the proof that a full-length scene gets exactly the numbers it always got.
 * The pixels are measured in tests/browser/short_beats.py; the Python side (narrate, build) in short_beats_test.py.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const near = (a, b, what, tol = 1e-9) => assert.ok(Math.abs(a - b) < tol, `${what}: expected ${b}, got ${a}`);
/** A narration-timed format: one scene per { d, lead, first } — length, the manifest's per-scene lead, when its word starts. */
const narrated = list => {
  let t = 0;
  const scenes = list.map(s => {
    const first = s.first == null ? 0.9 : s.first,
      sc = { duration: s.d, words: [['Word.', +(t + first).toFixed(3), +(t + first + 0.4).toFixed(3)]] };
    if (s.lead != null) sc.lead = s.lead;
    t += s.d;
    return sc;
  });
  return { scenes: list.length, sceneDurations: list.map(s => s.d), narration: { scenes } };
};

test('shortScale: exactly 1 from 3.5 s up, the fraction of 3.5 s below', () => {
  const R = load();
  assert.equal(R.SHORT_SCENE, 3.5);
  for (const len of [3.5, 3.500001, 4, 7.777777777777778, 8, 60]) assert.equal(R.shortScale(len), 1, `shortScale(${len})`);
  near(R.shortScale(1.5), 1.5 / 3.5, 'shortScale(1.5)');
  near(R.shortScale(2.75), 2.75 / 3.5, 'shortScale(2.75)');
  assert.ok(R.shortScale(3.4999) < 1, 'just under 3.5 s is already a short scene');
  assert.equal(R.shortScale(0), 0);
  assert.equal(R.shortScale(-1), 0, 'never negative');
  assert.equal(R.shortScale(undefined), 0, 'not a number is not a scene');
});

test('cutSeconds: a full-length scene keeps the transition it always had, bit for bit', () => {
  const R = load();
  for (const d of [0.8, 0.85, 0.9, 1.0, 1.05, 1.1, 1.3]) // every length a style or the director uses
    for (const len of [3.5, 4, 70 / 9, 8]) assert.equal(R.cutSeconds('wipe', d, false, len, 1), d, `${d} s into a ${len} s scene`);
});

test('cutSeconds: around a short beat the default shrinks; a hard cut takes no time; what the scene wrote is kept', () => {
  const R = load();
  near(R.cutSeconds('wipe', 0.9, false, 1.5, R.shortScale(1.5)), 0.9 * (1.5 / 3.5), 'default cut into a 1.5 s scene');
  near(R.cutSeconds('iris', 1.3, false, 8, R.shortScale(2)), 1.3 * (2 / 3.5), 'the cut out of a 2 s beat into a long scene');
  assert.ok(
    R.cutSeconds('wipe', 1.3, false, 1.5, R.shortScale(1.5)) <= 0.4 * 1.5,
    'even the closer’s long cut leaves a 1.5 s scene most of its time',
  );
  assert.equal(R.cutSeconds('cut', 0.9, false, 8, 1), 0, "type: 'cut'");
  assert.equal(R.cutSeconds('cut', 0.9, true, 1.5, 0.4), 0, "type: 'cut' with a duration written beside it");
  assert.equal(R.cutSeconds('wipe', 0.6, true, 1.5, 0.4), 0.6, 'a written duration is not scaled');
  assert.equal(R.cutSeconds('wipe', 5, true, 1.5, 0.4), 1.5, 'no transition outlasts its scene');
  for (let len = 1.5; len < 3.5; len += 0.25) {
    const d = R.cutSeconds('wipe', 0.9, false, len, R.shortScale(len));
    assert.ok(d <= 0.3 * len, `a ${len} s scene spends ${d.toFixed(2)} s in its default cut — more than 30 %`);
  }
});

test('quickTitle: untouched at k = 1; delay, stagger and word time shrink together below', () => {
  const R = load();
  const o = { at: 0.55, y: 330 };
  assert.equal(R.quickTitle(o, 1), o);
  assert.deepEqual(Object.keys(o), ['at', 'y'], 'no key may appear on a full-length scene’s title');
  const q = R.quickTitle({ at: 0.9, stagger: 0.16, y: 330 }, 0.5);
  near(q.at, 0.45, 'at');
  near(q.stagger, 0.08, 'stagger');
  near(q.dur, 0.275, 'dur (default 0.55)');
  assert.equal(q.y, 330);
  const d = R.quickTitle({}, 0.5); // drawTitle's own defaults: at 0.4, stagger 0.09, dur 0.55
  near(d.at, 0.2, 'default at');
  near(d.stagger, 0.045, 'default stagger');
});

test('timeScale: the length of the scene, and its narration pace when the manifest carries one', () => {
  const R = load({
    meta: narrated([
      { d: 8 },
      { d: 2.1 },
      { d: 1.5, lead: 0.15, first: 0.15 },
      { d: 6, lead: 0.15, first: 0.15 },
      { d: 6, lead: 0.45, first: 0.45 },
      { d: 6, lead: 2, first: 2 },
      { d: 5, first: 0.2 },
    ]),
  });
  assert.equal(R.timeScale(0), 1, 'a full-length scene');
  near(R.timeScale(1), 2.1 / 3.5, 'a short beat at the default pace');
  assert.equal(R.timeScale(2), 0.25, 'a tight short beat: the pace wins, floored at 1/4');
  assert.equal(R.timeScale(3), 0.25, 'a tight full-length scene still arrives fast');
  near(R.timeScale(4), 0.5, 'lead 0.45 s of the usual 0.9 s');
  assert.equal(R.timeScale(5), 1, 'a longer lead never slows the defaults down');
  assert.equal(R.timeScale(6), 1, 'an early word without a per-scene lead in the manifest changes nothing (old manifests)');
});

test('timeScale: //@durations and the uniform grid know only the length', () => {
  const D = load({ meta: { scenes: 4, sceneDurations: [2.75, 4, 1.5, 3.5] } });
  assert.deepEqual(load.plain(D.SCENE_DURS), [2.75, 4, 1.5, 3.5]);
  assert.deepEqual(load.plain(D.SCENE_STARTS), [0, 2.75, 6.75, 8.25, 11.75]);
  assert.equal(D.DURATION, 11.75);
  near(D.timeScale(0), 2.75 / 3.5, 'scene 1');
  assert.equal(D.timeScale(1), 1);
  near(D.timeScale(2), 1.5 / 3.5, 'scene 3');
  assert.equal(D.timeScale(3), 1);
  assert.equal(D.sceneAt(6.75), 2, 'a boundary belongs to the scene that starts there');
  assert.equal(D.sceneAt(8.2499), 2);
  const U = load({ meta: { scenes: 3, sceneDuration: 2 } });
  near(U.timeScale(1), 2 / 3.5, 'three scenes of 2 s');
  assert.equal(load({ meta: { scenes: 3, sceneDuration: 4 } }).timeScale(1), 1);
});

test('director: a short beat gets a word budget of at least one word; a full-length scene keeps its own', () => {
  const R = load({ meta: { scenes: 5, sceneDurations: [1.5, 2, 2.75, 8, 3.5] } });
  const beats = R.director.plan('Countdown', null, { durations: [1.5, 2, 2.75, 8, 3.5] });
  assert.equal(beats.length, 5);
  for (const b of beats) assert.ok(Number.isInteger(b.words) && b.words >= 1, `scene ${b.i + 1} (${b.t1 - b.t0} s) has a budget of ${b.words} words`);
  assert.ok(beats[0].words <= beats[2].words && beats[2].words < beats[3].words, 'longer scenes get more words');
  for (const i of [3, 4])
    assert.equal(
      beats[i].words,
      Math.round((beats[i].t1 - beats[i].t0 - 1.6) * 2.5 * (1.08 - beats[i].intensity * 0.28)),
      `scene ${i + 1}: the historic formula`,
    );
  assert.ok(beats[0].words <= 3, 'a 1.5 s beat is a word or two, not a sentence');
});

test('director: automatic accents stay inside a short scene and clear of its cuts', () => {
  const durs = [1.5, 1.5, 2, 2.5, 6, 1.5, 4],
    R = load({ meta: { scenes: durs.length, sceneDurations: durs } }),
    beats = R.director.plan('Countdown', null, { durations: durs, seed: 7 }),
    fx = R.director.suggestSfx(beats, {}, { seed: 7, beat: 0.5 });
  assert.ok(fx.length > 0);
  for (const e of fx.filter(x => x.fx !== 'riser' && x.fx !== 'thud')) {
    const b = beats.find(x => e.t >= x.t0 && e.t < x.t1);
    assert.ok(b, `an accent at ${e.t} s is in no scene`);
    assert.ok(e.t - b.t0 >= 0.25 && b.t1 - e.t >= 0.1, `the accent at ${e.t} s sits on a cut of scene ${b.i + 1}`);
  }
  assert.ok(
    fx.some(e => e.t >= 3 && e.t < 5),
    'the 2 s beat gets an accent too',
  ); // slots 0.8 … 1.66 s → the beat grid at 1.0 and 1.5
});

test('audio: a video of 1.5 s scenes composes — finite times, one chord at least, title sounds inside their scenes', () => {
  const durs = [1.5, 1.5, 1.5],
    R = load({ meta: { scenes: 3, sceneDurations: durs } }),
    video = { titles: ['Three', 'Two', 'One'], scenes: [{}, { transition: { type: 'cut' } }, {}] },
    style = { sfxPalette: { mood: 'calm', transition: { fx: 'shutter', gain: 0.7 }, title: { fx: 'shine', gain: 0.5 } }, transition: {} };
  const compose = tempo => {
    R.audio.init({
      meta: { music: { mood: 'calm', tempo } },
      style,
      video,
      beats: R.director.plan('x', null, { durations: durs }),
      duration: 4.5,
      sceneDuration: R.SCENE_DUR,
      sceneStarts: R.SCENE_STARTS,
      words: [],
      seed: 1,
    });
    return load.plain(R.audio.session.events);
  };
  for (const tempo of ['40', '96', '200']) {
    const ev = compose(tempo);
    assert.ok(
      ev.some(e => e.type === 'pad'),
      `tempo ${tempo}: no chord was written`,
    );
    for (const e of ev) assert.ok(Number.isFinite(e.t) && e.t >= 0 && e.t < 4.5, `tempo ${tempo}: event ${e.type} at ${e.t}`);
    const pops = ev.filter(e => e.fx === 'shine').map(e => e.t); // fx names the director's own accents never use
    assert.equal(pops.length, 3, 'one title sound per scene');
    pops.forEach((t, i) => near(t, 1.5 * i + 0.58 * (1.5 / 3.5), `title sound of scene ${i + 1}`, 1e-6));
    assert.deepEqual(
      ev.filter(e => e.fx === 'shutter').map(e => +e.t.toFixed(2)),
      [0.02, 3.02],
      'a hard cut (scene 2) has no transition sound',
    );
  }
});

test('audio: a video shorter than half a bar still gets its chord (the stingers read it)', () => {
  const R = load({ meta: { scenes: 1, sceneDurations: [1.5] } });
  R.audio.init({
    meta: { music: { mood: 'calm', tempo: '40', lock: 'off' } },
    style: { sfxPalette: { mood: 'calm' }, transition: {} },
    video: { titles: [''], scenes: [{}] },
    beats: R.director.plan('x', null, { durations: [1.5] }),
    duration: 1.5,
    sceneDuration: 8,
    sceneStarts: [0, 1.5],
    words: [],
    seed: 1,
  });
  assert.ok(R.audio.session.events.some(e => e.type === 'pad'));
});

test('audio: full-length scenes keep the title sound at 0.58 s', () => {
  const R = load({ meta: { scenes: 3, sceneDuration: 4 } }),
    video = { titles: ['a', 'b', 'c'], scenes: [{}, {}, {}] };
  R.audio.init({
    meta: { music: { mood: 'calm' } },
    style: { sfxPalette: { mood: 'calm', title: { fx: 'shine' } }, transition: {} },
    video,
    beats: R.director.plan('x', null, {}),
    duration: 12,
    sceneDuration: 4,
    sceneStarts: R.SCENE_STARTS,
    words: [],
    seed: 1,
  });
  assert.deepEqual(load.plain(R.audio.session.events.filter(e => e.fx === 'shine').map(e => e.t)), [0.58, 4.58, 8.58]);
});

test("transitions: 'cut' is a registered type", () => {
  const R = load();
  assert.equal(typeof R.transitions.cut, 'function');
});
