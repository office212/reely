/**
 * sound.test.js — the sound engine as data (no AudioContext): modules/sound.js turns `sound: { beds, cues, samples }` into
 * audio.js events on the video's timeline; audio.js resolves `mix: { bed, duck, lanes, mute, stingers }`; a video that
 * writes none of it composes exactly as before (and adding a cue never reshuffles the score); //@loop on composes a score
 * without an ending; Reel.audio.grid() is the composer's own grid and modules/beats.js reads it; Reel.audio.seam()
 * measures a wrap. Every bad input is one build line. Run with `reely selftest sound`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);
const scenes = n => Array.from({ length: n }, (_, i) => ({ bg: 'day', title: `Scene ${i + 1}`, draw() {} }));
// three narrated scenes of 4, 5 and 4 s (the words give the anchors)
const NARRATED = {
  scenes: 3,
  title: 'Sound',
  style: 'flat',
  music: { mood: 'calm', tempo: '120' },
  narration: {
    audio: 'x.mp3',
    scenes: [
      { duration: 4, words: [['Three', 0.9, 1.2], ['two', 1.25, 1.5], ['one.', 1.6, 1.9], ['Stop.', 2.4, 2.8]] },
      { duration: 5, words: [['Tiny', 4.9, 5.2], ['molecules', 5.25, 5.95], ['lock.', 6.0, 6.4]] },
      { duration: 4, words: [['And', 9.6, 9.8], ['again.', 9.85, 10.4]] },
    ],
  },
};

/** The engine + the flat style, a video registered, and Reel.audio.init exactly as Reel.boot calls it. */
function session(meta, video, opts = {}) {
  const box = load.context({ meta: Object.assign({ title: 'Sound', style: 'flat' }, meta), files: ['styles/_kit.js', 'styles/flat.js'] }),
    R = box.Reel;
  if (opts.voice) box.__NARRATION__ = 'data:audio/mpeg;base64,'; // the page has the narration's audio
  R.video(Object.assign({ scenes: scenes(R.SCENES) }, video));
  const beats = R.director.plan('Sound', null, { seed: 1, scenes: R.SCENES, sceneDuration: R.SCENE_DUR, durations: R.SCENE_DURS });
  if (opts.init !== false) R.audio.init({ meta: box.__VIDEO_META__, style: R.styles.flat, video: R._video, beats, duration: R.DURATION, sceneDuration: R.SCENE_DUR, sceneStarts: R.SCENE_STARTS, words: opts.words || [], seed: 1 });
  return { R, box, S: R.audio.session };
}
const plain = e => JSON.parse(JSON.stringify(e));

test('a video without sound or new mix keys composes as before: integer ids, no buffers, no automation, no bed bus', () => {
  const { S } = session({ scenes: 3, sceneDuration: 4, music: { mood: 'wonder' } }, { mix: { music: 0.5, fx: 1.2, voice: 1, master: 1, duckDb: 9 } });
  assert.ok(S.events.length > 20);
  assert.ok(S.events.every((e, i) => e.id === i && e.type !== 'buffer'));
  assert.deepEqual(plain(S.uses), { bed: false, buffers: false });
  assert.deepEqual(plain(S.auto), {});
  assert.deepEqual(plain(S.duckP), { attack: 0.045, release: 0.2, lead: 0.14, hold: 0.16 }, 'the duck keeps the numbers it always had');
});

test('adding sound and stingers leaves every event of the score as it was (its own ids, its own seeds)', () => {
  const meta = { scenes: 3, sceneDuration: 4, music: { mood: 'playful' } },
    a = plain(session(meta, {}).S.events),
    S = session(meta, {
      sound: { beds: [{ synth: { type: 'noise', color: 'pink' }, gain: 0.3 }], cues: [{ at: '2:1', fx: 'pop' }, { at: 5.5, synth: { type: 'sub', f: 40, dur: 1 } }] },
      mix: { stingers: [{ at: '3:0.5', name: 'bloom' }] },
    }).S,
    b = plain(S.events.filter(e => typeof e.id === 'number'));
  assert.deepEqual(b, a, 'the score and its effects are untouched');
  const extra = S.events.filter(e => typeof e.id === 'string');
  assert.deepEqual(plain(extra.map(e => [e.type, e.id, +e.t.toFixed(3)])), [
    ['buffer', 'x1', 0],
    ['fx', 'x2', 5],
    ['buffer', 'x3', 5.5],
    ['sting', 'x0', 8.5],
  ]);
  const sting = extra.find(e => e.type === 'sting');
  assert.ok(sting.notes.length >= 3 && S.chords.some(c => c.notes === sting.notes), 'a stinger rings in the chord of its bar');
  assert.deepEqual(plain(S.uses), { bed: true, buffers: true });
});

test('sound: beds and cues on the video timeline — anchors, scene-local times, defaults, the recipes', () => {
  const { S, R } = session(NARRATED, {
    sound: {
      beds: [
        { id: 'rise', synth: { type: 'shepard', partials: 8, base: 30 }, from: '@start', to: '@end', gain: 0.5, lanes: [['@start', -9], ['2:@lock', 0, 'inQuad']] },
        { synth: { type: 'noise', color: 'brown', dur: 2 }, from: '1:@stop', to: '2:@tiny', bus: 'music', fade: [0.2, 0.5] },
      ],
      cues: [{ at: '1:@stop-0.1', synth: { type: 'noise', dur: 0.18 }, gain: 0.7, pan: -0.3 }],
    },
    scenes: [{ bg: 'day', title: 'One', draw() {} }, { bg: 'day', title: 'Two', sound: { cues: [{ at: '@molecules', fx: 'glassPing', pitch: 1.2 }] }, draw() {} }, { bg: 'day', title: 'Three', draw() {} }],
  });
  const buf = S.events.filter(e => e.type === 'buffer'),
    [rise, room, hit] = [buf.find(e => e.id && e.bed && e.bus === 'bed'), buf.find(e => e.bus === 'music'), buf.find(e => !e.bed)];
  near(rise.t, 0, 1e-9, 'bed from');
  near(rise.end, 13, 1e-9, 'bed to = the video\'s end');
  assert.equal(rise.loop, false, 'a synth of the bed\'s own length plays once');
  assert.equal(S.recipes[rise.key].spec.dur, 13, 'the synth is as long as the bed');
  assert.deepEqual(plain(rise.lanes), [[0, -9, 'linear'], [6, 0, 'inQuad']]);
  assert.deepEqual([rise.fadeIn, rise.fadeOut], [0.01, 0.01], 'click-proof edges by default');
  near(room.t, 2.4, 1e-9, '1:@stop');
  near(room.end, 4.9, 1e-9, '2:@tiny');
  assert.equal(room.loop, true, 'a 2 s synth under a 2.5 s bed loops…');
  assert.equal(S.recipes[room.key].seamless, 0.05, '…made seamless first');
  assert.deepEqual([room.fadeIn, room.fadeOut], [0.2, 0.5]);
  near(hit.t, 2.3, 1e-9, 'a cue with an offset');
  assert.deepEqual([hit.bus, hit.gain, hit.pan], ['fx', 0.7, -0.3]);
  const ping = S.events.find(e => e.type === 'fx' && e.fx === 'glassPing');
  near(ping.t, 5.25, 1e-9, 'a scene\'s cue is scene-local: @molecules in scene 2');
  assert.equal(ping.pitch, 1.2);
  assert.ok(S.uses.bed && S.uses.buffers);
  // a synth recipe is made by Reel.synth, the same bytes every time
  const spec = S.recipes[hit.key].spec;
  assert.deepEqual(plain(spec), { type: 'noise', dur: 0.18 });
  assert.equal(R.synth.make(spec).channels[0].length, Math.round(0.18 * 48000));
});

test('samples: cut from the narration on global times, played by name', () => {
  const video = {
    sound: {
      samples: { count: { from: 'narration', cut: ['1:@three', '1:@one.end'], zeroCross: true, loop: 3 } },
      cues: [{ at: '3:@again', sample: 'count', bus: 'bed', gain: 0.25 }],
    },
  };
  const { S } = session(NARRATED, video, { voice: true }),
    e = S.events.find(x => x.type === 'buffer'),
    rc = S.recipes[e.key];
  assert.deepEqual(plain(rc), { kind: 'narration', t0: 0.9, t1: 1.9, zeroCross: true, loop: 3, fade: 0 });
  near(e.t, 9.85, 1e-9, 'the cue');
  assert.equal(e.bus, 'bed');
  assert.ok(S.uses.bed, 'a cue on the bed bus makes the bed bus');
  // without the narration's audio (an --estimate manifest, or none) the build says what to do
  const R = load({ meta: Object.assign({}, NARRATED, { narration: Object.assign({}, NARRATED.narration, { audio: null }) }) });
  R.video(Object.assign({ scenes: scenes(3) }, video));
  assert.ok(load.plain(R.validate(R._video)).some(p => /^sound\.samples\.count: from: 'narration' cuts the narration's audio, and this video has none — `reely narrate` records it/.test(p)));
});

test('the build: every bad sound or mix input is one line naming where, what, and what to write', () => {
  const R = load({ meta: NARRATED });
  R.video({
    scenes: scenes(3).map((s, i) => (i === 1 ? Object.assign({}, s, { sound: { cues: [{ at: '@nope', fx: 'pop' }], samples: {} } }) : s)),
    sound: {
      beds: [{ synth: { type: 'shepherd' } }, { file: 'room.wav' }, { synth: { type: 'noise' }, from: '2:0', to: '1:1' }, { synth: { type: 'noise' }, bus: 'beds', gian: 1 }],
      cues: [{ at: 1, fx: 'popp' }, { at: 1, fx: 'pop', synth: { type: 'noise' } }, { fx: 'pop' }, { at: 2, sample: 'cnt' }, { at: 2, fx: 'pop', bus: 'bed' }, { at: 2, synth: { type: 'noise' }, pitch: 2 }],
      samples: { count: { from: 'narration', cut: ['1:@one', '1:@three'] }, more: { from: 'mic' } },
      extra: 1,
    },
    mix: { lanes: { music: [['@start', -6], ['2:@tiny', 'loud']], drums: [[0, 0]], fx: [[5, 0], [2, -3]] }, mute: [['2:0', '2:0', 'music'], [1, 2, 'everything']], stingers: [{ at: '3:0', name: 'boom' }], duck: { attack: 0, wobble: 1 }, bed: -1 },
  });
  const got = load.plain(R.validate(R._video)).filter(p => /^(sound|mix|scene 2 sound)/.test(p));
  const has = re => assert.ok(got.some(p => re.test(p)), `a line matching ${re}\n${got.join('\n')}`);
  has(/^sound: `sound` has no key 'extra' — it takes beds, cues, samples$/);
  assert.ok(got.includes("sound.samples.count.cut: '1:@one' is 1.600 s and '1:@three' is 0.900 s — the cut must end after it starts (the end of a word: '@word.end')"));
  has(/^sound\.samples\.more\.from: "mic" — a sample comes from: 'narration' \(with cut: \[t0, t1\]\), or write synth: \{ … \} instead$/);
  has(/^sound\.beds\[0\]\.synth\.type: no synth "shepherd" — did you mean 'shepard'\?/);
  has(/^sound\.beds\[1\]\.file: a bed from an audio file is not built yet/);
  has(/^sound\.beds\[2\]: from 4\.000 s to 1\.000 s is empty — a bed ends after it starts$/);
  has(/^sound\.beds\[3\]: a bed has no key 'gian' — did you mean 'gain'\?/);
  has(/^sound\.beds\[3\]\.bus: no bus 'beds' — did you mean 'bed'\? \(the buses: music fx voice bed\)/);
  has(/^sound\.cues\[0\]\.fx: no sound effect 'popp' — did you mean 'pop'\?/);
  has(/^sound\.cues\[1\]: a cue plays one sound — fx: 'pop', synth: \{ type, … \} or sample: 'name' — got synth and fx$/);
  has(/^sound\.cues\[2\]\.at: when it sounds is missing — e\.g\. at: '2:@word'$/);
  has(/^sound\.cues\[3\]\.sample: no sample 'cnt' — did you mean 'count'\? \(the samples: count, more\)$/);
  has(/^sound\.cues\[4\]\.bus: an fx cue plays on the fx bus/);
  has(/^sound\.cues\[5\]\.pitch: pitch belongs to an fx cue — a synth or a sample plays faster or slower with rate/);
  has(/^scene 2 sound\.samples: samples are named once for the whole video/);
  has(/^scene 2 sound\.cues\[0\]\.at: the word anchor "@nope" matches nothing/);
  has(/^mix\.lanes\.music\[1\]\[1\]: a level in dB, −96…24/);
  has(/^mix\.lanes: no bus 'drums' — a lane belongs to music, fx, voice, bed or master$/);
  has(/^mix\.lanes\.fx\[1\]\[0\]: 2 is 2\.000 s, before the row above it \(5\.000 s\) — rows run forward in time$/);
  has(/^mix\.mute\[0\]: from 4\.000 s to 4\.000 s is empty — a mute ends after it starts$/);
  has(/^mix\.mute\[1\]\[2\]: no bus "everything" — use one of music, fx, voice, bed or 'all'$/);
  has(/^mix\.stingers\[0\]\.name: no stinger "boom" — use one of rise hit bloom resolve question sparkle$/);
  has(/^mix\.duck: no key 'wobble' — it takes attack/);
  has(/^mix\.duck\.attack: seconds, 0\.001–5 — got 0$/);
  has(/^mix\.bed: a linear level 0–8/);
  assert.equal(new Set(got).size, got.length, 'no line twice (the anchor audit does not repeat what sound.js said)');
  // the same video at boot: audio.js refuses it with the first line (the build would have said it)
  const ok = load({ meta: NARRATED });
  ok.video({ scenes: scenes(3), mix: { lanes: { music: [['@start', -6], ['2:@tiny', 0, 'ioSine']] }, mute: [['2:@tiny', '2:@lock', 'all']], stingers: [{ at: '3:0', name: 'bloom' }], duck: { hold: 0.3 } } });
  assert.deepEqual(load.plain(ok.validate(ok._video)), [], 'a good mix has no problem');
});

test('mix: lanes ease into each row and hold outside; mutes close for their span; the duck takes its own times', () => {
  const { S, R } = session(NARRATED, { mix: { lanes: { music: [['@start', -12], ['2:@tiny', 0, 'inQuad']], master: [['@end-2', 0], ['@end', -6]] }, mute: [['2:@tiny', '2:@lock', 'all'], [1, 1.5, 'fx']], duck: { lead: 0.3 } } });
  const A = R.audio;
  near(A.laneDb(S.lanes.music, -1), -12, 1e-9, 'held before the first row');
  near(A.laneDb(S.lanes.music, 0), -12, 1e-9, 'the first row');
  near(A.laneDb(S.lanes.music, 2.45), -12 + 12 * 0.25, 1e-9, 'inQuad halfway: a quarter of the way');
  near(A.laneDb(S.lanes.music, 20), 0, 1e-9, 'held after the last row');
  near(A.laneDb(S.lanes.master, 12), -3, 1e-9, 'master, linear');
  assert.deepEqual(plain(S.mutes), [{ t0: 4.9, t1: 6, bus: 'master' }, { t0: 1, t1: 1.5, bus: 'fx' }]);
  assert.deepEqual(plain(S.auto), { music: true, master: true, fx: true });
  assert.deepEqual(plain(S.duckP), { attack: 0.045, release: 0.2, lead: 0.3, hold: 0.16 });
  assert.ok(!S.uses.bed, 'no bed bus without a bed');
});

test('//@loop on: the score has no ending — every bar keeps its arpeggio and chord, nothing resolves', () => {
  const meta = { scenes: 3, sceneDuration: 4, music: { mood: 'playful', tempo: '120' } },
    plainS = session(meta, {}).S,
    loopS = session(Object.assign({ loop: 'on' }, meta), {}).S,
    lastBar = 10,
    arpsIn = S => S.events.filter(e => e.type === 'arp' && e.t >= lastBar).length,
    lastPad = S => S.events.filter(e => e.type === 'pad').pop();
  assert.equal(arpsIn(plainS), 0, 'without loop the last bar is a held resolution');
  assert.ok(arpsIn(loopS) > 0, 'in a loop it plays on');
  assert.equal(lastPad(plainS).release, 2.2);
  assert.ok(lastPad(loopS).release < 2.2, 'and has no long final release');
  assert.equal(loopS.loop, true);
  // the duck regions repeat on either side of the loop, so the duck runs through the wrap
  const words = [{ t0: 0.2, t1: 1.9 }, { t0: 9.6, t1: 12.9 }],
    one = session(NARRATED, {}, { words }).S.regions,
    { S } = session(Object.assign({ loop: 'on' }, NARRATED), {}, { words });
  assert.deepEqual(plain(one), words, 'without loop: the speech as it is');
  const want = [[-12.8, -11.1], [-3.4, -0.1], [0.2, 1.9], [9.6, 12.9], [13.2, 14.9], [22.6, 25.9]];
  assert.equal(S.regions.length, want.length, 'in a loop: the speech one loop before and one after too');
  want.forEach(([t0, t1], k) => near(S.regions[k].t0, t0, 1e-9, `region ${k}`) || near(S.regions[k].t1, t1, 1e-9, `region ${k} end`));
});

test('Reel.audio.grid() is the composer\'s own grid; modules/beats.js reads its tempo from it', () => {
  const cases = [
    [{ scenes: 3, sceneDuration: 4, music: { mood: 'calm', tempo: '96' } }, {}],
    [{ scenes: 3, sceneDuration: 4, music: { mood: 'calm', tempo: '96', lock: 'off' } }, {}],
    [{ scenes: 3, sceneDurations: [2.5, 4.1, 3.3], music: { mood: 'tense' } }, {}],
    [{ scenes: 3, sceneDuration: 5, music: { mood: 'dreamy' } }, { music: { tempo: 72, mood: 'tense' } }],
  ];
  for (const [meta, video] of cases) {
    const before = session(meta, video, { init: false }),
      g0 = before.R.audio.grid(),
      { R, S } = session(meta, video),
      g = R.audio.grid();
    assert.equal(g0.tempo, g.tempo, 'the rule before init is what init plays');
    assert.equal(g.tempo, S.tempo);
    near(g.beat, S.beat, 1e-12, 'beat');
    near(g.bar, 4 * S.beat, 1e-12, 'bar');
    assert.equal(g.offset, 0);
    assert.equal(g.meter, 4);
    assert.equal(g.lock, S.lock);
    assert.equal(g.bars, Math.max(1, Math.round(S.duration / g.bar)));
    assert.equal(R.beats.scoreTempo().tempo, g.tempo, 'beats.js reads the composer');
    assert.equal(R.beats.grid.tempo, g.tempo, 'and so does its grid');
  }
  const { R } = session({ scenes: 3, sceneDuration: 4, music: { mood: 'calm', tempo: '96' } }, {}, { init: false });
  assert.equal(R.audio.grid({ lock: false }).tempo, 96, 'lock: false — the tempo as written (reely narrate --grid)');
  assert.equal(R.beats.scoreTempo({ lock: false }).tempo, 96);
});

test('Reel.audio.seam(): a continuous wrap is ok; a click, a fade and a gap are named', () => {
  const { R } = session({ scenes: 2, sceneDuration: 4 }, {}, { init: false }),
    sr = 48000,
    n = sr * 2,
    make = f => {
      const x = new Float32Array(n);
      for (let i = 0; i < n; i++) x[i] = f(i);
      return [x, x.slice()];
    },
    // 2 s of a 220 Hz sine is a whole number of cycles: the sample after the last is the first
    loop = R.audio.seam(make(i => 0.5 * Math.sin((2 * Math.PI * 220 * i) / sr)), sr);
  assert.ok(loop.ok, JSON.stringify(loop));
  assert.ok(loop.step <= loop.localMaxStep && Math.abs(loop.levelJumpDb) < 0.1 && Math.abs(loop.dipDb) < 0.5);
  const click = R.audio.seam(make(i => 0.5 * Math.sin((2 * Math.PI * 221.3 * i) / sr)), sr);
  assert.ok(!click.ok && /a click/.test(click.why[0]), JSON.stringify(click));
  const faded = R.audio.seam(make(i => 0.5 * Math.sin((2 * Math.PI * 220 * i) / sr) * Math.min(1, (n - i) / (1.1 * sr))), sr);
  assert.ok(!faded.ok && faded.why.some(w => /level jumps/.test(w)), JSON.stringify(faded.why)); // the old ending: 1.1 s to silence
  const gap = R.audio.seam(make(i => (i > n - 0.08 * sr || i < 0.08 * sr ? 0 : 0.5 * Math.sin((2 * Math.PI * 220 * i) / sr))), sr);
  assert.ok(!gap.ok && gap.why.some(w => /dips/.test(w)), JSON.stringify(gap.why));
  // a word that starts just before the wrap and runs on across it (loop: { narration: 'across' }): its rise is one take,
  // continuous — a level jump without o.speech, no fault with it (still reported), while a click still is one
  const env = i => (i < 0.02 * sr ? 0.05 + 0.45 * (i / (0.02 * sr)) : i < n - 0.15 * sr ? 0.5 : 0.05),
    word = make(i => env(i) * Math.sin((2 * Math.PI * 220 * i) / sr));
  assert.ok(!R.audio.seam(word, sr).ok && R.audio.seam(word, sr).why.some(w => /level jumps/.test(w)), 'a jump without speech');
  const spoken = R.audio.seam(word, sr, { speech: true });
  assert.ok(spoken.ok && spoken.speech && spoken.levelJumpDb > 6, JSON.stringify(spoken));
  assert.ok(!R.audio.seam(make(i => 0.5 * Math.sin((2 * Math.PI * 221.3 * i) / sr)), sr, { speech: true }).ok, 'a click is a click, speech or not');
  assert.equal(R.audio.seam(), null, 'no bounce yet: nothing measured');
  assert.deepEqual(plain(R.audio.seam({ sr, channels: make(() => 0) })), { step: 0, localMaxStep: 0, medianStep: 0, ratio: 0, levelJumpDb: 0, dipDb: 0, ok: true, why: [] }, 'silence closes');
});
