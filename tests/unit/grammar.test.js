/**
 * grammar.test.js — styles/_grammar.js, the realistic camera's film grammar (stage 8): the operator's hands are small,
 * pure and never periodic (none at amount 0); the coverage plan keeps a pair's screen sides, gives a single of one of them
 * the eyeline toward the partner and a camera turned that way, flags a crossing of the line (not one written `line:
 * 'cross'`), and the build's warning names the scenes; the key word is the say's first *starred* word.
 * Run with `reely selftest grammar` (or `node --test tests/unit/grammar.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const R = load({ files: ['styles/_grammar.js'] }),
  GR = R.real.grammar,
  pair = (angle, line) => ({ people: [{ id: 'man', x: null }, { id: 'woman', x: null }], angle, line }),
  one = (id, angle, line) => ({ people: [{ id, x: null }], angle, line });

test('the operator: nothing at 0, pure, small, and not on a loop', () => {
  assert.deepEqual(load.plain(GR.operatorAt(3.2, 7, 0)), { pan: 0, tilt: 0, roll: 0, lift: 0 });
  assert.deepEqual(load.plain(GR.operatorAt(3.2, 7, 1)), load.plain(GR.operatorAt(3.2, 7, 1)));
  const xs = [];
  for (let k = 0; k < 400; k++) xs.push(GR.operatorAt(k / 10, 7, 1));
  const deg = v => (v * 180) / Math.PI,
    roll = xs.map(o => deg(o.roll)),
    pan = xs.map(o => deg(o.pan));
  assert.ok(Math.max(...roll.map(Math.abs)) < 1.2 && Math.max(...pan.map(Math.abs)) < 1, 'a handheld shot stays within a degree');
  const sd = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length - (a.reduce((s, v) => s + v, 0) / a.length) ** 2);
  assert.ok(sd(roll) > 0.05, `it rolls: sd ${sd(roll)}`);
  // not a loop: the roll 10 s apart is not the roll now
  let same = 0;
  for (let k = 0; k < 300; k++) same += Math.abs(roll[k] - roll[k + 100]) < 0.02 ? 1 : 0;
  assert.ok(same < 60, `the roll does not repeat every 10 s (${same} of 300 alike)`);
  const a = GR.operatorAt(5, 7, 0.25),
    b = GR.operatorAt(5, 7, 1);
  assert.ok(Math.abs(a.roll / b.roll - 0.25) < 1e-9, 'the amount scales it');
  assert.notEqual(GR.operatorAt(5, 8, 1).roll, b.roll, 'a seed is another operator');
});

test('the coverage plan: a two-shot then its singles look toward each other', () => {
  const p = load.plain(GR.plan([pair(null), one('woman', null), one('man', null), null]));
  assert.deepEqual(p[0].screen, { man: -1, woman: 1 });
  assert.equal(p[1].eyeline, -1);
  assert.equal(p[1].partner, 'man');
  assert.equal(p[1].angle, -GR.SINGLE_TURN);
  assert.equal(p[2].eyeline, 1);
  assert.equal(p[2].angle, GR.SINGLE_TURN);
  assert.equal(p[3].eyeline, null);
  assert.equal(GR.plan([pair(null), one('woman', 10)])[1].angle, null, 'a written angle is kept (the plan gives none)');
  assert.equal(GR.plan([one('woman', null)])[0].eyeline, null, 'a single with no pair before it is left alone');
  assert.equal(GR.plan([pair(null), one('child', null)])[1].eyeline, null, 'someone else is not part of the pair');
  const at = GR.plan([{ people: [{ id: 'man', x: 1 }, { id: 'woman', x: -1 }] }, one('man', null)]);
  assert.equal(at[0].screen.man, 1, 'an `at` that puts the man on the right');
  assert.equal(at[1].eyeline, -1);
});

test('crossing the line: flagged, unless written line: cross', () => {
  const swap = [pair(null), pair(180)],
    p = GR.plan(swap);
  assert.ok(p[1].crossed && p[1].against === 0);
  const w = GR.warnings(p, swap);
  assert.equal(w.length, 1);
  assert.match(w[0], /^scene 2: the camera crosses the line — the man stood screen-left of the woman in scene 1/);
  assert.match(w[0], /180° rule/);
  assert.ok(!GR.plan([pair(null), pair(180, 'cross')])[1].crossed, 'a crossing on purpose');
  const behind = [pair(null), one('woman', 170)];
  assert.ok(GR.plan(behind)[1].crossed, 'a single shot from behind the line');
  assert.match(GR.warnings(GR.plan(behind), behind)[0], /looks from the far side/);
  const turned = GR.plan([pair(null), one('woman', 170, 'cross'), pair(180)]);
  assert.ok(!turned[1].crossed && !turned[2].crossed, 'after a crossing on purpose the far side is the side');
  assert.equal(GR.plan([pair(null), pair(180, false)])[1].crossed, false, 'line: false leaves the shot alone');
  assert.deepEqual(load.plain(GR.warnings(GR.plan([pair(null), one('woman', null)]), [pair(null), one('woman', null)])), []);
});

test('the key word: the first starred word', () => {
  assert.equal(GR.keyWord('Two people meet on a quiet *street* at night.'), 'street');
  assert.equal(GR.keyWord('A *quiet street*, *then* rain.'), 'quiet');
  assert.equal(GR.keyWord('No stars here.'), null);
  assert.equal(GR.keyWord(null), null);
});
