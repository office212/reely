// tags: cast        (loads the cast: CI runs it with the realistic files)
/**
 * The realistic soundscape (stage 10): Reel.synth's world sounds — room (a short reverb whose tail falls 60 dB in its
 * RT60), step, rustle, roomtone — are pure and bounded, and styles/_acoustics.js plans a video's room tone, cloth,
 * shuffles and footfalls from its shots: the set's place, floor and room; the person's own weight shifts (the idle seed
 * the body draws); `soundscape: false | { … }` levels, checked with a line per problem.
 */
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const R = load({ files: ['styles/_models.js', 'styles/_gltf.js', 'styles/_cast.js', 'styles/_acoustics.js'] }),
  S = R.synth,
  AC = R.real.acoustics;

const peak = b => Math.max(...b.channels.map(c => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)));
const same = (a, b) => a.channels.length === b.channels.length && a.channels.every((c, k) => c.length === b.channels[k].length && c.every((v, i) => v === b.channels[k][i]));

test('the world sounds are pure, bounded and checked', () => {
  for (const surface of Object.keys(S.SURFACES)) {
    const a = S.step({ surface, seed: 5 });
    assert.ok(same(a, S.step({ surface, seed: 5 })), `step ${surface}: the same samples twice`);
    assert.ok(Math.abs(peak(a) - 0.5) < 1e-6, `step ${surface}: peaks at its gain`);
    assert.ok(!same(a, S.step({ surface, seed: 6 })), `step ${surface}: another seed, another step`);
  }
  for (const fabric of Object.keys(S.FABRICS)) assert.ok(peak(S.rustle({ fabric, seed: 2 })) > 0.2, `rustle ${fabric}`);
  for (const place of S.PLACES) {
    const b = S.roomtone({ place, dur: 3, seed: 1 });
    let e = 0;
    for (const c of b.channels) for (const v of c) e += v * v;
    assert.ok(Math.abs(Math.sqrt(e / (b.channels[0].length * 2)) - 0.1) < 0.01, `roomtone ${place}: its gain is its RMS`);
    assert.equal(b.channels.length, 2);
  }
  assert.deepEqual(load.plain(S.check({ type: 'step', surface: 'mud' })), ["synth.surface: \"mud\" — use one of hard wood tile snow gravel sand wet grass"]);
  assert.deepEqual(load.plain(S.check({ type: 'roomtone', place: 'cave', amount: 3 })), ['synth: roomtone has no option \'amount\' — it takes dur, sr, channels, gain, seed, place', 'synth.place: "cave" — use one of room lab street studio wind water rain void', 'synth.amount: 0…1 — got 3']);
});

test('room: the tail falls 60 dB in rt60, and wet is its share', () => {
  const imp = S.buffer(1, 1);
  imp.channels[0][0] = 1;
  for (const rt of [0.3, 0.8]) {
    const r = S.room(imp, { rt60: rt, damp: 0.3, wet: 1, dry: 0, predelay: 0 }),
      x = r.channels[0],
      win = t => {
        const a = Math.round(t * 48000);
        let e = 0;
        for (let i = a; i < a + 2400; i++) e += x[i] * x[i];
        return 10 * Math.log10(e);
      },
      slope = (win(0.1 + rt / 3) - win(0.1)) / (rt / 3); // dB a second
    assert.ok(Math.abs(-60 / slope - rt) < rt * 0.25, `rt60 ${rt}: measured ${(-60 / slope).toFixed(2)} s`);
    assert.equal(r.channels.length, 2);
    assert.ok(Math.abs(r.channels[0].length / 48000 - (1 / 48000 + Math.min(rt * 1.1, 4))) < 1e-3, 'the tail is rt60 × 1.1 long');
  }
  const st = S.step({ seed: 1 }),
    dryOnly = S.room(st, { wet: 0 });
  assert.ok(st.channels[0].every((v, i) => v === dryOnly.channels[0][i] && v === dryOnly.channels[1][i]), 'wet 0: the input untouched in both channels');
  assert.ok(same(S.room(st, { rt60: 0.5, slap: { t: 0.08, gain: 0.2 } }), S.room(st, { rt60: 0.5, slap: { t: 0.08, gain: 0.2 } })), 'pure');
});

test('the plan: a set is a place, a floor and a room; people rustle on their weight shifts', () => {
  const video = {
    scenes: [
      { shot: { subject: { object: 'woman', options: { outfit: 'suit' } }, set: 'lab' } },
      { shot: { subject: 'man', set: 'street', particles: 'rain' } },
      { shot: { subject: { object: 'dog', options: { pose: 'walk' } }, set: 'room' } },
      { soundscape: { tone: 0.5, cloth: false }, shot: { subject: 'child', set: 'snow' } },
      { title: 'no shot' },
    ],
  };
  const env = { STARTS: [0, 12, 24, 30, 42], DURS: [12, 12, 6, 12, 4], DURATION: 46, seed: 1234, loop: false },
    P = AC.plan(video, env);
  assert.deepEqual(load.plain(P.problems), []);
  assert.deepEqual(load.plain(AC.plan(video, env)), load.plain(P), 'pure');
  const sc = P.scenes;
  assert.deepEqual(load.plain(sc.map(s => s && [s.place, s.surface])), [['lab', 'tile'], ['street', 'wet'], ['room', 'wood'], ['wind', 'snow'], null]);
  // the person's cloth sounds on her own weight shifts: the plan the body follows, from the seed it draws
  const seed = AC.idleSeed(1234, 0, 0),
    plan = R.real.cast.weightPlan(seed, 13).filter(f => f[0] >= 0.15 && f[0] < 11.8);
  const shifts = plan.filter((f, k) => Math.abs(f[1] - R.real.cast.weightPlan(seed, 13)[R.real.cast.weightPlan(seed, 13).indexOf(f) - 1][1]) >= AC.MIN_SHIFT).map(f => +f[0].toFixed(3));
  assert.deepEqual(load.plain(sc[0].cloth), load.plain(shifts), 'scene 1: a rustle on every weight shift of the body');
  const wool = P.events.filter(e => /"type":"rustle"/.test(e.key) && e.t < 12);
  assert.ok(wool.length && wool.every(e => /"fabric":"wool"/.test(e.key) && P.recipes[e.key].room.rt60 === AC.SETS.lab.room.rt60), 'a suit rustles in wool, in the lab\'s room');
  // the walking dog: four footfalls a cycle on the room's wooden floor
  assert.ok(sc[2].steps.length >= 18, `the dog walks: ${sc[2].steps.length} footfalls`);
  // levels: the child's scene has half the tone and no cloth, but its shuffles
  assert.equal(sc[3].tone, AC.SETS.snow.tone * 0.5);
  assert.deepEqual(load.plain(sc[3].cloth), []);
  // the room tone: one bed a scene (two on the rainy street), crossfaded over the cuts
  const beds = P.events.filter(e => e.bed);
  assert.deepEqual(load.plain(beds.map(e => e.id)), ['room:1:lab', 'room:2:street', 'room:2:rain', 'room:3:room', 'room:4:wind']);
  assert.ok(beds[0].t === 0 && beds[0].fadeIn > 0 && Math.abs(beds[0].end - 12.2) < 1e-9 && Math.abs(beds[1].t - 11.8) < 1e-9, 'beds overlap 0.4 s at a cut');
  assert.ok(P.events.every(e => e.t >= 0 && e.t < 46 && (e.bus === 'bed' || e.bus === 'fx')));
  // off, and bad levels
  assert.equal(AC.plan(Object.assign({}, video, { soundscape: false }), env).events.length, 0, 'soundscape: false — nothing at all');
  assert.deepEqual(load.plain(AC.validate({ soundscape: { tone: 3, rooms: 1 }, scenes: [] })), ['soundscape.tone: a level 0…2 (1 as designed) or false — got 3', "soundscape: no key 'rooms' — it takes tone, cloth, steps, room (levels 0…2; false: none)"]);
});

test('stage 16: a walk lands its footfalls; no shuffle while walking or seated', () => {
  const video = {
      scenes: [
        { shot: { subject: { object: 'woman', options: { walk: { from: 'left', at: 0.5 } } }, set: 'street' } },
        { shot: { subject: { object: 'man', options: { pose: 'sit' } }, set: 'room' } },
      ],
    },
    env = { STARTS: [0, 8], DURS: [8, 8], DURATION: 16, seed: 77, loop: false },
    P = AC.plan(video, env),
    walk = AC.walkOf(video.scenes[0].shot.subject, 0);
  assert.ok(walk && walk.falls.length >= 6, 'the walk is planned as the body walks it');
  const steps = P.events.filter(e => /^walk:1:/.test(e.id));
  assert.deepEqual(load.plain(steps.map(e => +e.t.toFixed(3))), load.plain(walk.falls.filter(f => f.t >= 0.05).map(f => +f.t.toFixed(3))), 'a step on every footfall');
  assert.ok(steps.every(e => /"surface":"wet"|"surface":"hard"/.test(e.key)), "on the street's pavement");
  assert.ok(!P.events.some(e => /^step:1:/.test(e.id) && e.t > walk.t0 - 0.3 && e.t < walk.end + 0.5), 'no idle shuffle during the walk');
  assert.ok(!P.events.some(e => /^(step|cloth):2:/.test(e.id)), 'a sitter does not shuffle');
  assert.equal(AC.walkOf({ object: 'man', options: {} }, 0), null);
});

test('stage 16: the footfalls walk the path the shot lays out', () => {
  const woman = { object: 'woman', options: { walk: { from: [-3, 0] } } },
    man = { object: 'man' },
    subs = [woman, man],
    st = R.real.cast.standsOf(subs, null, x => !!R.real.cast.MEMBERS[x.object]),
    w = AC.walkOf(woman, 0, subs, { subject: subs, set: 'street' });
  assert.ok(st[0].at0[0] < -0.1 && st[1].at0[0] > 0.1, 'two people side by side');
  assert.ok(Math.abs(w.D - Math.hypot(st[0].at0[0] + 3, st[0].at0[2])) < 1e-9, `the walk ends where she stands: ${w.D.toFixed(3)} m`);
  assert.ok(Math.abs(w.D - 3) > 0.1, 'not the distance from the frame centre');
  const sitter = R.real.cast.standsOf([{ object: 'man', options: { pose: 'sit' } }], { seats: [{ x: 1, y: 0.5, back: -0.6, front: 0 }] }, () => true)[0];
  assert.equal(sitter.place.pose, 'sit');
});
