/**
 * voice.test.js — modules/voice.js: narration styles in the page. The keys and their one-line problems (//@voice, a
 * scene's `voice`, the video's `voices`, `say: [{ who, text }]`, the directions inside a say), a dialogue's parts joined
 * into the scene's say, who speaks each scene, and where modules/mic.js pans each member's voice — a scene, or a part of
 * one, cut between the words of the manifest. A video without the keys is untouched. Run with `reely selftest voice`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const W = (list, t0) => list.map((w, k) => [w, t0 + 0.5 + k * 0.4, t0 + 0.8 + k * 0.4]);
const NARR = {
  audio: 'x.mp3',
  scenes: [
    { duration: 4, words: W(['Why', 'the', 'same?'], 0) },
    { duration: 4, words: W(['It', 'need', 'not.'], 4) },
    { duration: 4, words: W(['So', 'who', 'picks?', 'You', 'do.'], 8) },
    { duration: 4, words: W(['In', 'a', 'world.'], 12) },
  ],
};
const META = { scenes: 4, sceneDuration: 4, title: 'Voice', style: 'flat', narration: NARR, music: { mood: 'calm' } };
const SAYS = ['Why the same?', 'It need not.', 'So who picks? You do.', 'In a world.'];
const scenes = (more = {}) => SAYS.map((say, i) => Object.assign({ bg: 'day', title: 'A', say, draw() {} }, more[i] || {}));
function run(video, page) {
  const R = load({ meta: META, files: ['styles/_kit.js', 'styles/flat.js'], page });
  R.video(Object.assign({ scenes: scenes() }, video));
  return R;
}
const problems = (video, voice) => {
  const R = run(video);
  return R.validate(R._video, voice ? { meta: { voice } } : undefined).join('\n');
};
const PARTS = [{ who: 'host', text: 'So who picks?' }, { who: 'guest', text: 'You [pause] do.' }];

test('a video without the keys is untouched', () => {
  const R = run({});
  assert.equal(R.validate(R._video).join('\n'), '');
  assert.equal(R._video.scenes[2].say, SAYS[2]);
  assert.equal(R._video.scenes[2].dialog, undefined);
  assert.deepEqual(load.plain(R.voice.places(R._video, { starts: [0, 4, 8, 12], D: 16, narration: NARR })), []);
  assert.equal(R.mic.forVoice(R._video, { STARTS: [0, 4, 8, 12], DURATION: 16, style: 'flat', narration: NARR }), null);
});

test('the keys: one line per problem, with the spelling that works', () => {
  assert.equal(problems({ scenes: scenes({ 1: { voice: 'calm' }, 2: { voice: { preset: 'news', speed: 1.1, pitch: -1, energy: 2, pause: 1.3, style: 'warm', speaker: 'bm_george' } }, 3: { voice: 'am_michael' } }) }), '');
  assert.equal(problems({}, 'trailer speed=0.9 pitch=-1'), '');
  assert.equal(problems({}, 'dialog'), '');
  assert.match(problems({}, 'hipe'), /^\/\/@voice: no preset 'hipe' — did you mean 'hype'\?/);
  assert.match(problems({}, 'hype speed=9'), /\/\/@voice speed=: 0.6 … 1.6 — got '9'/);
  assert.match(problems({}, 'hype loud'), /\/\/@voice: cannot read 'loud'/);
  assert.match(problems({ scenes: scenes({ 0: { voice: { pich: 1 } } }) }), /scene 1: voice: no key 'pich' — did you mean 'pitch'\?/);
  assert.match(problems({ scenes: scenes({ 0: { voice: { pitch: 7 } } }) }), /scene 1: voice\.pitch: -3 … 3 — got 7/);
  assert.match(problems({ scenes: scenes({ 0: { voice: { preset: 'trailr' } } }) }), /scene 1: voice\.preset: no preset 'trailr' — did you mean 'trailer'\?/);
  assert.match(problems({ scenes: scenes({ 0: { voice: { style: 'wrm' } } }) }), /scene 1: voice\.style: no chain 'wrm' — did you mean 'warm'\?/);
  assert.match(problems({ scenes: scenes({ 0: { voice: { place: 0.5 } } }) }), /scene 1: voice: no key 'place'/, 'a place belongs to a member of voices');
  assert.match(problems({ scenes: scenes({ 0: { voice: 7 } }) }), /scene 1: voice: a preset's name or \{/);
  assert.match(problems({ voices: 'host' }), /^voices: the people of the video by name/);
  assert.match(problems({ voices: { host: { preset: 'x' } } }), /voices\.host\.preset: no preset 'x'/);
  assert.equal(problems({ voices: { host: 'explainer', guest: { preset: 'friendly', place: 0.6 } } }), '');
});

test('a dialogue: the parts are joined into the say, and checked', () => {
  const R = run({ voices: { host: 'explainer', guest: 'friendly' }, scenes: scenes({ 2: { say: PARTS } }) });
  assert.equal(R._video.scenes[2].say, 'So who picks? You [pause] do.');
  assert.deepEqual(load.plain(R._video.scenes[2].dialog), PARTS);
  assert.equal(R.validate(R._video).join('\n'), '');
  assert.match(problems({ scenes: scenes({ 2: { say: PARTS } }) }), /scene 3: say: \[\{ who, text \}\] needs the people — voices:/);
  assert.equal(problems({ scenes: scenes({ 2: { say: PARTS } }) }, 'dialog'), '', '//@voice dialog brings a host and a guest');
  assert.match(problems({ scenes: scenes({ 2: { say: [{ who: 'gest', text: 'a' }] } }) }, 'dialog'), /scene 3: say\[0\]\.who: 'gest' is not one of the video's voices — did you mean 'guest'\? — host, guest/);
  assert.match(problems({ scenes: scenes({ 2: { say: [{ who: 'host', text: ' ' }] } }) }, 'dialog'), /scene 3: say\[0\]\.text: the words 'host' says/);
});

test('directions to the voice are never words', () => {
  const R = run({});
  assert.deepEqual(load.plain(R.voice.words('One. [pause 0.5] Two… [slow] *three.* [/slow]')), ['One.', 'Two…', '*three.*']);
  assert.equal(R.voice.directions('a [pause] b [0.3s] [slow] c [/slow] [loud] d [/]'), null);
  assert.match(R.voice.directions('a [pase] b'), /\[pase\]: not a direction to the voice — did you mean 'pause'\?/);
  assert.match(R.voice.directions('a [slow] b'), /\[slow\] is never closed — end it with \[\/slow\]/);
  assert.match(R.voice.directions('a [/fast] b'), /closes a direction that is not open/);
  assert.match(R.voice.directions('a [pause 9] b'), /a pause lasts 0.05–3 s/);
  assert.match(problems({ scenes: scenes({ 0: { say: 'Why [wat] the same?' } }) }), /scene 1: say: \[wat\]: not a direction to the voice/);
  assert.match(problems({ scenes: scenes({ 0: { say: 'Why the] same?' } }) }), /scene 1: say: a square bracket without its partner/);
});

test('who speaks: the members take turns, a scene or a part names its own', () => {
  const R = run({ voices: { host: 'explainer', guest: 'friendly' }, scenes: scenes({ 2: { say: PARTS }, 3: { voice: 'guest' } }) });
  const who = load.plain(R.voice.turns(R._video)).map(row => row.map(p => p.who));
  assert.deepEqual(who, [['host'], ['guest'], ['host', 'guest'], ['guest']]);
  assert.deepEqual(load.plain(R.voice.turns(R._video))[2].map(p => p.n), [3, 2], 'a [pause] is not a word');
  const solo = run({ scenes: scenes({ 1: { voice: 'calm' } }) });
  assert.deepEqual(load.plain(solo.voice.turns(solo._video)).map(row => row[0].who), [null, null, null, null]);
});

test('a member with a place is panned there by the mic: a scene, or a part cut between its words', () => {
  const video = { voices: { host: { preset: 'explainer', place: -0.6 }, guest: { preset: 'friendly', place: 0.6 } }, scenes: scenes({ 2: { say: PARTS } }) };
  const R = run(video);
  const P = R.mic.forVoice(R._video, { STARTS: [0, 4, 8, 12], DURATION: 16, style: 'flat', narration: NARR });
  const rows = load.plain(P.scenes).map(r => [r.i, r.t0, r.t1, r.pan, r.who]);
  // scene 3: 'picks?' ends at 9.6 (8 + 0.8 + 2·0.4), 'You' starts at 9.7 → the cut at 9.65
  assert.deepEqual(rows, [[0, 0, 4, -0.27, 'host'], [1, 4, 8, 0.27, 'guest'], [2, 8, 9.65, -0.27, 'host'], [2, 9.65, 12, 0.27, 'guest'], [3, 12, 16, -0.27, 'host']]);
  // the take through the plan: the host left, the guest right, the mono sum's level kept
  const sr = 8000,
    n = 16 * sr,
    x = new Float32Array(n).map((_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / sr));
  const y = R.mic.process({ sr, channels: [x] }, P, 0);
  const rms = (c, a, b) => Math.sqrt(c.slice(a * sr, b * sr).reduce((s, v) => s + v * v, 0) / ((b - a) * sr));
  assert.equal(y.channels.length, 2);
  assert.ok(rms(y.channels[0], 1, 3) > 1.3 * rms(y.channels[1], 1, 3), 'the host is on the left');
  assert.ok(rms(y.channels[1], 5, 7) > 1.3 * rms(y.channels[0], 5, 7), 'the guest is on the right');
  assert.ok(rms(y.channels[0], 8.2, 9.4) > 1.3 * rms(y.channels[1], 8.2, 9.4) && rms(y.channels[1], 10, 11.8) > 1.3 * rms(y.channels[0], 10, 11.8), 'inside one scene the voice moves with the speaker');
  const mono = y.channels[0].map((v, i) => (v + y.channels[1][i]) / 2);
  assert.ok(Math.abs(rms(mono, 1, 3) / rms(x, 1, 3) - 1) < 0.08, 'the mono sum keeps its level');
  // //@voice dialog places its host and guest only when the mic is asked
  const quiet = run({});
  assert.deepEqual(load.plain(quiet.voice.places(quiet._video, { starts: [0, 4, 8, 12], D: 16, narration: NARR, meta: { voice: 'dialog' } })), []);
  const asked = run({ mic: 'auto' });
  assert.deepEqual(load.plain(asked.voice.places(asked._video, { starts: [0, 4, 8, 12], D: 16, narration: NARR, meta: { voice: 'dialog' } })).map(p => [p.who, p.place]), [['host', -0.6], ['guest', 0.6], ['host', -0.6], ['guest', 0.6]]);
  // a scene with a mic of its own keeps it
  const own = run(Object.assign({}, video, { scenes: scenes({ 0: { mic: { place: 1 } } }) }));
  const Q = own.mic.forVoice(own._video, { STARTS: [0, 4, 8, 12], DURATION: 16, style: 'flat', narration: NARR });
  assert.deepEqual(load.plain(Q.scenes).filter(r => r.i === 0).map(r => [r.pan, r.who || null]), [[0.45, null]]);
});
