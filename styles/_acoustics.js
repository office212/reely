/*!
 * styles/_acoustics.js — what a realistic shot sounds like (loaded by styles/realistic.js; stage 10 of PROGRAM.md)
 * ─────────────────────────────────────────────────────────────────────────────
 * Every set has an acoustic: the tone of the place with nobody making a sound (Reel.synth.roomtone), the floor a foot
 * lands on (Reel.synth.step's surface) and a short room (Reel.synth.room: RT60, how much the walls swallow, a slap echo
 * from a facade). plan(video, env) turns a realistic video into sound events on the video's timeline, the shape
 * modules/sound.js makes — audio.js plays them on its buses, ducked under the narration like the music:
 *
 *   room tone   a bed per scene (bus 'bed'), crossfaded over each cut, the place's own: a room's air and a far fridge, a
 *               lab's ventilation, a street's traffic, the wind over snow, the water's swell; rain adds its patter
 *   cloth       a rustle (bus 'fx') on every weight shift of every person in the shot — the same seeded plan the body
 *               follows (REAL.cast.weightPlan with the idle seed the body draws), as long as the transfer, as strong as
 *               the move, in the fabric of the outfit
 *   shuffle     the foot that takes the weight: a soft scuff on the set's floor at the transfer's middle
 *   footsteps   an animal walking (pose: 'walk'): four footfalls a cycle of its walk clip, on the set's floor
 *
 * Every cloth and foot sound carries the set's room: its tail is baked into the buffer (Reel.synth.room), so a lab rings,
 * a living room is close and a street answers once from across the road. Pure: the same video gives the same events.
 *
 *   soundscape: false                                 next to `scenes` or on a scene: no soundscape there
 *   soundscape: { tone: 1, cloth: 1, steps: 1, room: 1 }   levels (0…2, 1 as designed; 0 or false: none) — `room` scales
 *                                                      the reverb's wet level
 */
(function (R) {
  'use strict';
  const REAL = (R.real = R.real || {}),
    AC = (REAL.acoustics = {});

  /** The sets' acoustics: the place's tone and its level (RMS), the floor, the room. */
  AC.SETS = {
    studio: { place: 'studio', tone: 0.004, surface: 'hard', room: { rt60: 0.3, damp: 0.65, wet: 0.12 } },
    room: { place: 'room', tone: 0.006, surface: 'wood', room: { rt60: 0.45, damp: 0.7, wet: 0.18 } },
    lab: { place: 'lab', tone: 0.008, surface: 'tile', room: { rt60: 0.85, damp: 0.2, wet: 0.28 } },
    street: { place: 'street', tone: 0.012, surface: 'hard', room: { rt60: 0.25, damp: 0.5, wet: 0.08, slap: { t: 0.085, gain: 0.22 } } },
    void: { place: 'void', tone: 0.004, surface: null, room: { rt60: 1.6, damp: 0.5, wet: 0.22 } },
    snow: { place: 'wind', tone: 0.009, surface: 'snow', room: { rt60: 0.12, damp: 0.85, wet: 0.04 } },
    tundra: { place: 'wind', tone: 0.011, surface: 'snow', room: { rt60: 0.12, damp: 0.8, wet: 0.04 } },
    ice: { place: 'wind', tone: 0.008, surface: 'hard', room: { rt60: 0.2, damp: 0.3, wet: 0.06 } },
    sand: { place: 'wind', tone: 0.008, surface: 'sand', room: { rt60: 0.1, damp: 0.8, wet: 0.03 } },
    rock: { place: 'wind', tone: 0.008, surface: 'gravel', room: { rt60: 0.15, damp: 0.6, wet: 0.05 } },
    water: { place: 'water', tone: 0.01, surface: null, room: { rt60: 0.1, damp: 0.8, wet: 0.03 } },
  };
  /** The fabric a person's outfit rustles in. */
  AC.FABRIC = { suit: 'wool', jacket: 'wool', coat: 'coat', dress: 'silk', skirt: 'cotton', shirt: 'cotton', casual: 'cotton', tee: 'cotton', stripes: 'cotton', check: 'cotton' };
  /** An animal's weight on its feet and its walk's cycle (s) when the model's clip does not say. */
  AC.ANIMALS = { dog: { weight: 0.35, cycle: 1.04 }, cat: { weight: 0.15, cycle: 1 }, horse: { weight: 1, cycle: 1.3 } };
  AC.LEVELS = { tone: 1, cloth: 1, steps: 1, room: 1 };
  /** How loud each sound is made (the buffer's peak, before the fx bus) and how far a transfer must go to be heard. */
  AC.GAIN = { cloth: 0.16, shuffle: 0.1, step: 0.22 };
  AC.MIN_SHIFT = 0.25;
  const PEOPLE = ['man', 'woman', 'elder', 'child'],
    num = v => typeof v === 'number' && isFinite(v),
    clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /** A scene's (or the video's) `soundscape` → levels, or problems. */
  AC.levels = function (spec, where, bad) {
    if (spec == null || spec === true) return Object.assign({}, AC.LEVELS);
    if (spec === false) return { tone: 0, cloth: 0, steps: 0, room: 0 };
    if (typeof spec !== 'object' || Array.isArray(spec)) {
      bad(`${where}: false, or { tone, cloth, steps, room } (levels 0…2) — got ${JSON.stringify(spec)}`);
      return Object.assign({}, AC.LEVELS);
    }
    const out = Object.assign({}, AC.LEVELS);
    for (const [k, v] of Object.entries(spec)) {
      if (!(k in AC.LEVELS)) {
        bad(`${where}: no key '${k}' — it takes ${Object.keys(AC.LEVELS).join(', ')} (levels 0…2; false: none)`);
        continue;
      }
      if (v === false) out[k] = 0;
      else if (num(v) && v >= 0 && v <= 2) out[k] = v;
      else bad(`${where}.${k}: a level 0…2 (1 as designed) or false — got ${JSON.stringify(v)}`);
    }
    return out;
  };

  /** A shot (object or sentence) as an object, or null. */
  function shotOf(sc) {
    const raw = sc && sc.shot;
    if (!raw) return null;
    return typeof raw === 'string' ? (REAL.parse ? REAL.parse(raw).shot : null) : raw;
  }
  const listOf = v => (v == null ? [] : Array.isArray(v) ? v : [v]);
  const subjectsOf = d => listOf(d.subject).map(s => (typeof s === 'string' ? { object: s } : s || {}));
  const particlesOf = (d, setDef) => (d.particles == null ? (setDef && setDef.air ? [setDef.air] : []) : listOf(d.particles)).map(p => (typeof p === 'string' ? p : p && p.type));

  /**
   * The seed a person's idle follows: the first number the body draws from its subject's rng (styles/realistic.js gives
   * subject n of scene i rng(S.seed('real') + n · 31); the Vitruvian, MakeHuman and stylized bodies draw their idle seed
   * first). The probe reports the body's own (`idleSeed`): a browser test holds the two together.
   */
  AC.idleSeed = function (videoSeed, i, n) {
    const s = R.seedOf(videoSeed, i, 'real') >>> 0;
    return Math.floor(R.rng(s + n * 31)() * 1e5);
  };

  /** The acoustic of a scene's shot: { set, place, tone, surface, room } (rain wets a hard floor and adds its patter). */
  AC.of = function (d) {
    const set = (d && d.set) || 'studio',
      A = AC.SETS[set] || AC.SETS.studio,
      setDef = (REAL.sets || {})[set],
      parts = particlesOf(d || {}, setDef),
      w0 = d && d.weather,
      // weather that rains from the scene's start (stage 17): `weather: 'rain'`, or a cue at 0 / '@start'
      rainNow = v => v === 'rain' || (v && typeof v === 'object' && !Array.isArray(v) && v.type === 'rain' && v.amount !== 0),
      rain = parts.includes('rain') || rainNow(w0) || (Array.isArray(w0) && w0.some(c => Array.isArray(c) && (c[0] === '@start' || (typeof c[0] === 'number' && c[0] <= 0)) && rainNow(c[1]))),
      wind = parts.includes('blizzard');
    return {
      set,
      place: A.place,
      tone: A.tone * (wind ? 1.8 : 1),
      surface: rain && (A.surface === 'hard' || A.surface === 'tile') ? 'wet' : A.surface,
      room: Object.assign({}, A.room),
      rain,
    };
  };

  /**
   * The soundscape of a realistic video → { events, recipes, scenes }: events in audio.js's shape ({ type: 'buffer', key,
   * t, end, gain, bus, pan, loop, fadeIn, fadeOut, scape }), recipes { kind: 'synth', spec, room } keyed as sound.js keys
   * them, and per scene what was planned (for describe() and the tests). env = { STARTS, DURS, DURATION, seed, loop }.
   */
  AC.plan = function (video, env) {
    const out = { events: [], recipes: {}, scenes: [], problems: [] },
      bad = p => out.problems.push(p);
    if (!video || !Array.isArray(video.scenes)) return out;
    const top = AC.levels(video.soundscape, 'soundscape', bad),
      D = env.DURATION,
      key = r => {
        const k = 'synth:' + JSON.stringify(r);
        out.recipes[k] = r;
        return k;
      },
      push = e => {
        if (e.t >= 0 && e.t < D - 1e-6) out.events.push(Object.assign({ type: 'buffer', pan: 0, rate: 1, loop: false, scape: true }, e));
      };
    video.scenes.forEach((sc, i) => {
      const d = shotOf(sc);
      const lv = AC.levels(sc && sc.soundscape, `scene ${i + 1} soundscape`, bad);
      for (const k in lv) lv[k] *= top[k];
      if (!d) return out.scenes.push(null);
      const A = AC.of(d),
        t0 = env.STARTS[i],
        dur = env.DURS[i],
        room = Object.assign({}, A.room, { wet: A.room.wet * lv.room }),
        info = { scene: i, set: A.set, place: A.place, surface: A.surface, room, tone: 0, cloth: [], steps: [] };
      out.scenes.push(info);
      // ── the room tone: the scene's length, crossfaded 0.4 s into its neighbours (the video's edges cut clean in a loop)
      if (lv.tone > 0) {
        const x = 0.4,
          from = Math.max(0, t0 - x / 2),
          to = Math.min(D, t0 + dur + x / 2),
          span = to - from,
          edge = (t, e) => env.loop && Math.abs(t - e) < 1e-6;
        const beds = [[A.place, A.tone]];
        if (A.rain) beds.push(['rain', 0.008]);
        for (const [place, level] of beds) {
          push({ key: key({ kind: 'synth', spec: { type: 'roomtone', place, dur: Math.min(600, span), seed: i + 1, gain: level * lv.tone } }), t: from, end: to, bus: 'bed', fadeIn: edge(from, 0) ? 0 : Math.min(x, span / 3), fadeOut: edge(to, D) ? 0 : Math.min(x, span / 3), bed: true, id: `room:${i + 1}:${place}` });
          info.tone += level * lv.tone;
        }
        // rain that starts inside the scene (stage 17, a shot's `weather` cues): its patter crossfades in over the cue's
        // ramp, and out again when a later cue clears it
        for (const r of AC.rainSpans(d, i)) {
          const a = t0 + r.from,
            b = Math.min(to, r.to == null ? to : t0 + r.to + r.fadeOut),
            len = b - a;
          if (!(len > 0.2)) continue;
          push({ key: key({ kind: 'synth', spec: { type: 'roomtone', place: 'rain', dur: Math.min(600, len), seed: i + 31, gain: 0.008 * r.amount * lv.tone } }), t: a, end: b, bus: 'bed', fadeIn: Math.min(r.fadeIn, len / 2), fadeOut: r.to == null ? Math.min(x, len / 3) : Math.min(r.fadeOut, len / 2), bed: true, id: `weather:${i + 1}:rain:${r.n}` });
          (info.weather = info.weather || []).push({ kind: 'rain', from: +r.from.toFixed(3), fadeIn: +r.fadeIn.toFixed(3) });
        }
      }
      // a practical switched on a word (stage 17): the switch clicks
      if (lv.steps > 0 && REAL.world && d.practical != null && d.practical !== false) {
        let ev = null;
        try {
          ev = REAL.world.switches(d.practical, tt => R.timeOf(i, tt));
        } catch (e) {
          ev = null;
        }
        for (const [k, e] of (ev || []).entries())
          if (e.t >= 0 && e.t < dur) {
            push({ key: key({ kind: 'synth', spec: { type: 'noise', color: 'white', dur: 0.014 }, room }), t: t0 + Math.max(0, e.t - 0.03), bus: 'fx', gain: 0.06 * lv.steps, pan: 0, id: `switch:${i + 1}:${k}` });
            (info.switches = info.switches || []).push(+e.t.toFixed(3));
          }
      }
      // ── the people: a rustle and a shuffle on every weight shift the body makes in this scene
      const subs = subjectsOf(d),
        people = subs.map((s, n) => ({ s, n })).filter(p => PEOPLE.includes(p.s.object) && !(p.s.options && p.s.options.body === 'sculpt')),
        span = subs.length > 1 ? 0.35 : 0;
      const panOf = n => (subs.length > 1 ? (n / (subs.length - 1) - 0.5) * 2 * span : 0);
      if (REAL.cast && REAL.cast.weightPlan)
        for (const { s, n } of people) {
          const o = s.options || {},
            seed = AC.idleSeed(env.seed, i, n),
            outfit = typeof o.outfit === 'string' ? o.outfit : o.outfit && o.outfit.base,
            fabric = AC.FABRIC[outfit] || (s.object === 'elder' ? 'coat' : 'cotton'),
            plan = REAL.cast.weightPlan(seed, dur + 1),
            // stage 16: a walk's footfalls (its plan, as the body walks it), and no shuffle while walking or seated
            walk = AC.walkOf(s, i, subs, d),
            busy = at => (o.pose === 'sit') || (walk && at > walk.t0 - 0.3 && at < walk.end + 0.5);
          if (walk && lv.steps > 0 && A.surface)
            walk.falls.forEach((f, k) => {
              if (f.t < 0.05 || f.t >= dur - 0.05) return;
              const shuffle = f.kind === 'shuffle';
              push({ key: key({ kind: 'synth', spec: { type: 'step', surface: A.surface, weight: s.object === 'child' ? 0.35 : shuffle ? 0.4 : 0.7, scuff: shuffle ? 0.6 : 0.25, seed: seed + 400 + k }, room }), t: t0 + f.t, bus: 'fx', gain: AC.GAIN.step * lv.steps * (shuffle ? 0.6 : f.f ? 0.92 : 1), pan: panOf(n), id: `walk:${i + 1}:${n}:${k}` });
              info.steps.push(+f.t.toFixed(3));
            });
          for (let k = 1; k < plan.length; k++) {
            const [at, w, tr] = plan[k],
              shift = Math.abs(w - plan[k - 1][1]);
            if (at < 0.15 || at >= dur - 0.2 || shift < AC.MIN_SHIFT || busy(at)) continue;
            const amount = clamp(shift / 1.4, 0.2, 1);
            if (lv.cloth > 0) {
              push({ key: key({ kind: 'synth', spec: { type: 'rustle', fabric, amount: +amount.toFixed(3), dur: +Math.min(2, tr).toFixed(3), seed: seed + k }, room }), t: t0 + at, bus: 'fx', gain: AC.GAIN.cloth * lv.cloth, pan: panOf(n), id: `cloth:${i + 1}:${n}:${k}` });
              info.cloth.push(+at.toFixed(3));
            }
            if (lv.steps > 0 && A.surface) {
              const mid = at + tr * 0.45;
              push({ key: key({ kind: 'synth', spec: { type: 'step', surface: A.surface, weight: s.object === 'child' ? 0.3 : 0.5, scuff: 0.6, seed: seed + k }, room }), t: t0 + mid, bus: 'fx', gain: AC.GAIN.shuffle * lv.steps, pan: panOf(n), id: `shuffle:${i + 1}:${n}:${k}` });
              info.steps.push(+mid.toFixed(3));
            }
          }
        }
      // ── the animals that walk: four footfalls a cycle of the walk clip, from the scene's start (the clip loops on it)
      subs.forEach((s, n) => {
        const o = s.options || {},
          A2 = AC.ANIMALS[s.object];
        if (!A2 || o.pose !== 'walk' || !(lv.steps > 0) || !A.surface) return;
        const m = REAL.cast && REAL.cast.animalModel ? REAL.cast.animalModel(s.object, o) : null,
          clip = m && m.meta && m.meta.clips && m.meta.clips.walk,
          cycle = clip && num(clip.seconds) ? clip.seconds / (o.speed || 1) : A2.cycle,
          surface = s.object === 'horse' && A.surface === 'wood' ? 'hard' : A.surface;
        for (let f = 0; ; f++) {
          const at = (cycle * f) / 4 + cycle * 0.04 * ((f * 7) % 3) / 2;
          if (at >= dur - 0.05) break;
          if (at < 0.05) continue;
          push({ key: key({ kind: 'synth', spec: { type: 'step', surface, weight: A2.weight, seed: 300 + i * 17 + (f % 8) }, room }), t: t0 + at, bus: 'fx', gain: AC.GAIN.step * lv.steps * (f % 2 ? 0.8 : 1), pan: panOf(n), id: `step:${i + 1}:${n}:${f}` });
          info.steps.push(+at.toFixed(3));
        }
      });
    });
    return out;
  };

  /**
   * The spans of rain a shot's `weather` cues bring after its start (scene-local seconds): [{ from, to (null: to the
   * scene's end), fadeIn, fadeOut, amount, n }]. Rain from the start is the set's own bed (AC.of), not a span here. Pure.
   */
  AC.rainSpans = function (d, i) {
    const WD = REAL.world;
    if (!WD || !d || d.weather == null || !Array.isArray(d.weather)) return [];
    let cues = null;
    try {
      cues = WD.weatherCues(d.weather, tt => R.timeOf(i, tt));
    } catch (e) {
      return [];
    }
    const out = [];
    let cur = null;
    for (const c of cues) {
      const a = c.kinds.rain || 0;
      if (a > 0 && !cur && c.t > 0) cur = { from: c.t, to: null, fadeIn: Math.max(0.3, c.ramp), fadeOut: 0, amount: a, n: out.length };
      else if (!(a > 0) && cur) {
        cur.to = c.t;
        cur.fadeOut = Math.max(0.3, c.ramp);
        out.push(cur);
        cur = null;
      }
    }
    if (cur) out.push(cur);
    return out;
  };

  /**
   * A person's walk in scene i (stage 16), as the body will walk it: REAL.cast.walkPlan from the subject's options (its
   * start resolved on the scene's words) → { t0, end, falls: [{ t, f, kind }] } or null. The walk's length is what the
   * footfalls need, on the path the shot lays out (REAL.cast.standsOf: the subject's place, as realistic.js puts it).
   */
  AC.walkOf = function (s, i, subs, d) {
    const o = (s && s.options) || {};
    if (!o.walk || !REAL.cast || !REAL.cast.walkSpecOf || !REAL.cast.MEMBERS[s.object]) return null;
    // the path the body walks: from where the shot places the subject (standsOf, as realistic.js lays the shot out)
    const list = subs || [s],
      n = Math.max(0, list.indexOf(s)),
      setDef = d && REAL.sets ? REAL.sets[typeof d.set === 'string' ? d.set : AC.of(d).set] : null,
      st = REAL.cast.standsOf && REAL.subjects ? REAL.cast.standsOf(list, setDef, x => !!REAL.cast.MEMBERS[x.object])[n] : { at0: s.at || [0, 0, 0], k: s.scale || 1 },
      S = { at: v => R.timeOf(i, v) },
      spec = REAL.cast.walkSpecOf(o.walk, st.at0, s, S, st.k);
    return REAL.cast.walkPlan(spec, REAL.cast.humanSpec(s.object, o).H * st.k);
  };

  /** The build's checks of `soundscape` (the video's and every scene's): realistic.js's validate() reports them. */
  AC.validate = function (video) {
    const out = [];
    AC.levels(video && video.soundscape, 'soundscape', p => out.push(p));
    ((video && video.scenes) || []).forEach((sc, i) => sc && AC.levels(sc.soundscape, `scene ${i + 1} soundscape`, p => out.push(p)));
    return out;
  };
})(window.Reel);
