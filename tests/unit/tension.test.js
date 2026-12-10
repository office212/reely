// modules/tension.js: the curve (named arcs, points, a scene's own level, loops), its checks, the drivers' neutral point
// and the intensity hook in audio.js.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const load = require('./_load');

const META = { scenes: 4, sceneDuration: 3 };
const vid = (R, video) => R.video(Object.assign({ scenes: [{ bg: 'day' }, { bg: 'day' }, { bg: 'day' }, { bg: 'day' }] }, video));
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);

test('without a curve nothing is active and the value is 0.5', () => {
  const R = load({ meta: META });
  vid(R, {});
  assert.strictEqual(R.tension.active(), false);
  assert.strictEqual(R.tension.at(3), 0.5);
});

test('a named arc is its points over the video', () => {
  const R = load({ meta: META });
  vid(R, { tension: 'rise-break-release' });
  assert.strictEqual(R.tension.active(), true);
  near(R.tension.at(0), 0.25);
  near(R.tension.at(0.64 * 12), 1);
  near(R.tension.at(0.72 * 12), 0.3);
  near(R.tension.at(12), 0.15);
  assert.ok(R.tension.at(4) > 0.25 && R.tension.at(4) < 1);
  for (const name of Object.keys(R.tension.ARCS)) {
    vid(R, { tension: name });
    for (let t = 0; t <= 12; t += 0.25) assert.ok(R.tension.at(t) >= 0 && R.tension.at(t) <= 1, `${name} at ${t}`);
  }
});

test('points take global time specs and the ease into each point', () => {
  const R = load({ meta: META });
  vid(R, { tension: [['@start', 0], ['2:1.5', 1, 'linear'], ['@end', 0.5]] });
  near(R.tension.at(0), 0);
  near(R.tension.at(4.5), 1);
  near(R.tension.at(2.25), 0.5, 1e-9); // linear into the second point
  near(R.tension.at(12), 0.5);
  near(R.tension.at(-5), 0);
  near(R.tension.at(50), 0.5);
});

test("a scene's own level is a point in its middle; the video's points inside that scene give way", () => {
  const R = load({ meta: META });
  const v = vid(R, { tension: [[0, 0.2], [7.5, 0.9], [12, 0.2]] });
  v.scenes[2].tension = 0.1;
  const pts = R.tension.points();
  assert.deepStrictEqual(load.plain(pts.map(p => [p.t, p.v])), [[0, 0.2], [7.5, 0.1], [12, 0.2]]);
  const R2 = load({ meta: META });
  const v2 = vid(R2, {});
  v2.scenes[1].tension = 0.8;
  assert.strictEqual(R2.tension.active(), true);
  near(R2.tension.at(4.5), 0.8);
  near(R2.tension.at(0), 0.8);
});

test('a loop runs from the last point round to the first', () => {
  const R = load({ meta: Object.assign({ loop: 'on' }, META) });
  vid(R, { tension: [[3, 0], [9, 1, 'linear']] });
  near(R.tension.at(12), R.tension.at(0));
  near(R.tension.at(0), 0.5, 1e-9); // halfway from 1 at 9 s back round to 0 at 15 s (= 3 s)
});

test('the checks name the key, what was found and what to write', () => {
  const R = load({ meta: META });
  const lines = t => R.validate(Object.assign({ titles: ['', '', '', ''], scenes: [{ bg: 'day' }, { bg: 'day' }, { bg: 'day' }, { bg: 'day', tension: t.scene }] }, t.video ? { tension: t.video } : {})).join('\n');
  assert.strictEqual(lines({ video: 'slow-burn' }), '');
  assert.match(lines({ video: 'slowburn' }), /tension: no arc "slowburn" — did you mean 'slow-burn'\?/);
  assert.match(lines({ video: [[0, 2]] }), /tension\[0\]: the value is a number from 0 \(calm\) to 1/);
  assert.match(lines({ video: [[5, 0.2], [2, 0.5]] }), /tension\[1\]: 2 \(2\.000 s\) comes before the point above it/);
  assert.match(lines({ video: [[0, 0.2, 'bouncy']] }), /tension\[0\]: no ease "bouncy"/);
  assert.match(lines({ video: [['9:00', 0.2]] }), /tension\[0\]: .*9:00/);
  assert.match(lines({ video: [[40, 0.2]] }), /outside the video/);
  assert.match(lines({ video: 7 }), /tension: a named arc .* or points/);
  assert.match(lines({ scene: 'high' }), /scene 4: tension is this scene's level, a number from 0/);
});

test("the drivers are exactly neutral at 0.5 and never slow an entrance", () => {
  const R = load({ meta: META });
  const d = R.tension.drivers;
  assert.strictEqual(d.camEnergy(0.5), 1);
  assert.strictEqual(d.pace(0.5), 1);
  assert.strictEqual(d.popOf(0.5), 1);
  assert.strictEqual(d.cutOf(0.5), 1);
  for (let z = 0; z <= 1; z += 0.05) assert.ok(d.pace(z) <= 1);
  assert.ok(d.camEnergy(1) > d.camEnergy(0) && d.cutOf(1) < d.cutOf(0) && d.popOf(1) > d.popOf(0));
});

test('the score follows the curve: the arpeggio is denser and louder at the peak', () => {
  const plan = tension => {
    const box = load.context({ meta: { scenes: 4, sceneDuration: 5 }, files: ['styles/_kit.js', 'styles/flat.js'] });
    const R = box.Reel;
    R.video({ titles: ['', '', '', ''], scenes: [{ bg: 'day' }, { bg: 'day' }, { bg: 'day' }, { bg: 'day' }], tension });
    const beats = R.director.plan('t', null, { seed: 1, scenes: 4, sceneDuration: 5 });
    R.audio.init({ meta: { music: { mood: 'playful', tempo: '120' } }, style: R.styles.flat, video: R._video, beats, duration: 20, sceneDuration: 5, sceneStarts: R.SCENE_STARTS, words: [], seed: 1 });
    return load.plain(R.audio.session.events);
  };
  const early = ev => ev.filter(e => e.type === 'arp' && e.t < 10);
  const up = plan([[0, 0], [20, 1, 'linear']]),
    down = plan([[0, 1], [20, 0, 'linear']]);
  assert.ok(early(down).length > early(up).length, `arp notes in the first 10 s: ${early(up).length} rising from calm, ${early(down).length} falling from the peak`);
  const pad = up.filter(e => e.type === 'pad' && e.t < 5);
  assert.ok(pad.every((e, k) => !k || e.gain > pad[k - 1].gain), 'the pads of scene 1 grow with a rising curve (no step per scene)');
  // without a curve the score is what it always was (the director's per-scene intensity)
  const none = plan(undefined),
    again = plan(undefined);
  assert.deepStrictEqual(none, again);
  assert.notDeepStrictEqual(plan('steady'), plan([[0, 0], [20, 1]]));
});

test('the peak drives: neutral at 0.5 and under, more toward 1', () => {
  const R = load({ meta: META });
  const d = R.tension.drivers;
  for (let z = 0; z <= 0.5; z += 0.05) assert.strictEqual(d.lift(z), 0);
  near(d.lift(0.95), 1, 1e-12);
  assert.strictEqual(d.lift(1), 1);
  assert.strictEqual(d.density(0.5), 1);
  assert.strictEqual(d.density(1), 1);
  assert.ok(d.density(0) < 0.5 && d.density(0.25) < 1);
  assert.strictEqual(d.laneDb('music', 0.5), 0);
  assert.strictEqual(d.laneDb('fx', 0.5), 0);
  assert.ok(d.laneDb('music', 0) < 0 && d.laneDb('music', 1) > 0 && d.laneDb('fx', 0) < d.laneDb('music', 0));
  for (let z = 0; z <= 1; z += 0.05) assert.ok(d.laneDb('music', z) >= -5 && d.laneDb('fx', z) <= 3);
});

test('the peak: the world sways (and closes over a loop); nothing without a curve or in the calm', () => {
  const R = load({ meta: META });
  vid(R, {});
  assert.strictEqual(R.tension.lanes(), null);
  assert.strictEqual(R.tension.densityAt(3), 1);
  assert.deepStrictEqual(load.plain(R.tension.peak(3, 1)), { zoom: 1, dx: 0, dy: 0 });
  vid(R, { tension: [[0, 0], [6, 1, 'linear'], [12, 0, 'linear']] });
  assert.deepStrictEqual(load.plain(R.tension.peak(2, 0)), { zoom: 1, dx: 0, dy: 0 }); // z 0.33
  const p = R.tension.peak(6, 1);
  assert.ok(Math.abs(p.dx) + Math.abs(p.dy) > 0 && Math.abs(p.dx) <= R.tension.DRIVE.sway * R.W + 1e-9, JSON.stringify(load.plain(p)));
  assert.ok(R.tension.densityAt(1) < 1 && R.tension.densityAt(6) === 1);
  const L = R.tension.lanes();
  assert.strictEqual(L.music[0][0], 0);
  assert.ok(Math.abs(L.music[L.music.length - 1][0] - 12) < 1e-9);
  assert.ok(L.music[24][1] > 0 && L.music[0][1] < 0 && L.fx[0][1] < L.music[0][1]); // 6 s: the peak
  // a droste scene keeps still
  const v = vid(R, { tension: [[0, 1], [12, 1]] });
  v.scenes[2].droste = { frame: 'figure' };
  assert.deepStrictEqual(load.plain(R.tension.peak(7, 2)), { zoom: 1, dx: 0, dy: 0 });
  assert.notDeepStrictEqual(load.plain(R.tension.peak(7, 1)), { zoom: 1, dx: 0, dy: 0 });
  // a loop: the sway is whole cycles over the video
  const Rl = load({ meta: Object.assign({ loop: 'on' }, META) });
  vid(Rl, { tension: [[0, 1], [12, 1]] });
  const a = Rl.tension.peak(0, 0),
    b = Rl.tension.peak(12, 3);
  assert.ok(Math.abs(a.dx - b.dx) < 1e-6 && Math.abs(a.dy - b.dy) < 1e-6, `${a.dx},${a.dy} ≠ ${b.dx},${b.dy}`);
});
