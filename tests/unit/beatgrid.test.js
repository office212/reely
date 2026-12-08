/**
 * beatgrid.test.js — modules/beats.js: the beat grid of the generative score (checked against the composer's own events),
 * of a measured manifest (steady line, tracked list, a short track that loops, a track without a pulse) and of a declared
 * one; Reel.beats.at / next / prev / nearest / snap / count / pulse / drive; every anchor form and every error; the
 * director's array keeping its indices; S.pulse and friends; the build's report (cuts off the bar grid).
 * Run with `reely selftest beatgrid` (or `node --test tests/unit/beatgrid.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const message = fn => {
  try {
    fn();
  } catch (e) {
    return e.message;
  }
  return null;
};
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);
const scenes = n => Array.from({ length: n }, (_, i) => ({ bg: 'day', title: `Scene ${i + 1}`, draw() {} }));

/**
 * The engine + the flat style, a video registered, and the music the composer would play: Reel.audio.init with exactly the
 * arguments Reel.boot hands it (it composes the whole score as data; no AudioContext is needed for that).
 */
function compose(meta, video) {
  const box = load.context({ meta: Object.assign({ title: 'Grid', style: 'flat' }, meta), files: ['styles/_kit.js', 'styles/flat.js'] }),
    R = box.Reel;
  R.video(Object.assign({ scenes: scenes(R.SCENES), autoSfx: false }, video));
  const style = R.styles.flat,
    beats = R.director.plan('Grid', null, { seed: 1, scenes: R.SCENES, sceneDuration: R.SCENE_DUR, durations: meta.sceneDurations || null });
  R.audio.init({ meta: box.__VIDEO_META__, style, video: R._video, beats, duration: R.DURATION, sceneDuration: R.SCENE_DUR, sceneStarts: R.SCENE_STARTS, words: [], seed: 1 });
  return { R, box, S: R.audio.session };
}

test('the score: the tempo is the composer’s, for every mood, lock and timing', () => {
  const cases = [
    [{ scenes: 3, sceneDuration: 4, music: { mood: 'calm', tempo: '96' } }, {}],
    [{ scenes: 3, sceneDuration: 4, music: { mood: 'calm', tempo: '96', lock: 'off' } }, {}],
    [{ scenes: 4, sceneDuration: 70 / 9, music: { mood: 'wonder' } }, {}],
    [{ scenes: 3, sceneDurations: [2.5, 4.1, 3.3], music: { mood: 'playful', tempo: '128' } }, {}],
    [{ scenes: 3, sceneDurations: [2.5, 4.1, 3.3], music: { mood: 'tense', tempo: '80', lock: 'off' } }, {}],
    [{ scenes: 3, sceneDuration: 5, music: {} }, {}], // no mood: the style's own (flat)
    [{ scenes: 3, sceneDuration: 5, music: { mood: 'dreamy' } }, { music: { tempo: 72, mood: 'tense' } }], // the video-level music wins
  ];
  for (const [meta, video] of cases) {
    const { R, S } = compose(meta, video),
      g = R.beats.grid;
    assert.equal(g.source, 'score');
    assert.equal(g.tempo, S.tempo, `tempo of ${JSON.stringify(meta.music)} ${JSON.stringify(video)}`);
    near(g.beat, S.beat, 1e-12, 'beat');
    assert.equal(g.meter, 4);
  }
});

test("the score: every composed pad starts on a bar line, every arpeggio on its subdivision, every accent on a beat", () => {
  for (const meta of [
    { scenes: 3, sceneDuration: 4, music: { mood: 'calm', tempo: '96' } },
    { scenes: 4, sceneDurations: [3, 5.2, 2.6, 4], music: { mood: 'playful', tempo: '100', lock: 'off' } },
    { scenes: 3, sceneDuration: 6, music: { mood: 'tense' } },
  ]) {
    const { R, S } = compose(meta, {}),
      g = R.beats.grid,
      onBar = t => g.downbeats.some(d => Math.abs(d - t) < 1e-6),
      onBeat = t => g.beats.some(b => Math.abs(b - t) < 1e-6);
    const pads = S.events.filter(e => e.type === 'pad'),
      arps = S.events.filter(e => e.type === 'arp');
    assert.ok(pads.length >= 2 && arps.length > 4, 'the score has pads and arpeggios');
    for (const e of pads) assert.ok(onBar(e.t), `pad at ${e.t} is on a bar line`);
    for (const e of S.events.filter(e => e.type === 'sub')) assert.ok(onBar(e.t), `sub at ${e.t}`);
    // an arpeggio note sits on a subdivision of the beat (rate steps per beat), humanised by at most 12 ms — never early
    const rate = 2;
    for (const e of arps) {
      const k = Math.floor((e.t * rate) / g.beat + 1e-9),
        hum = e.t - (k * g.beat) / rate;
      assert.ok(hum >= -1e-9 && hum < 0.012 + 1e-9, `arp at ${e.t}: ${hum * 1000} ms after its step`);
    }
    // the grid's accents are the score's: strength 1 on every chord (pad), 0.5 on the arpeggio's accented steps
    const strong = g.onsets.filter(o => o[1] === 1).map(o => o[0]);
    assert.deepEqual(strong, pads.map(e => +e.t.toFixed(6)), 'a strength-1 accent is a chord change');
    for (const o of g.onsets) assert.ok(onBeat(o[0]), `accent ${o[0]} on a beat`);
    for (const e of arps) {
      const k = Math.round(e.t / g.beat);
      if (Math.abs(e.t - k * g.beat) < 0.0125) assert.ok(g.onsets.some(o => Math.abs(o[0] - k * g.beat) < 1e-6), `an arp on beat ${k} is an accent of the grid`);
    }
  }
});

// a narrated video of three scenes: 4 s, 5 s, 4 s, at 120 BPM (lock=on keeps 120: four bars in the 8 s it assumes)
const NARRATED = {
  scenes: 3,
  title: 'Grid',
  style: 'flat',
  music: { mood: 'calm', tempo: '120' },
  narration: {
    scenes: [
      { duration: 4, words: [['Feel', 0.9, 1.2], ['the', 1.25, 1.35], ['drop', 1.4, 1.8], ['now.', 1.85, 2.3]] },
      { duration: 5, words: [['Tiny', 4.9, 5.2], ['molecules', 5.25, 5.95], ['lock.', 6.0, 6.4]] },
      { duration: 4, words: [['Half', 9.6, 9.9], ['a', 9.95, 10.0], ['beat.', 10.05, 10.5]] },
    ],
  },
};
const narrated = () => {
  const R = load({ meta: NARRATED });
  R.video({ scenes: scenes(3) });
  return R;
};

test('anchors: every head, scene-local and global, with #n, :arg, .end, ~ and offsets', () => {
  const R = narrated(),
    g = R.beats.grid;
  assert.equal(g.tempo, 120);
  // scene 2 runs 4 → 9 s: beats at 4, 4.5, …, 8.5; bar lines at 4 and 6 and 8
  assert.equal(R.timeOf(1, '@beat'), 0, "'@beat': the first beat at or after the scene's start");
  assert.equal(R.timeOf(1, '@beat#3'), 1);
  assert.equal(R.timeOf(1, '@beat#3+0.1'), 1.1);
  assert.equal(R.timeOf(1, '@beat#3.end'), 1.5, "'.end': when that beat gives way to the next");
  assert.equal(R.timeOf(1, '@bar'), 0);
  assert.equal(R.timeOf(1, '@bar#2'), 2);
  assert.equal(R.timeOf(1, '@bar#2.end-0.25'), 3.75);
  assert.equal(R.timeOf(1, '@half#2'), 0.25);
  assert.equal(R.timeOf(1, '@beat:2'), 0.5, "'@beat:2': the first beat 2 of a bar");
  assert.equal(R.timeOf(1, '@beat:4#2'), 3.5);
  assert.equal(R.timeOf(1, '@onset'), 0, 'the score: the chord change on the bar line');
  assert.equal(R.timeOf(1, '@onset#2'), 0.5, '…then the arpeggio’s accented step');
  assert.equal(R.timeOf(1, '@onset:1#2'), 2, "'@onset:1': only the strongest");
  // '~': the beat nearest to a word — "molecules" starts at 5.25 (scene-local 1.25): the beats around it are 1.0 and 1.5
  assert.equal(R.timeOf(1, '@beat~@molecules'), 1, 'a tie keeps the earlier beat');
  assert.equal(R.timeOf(1, '@beat~@molecules.end'), 2, '"molecules" ends at 5.95: the beat at 6 (local 2)');
  assert.equal(R.timeOf(1, '@bar~@lock+0.1'), 2.1, 'the bar line nearest to 6.0, plus the offset');
  // global: counted over the whole video, from 1
  assert.equal(R.timeAt('@beat#12'), 5.5);
  assert.equal(R.timeAt('@bar#4'), 6);
  assert.equal(R.timeAt('2:@bar#2'), 6);
  assert.equal(R.timeAt('@bar~3:@"beat"'), 10, "'~' at video level: a global time after it (the word \"beat\" at 10.05)");
  // a scene that does not start on a beat: scene 3 starts at 9; its first beat is 9 too (120 BPM), but its first bar is 10
  assert.equal(R.timeOf(2, '@bar'), 1);
  // the spoken word is still reachable, quoted
  assert.equal(R.timeOf(2, '@"beat"'), 1.05);
  assert.equal(R.timeOf(0, '@"drop"'), 1.4);
});

test('anchors: what cannot resolve fails with the count, the form or the remedy', () => {
  const R = narrated();
  assert.equal(message(() => R.timeOf(1, '@beat#11')), "scene 2: the anchor \"@beat#11\" names nothing: this scene has 10 '@beat' events (#1–#10)");
  // scene 3 says "beat": an author who meant the word is told how to write it
  assert.equal(message(() => R.timeOf(2, '@beat#9+0.1')), "scene 3: the anchor \"@beat#9+0.1\" names nothing: this scene has 8 '@beat' events (#1–#8) — the spoken word \"beat\" is '@\"beat\"#9+0.1'");
  assert.match(message(() => R.timeOf(1, '@bar#4')), /^scene 2: the anchor "@bar#4" names nothing: this scene has 3 '@bar' events \(#1–#3\)/);
  assert.match(message(() => R.timeAt('@bar#99')), /^the anchor "@bar#99" names nothing: the video has 7 '@bar' events \(#1–#7\)/);
  assert.match(message(() => R.timeOf(1, '@beat:5')), /'@beat:N' names a beat of the bar, 1–4 \(this music has 4 to the bar\)/);
  assert.match(message(() => R.timeOf(1, '@bar:2')), /'@bar' takes no ':2' \(it counts every bar line: '@bar#2'\)/);
  assert.match(message(() => R.timeOf(1, '@onset:loud')), /'@onset:S' keeps the onsets at least S strong, 0…1: '@onset:0\.8'/);
  assert.match(message(() => R.timeOf(1, '@onset#2.end')), /an onset is an instant and has no '\.end': write '@onset#2'/);
  // scene 1 says "drop": an author who meant the word is told how to write it
  assert.match(message(() => R.timeOf(0, '@drop')), /^scene 1: the anchor "@drop" needs sections, and the generative score has none .* — time the moment with '@bar#N' instead — the spoken word "drop" is '@"drop"'$/);
  assert.match(message(() => R.timeOf(0, '@drop+0.2')), /the spoken word "drop" is '@"drop"\+0\.2'$/);
  // …and after a '~' the fix is spelled in full: the whole anchor, with the word quoted
  assert.equal(
    message(() => R.timeOf(0, '@beat~@drop')),
    "scene 1: the anchor \"@drop\" (after the '~' of \"@beat~@drop\") needs sections, and the generative score has none without a form (its sections are the scenes: '@start'; `music: { form: 'auto' }` gives it an intro, a build, a drop and a landing) — time the moment with '@bar#N' instead — the spoken word \"drop\" is '@beat~@\"drop\"'",
  );
  assert.match(message(() => R.timeOf(0, '@bar~@drop.end+0.1')), /the spoken word "drop" is '@bar~@"drop"\.end\+0\.1'$/);
  assert.match(message(() => R.timeAt('@beat~1:@drop')), /the spoken word "drop" is '@beat~1:@"drop"'$/);
  assert.match(message(() => R.timeOf(1, '@beat~@dorp')), /^scene 2: the word anchor "@dorp" \(after the '~' of "@beat~@dorp"\) matches nothing/);
  assert.match(message(() => R.timeOf(1, '@drop')), /time the moment with '@bar#N' instead$/, 'scene 2 does not say "drop": no hint');
  assert.match(message(() => R.timeOf(0, '@section#2')), /needs sections/);
  assert.match(message(() => R.timeOf(1, '@beat#2~@lock')), /with '~' the head takes no '#2'/, "the engine's grammar still holds");
  // a word that is also a head: the head wins, and the build is told (warnings in the report)
  message(() => R.timeOf(0, '@drop+0'));
  const w = R.beats.report().warnings;
  assert.ok(w.some(l => /^scene 1: '@drop' is the music's drop, and this scene also says "drop" — '@"drop"' is the spoken word$/.test(l)), w.join('\n'));
});

test('a music file without a //@beats manifest: the beat anchors and S.pulse say how to make one', () => {
  const box = load.context({ meta: { scenes: 3, sceneDuration: 4, title: 'File', style: 'flat', music: { mood: 'calm', file: 'track.mp3' } } }),
    R = box.Reel;
  R.video({ scenes: scenes(3) });
  box.__SCENE_FILE__ = 'videos/file.scene.js';
  assert.equal(R.beats.grid, null);
  assert.equal(R.beats.has(), false);
  assert.equal(
    message(() => R.timeOf(1, '@beat#2')),
    'scene 2: the anchor "@beat#2" needs the beat grid of the music file: //@music file=track.mp3 has no //@beats manifest — run `reely beats videos/file.scene.js` (it measures the track and writes file.beats.json), then add //@beats file.beats.json to the meta block (or write the grid yourself: //@beats tempo=<bpm> offset=<s of the first downbeat>)',
  );
  assert.match(message(() => R.beats.at(1)), /^Reel\.beats\.at: this video needs the beat grid of the music file/);
  assert.deepEqual(load.plain(R.validate(R._video)), [], 'a video that never asks for the beat builds as before');
  const S = { i: 1, T: 5 };
  R.ext('beats').scene(S);
  assert.match(message(() => S.pulse), /^scene 2: S\.pulse: this video needs the beat grid of the music file: .*reely beats videos\/file\.scene\.js/);
  assert.equal(S.grid, null);
});

/** A manifest as tools/beats.py writes it (reely-beats/1), timing part only — what build.py embeds as __BEATS__. */
function manifest(o) {
  return Object.assign({ source: 'manifest', audio: 'loop.wav', duration: 4, tempo: 120, steady: true, offset: 0.05, meter: 4, beats: [], downbeats: [], onsets: [], sections: [] }, o);
}
function withBeats(data, meta) {
  const box = load.context({ meta: Object.assign({ scenes: 3, sceneDuration: 4, title: 'File', style: 'flat', music: { mood: 'calm', file: 'loop.wav' }, beats: 'loop.beats.json' }, meta) }),
    R = box.Reel;
  R.video({ scenes: scenes(R.SCENES) });
  box.__BEATS__ = data;
  R.beats.reset();
  return R;
}

test('a steady manifest: the fitted line over the span the tracker heard, looped with the track', () => {
  // a 4 s loop at 120 BPM whose first downbeat is at 0.05: the tracker heard beats 0.05 … 3.55 (with some jitter)
  const tracked = [0.05, 0.56, 1.04, 1.55, 2.06, 2.55, 3.04, 3.56],
    R = withBeats(manifest({ beats: tracked, downbeats: [0.05, 2.06], onsets: [[0.05, 1], [1.05, 0.6], [2.05, 1]], sections: [{ t: 0, label: 'start' }, { t: 2.05, label: 'drop' }] })),
    g = R.beats.grid;
  assert.equal(g.source, 'manifest');
  assert.deepEqual(load.plain(g.beats.slice(0, 8)), [0.05, 0.55, 1.05, 1.55, 2.05, 2.55, 3.05, 3.55], 'the line, not the jitter');
  // the video runs 12 s: the 4 s track plays three times, and its grid with it
  assert.deepEqual(load.plain(g.beats.slice(8, 10)), [4.05, 4.55]);
  assert.deepEqual(load.plain(g.downbeats.filter(t => t < 12)), [0.05, 2.05, 4.05, 6.05, 8.05, 10.05]);
  assert.deepEqual(load.plain(g.loop), { period: 4, passes: 3 });
  assert.equal(R.timeOf(1, '@beat'), 0.05, 'scene 2 starts at 4: its first beat is the second pass’s first');
  assert.equal(R.timeOf(2, '@drop'), 2.05, 'the drop of the third pass (10.05)');
  assert.equal(R.timeAt('@drop#2'), 6.05);
  assert.equal(R.timeAt('@section:start#2'), 4, "a section label picks: the track's start again at 4 s");
  assert.equal(R.timeOf(0, '@section'), 2.05, "'@section' skips the file's start / end labels");
  assert.equal(R.timeOf(1, '@onset:0.5#2'), 1.05);
  assert.equal(R.timeOf(0, '@drop.end'), 4, "a section ends where the next starts (here: the loop's start)");
  assert.match(message(() => R.timeOf(0, '@section:verse')), /no section label "verse": the labels are start, drop, break, change, end/);
  assert.match(message(() => R.timeOf(0, '@drop:big')), /'@drop' takes no ':big' — '@section:big' picks sections by label/);
  // the music's start is a section of every grid: a manifest that lists only its start, one that lists none, a declared
  // grid and the score — while '@section' and '@drop' still need a drop, break or change, and say where the start is
  for (const sections of [[{ t: 0, label: 'start' }], []]) {
    const S = withBeats(manifest({ beats: tracked, sections }));
    assert.equal(S.timeOf(0, '@section:start'), 0, `'@section:start' with sections ${JSON.stringify(sections)}`);
    assert.equal(S.timeAt('@section:start#3'), 8, '…at every pass of the 4 s loop');
    assert.equal(S.timeOf(1, '@section:start.end'), 4, 'a start section ends at the next pass');
    assert.equal(
      message(() => S.timeOf(0, '@section')),
      "scene 1: the anchor \"@section\" needs sections, and loop.wav lists none (tools/beats.py found no drop, break or change in it; its start is '@section:start') — time the moment with '@bar#N' instead",
    );
    assert.match(message(() => S.timeOf(0, '@drop')), /needs sections, and loop\.wav lists none .*its start is '@section:start'/);
  }
  const D = withBeats({ source: 'meta', tempo: 100, offset: 0, meter: 4, duration: 4.8 });
  assert.equal(D.timeAt('@section:start#2'), 4.8, 'a declared grid starts again with every pass of its track');
  assert.match(message(() => D.timeOf(0, '@section:drop')), /needs sections, and this beat grid lists none/);
  assert.equal(narrated().timeOf(0, '@section:start'), 0, 'the score starts at 0');
  // a track as long as the video does not loop: its grid ends with it
  const once = withBeats(manifest({ beats: tracked, duration: 12, onsets: [[0.05, 1]] }));
  assert.equal(once.beats.grid.loop, null);
  assert.ok(once.beats.grid.beats.every(t => t < 3.6 + 1e-9), 'no beats past the ones the tracker heard');
});

test('an unsteady manifest keeps the tracked beats; a pulseless one keeps only its onsets; a declared grid is a line', () => {
  const R = withBeats(manifest({ steady: false, tempo: 100, beats: [0.3, 0.9, 1.5, 2.2, 2.8, 3.5], downbeats: [0.3, 2.8], onsets: [[0.3, 1]] }));
  assert.deepEqual(load.plain(R.beats.grid.beats.slice(0, 6)), [0.3, 0.9, 1.5, 2.2, 2.8, 3.5]);
  assert.equal(R.beats.at(1.6).beatInBar, 3);
  assert.equal(R.beats.at(2.9).beatInBar, 1);
  assert.equal(R.beats.at(0.1).bar, -1, 'before the first bar line: a pickup');
  const P = withBeats(manifest({ steady: false, tempo: null, beats: [], downbeats: [], onsets: [[0.4, 0.9], [1.7, 0.5]], why: 'no clear pulse (confidence 0.08)' }));
  assert.equal(P.beats.grid, null);
  assert.equal(P.timeOf(0, '@onset#2'), 1.7, 'the hits still anchor');
  assert.equal(P.timeOf(1, '@onset'), 0.4, '…looped with the track');
  assert.match(message(() => P.timeOf(0, '@beat')), /needs a beat, and loop\.wav has none: `reely beats` found no steady pulse in it \(no clear pulse \(confidence 0\.08\)\) — time the moment on its hits/);
  const M = withBeats({ source: 'meta', tempo: 90, offset: 0.25, meter: 3, duration: 5 });
  assert.equal(M.beats.grid.source, 'meta');
  assert.deepEqual(load.plain(M.beats.grid.beats.slice(0, 4)), [0.25, 0.916667, 1.583333, 2.25]);
  assert.deepEqual(load.plain(M.beats.grid.downbeats.slice(0, 3)), [0.25, 2.25, 4.25]);
  assert.equal(M.beats.grid.beats[8], 5.25, 'after 5 s the declared track loops: its grid starts again from its offset');
});

test('Reel.beats.at / next / prev / nearest / snap / count / pulse / drive', () => {
  const R = narrated(),
    B = R.beats; // before boot: the API object
  const a = load.plain(B.at(6.125));
  assert.deepEqual(Object.keys(a).sort(), ['bar', 'barPhase', 'beat', 'beatInBar', 'index', 'onset', 'phase', 'pulse']);
  assert.equal(a.index, 12);
  assert.equal(a.beat, 12);
  assert.equal(a.bar, 3);
  assert.equal(a.beatInBar, 1);
  near(a.phase, 0.25, 1e-9, 'phase');
  near(a.barPhase, 0.0625, 1e-9, 'barPhase');
  near(a.pulse, Math.exp(-0.125 / 0.125), 1e-9, 'pulse: e^(−dt / a quarter beat)');
  near(a.onset, Math.exp(-1), 1e-9, 'the chord change at 6 still rings');
  assert.equal(B.at(6).pulse, 1, '1 on the beat');
  assert.equal(B.next(6), 6.5);
  assert.equal(B.next(6, 'bar'), 8);
  assert.equal(B.prev(6.4), 6);
  assert.equal(B.prev(6.4, 'half'), 6.25);
  assert.equal(B.nearest(6.3), 6.5);
  assert.equal(B.nearest(6.25), 6, 'a tie keeps the earlier');
  assert.equal(B.snap(7.1, 'bar'), 8);
  assert.equal(B.snap(7.1), 7);
  assert.equal(B.snap(7.1, 'half'), 7);
  assert.equal(B.count(0, 4), 8, 'beats in [0, 4)');
  assert.equal(B.count(0, 4, 'bar'), 2);
  assert.equal(B.count(4, 13, 'half'), 36);
  assert.equal(B.count('2:@start', '2:@end'), 10, 'time specs work too');
  near(B.pulse(6.25, { sub: 'bar', decay: 0.5 }), Math.exp(-0.5), 1e-9, 'a bar pulse with its own decay');
  near(B.pulse(6.45, { attack: 0.1 }), Math.max(Math.exp(-0.45 / 0.125), 0.5 * 0.5 * (3 - 2 * 0.5)), 1e-9, 'attack rises into the next beat');
  near(B.pulse(6.03, { sub: 'onset' }), Math.exp(-0.03 / 0.125), 1e-9, 'an onset pulse carries its strength (1 on a chord)');
  near(B.pulse(6.53, { sub: 'onset' }), 0.5 * Math.exp(-0.03 / 0.125), 1e-9, '…0.5 on an arpeggio accent');
  assert.equal(B.drive(100, 6, 0.06), 106, 'scale by 6 % on the beat');
  near(B.drive(100, 6.125, 0.06), 100 * (1 + 0.06 * Math.exp(-1)), 1e-9, '…decaying');
  assert.equal(B.drive(10, 6, { amount: 4, mode: 'add' }), 14);
  assert.equal(B.drive(10, 6, null), 10, 'no spec: the value as it is');
  assert.equal(B.drive(10, 6, 0), 10);
  assert.match(message(() => B.drive(1, 6, 'big')), /the pulse spec "big" must be an amount \(0\.06: 6 % on every beat\) or \{ amount, mode/);
  assert.match(message(() => B.drive(1, 6, { mode: 'mul' })), /must be an amount/);
  assert.match(message(() => B.pulse(6, { sub: 'bars' })), /sub "bars" is not one of 'beat', 'bar', 'half', 'onset'/);
  assert.match(message(() => B.next(6, 'measure')), /the unit "measure" is not one of 'beat', 'bar', 'half'/);
  assert.match(message(() => B.at('soon')), /cannot read the time "soon"/);
  // pure: the same T, the same answer, whatever was asked before
  const once = load.plain(B.at(9.37));
  B.at(2);
  B.pulse(11, { sub: 'half' });
  assert.deepEqual(load.plain(B.at(9.37)), once);
});

test('boot: Reel.beats stays the director’s array (indices, length, JSON) and carries the grid’s functions', () => {
  const R = narrated(),
    arr = [{ i: 0, id: 'hook' }, { i: 1, id: 'why' }, { i: 2, id: 'end' }];
  R.ext('beats').boot({ beats: arr });
  assert.equal(arr.length, 3);
  assert.equal(arr[1].id, 'why');
  assert.equal(JSON.stringify(arr), '[{"i":0,"id":"hook"},{"i":1,"id":"why"},{"i":2,"id":"end"}]', 'record.py reads it as before');
  assert.deepEqual(Object.keys(arr), ['0', '1', '2'], 'nothing enumerable was added');
  assert.equal(arr.at(6).pulse, 1, "'at' is the grid's, not Array.prototype.at");
  assert.equal(arr.grid.tempo, 120);
  assert.equal(arr.next(6, 'bar'), 8);
  assert.equal(R.ext('beats').at(6).bar, 3, 'Reel.ext("beats") carries the API too');
});

test('a scene: S.pulse, S.beatPhase, S.barPhase, S.grid and S.drive read the global time S.T', () => {
  const R = narrated(),
    S = { i: 1, T: 6.125, beat: { id: 'director' } };
  R.ext('beats').scene(S);
  near(S.pulse, Math.exp(-1), 1e-9, 'S.pulse');
  near(S.beatPhase, 0.25, 1e-9, 'S.beatPhase');
  near(S.barPhase, 0.0625, 1e-9, 'S.barPhase');
  assert.equal(S.grid.tempo, 120);
  near(S.drive(2, 0.1), 2 * (1 + 0.1 * Math.exp(-1)), 1e-9, 'S.drive');
  assert.equal(S.beat.id, 'director', 'S.beat is left alone');
  S.T = 8;
  assert.equal(S.pulse, 1, 'a getter: it follows S.T');
  assert.equal(S.barPhase, 0);
  const own = { i: 0, T: 0, pulse: 'mine' };
  R.ext('beats').scene(own);
  assert.equal(own.pulse, 'mine', 'a property the scene already has is never replaced');
});

test('the report: cuts off the bar grid, the wrap of a loop, the heads a video uses', () => {
  const R = narrated();
  let r = R.beats.report();
  assert.deepEqual(load.plain(r.uses), []);
  assert.deepEqual(load.plain(r.offGrid), [{ scene: 3, t: 9, off: 1, to: 8 }], 'scene 2 → 3 at 9 s: a beat, but not a bar line (8 and 10)');
  R.timeOf(1, '@bar#2');
  r = R.beats.report('beat');
  assert.deepEqual(load.plain(r.uses), ['bar']);
  assert.deepEqual(load.plain(r.offGrid), [], 'on the beat grid every cut lands');
  // a loop: the wrap (the last frame → the first) is judged too; 3 × 3.3 s = 9.9 s is not whole bars of 120 BPM
  const L = load({ meta: { scenes: 3, sceneDuration: 3.3, title: 'Loop', style: 'flat', loop: 'on', music: { mood: 'calm', tempo: '120', lock: 'off' } } });
  L.video({ scenes: scenes(3) });
  const off = load.plain(L.beats.report().offGrid);
  assert.deepEqual(off.map(o => o.scene), [2, 3, 'wrap']);
  near(off[2].off, -0.1, 1e-9, 'the wrap is 0.1 s short of the bar line at 10 s');
  // the locked score puts whole bars in every //@sceneDuration scene: nothing is off
  const K = load({ meta: { scenes: 3, sceneDuration: 3.3, title: 'Locked', style: 'flat', loop: 'on', music: { mood: 'calm', tempo: '120' } } });
  K.video({ scenes: scenes(3) });
  assert.deepEqual(load.plain(K.beats.report().offGrid), []);
});

test("record.py's scene cache: a video that reads the grid depends on it; one that does not stays as it was", () => {
  const make = (tempo, scenesOf) => {
    const R = load({ meta: { scenes: 3, sceneDuration: 4, title: 'Cache', style: 'flat', music: { mood: 'calm', tempo: String(tempo), lock: 'off' } } });
    R.video({ scenes: scenesOf() });
    return R.ext('beats');
  };
  const plain = () => scenes(3),
    quoted = () => scenes(3).map(s => Object.assign(s, { anyKey: { at: '@"beat"' } })),
    anchored = () => scenes(3).map((s, i) => (i === 1 ? Object.assign(s, { anyKey: { at: '@beat#3-0.1' } }) : s)),
    pulsing = () => scenes(3).map((s, i) => (i === 2 ? Object.assign(s, { draw: (ctx, S) => S.pulse }) : s));
  assert.equal(make(120, plain).fingerprint(0), '', 'no grid read: nothing appended');
  assert.equal(make(120, quoted).fingerprint(1), '', "the quoted word '@\"beat\"' is a word, not the grid");
  const a = make(120, anchored),
    b = make(100, anchored);
  assert.ok(a.fingerprint(0).startsWith('["beats","score",120'), a.fingerprint(0));
  assert.equal(a.fingerprint(0), a.fingerprint(2), 'every scene: video-level times and tracks cross the cuts');
  assert.notEqual(a.fingerprint(1), b.fingerprint(1), 'a new tempo moves the anchor: the scene is drawn again');
  assert.notEqual(make(120, pulsing).fingerprint(0), '', 'S.pulse in a draw() reads the grid');
  assert.equal(make(120, anchored).fingerprint(1), a.fingerprint(1), 'the same grid, the same key');
});
