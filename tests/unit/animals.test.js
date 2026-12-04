/**
 * animals.test.js — the pure parts of the licensed animal models in styles/_cast.js: which clip a pose plays, the seeded
 * ear twitches, the coat tint, the channels' offsets (pure in t, a clip damps them), and the fallback to the sculpture
 * when no model is embedded.
 * Run with `reely selftest animals` (or `node --test tests/unit/animals.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const R = load({ files: ['styles/_models.js', 'styles/_gltf.js', 'styles/_cast.js'] }),
  C = R.real.cast;
const FOX = { name: 'fox', clips: { walk: { from: 'Walk', seconds: 0.71 }, look: { from: 'Survey', seconds: 3.42 } } };

test('a pose picks a clip by role or by its source name; idle without an idle clip is the channels alone', () => {
  assert.equal(C.animalClip(FOX, undefined), null);
  assert.equal(C.animalClip(FOX, 'idle'), null);
  assert.deepEqual(load.plain(C.animalClip(FOX, 'look')), { role: 'look', clip: 'look', at: null });
  assert.deepEqual(load.plain(C.animalClip(FOX, 'Survey')), { role: 'look', clip: 'look', at: null });
  assert.deepEqual(load.plain(C.animalClip(FOX, ['walk', 0.3])), { role: 'walk', clip: 'walk', at: 0.3 });
  assert.deepEqual(load.plain(C.animalClip({ clips: { idle: { from: 'Idle_A' } } }, undefined)), { role: 'idle', clip: 'idle', at: null });
  assert.throws(() => C.animalClip(FOX, 'gallop'), /options\.pose "gallop" — the model has walk \(Walk\), look \(Survey\)/);
});

test('ear twitches are seeded, brief and pure', () => {
  const a = [],
    b = [];
  for (let t = 0; t < 60; t += 1 / 24) {
    a.push(C.earTwitch(t, 7));
    b.push(C.earTwitch(t, 7));
  }
  assert.deepEqual(load.plain(a), load.plain(b));
  const up = a.filter(v => v[0] > 0 || v[1] > 0).length / a.length;
  assert.ok(up > 0.01 && up < 0.2, `an ear is moving ${(up * 100).toFixed(1)} % of the time`);
  assert.ok(a.every(v => v[0] >= 0 && v[0] <= 1 && v[1] >= 0 && v[1] <= 1));
  assert.notDeepEqual(load.plain(a), load.plain(Array.from({ length: a.length }, (_, i) => C.earTwitch(i / 24, 8))));
});

test('the coat tint: a coat name of the kind, a hex colour, or nothing (a number is the fur length)', () => {
  assert.equal(C.coatTint('dog', 'golden'), C.COATS.dog.golden);
  assert.equal(C.coatTint('horse', '#112233'), '#112233');
  assert.equal(C.coatTint('cat', 1.5), null);
  assert.equal(C.coatTint('cat', undefined), null);
});

test('the channels are a pure function of t; a clip damps the procedural life; a happy dog wags fast', () => {
  const x = C.animalChannels('dog', 2.5, 11, 'calm', 1),
    y = C.animalChannels('dog', 2.5, 11, 'calm', 1),
    z = C.animalChannels('dog', 2.5, 11, 'calm', 0.25);
  assert.deepEqual(load.plain(x), load.plain(y));
  assert.ok(Math.abs(z.head[1]) <= Math.abs(x.head[1]) + 1e-12);
  const swing = mood => Math.max(...Array.from({ length: 48 }, (_, i) => Math.abs(C.animalChannels('dog', i / 48, 3, mood, 1).tail[1])));
  assert.ok(swing('happy') > swing('calm') * 2);
});

test('without an embedded model the animals keep their sculpture and its height', () => {
  assert.equal(C.animalModel('dog', {}), null);
  assert.equal(R.real.subjects.dog.sizeOf({}), C.animalParts('dog', {}).height);
  assert.deepEqual(load.plain(R.real.subjects.cat.focusOf({})), load.plain(R.real.subjects.cat.focus));
});

test('validate names a bad pose, coat and model', () => {
  const v = o => C.validate({ object: 'horse', options: o }, {}, 'scene 1');
  assert.equal(v({ pose: 'walk', coat: 'bay', model: 'fox' }).length, 0);
  assert.match(v({ coat: 'tartan' })[0], /options\.coat "tartan" — bay chestnut black grey white, #rrggbb/);
  assert.match(v({ pose: 3 })[0], /options\.pose/);
  assert.match(v({ model: 'Fox.glb' })[0], /options\.model/);
});
