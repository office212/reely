/**
 * bodies.test.js — stage 16's bodies in the set (styles/_cast.js), without a browser: a walk laid out as footfalls whose
 * planted feet never slide, whose hips arrive where it goes and whose last steps turn the body to the lens; the two-bone
 * IK the legs and the arms use; the set's seats and edges (styles/_sets.js) and where a sitter or a leaner goes; a thing
 * held in the hand (the free hand gestures); the option checks; the shot sentence's words (walks in, sitting, leaning,
 * holding a phone). Run with `reely selftest bodies`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const R = () => load({ files: ['styles/_kit.js', 'styles/_models.js', 'styles/_cast.js', 'styles/_sets.js'] }).real;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('a walk: planted feet never slide, the hips arrive, the feet alternate', () => {
  const C = R().cast,
    P = C.walkPlan({ from: [-3, 0], to: [0, 0], at: 0.4, face1: 0 }, 1.68);
  assert.ok(P.n >= 4 && P.l > 0.5 && P.l < 0.75, `steps of a person's length: ${P.n} × ${P.l.toFixed(2)} m`);
  assert.ok(P.T > 0.4 && P.T < 0.7, `a step every ${P.T.toFixed(2)} s`);
  let prev = null,
    slide = 0,
    lastS = -1,
    air = [0, 0],
    was = [false, false];
  for (let t = 0; t <= P.end + 0.5; t += 0.01) {
    const W = C.walkAt(P, t);
    assert.ok(W.s >= lastS - 1e-9, 'the hips never go back');
    lastS = W.s;
    W.feet.forEach((f, k) => {
      if (prev && f.planted && prev.feet[k].planted) slide = Math.max(slide, Math.hypot(f.x - prev.feet[k].x, f.z - prev.feet[k].z));
      if (f.swing >= 0 && !was[k]) air[k]++;
      was[k] = f.swing >= 0;
    });
    prev = W;
  }
  assert.equal(slide, 0, 'a planted foot is a point of the floor');
  assert.ok(air[0] >= 2 && air[1] >= 2, `each foot steps: ${air}`);
  const end = C.walkAt(P, P.end + 0.5);
  assert.ok(dist(end.pos, [0, 0]) < 1e-9, `the hips arrive at to: ${end.pos}`);
  assert.ok(Math.abs(end.heading) < 1e-6, 'and the body has turned to the lens (face1)');
  // the feet end side by side under the hips, turned with the body: the rest stance at `to`
  assert.ok(Math.abs(end.feet[0].x + end.feet[1].x) < 1e-9 && end.feet[0].x > 0.07 && end.feet[0].x < 0.11 && Math.abs(end.feet[0].z) < 1e-9, `the feet stand apart: ${end.feet.map(f => f.x.toFixed(3))}`);
  // while walking the body faces where it goes; before it stands where it starts
  assert.ok(Math.abs(C.walkAt(P, 2).heading - Math.PI / 2) < 1e-6, 'it faces the path');
  assert.ok(dist(C.walkAt(P, 0.2).pos, [-3, 0]) < 1e-9, 'it stands at from before it starts');
  // a stance foot is behind or under the hips at a step's end, the landing foot ahead (the hips follow the feet)
  const mid = C.walkAt(P, P.feet[1][2].te),
    ahead = mid.feet[1].x - mid.pos[0];
  assert.ok(ahead > 0.15 && ahead < 0.55, `the landing foot is ahead of the hips: ${ahead.toFixed(2)} m`);
  assert.ok(P.falls.length === P.n + 1 + 2 && P.falls.every((f, i) => !i || f.t >= P.falls[i - 1].t), `a footfall a step: ${P.falls.length}`);
  assert.equal(JSON.stringify(C.walkPlan({ from: [-3, 0], to: [0, 0], at: 0.4, face1: 0 }, 1.68)), JSON.stringify(P), 'pure');
});

test('a walk scales with the walker: a child steps shorter, a fast walk longer', () => {
  const C = R().cast,
    adult = C.walkPlan({ from: [0, 0], to: [0, 4] }, 1.75),
    child = C.walkPlan({ from: [0, 0], to: [0, 4] }, 1.25),
    brisk = C.walkPlan({ from: [0, 0], to: [0, 4], speed: 1.6 }, 1.75);
  assert.ok(child.l < adult.l * 0.85, `a child's step ${child.l.toFixed(2)} < ${adult.l.toFixed(2)}`);
  assert.ok(brisk.l > adult.l && brisk.T < adult.T, 'a brisk walk: longer and quicker steps');
  const W = C.walkAt(adult, (adult.tA + adult.tB) / 2);
  assert.ok(Math.abs(W.speed - adult.v) < 0.02 && W.moving > 0.98, `cruising at ${W.speed.toFixed(2)} m/s`);
  assert.equal(C.walkAt(adult, adult.end + 1).moving, 0, 'and still after');
  const none = C.walkPlan({ from: [1, 1], to: [1, 1], face0: 0.3 }, 1.7);
  assert.equal(none.D, 0);
  assert.ok(C.walkAt(none, 1).feet.every(f => f.planted), 'a walk of no length stands');
});

test('the limbs: two-bone IK keeps the bones and bends toward the pole', () => {
  const C = R().cast,
    hip = [0, 0.9, 0],
    ankle = [0, 0.2, 0.35],
    k = C.limbIK(hip, ankle, 0.44, 0.44, [0, 0, 1]),
    d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  assert.ok(Math.abs(d(hip, k) - 0.44) < 1e-9 && Math.abs(d(k, ankle) - 0.44) < 1e-9, 'the thigh and the shin keep their length');
  assert.ok(k[2] > 0.3, `the knee bends forward, toward the pole: ${k.map(v => v.toFixed(3))}`);
  const far = C.limbIK(hip, [0, -2, 0], 0.44, 0.44, [0, 0, 1]);
  assert.ok(Math.abs(far[1] - 0.46) < 1e-3 && Math.abs(far[2]) < 1e-3, 'out of reach: the limb straight toward it');
});

test('the set: a sitter takes the sofa, the bench or the stool; a leaner the lab bench', () => {
  const real = R(),
    C = real.cast,
    a = C.placeOf({ pose: 'sit' }, real.sets.room, 0),
    b = C.placeOf({ pose: 'sit' }, real.sets.room, 1);
  assert.ok(a && b && a.at[0] !== b.at[0], 'two places on the sofa');
  assert.ok(a.y > 0.5 && a.y < 0.6, `a cushion settles under the weight: ${a.y}`);
  assert.ok(a.back < 0 && a.front > 0.3, 'the backrest behind the hips, the seat edge in front');
  const bench = C.placeOf({ pose: 'sit' }, real.sets.street, 0);
  assert.ok(bench && Math.abs(bench.y - 0.48) < 1e-9, 'the street bench');
  const stool = C.placeOf({ pose: 'sit' }, real.sets.lab, 0);
  assert.ok(stool && stool.back === null, 'a stool has no back');
  const lean = C.placeOf({ pose: 'lean' }, real.sets.lab, 0);
  assert.ok(lean && lean.y > 0.9 && lean.edge < 0, 'the lab bench to lean on, its edge behind the hips');
  assert.equal(C.placeOf({ pose: 'lean' }, real.sets.room, 0), null, 'the room has no edge');
  const own = C.placeOf({ pose: 'sit', seat: 0.45 }, real.sets.studio || {}, 0, [1, 0, 2]);
  assert.deepEqual(load.plain(own.at), [1, 2]);
  assert.equal(own.y, 0.45);
});

test('a thing in the hand: the free hand gestures', () => {
  const C = R().cast;
  assert.deepEqual(load.plain(C.holdOf('mic', 1)), { object: 'mic', side: 0 }, 'the hand that does not gesture holds it');
  assert.deepEqual(load.plain(C.holdOf({ object: 'cup', hand: 'right' }, 1)), { object: 'cup', side: 1 });
  assert.equal(C.holdOf(false, 1), null);
  const plan = [{ kind: 'beat', side: 1, ts: 1 }, { kind: 'open', side: 2, ts: 2 }, { kind: 'count', side: 0, ts: 3 }],
    moved = C.freeHandPlan(plan, 1);
  assert.deepEqual(moved.map(e => e.side), [0, 0, 0], "the holding hand's strokes go to the other");
  for (const k of ['phone', 'cup', 'mic']) {
    const H = C.HOLD[k];
    assert.ok(H.size.length === 3 && H.grip.middle > 1 && H.carry, `${k}: a size, a grip, a carry`);
  }
});

test('the option checks say what is wrong, and what was meant', () => {
  const C = R().cast,
    p = o => load.plain(C.bodyProblems(o, 'woman', 'scene 1 shot')).join('\n');
  assert.match(p({ pose: 'sitt' }), /did you mean 'sit'/);
  assert.match(p({ hold: 'phnoe' }), /did you mean 'phone'/);
  assert.match(p({ walk: { form: 'left' } }), /walk\.form .* did you mean 'from'/);
  assert.match(p({ walk: { speed: 9 } }), /speed — metres a second/);
  assert.match(p({ walk: true, pose: 'sit' }), /a walk ends standing/);
  assert.match(p({ seat: 0.5 }), /seat goes with pose: 'sit'/);
  assert.match(p({ pose: 'lean', lean: 3 }), /edge's height/);
  assert.match(p({ hold: 'cup', base: 'stylized' }), /the Vitruvian body's/);
  assert.equal(p({ walk: { from: 'left', at: '@in', speed: 1.2 }, hold: { object: 'phone', hand: 'left' } }), '');
  assert.equal(p({ pose: 'sit', seat: 0.45 }), '');
});

test('the shot sentence: walks in, sitting on the sofa, leaning on the bench, holding a phone', () => {
  const real = R(),
    s = t => load.plain(real.parse(t));
  assert.deepEqual(s('woman walks in from the right').shot.subject, { object: 'woman', options: { walk: 'right' } });
  const a = s('man sitting on the sofa holding a phone, living room');
  assert.deepEqual(a.shot.subject, { object: 'man', options: { pose: 'sit', hold: 'phone' } });
  assert.equal(a.shot.set, 'room');
  assert.deepEqual(s('woman leaning on the bench with a cup of coffee, laboratory').shot.subject.options, { pose: 'lean', hold: 'cup' });
  assert.deepEqual(s('man holding a microphone').shot.subject.options, { hold: 'mic' });
  assert.deepEqual(s('woman, studio').shot.subject, 'woman', 'nothing to do: the subject stays a name');
});

test('the walk spec: from a side, the start on a word, the facing after', () => {
  const C = R().cast,
    S = { at: v => (v === '@in' ? 1.25 : 0) },
    w = load.plain(C.walkSpecOf({ from: 'right', at: '@in', distance: 2 }, [0.5, 0, -1], { turn: 20 }, S, 1));
  assert.deepEqual(w.from, [2.5, -1]);
  assert.deepEqual(w.to, [0.5, -1]);
  assert.equal(w.at, 1.25);
  assert.ok(Math.abs(w.face1 - (20 * Math.PI) / 180) < 1e-12);
  assert.equal(load.plain(C.walkSpecOf('left', [0, 0], {}, S, 1)).from[0], -3);
  assert.equal(load.plain(C.walkSpecOf({ face: 'path' }, [0, 0], {}, S, 1)).face1, null);
});

test("a held thing's surface: the gap a fingertip closes to", () => {
  const C = R().cast,
    g = (n, p) => C.propGap(n, p);
  assert.ok(Math.abs(g('phone', [0, 0, 0.0139]) - 0.01) < 1e-9, 'a centimetre over the screen');
  assert.ok(g('phone', [0, 0, 0]) < 0, 'inside the slab');
  assert.ok(Math.abs(g('cup', [0.05, 0, 0]) - (0.05 - 0.036)) < 1e-9, "the cup's waist");
  assert.ok(Math.abs(g('mic', [0, -0.085, 0.0255]) - 0.01) < 1e-9, "a centimetre off the microphone's handle");
  assert.ok(g('mic', [0, 0.14, 0]) < 0, 'inside the grille');
  assert.ok(C.HOLD_GAP > 0.005 && C.HOLD_GAP < 0.015);
});
