// modules/series.js — a series' bible laid under the scene file: templates, the cast, the set and light, the actor
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./_load');

const B = {
  name: 'demo',
  cast: { host: { object: 'woman', options: { tone: 'medium', hair: 'bob' } } },
  set: 'room',
  light: 'window',
  actor: { x: 220, scale: 0.6, from: 'left' },
  templates: { opening: { bg: 'warm', title: 'Demo', say: 'Welcome to the demo.', block: { type: 'figure', object: 'star', at: 0 } } },
  video: { tension: 'rise-break-release' },
};

test('without __SERIES__ Reel.video is untouched, and a scene `series:` is a problem', () => {
  const R = load({ meta: { scenes: 1, sceneDuration: 3 } });
  assert.equal(R.series.bible, null);
  const def = { scenes: [{ series: 'opening', bg: 'day', title: 'x' }] };
  R.video(def);
  assert.equal(R._video.scenes[0].series, 'opening');
  const probs = load.plain(R.validate(R._video, {}));
  assert.ok(probs.some(p => /needs \/\/@series/.test(p)), probs.join('\n'));
});

test('a template is laid under the scene; the scene wins', () => {
  const R = load({ meta: { scenes: 2, sceneDuration: 3 }, globals: { __SERIES__: B } });
  R.video({ scenes: [{ series: 'opening', title: 'Mine' }, { bg: 'day', title: 'two', actor: { pose: 'idle' } }] });
  const [a, b] = load.plain(R._video.scenes);
  assert.equal(a.series, undefined);
  assert.equal(load.plain(R._video.titles)[0], 'Mine', 'the scene title wins (the engine moves titles into video.titles)');
  assert.equal(a.say, 'Welcome to the demo.');
  assert.equal(a.block.object, 'star');
  assert.deepEqual(b.actor, { x: 220, scale: 0.6, from: 'left', pose: 'idle' });
  assert.equal(R._video.tension, 'rise-break-release');
  assert.equal(B.templates.opening.title, 'Demo', 'the bible itself is not changed');
});

test('an unknown template throws with the templates there are', () => {
  const R = load({ meta: { scenes: 1, sceneDuration: 3 }, globals: { __SERIES__: B } });
  assert.throws(() => R.video({ scenes: [{ series: 'middle' }] }), /not a template of the series "demo" \(have: opening\)/);
});

test('a shot: the cast member under the subject, the set and light when it writes none', () => {
  const R = load({ meta: { scenes: 1, sceneDuration: 3 }, globals: { __SERIES__: B } });
  const s = load.plain(R.series.castShot({ subject: { object: 'host', options: { hair: 'long' } }, camera: { size: 'medium' } }, B));
  assert.equal(s.subject.object, 'woman');
  assert.deepEqual(s.subject.options, { tone: 'medium', hair: 'long' });
  assert.equal(s.set, 'room');
  assert.equal(s.light, 'window');
  const t = load.plain(R.series.castShot({ subject: ['host', 'sphere'], set: 'lab' }, B));
  assert.equal(t.subject[0].object, 'woman');
  assert.equal(t.subject[1], 'sphere');
  assert.equal(t.set, 'lab');
  assert.equal(R.series.castShot('sphere on snow', B), 'sphere on snow', 'a sentence without a cast member stays a sentence');
});
