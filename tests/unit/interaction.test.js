/**
 * interaction.test.js — stage 15's interaction (styles/_cast.js), without a browser: a listener nods at most of the
 * speaker's phrase ends (seeded, never on a clock) and mirrors the speaker's emotions softly; a flinch shuts the eyes,
 * lifts the brows and pulls the head back for a moment; a speaker's glances at the blocks as they land, laid over the gaze
 * and back; and through faceAt a listener's rig nods. Run with `reely selftest interaction`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const C = () => load({ files: ['styles/_kit.js', 'styles/_cast.js'] }).real.cast;
const say = (text, t0 = 0.9, dt = 0.3) => {
  let t = t0;
  return text.split(' ').map(w => {
    const out = { w, t0: +t.toFixed(3), t1: +(t + dt - 0.04).toFixed(3) };
    t += dt + (/[.?!,]$/.test(w) ? 0.45 : 0);
    return out;
  });
};

test('a listener nods at phrase ends and mirrors the warm line', () => {
  const K = C(),
    words = say('I recorded my voice yesterday. It sounded nothing like me. Thank you for listening, my friend. It was odd.'),
    plan = K.listenPlan(words, 9);
  const ends = K.phrasesOf(words).map(p => p.t1);
  assert.ok(plan.nods.length >= 2, `nods: ${plan.nods}`);
  for (const n of plan.nods) assert.ok(ends.some(e => n - e > 0.05 && n - e < 0.75), `a nod just after a phrase end: ${n}`);
  assert.equal(JSON.stringify(K.listenPlan(words, 9)), JSON.stringify(plan), 'pure');
  // the nods are seeded: two listeners do not nod in unison
  const other = K.listenPlan(words, 4).nods;
  assert.notEqual(JSON.stringify(other), JSON.stringify(plan.nods), 'another seed, other nods');
  const n0 = plan.nods[0];
  assert.ok(K.listenAt(plan, n0 + 0.27).nod > 0.06, 'the head dips');
  assert.ok(Math.abs(K.listenAt(plan, n0 + 0.7).nod) < 1e-9 || plan.nods.some(n => Math.abs(n - n0 - 0.42) < 1e-6), 'and comes back');
  const warm = plan.mirror.find(e => e.id === 'warm');
  assert.ok(warm && K.listenAt(plan, warm.t0 + 1).weights.smile > 0.2, 'a smile with the warm line');
  const doubt = plan.mirror.find(e => e.id === 'doubt');
  assert.ok(doubt && K.listenAt(plan, doubt.t0 + 0.8).weights.browUp > 0.15, 'the brows go up with the doubt');
  // through faceAt: a listener's rig nods
  const rig = { words, listen: plan, seed: 3, blink: false, micro: false };
  assert.ok(K.faceAt(rig, n0 + 0.27).head.nod > 0.06, 'faceAt carries the nod');
  assert.equal(K.faceAt({ words, seed: 3, blink: false, micro: false }, n0 + 0.27).head.nod, 0, 'no listener, no nod');
});

test('a flinch: the eyes shut, the brows jump, the head pulls back — for a moment', () => {
  const K = C(),
    f = t => K.flinchAt([2], t);
  assert.equal(Object.keys(f(1.5).weights).length, 0, 'nothing before');
  assert.ok(f(2.08).weights.blinkL > 0.8 && f(2.08).weights.browUp > 0.4 && f(2.08).nod < -0.06, 'the flinch at its height');
  assert.ok(Object.keys(f(2.6).weights).length === 0, 'over in under half a second');
  const rig = { words: [], flinch: [2], seed: 3, blink: false, micro: false },
    F = K.faceAt(rig, 2.08);
  assert.ok(F.weights.blinkL > 0.8 && F.head.nod < -0.06, 'faceAt carries it');
});

test('glances: to a block as it lands, then back to the gaze it interrupted', () => {
  const K = C(),
    g = K.glancePlan([{ t: 2, slot: 'bottom' }, { t: 2.3, slot: 'left' }, { t: 5, slot: 'right' }]);
  assert.equal(g.length, 2, 'a second block landing during a glance is not chased');
  assert.ok(g[0].dir[1] < -0.5 && g[1].dir[0] > 0.5, 'down to the bottom slot, toward the right one');
  const track = K.withGlances([[0, 'camera'], [4, 'away'], [4.9, 'camera']], g);
  const at = t => {
    let v = null;
    for (const [k, x] of track) if (k <= t) v = x;
    return v;
  };
  assert.equal(at(1), 'camera');
  assert.ok(Array.isArray(at(2.5)), 'looking at the block');
  assert.equal(at(3.2), 'camera', 'back to the lens');
  assert.ok(Array.isArray(at(5.5)), 'the second glance');
  assert.equal(at(6.2), 'camera', 'back to the gaze at that time');
  assert.equal(K.withGlances([[0, 'camera']], null).length, 1, 'no glances: the track as it was');
});
