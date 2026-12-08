/**
 * edit.test.js — modules/edit.js without a browser: the punches 'auto' picks (starred words first, then the voice's
 * stress, then long content words; a gap between them, a window inside the scene, a hold to the phrase's end), the cuts
 * coverage puts on the phrases (just before a word, never a sliver, long shots split), the plan that composes punches,
 * angles and inserts (inserts first; a cut ends a punch), the camera's jump (a zoom about the figure, no modifier without
 * the keys), and every bad spec as one build line with a did-you-mean.
 * Run with `reely selftest edit` (or `node --test tests/unit/edit.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

/** Word timings at a speaking pace for a say, from 0.9 s: [[word, t0, t1], …] and the scene's length. */
function timed(say, from = 0.9) {
  let t = from;
  const words = say.split(' ').map(w => {
    const a = t,
      d = 0.08 + w.length * 0.045;
    t += d + (/[.,]$/.test(w) ? 0.3 : 0.06);
    return [w, +a.toFixed(3), +(a + d).toFixed(3)];
  });
  return { words, dur: +(t + 0.7).toFixed(3) };
}
const SAY = 'Ice is just *solid water*, and yet it floats. Frozen water takes up more room than the liquid it came from.';
const SAY2 = 'Look at it from far away, and it is a cube. Come closer, and the cube is full of tiny gaps. The gaps are where the lightness lives.';

/** An engine with scenes of these says (narration timings in the manifest), and the video built from `scenes`. */
function engine(says, scenes, style = 'flat') {
  let start = 0;
  const N = says.map(s => {
    const x = timed(s);
    const out = { duration: x.dur, words: x.words.map(([w, a, b]) => [w, +(start + a).toFixed(3), +(start + b).toFixed(3)]) };
    start += x.dur;
    return out;
  });
  const meta = { scenes: says.length, sceneDurations: N.map(x => x.duration), narration: { scenes: N } };
  const R = load({ meta, files: ['styles/_kit.js', `styles/${style}.js`] });
  const v = R.video({ scenes: scenes.map((sc, i) => Object.assign({ bg: 'day', title: 'x', say: says[i], block: { type: 'figure', object: 'ice', at: 0 } }, sc)) });
  return { R, v, problems: R.validate(v) };
}

test('autoPunches: starred words first, a gap between punches, a window inside the scene, held to the phrase end', () => {
  const R = load(),
    E = R.edit;
  const x = timed(SAY),
    words = E.starred(x.words.map(([w, t0, t1]) => ({ w, t0, t1 })));
  assert.equal(words.filter(w => w.em).map(w => w.w.replace(/\*/g, '')).join(' '), 'solid water,', 'the starred words are read');
  const P = E.autoPunches(words, x.dur, { zoom: 1.2, gap: 2, hold: 'phrase' });
  assert.ok(P.length >= 1 && P.length <= Math.floor(x.dur / E.PUNCH.per), `${P.length} punches in ${x.dur} s`);
  assert.equal(words[P[0].k].w, '*solid', 'the first punch is the starred word');
  for (let n = 1; n < P.length; n++) assert.ok(P[n].t - P[n - 1].t >= 2 - 1e-9, 'punches at least `gap` apart');
  for (const q of P) {
    assert.ok(q.t >= E.PUNCH.start && q.t <= x.dur - E.PUNCH.tail, `inside the window: ${q.t}`);
    assert.ok(q.end - q.t >= E.PUNCH.holdMin - 1e-9 && q.end - q.t <= E.PUNCH.holdMax + 1e-9, `held ${q.end - q.t} s`);
    assert.ok(Math.abs(q.t - (words[q.k].t0 - E.PUNCH.lead)) < 1e-6, 'a punch leads its word by a frame');
  }
  // the phrase of 'solid water,' ends at the comma: the hold reaches it (+ a breath), not the sentence's end
  const end = words.find(w => /^water/.test(w.w));
  assert.ok(P[0].end >= end.t1 && P[0].end <= end.t1 + 0.3, `the punch holds to its phrase end: ${P[0].end} vs ${end.t1}`);
  // stressed words come next; with nothing starred and nothing stressed, long content words
  const plain = x.words.map(([w, t0, t1]) => ({ w: w.replace(/\*/g, ''), t0, t1 })),
    st = plain.map((w, k) => Object.assign({}, w, { stress: k === 9 }));
  assert.equal(E.autoPunches(st, x.dur, { zoom: 1.2, gap: 2, hold: 'phrase' })[0].k, 9, 'a stressed word wins over a long one');
  const long = E.autoPunches(plain, x.dur, { zoom: 1.2, gap: 2, hold: 'phrase' });
  assert.ok(long.every(q => plain[q.k].w.replace(/[^a-z]/gi, '').length >= 6), `long words: ${long.map(q => plain[q.k].w)}`);
  // pure: the same words, the same punches
  assert.deepEqual(load.plain(E.autoPunches(words, x.dur, { zoom: 1.2, gap: 2, hold: 'phrase' })), load.plain(P));
});

test('autoCuts: on the phrases, just before a word, no sliver of a shot, long shots split; no words → equal shots', () => {
  const R = load(),
    E = R.edit,
    x = timed(SAY2),
    words = E.starred(x.words.map(([w, t0, t1]) => ({ w, t0, t1 })));
  const C = E.autoCuts(words, x.dur, { min: 1.5, max: 4.5 });
  assert.ok(C.length >= 2, `${C.length} cuts`);
  const bounds = [0].concat(C, [x.dur]);
  for (let k = 1; k < bounds.length; k++) assert.ok(bounds[k] - bounds[k - 1] >= 1.5 * 0.8 - 1e-9, `a shot of ${(bounds[k] - bounds[k - 1]).toFixed(2)} s`);
  for (const c of C) {
    const w = words.find(w => w.t0 >= c - 1e-9);
    assert.ok(w && w.t0 - c <= 0.1 + 1e-9, `the cut at ${c} comes just before a word`);
  }
  const eq = E.autoCuts([], 9, { min: 1.5, max: 4.5 });
  assert.equal(eq.length, 2, `no words: three shots of 3 s: ${eq}`);
  assert.deepEqual(load.plain(E.autoCuts(words, x.dur, { min: 1.5, max: 4.5 })), load.plain(C), 'pure');
});

test('the plan: inserts first, angles alternate, a cut ends a punch, every cut once', () => {
  const { R, problems } = engine([SAY], [{ punch: 'auto', coverage: ['wide', 'close'], insert: { at: '@frozen', dur: 1.2, object: 'snowflake', label: 'open lattice' } }]);
  assert.deepEqual(load.plain(problems), []);
  const P = R.edit.plan(0);
  assert.equal(P.inserts.length, 1);
  const ins = P.inserts[0];
  assert.equal(ins.block.type, 'figure');
  assert.equal(ins.block.land, ins.from, 'the insert has landed on its cut');
  assert.ok(P.shots.length >= 2);
  P.shots.forEach((s, k) => assert.equal(s.angle, k % 2, 'the angles take turns'));
  for (const s of P.shots) assert.ok(s.to - s.from >= 0.4 - 1e-9, `no sliver: ${s.from}–${s.to}`);
  for (const q of P.punches) {
    assert.ok(!(q.t > ins.from - 1e-9 && q.t < ins.to), 'no punch inside the cutaway');
    for (const s of P.shots.slice(1)) assert.ok(!(s.from > q.t + 1e-9 && s.from < q.end - 1e-9), 'an angle cut ends the punch');
  }
  for (let k = 1; k < P.cuts.length; k++) assert.ok(P.cuts[k].t > P.cuts[k - 1].t, 'one cut per instant, in order');
  // at(): what the edit is at each instant, and a new id at every cut
  const a = R.edit.at(0, ins.from + 0.1);
  assert.equal(a.insert, 0);
  const ids = P.cuts.map(c => R.edit.at(0, c.t + 1e-4).id);
  assert.deepEqual(ids, ids.map((_, k) => k + 2), 'every cut gives a new jump id');
  assert.match(R.edit.describe(0), /coverage wide .* · close .*insert snowflake/);
  assert.equal(R.edit.plan(1), null, 'no scene 2: no plan');
});

test('the 2D camera: a punch is a zoom about the figure, and there is no camera modifier without the keys', () => {
  const { R } = engine([SAY], [{ punch: ['@floats'] }]);
  const P = R.edit.plan(0);
  assert.equal(P.punches.length, 1);
  assert.equal(P.punches[0].word, 'floats');
  assert.equal(P.punches[0].zoom, 1.2);
  const st = { x: 540, y: 960, zoom: 1, rot: 0 },
    O = [620, 880];
  const z = Object.assign({}, st);
  R.edit.zoomAbout(z, 1.25, O);
  assert.equal(z.zoom, 1.25);
  assert.ok(Math.abs(O[0] - (O[0] - z.x) * 1.25 - 540) < 1e-9 && Math.abs(O[1] - (O[1] - z.y) * 1.25 - 960) < 1e-9, 'O stays where it was on the frame');
  // a video without the keys: no plan, nothing registered
  const plain = engine([SAY], [{}]);
  assert.equal(plain.R.edit.plan(0), null);
  assert.equal(plain.R.edit.uses(plain.v.scenes[0]), false);
});

test('bad specs: one build line each, with a did-you-mean', () => {
  const { problems } = engine(
    [SAY, SAY2],
    [
      { punch: 'atuo', coverage: { angles: ['wide', 'clse'], cot: 2 } },
      { insert: { at: 0.1, objekt: 'snowflake' }, coverage: ['front', '3/4'] },
    ],
  );
  const all = problems.join('\n');
  assert.match(all, /scene 1 punch: .*'auto'/, all);
  assert.match(all, /did you mean 'cut'/, all);
  assert.match(all, /did you mean 'close'/, all);
  assert.match(all, /did you mean 'object'/, all);
  assert.match(all, /scene 2 coverage.*turns a 3D camera/, all);
  // an insert past the scene's end, a punch inside a cutaway, a block that cannot be an insert
  const late = engine([SAY], [{ insert: { at: '@from', dur: 3, object: 'snowflake' } }]).problems.join('\n');
  assert.match(late, /past the scene's end/, late);
  const inside = engine([SAY], [{ insert: { at: '@frozen', dur: 1.5, object: 'snowflake' }, punch: ['@water#2'] }]).problems.join('\n');
  assert.match(inside, /falls inside a cutaway/, inside);
  const kin = engine([SAY], [{ insert: { at: '@frozen', block: { type: 'kinetic' } } }]).problems.join('\n');
  assert.match(kin, /kinetic/, kin);
  const shot = engine([SAY], [{ insert: { at: '@frozen', shot: 'penguin on snow' } }]).problems.join('\n');
  assert.match(shot, /realistic/, shot);
});
