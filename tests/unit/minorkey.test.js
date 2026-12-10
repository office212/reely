/**
 * minorkey.test.js — //@music key=Am: a minor key in the generative score. The root is the note (A), and a mood whose
 * scale is major-family (major, lydian, mixolydian) plays as the natural minor on it; a minor-family mood (tense, tech)
 * and a written scale= keep their own; a major key composes exactly as before. Run with `reely selftest minorkey`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const plain = load.plain;
function session(music, video = {}) {
  const box = load.context({ meta: { title: 'A', style: 'flat', scenes: 4, sceneDuration: 6.3, music }, files: ['styles/_kit.js', 'styles/flat.js'] }),
    R = box.Reel;
  R.video(Object.assign({ scenes: Array.from({ length: R.SCENES }, (_, i) => ({ bg: 'day', title: 'Scene ' + (i + 1) })) }, video));
  const beats = R.director.plan('Minor', R._video.beats, { seed: 1, scenes: R.SCENES, sceneDuration: R.SCENE_DUR, durations: R.SCENE_DURS });
  R.audio.init({ meta: box.__VIDEO_META__, style: R.styles.flat, video: R._video, beats, duration: R.DURATION, sceneDuration: R.SCENE_DUR, sceneStarts: R.SCENE_STARTS, words: [], seed: 1 });
  return R.audio.session;
}
const A_MINOR = new Set([9, 11, 0, 2, 4, 5, 7]);
const pitches = S => S.events.filter(e => ['pad', 'arp', 'sub', 'bass', 'lead'].includes(e.type)).flatMap(e => e.notes || (e.note != null ? [e.note] : [])).map(n => ((n % 12) + 12) % 12);

test('key=Am: the score is on A, in A natural minor', () => {
  for (const mood of ['wonder', 'playful', 'calm', 'dreamy', 'upbeat']) {
    const S = session({ mood, key: 'Am', tempo: '100' });
    assert.equal(S.key, 9, `${mood}: the root is A`);
    assert.ok(S.sceneMusic.every(m => m.scale === 'minor'), `${mood}: every scene plays the minor scale`);
    const out = pitches(S).filter(pc => !A_MINOR.has(pc));
    assert.ok(pitches(S).length > 10 && !out.length, `${mood}: every note is in A minor (outside: ${[...new Set(out)]})`);
    assert.ok(pitches(S).includes(0), `${mood}: the minor third (C) sounds`);
  }
});

test('Am is A with scale=minor; arrange=on plays the minor key too', () => {
  assert.deepEqual(plain(session({ mood: 'wonder', key: 'Am', tempo: '100' }).events), plain(session({ mood: 'wonder', key: 'A', scale: 'minor', tempo: '100' }).events));
  const S = session({ mood: 'playful', key: 'Am', tempo: '112', arrange: 'on' }),
    out = pitches(S).filter(pc => !A_MINOR.has(pc));
  assert.ok(!out.length, `arranged: every pitched note in A minor (outside: ${[...new Set(out)]})`);
});

test('a minor mood and a written scale keep their own; a major key is unchanged', () => {
  const T = session({ mood: 'tense', key: 'Em', tempo: '90' }).sceneMusic.map(m => m.scale);
  assert.ok(T.includes('phrygian') && T.every(s => ['phrygian', 'dorian', 'minor', 'harmonic'].includes(s)), `tense stays phrygian (a scene the director gives another mood plays it in minor): ${T}`);
  const W = session({ mood: 'wonder', key: 'Dm', scale: 'dorian', tempo: '90' }).sceneMusic.map(m => m.scale);
  assert.ok(W.includes('dorian') && !W.includes('lydian') && !W.includes('major'), `a written scale wins on the video's mood: ${W}`);
  const S = session({ mood: 'wonder', key: 'A', tempo: '100' });
  assert.equal(S.minor, false);
  assert.ok(S.sceneMusic.some(m => m.scale === 'lydian') && !S.sceneMusic.some(m => m.scale === 'minor'), 'A wonder is still A lydian, no scene turned minor');
  assert.equal(session({ mood: 'wonder', key: 'F#m', tempo: '100' }).key, 6, 'F#m: the root is F#');
  assert.equal(session({ mood: 'wonder', key: 'Ebm', tempo: '100' }).key, 3, 'Ebm: the root is Eb');
});
