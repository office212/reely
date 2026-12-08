/**
 * gesture.test.js — stage 14's gestures and emotion (styles/_cast.js), without a browser: the gesture plan drawn from a
 * say (a question opens both palms, a list counts on the other hand, "you" points, a stressed word beats), the McNeill
 * phases (a gesture rises before its stroke, holds, and stays up through a unit of strokes), the fingers of a point and a
 * count, the emotion lexicon (cringe a grimace, strange one brow, a warm sentence a smile) through faceAt, and the
 * switches (act: 'auto' turns it all on; gestures / emotion: false). Run with `reely selftest gesture`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const C = () => load({ files: ['styles/_kit.js', 'styles/_cast.js'] }).real.cast;
// "You hear it through your bones. Why does it sound so strange? First the air, then the bone, and finally the skull."
const say = (text, t0 = 0.9, dt = 0.3) => {
  let t = t0;
  return text.split(' ').map(w => {
    const out = { w, t0: +t.toFixed(3), t1: +(t + dt - 0.04).toFixed(3) };
    t += dt + (/[.?!,]$/.test(w) ? 0.35 : 0);
    return out;
  });
};

test('the plan: a question opens the palms, a list counts, "you" points, a stressed word beats', () => {
  const K = C(),
    R = load({ files: ['styles/_kit.js', 'styles/_cast.js'] }),
    words = say('You hear it through your bones. Why does it sound so strange? First the air, then the bone, and finally the skull.'),
    poses = R.kinetic.act(words, Object.keys(K.GESTURE_POSE).concat(['think', 'wow', 'count1', 'count2', 'count3', 'point', 'wave'])),
    plan = K.gesturePlan(words, { poses, seed: 3 });
  const kinds = plan.map(e => e.kind);
  assert.ok(kinds.includes('point'), `"you" points: ${kinds}`);
  assert.ok(kinds.includes('open'), `a question opens both palms: ${kinds}`);
  assert.ok(plan.filter(e => e.kind === 'count').length >= 2, `a list counts: ${kinds}`);
  assert.ok(kinds.includes('beat'), `a stressed word beats: ${kinds}`);
  const open = plan.find(e => e.kind === 'open');
  assert.equal(open.side, 2, 'a question is both hands');
  const counts = plan.filter(e => e.kind === 'count');
  assert.equal(counts.slice(0, 3).map(e => e.n).join(), '1,2,3', 'one more finger for each item');
  assert.ok(counts.every(e => e.side !== plan.find(x => x.kind === 'point').side), 'the count is on the other hand than the point');
  for (let n = 1; n < plan.length; n++) assert.ok(plan[n].ts >= plan[n - 1].ts, 'sorted by the stroke');
  // the beats keep a gap and never sit inside another gesture
  const beats = plan.filter(e => e.kind === 'beat');
  for (let n = 1; n < beats.length; n++) assert.ok(beats[n].ts - beats[n - 1].ts >= K.GESTURE.beatGap - 1e-9);
  assert.equal(JSON.stringify(K.gesturePlan(words, { poses, seed: 3 })), JSON.stringify(plan), 'pure: the same plan every time');
  assert.equal(K.gesturePlan([], {}).length, 0);
});

test('the phases: it rises before the stroke, holds, retracts — and a unit of strokes keeps the hand up', () => {
  const K = C(),
    plan = [
      { kind: 'beat', side: 1, ts: 2, te: 2.4, amp: 1, n: 0 },
      { kind: 'beat', side: 1, ts: 3.2, te: 3.6, amp: 1, n: 0 },
      { kind: 'beat', side: 1, ts: 8, te: 8.4, amp: 1, n: 0 },
    ],
    at = t => K.gestureAt(plan, t)[1];
  assert.equal(at(1).w, 0, 'at rest before');
  assert.ok(at(2 - K.GESTURE.lead / 2).w > 0.2 && at(2 - K.GESTURE.lead / 2).w < 0.9, 'rising before the stroke');
  assert.ok(at(2).w > 0.99, 'up on the stroke');
  assert.ok(at(2).flick > 0.9 && at(2.4).flick < 0.01, 'a beat flicks on its word and only there');
  assert.ok(at(2.8).w > 0.95, 'held between two strokes of one unit (1.2 s apart)');
  assert.ok(at(3.6 + K.GESTURE.retract + 0.05).w < 0.01, 'back at rest after the unit');
  assert.ok(at(6).w === 0 && at(8).w > 0.99, 'a stroke 4 s later is a new unit');
  assert.equal(K.gestureAt(plan, 2)[0].w, 0, 'the other hand rests');
});

test('the fingers: a point straightens the index alone, a count one finger more each time, an open hand opens', () => {
  const K = C(),
    g = (kind, n = 0) => K.gestureAt([{ kind, side: 1, ts: 1, te: 3, amp: 1, n }], 2)[1];
  const pt = g('point').fingers;
  assert.ok(pt.index < 0.1 && pt.middle > 1.8 && pt.pinky > 1.8, `point: ${JSON.stringify(pt)}`);
  const c2 = g('count', 2).fingers;
  assert.ok(c2.index < 0.1 && c2.middle < 0.1 && c2.ring > 1.8, `two: ${JSON.stringify(c2)}`);
  const op = g('open').fingers;
  assert.ok(Object.values(op).every(v => v < 0.2), `open palms: ${JSON.stringify(op)}`);
  assert.ok(g('open').turn > 0.99, 'the palms turn up');
  const rest = K.gestureAt([], 2)[1].fingers;
  assert.ok(Object.values(rest).every(v => v === 1), 'at rest: the relaxed curl');
  // the arm's directions: at rest exactly the rest pose; a point lifts the arm forward, the elbow bends toward the
  // front, out is mirrored left and right
  const up0 = [0.16, -1, -0.02], fore0 = [0.1, -1, 0.22],
    still = K.armDirs(K.gestureAt([], 2)[1], 1, up0, fore0);
  assert.equal(JSON.stringify([still.up, still.fore]), JSON.stringify([up0, fore0]), 'at rest: the rest directions, exactly');
  const aimP = K.armDirs(g('point'), -1, [-0.16, -1, -0.02], [-0.1, -1, 0.22]);
  assert.ok(aimP.up[2] > 0.5 && aimP.fore[2] > 0.7, `a point: the arm and the forearm forward (${aimP.up}, ${aimP.fore})`);
  const cnt = K.armDirs(g('count', 2), 1, up0, fore0);
  assert.ok(cnt.fore[1] > -0.2 && cnt.fore[2] > 0.3, `a count: the forearm up in front (${cnt.fore})`);
  assert.ok(K.armDirs(g('spread'), 1, up0, fore0).up[0] > 0.3 && K.armDirs(g('spread'), -1, [-0.16, -1, -0.02], fore0).up[0] < -0.3, 'out is mirrored');
});

test('emotion from the text: cringe a grimace, strange one brow, a warm sentence a smile', () => {
  const K = C(),
    words = say('I cringe at my voice. It sounds strange. Thank you, my friend, for listening.');
  const plan = K.emotionPlan(words),
    ids = plan.map(e => e.id);
  assert.equal([...new Set(ids)].sort().join(), 'doubt,grimace,warm');
  const cringe = words.find(w => w.w === 'cringe'),
    strange = words.find(w => w.w === 'strange.'),
    thank = words.find(w => w.w === 'Thank');
  const at = t => K.emotionAt(plan, t);
  assert.ok(at(cringe.t1).browDown > 0.4 && at(cringe.t1).squint > 0.4 && at(cringe.t1).mouthWide > 0.3, 'a grimace on cringe');
  assert.ok(at(strange.t1).browRaise > 0.7, 'one brow up on strange');
  assert.ok(at(thank.t1 + 1).smile > 0.3, 'a smile through the warm sentence');
  assert.ok(!(at(words[0].t0 - 0.5).smile > 0) && !(at(words[0].t0 - 0.5).browDown > 0), 'nothing before the words');
  // through faceAt: the face takes them (and the voice's mouth still wins its own channels)
  const rig = { words, emotions: plan, seed: 2, blink: false, micro: false },
    f = K.faceAt(rig, strange.t1);
  assert.ok(f.weights.browRaise > 0.7, 'faceAt carries one brow up');
  assert.ok(K.faceAt(rig, cringe.t1).head.turn > 0.01, 'the grimace turns the head away a little');
  assert.equal(K.faceAt({ words, seed: 2, blink: false, micro: false }, strange.t1).weights.browRaise, undefined, 'without the plan: no brow');
});

test('the switches: act auto turns it all on, gestures / emotion false turn one off, gestures auto works alone', () => {
  const K = C(),
    S = { words: say('Why does it sound so strange? Look at this.'), start: 0 };
  const all = K.actingOf({ act: 'auto' }, S, 5);
  assert.ok(all.poses && all.gestures.length && all.emotions.length, 'act auto: poses, gestures, emotions');
  const noG = K.actingOf({ act: 'auto', gestures: false }, S, 5);
  assert.ok(noG.poses && !noG.gestures && noG.emotions.length, 'gestures: false');
  const noE = K.actingOf({ act: 'auto', emotion: false }, S, 5);
  assert.ok(noE.gestures.length && !noE.emotions, 'emotion: false');
  const onlyG = K.actingOf({ gestures: 'auto' }, S, 5);
  assert.ok(!onlyG.poses && onlyG.gestures.length && !onlyG.emotions, 'gestures auto without act');
  const none = K.actingOf({}, S, 5);
  assert.ok(!none.poses && !none.gestures && !none.emotions, 'nothing asked: nothing (a frozen fixture stays as it was)');
});
