/**
 * mic.test.js — modules/mic.js as data and as DSP: the `mic` and `voiceColor` keys (one-line problems with their spelling),
 * the plan (a close mic's proximity from a realistic camera size, the voice placed where its speaker stands — on a shot of
 * two or more, or when the scene asks; a 2D actor by its x), and the processing of the take: untouched outside the scenes
 * it names (bit for bit), a low shelf for proximity, an equal-power pan whose mono sum keeps the level, a tape band-limited,
 * a room inside the head, never above the take's peak, the same every time. Run with `reely selftest mic`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const plain = e => JSON.parse(JSON.stringify(e));
const NARR = { audio: 'x.mp3', scenes: Array.from({ length: 4 }, (_, i) => ({ duration: 4, words: [['word', i * 4 + 1, i * 4 + 1.4]] })) };
const META = { scenes: 4, sceneDuration: 4, title: 'Mic', style: 'flat', narration: NARR, music: { mood: 'calm' } };
const scenes = (more = {}) => Array.from({ length: 4 }, (_, i) => Object.assign({ bg: 'day', title: 'A', draw() {} }, more[i] || {}));
function reel(meta = META) {
  return load({ meta, files: ['styles/_kit.js', 'styles/flat.js'] });
}
const problems = (video, meta = META) => {
  const R = reel(meta);
  R.video(Object.assign({ scenes: scenes() }, video));
  return R.validate(R._video).join('\n');
};

test('the keys: one line per problem, with the spelling that works', () => {
  assert.equal(problems({ mic: 'auto', voiceColor: 'tape' }), '');
  assert.equal(problems({ scenes: scenes({ 1: { mic: { proximity: 0.5, place: -0.3 }, voiceColor: 'inside' }, 2: { mic: false, voiceColor: false } }) }), '');
  assert.match(problems({ mic: 'aut' }), /^mic: 'auto', false or \{ proximity, place \} — got 'aut' — did you mean 'auto'\?$/);
  assert.match(problems({ scenes: scenes({ 1: { mic: { proximty: 1 } } }) }), /scene 2: mic: no key 'proximty' — did you mean 'proximity'\?/);
  assert.match(problems({ scenes: scenes({ 1: { mic: { place: 3 } } }) }), /scene 2: mic\.place: 'auto' .* −1 \(left\) … 1 \(right\), or false — got 3/);
  assert.match(problems({ scenes: scenes({ 1: { mic: { proximity: 2 } } }) }), /scene 2: mic\.proximity: 'auto' .* got 2/);
  assert.match(problems({ voiceColor: 'tpe' }), /voiceColor: 'inside' or 'tape' \(or false\) — got 'tpe' — did you mean 'tape'\?/);
  assert.match(problems({ scenes: scenes({ 0: { voicecolor: 'tape' } }) }), /unknown key 'voicecolor' — did you mean 'voiceColor'/);
  const silent = Object.assign({}, META, { narration: undefined });
  assert.match(problems({ voiceColor: 'tape' }, silent), /no narration manifest — run `reely narrate`/);
  assert.equal(problems({ voiceColor: false, scenes: scenes({ 0: { mic: false } }) }, silent), '', 'false asks for nothing');
});

test('the plan: proximity from a realistic face-size shot, the voice placed on a shot of two (or when the scene asks)', () => {
  const R = reel(),
    lib = { man: { height: 1.8 }, woman: { height: 1.7 }, sphere: { height: 0.5 }, star: { height: 0.3 } },
    real = { subjects: lib, parse: () => ({ shot: null }) },
    shot = (subject, size, more) => ({ shot: Object.assign({ subject, camera: { move: 'static', size } }, more) }),
    talk = o => ({ object: o, options: { lips: true } });
  const P = R.mic.plan(
    {
      mic: 'auto',
      scenes: [
        shot(talk('woman'), 'headshot'), // proximity: a face; one subject, the video's mic: no place
        shot(talk('man'), 'medium'), // nothing: not a face, one subject
        shot([talk('man'), 'woman'], 'medium'), // the speaker on the left of two
        shot('sphere', 'close'), // a thing: no proximity
        Object.assign(shot([talk('man'), 'woman'], 'medium', { camera: { size: 'medium', angle: 'profile' } })),
        Object.assign(shot(['woman', talk('man'), 'star'], 'close'), {}),
      ],
    },
    { starts: [0, 4, 8, 12, 16, 20], D: 24, real, style: 'realistic' }
  );
  const by = Object.fromEntries(P.scenes.map(s => [s.i, s]));
  assert.deepEqual(plain(P.problems), []);
  assert.deepEqual(Object.keys(by).map(Number), [0, 2, 4, 5]);
  assert.equal(by[0].proximity, 1);
  assert.equal(by[0].pan, 0);
  assert.match(by[0].why.proximity, /headshot shot of a woman/);
  assert.ok(by[2].pan < -0.1 && by[2].pan >= -R.mic.PAN, `the man on the left of two: pan ${by[2].pan}`);
  assert.equal(by[2].proximity, 0, 'a medium shot is no close mic');
  assert.ok(Math.abs(by[4].pan) < Math.abs(by[2].pan) / 3, 'a profile keeps little of the place');
  assert.ok(by[5].pan > 0 && by[5].proximity === 1, 'the man on the right of the woman (the star is a prop); a close shot');
  assert.deepEqual([by[2].t0, by[2].t1, by[5].t1], [8, 12, 24]);
  // one subject: placed only when the scene asks for it itself — and a single subject stands in the middle anyway
  const own = R.mic.plan({ scenes: [Object.assign(shot(talk('man'), 'medium'), { mic: { place: 'auto' } })] }, { starts: [0], D: 4, real, style: 'realistic' });
  assert.deepEqual(plain(own.scenes), []);
  const at = R.mic.plan({ scenes: [Object.assign(shot([Object.assign(talk('man'), { at: [0.6, 0] }), { object: 'woman', at: [-0.6, 0] }], 'medium'), {})] }, { starts: [0], D: 4, real, style: 'realistic' });
  assert.deepEqual(plain(at.scenes), [], 'without a mic key nothing is placed');
});

test('the plan in 2D: the actor by its x, only when the scene asks; numbers as written', () => {
  const R = reel(),
    actor = { pose: 'idle', x: 220, y: 1390, scale: 0.6 },
    P = R.mic.plan(
      { mic: 'auto', scenes: [{ actor }, { actor, mic: { place: 'auto' } }, { mic: { place: 1 } }, { mic: { proximity: 0.4 } }, { voiceColor: 'tape' }] },
      { starts: [0, 4, 8, 12, 16], D: 20, style: 'flat' }
    );
  assert.deepEqual(
    plain(P.scenes.map(s => [s.i, s.proximity, s.pan, s.color])),
    [
      [1, 0, Math.round(R.mic.PAN * ((220 - 540) / 540) * 1e4) / 1e4, null],
      [2, 0, R.mic.PAN, null],
      [3, 0.4, 0, null],
      [4, 0, 0, 'tape'],
    ]
  );
  assert.equal(R.mic.forVoice({ scenes: [{}, {}] }, { STARTS: [0, 4], DURATION: 8 }), null, 'no keys: nothing to process');
  assert.equal(R.mic.forVoice({ mic: 'auto', scenes: [{}, {}] }, { STARTS: [0, 4], DURATION: 8, style: 'flat' }), null, "'auto' on a 2D video without an actor that asks: nothing");
});

// ── the DSP ──────────────────────────────────────────────────────────────────────────────────────────────────────
const SR = 24000;
function take(sec = 3, freqs = [100, 1000, 5000], amp = 0.2) {
  const n = SR * sec,
    x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    freqs.forEach((f, k) => (v += amp * Math.sin(2 * Math.PI * f * (i / SR) + k)));
    x[i] = v;
  }
  return { sr: SR, channels: [x] };
}
/** The amplitude of `f` in x over [a, b) seconds (a projection on the sinusoid). */
function band(x, f, a, b) {
  let re = 0,
    im = 0;
  const i0 = Math.round(a * SR),
    i1 = Math.round(b * SR);
  for (let i = i0; i < i1; i++) {
    const w = (2 * Math.PI * f * i) / SR;
    re += x[i] * Math.cos(w);
    im += x[i] * Math.sin(w);
  }
  return (2 * Math.hypot(re, im)) / (i1 - i0);
}
const db = (a, b) => 20 * Math.log10(a / b);
const peakOf = (x, a, b) => x.slice(Math.round(a * SR), Math.round(b * SR)).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const one = r => ({ scenes: [Object.assign({ i: 1, t0: 1, t1: 2, proximity: 0, pan: 0, color: null }, r)] });

test('the take is untouched outside the scenes the plan names, bit for bit; an empty plan gives the take back', () => {
  const R = reel(),
    b = take();
  const same = R.mic.process(b, { scenes: [] });
  assert.equal(same.channels.length, 1);
  assert.deepEqual(Array.from(same.channels[0]), Array.from(b.channels[0]));
  for (const r of [{ proximity: 1 }, { color: 'tape' }, { color: 'inside' }, { pan: 0.3 }]) {
    const y = R.mic.process(b, one(r)),
      edge = Math.ceil(R.mic.XF * SR);
    for (const c of y.channels) {
      for (let i = 0; i < SR - edge; i++) if (c[i] !== b.channels[0][i]) assert.fail(`${JSON.stringify(r)}: sample ${i} before the scene changed`);
      for (let i = 2 * SR + edge; i < 3 * SR; i++) if (c[i] !== b.channels[0][i]) assert.fail(`${JSON.stringify(r)}: sample ${i} after the scene changed`);
    }
  }
  // the offset: a take that starts later on the video's timeline
  const y = R.mic.process(b, one({ proximity: 1, t0: 11, t1: 12 }), 10);
  assert.ok(band(y.channels[0], 100, 1.2, 1.8) > band(b.channels[0], 100, 1.2, 1.8) * 1.3, 'the scene at 11–12 s is the take’s 1–2 s');
});

test('proximity: a low shelf (+5 dB at 200 Hz) that leaves the highs and never rises above the peak', () => {
  const R = reel(),
    b = take(),
    y = R.mic.process(b, one({ proximity: 1 })).channels[0],
    x = b.channels[0];
  const lo = db(band(y, 100, 1.2, 1.8), band(x, 100, 1.2, 1.8)),
    hi = db(band(y, 5000, 1.2, 1.8), band(x, 5000, 1.2, 1.8));
  assert.ok(lo > 2, `100 Hz up ${lo.toFixed(2)} dB`);
  const mid = db(band(y, 1000, 1.2, 1.8), band(x, 1000, 1.2, 1.8));
  assert.ok(Math.abs(hi - mid) < 0.5, `5 kHz moves with 1 kHz (the peak guard's gain alone): ${hi.toFixed(2)} / ${mid.toFixed(2)} dB`);
  assert.ok(lo - mid > 3, `the lows rise against the mids: ${(lo - mid).toFixed(2)} dB`);
  assert.ok(peakOf(y, 1, 2) <= peakOf(x, 1, 2) + 1e-6, 'never above the take’s peak');
  const half = R.mic.process(b, one({ proximity: 0.5 })).channels[0];
  assert.ok(band(half, 100, 1.2, 1.8) / band(half, 1000, 1.2, 1.8) < band(y, 100, 1.2, 1.8) / band(y, 1000, 1.2, 1.8), 'proximity 0.5 lifts less than 1');
});

test('place: an equal-power pan, its mono sum within a decibel of the take, no side clipping', () => {
  const R = reel(),
    b = take(3, [440], 0.4),
    y = R.mic.process(b, one({ pan: -R.mic.PAN })),
    [L, Rt] = y.channels,
    x = b.channels[0];
  assert.equal(y.channels.length, 2, 'a pan makes the voice stereo');
  const l = band(L, 440, 1.2, 1.8),
    r = band(Rt, 440, 1.2, 1.8),
    mono = band(L.map((v, i) => (v + Rt[i]) / 2), 440, 1.2, 1.8);
  assert.ok(db(l, r) > 4, `the left side ${db(l, r).toFixed(2)} dB louder`);
  assert.ok(Math.abs(db(mono, band(x, 440, 1.2, 1.8))) < 1, `mono-compatible: the sum ${db(mono, band(x, 440, 1.2, 1.8)).toFixed(2)} dB`);
  assert.ok(Math.abs(db(Math.hypot(l, r) / Math.SQRT2, band(x, 440, 1.2, 1.8))) < 2.5, 'the power across the pair stays near the take’s');
  const ceil = Math.max(peakOf(x, 0, 3), Math.pow(10, -1 / 20)) + 1e-6;
  assert.ok(peakOf(L, 0, 3) <= ceil && peakOf(Rt, 0, 3) <= ceil, 'no side above −1 dBFS (or the take’s own peak)');
  const hot = take(3, [440], 0.95),
    yh = R.mic.process(hot, one({ pan: R.mic.PAN }));
  assert.ok(Math.max(peakOf(yh.channels[0], 0, 3), peakOf(yh.channels[1], 0, 3)) <= 0.95 + 1e-6, 'a hot take is never pushed past its peak');
  // outside the scene both sides are the take
  for (let i = 0; i < SR / 2; i++) if (L[i] !== x[i] || Rt[i] !== x[i]) assert.fail(`sample ${i}`);
});

test('voiceColor: the tape is band-limited and wobbles, the inside is warmer and rings; both keep the loudness, neither the peak', () => {
  const R = reel(),
    b = take(),
    x = b.channels[0],
    tape = R.mic.process(b, one({ color: 'tape' })).channels[0],
    inside = R.mic.process(b, one({ color: 'inside' }));
  const rel = (y, f) => db(band(y, f, 1.2, 1.8) / band(y, 1000, 1.2, 1.8), band(x, f, 1.2, 1.8) / band(x, 1000, 1.2, 1.8));
  assert.ok(rel(tape, 100) < -12, `the tape loses the lows: ${rel(tape, 100).toFixed(1)} dB`);
  assert.ok(rel(tape, 5000) < -12, `and the highs: ${rel(tape, 5000).toFixed(1)} dB`);
  assert.ok(peakOf(tape, 1, 2) <= peakOf(x, 1, 2) + 1e-6);
  assert.equal(inside.channels.length, 2, 'the room makes the voice stereo');
  const [iL, iR] = inside.channels;
  assert.ok(rel(iL, 100) > 3 && rel(iL, 5000) < -3, `inside: warmer (${rel(iL, 100).toFixed(1)} dB) and softer on top (${rel(iL, 5000).toFixed(1)} dB)`);
  assert.ok(iL.some((v, i) => i > SR && i < 2 * SR && v !== iR[i]), 'the room differs a little left and right');
  assert.ok(Math.max(peakOf(iL, 1, 2), peakOf(iR, 1, 2)) <= peakOf(x, 1, 2) + 1e-6);
  const rms = (y, a, z) => Math.sqrt(y.slice(a * SR, z * SR).reduce((s, v) => s + v * v, 0) / ((z - a) * SR));
  assert.ok(db(rms(tape, 1.1, 1.9), rms(x, 1.1, 1.9)) > -4, 'the tape keeps most of the loudness (its peak guard aside)');
  // pure: the same take through the same plan, twice
  assert.deepEqual(Array.from(R.mic.process(b, one({ color: 'tape' })).channels[0]), Array.from(tape));
  assert.deepEqual(Array.from(R.mic.process(b, one({ color: 'inside', pan: 0.2, proximity: 1 })).channels[1]), Array.from(R.mic.process(b, one({ color: 'inside', pan: 0.2, proximity: 1 })).channels[1]));
});

test('the session: describe() names what each scene gets; mic and voiceColor are sound only (record.py leaves them out)', () => {
  const box = load.context({ meta: META, files: ['styles/_kit.js', 'styles/flat.js'] }),
    R = box.Reel;
  R.video({ scenes: scenes({ 1: { voiceColor: 'tape' }, 2: { mic: { place: -1 } } }) });
  const beats = R.director.plan('Mic', R._video.beats, { seed: 1, scenes: R.SCENES, sceneDuration: R.SCENE_DUR, durations: R.SCENE_DURS });
  R.audio.init({ meta: box.__VIDEO_META__, style: R.styles.flat, video: R._video, beats, duration: R.DURATION, sceneDuration: R.SCENE_DUR, sceneStarts: R.SCENE_STARTS, words: [], seed: 1 });
  const d = R.audio.describe().mic;
  assert.deepEqual(plain(d.map(s => [s.i, s.color, s.pan])), [[1, 'tape', 0], [2, null, -R.mic.PAN]]);
  assert.deepEqual(plain(R.ext('mic').keys.audio), ['mic', 'voiceColor']);
  const R2 = reel();
  R2.video({ scenes: scenes() });
  const beats2 = R2.director.plan('Mic', null, { seed: 1, scenes: 4, sceneDuration: 4 });
  R2.audio.init({ meta: META, style: R2.styles.flat, video: R2._video, beats: beats2, duration: R2.DURATION, sceneDuration: 4, sceneStarts: R2.SCENE_STARTS, words: [], seed: 1 });
  assert.equal(R2.audio.session.mic, null, 'a video without the keys processes nothing');
});
