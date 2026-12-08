/**
 * world.test.js — stage 17's world alive (styles/_world.js), without a browser: a light track blends two rigs (a sunset),
 * weather cues build up over their ramp and wet the ground, a practical strikes with a flicker and settles, a screen
 * shimmers, breath vapour follows the exhale and the words, an animal watches the speaker with look-aways and ear flicks;
 * the build's checks refuse unknown names with a did-you-mean; the soundscape crossfades rain in where it starts and
 * clicks the switch. Run with `reely selftest world`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const FILES = ['styles/_kit.js', 'styles/_hair.js', 'styles/_skin.js', 'styles/_models.js', 'styles/_gltf.js', 'styles/_cast.js', 'styles/_sets.js', 'styles/_grammar.js', 'styles/_acoustics.js', 'styles/_world.js', 'styles/realistic.js'];
const R = load({ files: FILES }),
  W = R.real.world,
  L = R.real.lights,
  id = t => (t === '@start' ? 0 : t === '@end' ? 10 : typeof t === 'number' ? t : 5);

test('a light track: the rig at each key, blended between (a sunset)', () => {
  const tr = W.lightTrack([['@start', 'golden'], [6, 'twilight', 'linear'], ['@end', 'night']], id);
  assert.deepEqual(load.plain(W.rigAt(tr, -1)), { from: 'golden', to: 'golden', k: 0 });
  const mid = W.rigAt(tr, 3);
  assert.equal(mid.from, 'golden');
  assert.equal(mid.to, 'twilight');
  assert.ok(Math.abs(mid.k - 0.5) < 1e-9, 'linear: halfway');
  assert.deepEqual(load.plain(W.rigAt(tr, 11)), { from: 'night', to: 'night', k: 0 });
  // the blend: k 0 is A exactly, 1 is B, between them the key falls and the sun sinks
  assert.deepEqual(load.plain(W.mixRig(L.golden, L.night, 0)), load.plain(L.golden));
  assert.deepEqual(load.plain(W.mixRig(L.golden, L.night, 1)), load.plain(L.night));
  const ks = [0, 0.25, 0.5, 0.75, 1].map(k => W.mixRig(L.golden, L.twilight, k));
  for (let i = 1; i < ks.length; i++) {
    assert.ok(ks[i].keyI <= ks[i - 1].keyI, 'the key falls toward twilight');
    assert.ok(ks[i].sun[1] <= ks[i - 1].sun[1], 'the sun sinks');
  }
  assert.match(ks[2].key, /^#[0-9a-f]{6}$/, 'colours stay colours');
  // a studio's softbox fades as a number; the sky's cloud is the rig's effective one
  const s = W.mixRig(L.studio, L.night, 0.25);
  assert.ok(s.softbox > 0.7 && s.softbox < 0.8, `softbox ${s.softbox}`);
  assert.equal(W.mixRig(L.day, L.night, 0.5).cloud, 0.5);
  // the colours blend in linear light: the middle of black and white is brighter than 50 % grey
  assert.ok(parseInt(W.mixHex('#000000', '#ffffff', 0.5).slice(1, 3), 16) > 160);
});

test('weather cues build up over their ramp, and rain wets the ground', () => {
  const cues = W.weatherCues([['@start', null], [2, 'rain'], [8, { type: 'snow', amount: 0.5, ramp: 1 }]], id);
  assert.deepEqual(load.plain(W.kinds(cues)), ['rain', 'snow']);
  const at = t => W.weatherAt(cues, t);
  assert.equal(at(1.9).rain, 0, 'dry before the cue');
  assert.ok(at(3).rain > 0.1 && at(3).rain < 0.9, `the rain builds: ${at(3).rain}`);
  assert.equal(at(4.6).rain, 1, 'full after the ramp (2.5 s)');
  assert.ok(at(3).wet < at(5).wet && at(5).wet < at(7.9).wet, 'the street soaks');
  assert.ok(at(9.5).rain < 0.01 && Math.abs(at(9.5).snow - 0.5) < 1e-9, 'a later cue turns rain to snow at its amount');
  assert.ok(at(9.5).wet >= at(7.9).wet, 'a street does not dry in a scene');
  // one kind for the whole scene: there from the start, wet from the start
  const all = W.weatherCues('rain', id);
  assert.equal(W.weatherAt(all, 0).rain, 1);
  assert.equal(W.weatherAt(all, 0).wet, 1);
  assert.equal(W.weatherCues(null, id), null);
  assert.equal(JSON.stringify(W.weatherAt(cues, 3.3)), JSON.stringify(W.weatherAt(cues, 3.3)), 'pure');
});

test('a practical strikes with a flicker and settles; off fades; a screen shimmers', () => {
  const ev = W.switches('@lamp', () => 2);
  const lv = t => W.switchAt(ev, t, 5);
  assert.equal(lv(1.99), 0, 'off before its word');
  assert.equal(lv(2 + W.WARM + 0.01), 1, 'full once it has struck');
  const strike = [];
  for (let t = 2; t < 2 + W.WARM; t += 0.01) strike.push(lv(t));
  let flips = 0;
  for (let i = 1; i < strike.length; i++) if (Math.abs(strike[i] - strike[i - 1]) > 0.3) flips++;
  assert.ok(flips >= 3, `it flickers as it strikes (${flips} jumps)`);
  assert.notDeepEqual(strike, Array.from({ length: strike.length }, (_, i) => W.switchAt(ev, 2 + i * 0.01, 99)), 'the flicker is seeded');
  const off = W.switches([{ on: 1, flicker: false }, { off: 3 }], t => t);
  assert.ok(W.switchAt(off, 1.2, 1) === 1 && W.switchAt(off, 3.06, 1) > 0.3 && W.switchAt(off, 3.2, 1) === 0, 'on in 0.15 s, off in 0.12 s');
  assert.equal(W.switchAt(W.switches({ off: 2 }, t => t), 1, 1), 1, 'a lamp that is only switched off starts on');
  const sp = W.screenSpec({ on: 1 }, t => t),
    sc = [];
  for (let t = 1.5; t < 6; t += 0.05) sc.push(W.screenAt(sp, t, 3));
  assert.equal(W.screenAt(sp, 0.5, 3), 0, 'dark before its word');
  assert.ok(Math.min(...sc) > 0.8 && Math.max(...sc) < 1.15 && Math.max(...sc) - Math.min(...sc) > 0.05, 'a screen shimmers with what it shows');
  assert.equal(W.screenSpec(true, t => t).at, 'face');
  assert.equal(JSON.stringify(W.screenSpec(2.5, t => t).events), JSON.stringify([{ t: 2.5, on: true, flicker: false }]), 'a word or a time alone switches the screen on there');
});

test('breath vapour: the puffs follow the exhale and the words, and thin as they rise', () => {
  const C = R.real.cast,
    breath = t => C.breathAt(t, 4321, 0),
    quiet = t => W.exhaleAt(breath, t, null);
  const flows = [];
  for (let t = 0; t < 12; t += 0.1) flows.push(quiet(t));
  assert.ok(flows.some(f => f > 0.3) && flows.some(f => f === 0), 'breathing out, then in (no vapour on the inhale)');
  const words = [{ w: 'every', t0: 1, t1: 1.3 }, { w: 'breath', t0: 1.35, t1: 1.7 }];
  assert.ok(W.exhaleAt(() => 0.5, 1.2, words) > 0.3 && W.exhaleAt(() => 0.5, 3, words) === 0, 'a speaker breathes out on the words');
  const ps = W.puffs(t => (t > 0 ? 1 : 0), 1.5, 7);
  assert.ok(ps.length > 10, `puffs alive: ${ps.length}`);
  const grown = ps.filter(p => p.age >= 0.4),
    young = grown.reduce((a, b) => (a.age < b.age ? a : b)),
    old = ps.reduce((a, b) => (a.age > b.age ? a : b)),
    newest = ps.reduce((a, b) => (a.age < b.age ? a : b));
  assert.ok(old.off[0] > young.off[0] && old.size > young.size && old.a < young.a, 'an older puff has drifted further, grown and thinned');
  assert.ok(newest.age < 0.4 && newest.a < young.a, 'a breath is clear at the lips and densest a little way out');
  assert.equal(W.puffs(() => 0, 3, 7).length, 0, 'no flow, no vapour');
  assert.equal(JSON.stringify(W.puffs(quiet, 4.2, 7)), JSON.stringify(W.puffs(quiet, 4.2, 7)), 'pure');
  assert.equal(W.coldOf({ cold: true }), 1);
  assert.equal(W.coldOf({}, W.weatherCues([[0, null], [2, 'snow']], t => t)), 1, 'snow brings the cold');
  assert.equal(W.coldOf({}, W.weatherCues([[2, 'rain']], t => t)), 0);
  assert.equal(W.coldOf({ cold: false }, W.weatherCues('blizzard', t => t)), 0);
});

test('an animal watches the speaker: look-aways now and then, an ear on the stressed words', () => {
  const words = [{ w: 'On', t0: 0.9, t1: 1 }, { w: 'a', t0: 1.05, t1: 1.1 }, { w: 'freezing', t0: 1.15, t1: 1.6 }, { w: 'morning,', t0: 1.62, t1: 2 }, { w: '*every*', t0: 2.5, t1: 2.8 }, { w: 'breath', t0: 2.85, t1: 3.1 }];
  const plan = W.watchPlan(words, 9, 40);
  assert.ok(plan.aways.length >= 5, 'look-aways through the scene');
  const gaps = plan.aways.slice(1).map((a, i) => a.t0 - plan.aways[i].t1);
  assert.ok(gaps.every(g => g >= W.WATCH.gap[0] - 1e-9 && g <= W.WATCH.gap[1] + 1e-9) && new Set(gaps.map(g => g.toFixed(2))).size > 2, 'seeded gaps, never a clock');
  assert.deepEqual(load.plain(plan.ears.map(e => e.t)), [1.2, 2.55], "an ear on the long and the starred words ('morning' is 0.47 s after 'freezing': one flick each 0.6 s)");
  assert.ok(plan.ears.every((e, i) => i === 0 || e.t - plan.ears[i - 1].t >= W.WATCH.ear - 1e-9), 'at most one flick each 0.6 s');
  assert.ok(plan.ears.some(e => Math.abs(e.t - 2.55) < 1e-9), 'the starred word flicks an ear');
  const a = plan.aways[0];
  assert.equal(W.watchAt(plan, a.t0 - 0.5).look, 1, 'on the speaker between look-aways');
  const mid = W.watchAt(plan, (a.t0 + a.t1) / 2);
  assert.ok(mid.look < 0.05 && Math.abs(mid.away[0]) > 0.4, 'away in the middle of one');
  const e0 = plan.ears[0];
  assert.ok(Math.max(...W.watchAt(plan, e0.t + 0.15).ears) > 0.8, 'the ear flicks');
  assert.notDeepEqual(load.plain(W.watchPlan(words, 10, 40).aways), load.plain(plan.aways), 'another seed, other look-aways');
});

test("the build's checks: unknown names with a did-you-mean, anchors, the sets that can do it", () => {
  const timeOf = t => {
    if (t === '@nope') throw new Error('scene 1: the word anchor "@nope" matches nothing');
    return 1;
  };
  const v = d => load.plain(W.validate(d, 'scene 1 shot', timeOf));
  assert.deepEqual(v({ set: 'street', light: [['@start', 'golden'], ['@end', 'night']], weather: [['@start', null], ['@rain', 'rain']], practical: '@lamp', screen: { on: '@phone' }, cold: true }), []);
  assert.match(v({ light: [[0, 'golde']] }).join('\n'), /no light rig "golde" — did you mean 'golden'\?/);
  assert.match(v({ light: [[0, 'night', 'ioSin']] }).join('\n'), /no ease "ioSin" — did you mean 'ioSine'\?/);
  assert.match(v({ set: 'street', weather: [[0, 'rian']] }).join('\n'), /no weather "rian" — did you mean 'rain'\?/);
  assert.match(v({ set: 'room', weather: 'rain' }).join('\n'), /rain falls outdoors — the room has a roof/);
  assert.match(v({ set: 'lab', practical: '@lamp' }).join('\n'), /the lab has no lamp to switch/);
  assert.match(v({ set: 'room', practical: { on: '@nope' } }).join('\n'), /practical\.on: the word anchor "@nope" matches nothing/);
  assert.match(v({ set: 'room', practical: { onn: '@lamp' } }).join('\n'), /no key 'onn' — did you mean 'on'\?/);
  assert.match(v({ screen: { at: 'hand' } }).join('\n'), /screen\.at: 'face'/);
  assert.match(v({ screen: { colour: '#fff' } }).join('\n'), /no key 'colour' — did you mean 'color'\?/);
  assert.match(v({ cold: 'yes' }).join('\n'), /cold: true/);
  assert.match(v({ set: 'street', weather: [[0, { type: 'rain', amonut: 1 }]] }).join('\n'), /no key 'amonut' — did you mean 'amount'\?/);
});

test('the soundscape: rain crossfades in where it starts, the switch clicks', () => {
  const box = load.context({ meta: { scenes: 2, sceneDuration: 6 }, files: FILES }),
    RR = box.Reel,
    AC = RR.real.acoustics,
    video = {
      scenes: [
        { say: '', shot: { subject: 'man', set: 'street', light: 'overcast', weather: [[0, null], [2, 'rain']] } },
        { say: '', shot: { subject: 'woman', set: 'room', light: 'night', practical: 1.5 } },
      ],
    },
    out = AC.plan(video, { STARTS: [0, 6], DURS: [6, 6], DURATION: 12, seed: 1, loop: false });
  const rain = out.events.filter(e => /^weather:1:rain/.test(e.id));
  assert.equal(rain.length, 1, 'one rain bed in scene 1');
  assert.ok(Math.abs(rain[0].t - 2) < 1e-9 && rain[0].fadeIn >= 2, `from the cue, faded in over its ramp: t ${rain[0].t}, fade ${rain[0].fadeIn}`);
  assert.ok(!out.events.some(e => /^room:1:rain/.test(e.id)), 'no rain bed from the start');
  const click = out.events.filter(e => /^switch:2/.test(e.id));
  assert.equal(click.length, 1);
  assert.ok(Math.abs(click[0].t - (6 + 1.47)) < 1e-6, 'the switch clicks just before the light');
  assert.deepEqual(load.plain(out.scenes[1].switches), [1.5]);
  // rain from the start is the set's bed, as with particles: 'rain'
  const all = AC.plan({ scenes: [{ say: '', shot: { subject: 'man', set: 'street', weather: 'rain' } }] }, { STARTS: [0], DURS: [6], DURATION: 6, seed: 1, loop: false });
  assert.ok(all.events.some(e => /^room:1:rain/.test(e.id)));
});

test('the shot sentence: a speaker, a light that turns, rain that starts, a lamp switched on, breath, a screen', () => {
  const s = t => load.plain(R.real.parse(t));
  const a = s('woman talking to camera on the street at golden hour, turning to twilight at @dark, rain starts at @rain, street lamps switch on at @lamps, medium');
  assert.deepEqual(a.unknown, []);
  assert.deepEqual(a.shot.subject, { object: 'woman', options: { lips: true, act: 'auto' } });
  assert.deepEqual(a.shot.light, [['@start', 'golden'], ['@dark', 'twilight', 'ioSine']]);
  assert.deepEqual(a.shot.weather, [['@start', null], ['@rain', 'rain']]);
  assert.equal(a.shot.practical, '@lamps');
  assert.equal(a.shot.particles, undefined, 'rain that starts is weather, not particles from the first frame');
  assert.equal(a.shot.set, 'street');
  const b = s('man sitting on the sofa holding a phone, speaking, living room, the lamp turns on at @evening, cold breath, phone screen lights his face at @glow');
  assert.deepEqual(b.unknown, []);
  assert.deepEqual(b.shot.subject.options, { pose: 'sit', hold: 'phone', lips: true, act: 'auto' });
  assert.equal(b.shot.practical, '@evening');
  assert.equal(b.shot.cold, true);
  assert.equal(b.shot.screen, '@glow');
  assert.deepEqual(s('woman with her hair in a bun, talking').shot.subject.options, { hair: 'bun', lips: true, act: 'auto' });
  assert.deepEqual(s('man with short hair walks in from the right').shot.subject.options, { walk: 'right', hair: 'short' });
  assert.deepEqual(s('woman, sunset fading into night at @late').shot.light, [['@start', 'golden'], ['@late', 'night', 'ioSine']]);
  assert.deepEqual(s('man, fading to purple at @x').unknown, ['purple'], 'an unknown rig is an unknown word');
  assert.deepEqual(load.plain(R.real.world.validate(b.shot, 'scene 1 shot', () => 0)), []);
});
