/**
 * arrange.test.js — modules/arrange.js and its score in audio.js: the arranged score is data, the same every time; its
 * sections sit on bar lines; the harmony resolves home (a loop's turns back to its first chord at the seam: V → I); the
 * motif returns; a loop's tempo bends to whole bars (//@music fit); and a video that does not opt in composes exactly as
 * before. Run with `reely selftest arrange` (or `node --test tests/unit/arrange.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const plain = load.plain;
function session(meta, video = {}, n = 4, sd = 6.3) {
  const box = load.context({ meta: Object.assign({ title: 'A', style: 'flat', scenes: n, sceneDuration: sd }, meta), files: ['styles/_kit.js', 'styles/flat.js'] }),
    R = box.Reel;
  R.video(Object.assign({ scenes: Array.from({ length: R.SCENES }, (_, i) => ({ bg: 'day', title: 'Scene ' + (i + 1) })) }, video));
  const beats = R.director.plan('Arr', R._video.beats, { seed: 1, scenes: R.SCENES, sceneDuration: R.SCENE_DUR, durations: R.SCENE_DURS });
  R.audio.init({ meta: box.__VIDEO_META__, style: R.styles.flat, video: R._video, beats, duration: R.DURATION, sceneDuration: R.SCENE_DUR, sceneStarts: R.SCENE_STARTS, words: [], seed: 1 });
  return { R, S: R.audio.session, D: R.audio.describe() };
}
const music = (mood, extra) => Object.assign({ mood, key: 'A', tempo: '112' }, extra);

test('the arranged score is the same data every time, and different from the classic one', () => {
  const a = session({ music: music('playful', { arrange: 'on' }) }),
    b = session({ music: music('playful', { arrange: 'on' }) });
  assert.deepEqual(plain(a.S.events), plain(b.S.events), 'two sessions of one video compose the same events');
  for (const t of ['drum', 'bass', 'lead', 'pad']) assert.ok(a.D.byType[t] > 0, `it plays ${t}`);
  const c = session({ music: music('playful') });
  assert.equal(c.D.arrangement, null);
  assert.ok(!c.D.byType.drum && !c.D.byType.bass && !c.D.byType.lead, 'without arrange=on: no kit, no bass line, no motif');
  assert.equal(c.D.subtle, false, 'and the classic effects');
  assert.equal(a.D.subtle, true, 'arrange=on brings the soft effects palette');
});

test('a video that does not opt in composes exactly as before (arrange=off is the classic score)', () => {
  const a = session({ music: music('wonder') }),
    b = session({ music: music('wonder', { arrange: 'off' }) });
  assert.deepEqual(plain(a.S.events), plain(b.S.events));
  assert.equal(a.S.tempo, b.S.tempo);
});

test('sections start on bar lines, in order, from bar 0; every mood has its feel', () => {
  const feels = { dreamy: 'float', calm: 'float', playful: 'bounce', upbeat: 'bounce', wonder: 'glow', tense: 'pulse', tech: 'drive' };
  for (const mood of Object.keys(feels)) {
    const { S, D } = session({ music: music(mood, { arrange: 'on' }) }, {}, 12, 7),
      bar = S.beat * 4,
      A = D.arrangement;
    assert.equal(A.feel, feels[mood], `${mood} → ${feels[mood]}`);
    assert.equal(A.sections[0].bar, 0);
    A.sections.forEach((s, k) => {
      assert.ok(Math.abs(s.t / bar - s.bar) < 1e-6, `${mood}: ${s.name} on bar ${s.bar}`);
      if (k) assert.ok(s.bar > A.sections[k - 1].bar);
    });
    assert.ok(A.sections.some(s => s.name === 'drop'), `${mood}: a drop`);
    assert.equal(A.sections[A.sections.length - 1].name, 'outro');
  }
});

test('the drop follows the tension curve', () => {
  const { R, S, D } = session({ music: music('wonder', { arrange: 'on' }) }, { tension: [[0, 0.1], ['9:0', 1], ['12:@end', 0.2]] }, 12, 7),
    bar = S.beat * 4,
    drop = D.arrangement.sections.filter(s => s.name === 'drop').map(s => s.bar),
    peak = Math.floor(R.SCENE_STARTS[8] / bar);
  assert.ok(drop.some(b => Math.abs(b - peak) <= 1), `a drop on the peak's bar (${peak}): ${drop}`);
});

test('the harmony resolves home — a loop turns back to its first chord at the seam (V → I)', () => {
  const one = session({ music: music('playful', { arrange: 'on' }) }).S.chords,
    loop = session({ loop: 'on', music: music('playful', { arrange: 'on' }) }).S.chords;
  assert.equal(one[0].deg, 1);
  assert.equal(one[one.length - 1].deg, 1, 'the last bar of a video is the tonic');
  assert.equal(loop[0].deg, 1, "a loop's first bar is the tonic…");
  assert.ok([4, 5].includes(loop[loop.length - 1].deg), `…and its last bar leads back into it (IV or V): ${loop[loop.length - 1].deg}`);
});

test('the motif returns: every full statement plays the same rhythm and the same scale steps', () => {
  const { R } = session({ music: music('wonder', { arrange: 'on' }) }, {}, 12, 7);
  const m = R.arrange.motif(12345),
    m2 = R.arrange.motif(12345);
  assert.deepEqual(plain(m), plain(m2));
  assert.equal(m.steps.length, m.onsets.length);
  assert.ok([0, 7].includes(m.steps[m.steps.length - 1]), 'it lands home');
  const RR = R.arrange,
    a = RR.compose({ bars: 16, beat: 0.5, key: 0, seed: 9, loop: false, mood: 'wonder', music: () => R.audio.MOODS.wonder, SCALES: R.audio.SCALES, CHORDS: R.audio.CHORDS, degree: (sc, n) => sc[((n % 7) + 7) % 7] + 12 * Math.floor(n / 7), peak: null });
  const bar = 2,
    verse = a.sections.find(s => s.name === 'verse'),
    rhythm = b => a.events.filter(e => e.type === 'lead' && e.t >= b * bar && e.t < (b + 2) * bar && e.gain > 0).map(e => +((e.t - b * bar) % (2 * bar)).toFixed(3));
  const first = rhythm(verse.bar);
  assert.ok(first.length >= 3, 'the verse states the motif');
  const drop = a.sections.find(s => s.name === 'drop');
  const inDrop = rhythm(drop.bar).filter((x, i, l) => l.indexOf(x) === i);
  assert.deepEqual(inDrop, first.filter((x, i, l) => l.indexOf(x) === i), 'the drop plays the same rhythm');
});

test('auto sections: short scores, loops without an intro, long scores with two drops', () => {
  const A = session({ music: music('playful', { arrange: 'on' }) }).R.arrange;
  assert.deepEqual(plain(A.auto(3, {})), [[0, 'verse']]);
  const loop = A.auto(12, { loop: true });
  assert.equal(loop[0][1], 'verse', 'a loop opens on its verse');
  assert.equal(loop[loop.length - 1][1], 'outro');
  const long = A.auto(36, { peak: 23 });
  assert.equal(long.filter(r => r[1] === 'drop').length >= 2, true, `two drops in a long score: ${JSON.stringify(long)}`);
  assert.ok(long.some(r => r[1] === 'breakdown'), 'and a breakdown');
});

test("a loop's tempo bends to a whole number of bars (fit) — never outside a loop, never against fit=off", () => {
  // 3 scenes × 3.3 s = 9.9 s at 118 BPM is 4.87 bars → 5 bars: 121.2 BPM
  const durs = { durations: [3.3, 3.3, 3.3] };
  const fit = session(Object.assign({ loop: 'on', music: music('tech', { arrange: 'on', tempo: '118', lock: 'off' }) }, durs), {}, 3, 3.3),
    bars = (fit.R.DURATION * fit.S.tempo) / 240;
  assert.ok(Math.abs(bars - Math.round(bars)) < 1e-9, `whole bars: ${bars}`);
  assert.ok(Math.abs(fit.S.tempo - 118) < 6, `a small bend: ${fit.S.tempo}`);
  const free = session(Object.assign({ music: music('tech', { arrange: 'on', tempo: '118', lock: 'off' }) }, durs), {}, 3, 3.3);
  assert.equal(free.S.tempo, 118, 'not a loop: as written');
  const off = session(Object.assign({ loop: 'on', music: music('tech', { arrange: 'on', tempo: '118', lock: 'off', fit: 'off' }) }, durs), {}, 3, 3.3);
  assert.equal(off.S.tempo, 118, 'fit=off: as written');
  const classic = session(Object.assign({ loop: 'on', music: music('tech', { tempo: '118', lock: 'off' }) }, durs), {}, 3, 3.3);
  assert.equal(classic.S.tempo, 118, 'a classic loop keeps its tempo (fit is opt-in there)');
  const asked = session(Object.assign({ loop: 'on', music: music('tech', { tempo: '118', lock: 'off', fit: 'on' }) }, durs), {}, 3, 3.3);
  assert.ok(Math.abs((asked.R.DURATION * asked.S.tempo) / 240 - 5) < 1e-9, 'fit=on on the classic score');
  assert.equal(asked.R.audio.grid().tempo, asked.S.tempo, 'the beat grid reads the same tempo');
});

test('music.arrange validates its keys', () => {
  const box = load.context({ meta: { title: 'A', style: 'flat', scenes: 2, sceneDuration: 4, music: music('playful') }, files: ['styles/_kit.js', 'styles/flat.js'] }),
    R = box.Reel;
  R.video({ scenes: [{ bg: 'day' }, { bg: 'day' }], music: { arrange: { feel: 'bounse', drums: 3, sectons: 'auto' } } });
  const p = R.validate(R._video).join('\n');
  assert.match(p, /no feel 'bounse' — did you mean 'bounce'/);
  assert.match(p, /drums: the kit's level 0…2/);
  assert.match(p, /no key 'sectons' — did you mean 'sections'/);
});
