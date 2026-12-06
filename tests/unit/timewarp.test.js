/**
 * timewarp.test.js — the clock map of modules/timewarp.js and its audio side, pure: keys (freeze, ramp, reverse), the
 * stutter, the rewind, the loop's closure, the build's one-line refusals; then synthetic tones read through the warp — a
 * tape-stop whose pitch falls, no sample jump at a stutter's repeats, a map that keeps the clock reads the source back
 * exactly. Run with `reely selftest timewarp`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const META = { scenes: 3, sceneDuration: 4 };
const scenes = (o = {}) => [Object.assign({ bg: 'day' }, o[0]), Object.assign({ bg: 'day' }, o[1]), Object.assign({ bg: 'day' }, o[2])];
function envOf(R, extra) {
  return Object.assign({ timeAt: R.timeAt, timeOf: R.timeOf, STARTS: R.SCENE_STARTS, DURS: R.SCENE_DURS, DURATION: R.DURATION, SCENES: R.SCENES, loop: false, grid: { beat: 0.5, bar: 2 } }, extra);
}
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} — expected ${b} ± ${tol}`);

test('keys: a freeze holds, a ramp slows, a reverse runs back; outside the keys the world runs at the clock', () => {
  const R = load({ meta: META }),
    T = R.timewarp,
    m = T.compile({ scenes: scenes(), time: [[2, 2], [3, 2], [4, 4, 'linear'], [5, 5], [7, 5.8], [8, 8], [9, 9], [9.5, 8]] }, envOf(R));
  const w = c => T.worldAt(m, c);
  assert.equal(w(1.3), 1.3, 'before the first key: the clock itself');
  assert.equal(w(2.5), 2, 'freeze');
  near(w(3.5), 3, 1e-12, 'catch-up at 2×');
  near(w(6), 5.4, 1e-12, 'ramp: 0.4×');
  near(w(9.25), 8.5, 1e-12, 'reverse at 2×');
  assert.equal(w(10), 8.5, 'after the last key: the clock at the offset it leaves (−1.5 s)');
  assert.deepEqual(load.plain(T.holdsOf(m)), [[2, 3]], 'the freeze is the one hold');
  // every segment between two keys is monotonic in the direction its keys say
  for (let k = 1; k < m.keys.length; k++) {
    const a = m.keys[k - 1],
      b = m.keys[k],
      dir = Math.sign(b.w - a.w);
    let prev = w(a.c);
    for (let c = a.c + 0.01; c <= b.c; c += 0.01) {
      const v = w(c);
      assert.ok(dir === 0 ? v === prev : dir * (v - prev) >= -1e-12, `segment ${k} is monotonic at ${c}`);
      prev = v;
    }
  }
  assert.equal(m.identity, false);
});

test('a freeze that runs over a cut is named (a warning: the picture holds the scene before while the clock is in the next)', () => {
  const R = load({ meta: META }),
    T = R.timewarp,
    over = T.compile({ scenes: scenes(), time: [[3.5, 3.5], [4.5, 3.5], [5.5, 5.5]] }, envOf(R)),
    inside = T.compile({ scenes: scenes(), time: [[2, 2], [3, 2], [4, 4]] }, envOf(R));
  const lines = T.crossings(over, envOf(R));
  assert.equal(lines.length, 1, 'one freeze over one cut');
  assert.match(lines[0], /runs 0\.50 s over the cut into scene 2 \(at 4\.00 s\)/);
  assert.match(lines[0], /a key at '2:0'/);
  assert.deepEqual(load.plain(T.crossings(inside, envOf(R))), [], 'a freeze that ends by the cut says nothing');
});

test('a map that keeps the clock is the clock, bit for bit, and no warp', () => {
  const R = load({ meta: META }),
    T = R.timewarp,
    m = T.compile({ scenes: scenes(), time: [[0, 0], [5, 5], [12, 12]] }, envOf(R));
  assert.equal(m.identity, true);
  for (let k = 0; k <= 288; k++) assert.equal(T.worldAt(m, k / 24), k / 24);
});

test('a stutter repeats its grain and runs on in step; a rewind runs back fast, replays and rejoins at the cut', () => {
  const R = load({ meta: META }),
    T = R.timewarp,
    m = T.compile({ scenes: scenes({ 1: { rewind: { at: 2, back: 1, dur: 0.5 } } }), time: [{ stutter: { at: 1, len: 'beat', repeats: 3 } }] }, envOf(R));
  const w = c => T.worldAt(m, c);
  near(w(1.2), 1.2, 1e-12, 'first grain');
  near(w(1.7), 1.2, 1e-12, 'second grain repeats it');
  near(w(2.2), 1.2, 1e-12, 'third');
  near(w(2.6), 2.6, 1e-12, 'in step after the stutter');
  // the rewind: scene 2 starts at 4 s, at 2 s into it → 6 s; back 1 s in 0.5 s, then the replay, back on the clock at 8 s
  assert.equal(w(6), 6);
  near(w(6.5), 5, 1e-12, 'the tape is back 1 s');
  near(w(6.25), 5.5, 1e-12, 'halfway (ioSine is symmetric)');
  near(w(7.5), 6, 1e-12, 'replaying 1.5 s late');
  assert.equal(w(8), 8, 'the cut puts the world back on the clock');
  assert.deepEqual(load.plain(T.jumpsOf(m)), [1.5, 2, 2.5, 8]);
  assert.deepEqual(load.plain(T.holdsOf(m)), []);
});

test('in a loop the map must close; a closed one wraps', () => {
  const R = load({ meta: Object.assign({ loop: 'on' }, META) }),
    T = R.timewarp;
  assert.throws(
    () => T.compile({ scenes: scenes(), time: [[2, 2], [3, 2]] }, envOf(R, { loop: true })),
    /^Error: time: a \/\/@loop on video's world must close over the loop — after its last key the world runs 1\.000 s behind .* \(e\.g\. \['@end', '@end'\]\)$/,
  );
  const m = T.compile({ scenes: scenes(), time: [[2, 2], [3, 2], [6, 6, 'outQuad']] }, envOf(R, { loop: true }));
  assert.equal(T.worldAt(m, 0), 0);
  assert.equal(T.worldAt(m, 11.5), 11.5, 'the end runs into the start at the same offset');
});

test('the build refuses what it cannot read, one line each, with what to write', () => {
  const R = load({ meta: META }),
    v = (time, sc) => ({ titles: ['', '', ''], scenes: scenes(sc), time }),
    problems = x => load.plain(R.validate(x)).filter(p => /time|rewind/.test(p));
  assert.deepEqual(problems(v([[1, 1], [3, 1]])), [], 'a freeze builds');
  assert.match(problems(v('slow'))[0], /^time: a list of keys \[\[clock time, world time, ease\], …\]/);
  assert.match(problems(v([[3, 3], [2, 1]]))[0], /^time\[1\]: the clock time 2 \(2\.000 s\) does not come after the key above it \(3\.000 s\) — clock times only go forward/);
  assert.match(problems(v([[1, 1], [2, 1, 'wobble']]))[0], /^time\[1\]: no ease "wobble" — use one of Reel\.ease/);
  assert.match(problems(v([[1, 40]]))[0], /^time\[0\]: the world time 40 is 40\.000 s, outside the video \(0–12 s\)/);
  assert.match(problems(v([{ stutter: { at: 11, len: 0.5, repeats: 4 } }]))[0], /^time\[0\]\.stutter runs to 13\.000 s, past the video's end/);
  assert.match(problems(v([{ stutter: { at: 1, len: 0.01 } }]))[0], /shorter than a grain can be/);
  assert.match(problems(v([{ stutter: { at: 1, len: 0.5, repeats: 1 } }]))[0], /repeats: how many times the grain plays, a whole number from 2 to 64/);
  assert.match(problems(v([{ stutter: { at: 1, len: 0.5 }, extra: 1 }]))[0], /a stutter item is \{ stutter: \{ at, len, repeats \} \}/);
  assert.match(problems(v(undefined, { 0: { rewind: { at: 1, back: 2 } } }))[0], /^scene 1: rewind\.back: 2 s reaches before the scene's start \(the rewind starts 1\.00 s into it\) — at most 1/);
  assert.match(problems(v(undefined, { 0: { rewind: { at: 3.8, back: 1 } } }))[0], /^scene 1: rewind: it starts 3\.80 s into the scene and takes 0\.6 s, past the scene's end/);
  assert.match(problems(v(undefined, { 0: { rewind: { at: 2, back: 1, speed: 2 } } }))[0], /^scene 1: rewind has no key "speed" — write \{ at, back, dur, ease \}/);
  assert.match(
    problems(v([{ stutter: { at: 5.5, len: 0.5, repeats: 2 } }], { 1: { rewind: { at: 2, back: 1 } } }))[0],
    /^scene 2: rewind \(from 6\.000 s\) overlaps time\[0\]\.stutter \(5\.500–6\.500 s\) — one stutter or rewind at a time/,
  );
  assert.deepEqual(load.plain(R.validate({ titles: ['', '', ''], scenes: scenes(), rewind: 1 })).filter(p => /rewind/.test(p)), [], 'the video-level rewind (the judged moment) is built: a time in the video is legal');
  assert.match(load.plain(R.validate({ titles: ['', '', ''], scenes: scenes(), rewind: 99 })).filter(p => /rewind/.test(p))[0], /^rewind: 99 is 99\.00 s, outside the video/);
});

test('a narrated video must bring the world back to the clock before the end', () => {
  const R = load({ meta: META }),
    T = R.timewarp;
  assert.throws(
    () => T.compile({ scenes: scenes(), time: [[2, 2], [3, 2]] }, envOf(R, { narrated: true })),
    /^Error: time: after its last key \(3\.000 s\) the world runs 1\.000 s behind the clock to the end — every picture after it is late against its narration: end with a key that brings the world back \(e\.g\. \['2:0', '2:0', 'outExpo'\]\)/,
  );
  assert.doesNotThrow(() => T.compile({ scenes: scenes(), time: [[2, 2], [3, 2], [4, 4]] }, envOf(R, { narrated: true })));
  assert.doesNotThrow(() => T.compile({ scenes: scenes(), time: [[11, 11], [12, 11]] }, envOf(R, { narrated: true })), 'a hold to the very end');
});

// ── the audio side, on synthetic tones ──
const SR = 8000;
function tone(f, seconds) {
  const x = new Float32Array(Math.round(seconds * SR));
  for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * f * i) / SR);
  return x;
}
/** Zero-crossing frequency in windows of `win` seconds → [{ t, f }]. */
function pitchTrack(y, win) {
  const n = Math.round(win * SR),
    out = [];
  for (let a = 0; a + n <= y.length; a += n) {
    let z = 0;
    for (let i = a + 1; i < a + n; i++) if (y[i - 1] < 0 && y[i] >= 0) z++;
    out.push({ t: (a + n / 2) / SR, f: z / win });
  }
  return out;
}
const maxStep = (y, a = 0, b = y.length) => {
  let m = 0;
  for (let i = Math.max(1, a); i < b; i++) m = Math.max(m, Math.abs(y[i] - y[i - 1]));
  return m;
};

test('a tape-stop: the pitch falls over ~0.25 s and lands on the frozen instant, with no jump', () => {
  const R = load({ meta: META }),
    T = R.timewarp,
    m = T.compile({ scenes: scenes(), time: [[2, 2], [3, 2], [4, 3]] }, envOf(R)),
    n = 5 * SR,
    { pos, jumps } = T.positionsOf(m, SR, n);
  assert.deepEqual(load.plain(jumps), []);
  near(pos[1.5 * SR], 1.5, 1e-9, 'steady before: in step with the picture');
  near(pos[2.2 * SR], 2, 1e-9, 'the tape has stopped at the frozen instant');
  near(pos[2.5 * SR], 2, 1e-12, 'held');
  near(pos[4.5 * SR], 3.5, 1e-9, 'running in step again');
  for (let k = 1; k < n; k++) assert.ok(pos[k] - pos[k - 1] >= -1e-12, 'a freeze never runs backwards');
  const [y] = T.warpChannels([tone(440, 5)], SR, pos, jumps),
    track = pitchTrack(y, 0.03);
  const f = t => track.reduce((b, p) => (Math.abs(p.t - t) < Math.abs(b.t - t) ? p : b)).f;
  near(f(1.6), 440, 40, 'the tone before');
  assert.ok(f(1.93) < 400 && f(2.03) < f(1.93) && f(2.07) < 160, `the pitch falls through the stop: ${[1.93, 2.03, 2.07].map(f)}`);
  let e = 0;
  for (let k = 2.3 * SR; k < 2.8 * SR; k++) e = Math.max(e, Math.abs(y[k]));
  assert.ok(e < 1e-9, `a stopped tape is silent, not a held sample (a DC offset): peak ${e}`);
  // no click: no step larger than the tone's own steepest step
  const own = (2 * Math.PI * 440 * 0.5) / SR;
  assert.ok(maxStep(y) <= own * 1.05, `max step ${maxStep(y)} ≤ the tone's ${own}`);
});

test('a ramp is varispeed: 0.4× is 0.4 of the pitch; a reverse keeps it', () => {
  const R = load({ meta: META }),
    T = R.timewarp,
    m = T.compile({ scenes: scenes(), time: [[1, 1], [3.5, 2], [4, 4], [6, 6], [7, 5]] }, envOf(R)),
    n = 8 * SR,
    { pos, jumps } = T.positionsOf(m, SR, n),
    [y] = T.warpChannels([tone(500, 9)], SR, pos, jumps),
    track = pitchTrack(y, 0.1),
    f = t => track.find(p => Math.abs(p.t - t) < 0.051).f;
  near(f(2.25), 200, 15, '0.4× of 500 Hz');
  near(f(6.55), 500, 25, 'backwards at the same speed: the same pitch');
});

test('a stutter: grains looped at zero crossings, no click, the right length', () => {
  const R = load({ meta: META }),
    T = R.timewarp,
    m = T.compile({ scenes: scenes(), time: [{ stutter: { at: 1, len: 0.2, repeats: 4 } }] }, envOf(R)),
    n = 3 * SR,
    { pos, jumps } = T.positionsOf(m, SR, n);
  assert.deepEqual(load.plain(jumps), [1.2, 1.4, 1.6, 1.8].map(t => Math.round(t * SR)));
  for (const f of [440, 97.3]) {
    const [y] = T.warpChannels([tone(f, 3)], SR, pos, jumps),
      own = (2 * Math.PI * f * 0.5) / SR;
    assert.ok(maxStep(y) <= own * 1.5, `${f} Hz: max step ${maxStep(y).toFixed(4)} — the tone's own ${own.toFixed(4)}`);
  }
  // a hard cut at the same jumps (no crossfade, no zero crossing) does click: the test can see a click
  const raw = [tone(97.3, 3)].map(x => Float32Array.from(pos, p => x[Math.round(p * SR)] || 0))[0];
  assert.ok(maxStep(raw) > 3 * ((2 * Math.PI * 97.3 * 0.5) / SR), 'the unsmoothed cut would click');
});

test('a map that keeps the clock reads the source back exactly; a closed loop reads round its period', () => {
  const R = load({ meta: Object.assign({ loop: 'on' }, META) }),
    T = R.timewarp,
    src = tone(331, 12),
    id = T.compile({ scenes: scenes(), time: [[0, 0], [12, 12]] }, envOf(R, { loop: true })),
    a = T.positionsOf(id, SR, 12 * SR),
    [y] = T.warpChannels([src], SR, a.pos, a.jumps, { loop: true });
  for (let k = 0; k < y.length; k += 97) assert.ok(Math.abs(y[k] - src[k]) < 1e-6, `sample ${k}: ${y[k]} — ${src[k]}`);
  const m = T.compile({ scenes: scenes(), time: [[11, 11], [11.6, 11], [12, 12]] }, envOf(R, { loop: true })),
    b = T.positionsOf(m, SR, 12 * SR);
  near(b.pos[0.5 * SR], 0.5, 1e-9, 'past the speed change at the wrap, the head is on the clock');
  near(b.pos[0], b.pos[b.pos.length - 1] + (b.pos[1] - b.pos[0]) - 12, 1e-6, 'the positions run on across the wrap');
  const [z] = T.warpChannels([src], SR, b.pos, b.jumps, { loop: true });
  const local = Math.max(maxStep(z, z.length - 50), maxStep(z, 1, 50));
  assert.ok(Math.abs(z[z.length - 1] - z[0]) <= local * 1.05, `the wrap steps no more than its neighbours: ${z[z.length - 1]} → ${z[0]} (local max step ${local})`);
});

test('the rewind moment: a global time or { at, what }; checked at build time, read by reely judge', () => {
  const R = load({ meta: META }),
    T = R.timewarp,
    E = envOf(R);
  assert.deepEqual(load.plain(T.momentOf({ scenes: scenes(), rewind: '2:1.5' }, E)), { at: 5.5, spec: '2:1.5', what: null });
  assert.deepEqual(load.plain(T.momentOf({ scenes: scenes(), rewind: { at: 9, what: 'the stop' } }, E)), { at: 9, spec: 9, what: 'the stop' });
  assert.equal(T.momentOf({ scenes: scenes() }, E), null);
  assert.throws(() => T.momentOf({ scenes: scenes(), rewind: 40 }, E), /outside the video \(0–12\.00 s\)/);
  assert.throws(() => T.momentOf({ scenes: scenes(), rewind: { at: 3, when: 2 } }, E), /no key 'when'/);
  assert.throws(() => T.momentOf({ scenes: scenes(), rewind: [3] }, E), /a global time/);
  assert.deepEqual(load.plain(T.validate({ scenes: scenes(), rewind: 99 }, E)).length, 1, 'validate names the bad moment');
  assert.deepEqual(load.plain(T.validate({ scenes: scenes(), rewind: '3:0.5' }, E)), []);
});
