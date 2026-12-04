/**
 * voicescore.test.js — modules/voicescore.js and audio.js's listening score, as data (no AudioContext): phrases from the
 * manifest's words, the pitch contour at a sentence's end, the plan's harmony turns, and what `follow` does to the
 * composed events (no arpeggio under a phrase, pickups in the breaths, a turned chord, thinned pads) — and a video
 * without it composes exactly as before. Run with `reely selftest voicescore`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const plain = e => JSON.parse(JSON.stringify(e));
const NARRATED = {
  scenes: 2,
  title: 'Voice',
  style: 'flat',
  music: { mood: 'wonder', tempo: '96', lock: 'off' },
  narration: {
    audio: 'x.mp3',
    scenes: [
      { duration: 6, words: [['Ice', 0.9, 1.2], ['is', 1.25, 1.4], ['water.', 1.45, 2.0], ['Why', 3.2, 3.5], ['does', 3.55, 3.8], ['it', 3.85, 3.95], ['float?', 4.0, 4.6]] },
      { duration: 6, words: [['It', 6.9, 7.1], ['is', 7.15, 7.3], ['lighter.', 7.35, 8.1], ['That', 9.4, 9.6], ['is', 9.65, 9.8], ['all.', 9.85, 10.4]] },
    ],
  },
};
function session(video, globals) {
  const box = load.context({ meta: NARRATED, files: ['styles/_kit.js', 'styles/flat.js'], globals }),
    R = box.Reel;
  R.video(Object.assign({ scenes: [{ bg: 'day', title: 'A', draw() {} }, { bg: 'day', title: 'B', draw() {} }] }, video));
  const beats = R.director.plan('Voice', null, { seed: 1, scenes: R.SCENES, sceneDuration: R.SCENE_DUR, durations: R.SCENE_DURS });
  const words = R.type.words(NARRATED.narration.scenes.flatMap(s => s.words));
  R.audio.init({ meta: box.__VIDEO_META__, style: R.styles.flat, video: R._video, beats, duration: R.DURATION, sceneDuration: R.SCENE_DUR, sceneStarts: R.SCENE_STARTS, words, seed: 1 });
  return { R, S: R.audio.session };
}
/** A voice analysis (10 ms hops) whose pitch glides over [t0, t1] from a to b semitones. */
function voice(spans) {
  const pitch = new Array(1200).fill(0);
  for (const [t0, t1, a, b] of spans) for (let k = Math.round(t0 * 100); k < Math.round(t1 * 100); k++) pitch[k] = Math.round(2 * (a + ((b - a) * (k / 100 - t0)) / (t1 - t0)));
  return { hop: 0.01, amp: [], cen: [], pitch };
}

test('words → phrases split at breaths; a sentence ends on its punctuation', () => {
  const { R } = session({});
  const P = R.voicescore.phrasesOf(R.type.words(NARRATED.narration.scenes.flatMap(s => s.words)));
  assert.equal(P.length, 4);
  assert.deepEqual(plain(P.map(p => [p.t0, p.t1, p.sentence, p.question])), [[0.9, 2.0, true, false], [3.2, 4.6, true, true], [6.9, 8.1, true, false], [9.4, 10.4, true, false]]);
});

test('the contour at a sentence end: a rising voice rises, a falling one falls, a flat one is level', () => {
  const { R } = session({});
  const V = voice([[1, 2, 57, 62], [3, 4, 62, 55], [5, 6, 60, 60.4]]);
  assert.equal(R.voicescore.contour(V, 1, 2).dir, 'rise');
  assert.equal(R.voicescore.contour(V, 3, 4).dir, 'fall');
  assert.equal(R.voicescore.contour(V, 5, 6).dir, 'level');
  assert.equal(R.voicescore.contour({ hop: 0.01, pitch: new Array(500).fill(0) }, 1, 2), null, 'unvoiced: no contour');
});

test('the plan: the voice decides the turns (a falling question comes home); without pitch the punctuation does', () => {
  const { R } = session({});
  const words = R.type.words(NARRATED.narration.scenes.flatMap(s => s.words)),
    beat = 60 / 96;
  const byText = R.voicescore.plan({ words, voice: null, beat, duration: 12 }).turns;
  assert.deepEqual(plain(byText.map(t => [t.kind, t.source])), [['home', 'text'], ['sus', 'text'], ['home', 'text'], ['home', 'text']]);
  const V = voice([[0.9, 2.0, 60, 55], [3.2, 4.6, 60, 54], [6.9, 8.1, 55, 61], [9.4, 10.4, 60, 60.2]]),
    byVoice = R.voicescore.plan({ words, voice: V, beat, duration: 12 }).turns;
  assert.deepEqual(plain(byVoice.map(t => [t.kind, t.source])), [['home', 'pitch'], ['home', 'pitch'], ['sus', 'pitch']], 'a level ending turns nothing');
  for (const t of byVoice) assert.ok(t.t >= t.at && t.t - t.at < beat + 1e-9 && Math.abs(t.t / beat - Math.round(t.t / beat)) < 1e-6, 'on the first beat after the last word');
});

test('follow: no arpeggio under a phrase, pickups in the breaths, thinned pads, a turned chord — and the rest of the score is the same', () => {
  const off = session({}).S,
    { S } = session({ voicescore: { follow: true } }, { __VOICE__: voice([[0.9, 2.0, 60, 55], [3.2, 4.6, 58, 64], [6.9, 8.1, 60, 55], [9.4, 10.4, 60, 55]]) });
  const P = S.voiceplan;
  assert.ok(P && P.phrases.length === 4);
  const arps = S.events.filter(e => e.type === 'arp');
  assert.ok(arps.filter(e => !e.fill).every(e => !P.inside(e.t, 0.05)), 'the arpeggio steps out of every phrase');
  assert.ok(off.events.some(e => e.type === 'arp' && P.inside(e.t, 0.05)), '(without follow it plays through them)');
  const fills = arps.filter(e => e.fill);
  assert.ok(fills.length >= 3, `pickups in the breaths: ${fills.length}`);
  for (const f of fills) assert.ok(P.phrases.some((p, k) => k + 1 < P.phrases.length && f.t > p.t1 && f.t < P.phrases[k + 1].t0), `a fill at ${f.t} sits in a breath`);
  assert.ok(S.events.filter(e => e.type === 'pad').every(e => e.thin && e.thin.depth === 0.7), 'every pad under speech thins');
  assert.ok(S.events.some(e => e.type === 'pad' && e.turn === 'sus'), 'the rising question hangs on a suspension');
  assert.ok(S.events.some(e => e.type === 'pad' && e.turn === 'home'), 'a falling sentence comes home');
  const strip = l => plain(l.filter(e => e.type === 'sub' || e.type === 'fx').map(e => ({ type: e.type, t: e.t, fx: e.fx })));
  assert.deepEqual(strip(S.events).filter(e => e.type === 'fx'), strip(off.events).filter(e => e.type === 'fx'), 'the effects are untouched');
});

test('without voicescore (or with follow off) the score composes exactly as before', () => {
  const a = plain(session({}).S.events),
    b = plain(session({ voicescore: { groove: 'beat' } }).S.events);
  assert.deepEqual(b, a);
});

test('bad settings are one build line each', () => {
  const { R } = session({});
  const env = { narration: NARRATED.narration, meta: NARRATED };
  const probs = v => R.ext('voicescore').validate({ voicescore: v }, env);
  assert.equal(probs({ follow: true, groove: 'half', space: 0.5 }).length, 0);
  assert.match(probs({ folow: true })[0], /unknown key 'folow' — did you mean 'follow'/);
  assert.match(probs({ groove: 'bar' })[0], /'beat' or 'half'/);
  assert.match(probs({ follow: true, space: 2 })[0], /0…1/);
  assert.match(R.ext('voicescore').validate({ voicescore: { follow: true } }, { meta: {} })[0], /no narration manifest/);
  assert.match(R.ext('voicescore').validate({ voicescore: { follow: true } }, { narration: NARRATED.narration, meta: { music: { file: 'a.mp3' } } })[0], /generative one/);
});
