/**
 * musicform.test.js — modules/musicform.js and the score it shapes (audio.js compose), as data: the automatic form from the
 * tension curve and from the director's arc, written forms and a scene's own section, the declared silence before a drop,
 * what each section does to the bars (pad, filter, arpeggio, sub, the riser and the impact), the '@drop' and '@section:'
 * anchors on the generative score, one-line problems with their spelling — and a video without a form composes exactly
 * as before. Run with `reely selftest musicform`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const plain = e => JSON.parse(JSON.stringify(e));
const META = { scenes: 6, sceneDuration: 8, title: 'Form', style: 'flat', music: { mood: 'wonder', tempo: '96' } }; // lock=on: 90 BPM, a bar 2.667 s
const scenes = (n = 6, more = {}) => Array.from({ length: n }, (_, i) => Object.assign({ bg: 'day', title: 'A', draw() {} }, more[i] || {}));
function session(video, meta = META, words = []) {
  const box = load.context({ meta, files: ['styles/_kit.js', 'styles/flat.js'] }),
    R = box.Reel;
  R.video(Object.assign({ scenes: scenes(R.SCENES) }, video));
  const beats = R.director.plan('Form', R._video.beats, { seed: 1, scenes: R.SCENES, sceneDuration: R.SCENE_DUR, durations: R.SCENE_DURS });
  R.audio.init({ meta: box.__VIDEO_META__, style: R.styles.flat, video: R._video, beats, duration: R.DURATION, sceneDuration: R.SCENE_DUR, sceneStarts: R.SCENE_STARTS, words, seed: 1 });
  return { R, S: R.audio.session };
}
const problems = (video, meta = META) => {
  const R = load({ meta, files: ['styles/_kit.js', 'styles/flat.js'] });
  R.video(Object.assign({ scenes: scenes(R.SCENES) }, video));
  return R.validate(R._video);
};
const names = f => f.sections.map(s => [s.name, s.bar]);

test('auto from the tension curve: the drop on the bar line nearest the peak, the build on the climb, an intro and a landing', () => {
  const { R, S } = session({ tension: 'rise-break-release', music: { form: 'auto' } }),
    bar = S.beat * 4,
    F = R.audio.describe().form;
  assert.equal(F.source, 'tension');
  assert.deepEqual(plain(F.sections.map(s => s.name)), ['intro', 'build', 'drop', 'landing']);
  const drop = F.sections[2];
  assert.equal(drop.bar, Math.round((0.64 * R.DURATION) / bar), 'the peak of rise-break-release is at 0.64 of the video');
  for (const s of F.sections) assert.ok(Math.abs(s.t / bar - Math.round(s.t / bar)) < 1e-6, `${s.name} starts on a bar line`);
  const build = F.sections[1].endBar - F.sections[1].bar;
  assert.ok(build >= 2 && build <= 4, `the build runs 2–4 bars: ${build}`);
  assert.ok(F.sections[2].endBar - drop.bar >= 2, 'the drop holds at least 2 bars');
  assert.deepEqual(plain(F.drops), [drop.t]);
});

test("auto from the director's arc: the drop where the most intense scene (the turn) starts", () => {
  const meta = Object.assign({}, META, { scenes: 10 }),
    { R, S } = session({ music: { form: 'auto' } }, meta),
    F = R.audio.describe().form,
    turn = R.director.plan('Form', null, { scenes: 10, sceneDuration: 8 }).findIndex(b => b.id === 'turn');
  assert.equal(F.source, 'arc');
  const drop = F.sections.find(s => s.name === 'drop');
  assert.equal(drop.bar, Math.round(R.SCENE_STARTS[turn] / (S.beat * 4)), 'on the bar line nearest the turn');
});

test('written sections and a scene that pins its own section (on its word, on the nearest bar line)', () => {
  const { R } = session({ music: { form: [['@start', 'intro'], ['2:0', 'build'], ['4:0', 'drop'], ['5:0', 'landing']] } });
  assert.deepEqual(plain(names(R.audio.describe().form)), [['intro', 0], ['build', 3], ['drop', 9], ['landing', 12]]);
  const s2 = session({ music: { form: [['@start', 'intro'], ['2:0', 'build'], ['4:0', 'drop']] }, scenes: scenes(6, { 3: { form: { section: 'drop', at: 3 } } }) });
  assert.deepEqual(plain(names(s2.R.audio.describe().form)), [['intro', 0], ['build', 3], ['drop', 10]], "the scene's own drop (24 + 3 s → bar 10) replaces the video's inside that scene");
  const s3 = session({ scenes: scenes(6, { 2: { form: 'build' }, 4: { form: 'landing' } }) });
  assert.deepEqual(plain(names(s3.R.audio.describe().form)), [['build', 6], ['landing', 12]], 'scenes alone write a form too');
  // a scene that pins the drop of an automatic form moves the whole form with it: one drop, the build before it
  const free = session({ tension: 'rise-break-release', music: { form: 'auto' } }).R.audio.describe().form,
    pinned = session({ tension: 'rise-break-release', music: { form: 'auto' }, scenes: scenes(6, { 2: { form: { section: 'drop', at: 2 } } }) }).R.audio.describe().form,
    dt = 7 - free.sections[2].bar; // scene 3 starts at 16 s: 18 s is bar 7
  assert.deepEqual(plain(pinned.sections.map(s => s.name)), ['intro', 'build', 'drop', 'landing']);
  assert.deepEqual(plain(pinned.sections.slice(1).map(s => s.bar)), plain(free.sections.slice(1).map(s => s.bar + dt)));
  assert.equal(pinned.drops.length, 1);
});

test('the silence before a drop: a declared mute of the music bus (or of all), ending as the drop lands', () => {
  const { S } = session({ music: { form: { sections: [[0, 'intro'], ['3:0', 'build'], ['4:0', 'drop']], silence: 'beat' } } }),
    drop = S.form.drops[0];
  assert.equal(S.form.silences.length, 1);
  const m = S.mutes.find(x => x.form);
  assert.ok(m && m.bus === 'music', 'the silence is a mute of the music bus');
  assert.ok(Math.abs(m.t0 - (drop - S.beat)) < 1e-5 && Math.abs(m.t1 - (drop - 0.005)) < 1e-6, `one beat before the drop: ${m.t0}–${m.t1} (drop ${drop})`);
  assert.equal(S.auto.music, true, 'the music bus is automated (its reverb muted with it)');
  const all = session({ music: { form: { sections: [[0, 'intro'], ['3:0', 'build'], ['4:0', 'drop']], silence: 'half', hush: 'all' } } }).S;
  assert.equal(all.mutes.find(x => x.form).bus, 'master', "hush: 'all' mutes the whole mix");
  assert.ok(Math.abs(all.form.silences[0].t1 + 0.005 - all.form.silences[0].t0 - all.beat / 2) < 1e-5, 'half a beat');
  const none = session({ music: { form: { sections: [[0, 'intro'], ['4:0', 'drop']], silence: false } } }).S;
  assert.equal(none.form.silences.length, 0);
  assert.ok(!none.mutes.length);
});

test('the sections shape the bars: a dark sparse intro, a build that opens and doubles, a full drop with an impact, a calmer landing', () => {
  const { S } = session({ music: { form: [[0, 'intro'], ['3:0', 'build'], ['4:0', 'drop'], ['5:0', 'landing']] } }),
    off = session({}).S,
    bar = S.beat * 4,
    F = S.form,
    sec = name => F.sections.find(s => s.name === name),
    pads = S.events.filter(e => e.type === 'pad'),
    pad = name => pads.filter(e => e.section === name);
  assert.ok(pads.every(e => e.section), 'every bar carries its section');
  const mean = (l, k) => l.reduce((s, e) => s + e[k], 0) / l.length;
  assert.ok(mean(pad('drop'), 'cutoff') > 1.6 * mean(pad('intro'), 'cutoff'), 'the drop is brighter than the intro');
  assert.ok(mean(pad('drop'), 'gain') > mean(pad('intro'), 'gain') && mean(pad('drop'), 'gain') > mean(pad('landing'), 'gain'), 'and louder than the intro and the landing');
  const cut = pad('build').map(e => e.cutoff);
  assert.ok(cut.every((c, k) => !k || c >= cut[k - 1] * 0.9) && cut[cut.length - 1] > cut[0], 'the build opens the filter');
  const subs = S.events.filter(e => e.type === 'sub'),
    inside = (e, s) => e.t >= s.t - 1e-6 && e.t < s.end - 1e-6;
  assert.equal(subs.filter(e => inside(e, sec('intro'))).length, 0, 'no sub in the intro');
  assert.ok(subs.filter(e => inside(e, sec('drop'))).every(e => e.pulse >= 1), 'the sub pumps in the drop');
  assert.ok(subs.filter(e => inside(e, sec('landing'))).every(e => e.pulse === 0), 'and rests in the landing');
  const arps = S.events.filter(e => e.type === 'arp'),
    lastBuild = arps.filter(e => e.t >= sec('drop').t - bar - 1e-6 && e.t < sec('drop').t),
    oneBar = arps.filter(e => e.t >= sec('build').t && e.t < sec('build').t + bar);
  assert.ok(lastBuild.length > oneBar.length, `the build's last bar doubles its arpeggio: ${lastBuild.length} notes against ${oneBar.length}`);
  const perBar = (l, s) => l.filter(e => inside(e, s)).length / (s.endBar - s.bar);
  assert.ok(perBar(arps, sec('drop')) > perBar(arps, sec('intro')), 'the drop plays a denser arpeggio than the intro');
  const riser = S.events.find(e => e.type === 'riser'),
    impact = S.events.find(e => e.type === 'impact'),
    hush = F.silences[0];
  assert.ok(riser && Math.abs(riser.t + riser.dur - hush.t0) < 1e-5 && riser.t >= sec('build').t, `a riser over the build's last bar up to the silence: ${riser && riser.t}+${riser && riser.dur}`);
  assert.ok(impact && Math.abs(impact.t - sec('drop').t) < 1e-9 && impact.notes.length >= 3, 'an impact on the drop, in its chord');
  // the effects of the picture are left alone
  const fx = l => plain(l.filter(e => e.type === 'fx').map(e => [e.t, e.fx]));
  assert.deepEqual(fx(S.events), fx(off.events));
  const quiet = session({ music: { form: { sections: [[0, 'intro'], ['3:0', 'build'], ['4:0', 'drop']], riser: false, impact: false } } }).S;
  assert.ok(!quiet.events.some(e => e.type === 'riser' || e.type === 'impact'), 'riser: false and impact: false leave them out');
});

test("'@drop' and '@section:…' read the form on the generative score; a curve timed on the form it shapes is refused", () => {
  const { R, S } = session({ tension: 'rise-break-release', music: { form: 'auto' } });
  assert.ok(Math.abs(R.timeAt('@drop') - S.form.drops[0]) < 1e-6, "'@drop' is the form's drop");
  assert.ok(Math.abs(R.timeAt('@section:build') - S.form.sections[1].t) < 1e-6);
  assert.ok(Math.abs(R.timeAt('@section:landing') - S.form.sections[3].t) < 1e-6);
  assert.match(problems({ tension: [['@start', 0.2], ['@drop', 1], ['@end', 0.3]], music: { form: 'auto' } }).join('\n'), /the curve is timed on the form itself/);
  assert.match(problems({ tension: [['@start', 0.2], ['@drop', 1], ['@end', 0.3]] }).join('\n'), /form: 'auto'/, 'without a form the score has no drop, and the message says how to get one');
  // a written form may be timed on the curve's own words and bars, and the curve on the written form's drop
  assert.deepEqual(plain(problems({ tension: [['@start', 0.2], ['@drop', 1], ['@end', 0.3]], music: { form: [[0, 'intro'], ['3:0', 'build'], ['4:0', 'drop']] } })), []);
});

test('problems are one line each, with the spelling that works', () => {
  const one = form => problems({ music: { form } }).join('\n');
  assert.equal(one('auto'), '');
  assert.match(one('aut'), /did you mean 'auto'/);
  assert.match(one([[0, 'intor']]), /music\.form\[0\]\[1\]: no section 'intor' — did you mean 'intro'/);
  assert.match(one({ sections: 'auto', silense: 'beat' }), /no key 'silense' — did you mean 'silence'/);
  assert.match(one({ hush: 'al' }), /did you mean 'all'/);
  assert.match(one({ silence: 3 }), /'half', 'beat' \(default\), 'bar', seconds 0\.05–2, or false/);
  assert.match(one([['9:0', 'drop']]), /music\.form\[0\]\[0\]: .*no scene 9/);
  assert.match(one([[0, 'drop'], [0.2, 'build']]), /on the same bar as music\.form\[0\]/);
  assert.match(one([['3:0', 'drop'], ['2:0', 'build']]), /music\.form\[1\]: 8\.000 s comes before music\.form\[0\]/);
  assert.match(problems({ scenes: scenes(6, { 2: { form: 'drp' } }) }).join('\n'), /scene 3: form: no section 'drp' — did you mean 'drop'/);
  assert.match(problems({ scenes: scenes(6, { 2: { form: { section: 'drop', att: 1 } } }) }).join('\n'), /scene 3: form: no key 'att' — did you mean 'at'/);
  assert.match(problems({ scenes: scenes(6, { 2: { forms: 'drop' } }) }).join('\n'), /unknown key 'forms' — did you mean 'form'/);
  const short = Object.assign({}, META, { scenes: 1, sceneDuration: 6 });
  assert.match(problems({ music: { form: 'auto' } }, short).join('\n'), /needs a score of at least 4 bars/);
  assert.match(problems({ music: { form: 'auto' } }, Object.assign({}, META, { music: { mood: 'wonder', file: 'a.mp3' } })).join('\n'), /generative score's, and \/\/@music file=a\.mp3/);
});

test("hush: 'all' never cuts a word", () => {
  const meta = Object.assign({}, META, { scenes: 2, narration: { audio: 'x.mp3', scenes: [{ duration: 8, words: [['One', 1, 1.5]] }, { duration: 8, words: [['and', 7.9, 8.3], ['two', 8.4, 9]] }] } });
  const got = problems({ music: { form: { sections: [[0, 'build'], ['2:0', 'drop']], hush: 'all' } } }, meta).join('\n');
  assert.match(got, /cuts the word “and”.*hush: 'music' keeps the voice/);
  assert.equal(problems({ music: { form: { sections: [[0, 'build'], ['2:0', 'drop']] } } }, meta).join('\n'), '', "hush: 'music' (the default) keeps the voice");
});

test('without a form the score composes exactly as before (and the form key is sound only: record.py leaves it out)', () => {
  const a = plain(session({}).S.events),
    b = plain(session({ music: { form: false } }).S.events),
    c = plain(session({ tension: 'rise-break-release' }).S.events),
    d = plain(session({ tension: 'rise-break-release', music: { form: null } }).S.events);
  assert.deepEqual(b, a);
  assert.deepEqual(d, c);
  const { R, S } = session({});
  assert.equal(S.form, null);
  assert.equal(R.audio.describe().form, null);
  assert.deepEqual(plain(S.mutes), []);
  const def = R.ext('musicform');
  assert.deepEqual(plain(def.keys.audio), ['form']);
});
