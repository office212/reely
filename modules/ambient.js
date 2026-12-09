/* modules/ambient.js — ambient life: a block scene is never still */
/**
 * A scene built from blocks in a 2D style gets:
 *
 *   particles   (asked for: `ambient: true` or `ambient: { particles }`) a few particles in the style's own idiom, behind the blocks, over the whole frame (so the foot of the frame
 *               is not empty bands): near ones larger and faster than far ones — a slow parallax. Not when the scene or
 *               the video writes a `particles` layer of its own behind the blocks: that one is the air then.
 *   idle        (by default) a hero picture that ENTERED its scene, once settled, (a figure's object, a comparison's two, a counter's icon) breathes and bobs — at
 *               most 1 % of its size, on a slow period that closes over the video (Reel.loop.phase), so a //@loop on
 *               seam stays shut
 *   settle      secondary motion after an entrance: the picture rocks once as it lands (≤ 2°, gone in 1.2 s). Only where
 *               the motion is classic or the style's signature overshoots — a style that fades in does not rock
 *
 * The switch: `ambient: false` next to `scenes` (the whole video) or on a scene; `ambient: { particles: false | { … a
 * particles spec … }, idle: 0…2, settle: false }` tunes a part. A style sets its own idiom with `ambient: { particles,
 * idle, settle }` on the style object (false: none); the table below covers the styles that do not.
 *
 * A picture there from its scene's first frame (`enter: 'none'`, `at` ≤ 0) holds still through the scene's opening —
 * frame 0 is the scene's picture, and the first moments are judged on still content — then wakes: from 2.5 s into the
 * scene its breath and bob ease in over 1 s (WAKE), so a hero that never entered is not dead either. It never rocks,
 * and in a scene that cuts inside itself (`punch`, `coverage`: a jump cut is judged on still content) it stays still.
 * The particles are opt-in: a field over the
 * frame changes most of its rows (the recorder sends only the changed ones) and moves behind the captions.
 *
 * Never on: a scene without blocks (a hand-drawn draw() video renders exactly as before), a 3D or GPU style (realistic,
 * three3d, space). Cheap: one particle field of a few dozen and one transform per figure — well under a millisecond.
 * Everything is a pure function of time.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const TAU = 2 * Math.PI,
    plain = v => !!v && typeof v === 'object' && !Array.isArray(v),
    quote = v => JSON.stringify(v);

  /** A few motes in the palette's colours and the readable ink: seen on any mood, never a light show. */
  const MOTES = { kind: 'dust', count: 26, size: [5, 13], speed: [6, 26], blend: 'normal', colors: ['ink', 'accent', 0, 1], opacity: 0.45, layer: 'back' };
  /** The styles' idioms (a style object's own `ambient` wins). `false`: the style's world is alive already, or must hold still. */
  const STYLES = {
    papercut: { particles: { kind: 'confetti', emit: 'fall', count: 14, size: [12, 22], speed: [24, 60], gravity: 70, drag: 1.6, sway: 30, spin: 2.4, opacity: 0.9, layer: 'back' } },
    origami: { particles: { kind: 'confetti', emit: 'fall', count: 12, size: [12, 20], speed: [20, 50], gravity: 60, drag: 1.6, sway: 26, spin: 2, opacity: 0.85, layer: 'back' } },
    watercolor: { particles: Object.assign({}, MOTES, { count: 18, size: [6, 16], opacity: 0.22 }), settle: false },
    isometric: { particles: Object.assign({}, MOTES, { count: 30, size: [5, 12], opacity: 0.6 }) },
    neon: { particles: { kind: 'stars', count: 12, size: [10, 26], layer: 'back' }, settle: false },
    glass: { particles: Object.assign({}, MOTES, { colors: ['white'], opacity: 0.3 }) },
    noir: { particles: false, idle: 0.6, settle: false }, // rain and fog are its air
    swiss: { particles: false, idle: 0.6, settle: false }, // a printed sheet: only the picture breathes
    blueprint: { particles: false, idle: 0.6, settle: false },
    woodcut: { particles: false, idle: 0.6, settle: false },
    stainedglass: { settle: false },
    pixel: false, // whole art pixels on threes: a sub-pixel bob would shimmer
    dotmatrix: false,
    thermal: false,
    realistic: false,
    three3d: false,
    space: false,
  };
  const IDLE = { bob: 0.02, breath: 0.01, period: 3.6 }; // × 0.5: the bob is ± 1 % of the size, the breath ± 0.5 % of scale
  const SETTLE = { amp: 0.035, len: 1.2, hz: 1.7, damp: 3.4 };
  /** A picture there from its scene's first frame: still until `from` s into the scene, its idle eased in over `len` s. */
  const WAKE = { from: 2.5, len: 1 };
  const KEYS = ['particles', 'idle', 'settle'];

  const videoOf = () => R._video || {};
  const styleOf = S => (S && S.style) || (R.internals && R.internals.activeStyle && R.internals.activeStyle()) || R.style || {};
  /** What the active style asks for: its own `ambient`, else the table's, else the default; null when it has none. */
  function idiom(S) {
    const st = styleOf(S),
      id = st.id || st.name || '',
      a = st.ambient !== undefined ? st.ambient : STYLES[String(id).split('@')[0]];
    if (a === false || st.gpu || st.three) return null;
    return Object.assign({ particles: MOTES, idle: 1, settle: true }, plain(a) ? a : null);
  }
  /** The ambient settings of scene S — { particles, idle, settle } — or null when it has none. Cached per scene and style. */
  function of(S) {
    if (!S || !S.blocks || !S.blocks.length) return null;
    const st = styleOf(S),
      memo = S._ambient || (S._ambient = new Map());
    if (memo.has(st)) return memo.get(st);
    let out = null;
    const v = videoOf().ambient,
      s = S.def && S.def.ambient;
    if (s != null ? s !== false : v !== false) {
      const base = idiom(S);
      if (base) {
        // the particles are asked for (`ambient: true`, or `{ particles }`) — the idle and the settle are not
        const ask = x => x === true || (plain(x) && x.particles != null && x.particles !== false);
        out = Object.assign({}, base, plain(v) ? v : null, plain(s) ? s : null);
        if (out.idle === true) out.idle = 1;
        if (!(s != null ? ask(s) || (plain(s) && s.particles === undefined && ask(v)) : ask(v))) out.particles = false;
        else if (out.particles === true || out.particles == null) out.particles = base.particles || MOTES;
        // the scene's (or the video's) own air replaces the ambient one
        const own = R.fx ? R.fx.layersOf(S.def && S.def.particles).concat(R.fx.layersOf(videoOf().particles)) : [];
        if (own.some(p => plain(p) && R.fx.defaultLayer(p) === 'back')) out.particles = false;
        if (out.settle) {
          const g = R.motion && R.motion.sigIn ? R.motion.sigIn(S) : null;
          if (g && !(g.overshoot > 0)) out.settle = false;
        }
      }
    }
    memo.set(st, out);
    return out;
  }
  /** A phase 0…2π on about `period` seconds that closes over the video (a whole number of cycles). */
  function phase(T, period) {
    const D = R.DURATION || 0;
    if (!(D > 0)) return (TAU * T) / period;
    const n = Math.max(1, Math.round(D / period));
    return (TAU * n * T) / D;
  }
  /** A settled figure's idle motion at S.T: { dy px, s scale, rot rad } — pure; `i` offsets the phase, T0 is when it landed. */
  function life(S, size, i, T0) {
    const A = of(S);
    if (!A || !(size >= 120) || T0 == null || T0 !== T0) return null;
    // a picture there from its scene's first frame (enter: 'none', at <= 0) holds still through the opening — frame 0 is
    // the scene's picture — and wakes WAKE.from s in: the idle eases in, it never rocks
    let wake = 1;
    if (T0 === -Infinity) {
      // …unless the scene cuts inside itself (`punch`, `coverage`): a jump cut is judged on still content, and the
      // edit is that scene's motion
      if (S.def && (S.def.punch != null || S.def.coverage != null)) return null;
      const u = Math.min(1, ((S.t || 0) - WAKE.from) / WAKE.len);
      if (!(u > 0)) return null;
      wake = u * u * (3 - 2 * u);
    }
    const k = (+A.idle || 0) * wake,
      ph = (i || 0) * 2.4 + (S.i || 0) * 1.3;
    let dy = 0,
      s = 1,
      rot = 0;
    if (k > 0) {
      const a = phase(S.T, IDLE.period);
      dy = Math.sin(a + ph) * size * IDLE.bob * Math.min(k, 2) * 0.5;
      s = 1 + Math.sin(phase(S.T, IDLE.period * 1.9) + ph * 0.7) * IDLE.breath * Math.min(k, 2) * 0.5;
    }
    if (A.settle && T0 > -Infinity && T0 != null) {
      const tau = S.t - T0;
      if (tau > 0 && tau < SETTLE.len) rot = SETTLE.amp * Math.exp(-SETTLE.damp * tau) * Math.sin(TAU * SETTLE.hz * tau) * (1 - tau / SETTLE.len);
    }
    return dy || rot || s !== 1 ? { dy, s, rot } : null;
  }

  const def = R.extend({
    id: 'ambient',
    order: 53,
    about:
      "ambient life in a block scene of a 2D style — a hero picture that entered breathes and bobs once settled (≤ 1 %, closing over the video) and rocks once after it lands (one there from the first frame holds still for 2.5 s, then its breath eases in); `ambient: true` adds a few particles in the style's own idiom behind the blocks (unless the scene has its own); `ambient: false` on the video or a scene, or `ambient: { particles, idle, settle }`",
    keys: { scene: ['ambient'], video: ['ambient'] },
    under(ctx, S) {
      const A = of(S);
      if (A && plain(A.particles) && R.fx) R.fx.paintAmbient(ctx, S, A.particles);
    },
    validate(video) {
      const problems = [];
      const check = (v, where) => {
        if (v == null || v === true || v === false) return;
        if (!plain(v)) return problems.push(`${where}: ambient is false (none), true, or { particles, idle, settle } — got ${quote(v)}`);
        for (const k of Object.keys(v)) if (!KEYS.includes(k)) problems.push(`${where}: unknown ambient key ${quote(k)} (have: ${KEYS.join(', ')})`);
        if (v.idle != null && typeof v.idle !== 'boolean' && !(typeof v.idle === 'number' && v.idle >= 0 && v.idle <= 2)) problems.push(`${where}: ambient.idle is 0…2 (1: the default breath and bob; 0 or false: still) — got ${quote(v.idle)}`);
        if (v.settle != null && typeof v.settle !== 'boolean') problems.push(`${where}: ambient.settle is true or false — got ${quote(v.settle)}`);
        if (v.particles != null && typeof v.particles !== 'boolean' && !plain(v.particles)) problems.push(`${where}: ambient.particles is false, true or a particles spec { kind, count, … } — got ${quote(v.particles)}`);
        if (plain(v.particles) && R.fx && R.fx.checkParticles) R.fx.checkParticles(v.particles, m => problems.push(m), `${where} ambient.particles`);
      };
      check(video.ambient, 'video');
      (video.scenes || []).forEach((sc, i) => plain(sc) && check(sc.ambient, `scene ${i + 1}`));
      return problems;
    },
  });
  R.blocks.life.fn = life;
  def.of = of;
  def.life = life;
  def.phase = phase;
  def.STYLES = STYLES;
  def.MOTES = MOTES;
  def.IDLE = IDLE;
  def.SETTLE = SETTLE;
  def.WAKE = WAKE;
  R.ambient = def;
})(typeof window !== 'undefined' ? window : globalThis);
