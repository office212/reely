/*!
 * styles/_world.js — the world alive (loaded by styles/realistic.js; stage 17 of PROGRAM.md)
 * ─────────────────────────────────────────────────────────────────────────────
 * Pure functions of their arguments, shared by the renderer, the build's validation, the soundscape and the unit tests.
 * A shot can change inside its scene:
 *
 *   light: [[time, rig, ease], …]          keys of light rigs: the rig at each key, blended between them (the sun's
 *                                          direction, the key, fill and rim, the sky, the fog, the grade) — a sunset is
 *                                          [['@start', 'golden'], ['@end', 'dusk']]; one name is a rig for the whole scene
 *   weather: [[time, kind, ramp], …]       cues: from each time the weather is `kind` (rain snow blizzard mist, or null:
 *                                          clear), built up over `ramp` seconds (rain 2.5); a street gets wet under rain
 *                                          (its floor's mirror follows) and the room tone crossfades to rain's patter
 *   practical: '@word' | { on, off, flicker } | [ … ]   the set's lamp (the room's floor lamp, the street's lamps) switched
 *                                          on (and off) on a word, with a tube's warm-up flicker
 *   screen: { on, off, at: 'face' | [x, y, z], color, intensity }   a phone's screen lighting the lead's face from below:
 *                                          a small cool light that wakes on its word and shimmers with what it shows
 *   cold: true | 0…2                       breath vapour: every person and animal breathes out a small puff, and a speaker
 *                                          breathes out on the words (default on under snow or blizzard weather)
 *
 * and the animals watch: a dog, a cat or a horse in a shot with a speaking person turns its head to the speaker, looks
 * away now and then (seeded, never on a clock) and flicks an ear on the stressed words (watchPlan, watchAt).
 *
 *   rigAt(track, t) → { from, to, k }   ·   mixRig(A, B, k) → a rig   ·   weatherAt(cues, t) → { rain, snow, …, wet }
 *   switchAt(events, t, seed) → 0…1     ·   screenAt(spec, t, seed) → 0…1   ·   exhaleAt(breath, t, words) → 0…1.3
 *   puffs(flow, t, seed, n, life) → [{ j, age, born, a, off: [fwd, up, side], size }]   ·   watchPlan / watchAt
 */
(function (R) {
  'use strict';
  const REAL = (R.real = R.real || {}),
    WD = (REAL.world = {}),
    clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)),
    lerp = (a, b, k) => a + (b - a) * k,
    num = v => typeof v === 'number' && isFinite(v),
    PI = Math.PI;
  /** A hash of (seed, k) → [0, 1). */
  const hash = (s, k) => {
    let h = (Math.imul((s | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((k | 0) + 0x632be5ab, 0xc2b2ae35)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  WD.hash = hash;
  const easeOf = name => (R.ease && R.ease[name]) || (k => k);

  /** ' — did you mean 'x'?' for a near miss among `have`, or ''. */
  function near(want, have) {
    const d = (a, b) => {
      const m = [];
      for (let i = 0; i <= a.length; i++) m[i] = [i];
      for (let j = 0; j <= b.length; j++) m[0][j] = j;
      for (let i = 1; i <= a.length; i++)
        for (let j = 1; j <= b.length; j++) {
          m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
          if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) m[i][j] = Math.min(m[i][j], m[i - 2][j - 2] + 1); // a swap of two letters is one slip
        }
      return m[a.length][b.length];
    };
    let best = null,
      bd = Infinity;
    for (const h of have) {
      const x = d(String(want).toLowerCase(), h);
      if (x < bd) (bd = x), (best = h);
    }
    return best && bd <= Math.max(1, Math.floor(best.length / 3)) ? ` — did you mean '${best}'?` : '';
  }
  WD.near = near;

  // ── the light: keys of rigs, blended ─────────────────────────────────────
  /** A shot's `light` → keys [[t, rig, ease]] sorted by time (at: a time or anchor → seconds), or null for one rig. */
  WD.lightTrack = function (spec, at) {
    if (!Array.isArray(spec)) return null;
    return spec.map(([t, rig, e]) => [at(t), rig, e || 'ioSine']).sort((a, b) => a[0] - b[0]);
  };
  /** Where a light track is at t: the rig before, the rig after and how far between (eased). Pure. */
  WD.rigAt = function (track, t) {
    if (!track || !track.length) return null;
    if (t <= track[0][0]) return { from: track[0][1], to: track[0][1], k: 0 };
    for (let i = 1; i < track.length; i++) {
      const [t1, rig, e] = track[i];
      if (t < t1) {
        const [t0, r0] = track[i - 1],
          u = t1 > t0 ? (t - t0) / (t1 - t0) : 1;
        return { from: r0, to: rig, k: clamp(easeOf(e)(clamp(u))) };
      }
    }
    const last = track[track.length - 1][1];
    return { from: last, to: last, k: 0 };
  };
  const hexRGB = h => {
    const s = String(h).replace('#', '');
    return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
  };
  const toHex = c => '#' + c.map(v => Math.round(clamp(v) * 255).toString(16).padStart(2, '0')).join('');
  const isHex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
  /** Two colours blended in linear light (a sunset's colours pass through warm, never through grey). */
  WD.mixHex = (a, b, k) => {
    const A = hexRGB(a).map(v => v ** 2.2),
      B = hexRGB(b).map(v => v ** 2.2);
    return toHex(A.map((v, i) => lerp(v, B[i], k) ** (1 / 2.2)));
  };
  /**
   * Two rigs blended at k: numbers and colours between them, the sun's direction by its angles, the white balance by
   * channel; a studio's softbox and the sky's extras (stars, aurora, cloud) fade as numbers. k 0 is A exactly, 1 B. Pure.
   */
  WD.mixRig = function (A, B, k) {
    if (!(k > 0) || A === B) return Object.assign({}, A);
    if (k >= 1) return Object.assign({}, B);
    const out = {},
      sb = v => (v ? 1 : 0),
      cloudOf = L => (L.cloud == null ? (L.softbox ? 0 : 0.5) : L.cloud);
    for (const key of new Set([...Object.keys(A), ...Object.keys(B)])) {
      const a = A[key],
        b = B[key];
      if (key === 'about') continue;
      if (key === 'softbox') {
        const x = lerp(sb(a), sb(b), k);
        if (x > 0) out.softbox = x;
        continue;
      }
      if (key === 'cloud') continue;
      if (isHex(a) && isHex(b)) out[key] = WD.mixHex(a, b, k);
      else if (num(a) || num(b)) out[key] = lerp(num(a) ? a : 0, num(b) ? b : 0, k);
      else if (Array.isArray(a) && Array.isArray(b)) out[key] = a.map((v, i) => lerp(v, b[i], k));
      else out[key] = k < 0.5 ? (a == null ? b : a) : b == null ? a : b;
    }
    out.cloud = lerp(cloudOf(A), cloudOf(B), k);
    out.about = `${A.about || ''} → ${B.about || ''}`;
    return out;
  };

  // ── weather: cues that build up ──────────────────────────────────────────
  // what each kind of weather brings: the particles it falls as, how long it takes to build, whether it wets the ground
  WD.WEATHER = {
    rain: { particles: 'rain', ramp: 2.5, wets: true, outdoor: true },
    snow: { particles: 'snow', ramp: 3, cold: true, outdoor: true },
    blizzard: { particles: 'blizzard', ramp: 3, cold: true, outdoor: true },
    mist: { particles: 'mist', ramp: 4 },
  };
  WD.WET_TIME = 5; // seconds of full rain until the ground is soaked
  const kindsOf = v => (v == null || v === 'clear' || v === false ? {} : typeof v === 'string' ? { [v]: 1 } : v && typeof v === 'object' && v.type ? { [v.type]: v.amount == null ? 1 : v.amount } : {});
  /** A shot's `weather` → cues [{ t, kinds: { rain: 1 }, ramp }] sorted (one kind → a cue at 0), or null. */
  WD.weatherCues = function (spec, at) {
    if (spec == null || spec === false) return null;
    if (!Array.isArray(spec)) return [{ t: 0, kinds: kindsOf(spec), ramp: 0 }];
    return spec
      .map(c => {
        const [t, v, ramp] = c,
          kinds = kindsOf(v),
          first = Object.keys(kinds)[0];
        return { t: at(t), kinds, ramp: num(ramp) ? ramp : v && typeof v === 'object' && num(v.ramp) ? v.ramp : first ? WD.WEATHER[first].ramp : 2 };
      })
      .sort((a, b) => a.t - b.t);
  };
  /** Every kind a set of cues ever brings. */
  WD.kinds = cues => [...new Set((cues || []).flatMap(c => Object.keys(c.kinds)))];
  /** One kind's level at t: each cue moves it from where it is toward its amount over its ramp (a cue at or before the
   *  scene's start is there at once). */
  function levelOf(cues, kind, t) {
    let from = 0,
      to = 0,
      t0 = -Infinity,
      r = 0;
    const val = x => (r > 0 ? lerp(from, to, easeOf('ioSine')(clamp((x - t0) / r))) : x >= t0 ? to : from);
    for (const c of cues) {
      if (c.t > t) break;
      from = val(c.t);
      to = c.kinds[kind] || 0;
      t0 = c.t;
      r = c.t <= 0 ? 0 : c.ramp;
    }
    return val(t);
  }
  /** The weather at t: each kind's level 0…1 and how wet the ground is (rain soaks it in WET_TIME; it does not dry in a
   *  scene; rain from the start is wet from the start). Pure. */
  WD.weatherAt = function (cues, t) {
    const out = { wet: 0 };
    if (!cues) return out;
    for (const k of WD.kinds(cues)) out[k] = levelOf(cues, k, t);
    if (out.rain != null) {
      let s = levelOf(cues, 'rain', 0) * WD.WET_TIME;
      const dt = 0.05;
      for (let x = dt / 2; x < t; x += dt) s += levelOf(cues, 'rain', x) * Math.min(dt, t - x + dt / 2);
      out.wet = clamp(s / WD.WET_TIME);
    }
    return out;
  };

  // ── practicals and screens: switches on a word ───────────────────────────
  /** `practical` (or a screen's on / off) → events [{ t, on: bool, flicker }] sorted. */
  WD.switches = function (spec, at) {
    if (spec == null || spec === false) return null;
    const list = Array.isArray(spec) ? spec : [spec],
      ev = [];
    for (const s of list) {
      if (typeof s === 'string' || num(s)) ev.push({ t: at(s), on: true, flicker: true });
      else if (s && typeof s === 'object') {
        if (s.on != null) ev.push({ t: at(s.on), on: true, flicker: s.flicker !== false });
        if (s.off != null) ev.push({ t: at(s.off), on: false, flicker: false });
      }
    }
    return ev.sort((a, b) => a.t - b.t);
  };
  WD.WARM = 0.5; // seconds a lamp takes to strike and settle
  /** How far a switched light is on at t, 0…1: off before its first `on` (on, when the first event is an `off`); a lamp
   *  strikes with a seeded flicker (two or three flashes, a dip, then up to full) over WARM; off fades in 0.12 s. Pure. */
  WD.switchAt = function (events, t, seed = 1) {
    if (!events || !events.length) return 1;
    let v = events[0].on ? 0 : 1;
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (e.t > t) break;
      const d = t - e.t;
      if (!e.on) v = v * (1 - clamp(d / 0.12));
      else if (!e.flicker) v = Math.max(v, clamp(d / 0.15));
      else {
        // the strike: short flashes at seeded moments, then the tube settles to full
        const s = seed + i * 7,
          n = 2 + Math.floor(hash(s, 1) * 2);
        let f = 0;
        for (let j = 0; j < n; j++) {
          const c = 0.02 + j * (0.1 + 0.05 * hash(s, 10 + j)),
            w = 0.035 + 0.03 * hash(s, 20 + j);
          if (d >= c && d < c + w) f = Math.max(f, 0.55 + 0.4 * hash(s, 30 + j));
        }
        const rise = clamp((d - 0.28) / (WD.WARM - 0.28));
        v = Math.max(d < WD.WARM ? f : 0, rise * rise * (3 - 2 * rise), d >= WD.WARM ? 1 : 0);
      }
    }
    return clamp(v);
  };
  /** A screen's spec → { events, at, color, intensity } (true: on from the start, at the face; '@word': on there). */
  WD.screenSpec = function (spec, at) {
    if (spec == null || spec === false) return null;
    const s = spec === true ? {} : typeof spec === 'string' || num(spec) ? { on: spec } : spec;
    return {
      events: s.on != null || s.off != null ? WD.switches({ on: s.on, off: s.off, flicker: false }, at) : null,
      at: s.at == null ? 'face' : s.at,
      color: s.color || '#a9c8ff',
      intensity: num(s.intensity) ? s.intensity : 1,
    };
  };
  /** A screen's light at t, 0…1.1: its switch, and the shimmer of what it shows (a new picture every 0.4–1.1 s, each a
   *  little brighter or darker, crossfaded in 0.12 s). Pure. */
  WD.screenAt = function (sp, t, seed = 1) {
    if (!sp) return 0;
    const on = sp.events ? WD.switchAt(sp.events, t, seed) : 1;
    // the pictures: a renewal process of cuts
    let c = 0,
      k = 0,
      prev = 0;
    while (c <= t && k < 10000) {
      prev = c;
      c += 0.4 + 0.7 * hash(seed + 3, k);
      k++;
    }
    const lv = j => 0.86 + 0.24 * hash(seed + 5, j),
      x = clamp((t - prev) / 0.12);
    return on * lerp(lv(k - 2), lv(k - 1), x);
  };

  // ── breath vapour ────────────────────────────────────────────────────────
  /** How cold a shot is: `cold` as written (true 1, a number 0…2, false 0), else 1 when its weather brings snow. */
  WD.coldOf = function (d, cues) {
    if (d && d.cold != null) return d.cold === true ? 1 : d.cold === false ? 0 : clamp(+d.cold, 0, 2);
    return WD.kinds(cues).some(k => WD.WEATHER[k] && WD.WEATHER[k].cold) ? 1 : 0;
  };
  /**
   * How hard a body breathes out at t (0…1.3): the fall of its breath curve breath(t) (0 out … 1 in), and while it speaks
   * (a word of `words` under way) a steady flow of its own. Pure (breath is).
   */
  WD.exhaleAt = function (breath, t, words) {
    const h = 0.06,
      fall = Math.max(0, (breath(t - h) - breath(t + h)) / (2 * h));
    let speak = 0;
    if (Array.isArray(words))
      for (const w of words) {
        if (w.t0 > t) break;
        if (t < w.t1 + 0.08) speak = 0.7;
      }
    return clamp(fall * 0.9, 0, 1) + speak * 0.6;
  };
  WD.PUFF = { n: 36, life: 2.2 };
  /**
   * The puffs alive at t: n slots, each born every `life` seconds at its own phase, as strong as the flow when it was born.
   * → [{ j, age, born, a, off: [forward, up, side] metres from the mouth, size: metres across }]. Pure.
   */
  WD.puffs = function (flow, t, seed = 1, n = WD.PUFF.n, life = WD.PUFF.life) {
    const out = [];
    for (let j = 0; j < n; j++) {
      const ph = (j / n) * life,
        cyc = Math.floor((t - ph) / life),
        born = cyc * life + ph,
        age = t - born,
        f = flow(born);
      if (!(f > 0.02)) continue;
      const u = age / life,
        e = clamp(age / 0.4),
        a = f * Math.pow(1 - u, 1.6) * e * e * (3 - 2 * e); // thin at the lips (a breath is clear as it leaves), densest a hand's width out
      if (a < 0.004) continue;
      const hx = hash(seed + j, cyc),
        hy = hash(seed + j + 101, cyc),
        sp = 0.18 + 0.12 * hash(seed + j + 211, cyc); // how fast the breath leaves the mouth
      out.push({
        j,
        age,
        born,
        a,
        off: [0.04 + sp * Math.pow(age, 0.55), 0.03 * age + 0.035 * age * age - 0.015, (hx - 0.5) * 0.09 * Math.pow(age, 0.8) + (hy - 0.5) * 0.02],
        size: 0.03 + 0.16 * Math.pow(u, 0.7),
      });
    }
    return out;
  };

  // ── an animal that watches the speaker ───────────────────────────────────
  const WATCH = { gap: [2.4, 5.8], hold: [0.6, 1.5], blend: 0.28, ear: 0.6 };
  WD.WATCH = WATCH;
  /**
   * An animal's watching through a scene: look-aways (seeded gaps of 2.4–5.8 s, each held 0.6–1.5 s, toward a side and a
   * little down or up) and ear flicks on the stressed words of the say — a *starred* word, a word of seven letters or
   * more, a word before a '!' — at most one each 0.6 s. Pure.
   */
  WD.watchPlan = function (words, seed, until = 60) {
    const aways = [];
    let t = 0.8 + hash(seed, 1) * 2.4;
    for (let k = 0; t < until && k < 400; k++) {
      const hold = lerp(WATCH.hold[0], WATCH.hold[1], hash(seed + 7, k)),
        side = hash(seed + 9, k) < 0.5 ? -1 : 1;
      aways.push({ t0: t, t1: t + hold, dir: [side * (0.45 + 0.4 * hash(seed + 11, k)), (hash(seed + 13, k) - 0.6) * 0.4] });
      t += hold + lerp(WATCH.gap[0], WATCH.gap[1], hash(seed + 17, k));
    }
    const ears = [];
    let last = -Infinity;
    for (const w of Array.isArray(words) ? words : []) {
      const raw = String(w.w || ''),
        bare = raw.replace(/[^A-Za-z']/g, '');
      if (!(/\*/.test(raw) || bare.length >= 7 || /!/.test(raw))) continue;
      const at = w.t0 + 0.05;
      if (at - last < WATCH.ear) continue;
      ears.push({ t: at, side: hash(seed + 23, ears.length) < 0.5 ? 0 : 1, both: hash(seed + 29, ears.length) < 0.3 });
      last = at;
    }
    return { aways, ears };
  };
  /** The watch at t: { look 0…1 (1: on the speaker), away: [yaw, pitch] radians laid over, ears: [l, r] 0…1 }. Pure. */
  WD.watchAt = function (plan, t) {
    let away = 0,
      dir = [0, 0];
    for (const a of plan.aways) {
      if (a.t0 > t + 1) break;
      const b = WATCH.blend,
        v = clamp((t - a.t0) / b) * clamp((a.t1 + b - t) / b);
      if (v > away) (away = v), (dir = a.dir);
    }
    const s = away * away * (3 - 2 * away),
      ears = [0, 0];
    for (const e of plan.ears) {
      const d = t - e.t;
      if (d < 0) break;
      if (d > 0.3) continue;
      const v = Math.sin((d / 0.3) * PI) ** 0.7;
      ears[e.side] = Math.max(ears[e.side], v);
      if (e.both) ears[1 - e.side] = Math.max(ears[1 - e.side], v * 0.8);
    }
    return { look: 1 - s, away: [dir[0] * s, dir[1] * s], ears };
  };
  WD.ANIMALS = ['dog', 'cat', 'horse'];

  // ── the build's checks ───────────────────────────────────────────────────
  const SETS_WITH_LAMPS = ['room', 'street'];
  const INDOOR = ['room', 'lab'];
  /** The problems with a shot's stage-17 keys; timeOf(t) resolves a time or anchor (throws on a bad one). */
  WD.validate = function (d, where, timeOf) {
    const out = [],
      time = (t, key) => {
        if (!(num(t) || typeof t === 'string')) {
          out.push(`${where}.${key}: a time — seconds or a word anchor ('@word') — got ${JSON.stringify(t)}`);
          return;
        }
        try {
          timeOf(t);
        } catch (e) {
          out.push(`${where}.${key}: ${String(e.message).replace(/^scene \d+: /, '')}`);
        }
      },
      lights = Object.keys(REAL.lights || {});
    // light: a rig, or keys
    if (Array.isArray(d.light)) {
      if (d.light.length < 1) out.push(`${where}.light: keys [[time, rig, ease], …] — at least one`);
      d.light.forEach((k, i) => {
        if (!Array.isArray(k) || k.length < 2) return out.push(`${where}.light[${i}]: a key is [time, rig] or [time, rig, ease] — got ${JSON.stringify(k)}`);
        time(k[0], `light[${i}]`);
        if (!REAL.lights[k[1]]) out.push(`${where}.light[${i}]: no light rig ${JSON.stringify(k[1])}${near(k[1], lights)} (have: ${lights.join(', ')})`);
        if (k[2] != null && !(R.ease && R.ease[k[2]])) out.push(`${where}.light[${i}]: no ease ${JSON.stringify(k[2])}${near(k[2], Object.keys(R.ease || {}))}`);
      });
    }
    // weather
    if (d.weather != null && d.weather !== false) {
      const kinds = Object.keys(WD.WEATHER),
        kind = (v, key) => {
          if (v == null || v === 'clear' || v === false) return null;
          const k = typeof v === 'string' ? v : v && typeof v === 'object' ? v.type : undefined;
          if (!WD.WEATHER[k]) {
            out.push(`${where}.${key}: no weather ${JSON.stringify(k === undefined ? v : k)}${near(k, kinds)} (have: ${kinds.join(', ')}, or null: clear)`);
            return null;
          }
          if (v && typeof v === 'object') {
            for (const x of Object.keys(v)) if (!['type', 'amount', 'ramp'].includes(x)) out.push(`${where}.${key}: no key '${x}'${near(x, ['type', 'amount', 'ramp'])} — a weather takes { type, amount, ramp }`);
            if (v.amount != null && !(num(v.amount) && v.amount >= 0 && v.amount <= 2)) out.push(`${where}.${key}.amount: 0…2 (1 as designed)`);
          }
          return k;
        };
      const seen = [];
      if (Array.isArray(d.weather))
        d.weather.forEach((c, i) => {
          if (!Array.isArray(c) || c.length < 2) return out.push(`${where}.weather[${i}]: a cue is [time, kind] or [time, kind, ramp seconds] — got ${JSON.stringify(c)}`);
          time(c[0], `weather[${i}]`);
          seen.push(kind(c[1], `weather[${i}]`));
          if (c[2] != null && !(num(c[2]) && c[2] >= 0 && c[2] <= 30)) out.push(`${where}.weather[${i}]: the ramp is 0…30 seconds — got ${JSON.stringify(c[2])}`);
        });
      else seen.push(kind(d.weather, 'weather'));
      const set = d.set || 'studio';
      for (const k of seen) if (k && WD.WEATHER[k].outdoor && INDOOR.includes(set)) out.push(`${where}.weather: ${k} falls outdoors — the ${set} has a roof (shoot it on the street, snow, tundra …)`);
    }
    // practicals
    if (d.practical != null && d.practical !== false) {
      const set = d.set || 'studio';
      if (!SETS_WITH_LAMPS.includes(set)) out.push(`${where}.practical: the ${set} has no lamp to switch — the sets with one: ${SETS_WITH_LAMPS.join(', ')}`);
      (Array.isArray(d.practical) ? d.practical : [d.practical]).forEach((p, i) => {
        const key = Array.isArray(d.practical) ? `practical[${i}]` : 'practical';
        if (typeof p === 'string' || num(p)) return time(p, key);
        if (!p || typeof p !== 'object') return out.push(`${where}.${key}: '@word' (on at that word) or { on, off, flicker } — got ${JSON.stringify(p)}`);
        for (const x of Object.keys(p)) if (!['on', 'off', 'flicker'].includes(x)) out.push(`${where}.${key}: no key '${x}'${near(x, ['on', 'off', 'flicker'])} — a practical takes { on, off, flicker }`);
        if (p.on == null && p.off == null) out.push(`${where}.${key}: say when — { on: '@word' } or { off: '@word' }`);
        if (p.on != null) time(p.on, key + '.on');
        if (p.off != null) time(p.off, key + '.off');
      });
    }
    // the screen
    if (d.screen != null && d.screen !== false && d.screen !== true) {
      const s = d.screen,
        keys = ['on', 'off', 'at', 'color', 'intensity'];
      if (typeof s === 'string' || num(s)) time(s, 'screen');
      else if (!s || typeof s !== 'object' || Array.isArray(s)) out.push(`${where}.screen: true, '@word' (on at that word), or { ${keys.join(', ')} } — got ${JSON.stringify(s)}`);
      else {
        for (const x of Object.keys(s)) if (!keys.includes(x)) out.push(`${where}.screen: no key '${x}'${near(x, keys)} — a screen takes { ${keys.join(', ')} }`);
        if (s.on != null) time(s.on, 'screen.on');
        if (s.off != null) time(s.off, 'screen.off');
        if (s.at != null && s.at !== 'face' && !(Array.isArray(s.at) && s.at.length === 3 && s.at.every(num))) out.push(`${where}.screen.at: 'face' (the default: just below and in front of the lead's face) or [x, y, z] in metres`);
        if (s.color != null && !isHex(s.color)) out.push(`${where}.screen.color: a #rrggbb colour (default #a9c8ff, a cool screen)`);
        if (s.intensity != null && !(num(s.intensity) && s.intensity >= 0 && s.intensity <= 5)) out.push(`${where}.screen.intensity: 0…5 (1 as designed)`);
      }
    }
    if (d.cold != null && d.cold !== true && d.cold !== false && !(num(d.cold) && d.cold >= 0 && d.cold <= 2)) out.push(`${where}.cold: true (breath vapour), false, or 0…2 — how much breath shows`);
    return out;
  };
})(typeof window !== 'undefined' ? window.Reel : globalThis.Reel);
