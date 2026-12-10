/* modules/sfx.js — the designed effects library, its palettes and the wiring that scores a video with it */
/**
 * Reel.sfx — a sound pack made of Reel.synth: every sound is synthesised sample by sample in JavaScript (no sample files),
 * a pure function of (name, pitch, variation, tuning) — the same bytes in node and in every browser.
 *
 * THE LIBRARY. Seventy-odd named sounds in families — ui · whoosh · impact · riser · tonal · liquid · paper · glass ·
 * pixel · misc (`reely sfx list`, the catalog below). Each has
 *     dur     its length in seconds, known before it is made (what a scheduler needs)
 *     sync    seconds into the sound of the moment it is ABOUT: 0 for a hit, the end of a riser, the peak of a whoosh —
 *             the wiring starts a sound `sync` early so that moment lands on the picture's
 *     level   its peak in dBFS at gain 1 (a click is quiet, a boom is not)
 *     tuned   true: its notes are taken from the score's key and scale (Reel.audio's //@music key= and the mood's scale),
 *             so a chime is never out of tune with the music; `pitch` then moves it by whole chord tones and octaves
 * and takes `pitch` (× frequency; 1 as designed), `gain`, `pan` and a `variation` (0, 1, 2, …: a seed — small detunes,
 * other grains, other timings; audio.js deals them round-robin, so a sound repeated never repeats itself).
 *
 * IN A SCENE FILE the names are effects like any other: `sfx: [{ at: '3:@pour', fx: 'pour', gain: 0.8 }]`, a track's
 * `sfx`, a `sound.cues` `fx`. A video that names none of them and keeps //@sfx as it was sounds exactly as before.
 *
 * PALETTES. `//@sfx punchy | organic | digital | cinematic` scores the video with the library — ONE rule: the designed
 * defaults are on with one of these four names and only then (`subtle`, `classic`, `off` and no //@sfx are what they
 * always were). A designed palette replaces the style's cut and title sounds and the director's seeded accents by sounds
 * placed on what the scene file says happens:
 *     cuts        every transition type its own sound (a fold folds paper, a curl flips a page, a liquid wipe splashes, a
 *                 zoom-through rushes past, a flash shimmers …), peaking on the cut
 *     titles      a title that enters
 *     blocks      a block's entrance (by block type), its timed items, a counter's count-up (ticks that accelerate and
 *                 rise, a landing chime in the score's key), a liquid's pour, drops and fizz, a particles burst, a fold
 *                 block's unfolding, a pin, a badge, the lens of a zoom
 *     type        a kinetic scene's emphasised (*starred*) words slam
 *     light       a shine glints, a flare swells
 *     the turn    a riser into the director's turn and an impact on it
 * The material follows the STYLE's family where the picture has one (paper styles sound of paper, neon and pixel
 * electric and 8-bit, glass styles of glass, wood styles of wood); the palette sets the rest and how hard it hits.
 * Nothing doubles: of two sounds within 0.1 s the more important stays, a sound within 0.1 s of one the video writes
 * itself (`sfx`, a `sound` cue) is left out, and foley — which listens to the picture after this — fills only the gaps.
 * A sound within 60 ms of a line of the score's beat grid is moved onto it. A sound whose moment falls on a spoken word,
 * or within 0.45 s before one (a long one: while 60 % of its length, up to 1.2 s, rings), plays 6 dB lower, and a loud
 * one (a thud, a boom: over −14 dB) lower again by its excess (a riser when its last 0.8 s run over speech).
 *
 * THE MIX under a designed palette (audio.js): the fx bus dips 4 dB around 2 kHz (1–4 kHz) while a word is spoken — on
 * top of the duck — and runs through its own glue compressor; every library sound is soft-clipped under −1 dBFS.
 *
 * API   Reel.sfx.make(name, { pitch, variation, tune: { key, scale } }) → a stereo buffer · .dur(name) · .names() ·
 *       .list() → [{ name, family, about, dur, sync, level, tuned }] · .score(ctx) → the events of a designed palette ·
 *       .slot(palette, style, slot) · PALETTES, FAMILIES, DESIGNED.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const TAU = Math.PI * 2,
    DESIGNED = ['punchy', 'organic', 'digital', 'cinematic'],
    KNOWN = ['subtle', 'classic', 'off'].concat(DESIGNED),
    DEDUP = 0.1, // seconds: of two sounds this close the more important one stays
    UNDER = 0.5, // × the gain of a sound that lands on a spoken word or within 0.45 s before one
    UNDER_RISER = 0.5, // × the gain of a riser whose last 0.8 s run over speech
    BEFORE = 0.45, // s before a word that still counts as on it: reely qa hears the voice in 0.4 s windows, so a knock 0.35 s ahead of a word sat over its onset
    LOUD = -14, // dB: a library sound louder than this (a thud, a boom) is set down further under a word, by its excess
    RING = 0.6, // the share of a sound's length (at most 1.2 s) whose tail still counts as on a word: a boom 0.9 s ahead rings over it
    SNAP = 0.06, // seconds: a sound this close to a beat-grid line is moved onto it
    VARIATIONS = 5, // the round-robin: a repeated sound comes back as itself after five others
    clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v),
    num = v => typeof v === 'number' && isFinite(v),
    quote = v => JSON.stringify(v),
    Y = () => R.synth;

  // ══════════════════════════ helpers for the recipes ═══════════════════════
  /** attack a, then an exponential fall to nothing at d */
  const dec = (a, d) => [[0, 0], [a, 1, 'lin'], [d, 0.001, 'exp'], [d + 0.004, 0, 'lin']];
  /** a swell: up to 1 at share `pk` of d (curve p), down to nothing */
  const swl = (d, pk = 0.5, p = 1.6) => [[0, 0], [d * pk, 1, p], [d, 0, 1 / p]];
  const at = (buffer, t, gain = 1) => ({ buffer, at: t, gain });
  const mixOf = list => Y().mix(list.filter(Boolean));
  const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  /**
   * What a recipe is handed: p (pitch ×), r (the seeded rng of this name and variation), v(lo, hi), j(cents) a seeded
   * detune factor, seed, and the tuning: tri(k, octave) the k-th tone of the tonic chord going up (0 root, 1 third, 2
   * fifth, 3 the octave …), deg(k, octave) the k-th scale step — in Hz, from the score's key and scale.
   */
  function ctxOf(name, o) {
    const variation = Math.round(o.variation || 0),
      seed = R.seedOf('sfx', name, variation),
      r = R.rng(seed),
      tune = o.tune || {},
      key = num(tune.key) ? ((Math.round(tune.key) % 12) + 12) % 12 : 0,
      scale = Array.isArray(tune.scale) && tune.scale.length === 7 ? tune.scale : MAJOR,
      base = 60 + key - (key > 6 ? 12 : 0), // the tonic nearest middle C
      p = num(o.pitch) && o.pitch > 0 ? o.pitch : 1,
      semis = Math.round(12 * Math.log2(p)),
      octs = Math.floor((semis + 2) / 12), // a tuned sound moves by octaves and chord tones, never between the notes
      step = Math.round(((semis - octs * 12) / 12) * 3),
      deg = (k, oct = 0) => midiHz(base + scale[((k % 7) + 7) % 7] + 12 * (Math.floor(k / 7) + oct + octs)),
      tri = (k, oct = 0) => deg([0, 2, 4][(((k + step) % 3) + 3) % 3] + 7 * Math.floor((k + step) / 3), oct);
    return { name, p, r, seed, variation, v: (lo, hi) => lo + (hi - lo) * r(), j: (cents = 12) => (variation ? Math.pow(2, (cents * (r() * 2 - 1)) / 1200) : 1), deg, tri, first: variation === 0 };
  }

  // ══════════════════════════ the library ═══════════════════════════════════
  const LIB = {};
  const FAMILIES = {
    ui: 'interface sounds: small, dry, in front',
    whoosh: 'air that moves: the sound of a cut and of anything that flies',
    impact: 'hits with weight: a landing, a slam, the turn',
    riser: 'tension in and out: noise and tone that climb to a moment, or fall away from it',
    tonal: 'sparkles, chimes and plucks in the score’s key',
    liquid: 'pops, bubbles, drips, a splash, fizz, a pour — for the liquid and particles blocks',
    paper: 'paper handled: a fold, a tear, a page, a crumple — for the fold and curl cuts and the paper styles',
    glass: 'glass and electricity: taps, clinks, a neon tube’s buzz and flicker, a zap',
    pixel: '8-bit: square-wave blips, a coin, a jump, a power-up',
    misc: 'a camera shutter, a heartbeat, a clock, reverse swells, a record scratch, a tape stop, a boing, a notification',
  };
  /** Add a sound: def { family, about, dur, sync, level (dBFS peak at gain 1), rev (the bus reverb send), tuned, wide, make(P) }. */
  function define(name, def) {
    if (!FAMILIES[def.family]) throw new Error(`Reel.sfx.define('${name}'): family ${quote(def.family)} — use one of ${Object.keys(FAMILIES).join(' ')}`);
    LIB[name] = Object.assign({ name, sync: 0, level: -9, rev: 0.08, tuned: false, wide: false, tuneAt: null }, def);
  }
  const noiseTick = (P, f, len, type = 'highpass', q = 0.8) => Y().noise({ color: 'white', dur: len, seed: P.seed, filter: { type, f, q }, env: dec(0.0004, len * 0.8), gain: 0.6 });
  const sineDrop = (f0, f1, glide, d, attack = 0.002) => Y().tone({ f: f0, pitch: [[0, 1], [glide, f1 / f0, 'exp']], dur: d + 0.01, env: dec(attack, d), gain: 0.7 });
  /** a struck body: a sine that falls f0 → f1, phase-modulated by itself at the strike — harmonics a phone speaker plays, which die into the pure low tone */
  const body = (f0, f1, glide, d, idx = 2.2, attack = 0.0015) => Y().fm({ f: f0, ratio: 1, index: [[0, idx], [d * 0.45, 0.08, 'exp']], pitch: [[0, 1], [glide, f1 / f0, 'exp']], dur: d + 0.01, env: dec(attack, d), gain: 0.7 });
  const bell = (f, d, o = {}) => Y().fm({ f, ratio: o.ratio || 3.5, index: [[0, o.index == null ? 2.2 : o.index], [d * 0.6, 0.05, 'exp']], dur: d, env: dec(o.attack || 0.002, d * 0.95), gain: 0.5 });
  const bubbleAt = (f, d = 0.07, rise = 1.9) => Y().tone({ f, pitch: [[0, 1], [d, rise, 'exp']], dur: d + 0.02, env: dec(0.004, d), gain: 0.6 });

  // ── ui ────────────────────────────────────────────────────────────────────
  define('uiClick', { family: 'ui', about: 'a button click: a short woody tick with a breath of air', dur: 0.06, level: -15, rev: 0.02,
    make: P => mixOf([at(Y().modal({ f: 1900 * P.p * P.j(40), material: 'wood', dur: 0.05, hardness: 0.95, decay: 0.5, seed: P.seed }), 0), at(noiseTick(P, 5200, 0.006), 0, 0.5)]) });
  define('uiTick', { family: 'ui', about: 'the smallest tick: a list item, a step', dur: 0.035, level: -19, rev: 0.02,
    make: P => mixOf([at(noiseTick(P, 4200 * P.p, 0.008, 'bandpass', 2.5), 0), at(Y().tone({ f: 3100 * P.p * P.j(60), dur: 0.02, env: dec(0.0005, 0.014), gain: 0.25 }), 0)]) });
  define('uiToggleOn', { family: 'ui', about: 'a switch on: two soft blips, the second a fifth higher', dur: 0.2, level: -15,
    make: P => mixOf([at(bell(660 * P.p, 0.09, { ratio: 2, index: 0.8 }), 0), at(bell(990 * P.p, 0.13, { ratio: 2, index: 0.8 }), 0.055 + P.v(0, 0.008))]) });
  define('uiToggleOff', { family: 'ui', about: 'a switch off: the same two blips, falling', dur: 0.2, level: -15,
    make: P => mixOf([at(bell(990 * P.p, 0.09, { ratio: 2, index: 0.8 }), 0), at(bell(660 * P.p, 0.13, { ratio: 2, index: 0.8 }), 0.055 + P.v(0, 0.008))]) });
  define('uiType', { family: 'ui', about: 'one key of a keyboard: a click down and the key’s body', dur: 0.07, level: -15, rev: 0.03,
    make: P => mixOf([at(noiseTick(P, 2600 * P.p * P.v(0.85, 1.2), 0.012, 'bandpass', 1.2), 0, 2.2), at(Y().modal({ f: 620 * P.p * P.v(0.9, 1.15), material: 'wood', dur: 0.06, hardness: 0.5, decay: 0.4, seed: P.seed }), 0.002, 0.8)]) });
  define('uiSelect', { family: 'ui', about: 'a selection: one small round bell', dur: 0.22, level: -15, rev: 0.12,
    make: P => bell(1320 * P.p * P.j(), 0.2, { ratio: 2, index: 1.1 }) });
  define('uiError', { family: 'ui', about: 'no: two low buzzed notes, the second a semitone down', dur: 0.32, level: -16,
    make: P => {
      const n = f => Y().filter(Y().fm({ f, ratio: 1, index: 2.6, feedback: 0.4, dur: 0.13, env: [[0, 0], [0.004, 1], [0.1, 0.8], [0.13, 0]], gain: 0.5 }), { type: 'lowpass', f: 2200 });
      return mixOf([at(n(233 * P.p), 0), at(n(220 * P.p), 0.16)]);
    } });
  define('uiSuccess', { family: 'ui', about: 'yes: the tonic chord climbing, three quick bells (in the score’s key)', dur: 0.6, level: -13, tuned: true, rev: 0.2,
    make: P => mixOf([0, 1, 2].map(k => at(bell(P.tri(k, 1), k === 2 ? 0.4 : 0.16, { ratio: 2, index: 1.4 }), k * 0.085, 0.75 + k * 0.12))) });
  define('uiHover', { family: 'ui', about: 'barely there: a soft high blip', dur: 0.05, level: -21, rev: 0.03,
    make: P => Y().tone({ f: 1800 * P.p * P.j(30), dur: 0.045, env: [[0, 0], [0.008, 1, 0.6], [0.04, 0, 2]], gain: 0.5 }) });

  // ── whoosh ────────────────────────────────────────────────────────────────
  const air = (P, d, f, q, env, o = {}) => Y().sweep(Object.assign({ dur: d, f, q, env, channels: 2, seed: P.seed, color: 'pink', gain: 0.6 }, o));
  define('whooshShort', { family: 'whoosh', about: 'a quick pass of air: up through the mids and away', dur: 0.3, sync: 0.13, level: -11, rev: 0.1, wide: true,
    make: P => air(P, 0.3, [[0, 420 * P.p], [0.13, 3200 * P.p * P.v(0.9, 1.15), 'exp'], [0.3, 800 * P.p, 'exp']], 1.6, swl(0.3, 0.43)) });
  define('whooshLong', { family: 'whoosh', about: 'a long sweep of air with a soft resonance: a slow move', dur: 0.95, sync: 0.5, level: -12, rev: 0.16, wide: true,
    make: P => air(P, 0.95, [[0, 260 * P.p], [0.5, 2400 * P.p * P.v(0.9, 1.15), 'exp'], [0.95, 420 * P.p, 'exp']], [[0, 1.2], [0.5, 3], [0.95, 1.2]], swl(0.95, 0.52, 2)) });
  define('whooshAiry', { family: 'whoosh', about: 'only the breath: high, thin, no body — under a voice', dur: 0.55, sync: 0.26, level: -15, rev: 0.12, wide: true,
    make: P => air(P, 0.55, [[0, 3200 * P.p], [0.26, 7200 * P.p * P.v(0.9, 1.1), 'exp'], [0.55, 4200 * P.p, 'exp']], 0.6, swl(0.55, 0.47, 1.8), { color: 'pink' }) });
  define('whooshHeavy', { family: 'whoosh', about: 'a heavy thing passing: low air with a sub under it', dur: 0.7, sync: 0.32, level: -10, rev: 0.12, wide: true,
    make: P => Y().softclip(mixOf([at(air(P, 0.7, [[0, 160 * P.p], [0.32, 1500 * P.p, 'exp'], [0.7, 200 * P.p, 'exp']], 1.4, swl(0.7, 0.46), { mode: 'lowpass', color: 'pink', gain: 1.5 }), 0),
      at(Y().tone({ f: 74 * P.p, pitch: [[0, 1], [0.7, 0.6, 'exp']], dur: 0.7, env: swl(0.7, 0.42), gain: 0.5 }), 0)]), { drive: 1.6, ceiling: -2 }) });
  define('whooshUp', { family: 'whoosh', about: 'air that climbs and stops short: into a reveal', dur: 0.45, sync: 0.43, level: -11, rev: 0.14, wide: true,
    make: P => air(P, 0.45, [[0, 300 * P.p], [0.44, 5600 * P.p * P.v(0.9, 1.1), 'exp']], [[0, 1.2], [0.44, 4]], [[0, 0], [0.41, 1, 2.2], [0.45, 0]]) });
  define('whooshDown', { family: 'whoosh', about: 'air that falls away: out of a moment', dur: 0.5, sync: 0.02, level: -11, rev: 0.14, wide: true,
    make: P => air(P, 0.5, [[0, 5200 * P.p * P.v(0.9, 1.1)], [0.5, 260 * P.p, 'exp']], [[0, 3], [0.5, 1.2]], [[0, 0], [0.02, 1], [0.5, 0, 0.5]]) });
  define('whooshPass', { family: 'whoosh', about: 'a pass-by with Doppler: it comes from one side, drops in pitch as it passes, leaves on the other', dur: 0.8, sync: 0.4, level: -10, rev: 0.1,
    make: P => {
      const d = 0.8,
        src = mixOf([at(Y().sweep({ dur: d, f: 950 * P.p * P.j(80), q: 5, color: 'pink', seed: P.seed, env: false, gain: 0.7 }), 0), at(Y().tone({ f: 196 * P.p, wave: 'saw', dur: d, env: false, gain: 0.12 }), 0)]);
      return Y().fade(Y().passby(Y().filter(src, { type: 'lowpass', f: 5200 }), { speed: 38, distance: 1.6, from: P.variation % 2 ? 'right' : 'left' }), { in: 0.03, out: 0.05 });
    } });
  define('whooshSnap', { family: 'whoosh', about: 'a whip: a very short high rush that ends in a tick', dur: 0.17, sync: 0.12, level: -12, rev: 0.06, wide: true,
    make: P => mixOf([at(air(P, 0.13, [[0, 1800 * P.p], [0.12, 9000 * P.p, 'exp']], 1.2, [[0, 0], [0.11, 1, 2.5], [0.13, 0]], { color: 'white' }), 0), at(noiseTick(P, 3800 * P.p, 0.03, 'bandpass', 1.5), 0.118, 0.9)]) });

  // ── impact ────────────────────────────────────────────────────────────────
  define('impactThud', { family: 'impact', about: 'a soft thud: something with weight set down', dur: 0.36, level: -8, rev: 0.06,
    make: P => Y().softclip(mixOf([at(body(104 * P.p * P.j(60), 52 * P.p, 0.09, 0.32, 2.6), 0), at(sineDrop(360 * P.p, 230 * P.p, 0.06, 0.17), 0, 1.1),
      at(Y().noise({ color: 'pink', dur: 0.06, seed: P.seed, filter: { type: 'bandpass', f: 520, q: 0.6 }, env: dec(0.002, 0.05), gain: 1.6 }), 0)]), { drive: 1.8, ceiling: -3 }) });
  define('impactSub', { family: 'impact', about: 'a sub drop: a low sine that falls an octave, with enough second harmonic for a phone', dur: 0.95, level: -6, rev: 0.02,
    make: P => Y().softclip(mixOf([at(Y().tone({ f: 82 * P.p, pitch: [[0, 1], [0.55, 0.42, 'exp']], dur: 0.95, env: dec(0.006, 0.9), gain: 0.8 }), 0), at(Y().tone({ f: 164 * P.p, pitch: [[0, 1], [0.55, 0.42, 'exp']], dur: 0.6, env: dec(0.006, 0.5), gain: 0.25 }), 0), at(Y().tone({ f: 330 * P.p, pitch: [[0, 1], [0.4, 0.62, 'exp']], dur: 0.45, env: dec(0.004, 0.4), gain: 0.38 }), 0), at(Y().modal({ f: 210 * P.p, material: 'wood', dur: 0.2, hardness: 0.6, decay: 1.4, seed: P.seed }), 0, 0.5)]), { drive: 1.5, ceiling: -3 }) });
  define('impactSlam', { family: 'impact', about: 'a slam: a low body, a knock of wood and a crack on top, driven', dur: 0.5, level: -5, rev: 0.12,
    make: P => Y().softclip(mixOf([at(body(130 * P.p, 50 * P.p, 0.07, 0.42, 3), 0), at(Y().modal({ f: 240 * P.p * P.j(70), material: 'wood', dur: 0.2, hardness: 0.85, seed: P.seed }), 0, 1.1),
      at(Y().noise({ color: 'white', dur: 0.09, seed: P.seed, filter: { type: 'bandpass', f: 1900 * P.v(0.85, 1.2), q: 0.7 }, env: dec(0.0005, 0.07), gain: 1.6 }), 0),
      at(Y().noise({ color: 'pink', dur: 0.25, seed: P.seed + 1, filter: { type: 'lowpass', f: [[0, 2400], [0.25, 300]] }, env: dec(0.001, 0.22), gain: 0.5 }), 0)]), { drive: 2.4, ceiling: -2 }) });
  define('impactBoom', { family: 'impact', about: 'a cinematic boom: a sub hit, a rumble that rolls off and a dark tail', dur: 2.0, level: -5, rev: 0.05,
    make: P => {
      const hit = mixOf([at(Y().tone({ f: 62 * P.p, pitch: [[0, 1.6], [0.05, 1, 'exp'], [1.2, 0.55, 'exp']], dur: 1.5, env: dec(0.004, 1.4), gain: 0.9 }), 0), at(body(190 * P.p, 80 * P.p, 0.08, 0.5, 3.5), 0, 0.5),
        at(Y().noise({ color: 'brown', dur: 1.3, seed: P.seed, filter: { type: 'lowpass', f: [[0, 900], [1.2, 90]], q: 0.8 }, env: dec(0.003, 1.2), gain: 0.9 }), 0), at(noiseTick(P, 900, 0.05, 'bandpass', 0.7), 0, 0.5)]);
      return Y().softclip(Y().plate(hit, { decay: 1.6, wet: 0.3, damp: 0.7, hp: 90 }), { drive: 1.7, ceiling: -2 });
    } });
  define('impactPunch', { family: 'impact', about: 'tight and dry: a short low punch with a click', dur: 0.22, level: -8, rev: 0.03,
    make: P => Y().softclip(mixOf([at(body(180 * P.p * P.j(50), 70 * P.p, 0.045, 0.19, 3, 0.001), 0), at(sineDrop(560 * P.p, 250 * P.p, 0.03, 0.1, 0.0006), 0, 1.5), at(noiseTick(P, 2400, 0.012, 'bandpass', 0.9), 0, 0.9)]), { drive: 2, ceiling: -3 }) });
  define('impactKnock', { family: 'impact', about: 'a knuckle on wood: one round knock', dur: 0.22, level: -10, rev: 0.08,
    make: P => mixOf([at(Y().modal({ f: 235 * P.p * P.j(90), material: 'wood', dur: 0.2, hardness: 0.78, decay: 1.2, seed: P.seed }), 0), at(sineDrop(140 * P.p, 90 * P.p, 0.03, 0.08), 0, 0.4)]) });

  // ── risers and downers ────────────────────────────────────────────────────
  /** noise climbing through a narrowing filter + a tone that glides up an octave INTO `f1` (the tonic), its tremolo quickening */
  function riser(P, d, f1, o = {}) {
    const up = o.down ? -1 : 1,
      fa = up > 0 ? [[0, 280], [d, 7000, 'exp']] : [[0, 6500], [d, 180, 'exp']],
      env = up > 0 ? [[0, 0], [d - 0.012, 1, o.curve || 2.2], [d, 0]] : [[0, 0], [0.012, 1], [d, 0, 0.55]],
      nz = Y().sweep({ dur: d, f: fa, q: up > 0 ? [[0, 1], [d, 6]] : [[0, 5], [d, 1]], channels: 2, seed: P.seed, color: 'pink', env, gain: 0.55 }),
      tn = Y().tone({ f: f1, wave: 'saw', pitch: up > 0 ? [[0, 0.5], [d - Math.min(0.14, d * 0.25), 1, 'exp'], [d, 1]] : [[0, 1], [Math.min(0.12, d * 0.2), 1], [d, 0.5, 'exp']], dur: d, env, gain: 0.16 }),
      n = Y().length(tn),
      x = tn.channels[0];
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n,
        rate = up > 0 ? 4 + 18 * u * u : 22 - 18 * u; // the tremolo quickens into the moment (and slows out of it)
      ph += rate / tn.sr;
      x[i] *= 0.6 + 0.4 * Math.cos(TAU * ph);
    }
    return mixOf([at(nz, 0), at(Y().filter(tn, { type: 'lowpass', f: up > 0 ? [[0, 900], [d, 6000]] : [[0, 6000], [d, 700]] }), 0)]);
  }
  for (const [name, d, about] of [['riserShort', 0.5, 'half a second of rising noise and tone, cut off on the moment'], ['riserMid', 1.5, 'a second and a half: the build into a reveal'], ['riserLong', 3, 'three seconds: the build into the turn']])
    define(name, { family: 'riser', about: about + ' (its tone arrives on the tonic)', dur: d, sync: d, level: -10, rev: 0.12, tuned: true, wide: true, tuneAt: [d - 0.1, d - 0.015], make: P => riser(P, d, P.deg(0, 0) * 2) });
  define('riserTone', { family: 'riser', about: 'a pure riser: three octaves of sine that glide up into the tonic, no noise', dur: 1.0, sync: 1.0, level: -13, rev: 0.2, tuned: true, tuneAt: [0.88, 0.98],
    make: P => mixOf([0, 1, 2].map(k => at(Y().tone({ f: P.deg(0, k), pitch: [[0, 0.5], [0.86, 1, 'exp'], [1, 1]], dur: 1, env: [[0, 0], [0.985, 1, 2], [1, 0]], gain: 0.4 / (k + 1) }), 0))) });
  define('downerShort', { family: 'riser', about: 'the air goes out: noise and a tone falling for half a second', dur: 0.6, sync: 0.01, level: -11, rev: 0.12, tuned: true, wide: true, tuneAt: [0.015, 0.09], make: P => riser(P, 0.6, P.deg(0, 0) * 2, { down: true }) });
  define('downerLong', { family: 'riser', about: 'two seconds of falling away: after the peak', dur: 2, sync: 0.01, level: -11, rev: 0.14, tuned: true, wide: true, tuneAt: [0.015, 0.09], make: P => riser(P, 2, P.deg(0, 0) * 2, { down: true }) });

  // ── tonal: in the score's key ─────────────────────────────────────────────
  const glassNote = (P, f, d, k) => Y().modal({ f, material: 'glass', dur: d, hardness: 0.85, decay: 0.8, spread: P.first ? 0 : 6, seed: P.seed + k });
  define('sparkleUp', { family: 'tonal', about: 'a run of six glass notes up the tonic chord, two octaves high, scattered left and right', dur: 0.95, level: -13, tuned: true, rev: 0.3,
    make: P => Y().plate(mixOf([0, 1, 2, 3, 4, 5].map(k => at(Y().pan(glassNote(P, P.tri(k, 2), 0.45, k), (k % 2 ? 1 : -1) * (0.25 + 0.1 * k)), k * (0.038 + P.v(0, 0.008)), 0.6 + 0.07 * k))), { decay: 0.7, wet: 0.18 }) });
  define('shimmer', { family: 'tonal', about: 'a cloud of high partials on the chord that swells and thins: light on a surface', dur: 1.6, sync: 0.6, level: -16, tuned: true, rev: 0.35, wide: true,
    make: P => {
      const parts = [];
      for (let k = 0; k < 14; k++) {
        const d = P.v(0.35, 0.8),
          t = P.v(0, 1.6 - d);
        parts.push(at(Y().pan(Y().tone({ f: P.tri(k % 6, 2 + (k % 2)) * (1 + P.v(-0.002, 0.002)), dur: d, vibrato: { rate: P.v(4, 7), depth: 0.08 }, env: swl(d, 0.4), gain: 0.3 }), P.v(-0.8, 0.8)), t, 0.5 + 0.5 * Math.sin((Math.PI * (t + d / 2)) / 1.6)));
      }
      parts.push(at(Y().granular({ dur: 1.6, density: [[0, 20], [0.6, 160], [1.6, 10]], grain: [0.002, 0.006], band: [7000, 13000], q: 4, channels: 2, seed: P.seed, env: swl(1.6, 0.4), gain: 0.12 }), 0));
      return mixOf(parts);
    } });
  define('chimeUp', { family: 'tonal', about: 'two notes, the fifth then the octave: something good arrived', dur: 0.75, level: -13, tuned: true, rev: 0.28,
    make: P => mixOf([at(bell(P.tri(2, 1), 0.3, { index: 1.6 }), 0), at(bell(P.tri(3, 1), 0.6, { index: 1.8 }), 0.11 + P.v(0, 0.01))]) });
  define('chimeLand', { family: 'tonal', about: 'root, fifth and octave struck together and left to ring: a number has landed', dur: 1.2, level: -12, tuned: true, rev: 0.25,
    make: P => Y().plate(mixOf([at(bell(P.tri(0, 1), 1, { index: 1.4 }), 0), at(bell(P.tri(2, 1), 0.9, { index: 1.6 }), 0.004, 0.7), at(bell(P.tri(3, 1), 0.8, { index: 2 }), 0.008, 0.55), at(noiseTick(P, 6000, 0.006), 0, 0.2)]), { decay: 0.9, wet: 0.16 }) });
  define('bellSoft', { family: 'tonal', about: 'one soft bell on the tonic', dur: 1.4, level: -13, tuned: true, rev: 0.3,
    make: P => bell(P.tri(0, 1) * P.j(4), 1.35, { index: 1.8, attack: 0.004 }) });
  define('pluckNote', { family: 'tonal', about: 'a plucked string on a chord tone (pitch picks which)', dur: 0.7, level: -12, tuned: true, rev: 0.18,
    make: P => Y().pluck({ f: P.tri(0, 0), dur: 0.7, decay: 0.9, bright: 0.55, seed: P.seed }) });
  define('harpGliss', { family: 'tonal', about: 'eight plucked strings up the scale: a small glissando', dur: 0.95, sync: 0.5, level: -13, tuned: true, rev: 0.3,
    make: P => mixOf([0, 1, 2, 3, 4, 5, 6, 7].map(k => at(Y().pan(Y().pluck({ f: P.deg(k, 1), dur: 0.5, decay: 0.7, bright: 0.7, seed: P.seed + k }), -0.5 + k / 7), k * 0.06 + P.v(0, 0.006), 0.6 + 0.05 * k))) });
  define('notify', { family: 'tonal', about: 'a notification: two marimba notes, the fifth up to the octave', dur: 0.55, level: -12, tuned: true, rev: 0.15,
    make: P => {
      const bar = (f, d) => Y().modal({ f, modes: [[1, 1, 0.9], [3.98, 0.3, 0.25], [9.9, 0.1, 0.08]], dur: d, hardness: 0.6, seed: P.seed, material: 'wood' });
      return mixOf([at(bar(P.tri(2, 1), 0.3), 0), at(bar(P.tri(3, 1), 0.42), 0.12)]);
    } });
  define('notifySoft', { family: 'tonal', about: 'a quiet notification: one round note with its octave', dur: 0.4, level: -16, tuned: true, rev: 0.2,
    make: P => mixOf([at(Y().tone({ f: P.tri(3, 1), dur: 0.38, env: dec(0.006, 0.36), gain: 0.5 }), 0), at(Y().tone({ f: P.tri(3, 2), dur: 0.2, env: dec(0.004, 0.18), gain: 0.15 }), 0)]) });

  // ── liquid ────────────────────────────────────────────────────────────────
  define('popSoft', { family: 'liquid', about: 'a soft pop: a short sine that chirps up, like a bubble at the surface', dur: 0.1, level: -12, rev: 0.06,
    make: P => bubbleAt(360 * P.p * P.j(120), 0.045, 2.4) });
  define('bubble', { family: 'liquid', about: 'one bubble: a sine rising as it shrinks', dur: 0.16, level: -13, rev: 0.08,
    make: P => bubbleAt(520 * P.p * P.v(0.85, 1.2), 0.085, 2.1) });
  define('bubbles', { family: 'liquid', about: 'a handful of bubbles of different sizes', dur: 0.9, level: -13, rev: 0.1,
    make: P => mixOf(Array.from({ length: 9 }, (_, k) => at(Y().pan(bubbleAt(P.v(380, 1500) * P.p, P.v(0.04, 0.09), P.v(1.6, 2.3)), P.v(-0.6, 0.6)), k === 0 ? 0 : P.v(0.02, 0.75), P.v(0.4, 1)))) });
  define('drip', { family: 'liquid', about: 'a drop into water: a high plip and its smaller echo', dur: 0.3, level: -13, rev: 0.22,
    make: P => mixOf([at(bubbleAt(1350 * P.p * P.j(150), 0.035, 1.8), 0), at(bubbleAt(2100 * P.p * P.j(150), 0.025, 1.5), 0.062 + P.v(0, 0.012), 0.4), at(noiseTick(P, 5000, 0.004), 0, 0.12)]) });
  define('waterSplash', { family: 'liquid', about: 'a splash: a burst of water, droplets that scatter and a few bubbles', dur: 0.75, level: -10, rev: 0.12, wide: true,
    make: P => mixOf([at(Y().sweep({ dur: 0.35, f: [[0, 3800], [0.35, 700, 'exp']], q: 0.9, channels: 2, seed: P.seed, color: 'white', env: dec(0.004, 0.33), gain: 0.5 }), 0),
      at(Y().granular({ dur: 0.75, density: [[0, 380], [0.3, 140], [0.75, 8]], grain: [0.003, 0.012], band: [1500, 7500], q: 3, channels: 2, seed: P.seed, gain: 0.3 }), 0.01),
      at(bubbleAt(P.v(500, 700), 0.07), 0.09, 0.5), at(bubbleAt(P.v(800, 1100), 0.05), 0.19, 0.4), at(bubbleAt(P.v(600, 900), 0.06), 0.31, 0.3)]) });
  define('fizz', { family: 'liquid', about: 'fizz: thousands of tiny high grains that die down', dur: 1.5, level: -13, rev: 0.04, wide: true,
    make: P => Y().granular({ dur: 1.5, density: [[0, 200], [0.12, 1100], [1.5, 40, 'exp']], grain: [0.001, 0.004], band: [4200 * P.p, 12500], q: 3.5, channels: 2, seed: P.seed, env: [[0, 0], [0.08, 1], [1.5, 0.15, 0.6]], gain: 0.4 }) });
  define('pour', { family: 'liquid', about: 'a pour: a stream of little rising bubbles over a soft rush of water', dur: 1.6, sync: 0.15, level: -13, rev: 0.08, wide: true,
    make: P => {
      const parts = [at(Y().sweep({ dur: 1.6, f: [[0, 1400], [1.3, 2300], [1.6, 1700]], q: 0.8, channels: 2, seed: P.seed, color: 'pink', env: [[0, 0], [0.15, 1], [1.3, 0.9], [1.6, 0]], gain: 0.16 }), 0)];
      for (let k = 0; k < 46; k++) {
        const t = P.v(0.05, 1.45),
          rise = t / 1.6; // the glass fills: the bubbles' pitch climbs
        parts.push(at(Y().pan(bubbleAt(P.v(420, 900) * (1 + 0.7 * rise) * P.p, P.v(0.02, 0.05), P.v(1.4, 2)), P.v(-0.4, 0.4)), t, P.v(0.25, 0.7)));
      }
      return mixOf(parts);
    } });

  // ── paper ─────────────────────────────────────────────────────────────────
  const rasp = (P, d, density, band, o = {}) => Y().granular(Object.assign({ dur: d, density, grain: [0.0015, 0.007], band, q: 1.6, channels: 2, seed: P.seed, gain: 0.5 }, o));
  define('paperFold', { family: 'paper', about: 'a sheet folded: the crease runs, then is pressed flat', dur: 0.38, sync: 0.05, level: -13, rev: 0.06, wide: true,
    make: P => mixOf([at(rasp(P, 0.38, [[0, 700], [0.14, 220], [0.2, 80], [0.24, 900], [0.38, 30]], [1600 * P.p, 7000]), 0), at(Y().noise({ color: 'brown', dur: 0.06, seed: P.seed, filter: { type: 'lowpass', f: 300 }, env: dec(0.004, 0.05), gain: 0.3 }), 0.23)]) });
  define('paperRip', { family: 'paper', about: 'paper torn: a dense rasp that climbs and stops', dur: 0.5, sync: 0.05, level: -12, rev: 0.05, wide: true,
    make: P => rasp(P, 0.5, [[0, 300], [0.08, 1500], [0.42, 1900], [0.46, 0.5]], [1800 * P.p, 9500], { grain: [0.001, 0.005], q: 1.2, env: [[0, 0.3], [0.1, 0.8], [0.42, 1], [0.47, 0]] }) });
  define('paperFlip', { family: 'paper', about: 'a page turned: a flutter of air and the page landing', dur: 0.28, sync: 0.1, level: -14, rev: 0.06, wide: true,
    make: P => {
      const sw = air(P, 0.2, [[0, 1100 * P.p], [0.1, 4200 * P.p, 'exp'], [0.2, 1800 * P.p, 'exp']], 0.9, swl(0.2, 0.5), { color: 'white' }),
        n = Y().length(sw);
      for (const c of sw.channels) for (let i = 0; i < n; i++) c[i] *= 0.6 + 0.4 * Math.sin((TAU * 46 * i) / sw.sr); // the page flutters
      return mixOf([at(sw, 0), at(rasp(P, 0.05, 500, [1500, 5000]), 0.2, 0.5), at(noiseTick(P, 1200, 0.012, 'bandpass', 1), 0.205, 0.35)]);
    } });
  define('paperCrumple', { family: 'paper', about: 'a sheet crumpled in a hand: irregular bursts of crackle', dur: 0.8, level: -13, rev: 0.05, wide: true,
    make: P => {
      const pts = [[0, 100]];
      for (let t = 0.05; t < 0.75; t += P.v(0.05, 0.13)) pts.push([t, P.v(60, 1400)]);
      pts.push([0.8, 20]);
      return rasp(P, 0.8, pts, [1200 * P.p, 8500], { grain: [0.001, 0.009], env: [[0, 0], [0.03, 1], [0.6, 0.8], [0.8, 0]] });
    } });
  define('paperSlide', { family: 'paper', about: 'a sheet slid over a table: a short dry hiss', dur: 0.4, sync: 0.18, level: -16, rev: 0.04, wide: true,
    make: P => mixOf([at(air(P, 0.4, [[0, 2400 * P.p], [0.2, 3400 * P.p], [0.4, 2200 * P.p]], 0.7, swl(0.4, 0.45, 1.2)), 0), at(rasp(P, 0.4, 260, [2500, 8000], { env: swl(0.4, 0.45) }), 0, 0.35)]) });

  // ── glass and electricity ─────────────────────────────────────────────────
  define('glassTap', { family: 'glass', about: 'a fingernail on a glass: one clear ring', dur: 0.5, level: -13, rev: 0.18,
    make: P => Y().modal({ f: 2150 * P.p * P.j(120), material: 'glass', dur: 0.5, hardness: 0.9, decay: 0.7, spread: 8, seed: P.seed }) });
  define('glassClink', { family: 'glass', about: 'two glasses touch: two rings a fourth apart, a moment after each other', dur: 0.85, level: -12, rev: 0.22,
    make: P => mixOf([at(Y().pan(Y().modal({ f: 1880 * P.p * P.j(60), material: 'glass', dur: 0.8, hardness: 0.95, spread: 6, seed: P.seed }), -0.25), 0), at(Y().pan(Y().modal({ f: 2510 * P.p * P.j(60), material: 'glass', dur: 0.7, hardness: 0.95, spread: 6, seed: P.seed + 1 }), 0.25), 0.012 + P.v(0, 0.006), 0.8)]) });
  /** a neon tube's buzz: the mains' hum (100 Hz and its harmonics, phase-modulated) with a bright band of it on top */
  const buzz = (P, d) => {
    const b = Y().fm({ f: 100 * P.p, ratio: 2, index: 3.2, feedback: 0.55, dur: d, env: false, gain: 0.5 });
    return mixOf([at(Y().filter(b, { type: 'lowpass', f: 900 }), 0, 0.6), at(Y().filter(b, { type: 'bandpass', f: 3300 * P.j(100), q: 1.4 }), 0, 1.3)]);
  };
  define('neonHum', { family: 'glass', about: 'a neon tube humming: a second of mains buzz that fades in and out', dur: 1.0, sync: 0.1, level: -17, rev: 0.03,
    make: P => Y().amp(buzz(P, 1), [[0, 0], [0.1, 1], [0.8, 0.9], [1, 0]]) });
  define('neonFlicker', { family: 'glass', about: 'a tube striking: three or four stutters of buzz, each with a tink of the glass, then it holds', dur: 0.65, sync: 0.02, level: -14, rev: 0.06,
    make: P => {
      const b = buzz(P, 0.65),
        on = [[0, 0.03], [0.08 + P.v(0, 0.02), 0.025], [0.16 + P.v(0, 0.03), 0.05], [0.29 + P.v(0, 0.03), 0.36 - 0.06]],
        gate = t => (on.some(([a, l]) => t >= a && t < a + l) ? 1 : 0),
        n = Y().length(b);
      let g = 0;
      for (let i = 0; i < n; i++) {
        g += 0.02 * (gate(i / b.sr) - g); // the gate, smoothed over a millisecond: no clicks but its own
        for (const c of b.channels) c[i] *= g * (i / b.sr > 0.55 ? (0.65 - i / b.sr) / 0.1 : 1);
      }
      return mixOf([at(b, 0)].concat(on.map(([a], k) => at(Y().modal({ f: 3400 * P.v(0.9, 1.15), material: 'glass', dur: 0.12, hardness: 1, decay: 0.3, seed: P.seed + k }), a, 0.22))));
    } });
  define('electricZap', { family: 'glass', about: 'a zap: a bright arc that falls in pitch with a crackle', dur: 0.3, level: -13, rev: 0.08,
    make: P => mixOf([at(Y().fm({ f: 1900 * P.p * P.j(200), ratio: 1.41, index: [[0, 7], [0.25, 1]], pitch: [[0, 1], [0.25, 0.12, 'exp']], feedback: 0.5, dur: 0.28, env: dec(0.001, 0.26), gain: 0.5 }), 0),
      at(Y().granular({ dur: 0.28, density: [[0, 500], [0.28, 30]], grain: [0.0006, 0.002], band: [3000, 11000], q: 1, seed: P.seed, gain: 0.25 }), 0)]) });

  // ── pixel: 8-bit ──────────────────────────────────────────────────────────
  const sq = (f, d, pitch, o = {}) => Y().tone(Object.assign({ f, wave: 'square', pitch, dur: d, env: [[0, 0], [0.002, 1], [d - 0.012, 0.75], [d, 0]], gain: 0.4 }, o));
  define('blipUp', { family: 'pixel', about: 'a square-wave blip that steps up an octave', dur: 0.12, level: -21, rev: 0.02,
    make: P => sq(660 * P.p, 0.12, [[0, 1], [0.05, 1, 'hold'], [0.051, 2]]) });
  define('blipDown', { family: 'pixel', about: 'the same blip stepping down', dur: 0.12, level: -21, rev: 0.02,
    make: P => sq(990 * P.p, 0.12, [[0, 1], [0.05, 1, 'hold'], [0.051, 0.5]]) });
  define('coin', { family: 'pixel', about: 'the coin: the fifth, then the octave held (in the score’s key)', dur: 0.45, level: -20, tuned: true, rev: 0.04,
    make: P => mixOf([at(sq(P.tri(2, 2), 0.075, 1), 0), at(sq(P.tri(3, 2), 0.37, 1, { env: dec(0.002, 0.36) }), 0.075)]) });
  define('pixelJump', { family: 'pixel', about: 'a jump: a pulse wave gliding up two octaves', dur: 0.22, level: -21, rev: 0.02,
    make: P => sq(220 * P.p, 0.22, [[0, 1], [0.2, 4, 'exp']], { wave: 'pulse', duty: 0.25 }) });
  define('pixelHit', { family: 'pixel', about: 'a hit: crunchy stepped noise over a falling pulse', dur: 0.18, level: -17, rev: 0.02,
    make: P => {
      const nz = Y().noise({ color: 'white', dur: 0.18, seed: P.seed, env: dec(0.001, 0.15), gain: 0.5 }),
        x = nz.channels[0];
      for (let i = 0; i < x.length; i++) x[i] = Math.round(x[i - (i % 9)] * 8) / 8; // sample-and-hold at 5.3 kHz, 4 bits: the console's noise channel
      return mixOf([at(nz, 0, 0.7), at(sq(180 * P.p, 0.14, [[0, 1], [0.12, 0.3, 'exp']], { wave: 'pulse', duty: 0.125 }), 0)]);
    } });
  define('powerUp', { family: 'pixel', about: 'a power-up: the tonic chord run up three octaves in fast square steps', dur: 0.7, level: -21, tuned: true, rev: 0.05,
    make: P => mixOf(Array.from({ length: 10 }, (_, k) => at(sq(P.tri(k, 0), k === 9 ? 0.25 : 0.05, 1, k === 9 ? { env: dec(0.002, 0.24) } : {}), k * 0.05))) });

  // ── misc ──────────────────────────────────────────────────────────────────
  const mech = (P, f, k) => mixOf([at(noiseTick(P, f, 0.007, 'bandpass', 1.4), 0), at(Y().modal({ f: f * 0.24, material: 'wood', dur: 0.04, hardness: 0.9, decay: 0.3, seed: P.seed + k }), 0.001, 0.7)]);
  define('shutterClick', { family: 'misc', about: 'a camera shutter: the curtain opens and closes — two small mechanical clicks', dur: 0.16, level: -13, rev: 0.05,
    make: P => mixOf([at(mech(P, 2600 * P.p, 0), 0), at(mech(P, 3400 * P.p, 1), 0.058 + P.v(0, 0.01), 0.8), at(Y().noise({ color: 'pink', dur: 0.06, seed: P.seed, filter: { type: 'bandpass', f: 900, q: 0.8 }, env: swl(0.06), gain: 0.1 }), 0.004)]) });
  define('heartThump', { family: 'misc', about: 'one heartbeat: lub, and a shorter dub', dur: 0.75, level: -9, rev: 0.02,
    make: P => {
      const d2 = 0.27 + P.v(0, 0.015);
      return Y().filter(Y().softclip(mixOf([at(body(72 * P.p, 46 * P.p, 0.06, 0.2, 2.8, 0.012), 0), at(sineDrop(128 * P.p, 80 * P.p, 0.06, 0.14, 0.012), 0, 0.6), at(sineDrop(330 * P.p, 215 * P.p, 0.05, 0.09, 0.008), 0, 0.42),
        at(body(86 * P.p, 54 * P.p, 0.05, 0.14, 2.8, 0.01), d2, 0.7), at(sineDrop(156 * P.p, 96 * P.p, 0.05, 0.1, 0.01), d2, 0.45), at(sineDrop(390 * P.p, 250 * P.p, 0.04, 0.07, 0.006), d2, 0.32)]), { drive: 2.5, ceiling: -4 }), { type: 'lowpass', f: 700 });
    } });
  define('clockTick', { family: 'misc', about: 'a clock’s tick', dur: 0.07, level: -16, rev: 0.06,
    make: P => mixOf([at(Y().modal({ f: 2450 * P.p * P.j(25), material: 'wood', dur: 0.06, hardness: 1, decay: 0.45, seed: P.seed }), 0), at(noiseTick(P, 6000, 0.004), 0, 0.3)]) });
  define('clockTock', { family: 'misc', about: '… and its tock, a fourth lower', dur: 0.08, level: -16, rev: 0.06,
    make: P => mixOf([at(Y().modal({ f: 1840 * P.p * P.j(25), material: 'wood', dur: 0.07, hardness: 1, decay: 0.5, seed: P.seed }), 0), at(noiseTick(P, 4500, 0.004), 0, 0.3)]) });
  define('countTick', { family: 'misc', about: 'a counter’s digit turning over: a tiny ceramic tick (the wiring raises its pitch as the count runs)', dur: 0.04, level: -17, rev: 0.03,
    make: P => Y().modal({ f: 2900 * P.p, material: 'ceramic', dur: 0.04, hardness: 1, decay: 0.12, seed: P.seed }) });
  define('swellReverse', { family: 'misc', about: 'a chord played backwards: it grows out of nothing into the moment (in the score’s key)', dur: 1.2, sync: 1.18, level: -12, tuned: true, rev: 0.2, wide: true,
    make: P => Y().fade(Y().reverse(Y().fit(Y().plate(mixOf([0, 1, 2].map(k => at(bell(P.tri(k, 0), 1, { index: 2.4 }), 0, 1 - k * 0.2))), { decay: 1.1, wet: 0.4 }), 1.2, 0.3)), { out: 0.012 }) });
  define('reverseCymbal', { family: 'misc', about: 'a cymbal backwards: a wash of metal that rushes up and stops', dur: 1.5, sync: 1.48, level: -13, rev: 0.1, wide: true,
    make: P => {
      const cym = mixOf([at(Y().modal({ f: 412 * P.p, modes: Array.from({ length: 26 }, (_, k) => [1 + k * 0.618 + P.v(0, 0.3), 1 / (1 + k * 0.05), 3]), dur: 1.5, hardness: 1, seed: P.seed, material: 'metal' }), 0),
        at(Y().noise({ color: 'pink', dur: 1.5, seed: P.seed, channels: 2, filter: { type: 'bandpass', f: 6500, q: 0.5 }, env: dec(0.002, 1.4), gain: 0.1 }), 0)]);
      return Y().fade(Y().reverse(Y().fit(Y().filter(cym, { type: 'highpass', f: 900 }), 1.5, 0.4)), { out: 0.015 });
    } });
  define('recordScratch', { family: 'misc', about: 'a record scratch: the groove dragged forward, back and forward', dur: 0.42, level: -12, rev: 0.03,
    make: P => {
      const src = mixOf([at(Y().sweep({ dur: 1.2, f: 1100 * P.p, q: 2.2, color: 'pink', seed: P.seed, env: false, gain: 0.7 }), 0), at(Y().tone({ f: 330 * P.p, wave: 'saw', dur: 1.2, env: false, gain: 0.2 }), 0)]);
      return Y().fade(Y().varispeed(src, [[0, 0], [0.06, 3.4, 0.5], [0.15, 0, 2], [0.16, 0, 'hold'], [0.22, -3, 0.5], [0.3, 0, 2], [0.34, 2.4, 0.5], [0.42, 0, 2]], 0.42), { in: 0.003, out: 0.01 });
    } });
  define('tapeStop', { family: 'misc', about: 'a tape stopping: the tonic chord sags in pitch and dies', dur: 0.8, level: -12, tuned: true, rev: 0.04, tuneAt: [0.005, 0.07],
    make: P => {
      const src = Y().filter(mixOf([0, 1, 2].map(k => at(Y().tone({ f: P.tri(k, 0), wave: 'saw', dur: 0.8, env: false, gain: 0.25 }), 0))), { type: 'lowpass', f: 3200 });
      return Y().amp(Y().varispeed(src, [[0, 1], [0.08, 1], [0.7, 0.02, 2.2]], 0.8), [[0, 0], [0.005, 1], [0.5, 0.9], [0.78, 0]]);
    } });
  define('boingSoft', { family: 'misc', about: 'a small spring: a note that wobbles and settles (kept quiet: a wink, not a cartoon)', dur: 0.5, level: -15, rev: 0.06,
    make: P => {
      const n = Math.round(0.5 * 48000),
        b = Y().buffer(n, 1),
        x = b.channels[0],
        f0 = 205 * P.p * P.j(80),
        w = P.v(10.5, 12.5);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / 48000,
          f = f0 * (1 + 0.42 * Math.exp(-t / 0.13) * Math.sin(TAU * w * t)) * (1 + 0.25 * t);
        ph += f / 48000;
        x[i] = (Math.sin(TAU * ph) + 0.3 * Math.sin(TAU * 2 * ph)) * Math.min(1, t / 0.004) * Math.exp(-t / 0.14);
      }
      return b;
    } });
  define('slamType', { family: 'misc', about: 'a word slams onto the page: a dry low punch with a snap of air before it', dur: 0.3, sync: 0.03, level: -8, rev: 0.07,
    make: P => Y().softclip(mixOf([at(air(P, 0.035, [[0, 2500], [0.03, 7000, 'exp']], 1, [[0, 0], [0.03, 1, 2], [0.035, 0]], { channels: 1, color: 'white', gain: 0.3 }), 0), at(body(160 * P.p * P.j(60), 64 * P.p, 0.05, 0.24, 3.2, 0.001), 0.03), at(sineDrop(380 * P.p, 190 * P.p, 0.03, 0.07, 0.0006), 0.03, 0.6),
      at(noiseTick(P, 1700, 0.03, 'bandpass', 0.8), 0.03, 1.1)]), { drive: 2.2, ceiling: -2 }) });

  // ══════════════════════════ making a sound ════════════════════════════════
  const CACHE = new Map();
  const names = () => Object.keys(LIB);
  const has = n => Object.prototype.hasOwnProperty.call(LIB, n);
  function need(name) {
    if (has(name)) return LIB[name];
    const near = Y().near(name, names());
    throw new Error(`Reel.sfx: no sound '${name}'${near ? ` — did you mean '${near[0]}'?` : ''} (\`reely sfx list\` names them)`);
  }
  /** The quantised pitch a sound is made at (a cache key): 1/24 octave steps. */
  const pitchKey = p => (num(p) && p > 0 ? Math.round(24 * Math.log2(p)) : 0);
  /**
   * The sound as a stereo buffer { sr: 48000, channels: [L, R] } of exactly dur(name) seconds, its peak at the sound's
   * level and soft-clipped under −1 dBFS. o: { pitch (×, default 1), variation (0, 1, …), tune: { key 0…11, scale: seven
   * semitone steps } (default C major) }. Pure: the same arguments give the same bytes (and are made once).
   */
  function make(name, o = {}) {
    const def = need(name),
      pk = pitchKey(o.pitch),
      variation = Math.max(0, Math.round(o.variation || 0)),
      tune = def.tuned && o.tune ? o.tune : null,
      key = [name, pk, variation, tune ? [tune.key, (tune.scale || []).join('.')].join('/') : ''].join('|');
    if (CACHE.has(key)) return CACHE.get(key);
    const S = Y();
    let b = def.make(ctxOf(name, { pitch: Math.pow(2, pk / 24), variation, tune }));
    if (b.channels.length === 1) b = def.wide ? S.width(b, { amount: 0.8 }) : { sr: b.sr, channels: [b.channels[0], b.channels[0].slice()] };
    b = S.fit(b, def.dur, Math.min(0.012, def.dur / 4));
    b = S.softclip(S.normalize(b, { peak: def.level }), { ceiling: -1 });
    for (const c of b.channels) c[0] = 0; // every sound starts at zero: no click whatever its recipe
    if (CACHE.size > 600) CACHE.clear();
    CACHE.set(key, b);
    return b;
  }
  const dur = name => need(name).dur;
  const list = () => names().map(n => ({ name: n, family: LIB[n].family, about: LIB[n].about, dur: LIB[n].dur, sync: LIB[n].sync, level: LIB[n].level, tuned: LIB[n].tuned, tuneAt: LIB[n].tuneAt }));

  // ══════════════════════════ palettes ══════════════════════════════════════
  // A slot → [sound, gain, pitch]. The palette sets every slot; a style family overrides the ones its material owns.
  const PALETTES = {
    punchy: {
      about: 'tight and forward: snaps, punches and pops — for ads and fast explainers',
      cut: ['whooshShort', 0.6], title: ['popSoft', 0.7, 0.8], land: ['impactPunch', 0.42], item: ['uiClick', 0.6], badge: ['uiClick', 0.7, 1.3], lens: ['whooshUp', 0.4],
      tick: ['countTick', 0.7], countLand: ['chimeUp', 0.6], burst: ['sparkleUp', 0.55], pour: ['pour', 0.7], drop: ['drip', 0.6], fizz: ['fizz', 0.6], unfold: ['paperFold', 0.6],
      slam: ['slamType', 0.6], shine: ['glassTap', 0.3, 1.5], flare: ['shimmer', 0.5], pin: ['uiSelect', 0.5], riser: ['riserMid', 0.5], turn: ['impactSlam', 0.6],
    },
    organic: {
      about: 'wood, paper, water and plucked strings: warm, nothing electronic — for nature, food, craft',
      cut: ['whooshAiry', 0.6], title: ['impactKnock', 0.45], land: ['impactKnock', 0.42], item: ['clockTick', 0.6], badge: ['popSoft', 0.55], lens: ['paperSlide', 0.5],
      tick: ['clockTick', 0.4], countLand: ['notify', 0.55], burst: ['harpGliss', 0.5], pour: ['pour', 0.75], drop: ['drip', 0.65], fizz: ['fizz', 0.6], unfold: ['paperFold', 0.65],
      slam: ['impactThud', 0.55], shine: ['pluckNote', 0.3, 2], flare: ['shimmer', 0.45], pin: ['pluckNote', 0.4], riser: ['swellReverse', 0.5], turn: ['impactThud', 0.6],
    },
    digital: {
      about: 'clean synthetic ui: bells, ticks, zaps — for tech, apps, data',
      cut: ['whooshSnap', 0.55], title: ['uiSelect', 0.55], land: ['uiToggleOn', 0.5], item: ['uiTick', 0.8], badge: ['uiHover', 0.9], lens: ['whooshUp', 0.4],
      tick: ['uiTick', 0.6], countLand: ['uiSuccess', 0.55], burst: ['sparkleUp', 0.5], pour: ['pour', 0.6], drop: ['drip', 0.55], fizz: ['fizz', 0.55], unfold: ['whooshShort', 0.4],
      slam: ['impactPunch', 0.5], shine: ['uiSelect', 0.3, 2], flare: ['shimmer', 0.5], pin: ['uiSelect', 0.5], riser: ['riserTone', 0.5], turn: ['impactSub', 0.55],
    },
    cinematic: {
      about: 'long air, sub and tails: few sounds, each with weight — for stories and trailers',
      cut: ['whooshLong', 0.55], title: ['impactThud', 0.45], land: ['impactThud', 0.4], item: ['uiTick', 0.45], badge: ['bellSoft', 0.3, 2], lens: ['whooshUp', 0.4],
      tick: ['countTick', 0.5], countLand: ['chimeLand', 0.55], burst: ['shimmer', 0.6], pour: ['pour', 0.6], drop: ['drip', 0.55], fizz: ['fizz', 0.5], unfold: ['paperFold', 0.5],
      slam: ['impactSlam', 0.5], shine: ['shimmer', 0.35], flare: ['swellReverse', 0.45], pin: ['bellSoft', 0.3, 2], riser: ['riserLong', 0.55], turn: ['impactBoom', 0.65],
    },
  };
  // the material a style's picture is made of, and the slots that material owns in every designed palette
  const FAMILY_OF = {
    papercut: 'paper', origami: 'paper', watercolor: 'paper', halftone: 'paper', blueprint: 'paper', swiss: 'paper', thermal: 'paper',
    neon: 'electric', dotmatrix: 'electric', pixel: 'pixel', retro: 'pixel', glass: 'glass', glossy: 'glass', stainedglass: 'glass',
    chalkboard: 'wood', woodcut: 'wood', isometric: 'wood',
  };
  const MATERIAL = {
    paper: { about: 'paper styles: cuts and entrances sound of paper', cut: ['paperSlide', 0.75], land: ['paperFlip', 0.6], item: ['uiTick', 0.6], unfold: ['paperFold', 0.7], lens: ['paperSlide', 0.5] },
    electric: { about: 'neon and LED styles: tubes strike and buzz', cut: ['electricZap', 0.4], title: ['neonFlicker', 0.55], land: ['uiToggleOn', 0.5], item: ['uiTick', 0.8], shine: ['neonHum', 0.4] },
    pixel: { about: 'pixel and retro styles: 8-bit', cut: ['blipDown', 0.5], title: ['pixelJump', 0.45], land: ['blipUp', 0.5], item: ['uiTick', 0.8], countLand: ['coin', 0.55], burst: ['powerUp', 0.5], slam: ['pixelHit', 0.5], badge: ['blipUp', 0.35, 2] },
    glass: { about: 'glass styles: taps and clinks', title: ['glassTap', 0.45, 0.75], land: ['glassTap', 0.5], item: ['glassTap', 0.35, 1.5], countLand: ['glassClink', 0.55], shine: ['glassTap', 0.3, 2] },
    wood: { about: 'board, block and wood styles: knocks and ticks', title: ['impactKnock', 0.45], land: ['impactKnock', 0.45], item: ['clockTick', 0.6] },
  };
  // what each transition type sounds like — the picture's own sound wins over the palette's and the material's
  const CUTS = {
    fold: ['paperFold', 0.75], curl: ['paperFlip', 0.8], tear: ['paperRip', 0.6], 'paper-tear': ['paperRip', 0.6], brush: ['paperSlide', 0.8], shape: ['whooshUp', 0.5], liquid: ['waterSplash', 0.5],
    zoom: ['whooshPass', 0.6], flash: ['shimmer', 0.55], panels: ['whooshSnap', 0.6], stripes: ['whooshShort', 0.5], into: ['whooshHeavy', 0.5], iris: ['whooshUp', 0.45],
    pixels: ['blipDown', 0.5], pixelate: ['blipDown', 0.5], scan: ['electricZap', 0.35], bloom: ['whooshAiry', 0.6], match: ['whooshAiry', 0.55], morph: ['whooshAiry', 0.55],
  };
  // what a block's entrance sounds like when its type has a sound of its own (else the palette's `land`)
  const BLOCKS = { fold: 'unfold', pin: 'pin' };
  // how much each kind of event matters when two fall within 0.1 s of each other
  const PRI = { turn: 1, cut: 0.95, slam: 0.9, countLand: 0.88, burst: 0.86, pour: 0.84, land: 0.8, unfold: 0.8, title: 0.75, riser: 0.7, drop: 0.65, pin: 0.6, lens: 0.58, flare: 0.56, shine: 0.55, badge: 0.5, fizz: 0.45, item: 0.4, tick: 0.2 };
  /** The [sound, gain, pitch] of a slot for a palette in a style (a cut: by its transition type first). */
  function slot(palette, style, name, type) {
    const P = PALETTES[palette];
    if (!P) throw new Error(`Reel.sfx.slot: no designed palette '${palette}' — use one of ${DESIGNED.join(' ')}`);
    const M = MATERIAL[FAMILY_OF[style]] || {};
    const got = (name === 'cut' && type && CUTS[type]) || M[name] || P[name];
    return got ? { fx: got[0], gain: got[1] == null ? 0.5 : got[1], pitch: got[2] || 1 } : null;
  }

  // ══════════════════════════ the wiring: a video scored from what its scene file says ═════════════════════════════
  /** The palette of //@sfx when it is a designed one, else null. */
  const designed = meta => (meta && DESIGNED.includes(meta.sfx) ? meta.sfx : null);
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const blocksOf = sc => (!isObj(sc) ? [] : Array.isArray(sc.blocks) ? sc.blocks.filter(isObj) : isObj(sc.block) ? [sc.block] : []);
  const SLOT_PAN = { left: -0.35, right: 0.35 };
  /**
   * The events of a designed palette, from the scene file alone (so the build's probe and the page compose the same):
   * ctx { palette, style, video, starts, durs, duration, beat (seconds; 0: no grid), beats (the director's plan), titles,
   * timeOf(i, spec) → scene-local seconds or NaN, timeScale(i), cutOf(i) → { type, intro }, present(i) → the title is
   * there on the first frame, lands(spec) → a block's entrance length, existing: [times of sounds the video writes] }.
   * → [{ t, fx, gain, pitch, pan, slot }] sorted, deduped (0.1 s, by priority), snapped to the grid (60 ms).
   */
  function score(ctx) {
    const out = [],
      D = ctx.duration,
      pal = ctx.palette,
      scenes = (ctx.video && ctx.video.scenes) || [],
      put = (name, T, o = {}) => {
        const s = o.as || slot(pal, ctx.style, name, o.type);
        if (!s || !num(T) || !has(s.fx)) return;
        out.push({ T, t: T - LIB[s.fx].sync, fx: s.fx, gain: s.gain * (o.gain == null ? 1 : o.gain), pitch: s.pitch * (o.pitch || 1), pan: o.pan || 0, slot: name, pri: PRI[name] == null ? 0.5 : PRI[name] });
      },
      local = (i, spec, dflt) => {
        if (spec == null) return dflt;
        const t = num(spec) ? spec : ctx.timeOf(i, spec);
        return num(t) ? t : dflt;
      };
    for (let i = 0; i < ctx.starts.length - 1 && i < (ctx.durs ? ctx.durs.length : Infinity); i++) {
      const sc = scenes[i],
        T0 = ctx.starts[i],
        len = ctx.durs[i],
        k = ctx.timeScale ? ctx.timeScale(i) : 1,
        cut = ctx.cutOf(i) || {},
        own = isObj(sc) && isObj(sc.transition) ? sc.transition : {},
        type = own.type || cut.type,
        side = i % 2 ? 0.2 : -0.2;
      // the cut into the scene: its own sound, peaking a moment into the transition
      if (type !== 'cut' && (i > 0 ? true : cut.intro !== false && own.intro !== false && ctx.intro !== false)) put('cut', T0 + 0.1, { type, pan: side });
      if (ctx.titles && ctx.titles[i] && !(ctx.present && ctx.present(i))) put('title', T0 + 0.58 * k, { pitch: 1 + (i % 3) * 0.06 });
      if (!isObj(sc)) continue;
      const here = t => t > 0.02 && t < len - 0.05;
      blocksOf(sc).forEach((b, n) => {
        const pan = SLOT_PAN[b.slot] || 0,
          length = ctx.lands ? ctx.lands(b) : 0.6,
          present = b.enter === 'none' || b.type === 'kinetic',
          start = b.land != null ? local(i, b.land, NaN) - length : local(i, b.at, 1.0 * k),
          inside = present ? (b.at != null ? local(i, b.at, 0) : b.land != null ? local(i, b.land, 0) - length : 0) : start;
        if (b.type === 'kinetic') return; // its words are the scene's `kinetic` below
        if (b.type === 'particles') {
          for (const at of [].concat(b.burst == null ? [] : b.burst)) {
            const t = local(i, at, NaN);
            if (here(t)) put('burst', T0 + t, { pan, as: b.kind === 'bubbles' ? { fx: 'bubbles', gain: 0.6, pitch: 1 } : b.kind === 'sparks' ? { fx: 'electricZap', gain: 0.4, pitch: 1 } : null });
          }
          return;
        }
        if (!present && here(start) && b.type !== 'counter' && b.type !== 'liquid') put(BLOCKS[b.type] || 'land', T0 + start + (b.type === 'fold' ? 0 : 0.08), { pan, pitch: 1 + (n % 3) * 0.08 });
        // items with a time of their own: each lands with a tick, a step higher than the last
        const items = b.type === 'flow' ? b.steps : b.type === 'timeline' ? b.events : b.type === 'cutaway' ? b.layers : b.type === 'graph' ? b.data : b.type === 'comparison' ? [b.left, b.right] : null;
        (items || []).forEach((it, m) => {
          if (!isObj(it) || (it.at == null && it.land == null)) return;
          const t = it.land != null ? local(i, it.land, NaN) - length : local(i, it.at, NaN);
          if (here(t)) put('item', T0 + t + 0.06, { pan, pitch: Math.pow(2, m / 12) });
        });
        if (b.badge != null && b.type === 'figure') {
          const t = b.badgeAt != null ? local(i, b.badgeAt, NaN) : present ? inside : start + 0.8 * k;
          if (here(t)) put('badge', T0 + t + 0.05, { pan });
        }
        if (b.type === 'zoom') {
          const t = b.zoomAt != null ? local(i, b.zoomAt, NaN) : inside + 0.9 * k;
          if (here(t)) put('lens', T0 + t + 0.3, { pan });
        }
        if (b.type === 'counter') {
          // the count-up: ticks that come faster and climb a fifth, then the landing chime (in the score's key)
          const c0 = present ? (b.at != null || b.land != null ? inside : NaN) : start,
            cd = num(b.dur) ? b.dur : 1.6 * k;
          if (num(c0) && c0 + cd < len) {
            const N = clamp(Math.round(cd * 7), 4, 14);
            for (let j = 0; j < N; j++) {
              const u = 1 - Math.pow(1 - j / N, 1.7); // the gaps shrink: the ticks accelerate into the landing
              if (here(c0 + cd * u)) put('tick', T0 + c0 + cd * u, { pan, pitch: Math.pow(2, (7 * j) / N / 12), gain: 0.6 + (0.4 * j) / N });
            }
            if (here(c0 + cd)) put('countLand', T0 + c0 + cd, { pan });
          }
        }
        if (b.type === 'liquid') {
          const f0 = b.fillAt != null ? local(i, b.fillAt, NaN) : inside + 0.45 * k;
          if (b.pour && here(f0)) put('pour', T0 + f0 + 0.15, { pan });
          const drops = isObj(b.drops) ? b.drops.at : b.drops;
          for (const at of [].concat(drops == null || drops === true ? [] : drops)) {
            const t = local(i, at, NaN);
            if (here(t)) put('drop', T0 + t + 0.25, { pan }); // the drop falls for a quarter of a second before it lands
          }
          if (b.bubbles && here(f0)) put('fizz', T0 + f0 + 0.5, { pan });
        }
        for (const [key, name] of [['shine', 'shine'], ['flare', 'flare']]) {
          const v = b[key],
            t = local(i, isObj(v) ? v.at : v, NaN);
          if (v != null && here(t)) put(name, T0 + t + (name === 'shine' ? 0.3 : 0.2), { pan });
        }
      });
      for (const [key, name] of [['shine', 'shine'], ['flare', 'flare']]) {
        const v = sc[key],
          t = local(i, isObj(v) ? v.at : v, NaN);
        if (v != null && here(t)) put(name, T0 + t + (name === 'shine' ? 0.3 : 0.2));
      }
      for (const p of [].concat(isObj(sc.particles) || Array.isArray(sc.particles) ? sc.particles : []))
        if (isObj(p))
          for (const at of [].concat(p.burst == null ? [] : p.burst)) {
            const t = local(i, at, NaN);
            if (here(t)) put('burst', T0 + t);
          }
      // kinetic type: the emphasised words slam (the *starred* words of the say, and the block's emphasis anchors)
      const kin = sc.kinetic != null ? sc.kinetic : (blocksOf(sc).find(b => b.type === 'kinetic') || null);
      if (kin != null && typeof sc.say === 'string') {
        const anchors = [].concat((isObj(kin) && kin.emphasis) || []);
        const seen = {};
        sc.say.replace(/\*([^*]+)\*/g, (_, span) => {
          const w = span.trim().split(/\s+/)[0].replace(/[^\p{L}\p{N}'’-]/gu, '');
          if (w) {
            seen[w.toLowerCase()] = (seen[w.toLowerCase()] || 0) + 1;
            anchors.push('@' + w + (seen[w.toLowerCase()] > 1 ? '#' + seen[w.toLowerCase()] : ''));
          }
          return '';
        });
        const done = [];
        for (const a of anchors) {
          const t = local(i, a, NaN);
          if (here(t) && !done.some(x => Math.abs(x - t) < 0.2)) {
            done.push(t);
            put('slam', T0 + t - 0.05, { pitch: 1 + (done.length % 3) * 0.07 });
          }
        }
      }
    }
    // the turn: a riser into it and an impact on it
    for (const b of ctx.beats || [])
      if (b.id === 'turn' && b.i > 0 && num(b.t0)) {
        put('riser', b.t0);
        put('turn', b.t0 + 0.02);
      }
    // on the grid: a sound within 60 ms of a beat line lands on it
    const g = ctx.beat > 0 ? ctx.beat / 2 : 0;
    for (const e of out) {
      if (g) {
        const line = Math.round(e.T / g) * g;
        if (Math.abs(line - e.T) <= SNAP && Math.abs(line - e.T) > 1e-9) {
          e.t += line - e.T;
          e.T = line;
          e.snapped = true;
        }
      }
    }
    // under the voice: a sound whose moment falls on a spoken word, or within BEFORE (0.45 s) before one, plays UNDER (6 dB lower; a
    // riser when its last 0.8 s run over speech); a counter's ticks are small and stay — the word is what the viewer must hear (reely qa: no effect more than 3 LU over the voice)
    // A loud sound (a thud, a boom: louder than LOUD) plays further under by its excess, and a long one counts as on a word
    // its tail rings into (reach) — a cinematic title thud 0.3 s ahead of a word sat 6 LU over it, a boom 0.9 s ahead 16 LU.
    const said = (a, b) => (ctx.words || []).some(w => w.t1 > a && w.t0 < b);
    for (const e of out) {
      const k = e.slot === 'tick' ? 1 : e.slot === 'riser' ? (said(e.T - 0.8, e.T) ? UNDER_RISER : 1) : said(e.T - 0.1, e.T + reach(e.fx)) ? under(e.fx) : 1;
      if (k < 1) {
        e.gain *= k;
        e.under = true;
      }
    }
    // never doubling: against what the video writes itself, then among themselves by priority (a counter's ticks may
    // run close together: they only yield to other sounds)
    const mine = (ctx.existing || []).filter(num),
      kept = [];
    for (const e of out.slice().sort((a, b) => b.pri - a.pri || a.T - b.T)) {
      if (!(e.t >= 0 && e.t + 0.02 < D)) continue;
      if (mine.some(t => Math.abs(t - e.T) < DEDUP || Math.abs(t - e.t) < DEDUP)) continue;
      if (kept.some(k => Math.abs(k.T - e.T) < DEDUP && !(k.slot === 'tick' && e.slot === 'tick') && !(k.slot === 'riser' || e.slot === 'riser'))) continue;
      kept.push(e);
    }
    return kept.sort((a, b) => a.t - b.t || a.T - b.T).map(e => ({ t: Math.round(e.t * 1e6) / 1e6, fx: e.fx, gain: Math.round(e.gain * 1e4) / 1e4, pitch: Math.round(e.pitch * 1e4) / 1e4, pan: e.pan, slot: e.slot, hit: Math.round(e.T * 1e6) / 1e6 }));
  }

  /** How far after its moment a sound still counts as on a word (s): BEFORE, or the ringing share of a long sound's length. */
  function reach(name) {
    return Math.max(BEFORE, Math.min(1.2, (LIB[name] ? LIB[name].dur : 0) * RING));
  }
  /** × the gain of a sound on a word: UNDER (6 dB), and a loud one by its level's excess over LOUD as well. */
  function under(name) {
    return UNDER * Math.min(1, Math.pow(10, (LOUD - (LIB[name] ? LIB[name].level : LOUD)) / 20));
  }

  R.sfx = { make, dur, names, has, list, define, score, slot, designed, pitchKey, reach, under, LIB, PALETTES, MATERIAL, FAMILY_OF, CUTS, FAMILIES, DESIGNED, KNOWN, VARIATIONS, DEDUP, SNAP, UNDER, UNDER_RISER, BEFORE, LOUD, RING };

  // every library sound is an effect like the built-in ones: `fx: 'pour'` in sfx, a track's sfx, a sound cue
  if (R.audio && R.audio.FX && R.audio.library)
    for (const n of names()) {
      if (R.audio.FX[n]) throw new Error(`modules/sfx.js: '${n}' is already an effect of audio.js — a library sound needs a name of its own (an old name keeps its old sound)`);
      R.audio.FX[n] = R.audio.library(n);
    }

  if (R.extend)
    R.extend({
      id: 'sfx',
      order: 59,
      about:
        "the designed effects library — seventy sounds synthesised with Reel.synth in families (ui, whoosh, impact, riser, tonal, liquid, paper, glass, pixel, misc), each with a known length, a pitch, a variation dealt round-robin, the tonal ones in the score's key; `//@sfx punchy | organic | digital | cinematic` scores a video with them: every cut by its type, titles, block entrances, counters, liquid, particles bursts, kinetic slams — the material by the style's family, never doubling, on the beat grid",
      keys: { meta: ['sfx', 'style'] },
      validate(video, env) {
        const meta = (env && env.meta) || root.__PAGE_META__ || root.__VIDEO_META__ || {},
          v = meta.sfx;
        if (v == null || v === '' || KNOWN.includes(v)) return [];
        const near = Y().near(String(v), KNOWN);
        return [`//@sfx ${v}: no such palette — ${near ? `did you mean '${near[0]}'? (` : ''}use one of ${KNOWN.join(' ')}${near ? ')' : ''}`];
      },
      catalog: [
        {
          title: 'Effects palettes (`//@sfx <name>`; the four designed ones score the video from the library below — every other value sounds as it always did)',
          columns: ['//@sfx', 'what it is'],
          rows: [
            ['(none) · classic', "the style's own cut and title sounds and the director's seeded accents (with `arrange=on` the default is `subtle`)"],
            ['subtle', 'the soft palette: soft clicks, air, soft pops, a quiet chime, 20 % lower, out of the voice’s band'],
            ['off', 'no automatic effects (the video’s own `sfx` still play)'],
          ].concat(DESIGNED.map(p => [p, PALETTES[p].about + ' — cut ' + PALETTES[p].cut[0] + ' · title ' + PALETTES[p].title[0] + ' · land ' + PALETTES[p].land[0] + ' · count ' + PALETTES[p].countLand[0] + ' · slam ' + PALETTES[p].slam[0] + ' · turn ' + PALETTES[p].riser[0] + ' → ' + PALETTES[p].turn[0]])),
        },
        {
          title: 'The material of a style under a designed palette (the slots it owns; every other slot is the palette’s)',
          columns: ['material', 'styles', 'slots'],
          rows: Object.keys(MATERIAL).map(m => [m, Object.keys(FAMILY_OF).filter(s => FAMILY_OF[s] === m).join(' '), Object.keys(MATERIAL[m]).filter(k => k !== 'about').map(k => k + ' ' + MATERIAL[m][k][0]).join(' · ')]),
        },
        {
          title: 'A cut’s own sound under a designed palette (by transition type; any other type: the material’s or the palette’s `cut`)',
          columns: ['transition', 'sound'],
          rows: [...new Set(Object.keys(CUTS).map(t => CUTS[t][0]))].map(n => [Object.keys(CUTS).filter(t => CUTS[t][0] === n).join(' · '), n]),
        },
        {
          title: 'The effects library (`fx:` names for `sfx`, a track’s `sfx` and `sound.cues`; `reely sfx list | play <name> | sheet`)',
          columns: ['family', 'what it is', 'sounds (seconds; ♪ in the score’s key; `reely sfx list` says what each is)'],
          rows: Object.keys(FAMILIES).map(f => [f, FAMILIES[f], names().filter(n => LIB[n].family === f).map(n => n + ' ' + LIB[n].dur + (LIB[n].tuned ? ' ♪' : '')).join(' · ')]),
        },
      ],
    });
})(typeof window !== 'undefined' ? window : globalThis);
