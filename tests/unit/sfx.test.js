/**
 * sfx.test.js — the sound designer's building blocks in Reel.synth (tone, fm, pluck, modal, granular, sweep, contour,
 * plate, width, softclip, passby, varispeed) and the designed effects library, modules/sfx.js: every sound is the same
 * bytes every time, exactly as long as it says, under its peak, in tune when it is tuned; a repeat is another variation;
 * the palettes place the right sounds from a scene file and never double; and a video without a designed palette
 * composes exactly what it composed before the library existed. Run with `reely selftest sfx` (or `node --test
 * tests/unit/sfx.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path'),
  crypto = require('crypto'),
  load = require('./_load');

const ROOT = path.resolve(__dirname, '..', '..'),
  R = load(),
  Y = R.synth,
  L = R.sfx;
const sha = b => crypto.createHash('sha256').update(Buffer.concat(b.channels.map(c => Buffer.from(c.buffer, c.byteOffset, c.byteLength)))).digest('hex');
const peak = b => Math.max(...b.channels.map(c => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
const finite = b => b.channels.every(c => c.every(v => v === v && Math.abs(v) < 4));
/** the fundamental of channel 0 from t0 on, by autocorrelation between lo and hi Hz (parabolic between lags) */
function f0(b, lo, hi, t0 = 0.05, N = 8192) {
  const x = b.channels[0],
    s = Math.floor(t0 * b.sr),
    ac = l => {
      let a = 0;
      for (let i = 0; i < N; i++) a += x[s + i] * x[s + i + l];
      return a;
    };
  let best = -Infinity,
    bl = 0;
  for (let l = Math.floor(b.sr / hi); l <= Math.ceil(b.sr / lo); l++) {
    const a = ac(l);
    if (a > best) {
      best = a;
      bl = l;
    }
  }
  const y0 = ac(bl - 1),
    y1 = ac(bl),
    y2 = ac(bl + 1);
  return b.sr / (bl + (0.5 * (y0 - y2)) / (y0 - 2 * y1 + y2));
}
const cents = (f, want) => 1200 * Math.log2(f / want);
/** the strongest partial of channel 0 within ±180 cents of `want` (a windowed DFT scanned in 2-cent steps): for bells, whose partials are not harmonic */
function partial(b, want, t0 = 0.05, N = 32768) {
  const x = b.channels[0],
    s = Math.floor(t0 * b.sr),
    n = Math.min(N, x.length - s);
  let best = -1,
    bf = 0;
  for (let c = -180; c <= 180; c += 2) {
    const f = want * Math.pow(2, c / 1200),
      w = (2 * Math.PI * f) / b.sr;
    let re = 0,
      im = 0;
    for (let i = 0; i < n; i++) {
      const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
      re += h * x[s + i] * Math.cos(w * i);
      im += h * x[s + i] * Math.sin(w * i);
    }
    if (re * re + im * im > best) {
      best = re * re + im * im;
      bf = f;
    }
  }
  return bf;
}
/** the energy of channel 0 between lo and hi Hz as a share of all of it (a plain DFT on a decimated grid of bins) */
function share(b, lo, hi) {
  const x = b.channels[0],
    n = Math.min(x.length, 16384),
    bins = 256;
  let inside = 0,
    all = 0;
  for (let k = 1; k < bins; k++) {
    const f = (k / bins) * (b.sr / 2),
      w = (2 * Math.PI * f) / b.sr;
    let re = 0,
      im = 0;
    for (let i = 0; i < n; i++) {
      re += x[i] * Math.cos(w * i);
      im -= x[i] * Math.sin(w * i);
    }
    const p = re * re + im * im;
    all += p;
    if (f >= lo && f <= hi) inside += p;
  }
  return inside / all;
}

// ══════════════════════════ Reel.synth: the building blocks ═══════════════════
test('contour: linear, exponential, held and power segments', () => {
  const c = Y.contour([[0, 100], [1, 400, 'exp'], [2, 0, 'lin'], [3, 5, 'hold'], [4, 9, 2]]);
  assert.equal(c(-1), 100);
  assert.ok(Math.abs(c(0.5) - 200) < 1e-9, 'half way through an exponential segment is the geometric mean');
  assert.equal(c(1.5), 200);
  assert.equal(c(2.5), 0, 'a held segment keeps the old value until its point');
  assert.ok(Math.abs(c(3.0001) - 5) < 0.01);
  assert.ok(Math.abs(c(3.5) - 6) < 1e-9, 'a power segment: u² of the way');
  assert.equal(c(9), 9);
  assert.equal(Y.contour(3)(7), 3);
  assert.throws(() => Y.contour('up'), /contour: points/);
});

test('every generator is bit-exact, finite, of the length asked, and differs by seed where it is seeded', () => {
  const specs = {
    tone: { type: 'tone', f: 440, wave: 'square', dur: 0.2 },
    fm: { type: 'fm', f: 330, ratio: 1.4, index: [[0, 5], [0.3, 0.1, 'exp']], dur: 0.3 },
    pluck: { type: 'pluck', f: 220, dur: 0.4 },
    modal: { type: 'modal', f: 880, material: 'glass', dur: 0.4, spread: 10 },
    granular: { type: 'granular', dur: 0.3, density: 200, channels: 2 },
    sweep: { type: 'sweep', dur: 0.3, f: [[0, 300], [0.3, 5000, 'exp']], q: 4, channels: 2 },
  };
  for (const [name, spec] of Object.entries(specs)) {
    assert.deepEqual(load.plain(Y.check(spec)), [], `${name}: the spec is good`);
    const a = Y.make(spec),
      b = Y.make(spec);
    assert.equal(sha(a), sha(b), `${name}: the same bytes twice`);
    assert.equal(a.channels[0].length, Math.round(spec.dur * 48000), `${name}: its length`);
    assert.ok(finite(a) && peak(a) > 0.01, `${name}: finite and not silent`);
    if (name !== 'tone' && name !== 'fm') assert.notEqual(sha(a), sha(Y.make(Object.assign({ seed: 7 }, spec))), `${name}: another seed, another sound`);
  }
  assert.match(Y.check({ type: 'modal', material: 'cheese' })[0], /material: "cheese" — use one of glass wood metal ceramic/);
  assert.match(Y.check({ type: 'tone', wave: 'sin' })[0], /wave: "sin" — use one of sine triangle square saw pulse/);
  assert.match(Y.check({ type: 'pluk' })[0], /did you mean 'pluck'/);
});

test('tuning: a pluck, a modal bar, a tone and an fm carrier sound the frequency asked (within 3 cents)', () => {
  for (const f of [110, 220, 523.25, 987.77]) assert.ok(Math.abs(cents(f0(Y.pluck({ f, dur: 1 }), f * 0.7, f * 1.4), f)) < 3, `a string at ${f} Hz`);
  assert.ok(Math.abs(cents(f0(Y.pluck({ f: 440, dur: 1, bright: 0.1 }), 300, 600), 440)) < 3, 'a dull string is still in tune (the loss filter is tuned out)');
  assert.ok(Math.abs(cents(f0(Y.modal({ f: 440, modes: [[1, 1, 2]], dur: 0.6 }), 300, 600), 440)) < 3, 'a one-mode bar');
  assert.ok(Math.abs(cents(f0(Y.tone({ f: 330, wave: 'saw', dur: 0.5 }), 200, 500), 330)) < 3, 'a saw');
  assert.ok(Math.abs(cents(f0(Y.fm({ f: 262, ratio: 2, index: 1.5, dur: 0.5, env: false }), 180, 400), 262)) < 3, 'an fm pair with a whole ratio');
  const glide = Y.tone({ f: 200, pitch: [[0, 1], [0.4, 2, 'exp'], [1, 2]], dur: 1, env: false });
  assert.ok(Math.abs(cents(f0(glide, 300, 500, 0.6), 400)) < 3, 'a pitch contour arrives where it says');
});

test('modal materials: glass rings longer and brighter than wood; a soft mallet is duller than a hard one', () => {
  const rms = (b, t0, t1) => Math.sqrt(b.channels[0].subarray(Math.round(t0 * 48000), Math.round(t1 * 48000)).reduce((s, v) => s + v * v, 0) / ((t1 - t0) * 48000));
  const glass = Y.modal({ f: 600, material: 'glass', dur: 0.8 }),
    wood = Y.modal({ f: 600, material: 'wood', dur: 0.8 });
  assert.ok(rms(glass, 0.3, 0.4) > 8 * rms(wood, 0.3, 0.4), 'after 0.3 s the glass still rings, the wood is gone');
  assert.ok(share(Y.modal({ f: 500, material: 'metal', dur: 0.3, hardness: 1 }), 1500, 24000) > 1.5 * share(Y.modal({ f: 500, material: 'metal', dur: 0.3, hardness: 0.1 }), 1500, 24000), 'a hard strike excites the high modes');
});

test('sweep: the noise follows the cutoff; high resonance narrows it', () => {
  const lo = Y.sweep({ dur: 0.3, f: 400, q: 6, env: false }),
    hi = Y.sweep({ dur: 0.3, f: 4000, q: 6, env: false });
  assert.ok(share(lo, 250, 650) > 0.7 && share(hi, 2500, 6500) > 0.7, 'a resonant band-pass keeps its band');
  assert.ok(share(Y.sweep({ dur: 0.3, f: 1000, q: 12, env: false }), 800, 1250) > share(Y.sweep({ dur: 0.3, f: 1000, q: 0.7, env: false }), 800, 1250) + 0.2, 'more q, a narrower band');
  assert.throws(() => Y.sweep({ mode: 'comb' }), /mode "comb"/);
});

test('granular: the density is what it says, and a stereo cloud is spread', () => {
  const count = d => {
    const b = Y.granular({ dur: 2, density: d, grain: [0.001, 0.001], band: [3000, 3000], q: 1 }),
      x = b.channels[0];
    let n = 0,
      on = false;
    for (let i = 0; i < x.length; i += 24) {
      let e = 0;
      for (let j = 0; j < 24; j++) e += Math.abs(x[i + j] || 0);
      if (e > 1e-6 && !on) n++;
      on = e > 1e-6;
    }
    return n / 2;
  };
  const c = count(40);
  assert.ok(c > 28 && c < 52, `about 40 grains a second: ${c}`);
  const st = Y.granular({ dur: 0.5, density: 300, channels: 2 });
  assert.notEqual(sha({ channels: [st.channels[0]] }), sha({ channels: [st.channels[1]] }), 'left is not right');
});

test('softclip: unity for a small signal, never past its ceiling, a peak rounded not cut', () => {
  const b = Y.tone({ f: 100, dur: 0.1, env: false, gain: 0.02 }),
    c = Y.softclip(b);
  assert.ok(Math.abs(peak(c) / peak(b) - 1) < 0.001, 'a quiet signal passes at unity');
  const hot = Y.softclip(Y.gain(Y.tone({ f: 100, dur: 0.1, env: false, gain: 0.5 }), 20), { ceiling: -3 });
  assert.ok(peak(hot) <= Math.pow(10, -3 / 20) + 1e-6 && peak(hot) > 0.69, `a signal 10× over full scale stays under −3 dBFS: ${peak(hot)}`);
  const warm = Y.softclip(Y.tone({ f: 100, dur: 0.1, env: false, gain: 1 }), { ceiling: -3 });
  assert.ok(peak(warm) < Math.pow(10, -3 / 20) && peak(warm) > 0.5, `a signal 3 dB over its ceiling is rounded under it: ${peak(warm)}`);
  const x = warm.channels[0];
  let flat = 0;
  for (let i = 1; i < x.length; i++) if (x[i] === x[i - 1] && Math.abs(x[i]) > 0.5) flat++;
  assert.ok(flat < 8, `no hard flat top: ${flat} repeated samples`);
});

test('width: mono-compatible — the left and right of a widened mono sound sum to exactly twice the input', () => {
  const m = Y.modal({ f: 700, material: 'metal', dur: 0.5 }),
    w = Y.width(m, { amount: 1 });
  assert.equal(w.channels.length, 2);
  let err = 0,
    diff = 0;
  for (let i = 0; i < m.channels[0].length; i++) {
    err = Math.max(err, Math.abs(w.channels[0][i] + w.channels[1][i] - 2 * m.channels[0][i]));
    diff = Math.max(diff, Math.abs(w.channels[0][i] - w.channels[1][i]));
  }
  assert.ok(err < 1e-6, `L + R = 2 × mono: ${err}`);
  assert.ok(diff > 0.05, 'and it is wide: the channels differ');
  const st = Y.width(w, { amount: 0 });
  assert.ok(st.channels[0].every((v, i) => Math.abs(v - st.channels[1][i]) < 1e-7), 'amount 0 folds a stereo sound to mono');
});

test('plate: a tail of the decay asked, at the level asked, stereo, the dry sound untouched in front', () => {
  const click = Y.noise({ dur: 0.02, color: 'white', env: [[0, 1], [0.02, 0]], gain: 0.8 }),
    p = Y.plate(click, { decay: 0.8, wet: 0.3, hp: 0 }),
    n = click.channels[0].length;
  assert.equal(p.channels.length, 2);
  assert.ok(p.channels[0].length > n + 0.7 * 48000, 'the buffer grows by its tail');
  const e = (t0, t1) => {
    let s = 0;
    for (let i = Math.round(t0 * 48000); i < Math.round(t1 * 48000); i++) s += p.channels[0][i] ** 2 + p.channels[1][i] ** 2;
    return 10 * Math.log10(s / (t1 - t0) + 1e-30);
  };
  const fall = e(0.1, 0.2) - e(0.5, 0.6);
  assert.ok(fall > 20 && fall < 42, `it falls ≈ 30 dB in 0.4 s (RT60 0.8): ${fall.toFixed(1)}`);
  assert.equal(sha(p), sha(Y.plate(click, { decay: 0.8, wet: 0.3, hp: 0 })), 'bit-exact');
  assert.notEqual(sha({ channels: [p.channels[0]] }), sha({ channels: [p.channels[1]] }));
});

test('passby: the pitch falls as the source passes, and it crosses from one side to the other', () => {
  const src = Y.tone({ f: 1000, dur: 1, env: false, gain: 0.5 }),
    p = Y.passby(src, { speed: 40, distance: 1 });
  const before = f0({ sr: 48000, channels: [p.channels[0]] }, 800, 1300, 0.05, 4096),
    after = f0({ sr: 48000, channels: [p.channels[1]] }, 800, 1300, 0.8, 4096);
  assert.ok(before > 1080 && after < 930, `approaching ${before.toFixed(0)} Hz, leaving ${after.toFixed(0)} Hz`);
  const lvl = (c, t) => Math.abs(p.channels[c][Math.round(t * 48000)]) + Math.abs(p.channels[c][Math.round(t * 48000) + 12]);
  const e = (c, t0) => p.channels[c].subarray(Math.round(t0 * 48000), Math.round((t0 + 0.1) * 48000)).reduce((s, v) => s + v * v, 0);
  assert.ok(e(0, 0.05) > 3 * e(1, 0.05) && e(1, 0.85) > 3 * e(0, 0.85), 'left first, right last');
  assert.ok(lvl(0, 0.1) >= 0);
});

test('varispeed, reverse, fit, amp', () => {
  const t = Y.tone({ f: 500, dur: 1, env: false });
  assert.ok(Math.abs(cents(f0(Y.varispeed(t, 0.5, 0.5), 150, 400), 250)) < 5, 'half speed is an octave down');
  const r = Y.reverse(t);
  assert.equal(r.channels[0][0], t.channels[0][t.channels[0].length - 1]);
  assert.equal(Y.fit(t, 0.25).channels[0].length, 12000);
  assert.equal(Y.fit(t, 2).channels[0].length, 96000);
  assert.ok(Math.abs(Y.fit(t, 0.25).channels[0][11999]) === 0, 'a cut ends in a fade');
  assert.equal(peak(Y.amp(t, [[0, 0], [1, 0]])), 0);
});

// ══════════════════════════ the library ═══════════════════════════════════════
const TUNE = { key: 2, scale: [0, 2, 4, 6, 7, 9, 11] }; // D lydian
test('the library: at least sixty sounds in ten families, none taking the name of an old effect', () => {
  const list = L.list();
  assert.ok(list.length >= 60, `${list.length} sounds`);
  const fams = {};
  for (const s of list) fams[s.family] = (fams[s.family] || 0) + 1;
  assert.deepEqual(Object.keys(fams).sort(), Object.keys(L.FAMILIES).sort());
  for (const f of Object.keys(fams)) assert.ok(fams[f] >= 5, `the ${f} family has ${fams[f]} sounds`);
  const old = Object.keys(load({ modules: false }).audio.FX);
  assert.ok(old.length > 30 && list.every(s => !old.includes(s.name)), 'an old name keeps its old sound');
  for (const s of list) assert.equal(typeof R.audio.FX[s.name], 'function', `${s.name} is an effect (sfx, a track's sfx, a sound cue)`);
  for (const need of ['uiClick', 'uiTick', 'uiToggleOn', 'uiType', 'uiSelect', 'uiError', 'uiSuccess', 'whooshShort', 'whooshLong', 'whooshAiry', 'whooshHeavy', 'whooshUp', 'whooshDown', 'whooshPass', 'impactThud', 'impactSub', 'impactSlam', 'impactBoom',
    'riserShort', 'riserLong', 'downerLong', 'sparkleUp', 'shimmer', 'chimeUp', 'popSoft', 'bubble', 'drip', 'waterSplash', 'fizz', 'pour', 'paperFold', 'paperRip', 'paperFlip', 'paperCrumple', 'glassTap', 'neonHum', 'neonFlicker', 'blipUp', 'coin',
    'shutterClick', 'heartThump', 'clockTick', 'swellReverse', 'reverseCymbal', 'recordScratch', 'tapeStop', 'boingSoft', 'notify'])
    assert.ok(L.has(need), need);
  assert.throws(() => L.make('woosh'), /no sound 'woosh'/);
  assert.throws(() => L.make('whooshSort'), /did you mean 'whooshShort'/);
});

test('every sound: the same bytes twice, stereo, exactly its length, its peak at its level and under −1 dBFS, starting at zero', () => {
  const fresh = load().sfx; // a second engine: nothing shared with the first
  for (const s of L.list()) {
    const b = L.make(s.name, { tune: TUNE });
    assert.equal(b.channels.length, 2, s.name);
    assert.equal(b.channels[0].length, Math.round(s.dur * 48000), `${s.name}: ${s.dur} s`);
    assert.equal(L.dur(s.name), s.dur);
    assert.ok(finite(b), `${s.name}: finite`);
    const pk = 20 * Math.log10(peak(b));
    assert.ok(pk <= -1 && pk <= s.level + 0.05 && pk > s.level - 1.2, `${s.name}: peak ${pk.toFixed(2)} dBFS for a level of ${s.level} (the soft clip rounds a loud one down by up to 1.1 dB)`);
    assert.ok(b.channels[0][0] === 0 && Math.abs(b.channels[0][b.channels[0].length - 1]) < 0.02, `${s.name}: no click at its edges`);
    assert.ok(s.sync >= 0 && s.sync <= s.dur, `${s.name}: its hit is inside it`);
    assert.equal(sha(b), sha(fresh.make(s.name, { tune: TUNE })), `${s.name}: bit-exact in another engine`);
    let m = 0,
      st = 0;
    for (let i = 0; i < b.channels[0].length; i++) {
      m += (b.channels[0][i] + b.channels[1][i]) ** 2 / 4;
      st += (b.channels[0][i] ** 2 + b.channels[1][i] ** 2) / 2;
    }
    assert.ok(10 * Math.log10(m / st) > -4.5, `${s.name}: mono-compatible (its mono sum is ${(10 * Math.log10(m / st)).toFixed(1)} dB against the stereo)`);
  }
});

test('variation: a repeat is another sound of the same length; pitch moves an untuned sound', () => {
  for (const name of ['uiClick', 'whooshShort', 'impactThud', 'popSoft', 'paperFold', 'glassTap', 'countTick', 'slamType', 'drip', 'chimeUp']) {
    const hashes = new Set();
    for (let v = 0; v < L.VARIATIONS; v++) {
      const b = L.make(name, { variation: v });
      assert.equal(b.channels[0].length, Math.round(L.dur(name) * 48000));
      hashes.add(sha(b));
    }
    assert.equal(hashes.size, L.VARIATIONS, `${name}: ${L.VARIATIONS} variations, all different`);
  }
  assert.notEqual(sha(L.make('uiClick', { pitch: 1.5 })), sha(L.make('uiClick')));
  assert.equal(sha(L.make('uiClick', { pitch: 1.0001 })), sha(L.make('uiClick')), 'pitches a hair apart are one sound (1/24 octave steps: the cache stays small)');
});

test('tuned sounds follow the key and the scale: a chime in D lydian rings D, a coin its fifth and octave; C major by default', () => {
  const hz = m => 440 * Math.pow(2, (m - 69) / 12),
    mono = b => ({ sr: b.sr, channels: [b.channels[0]] });
  // bellSoft: the tonic an octave over the one nearest middle C
  assert.ok(Math.abs(cents(partial(L.make('bellSoft', { tune: TUNE }), hz(74)), hz(74))) < 4, 'bellSoft in D: D5');
  assert.ok(Math.abs(cents(partial(L.make('bellSoft'), hz(72)), hz(72))) < 4, 'bellSoft without a key: C5');
  assert.ok(Math.abs(cents(partial(L.make('bellSoft', { tune: { key: 9, scale: TUNE.scale } }), hz(69)), hz(69))) < 4, 'in A: A4 (a key above F♯ takes the tonic under middle C)');
  assert.ok(Math.abs(cents(f0(mono(L.make('pluckNote', { tune: TUNE })), 250, 340, 0.05), hz(62))) < 4, 'pluckNote in D: D4');
  assert.ok(Math.abs(cents(f0(mono(L.make('pluckNote', { tune: TUNE, pitch: 2 })), 500, 680, 0.05), hz(74))) < 4, 'pitch 2: the octave');
  assert.ok(Math.abs(cents(f0(mono(L.make('pluckNote', { tune: TUNE, pitch: 1.26 })), 320, 420, 0.05), hz(66))) < 4, 'pitch 1.26 (a major third): the chord’s third, F♯ — never between the notes');
  // a riser arrives ON the tonic: its last 80 ms
  const r = L.make('riserTone', { tune: TUNE });
  assert.ok(Math.abs(cents(f0(mono(r), 250, 340, 0.89, 4096), hz(62))) < 6, 'riserTone ends on D');
  for (const s of L.list().filter(x => x.tuned)) assert.notEqual(sha(L.make(s.name, { tune: TUNE })), sha(L.make(s.name)), `${s.name} changes with the key`);
  for (const s of L.list().filter(x => !x.tuned).slice(0, 12)) assert.equal(sha(L.make(s.name, { tune: TUNE })), sha(L.make(s.name)), `${s.name} does not`);
});

test('character: a click is fast, a riser peaks at its end, a whoosh peaks at its sync, an impact carries what a phone can play', () => {
  const env = (b, w = 96) => {
    const x = b.channels[0],
      out = [];
    for (let i = 0; i + w <= x.length; i += w) {
      let s = 0;
      for (let j = 0; j < w; j++) s += x[i + j] * x[i + j] + b.channels[1][i + j] * b.channels[1][i + j];
      out.push(Math.sqrt(s / w));
    }
    return out;
  };
  const peakAt = (name, w) => {
    const e = env(L.make(name), w || 96);
    return (e.indexOf(Math.max(...e)) * (w || 96)) / 48000;
  };
  for (const n of ['uiClick', 'uiTick', 'impactPunch', 'impactThud', 'clockTick', 'countTick', 'glassTap']) assert.ok(peakAt(n) < 0.012, `${n} hits within 12 ms: ${peakAt(n)}`);
  for (const n of ['riserShort', 'riserMid', 'riserLong', 'swellReverse', 'reverseCymbal']) assert.ok(peakAt(n, 960) > L.dur(n) * 0.8, `${n} peaks at its end: ${peakAt(n, 960)} of ${L.dur(n)}`);
  for (const n of ['whooshShort', 'whooshLong', 'whooshAiry']) assert.ok(Math.abs(peakAt(n, 1920) - L.LIB[n].sync) < 0.15, `${n} peaks near its sync ${L.LIB[n].sync}: ${peakAt(n, 1920)}`);
  for (const n of ['impactThud', 'impactPunch', 'impactSlam', 'slamType']) assert.ok(share(L.make(n), 200, 24000) > 0.04, `${n}: ${(share(L.make(n), 200, 24000) * 100).toFixed(1)} % of its energy is above 200 Hz`);
  assert.ok(share(L.make('whooshAiry'), 2500, 24000) > 0.8 && share(L.make('whooshHeavy'), 0, 600) > 0.6, 'airy is air, heavy is low');
  assert.ok(share(L.make('fizz'), 3500, 24000) > 0.85 && share(L.make('paperRip'), 1500, 24000) > 0.9, 'fizz and paper live above the voice’s body');
});

// ══════════════════════════ palettes and wiring ══════════════════════════════
const N = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'sfx.narration.json'), 'utf8'));
function session(sfx, style = 'flat', o = {}) {
  const meta = Object.assign({ title: 'Sound, designed', style, scenes: N.scenes.length, music: { mood: 'playful', key: 'D', tempo: '104' }, narration: N }, sfx ? { sfx } : {}),
    files = ['styles/_kit.js', `styles/${style}.js`, 'tests/sfx.scene.js'],
    mods = fs.readdirSync(path.join(ROOT, 'modules')).filter(f => f.endsWith('.js') && !(o.without || []).includes(f)).sort().map(f => 'modules/' + f),
    box = load.context(o.without ? { meta, modules: false, files: mods.concat(files) } : { meta, files }),
    E = box.Reel;
  if (o.edit) o.edit(E._video);
  const beats = E.director.plan('S', E._video.beats, { seed: 1, scenes: E.SCENES, sceneDuration: E.SCENE_DUR, durations: E.SCENE_DURS }),
    words = E.type.words(N.scenes.flatMap(s => s.words || []));
  E.audio.init({ meta: box.__VIDEO_META__, style: E.styles[style], video: E._video, beats, duration: E.DURATION, sceneDuration: E.SCENE_DUR, sceneStarts: E.SCENE_STARTS, words, seed: 1 });
  return { E, S: E.audio.session, D: E.audio.describe(), fx: E.audio.session.events.filter(e => e.type === 'fx') };
}

test('a video without a designed palette composes exactly what it did before the library existed', () => {
  for (const sfx of [null, 'classic', 'subtle', 'off']) {
    const a = session(sfx),
      b = session(sfx, 'flat', { without: ['sfx.js'] });
    assert.equal(b.E.sfx, undefined, 'the second engine has no library');
    assert.deepEqual(load.plain(a.S.events), load.plain(b.S.events), `//@sfx ${sfx}: the same events, field for field`);
    assert.equal(a.D.sfx, null);
    assert.equal(a.S.designed, null);
    assert.ok(a.fx.every(e => !a.E.sfx.has(e.fx) && e.variation === undefined), 'no library sound, no variation');
  }
  for (const style of ['papercut', 'neon', 'pixel']) assert.deepEqual(load.plain(session(null, style).S.events), load.plain(session(null, style, { without: ['sfx.js'] }).S.events), style);
});

test('//@sfx punchy scores the fixture: every cut by its type, the counter, the liquid, the burst, the slam, the steps', () => {
  const { D, fx, E } = session('punchy'),
    by = {};
  for (const e of D.sfx.events) (by[e.slot] = by[e.slot] || []).push(e);
  assert.equal(D.sfx.palette, 'punchy');
  assert.deepEqual(by.cut.map(e => e.fx), ['paperFold', 'waterSplash', 'whooshSnap', 'paperFlip'], 'fold, liquid, panels, curl — the zoom cut yields to the turn’s impact');
  assert.ok(by.riser.length === 1 && by.turn.length === 1 && Math.abs(by.turn[0].hit - by.riser[0].hit) < 0.1, 'a riser into the turn, an impact on it');
  assert.ok(Math.abs(by.riser[0].t + E.sfx.dur(by.riser[0].fx) - by.riser[0].hit) < 1e-6, 'the riser starts its whole length early: it ends on the moment');
  const starts = E.SCENE_STARTS;
  // the counter: scene 2 counts from '@Seventy' for 1.4 s
  const c0 = starts[1] + E.timeOf(1, '@Seventy');
  assert.ok(by.tick.length >= 8 && by.tick.every(e => e.hit >= c0 - 0.07 && e.hit < c0 + 1.4 + 0.07), 'ticks all through the count');
  const gaps = by.tick.slice(1).map((e, k) => e.hit - by.tick[k].hit);
  assert.ok(gaps[gaps.length - 1] < gaps[0] * 0.75, `the ticks accelerate: ${gaps.map(g => g.toFixed(2)).join(' ')}`);
  assert.ok(by.tick.every((e, k) => k === 0 || e.pitch > by.tick[k - 1].pitch), 'and rise');
  assert.ok(Math.abs(by.countLand[0].hit - (c0 + 1.4)) <= 0.061 && E.sfx.LIB[by.countLand[0].fx].tuned, 'the landing chime, a tuned sound, where the count ends');
  assert.ok(!by.land.some(e => e.hit > starts[1] && e.hit < starts[3]), 'a counter and a liquid make their own sounds: no entrance thump on top');
  assert.equal(by.pour[0].fx, 'pour');
  assert.ok(Math.abs(by.pour[0].hit - (starts[2] + E.timeOf(2, '@Pour') + 0.15)) <= 0.061);
  assert.equal(by.drop[0].fx, 'drip');
  assert.equal(by.fizz[0].fx, 'fizz');
  assert.ok(Math.abs(by.burst[0].hit - (starts[3] + E.timeOf(3, '@confetti'))) <= 0.061 && by.burst[0].fx === 'sparkleUp');
  assert.ok(Math.abs(by.slam[0].hit - (starts[4] + E.timeOf(4, '@slams') - 0.05)) <= 0.061 && by.slam[0].fx === 'slamType', 'the starred word slams as it lands');
  assert.equal(by.item.length, 3, 'the flow’s three timed steps');
  assert.ok(by.item[1].pitch > by.item[0].pitch && by.item[2].pitch > by.item[1].pitch, 'each a step higher');
  assert.equal(by.title.length, 5, 'five titles enter (scene 5 has none)');
  // under the voice: scene 6's title pops 0.27 s before its first word; so does every title here (each pops in the lead, under 0.45 s before its first word)
  assert.equal(E.sfx.BEFORE, 0.45, 'a sound up to 0.45 s ahead of a word is on it (reely qa hears the voice in 0.4 s windows)');
  const said = (t, fx) => N.scenes.some(sc => sc.words.some(w => w[2] > t - 0.1 && w[1] < t + (fx ? E.sfx.reach(fx) : E.sfx.BEFORE)));
  assert.ok(said(by.title[4].hit) && Math.abs(by.title[4].gain / (E.sfx.slot('punchy', 'flat', 'title').gain * E.sfx.under(by.title[4].fx)) - 1) < 0.02, 'a sound on a spoken word plays 6 dB under (a loud one lower)');
  for (const e of D.sfx.events) if (e.slot !== 'riser' && e.slot !== 'tick') assert.ok(Math.abs(e.gain / (E.sfx.slot('punchy', 'flat', e.slot, e.slot === 'cut' ? { paperFold: 'fold', waterSplash: 'liquid', whooshSnap: 'panels', paperFlip: 'curl' }[e.fx] : null).gain * (said(e.hit, e.fx) ? E.sfx.under(e.fx) : 1)) - 1) < 0.02 || e.slot === 'item', `${e.slot} at ${e.hit}: its gain is the slot's, less under a word`);
  // a loud sound is set down by its level's excess; a long one counts as on a word its tail rings into
  assert.equal(E.sfx.under('impactThud'), E.sfx.UNDER * Math.pow(10, (E.sfx.LOUD - E.sfx.LIB.impactThud.level) / 20));
  assert.ok(E.sfx.under('impactThud') < E.sfx.UNDER / 1.9 && E.sfx.under('impactBoom') < E.sfx.under('impactThud'), 'a thud and a boom go further under than a tick');
  const quiet = E.sfx.names().find(n => E.sfx.LIB[n].level <= E.sfx.LOUD);
  assert.equal(E.sfx.under(quiet), E.sfx.UNDER, `a quiet sound (${quiet}) plays 6 dB under, as before`);
  assert.ok(E.sfx.reach('impactBoom') >= 1.1 && E.sfx.reach('impactThud') === E.sfx.BEFORE, 'a boom rings over a word a second away; a short thud reaches as far as before');
  // round-robin
  const ticks = fx.filter(e => e.fx === 'countTick').map(e => e.variation);
  assert.deepEqual(load.plain(ticks.slice(0, 6)), [0, 1, 2, 3, 4, 0]);
  assert.ok(fx.every(e => !E.sfx.has(e.fx) || Number.isInteger(e.variation)));
  assert.deepEqual(load.plain(session('punchy').S.events), load.plain(session('punchy').S.events), 'the same score every time');
});

test('never doubling: 0.1 s apart at least (a counter’s ticks aside), the video’s own sfx win, and sounds near a beat line sit on it', () => {
  for (const pal of L.DESIGNED) {
    const { D, S } = session(pal),
      ev = D.sfx.events.filter(e => e.slot !== 'tick' && e.slot !== 'riser');
    for (let i = 0; i < ev.length; i++) for (let j = i + 1; j < ev.length; j++) assert.ok(Math.abs(ev[i].hit - ev[j].hit) >= 0.1 - 1e-9, `${pal}: ${ev[i].slot} and ${ev[j].slot} at ${ev[i].hit} / ${ev[j].hit}`);
    const g = S.beat / 2;
    for (const e of D.sfx.events) {
      const off = Math.abs(e.hit - Math.round(e.hit / g) * g);
      assert.ok(off < 1e-6 || off > 0.06 - 1e-6, `${pal}: ${e.slot} at ${e.hit} is on a grid line or more than 60 ms from one (${off.toFixed(3)})`);
    }
    assert.ok(D.sfx.events.some(e => Math.abs(e.hit - Math.round(e.hit / g) * g) < 1e-6), 'some were moved onto the grid');
  }
  const base = session('punchy'),
    burst = base.D.sfx.events.find(e => e.slot === 'burst'),
    own = session('punchy', 'flat', { edit: v => (v.sfx = [{ t: burst.hit + 0.04, fx: 'pop' }]) });
  assert.ok(!own.D.sfx.events.some(e => e.slot === 'burst'), 'the file’s own sfx on the burst: the palette’s sound there is left out');
  assert.ok(own.D.sfx.events.length === base.D.sfx.events.length - 1 && own.fx.some(e => e.fx === 'pop'), 'and everything else stays');
});

test('the four palettes differ, and the material follows the style’s family', () => {
  const slot = (pal, style) => Object.fromEntries(session(pal, style).D.sfx.events.map(e => [e.slot, e.fx]));
  const p = slot('punchy'),
    o = slot('organic'),
    d = slot('digital'),
    c = slot('cinematic');
  assert.equal(p.land, 'impactPunch');
  assert.equal(o.land, 'impactKnock');
  assert.equal(d.land, 'uiToggleOn');
  assert.equal(c.land, 'impactThud');
  assert.deepEqual([p.countLand, o.countLand, d.countLand, c.countLand], ['chimeUp', 'notify', 'uiSuccess', 'chimeLand']);
  assert.deepEqual([p.turn, o.turn, d.turn, c.turn], ['impactSlam', 'impactThud', 'impactSub', 'impactBoom']);
  assert.equal(c.riser, 'riserLong');
  const paper = slot('punchy', 'papercut'),
    px = slot('punchy', 'pixel'),
    neon = slot('cinematic', 'neon');
  assert.equal(paper.land, 'paperFlip', 'a paper style: entrances are pages');
  assert.equal(px.land, 'blipUp');
  assert.equal(px.countLand, 'coin', 'a pixel style counts to a coin');
  assert.equal(px.slam, 'pixelHit');
  assert.equal(neon.title, 'neonFlicker', 'a neon title strikes like a tube');
  assert.equal(neon.turn, 'impactBoom', 'what the material does not own stays the palette’s');
  for (const [pal, style] of [['punchy', 'papercut'], ['punchy', 'pixel'], ['cinematic', 'neon']]) assert.ok(session(pal, style).D.sfx.events.some(e => e.slot === 'cut' && e.fx === 'paperFold'), 'a fold cut folds paper in every style: the picture’s own sound wins');
  for (const pal of L.DESIGNED) for (const k of Object.keys(L.PALETTES[pal])) if (k !== 'about') assert.ok(L.has(L.PALETTES[pal][k][0]), `${pal}.${k}: ${L.PALETTES[pal][k][0]}`);
  for (const m of Object.keys(L.MATERIAL)) for (const k of Object.keys(L.MATERIAL[m])) if (k !== 'about') assert.ok(L.has(L.MATERIAL[m][k][0]), `${m}.${k}`);
  for (const t of Object.keys(L.CUTS)) assert.ok(L.has(L.CUTS[t][0]), `cut ${t}`);
  for (const s of Object.keys(L.FAMILY_OF)) assert.ok(fs.existsSync(path.join(ROOT, 'styles', s + '.js')), `the style ${s} exists`);
});

test('//@sfx: an unknown palette fails validation with a did-you-mean; //@sfx off stays silent', () => {
  const ext = R.ext('sfx');
  assert.deepEqual(load.plain(ext.validate({}, { meta: { sfx: 'punchy' } })), []);
  assert.deepEqual(load.plain(ext.validate({}, { meta: {} })), []);
  assert.match(ext.validate({}, { meta: { sfx: 'punchi' } })[0], /\/\/@sfx punchi: no such palette — did you mean 'punchy'\? \(use one of subtle classic off punchy organic digital cinematic\)/);
  assert.equal(session('off').fx.length, 0);
});
