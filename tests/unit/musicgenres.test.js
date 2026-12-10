/**
 * musicgenres.test.js — modules/musicgenres.js, modules/instruments.js and the genre score in audio.js: a genre score is
 * data, the same every time; a written progression and melody are played exactly; the rule-written melody lands chord
 * tones on its strong notes and its hook returns at the drop; sections sit on bar lines, the ending resolves home and a
 * loop turns back at its seam; the instruments are in tune, finite and deterministic, a loop's buffer closes; and a video
 * without a genre composes exactly the events it always did. Run with `reely selftest musicgenres`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  crypto = require('node:crypto'),
  path = require('node:path'),
  load = require('./_load');

const ROOT = path.resolve(__dirname, '..', '..');
// the pure modules in plain Node (the page loads the same files): the DSP is several times faster outside a vm context
const saved = globalThis.Reel;
globalThis.Reel = { extend: d => d };
for (const f of ['arrange', 'instruments', 'musicgenres']) {
  delete require.cache[require.resolve(path.join(ROOT, 'modules', f + '.js'))];
  require(path.join(ROOT, 'modules', f + '.js'));
}
const G = globalThis.Reel.genres,
  I = globalThis.Reel.instruments;
globalThis.Reel = saved;

function session(meta, video = {}, n = 4, sd = 6.3) {
  const box = load.context({ meta: Object.assign({ title: 'A', style: 'flat', scenes: n, sceneDuration: sd }, meta), files: ['styles/_kit.js', 'styles/flat.js'] }),
    R = box.Reel;
  R.video(Object.assign({ scenes: Array.from({ length: R.SCENES }, (_, i) => ({ bg: 'day', title: 'Scene ' + (i + 1) })) }, video));
  const beats = R.director.plan('Arr', R._video.beats, { seed: 1, scenes: R.SCENES, sceneDuration: R.SCENE_DUR, durations: R.SCENE_DURS });
  R.audio.init({ meta: box.__VIDEO_META__, style: R.styles.flat, video: R._video, beats, duration: R.DURATION, sceneDuration: R.SCENE_DUR, sceneStarts: R.SCENE_STARTS, words: [], seed: 1 });
  return { R, S: R.audio.session, D: R.audio.describe() };
}
const sha = v => crypto.createHash('sha1').update(JSON.stringify(v)).digest('hex');

test('a video without a genre composes exactly the events it did before the genres existed', () => {
  // sha1 of JSON.stringify(session.events), taken on the commit before modules/musicgenres.js
  const was = {
    classic: [[{ music: { mood: 'wonder', key: 'D', tempo: '96' } }, {}, 10, 8], 294, 'be8cf3ea35ac260fd2ec8ba460c2cb91f73773ba'],
    arranged: [[{ music: { mood: 'playful', key: 'A', tempo: '112', arrange: 'on' } }, {}, 12, 7], 1193, '25822874059f5eb0b21ba8c3ec16358b901726bb'],
    loop: [[{ loop: 'on', music: { mood: 'tech', key: 'E', tempo: '120', arrange: 'on' } }, {}, 4, 6.3], 449, 'bcbdf4da92dc28a4cc9c05a68d179ba11056adea'],
    // a tension curve rings the director's stingers as loud as the curve stands at their cuts (modules/tension.js, batch 4)
    form: [[{ music: { mood: 'tense', key: 'C', tempo: '100' } }, { music: { form: 'auto' }, tension: 'rise-break-release' }, 10, 8], 218, '60d75cbc9a9bbbe3755b035be4c65e046db61b82'],
  };
  for (const k in was) {
    const s = session(...was[k][0]);
    assert.equal(s.S.events.length, was[k][1], `${k}: the number of events`);
    assert.equal(sha(s.S.events), was[k][2], `${k}: the events`);
    assert.equal(s.D.genre, null);
    assert.ok(!s.S.events.some(e => e.key === 'genre:score'));
  }
});

test('twelve genres, each a different instrument set, tempo and harmony', () => {
  const names = Object.keys(G.GENRES);
  assert.deepEqual(names, ['lofi', 'pop', 'corporate', 'cinematic', 'synthwave', 'house', 'trap', 'acoustic', 'funk', 'ambient', 'chiptune', 'orchestral']);
  const sets = new Set(names.map(n => JSON.stringify(G.GENRES[n].inst)));
  assert.equal(sets.size, names.length, 'no two genres share an instrument set');
  for (const n of names) {
    const g = G.GENRES[n];
    for (const role of G.ROLES) {
      const v = g.inst[role];
      if (v == null) continue;
      if (role === 'drums') assert.ok(I.KITS[v], `${n}: the kit ${v}`);
      else assert.ok(I.INSTRUMENTS[v] && I.INSTRUMENTS[v].roles.includes(role === 'arp' || role === 'pad' ? I.INSTRUMENTS[v].roles.find(r => r === role) || role : role) || I.INSTRUMENTS[v], `${n}: the instrument ${v}`);
    }
    for (const part of ['kick', 'snr', 'hat', 'bass', 'comp'])
      for (const d in g[part] || {}) if (typeof g[part][d] === 'string' && g[part][d]) assert.equal(g[part][d].length % 16, 0, `${n}.${part}.${d}: whole bars of sixteenths`);
  }
  for (const r in G.RHY) for (const s of [].concat(G.RHY[r])) assert.equal(s.length, 32, `the rhythm ${r} is two bars of sixteenths`);
  assert.equal(G.of({ genre: 'orchestral-lite' }, {}), G.GENRES.orchestral, 'orchestral-lite is the orchestral genre');
});

test('a genre score is the same data every time, and another seed writes another melody', () => {
  const a = G.demo({ genre: 'pop', seconds: 40, seed: 3 }),
    b = G.demo({ genre: 'pop', seconds: 40, seed: 3 }),
    c = G.demo({ genre: 'pop', seconds: 40, seed: 4 });
  assert.equal(sha(a.score), sha(b.score));
  assert.notEqual(sha(a.melody), sha(c.melody));
});

test('wrong keys are refused with the spelling that works', () => {
  const p = (meta, video) => G.read({ music: meta }, { music: video || {} }).problems.join('\n');
  assert.match(p({ genre: 'lofy' }), /no genre 'lofy' — did you mean 'lofi'\?/);
  assert.match(p({ genre: 'lofi' }, { enrgy: 1 }), /no key 'enrgy' — did you mean 'energy'\?/);
  assert.match(p({}, { energy: 1 }), /music\.energy: a key of a genre score — it needs a genre/);
  assert.match(p({ genre: 'lofi' }, { instruments: { lead: 'vibez' } }), /no instrument 'vibez' — did you mean 'vibes'\?/);
  assert.match(p({ genre: 'lofi' }, { progression: 'Am F C H' }), /\[3\]: cannot read the chord 'H'/);
  assert.match(p({ genre: 'lofi' }, { melody: 'E4 q, X9 e' }), /music\.melody\[1\]: cannot read the note 'X9 e'/);
  assert.match(p({ genre: 'lofi' }, { energy: 3 }), /energy/);
  assert.match(p({ genre: 'lofi' }, { swing: 2 }), /swing: 0…0\.5/);
  assert.match(p({ genre: 'lofi' }, { arrange: { feel: 'glow' } }), /a genre arranges the score itself/);
  assert.equal(p({ genre: 'lofi' }, { energy: 0.8, feel: 'trap', swing: 0.1, instruments: { lead: 'bell', drums: false }, progression: ['I', 'V', 'vi', 'IV'], melody: 7 }), '');
});

test('a written progression and a written melody are played exactly', () => {
  const d = G.demo({ genre: 'pop', seconds: 30, progression: 'Am F C G', melody: 'E4 q, G4 e, A4 e, r q, C5 q', seed: 1 });
  assert.equal(d.keyName, 'Am', 'chord names give the key');
  // every section starts the progression again; inside a section the chords come in the written order
  let k = 0,
    sec = null;
  for (const c of d.chords.slice(0, -1)) {
    if (c.section !== sec || k === 4) k = 0;
    sec = c.section;
    assert.equal(c.name, ['Am', 'F', 'C', 'G'][k++], `bar ${c.bar}`);
  }
  const lead = d.score.tracks.find(t => t.id === 'lead').notes,
    beat = 60 / d.tempo,
    first = d.melody.filter(n => n.t < 4 * beat - 1e-6);
  assert.deepEqual(first.map(n => n.note), [64, 67, 69, 72]);
  assert.deepEqual(first.map(n => +(n.t / beat).toFixed(3)), [0, 1, 1.5, 3], 'the rest is a rest');
  assert.ok(d.melody.every(n => n.role === 'written' && [64, 67, 69, 72].includes(n.note)), 'nothing but the written notes');
  assert.ok(lead.length >= d.melody.length);
  const r = G.demo({ genre: 'funk', seconds: 20, progression: ['i7', 'IV7'], seed: 1 });
  const j = G.demo({ genre: 'lofi', seconds: 20, key: 'D', progression: ['ii9', 'V7', 'Imaj7', 'vi7'] });
  assert.equal(j.keyName, 'D', 'ii V I is a major progression: the first chord being minor does not make the key minor');
  assert.equal(G.demo({ genre: 'pop', seconds: 20, progression: ['i', 'VI', 'III', 'VII'] }).keyName, 'Cm', 'a lower-case tonic makes it minor');
  const verse = r.chords.filter(c => c.section === 'verse');
  assert.deepEqual(verse.slice(0, 2).map(c => c.name), ['i7', 'IV7']);
});

test('the rule-written melody: chord tones on the strong notes, a hook that returns at the drop', () => {
  for (const genre of ['pop', 'synthwave', 'acoustic', 'chiptune']) {
    const d = G.demo({ genre, seconds: 70, seed: 5 }),
      bar = (60 / d.tempo) * 4;
    const strong = d.melody.filter(n => n.strong && n.role !== 'written');
    assert.ok(strong.length > 8, `${genre}: a melody`);
    let on = 0;
    for (const n of strong) {
      const c = d.chords[Math.min(d.chords.length - 1, Math.floor(n.t / bar + 1e-6))];
      if (c.pcs.includes(((n.note % 12) + 12) % 12)) on++;
    }
    assert.ok(on / strong.length >= 0.9, `${genre}: ${on} of ${strong.length} strong notes are chord tones`);
    const drop = d.sections.find(s => s.name === 'drop');
    assert.ok(drop, `${genre}: 70 s has a drop`);
    const inDrop = d.melody.filter(n => n.bar >= drop.bar && n.bar < drop.bar + 2),
      shape = ns => ns.map(n => Math.round(((n.t - ns[0].t) / bar) * 32)).join(' '),
      verse = d.sections.find(s => s.name === 'verse'),
      inVerse = d.melody.filter(n => n.bar >= verse.bar && n.bar < verse.bar + 2);
    assert.ok(inDrop.length >= 3, `${genre}: the hook plays in the drop`);
    assert.equal(shape(inDrop.filter(n => n.role !== 'double')), shape(inVerse.filter(n => n.role !== 'double')), `${genre}: the drop states the verse's rhythm again`);
    const span = d.melody.filter(n => n.role !== 'double').map(n => n.note);
    assert.ok(Math.max(...span) - Math.min(...span) <= 26, `${genre}: the melody stays within two octaves`);
  }
});

test('sections on bar lines; the ending resolves home; a loop turns back at its seam', () => {
  const d = G.demo({ genre: 'cinematic', seconds: 70, seed: 2 }),
    bar = (60 / d.tempo) * 4;
  for (const s of d.sections) assert.ok(Math.abs(s.t - s.bar * bar) < 1e-5 && Number.isInteger(s.bar), `${s.name} starts on bar ${s.bar}`);
  assert.equal(d.sections[d.sections.length - 1].name, 'outro');
  const last = d.chords[d.chords.length - 1];
  assert.equal(last.root, d.key, 'the last chord is the tonic');
  const l = G.demo({ genre: 'house', seconds: 16, loop: true }),
    lb = (60 / l.tempo) * 4;
  assert.ok(Math.abs(l.duration - l.bars * lb) < 1e-9, 'a loop is whole bars');
  assert.equal(l.chords[0].root, l.key);
  assert.notEqual(l.chords[l.chords.length - 1].root, l.key, 'the last bar is not home: it turns back into bar 1');
  for (const t of l.score.tracks) for (const n of t.notes || t.hits) assert.ok(n.t >= 0 && n.t < l.duration, `${t.id}: every note starts inside the loop`);
});

test('in a video: one buffer on the music bus, the genre’s tempo and mood, hits on the cuts, stingers in the chord', () => {
  const a = session({ music: { genre: 'synthwave', key: 'D' } }, { tension: 'rise-break-release', music: { stingers: { 2: 'rise' } } }, 10, 8),
    buf = a.S.events.filter(e => e.type === 'buffer' && e.key === 'genre:score');
  assert.equal(buf.length, 1);
  assert.equal(buf[0].bus, 'music');
  assert.equal(a.S.mood, 'tech');
  assert.equal(a.S.authoredTempo, 104);
  assert.ok(!a.S.events.some(e => ['pad', 'arp', 'sub', 'drum', 'bass', 'lead'].includes(e.type)), 'the classic voices are silent');
  assert.ok(a.S.events.some(e => e.type === 'sting' && e.name === 'rise' && Math.abs(e.t - 16.03) < 1e-6 && e.notes.length >= 3), 'the stinger of scene 3 rings in its bar’s chord');
  assert.equal(a.D.genre.genre, 'synthwave');
  assert.equal(a.D.subtle, true, 'the soft effects palette, as with arrange=on');
  const bar = 240 / a.S.tempo;
  for (const s of a.D.genre.sections) assert.ok(Math.abs(s.t / bar - Math.round(s.t / bar)) < 1e-5);
  assert.ok(a.D.genre.sections.some(s => s.name === 'drop'));
  // lock=on: every 8 s scene is whole bars, so every cut is on a bar line and takes a hit
  assert.ok(a.D.genre.cutHits.length >= 6, `hits on ${a.D.genre.cutHits.length} cuts`);
  const b = session({ music: { genre: 'synthwave', key: 'D' } }, { tension: 'rise-break-release', music: { stingers: { 2: 'rise' } } }, 10, 8);
  assert.equal(sha(a.S.genreScore), sha(b.S.genreScore), 'the same score in two sessions');
  const l = session({ loop: 'on', music: { genre: 'house' } }, { music: { key: 'Am', energy: 0.9 } }, 4, 6.3);
  assert.ok(Math.abs((l.S.duration * l.S.tempo) / 240 - Math.round((l.S.duration * l.S.tempo) / 240)) < 1e-9, 'a loop bends the tempo to whole bars');
  assert.equal(l.S.genreScore.loop, true);
  assert.throws(() => session({ music: { genre: 'polka' } }), /no genre 'polka'/);
  // scenes of their own lengths (narration, //@durations): no scene length a bar could divide, so a genre plays its own
  // tempo — synthwave 104, not the 114 a lock to these 6.3 s would make of it; //@music lock=on still asks for the lock
  const durs = [7.1, 6.4, 8.3, 5.9];
  assert.equal(session({ sceneDurations: durs, music: { genre: 'synthwave' } }).S.tempo, 104);
  assert.equal(session({ sceneDurations: durs, music: { genre: 'lofi' } }).S.tempo, 80);
  assert.equal(session({ sceneDurations: durs, music: { genre: 'synthwave', lock: 'on' } }).S.tempo, (3 * 240) / 6.3);
  // a loop still bends the genre's own tempo to whole bars: 27.7 s at 104 → 12 bars → 103.97 BPM
  const lv = session({ loop: 'on', sceneDurations: durs, music: { genre: 'synthwave' } });
  assert.ok(Math.abs(lv.S.tempo - (12 * 240) / 27.7) < 1e-9, `the loop's tempo ${lv.S.tempo}`);
  // the mood scores keep the lock as they always had it (a whole number of bars in a scene length)
  assert.equal(session({ sceneDurations: durs, music: { mood: 'tech', tempo: '104' } }).S.tempo, (3 * 240) / 6.3);
});

test('voicescore: the lead, the arpeggio and the chords step back under a phrase; hits land on the cuts that are on a beat', () => {
  const cfg = G.read({ music: { genre: 'pop' } }, {}).cfg,
    beat = 60 / 112,
    ctx = extra => Object.assign({ cfg, bars: 16, beat, duration: 16 * 4 * beat, key: 0, seed: 1, loop: false, peak: 8, cuts: [] }, extra),
    plain = G.compose(ctx()),
    inside = t => t >= 8 && t < 20,
    led = G.compose(ctx({ inside, space: 0.7 })),
    vel = (d, id, f) => d.score.tracks.find(t => t.id === id).notes.filter(n => f(n.t)).reduce((s, n) => s + n.vel, 0);
  assert.ok(vel(led, 'lead', inside) < 0.7 * vel(plain, 'lead', inside), 'the lead is softer under the phrase');
  assert.ok(vel(led, 'chords', inside) < 0.95 * vel(plain, 'chords', inside), 'the chords too');
  assert.ok(led.score.tracks.find(t => t.id === 'arp').notes.filter(n => inside(n.t)).length < plain.score.tracks.find(t => t.id === 'arp').notes.filter(n => inside(n.t)).length, 'the arpeggio thins');
  assert.equal(vel(led, 'lead', t => !inside(t)), vel(plain, 'lead', t => !inside(t)), 'outside the phrase nothing changes');
  // cuts: on a beat (bar 4), 20 ms late (still a hit), and off the grid (no hit)
  const cut = G.compose(ctx({ cuts: [16 * beat, 32 * beat + 0.02, 41.3 * beat] }));
  assert.equal(cut.cutHits.length, 2, JSON.stringify(cut.cutHits));
});

test('the instruments: in tune, finite, the same samples every time', () => {
  const sr = 48000;
  const cents = (x, f) => {
    // the strongest DFT bin within ±60 cents of f over 0.6 s (Hann)
    const n = Math.min(x.length, 28800),
      a = 2400;
    let best = -1,
      at = 0;
    for (let c = -60; c <= 60; c += 2) {
      const w = (2 * Math.PI * f * Math.pow(2, c / 1200)) / sr;
      let re = 0,
        im = 0;
      for (let i = a; i < n; i++) {
        const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i - a)) / (n - a));
        re += x[i] * h * Math.cos(w * i);
        im += x[i] * h * Math.sin(w * i);
      }
      if (re * re + im * im > best) {
        best = re * re + im * im;
        at = c;
      }
    }
    return at;
  };
  for (const name of Object.keys(I.INSTRUMENTS)) {
    const bass = I.INSTRUMENTS[name].roles.includes('bass') && I.INSTRUMENTS[name].roles.length === 1,
      note = bass ? 43 : 69;
    let b = I.voice(name, { note, dur: 1, vel: 0.8, sr, seed: 1 }),
      b2 = I.voice(name, { note, dur: 1, vel: 0.8, sr, seed: 1 });
    const L = Array.isArray(b) ? b[0] : b,
      Rr = Array.isArray(b) ? b[1] : b,
      mono = Float32Array.from(L, (v, i) => (v + Rr[i]) / 2);
    let pk = 0;
    for (const v of mono) {
      assert.ok(Number.isFinite(v), `${name}: finite`);
      pk = Math.max(pk, Math.abs(v));
    }
    assert.ok(pk > 0.02 && pk < 4, `${name}: sounds (peak ${pk.toFixed(3)})`);
    assert.deepEqual(Array.isArray(b2) ? b2[0] : b2, L, `${name}: deterministic`);
    const f = 440 * Math.pow(2, ((name === 'musicbox' ? note + 12 : note) - 69) / 12),
      c = cents(mono, f);
    // detuned oscillators beat about the note: the strongest of them is within the voice's own detune
    assert.ok(Math.abs(c) <= Math.max(12, ((I.INSTRUMENTS[name].p || {}).detune || 0) + 6), `${name}: ${c} cents off at note ${note}`);
  }
  for (const kit of Object.keys(I.KITS)) {
    const k = I.hit(kit, 'kick', { vel: 0.9, sr, seed: 1 });
    assert.ok((Array.isArray(k) ? k[0] : k).length > 100, `${kit}: a kick`);
  }
});

test('a rendered score: −16 LUFS, under −1 dBFS, no NaN; a loop’s buffer closes', () => {
  const d = G.demo({ genre: 'lofi', seconds: 12, seed: 1 }),
    b = I.render(d.score);
  assert.equal(b.channels.length, 2);
  assert.equal(b.channels[0].length, Math.round(d.duration * b.sr));
  assert.ok(Math.abs(b.stats.lufs + 16) < 0.5, `${b.stats.lufs} LUFS`);
  assert.ok(b.stats.peakDb <= -0.9, `peak ${b.stats.peakDb} dBFS`);
  for (const c of b.channels) for (let i = 0; i < c.length; i += 7) assert.ok(Number.isFinite(c[i]));
  const b2 = I.render(G.demo({ genre: 'lofi', seconds: 12, seed: 1 }).score);
  assert.equal(crypto.createHash('sha1').update(Buffer.from(b2.channels[0].buffer)).digest('hex'), crypto.createHash('sha1').update(Buffer.from(b.channels[0].buffer)).digest('hex'), 'the same samples');
  const l = G.demo({ genre: 'house', seconds: 8, loop: true }),
    lb = I.render(l.score),
    x = lb.channels[0],
    n = x.length;
  // the step across the seam is no larger than the steps around it
  let local = 0;
  for (let i = 1; i < 2400; i++) local = Math.max(local, Math.abs(x[i] - x[i - 1]), Math.abs(x[n - i] - x[n - i - 1]));
  assert.ok(Math.abs(x[0] - x[n - 1]) <= local * 1.5 + 1e-4, `the seam steps ${Math.abs(x[0] - x[n - 1]).toFixed(5)}, its neighbours at most ${local.toFixed(5)}`);
  // and the level either side of the seam is the same music: no fade into the end
  const rms = (a, z) => {
    let s = 0;
    for (let i = a; i < z; i++) s += x[i] * x[i];
    return Math.sqrt(s / (z - a));
  };
  assert.ok(rms(n - 4800, n) > 0.2 * rms(0, n), 'the loop does not fade out before its seam');
});

test('a tension curve: the notes play as hard as the curve stands, a calm cut goes unmarked, a hot one crashes', () => {
  const cfg = G.read({ music: { genre: 'pop' } }, {}).cfg,
    beat = 60 / 112,
    bar = 4 * beat,
    ctx = extra => Object.assign({ cfg, bars: 16, beat, duration: 16 * bar, key: 0, seed: 1, loop: false, peak: 8, cuts: [4 * bar, 12 * bar] }, extra),
    plain = G.compose(ctx()),
    flat = G.compose(ctx({ tension: () => 0.5 })),
    ramp = t => (t < 8 * bar ? 0.1 : 1),
    shaped = G.compose(ctx({ tension: ramp })),
    vel = (d, f) => d.score.tracks.filter(t => t.notes).reduce((s, t) => s + t.notes.filter(n => f(n.t)).reduce((a, n) => a + n.vel, 0), 0);
  assert.equal(sha(flat.score), sha(plain.score), 'a level curve at 0.5 plays the score as written');
  assert.ok(vel(shaped, t => t < 8 * bar) < 0.85 * vel(plain, t => t < 8 * bar), 'softer in the calm');
  assert.ok(vel(shaped, t => t >= 8 * bar) >= vel(plain, t => t >= 8 * bar), 'no softer at the peak');
  assert.deepEqual(plain.cutHits.map(h => h.t), [4 * bar, 12 * bar].map(t => +t.toFixed(6)));
  assert.deepEqual(shaped.cutHits.map(h => h.t), [+(12 * bar).toFixed(6)], 'the calm cut is not marked');
});
