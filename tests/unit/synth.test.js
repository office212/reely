/**
 * synth.test.js — modules/synth.js: Reel.synth is pure DSP, so every claim is checked on the samples themselves: the same
 * spec gives the same bytes; the Shepard loop closes (the sample after the last is the first); loop() repeats bit for bit;
 * cut() lands on zero crossings; the biquad attenuates what it should; normalize, gain, fade, mix and seamless do what they
 * say; and every bad spec is one line that says what to write. Run with `reely selftest synth`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const R = load(),
  Y = R.synth;
const bytes = b => Buffer.concat(b.channels.map(c => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
const rms = (x, a = 0, b = x.length) => {
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, b - a));
};
const peak = x => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const sine = (f, dur, sr = 48000, phase = 0) => {
  const x = new Float32Array(Math.round(dur * sr));
  for (let i = 0; i < x.length; i++) x[i] = Math.sin(phase + (2 * Math.PI * f * i) / sr);
  return { sr, channels: [x] };
};
const dbOf = v => 20 * Math.log10(v);

test('every generator is deterministic: the same spec gives the same bytes, a new seed new noise', () => {
  for (const spec of [
    { type: 'additive', f: 330, dur: 0.5, partials: [1, 0.4, { ratio: 2.76, amp: 0.3, decay: 0.2 }] },
    { type: 'noise', color: 'pink', dur: 0.5, filter: { type: 'bandpass', f: [[0, 300], [0.5, 3000]], q: 2 }, channels: 2 },
    { type: 'sub', f: 41, dur: 0.6, pulse: { rate: 4, depth: 0.8 } },
    { type: 'swell', f: 98, dur: 0.7 },
    { type: 'shepard', dur: 0.8, partials: 6, base: 30 },
  ]) {
    const a = Y.make(spec),
      b = Y.make(spec);
    assert.ok(bytes(a).equals(bytes(b)), `${spec.type}: two makes are byte-identical`);
    assert.ok(peak(a.channels[0]) > 0.05, `${spec.type} makes sound`);
    assert.ok(a.channels.every(c => c.every(Number.isFinite)), `${spec.type}: finite samples`);
  }
  assert.ok(!bytes(Y.noise({ dur: 0.1, seed: 1 })).equals(bytes(Y.noise({ dur: 0.1, seed: 2 }))), 'another seed, other noise');
  const st = Y.noise({ dur: 0.2, channels: 2 });
  assert.ok(Math.abs(rms(st.channels[0]) - rms(st.channels[1])) < 0.05 && !bytes({ channels: [st.channels[0]] }).equals(bytes({ channels: [st.channels[1]] })), 'stereo noise: two decorrelated channels of one level');
});

test('the Shepard loop closes: the sample after the last one is the first one again, for any base, length and direction', () => {
  for (const o of [
    { dur: 8 },
    { dur: 7.3, direction: 'down', partials: 8, base: 27.5 },
    { dur: 3.1, octaves: 2, base: 17 },
    { dur: 1.37, partials: 6, base: 40, seed: 9 },
  ]) {
    const b = Y.shepard(Object.assign({ tail: 1 }, o)),
      x = b.channels[0],
      n = x.length - 1;
    assert.equal(n, Math.round(o.dur * 48000), 'the loop is dur × sr samples (the tail is one more)');
    const closure = Math.abs(x[n] - x[0]);
    assert.ok(closure < 1e-5, `${JSON.stringify(o)}: closure ${closure} (SKILL.md asks ≤ 1e-4 of full scale)`);
    // the wrap is a step like any other: no larger than the largest step within 50 ms of it
    let local = 0;
    for (let i = n - 2400; i < n - 1; i++) local = Math.max(local, Math.abs(x[i + 1] - x[i]));
    for (let i = 0; i < 2400; i++) local = Math.max(local, Math.abs(x[i + 1] - x[i]));
    assert.ok(Math.abs(x[0] - x[n - 1]) <= local, 'the wrap step is no click');
    assert.ok(peak(x) > 0.3 && peak(x) < 0.75, `gain 0.5 is about the peak: ${peak(x)}`);
  }
  const open = Y.shepard({ dur: 7.3, tail: 1, loop: false }).channels[0];
  assert.ok(Math.abs(open[open.length - 1] - open[0]) > 1e-3, 'loop: false does not close (the test can tell)');
});

test('the Shepard tone rises: the energy moves up an octave over its length, then is where it started', () => {
  const sr = 8000,
    b = Y.shepard({ dur: 4, partials: 6, base: 30, sr }),
    x = b.channels[0],
    // energy of a band around f in a 0.25 s window at t (Goertzel)
    band = (t, f) => {
      const i0 = Math.round(t * sr),
        n = Math.round(0.25 * sr),
        w = (2 * Math.PI * f) / sr;
      let s1 = 0,
        s2 = 0;
      for (let i = 0; i < n; i++) {
        const s0 = x[i0 + i] + 2 * Math.cos(w) * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      return s1 * s1 + s2 * s2 - 2 * Math.cos(w) * s1 * s2;
    };
  // at t = 0 a voice sits at 240 Hz (30 · 2^3); halfway (half an octave up) none does: 240 · √2 ≈ 339 Hz holds one instead
  assert.ok(band(0, 240) > 20 * band(0, 339), 'at the start 240 Hz sounds, 339 Hz does not');
  assert.ok(band(1.875, 339) > 20 * band(1.875, 240), 'halfway it has risen half an octave');
});

test('loop(buffer, n) repeats it bit for bit; cut() finds rising zero crossings', () => {
  const b = Y.noise({ dur: 0.3, color: 'brown', channels: 2 }),
    l = Y.loop(b, 5),
    n = b.channels[0].length;
  assert.equal(l.channels[0].length, 5 * n);
  for (let k = 0; k < 5; k++) for (let c = 0; c < 2; c++) assert.ok(Buffer.from(l.channels[c].slice(k * n, (k + 1) * n).buffer).equals(Buffer.from(b.channels[c].slice().buffer)), `repeat ${k} of channel ${c} is the same bytes`);
  const s = sine(220, 1, 48000, 0.7),
    c = Y.cut(s, 0.1003, 0.5021, { zeroCross: true }),
    x = s.channels[0],
    i0 = Math.round(c.from * 48000),
    i1 = Math.round(c.to * 48000);
  assert.ok(x[i0 - 1] < 0 && x[i0] >= 0, 'the head is on a rising zero crossing');
  assert.ok(x[i1 - 1] < 0 && x[i1] >= 0, 'so is the end: the cut loops without a step');
  assert.ok(Math.abs(c.from - 0.1003) < 0.005 && Math.abs(c.to - 0.5021) < 0.005, 'within half a period of the asked time');
  const looped = Y.loop(c, 3).channels[0],
    m = c.channels[0].length,
    step = Math.abs(looped[m] - looped[m - 1]);
  // the sample before the end is just under zero and the head just over it: at most two of the sine's steepest steps (0.029)
  assert.ok(step < 0.058, `the junction of a zero-crossing loop is as smooth as the sine (${step})`);
  const plain = Y.cut(s, 0.1, 0.2);
  assert.equal(plain.channels[0].length, 4800, 'without zeroCross: exactly the samples asked for');
  assert.throws(() => Y.cut(s, 0.5, 0.2), /t1 > t0/);
});

test('filter: a biquad that attenuates what it should (and sweeps)', () => {
  const lo = sine(100, 1),
    hi = sine(5000, 1),
    lp = o => Y.filter(o, { type: 'lowpass', f: 500 }),
    hp = o => Y.filter(o, { type: 'highpass', f: 500 }),
    tailRms = b => rms(b.channels[0], 24000);
  assert.ok(Math.abs(dbOf(tailRms(lp(lo)) / tailRms(lo))) < 1, 'low-pass: 100 Hz passes');
  assert.ok(dbOf(tailRms(lp(hi)) / tailRms(hi)) < -40, 'low-pass: 5 kHz drops by 40 dB and more (12 dB per octave × 3.3 octaves)');
  assert.ok(Math.abs(dbOf(tailRms(hp(hi)) / tailRms(hi))) < 1, 'high-pass: 5 kHz passes');
  assert.ok(dbOf(tailRms(hp(lo)) / tailRms(lo)) < -25, 'high-pass: 100 Hz drops');
  const sweep = Y.filter(hi, { type: 'lowpass', f: [[0, 200], [1, 20000]] }).channels[0];
  assert.ok(rms(sweep, 40000, 48000) > 10 * rms(sweep, 2000, 10000), 'a sweep opens: 5 kHz arrives as the cut-off passes it');
  assert.throws(() => Y.filter(lo, { type: 'lowpas' }), /type "lowpas" — use one of lowpass/);
});

test('normalize, gain, fade, mix, seamless', () => {
  const s = Y.gain(sine(440, 0.5), 0.3);
  assert.ok(Math.abs(peak(Y.normalize(s).channels[0]) - Math.pow(10, -1 / 20)) < 1e-6, 'normalize: −1 dBFS peak by default');
  assert.ok(Math.abs(dbOf(rms(Y.normalize(s, { rms: -18 }).channels[0])) + 18) < 0.01, 'normalize to an RMS level');
  assert.ok(Math.abs(peak(Y.gain(s, { db: -6 }).channels[0]) / peak(s.channels[0]) - Math.pow(10, -6 / 20)) < 1e-6, 'gain by decibels');
  assert.equal(peak(s.channels[0]) > 0.29, true, 'nothing is changed in place');
  const f = Y.fade(s, { in: 0.1, out: 0.1 }).channels[0];
  assert.equal(f[0], 0);
  assert.ok(Math.abs(f[f.length - 1]) < 1e-3 && rms(f, 0, 480) < rms(f, 12000, 12480) / 5, 'fades start and end at silence');
  const m = Y.mix(sine(100, 0.2), { buffer: Y.gain(sine(100, 0.2), -1), at: 0.1 });
  assert.equal(m.channels[0].length, Math.round(0.3 * 48000), 'as long as the longest item');
  assert.ok(peak(m.channels[0].slice(4800, 9600)) < 1e-6, 'where the inverted copy overlaps, they cancel');
  assert.throws(() => Y.mix(sine(100, 0.1), sine(100, 0.1, 44100)), /same sample rate/);
  const nz = Y.noise({ dur: 1, color: 'pink' }),
    sl = Y.seamless(nz, 0.05),
    two = Y.loop(sl, 2).channels[0],
    n = sl.channels[0].length;
  assert.equal(n, 48000 - 2400, 'seamless drops the crossfaded tail');
  let local = 0;
  for (let i = n - 2400; i < n + 2400; i++) if (i !== n - 1) local = Math.max(local, Math.abs(two[i + 1] - two[i]));
  assert.ok(Math.abs(two[n] - two[n - 1]) <= local, 'its junction is a step like its neighbours');
});

test('sub pulses, swell rises, additive drops what it cannot hold', () => {
  const p = Y.sub({ f: 50, dur: 1, pulse: 2 }).channels[0];
  assert.ok(rms(p, 0, 2400) > 2 * rms(p, 19000, 23000), 'a pulse: loud on the beat, low before the next');
  const w = Y.swell({ dur: 1 }).channels[0];
  assert.ok(rms(w, 36000, 44000) > 4 * rms(w, 4000, 12000), 'a swell grows');
  assert.ok(Math.abs(w[w.length - 1]) < 1e-3, 'and ends at silence');
  const a = Y.additive({ f: 1000, partials: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], dur: 0.2 });
  assert.ok(peak(a.channels[0]) > 0.2, 'the partial over Nyquist (25 kHz) is left out, the fundamental plays');
});

test('check(): one line per problem, naming the option and what to write', () => {
  assert.deepEqual(load.plain(Y.check({ type: 'shepard', partials: 10, base: 20 })), []);
  assert.deepEqual(load.plain(Y.check({ type: 'noize' })), ["synth.type: no synth \"noize\" — did you mean 'noise'? (use one of additive noise sub swell shepard step rustle roomtone tone fm pluck modal granular sweep)"]);
  assert.deepEqual(load.plain(Y.check({ type: 'noise', colour: 'pink', dur: -1 }, 'sound.beds[0].synth')), [
    "sound.beds[0].synth: noise has no option 'colour' — did you mean 'color'? (it takes dur, sr, channels, gain, seed, color, filter, env)",
    'sound.beds[0].synth.dur: a positive number — got -1',
  ]);
  assert.match(Y.check({ type: 'shepard', base: 40 })[0], /top partial reaches 40960 Hz.*base 23 or less for 10 partials/);
  assert.match(Y.check({ type: 'noise', filter: { f: 'high' } })[0], /filter\.f: a frequency in Hz \(800\) or a sweep/);
  assert.match(Y.check({ type: 'sub', pulse: 'fast' })[0], /pulse: a rate in Hz/);
  assert.match(Y.check(null)[0], /a synth is an object/);
  assert.throws(() => Y.make({ type: 'saw' }), /no synth "saw"/);
});
