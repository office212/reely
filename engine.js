/*!
 * engine.js — Reel core player + motion toolkit
 * ─────────────────────────────────────────────────────────────────────────────
 * A deterministic 1080×1920 vertical player. render(t) is a pure function of
 * t — no wall-clock reads and no unseeded randomness in any drawing path — so
 * a headless browser can seek to any frame and get exactly the same pixels
 * every run. The format comes from the scene file: //@scenes N scenes of
 * //@sceneDuration S seconds each (default 10 × 8 s).
 *
 * Sections
 *   1  math + easing + spring      6  typography (titles, captions)
 *   2  seeded rng + noise          7  choreography (timeline / tweens)
 *   3  colour + gradients          8  physics (fixed-step verlet)
 *   4  canvas, sprites, transform  9  transitions (mask compositing)
 *   5  splines, blobs, shapes     10  scenes, player, UI, boot
 *
 * External contract
 *   window.seek(s)           render a clean, UI-free frame at s seconds
 *   window.player            { seek, play, pause, render, time, duration,
 *                              scenes, sceneDuration, width, height }
 *   postMessage              { type:'seek', time }
 */
(function (root) {
  'use strict';
  const Reel = (root.Reel = root.Reel || {});

  // Pixelify Sans (the pixel style's display face) ships "fi" and "fl" ligatures whose glyph is an "A": "fish" read
  // "Ash". A zero-width non-joiner after an f breaks the ligature in that face only; every other font keeps its own.
  const NOLIGA = /Pixelify/;
  const unligate = (ctx, s) => (typeof s === 'string' && s.indexOf('f') >= 0 && NOLIGA.test(ctx.font) ? s.replace(/f(?=[fil])/g, 'f\u200C') : s);
  Reel.unligate = unligate;
  if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.__reelUnligate) {
    const P = CanvasRenderingContext2D.prototype;
    for (const name of ['fillText', 'strokeText', 'measureText']) {
      const orig = P[name];
      P[name] = function (text, ...rest) { return orig.call(this, unligate(this, text), ...rest); };
    }
    P.__reelUnligate = true;
    if (typeof OffscreenCanvasRenderingContext2D !== 'undefined') {
      const O = OffscreenCanvasRenderingContext2D.prototype;
      for (const name of ['fillText', 'strokeText', 'measureText']) {
        const orig = O[name];
        O[name] = function (text, ...rest) { return orig.call(this, unligate(this, text), ...rest); };
      }
    }
  }
  const FORMAT = root.__VIDEO_META__ || {}, // build.py writes the scene file's //@ meta here, ahead of every script
    // //@aspect 9:16 (the default) · 16:9 · 1:1 — the frame's size; every zone below is derived from it (see ASPECT_ZONES)
    FRAMES = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080] },
    ASPECT = FRAMES[FORMAT.aspect] ? FORMAT.aspect : '9:16',
    W = FRAMES[ASPECT][0],
    H = FRAMES[ASPECT][1],
    SCENES = Math.max(1, Math.round(+FORMAT.scenes) || 10),
    SCENE_DUR = +FORMAT.sceneDuration > 0 ? +FORMAT.sceneDuration : 8,
    // Narration-driven timing: a narration manifest (//@narration x.narration.json) gives every scene its own length.
    // build.py writes its timing part into the page meta as narration: { scenes: [{ duration, words: [[w, t0, t1], …] }] }.
    NARRATION = FORMAT.narration && Array.isArray(FORMAT.narration.scenes) ? FORMAT.narration : null,
    GIVEN = NARRATION ? NARRATION.scenes.map(s => +s.duration) : Array.isArray(FORMAT.sceneDurations) ? FORMAT.sceneDurations.map(Number) : null,
    VARIABLE = !!(GIVEN && GIVEN.length === SCENES && GIVEN.every(d => d > 0)),
    DURS = VARIABLE ? GIVEN : Array.from({ length: SCENES }, () => SCENE_DUR),
    STARTS = VARIABLE
      ? DURS.reduce((a, d, i) => (a.push(Math.round((a[i] + d) * 1e6) / 1e6), a), [0])
      : Array.from({ length: SCENES + 1 }, (_, i) => i * SCENE_DUR), // the uniform grid keeps its exact historic arithmetic
    DURATION = VARIABLE ? STARTS[SCENES] : Math.round(SCENES * SCENE_DUR * 1e6) / 1e6; // 9 scenes of 70/9 s are exactly 70 s
  /** Scene index at time t. The epsilon keeps a boundary such as 6 × 70/9 inside the scene that starts there. */
  const sceneAt = VARIABLE
    ? t => {
        let i = 0;
        while (i < SCENES - 1 && t + 1e-9 >= STARTS[i + 1]) i++;
        return i;
      }
    : t => Math.min(SCENES - 1, Math.max(0, Math.floor(t / SCENE_DUR + 1e-9)));
  /**
   * Short beats. Everything that is timed for a full-length scene — the cut into it, the title's entrance, the actor's,
   * a block's default start, the sounds that go with them — shrinks in proportion once a scene is shorter than
   * SHORT_SCENE seconds, so a two-second beat is fully on screen for most of its life instead of still arriving.
   * Exactly 1 for every scene of 3.5 s or more: a video without short beats renders as it always did.
   * (timeScale(i), further down, is this for scene i — and less when the scene's narration is paced tight.)
   */
  const SHORT_SCENE = 3.5,
    shortScale = len => (len >= SHORT_SCENE ? 1 : Math.max(0, +len || 0) / SHORT_SCENE);
  /**
   * Seconds the cut into a scene lasts. `duration` is the merged transition length (style → director → scene) and
   * `written` says the scene file set it itself; `len` is the scene's length and `k` the factor its defaults shrink by
   * (the smaller of its own timeScale and the shortScale of the scene it comes from). 'cut' is a hard cut: no time at
   * all. A duration the scene wrote is kept as written. Nothing outlasts its scene.
   */
  function cutSeconds(type, duration, written, len, k) {
    if (type === 'cut') return 0;
    return Math.min(len, !written && k < 1 ? duration * k : duration);
  }
  /** A title's default entrance in a short beat (k = the scene's timeScale, under 1): its delay, stagger and word time shrink with the scene. */
  const quickTitle = (o, k) =>
    k < 1
      ? Object.assign(o, { at: (o.at == null ? 0.4 : o.at) * k, stagger: (o.stagger == null ? 0.09 : o.stagger) * k, dur: (o.dur || 0.55) * k })
      : o;
  /**
   * Layout zones of the 1080×1920 frame (px). `safe` is what TikTok / Reels / Shorts leave uncovered: their UI hides
   * the top strip, the bottom strip and a column of buttons on the lower right. Blocks draw inside `stage`; with an
   * actor on screen the stage ends higher (`stageActor`). sheet.py's layout QA checks every frame against these.
   */
  const ASPECT_ZONES = {
    '9:16': {
      frame: { x: 0, y: 0, w: W, h: H },
      safe: { x: 40, y: 200, w: 1000, h: 1320 }, // y 200 … 1520
      right: { x: 960, y: 1000, w: 120, h: 520 }, // the like / comment / share column
      title: { x: 90, y: 215, w: 900, h: 285 },
      stage: { x: 120, y: 540, w: 840, h: 790 }, // y 540 … 1330
      stageActor: { x: 120, y: 540, w: 840, h: 560 }, // y 540 … 1100, the actor stands below
      captions: { x: 90, y: 1340, w: 900, h: 175 }, // the caption chip's bottom edge sits at y 1510
    },
    // 16:9 (YouTube, a laptop): no app column; the title across the top, the stage in the middle, an actor beside it
    '16:9': {
      frame: { x: 0, y: 0, w: W, h: H },
      safe: { x: 60, y: 30, w: 1800, h: 1020 }, // y 30 … 1050: the player's own controls sit under the bottom strip
      right: { x: W, y: H, w: 0, h: 0 }, // no button column
      title: { x: 160, y: 36, w: 1600, h: 216 },
      stage: { x: 360, y: 270, w: 1200, h: 590 }, // y 270 … 860
      stageActor: { x: 580, y: 270, w: 760, h: 590 }, // the actor stands in a column beside it (left or right, as written)
      captions: { x: 360, y: 875, w: 1200, h: 160 }, // the chip's bottom edge sits at y 1030
    },
    // 1:1 (a feed post): the 9:16 layout pressed to a square
    '1:1': {
      frame: { x: 0, y: 0, w: W, h: H },
      safe: { x: 40, y: 40, w: 1000, h: 1000 },
      right: { x: W, y: H, w: 0, h: 0 },
      title: { x: 90, y: 44, w: 900, h: 200 },
      stage: { x: 120, y: 262, w: 840, h: 556 }, // y 262 … 818
      stageActor: { x: 120, y: 262, w: 840, h: 420 }, // y 262 … 682, the actor stands below
      captions: { x: 90, y: 858, w: 900, h: 170 }, // the chip's bottom edge sits at y 1023
    },
  };
  const ZONES = ASPECT_ZONES[ASPECT];
  /**
   * The aspect map. A scene file is written once, in the 1080×1920 frame: an actor's x / y / scale, a block's `box`, a
   * track's keys and path, a plane's `at`, a scene's own `stage`. At another aspect those coordinates are carried into
   * its frame zone by zone — piecewise linear between the 9:16 frame's zone edges and the same edges of the new frame
   * (the title band, the stage, the captions), so a point on the stage stays at its place on the stage. At 9:16 every
   * function here is the identity and hands back what it was given (the same object): a vertical video draws exactly
   * as it always did. Raw draw() code reads S.W, S.H and S.stage.
   */
  const aspect = (() => {
    const Z = ASPECT_ZONES['9:16'],
      same = ASPECT === '9:16';
    const xs = [0, Z.stage.x, Z.stage.x + Z.stage.w, 1080],
      ys = [0, Z.title.y, Z.title.y + Z.title.h, Z.stage.y, Z.stage.y + Z.stage.h, Z.captions.y + Z.captions.h, 1920],
      Xs = [0, ZONES.stage.x, ZONES.stage.x + ZONES.stage.w, W],
      Ys = [0, ZONES.title.y, ZONES.title.y + ZONES.title.h, ZONES.stage.y, ZONES.stage.y + ZONES.stage.h, ZONES.captions.y + ZONES.captions.h, H];
    const pw = (a, b, v) => {
      if (typeof v !== 'number' || !isFinite(v)) return v;
      let k = 0;
      while (k < a.length - 2 && v > a[k + 1]) k++;
      return b[k] + ((v - a[k]) * (b[k + 1] - b[k])) / (a[k + 1] - a[k]);
    };
    const x = v => (same ? v : pw(xs, Xs, v)),
      y = v => (same ? v : pw(ys, Ys, v)),
      // a length across or down: the local scale of the zone it lies in (the stage's)
      sx = (Xs[2] - Xs[1]) / (xs[2] - xs[1]),
      sy = (Ys[4] - Ys[3]) / (ys[4] - ys[3]);
    const box = b => {
      if (same || !b || typeof b !== 'object') return b;
      const x0 = x(b.x),
        y0 = y(b.y),
        x1 = x(b.x + b.w),
        y1 = y(b.y + b.h);
      return Object.assign({}, b, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    };
    // the actor: 9:16 stands it below the stage; 16:9 in a column beside it (the side it was written on); 1:1 below
    const FEET = { '9:16': 1390, '16:9': 990, '1:1': 935 }[ASPECT],
      GROW = { '9:16': 1, '16:9': 1.35, '1:1': 1 }[ASPECT];
    const actor = (ax, ay, sc) => {
      if (same) return [ax, ay, sc];
      const X = ASPECT === '16:9' ? (ax <= 540 ? lerp(70, ZONES.stageActor.x - 20, ax / 540) : lerp(ZONES.stageActor.x + ZONES.stageActor.w + 20, W - 70, (ax - 540) / 540)) : x(ax);
      return [X, FEET + (ay - 1390) * GROW, sc * GROW];
    };
    return { id: ASPECT, frames: FRAMES, zones: ASPECT_ZONES, same, x, y, sx, sy, box, actor, point: p => (same || !Array.isArray(p) ? p : [x(p[0]), y(p[1])].concat(p.slice(2))) };
  })();

  // ══════════════════════════ 1. math + easing ══════════════════════════════
  const PI = Math.PI,
    TAU = PI * 2;
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, k) => a + (b - a) * k;
  /** 0→1 progress of t between a and b (clamped). */
  const prog = (t, a, b) => (b === a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a)));
  const fract = v => v - Math.floor(v);
  const smooth = k => k * k * (3 - 2 * k);

  const ease = { linear: k => k, smoothstep: smooth, smootherstep: k => k * k * k * (k * (k * 6 - 15) + 10) };
  [
    ['Quad', 2],
    ['Cubic', 3],
    ['Quart', 4],
    ['Quint', 5],
  ].forEach(([n, p]) => {
    ease['in' + n] = k => Math.pow(k, p);
    ease['out' + n] = k => 1 - Math.pow(1 - k, p);
    ease['io' + n] = k => (k < 0.5 ? Math.pow(2 * k, p) / 2 : 1 - Math.pow(2 - 2 * k, p) / 2);
  });
  Object.assign(ease, {
    inSine: k => 1 - Math.cos((k * PI) / 2),
    outSine: k => Math.sin((k * PI) / 2),
    ioSine: k => 0.5 - Math.cos(k * PI) / 2,
    inExpo: k => (k <= 0 ? 0 : Math.pow(2, 10 * k - 10)),
    outExpo: k => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k)),
    ioExpo: k => (k <= 0 ? 0 : k >= 1 ? 1 : k < 0.5 ? Math.pow(2, 20 * k - 10) / 2 : (2 - Math.pow(2, -20 * k + 10)) / 2),
    inCirc: k => 1 - Math.sqrt(1 - k * k),
    outCirc: k => Math.sqrt(1 - (k - 1) * (k - 1)),
    ioCirc: k => (k < 0.5 ? (1 - Math.sqrt(1 - 4 * k * k)) / 2 : (Math.sqrt(1 - Math.pow(-2 * k + 2, 2)) + 1) / 2),
    inBack: k => 2.70158 * k * k * k - 1.70158 * k * k,
    outBack: k => 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2),
    ioBack: k => {
      const c = 1.70158 * 1.525;
      return k < 0.5 ? (Math.pow(2 * k, 2) * ((c + 1) * 2 * k - c)) / 2 : (Math.pow(2 * k - 2, 2) * ((c + 1) * (k * 2 - 2) + c) + 2) / 2;
    },
    inElastic: k => (k <= 0 ? 0 : k >= 1 ? 1 : -Math.pow(2, 10 * k - 10) * Math.sin((k * 10 - 10.75) * (TAU / 3))),
    outElastic: k => (k <= 0 ? 0 : k >= 1 ? 1 : Math.pow(2, -10 * k) * Math.sin((k * 10 - 0.75) * (TAU / 3)) + 1),
    ioElastic: k =>
      k <= 0
        ? 0
        : k >= 1
          ? 1
          : k < 0.5
            ? -(Math.pow(2, 20 * k - 10) * Math.sin((20 * k - 11.125) * (TAU / 4.5))) / 2
            : (Math.pow(2, -20 * k + 10) * Math.sin((20 * k - 11.125) * (TAU / 4.5))) / 2 + 1,
    outBounce: k => {
      const n = 7.5625,
        d = 2.75;
      if (k < 1 / d) return n * k * k;
      if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75;
      if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375;
      return n * (k -= 2.625 / d) * k + 0.984375;
    },
  });
  ease.inBounce = k => 1 - ease.outBounce(1 - k);
  ease.ioBounce = k => (k < 0.5 ? (1 - ease.outBounce(1 - 2 * k)) / 2 : (1 + ease.outBounce(2 * k - 1)) / 2);
  ease.in = ease.inCubic;
  ease.out = ease.outCubic;
  ease.io = ease.ioCubic;

  /**
   * Closed-form damped spring travelling 0 → 1. `t` is in seconds, so the
   * motion is frame-rate independent and exactly reproducible at any t.
   */
  function spring(t, o = {}) {
    if (t <= 0) return 0;
    const k = o.stiffness || 170,
      c = o.damping == null ? 26 : o.damping,
      m = o.mass || 1,
      v0 = o.velocity || 0;
    const w0 = Math.sqrt(k / m),
      z = c / (2 * Math.sqrt(k * m)),
      x0 = -1;
    let x;
    if (z < 1) {
      const wd = w0 * Math.sqrt(1 - z * z);
      x = Math.exp(-z * w0 * t) * (x0 * Math.cos(wd * t) + ((v0 + z * w0 * x0) / wd) * Math.sin(wd * t));
    } else if (z === 1) x = Math.exp(-w0 * t) * (x0 + (v0 + w0 * x0) * t);
    else {
      const wd = w0 * Math.sqrt(z * z - 1);
      x = Math.exp(-z * w0 * t) * (x0 * Math.cosh(wd * t) + ((v0 + z * w0 * x0) / wd) * Math.sinh(wd * t));
    }
    return 1 + x;
  }
  /** Spring as a normalised easing (k 0..1 spans the time it takes to settle). */
  ease.spring = (stiffness = 180, damping = 12, mass = 1) => {
    const w0 = Math.sqrt(stiffness / mass),
      z = damping / (2 * Math.sqrt(stiffness * mass));
    const rate = z <= 1 ? z * w0 : w0 * (z - Math.sqrt(z * z - 1));
    const T = 6.9 / (rate || 1),
      o = { stiffness, damping, mass };
    return k => (k >= 1 ? 1 : spring(k * T, o));
  };
  ease.springy = ease.spring(180, 12);
  ease.wobbly = ease.spring(180, 7);
  ease.gentle = ease.spring(120, 20);
  /** Resolve an easing given by name or function. */
  const E = e => (typeof e === 'function' ? e : ease[e] || ease.ioCubic);
  const remap = (v, a, b, c, d, e) => lerp(c, d, E(e || 'linear')(prog(v, a, b)));

  /** Keyframes: frames = [[t, value, easeIntoThisKey?], …] → value at t. */
  function keys(t, frames) {
    if (t <= frames[0][0]) return frames[0][1];
    for (let i = 1; i < frames.length; i++) {
      const a = frames[i - 1],
        b = frames[i];
      if (t <= b[0]) return mixVal(a[1], b[1], E(b[2])(prog(t, a[0], b[0])));
    }
    return frames[frames.length - 1][1];
  }

  // ══════════════════════════ 2. seeded rng + noise ═════════════════════════
  function hashStr(s) {
    let h = 1779033703 ^ s.length;
    for (let i = 0; i < s.length; i++) {
      h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  const seedOf = (...parts) => hashStr(parts.join('|'));
  /** mulberry32 with helpers. The only source of randomness in the toolchain. */
  function rng(seed) {
    let s = typeof seed === 'string' ? hashStr(seed) : seed >>> 0;
    const r = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    r.range = (a, b) => a + (b - a) * r();
    r.int = (a, b) => Math.floor(a + (b - a + 1) * r());
    r.pick = arr => arr[Math.floor(r() * arr.length)];
    r.sign = () => (r() < 0.5 ? -1 : 1);
    r.chance = p => r() < p;
    r.gauss = () => {
      let u = 0;
      while (u === 0) u = r();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * r());
    };
    r.shuffle = arr => {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        const t = a[i];
        a[i] = a[j];
        a[j] = t;
      }
      return a;
    };
    r.fork = name => rng(seedOf(s, name));
    return r;
  }

  // Lattice hash → value noise with quintic interpolation. Output 0..1.
  function ihash(x, y, z, s) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(s | 0, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const q5 = f => f * f * f * (f * (f * 6 - 15) + 10);
  function noise1(x, s = 0) {
    const i = Math.floor(x),
      f = x - i;
    return lerp(ihash(i, 0, 0, s), ihash(i + 1, 0, 0, s), q5(f));
  }
  function noise2(x, y, s = 0) {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      u = q5(x - xi),
      v = q5(y - yi);
    return lerp(lerp(ihash(xi, yi, 0, s), ihash(xi + 1, yi, 0, s), u), lerp(ihash(xi, yi + 1, 0, s), ihash(xi + 1, yi + 1, 0, s), u), v);
  }
  function noise3(x, y, z, s = 0) {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      zi = Math.floor(z),
      u = q5(x - xi),
      v = q5(y - yi),
      w = q5(z - zi);
    const a = lerp(lerp(ihash(xi, yi, zi, s), ihash(xi + 1, yi, zi, s), u), lerp(ihash(xi, yi + 1, zi, s), ihash(xi + 1, yi + 1, zi, s), u), v);
    const b = lerp(
      lerp(ihash(xi, yi, zi + 1, s), ihash(xi + 1, yi, zi + 1, s), u),
      lerp(ihash(xi, yi + 1, zi + 1, s), ihash(xi + 1, yi + 1, zi + 1, s), u),
      v,
    );
    return lerp(a, b, w);
  }
  /** Fractal Brownian motion over value noise. Output ≈ 0..1. */
  function fbm2(x, y, o = {}) {
    const oct = o.octaves || 4,
      lac = o.lacunarity || 2,
      gain = o.gain || 0.5,
      s = o.seed || 0;
    let amp = 1,
      sum = 0,
      norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * noise2(x, y, s + i * 101);
      norm += amp;
      amp *= gain;
      x *= lac;
      y *= lac;
    }
    return sum / norm;
  }
  function fbm3(x, y, z, o = {}) {
    const oct = o.octaves || 3,
      lac = o.lacunarity || 2,
      gain = o.gain || 0.5,
      s = o.seed || 0;
    let amp = 1,
      sum = 0,
      norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * noise3(x, y, z, s + i * 101);
      norm += amp;
      amp *= gain;
      x *= lac;
      y *= lac;
      z *= lac;
    }
    return sum / norm;
  }
  /** Signed organic wobble −1..1 for hand-held / breathing motion. */
  const wob = (t, seed = 0, speed = 1) => noise1(t * speed, seed) * 2 - 1;
  const noise = { n1: noise1, n2: noise2, n3: noise3, fbm2, fbm3, wob, hash: ihash };

  // ══════════════════════════ 3. colour + gradients ═════════════════════════
  const colorCache = new Map(),
    labCache = new Map();
  function parseColor(c) {
    if (Array.isArray(c)) return c;
    let v = colorCache.get(c);
    if (v) return v;
    let m;
    if (c[0] === '#') {
      let h = c.slice(1);
      if (h.length <= 4)
        h = h
          .split('')
          .map(x => x + x)
          .join('');
      const n = parseInt(h.slice(0, 6), 16);
      v = [(n >> 16) & 255, (n >> 8) & 255, n & 255, h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1];
    } else if ((m = c.match(/rgba?\(([^)]+)\)/))) {
      const p = m[1]
        .split(/[\s,\/]+/)
        .filter(Boolean)
        .map(parseFloat);
      v = [p[0], p[1], p[2], p[3] == null ? 1 : p[3]];
    } else v = [0, 0, 0, 1];
    colorCache.set(c, v);
    return v;
  }
  /** Colour with its alpha multiplied by a. */
  const rgba = (c, a = 1) => {
    const p = parseColor(c);
    return `rgba(${Math.round(p[0])},${Math.round(p[1])},${Math.round(p[2])},${+(p[3] * a).toFixed(4)})`;
  };
  const s2l = v => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const l2s = v => Math.round(255 * clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
  function toLab(c) {
    let L = typeof c === 'string' ? labCache.get(c) : null;
    if (L) return L;
    const p = parseColor(c),
      r = s2l(p[0]),
      g = s2l(p[1]),
      b = s2l(p[2]);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    L = [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
      p[3],
    ];
    if (typeof c === 'string') labCache.set(c, L);
    return L;
  }
  function fromLab(L) {
    const l = Math.pow(L[0] + 0.3963377774 * L[1] + 0.2158037573 * L[2], 3);
    const m = Math.pow(L[0] - 0.1055613458 * L[1] - 0.0638541728 * L[2], 3);
    const s = Math.pow(L[0] - 0.0894841775 * L[1] - 1.291485548 * L[2], 3);
    return `rgba(${l2s(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)},${l2s(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)},${l2s(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)},${+L[3].toFixed(4)})`;
  }
  /** Perceptual (OKLab) colour mix — no muddy mid-tones. */
  function mix(a, b, k) {
    k = clamp(k);
    const A = toLab(a),
      B = toLab(b);
    return fromLab([lerp(A[0], B[0], k), lerp(A[1], B[1], k), lerp(A[2], B[2], k), lerp(A[3], B[3], k)]);
  }
  /** k > 0 lightens toward white, k < 0 darkens toward black. */
  const shade = (c, k) => mix(c, k > 0 ? '#ffffff' : '#000000', Math.abs(k));
  function mixVal(a, b, k) {
    if (typeof a === 'number') return a + (b - a) * k;
    if (typeof a === 'string') return mix(a, b, k);
    if (Array.isArray(a)) return a.map((v, i) => mixVal(v, b[i], k));
    return k < 0.5 ? a : b;
  }
  function addStops(g, stops) {
    stops.forEach((s, i) =>
      Array.isArray(s) ? g.addColorStop(clamp(s[0]), s[1]) : g.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), s),
    );
    return g;
  }
  const grad = {
    /** stops: ['#a','#b', …] evenly spaced, or [[0,'#a'],[.3,'#b'], …]. */
    linear: (ctx, x0, y0, x1, y1, stops) => addStops(ctx.createLinearGradient(x0, y0, x1, y1), stops),
    radial: (ctx, x, y, r0, r1, stops, fx, fy) => addStops(ctx.createRadialGradient(fx == null ? x : fx, fy == null ? y : fy, r0, x, y, r1), stops),
    conic: (ctx, x, y, angle, stops) => (ctx.createConicGradient ? addStops(ctx.createConicGradient(angle, x, y), stops) : parseStop(stops[0])),
    /** Sample a colour ramp at k (0..1). */
    ramp(stops, k) {
      const n = stops.length - 1,
        f = clamp(k) * n,
        i = Math.min(n - 1, Math.floor(f));
      return mix(parseStop(stops[i]), parseStop(stops[i + 1]), f - i);
    },
  };
  function parseStop(s) {
    return Array.isArray(s) ? s[1] : s;
  }
  /** Any colour as '#rrggbb' (alpha dropped) — for libraries that want hex. */
  const hex = c =>
    '#' +
    parseColor(c)
      .slice(0, 3)
      .map(v =>
        Math.round(clamp(v, 0, 255))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  /** Perceptual lightness 0 (black) … 1 (white). */
  const lum = c => toLab(c)[0];
  /** The same hue at a lightness of at least L (default 0.72) — a colour that still reads as light on a dark ground. */
  const lift = (c, L = 0.72) => {
    const v = toLab(c);
    return v[0] >= L ? hex(c) : hex(fromLab([L, v[1] * 1.1, v[2] * 1.1, 1]));
  };
  /** The same hue at a lightness of at most L (default 0.45) — a colour that still reads as ink on a light ground. */
  const sink = (c, L = 0.45) => {
    const v = toLab(c);
    return v[0] <= L ? hex(c) : hex(fromLab([L, v[1], v[2], 1]));
  };
  /** WCAG contrast of two colours, 1…21. */
  function wcag(a, b) {
    const lin = v => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)),
      Y = c => ((c = parseColor(c)), 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])),
      ya = Y(a),
      yb = Y(b);
    return (Math.max(ya, yb) + 0.05) / (Math.min(ya, yb) + 0.05);
  }
  /** `c` eased toward `to` (steps of 8 %) until `text` stands `least` : 1 on it; a colour that already does is returned as it is. */
  function readable(c, to, text, least = 4.5) {
    for (let i = 0; i < 40 && wcag(text, c) < least; i++) c = hex(mix(c, to, 0.08));
    return c;
  }
  /**
   * //@palette — one colour scheme for the whole video, independent of the style. build.py resolves the name
   * (palettes.json) or the custom values into { name, paper, ink, accent, colors } and writes it into the page
   * meta; this turns it into what styles read as Reel.palette:
   *   paper / ink     the lightest and the darkest colour        accent   the emphasis colour
   *   colors, list    six scheme colours                         white    a highlight a little lighter than paper
   *   moods[m]        [top, bottom] background pair per mood     hues[m]  the colour that mood leans on
   *   bright          the six colours lifted for dark grounds    glow[m]  hues[m], lifted the same way
   * Reel.palette is null when the scene file sets no palette, and every style then uses its own colours.
   */
  function resolvePalette(p) {
    if (!p || !p.paper || !p.ink || !Array.isArray(p.colors) || !p.colors.length) return null;
    const mx = (a, b, k) => hex(mix(a, b, k)),
      c = Array.from({ length: 6 }, (_, i) => hex(p.colors[i % p.colors.length])),
      paper = hex(p.paper),
      ink = hex(p.ink),
      given = p.moods || {};
    const hues = { day: c[1], warm: c[0], cool: c[3], night: c[4], soft: c[5], vivid: c[2] };
    const moods = {
      day: [mx(paper, c[1], 0.36), mx(paper, c[1], 0.1)],
      warm: [mx(paper, c[0], 0.36), mx(paper, c[2], 0.24)],
      cool: [mx(paper, c[3], 0.36), mx(paper, c[3], 0.1)],
      night: [mx(ink, c[4], 0.3), mx(ink, '#000000', 0.3)],
      soft: [mx(paper, c[5], 0.26), mx(paper, c[0], 0.1)],
      vivid: [mx(c[2], paper, 0.12), mx(c[0], paper, 0.3)],
    };
    for (const k in moods) if (Array.isArray(given[k]) && given[k].length === 2) moods[k] = given[k].map(hex);
    // every ground reads: a light one is eased toward the paper (a dark one toward black) until the ink (the paper) stands
    // 5.5 : 1 on it — a palette whose grounds already do is left exactly as it was
    const whiter = hex(p.white || mix(paper, '#ffffff', 0.6)),
      lin = v => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)),
      Y = c => ((c = parseColor(c)), 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])),
      cr = (a, b) => (Math.max(Y(a), Y(b)) + 0.05) / (Math.min(Y(a), Y(b)) + 0.05);
    for (const k in moods)
      moods[k] = moods[k].map(g => {
        const dark = lum(moods[k][0]) < 0.5;
        for (let i = 0; i < 24 && cr(dark ? whiter : ink, g) < 5.5; i++) g = mx(g, dark ? '#000000' : paper, 0.08);
        return g;
      });
    const glow = {};
    for (const k in hues) glow[k] = lift(hues[k]);
    return {
      name: p.name || 'custom',
      paper,
      ink,
      accent: hex(p.accent || c[0]),
      white: hex(p.white || mix(paper, '#ffffff', 0.6)),
      colors: c,
      list: c.slice(),
      bright: c.map(x => lift(x)),
      moods,
      hues,
      glow,
    };
  }
  const PALETTE = resolvePalette(FORMAT.palette);

  // ══════════════════════════ 4. canvas + sprites ═══════════════════════════
  const state = {
    time: 0,
    playing: false,
    scale: 1,
    clean: false,
    ended: false,
    ready: false,
    capture: false,
    preroll: false,
    lastT: -1,
    lastKey: '',
    errors: [],
    stats: { last: 0, avg: 0, max: 0, frames: 0 },
  };
  /** OffscreenCanvas where available; `dom` forces a DOM canvas (text-safe). */
  function makeCanvas(w, h, dom) {
    w = Math.max(1, Math.ceil(w));
    h = Math.max(1, Math.ceil(h));
    if (!dom && typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  // Sprite cache: expensive procedural artwork is drawn once, reused every
  // frame, and evicted least-recently-used when the pixel budget is exceeded.
  // Regeneration is deterministic, so eviction never changes a frame.
  const sprites = new Map();
  let spritePx = 0;
  const config = { spriteBudget: 48e6, adaptive: true, width: W, height: H, scenes: SCENES, sceneDuration: SCENE_DUR, sceneDurations: DURS, sceneStarts: STARTS, duration: DURATION };
  let spriteNS = ''; // living styles (modules/worlds.js): while a world other than the video's own style paints, its sprites are its own
  function sprite(key, w, h, draw, dom) {
    if (spriteNS) key = spriteNS + key;
    let s = sprites.get(key);
    if (s) {
      sprites.delete(key);
      sprites.set(key, s);
      return s;
    }
    s = makeCanvas(w, h, dom);
    const c = s.getContext('2d');
    qa.bake++; // a sprite has its own coordinates and is painted once: what it reports to the layout QA is not a place in the frame (see qa.add)
    try {
      draw(c, s.width, s.height);
    } finally {
      qa.bake--;
    }
    sprites.set(key, s);
    spritePx += s.width * s.height;
    if (spritePx > config.spriteBudget) {
      for (const [k, v] of sprites) {
        if (spritePx <= config.spriteBudget * 0.8 || k === key) break;
        sprites.delete(k);
        spritePx -= v.width * v.height;
      }
    }
    return s;
  }
  /** Scoped save/translate/rotate/scale/alpha/blend → fn → restore. */
  function xf(ctx, o, fn) {
    const sx = (o.sx == null ? 1 : o.sx) * (o.scale == null ? 1 : o.scale),
      sy = (o.sy == null ? 1 : o.sy) * (o.scale == null ? 1 : o.scale);
    if (sx === 0 || sy === 0 || o.alpha === 0) return;
    ctx.save();
    if (o.x || o.y) ctx.translate(o.x || 0, o.y || 0);
    if (o.rot) ctx.rotate(o.rot);
    if (o.skewX || o.skewY) ctx.transform(1, Math.tan(o.skewY || 0), Math.tan(o.skewX || 0), 1, 0, 0);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
    if (o.ox || o.oy) ctx.translate(-(o.ox || 0), -(o.oy || 0));
    if (o.alpha != null) ctx.globalAlpha *= clamp(o.alpha);
    if (o.blend) ctx.globalCompositeOperation = o.blend;
    fn(ctx);
    ctx.restore();
  }
  /**
   * Canvas shadows ignore the transform; this keeps them resolution-independent — and the size of the world they are
   * cast in: ctx.__zoom is the camera's zoom while it paints the world (modules/camera.js; unset without a camera).
   */
  function shadow(ctx, color, blur = 0, dx = 0, dy = 0) {
    const s = (ctx.__scale || state.scale) * (ctx.__zoom || 1);
    ctx.shadowColor = color;
    ctx.shadowBlur = blur * s;
    ctx.shadowOffsetX = dx * s;
    ctx.shadowOffsetY = dy * s;
  }
  const noShadow = ctx => {
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  };
  const hasFilter = () => typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;
  /** Resolution-independent blur filter (no-op where ctx.filter is missing); under the camera's zoom like shadow(). */
  function setBlur(ctx, px) {
    if ('filter' in ctx) ctx.filter = px > 0.2 ? `blur(${(px * (ctx.__scale || state.scale) * (ctx.__zoom || 1)).toFixed(2)}px)` : 'none';
  }

  // ══════════════════════════ 5. splines, blobs, shapes ═════════════════════
  /** Catmull-Rom spline through pts, emitted as béziers on the current path. */
  function smoothPath(ctx, pts, closed = false, tension = 0.5, start = true) {
    const n = pts.length;
    if (n < 2) return;
    if (start) ctx.moveTo(pts[0][0], pts[0][1]);
    if (n === 2) {
      ctx.lineTo(pts[1][0], pts[1][1]);
      return;
    }
    const P = i => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]),
      k = tension / 3,
      last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const p0 = P(i - 1),
        p1 = P(i),
        p2 = P(i + 1),
        p3 = P(i + 2);
      ctx.bezierCurveTo(
        p1[0] + (p2[0] - p0[0]) * k,
        p1[1] + (p2[1] - p0[1]) * k,
        p2[0] - (p3[0] - p1[0]) * k,
        p2[1] - (p3[1] - p1[1]) * k,
        p2[0],
        p2[1],
      );
    }
    if (closed) ctx.closePath();
  }
  const cr = (a, b, c, d, t) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  /** Dense polyline along the spline (≈ `step` px apart) for arc-length work. */
  function sampleSpline(pts, closed = false, step = 8) {
    const n = pts.length,
      out = [];
    if (n < 2) return pts.slice();
    const P = i => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]),
      last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const p0 = P(i - 1),
        p1 = P(i),
        p2 = P(i + 1),
        p3 = P(i + 2);
      const m = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
      for (let j = 0; j < m; j++) {
        const t = j / m;
        out.push([cr(p0[0], p1[0], p2[0], p3[0], t), cr(p0[1], p1[1], p2[1], p3[1], t)]);
      }
    }
    out.push(closed ? out[0].slice() : pts[n - 1].slice());
    return out;
  }
  function polyLengths(d) {
    const L = [0];
    for (let i = 1; i < d.length; i++) L.push(L[i - 1] + Math.hypot(d[i][0] - d[i - 1][0], d[i][1] - d[i - 1][1]));
    return L;
  }
  /** Point + tangent angle at normalised arc length u. Returns [x, y, angle]. */
  function polyAt(d, u, L) {
    L = L || polyLengths(d);
    const total = L[L.length - 1],
      target = clamp(u) * total;
    let i = 1;
    while (i < d.length - 1 && L[i] < target) i++;
    const seg = L[i] - L[i - 1] || 1,
      k = (target - L[i - 1]) / seg,
      a = d[i - 1],
      b = d[i];
    return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), Math.atan2(b[1] - a[1], b[0] - a[0])];
  }
  /** Sub-polyline between normalised arc lengths a..b (draw-on strokes). */
  function trimPoly(d, a, b) {
    const L = polyLengths(d),
      total = L[L.length - 1],
      A = clamp(a) * total,
      B = clamp(b) * total,
      out = [];
    if (B <= A) return out;
    out.push(polyAt(d, a, L).slice(0, 2));
    for (let i = 1; i < d.length - 1; i++) if (L[i] > A && L[i] < B) out.push(d[i]);
    out.push(polyAt(d, b, L).slice(0, 2));
    return out;
  }
  const spline = { path: smoothPath, sample: sampleSpline, at: polyAt, trim: trimPoly, lengths: polyLengths };

  /** Points of an organic blob whose outline breathes with t. */
  function blobPts(cx, cy, r, o = {}) {
    const n = o.points || 12,
      wobble = o.wobble == null ? 0.16 : o.wobble,
      t = o.t || 0,
      sp = o.speed == null ? 0.5 : o.speed,
      seed = o.seed || 1;
    const sx = o.sx || 1,
      sy = o.sy || 1,
      rot = o.rot || 0,
      pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU,
        k = 1 + wobble * (noise3(Math.cos(a) * 1.3 + 9, Math.sin(a) * 1.3 + 4, t * sp, seed) * 2 - 1);
      pts.push([cx + Math.cos(a + rot) * r * k * sx, cy + Math.sin(a + rot) * r * k * sy]);
    }
    return pts;
  }
  function blob(ctx, cx, cy, r, o) {
    ctx.beginPath();
    smoothPath(ctx, blobPts(cx, cy, r, o), true);
  }

  // Shape library. `pts.*` return point lists (styles need raw outlines to
  // deform — watercolour bleeds, torn paper, wobble); `shapes.*` trace paths.
  const rotPt = (x, y, a, ox, oy) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    return [ox + x * c - y * s, oy + x * s + y * c];
  };
  const OPEN = new Set(['wave', 'arc', 'spiral', 'check', 'line']);
  const pts = {
    circle: (x, y, r, n = 40) => pts.ellipse(x, y, r, r, n),
    ellipse(x, y, rx, ry, n = 40, rot = 0) {
      const o = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        o.push(rotPt(Math.cos(a) * rx, Math.sin(a) * ry, rot, x, y));
      }
      return o;
    },
    rect: (x, y, w, h) => [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
    roundRect(x, y, w, h, r = 20, seg = 6) {
      r = Math.min(r, w / 2, h / 2);
      const o = [],
        cs = [
          [x + w - r, y + r, -PI / 2],
          [x + w - r, y + h - r, 0],
          [x + r, y + h - r, PI / 2],
          [x + r, y + r, PI],
        ];
      for (const [cx, cy, a0] of cs)
        for (let i = 0; i <= seg; i++) {
          const a = a0 + (i / seg) * (PI / 2);
          o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
        }
      return o;
    },
    poly(x, y, r, n = 6, rot = -PI / 2) {
      const o = [];
      for (let i = 0; i < n; i++) {
        const a = rot + (i / n) * TAU;
        o.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
      }
      return o;
    },
    star(x, y, R, r, n = 5, rot = -PI / 2) {
      const o = [];
      for (let i = 0; i < n * 2; i++) {
        const a = rot + (i / (n * 2)) * TAU,
          q = i % 2 ? r : R;
        o.push([x + Math.cos(a) * q, y + Math.sin(a) * q]);
      }
      return o;
    },
    burst: (x, y, R, r, n = 12, rot = 0) => pts.star(x, y, R, r, n, rot),
    heart(x, y, s, n = 48) {
      const o = [];
      for (let i = 0; i < n; i++) {
        const t = (i / n) * TAU;
        o.push([
          x + (s / 16) * 16 * Math.pow(Math.sin(t), 3),
          y - (s / 16) * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
        ]);
      }
      return o;
    },
    /** Teardrop, tip up. r = belly radius, stretch = height factor. */
    drop(x, y, r, stretch = 1.35, n = 44, sharp = 1.5) {
      const o = [];
      for (let i = 0; i < n; i++) {
        const t = (i / n) * TAU;
        o.push([x + r * 1.3 * Math.sin(t) * Math.pow(Math.sin(t / 2), sharp), y - Math.cos(t) * r * stretch]);
      }
      return o;
    },
    /** Leaf from its stem (x,y) along rot. */
    leaf(x, y, len, wid, rot = -PI / 2, n = 14) {
      const top = [],
        bot = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n,
          hw = wid * 0.5 * Math.pow(Math.sin(PI * u), 0.85) * (1.1 - 0.35 * u);
        top.push(rotPt(u * len, -hw, rot, x, y));
        bot.push(rotPt(u * len, hw, rot, x, y));
      }
      return top.concat(bot.reverse().slice(1, -1));
    },
    cloud(x, y, w, h, seed = 1, n = 56) {
      const o = [],
        bumps = 5 + (seed % 3);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU,
          up = Math.sin(a) < 0,
          k = up ? 1 + 0.2 * Math.abs(Math.sin(a * bumps * 0.5 + seed)) : 1;
        o.push([x + Math.cos(a) * (w / 2) * k, Math.min(y + Math.sin(a) * (h / 2) * k, y + h * 0.3)]);
      }
      return o;
    },
    arrow(x0, y0, x1, y1, head = 46, shaft = 16) {
      const a = Math.atan2(y1 - y0, x1 - x0),
        L = Math.hypot(x1 - x0, y1 - y0),
        b = Math.max(0, L - head);
      return [
        [0, -shaft / 2],
        [b, -shaft / 2],
        [b, -head * 0.55],
        [L, 0],
        [b, head * 0.55],
        [b, shaft / 2],
        [0, shaft / 2],
      ].map(p => rotPt(p[0], p[1], a, x0, y0));
    },
    wave(x0, y, x1, amp = 30, len = 160, phase = 0, n = 48) {
      const o = [];
      for (let i = 0; i <= n; i++) {
        const x = lerp(x0, x1, i / n);
        o.push([x, y + Math.sin(((x - x0) / len) * TAU + phase) * amp]);
      }
      return o;
    },
    capsule(x0, y0, x1, y1, r, seg = 10) {
      const a = Math.atan2(y1 - y0, x1 - x0),
        o = [];
      for (let i = 0; i <= seg; i++) {
        const t = a - PI / 2 + (i / seg) * PI;
        o.push([x1 + Math.cos(t) * r, y1 + Math.sin(t) * r]);
      }
      for (let i = 0; i <= seg; i++) {
        const t = a + PI / 2 + (i / seg) * PI;
        o.push([x0 + Math.cos(t) * r, y0 + Math.sin(t) * r]);
      }
      return o;
    },
    arc(x, y, r, a0, a1, n = 32) {
      const o = [];
      for (let i = 0; i <= n; i++) {
        const a = lerp(a0, a1, i / n);
        o.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
      }
      return o;
    },
    pie: (x, y, r, a0, a1, n = 32) => [[x, y]].concat(pts.arc(x, y, r, a0, a1, n)),
    squircle(x, y, r, p = 4, n = 48) {
      const o = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU,
          c = Math.cos(a),
          s = Math.sin(a);
        o.push([x + r * Math.sign(c) * Math.pow(Math.abs(c), 2 / p), y + r * Math.sign(s) * Math.pow(Math.abs(s), 2 / p)]);
      }
      return o;
    },
    cross(x, y, s, th) {
      th = th || s * 0.34;
      const a = s / 2,
        b = th / 2;
      return [
        [-b, -a],
        [b, -a],
        [b, -b],
        [a, -b],
        [a, b],
        [b, b],
        [b, a],
        [-b, a],
        [-b, b],
        [-a, b],
        [-a, -b],
        [-b, -b],
      ].map(p => [x + p[0], y + p[1]]);
    },
    /** Speech bubble centred on (x,y) with a tail toward (tx,ty). */
    bubble(x, y, w, h, r, tx, ty) {
      const o = pts.roundRect(x - w / 2, y - h / 2, w, h, r, 5),
        bx = clamp(tx, x - w / 2 + r + 26, x + w / 2 - r - 26),
        i = 14;
      o.splice(i, 0, [bx + 24, y + h / 2], [tx, ty], [bx - 24, y + h / 2]);
      return o;
    },
    bolt: (x, y, s) =>
      [
        [0.12, -1],
        [-0.5, 0.1],
        [-0.05, 0.1],
        [-0.22, 1],
        [0.5, -0.2],
        [0.06, -0.2],
        [0.42, -1],
      ].map(p => [x + p[0] * s, y + p[1] * s]),
    moon(x, y, r, phase = 0.55, n = 28) {
      const o = [];
      for (let i = 0; i <= n; i++) {
        const a = -PI / 2 + (i / n) * PI;
        o.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
      }
      for (let i = n; i >= 0; i--) {
        const a = -PI / 2 + (i / n) * PI;
        o.push([x + Math.cos(a) * r * (1 - phase * 1.6), y + Math.sin(a) * r]);
      }
      return o;
    },
    sparkle(x, y, r, pinch = 6, n = 48) {
      const o = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU,
          q = r * (0.16 + 0.84 * Math.pow(Math.abs(Math.cos(a * 2)), pinch));
        o.push([x + Math.cos(a) * q, y + Math.sin(a) * q]);
      }
      return o;
    },
    flower(x, y, r, petals = 6, n = 72, rot = 0) {
      const o = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU,
          q = r * (0.5 + 0.5 * Math.abs(Math.cos((a * petals) / 2)));
        o.push([x + Math.cos(a + rot) * q, y + Math.sin(a + rot) * q]);
      }
      return o;
    },
    /** Rolling terrain polygon from x0..x1, ridge near yTop, closed at yBottom. */
    hill(x0, x1, yTop, amp, yBottom, seed = 1, n = 28) {
      const o = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        o.push([lerp(x0, x1, u), yTop + (fbm2(u * 2.2 + seed * 3.1, seed * 1.7, { octaves: 3, seed }) - 0.5) * 2 * amp]);
      }
      o.push([x1, yBottom], [x0, yBottom]);
      return o;
    },
    spiral(x, y, r0, r1, turns = 3, n = 90) {
      const o = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n,
          a = u * turns * TAU,
          r = lerp(r0, r1, u);
        o.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
      }
      return o;
    },
    check: (x, y, s) => [
      [x - s * 0.5, y],
      [x - s * 0.12, y + s * 0.38],
      [x + s * 0.55, y - s * 0.42],
    ],
    gear(x, y, R, r, teeth = 10) {
      const o = [];
      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * TAU,
          d = TAU / teeth;
        [
          [a, r],
          [a + d * 0.15, R],
          [a + d * 0.5, R],
          [a + d * 0.65, r],
        ].forEach(([t, q]) => o.push([x + Math.cos(t) * q, y + Math.sin(t) * q]));
      }
      return o;
    },
    line: (x0, y0, x1, y1) => [
      [x0, y0],
      [x1, y1],
    ],
    blob: blobPts,
  };
  /** Trace a point list as a path (straight or spline-smoothed). */
  function trace(ctx, p, closed = true, smoothed = false) {
    ctx.beginPath();
    if (!p.length) return;
    if (smoothed) return smoothPath(ctx, p, closed);
    ctx.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
    if (closed) ctx.closePath();
  }
  const shapes = { pts, trace };
  Object.keys(pts).forEach(k => {
    shapes[k] = (ctx, ...a) => trace(ctx, pts[k](...a), !OPEN.has(k), k === 'blob' || k === 'cloud');
  });
  // Native curves where the canvas can do better than a polygon.
  shapes.circle = (ctx, x, y, r) => {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0, r), 0, TAU);
  };
  shapes.ellipse = (ctx, x, y, rx, ry, rot = 0) => {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, TAU);
  };
  shapes.arc = (ctx, x, y, r, a0, a1) => {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0, r), a0, a1);
  };
  shapes.ring = (ctx, x, y, R, r) => {
    ctx.beginPath();
    ctx.arc(x, y, R, 0, TAU);
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, TAU, true);
  };
  shapes.roundRect = (ctx, x, y, w, h, r = 20) => {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  /** Bounding box of a point list → [x, y, w, h]. */
  function bbox(p) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const q of p) {
      if (q[0] < x0) x0 = q[0];
      if (q[0] > x1) x1 = q[0];
      if (q[1] < y0) y0 = q[1];
      if (q[1] > y1) y1 = q[1];
    }
    return [x0, y0, x1 - x0, y1 - y0];
  }
  /** Stable hash of a point list — used as a sprite-cache key. */
  function ptsKey(p) {
    let h = 2166136261 ^ p.length;
    for (let i = 0; i < p.length; i++) {
      h = Math.imul(h ^ Math.round(p[i][0] * 4), 16777619);
      h = Math.imul(h ^ Math.round(p[i][1] * 4), 16777619);
    }
    return (h >>> 0).toString(36);
  }

  // ══════════════════════════ 6. typography ═════════════════════════════════
  const fonts = { display: 'sans-serif', body: 'sans-serif' }; // real stacks are set at boot
  const RTL_RE = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;
  const fontStack = n => `"${n}", system-ui, -apple-system, "Segoe UI", sans-serif`;
  const fontOf = (o, size) => `${o.italic ? 'italic ' : ''}${o.weight || 700} ${(+size).toFixed(2)}px ${fonts[o.font] || o.font || fonts.display}`;
  const mcache = new Map(),
    lcache = new Map();
  function measure(ctx, str, font) {
    const k = font + '\u0001' + str;
    let w = mcache.get(k);
    if (w === undefined) {
      ctx.font = font;
      w = ctx.measureText(str).width;
      mcache.set(k, w);
    }
    return w;
  }
  /**
   * Break word widths into lines. Greedy pass finds the minimum line count,
   * then a small DP re-distributes words so every line is as even as possible
   * (no orphan last word). Returns [[startWord, endWord), …].
   */
  function breakLines(wd, space, maxW, balance) {
    const n = wd.length;
    if (!n) return [];
    const greedy = [];
    let a = 0,
      cur = 0;
    for (let i = 0; i < n; i++) {
      if (i > a && cur + space + wd[i] > maxW) {
        greedy.push([a, i]);
        a = i;
        cur = wd[i];
      } else cur += (i > a ? space : 0) + wd[i];
    }
    greedy.push([a, n]);
    const k = greedy.length;
    if (!balance || k === 1 || n > 60) return greedy;
    const pre = [0];
    for (let i = 0; i < n; i++) pre.push(pre[i] + wd[i]);
    const width = (i, j) => pre[j] - pre[i] + (j - i - 1) * space,
      target = width(0, n) / k;
    const best = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(Infinity)),
      from = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(0));
    best[0][0] = 0;
    for (let l = 1; l <= k; l++)
      for (let j = l; j <= n; j++)
        for (let i = l - 1; i < j; i++) {
          const w = width(i, j);
          if (w > maxW && j - i > 1) continue;
          const c = best[l - 1][i] + (w - target) * (w - target);
          if (c < best[l][j]) {
            best[l][j] = c;
            from[l][j] = i;
          }
        }
    if (!isFinite(best[k][n])) return greedy;
    const out = [];
    for (let l = k, j = n; l > 0; l--) {
      const i = from[l][j];
      out.unshift([i, j]);
      j = i;
    }
    return out;
  }
  /**
   * Lay text out once and cache it: auto-fit to maxWidth/maxLines, balanced
   * lines, *emphasis* markers, right-to-left aware. Positions are relative to
   * the block centre (baseline 'middle').
   */
  function layoutText(ctx, text, o = {}) {
    const key = [
      text,
      o.font,
      o.weight,
      o.size,
      o.maxWidth,
      o.maxLines,
      o.lineHeight,
      o.align,
      o.minSize,
      o.tracking,
      o.balance,
      o.emPad,
      o.gap,
      o.dir,
      o.italic,
      fonts.display, // 'display' / 'body' name a role: a living-styles video gives each world its own fonts
      fonts.body,
    ].join('|');
    let L = lcache.get(key);
    if (L) return L;
    const maxW = o.maxWidth || 900,
      maxLines = o.maxLines || 4,
      lh = o.lineHeight || 1.1,
      align = o.align || 'center',
      track = o.tracking || 0;
    const rtl = o.dir ? o.dir === 'rtl' : RTL_RE.test(text);
    let emOn = false;
    const paras = String(text)
      .split('\n')
      .map(p =>
        p
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map(tok => {
            let s = tok,
              em = emOn;
            if (s[0] === '*') {
              em = emOn = true;
              s = s.slice(1);
            }
            const m = s.match(/^(.*?)\*([^\w*]*)$/);
            if (m) {
              s = m[1] + m[2];
              emOn = false;
            }
            return { text: s, em };
          }),
      );
    let size = o.size || 96,
      lines,
      space,
      font;
    const minSize = o.minSize || size * 0.5;
    for (;;) {
      font = fontOf(o, size);
      space = measure(ctx, ' ', font) + track * size + (o.gap || 0) * size; // o.gap (× the size): more air between words (outlined type)
      lines = [];
      let over = false;
      for (const para of paras) {
        // o.emPad (× the size): room on each side of an *emphasised* word — the chip a style paints behind it is part of
        // the word's slot, so it never touches the word beside it; the word's own width is kept as `tw`
        const tw = para.map(w => measure(ctx, w.text, font) + track * size * w.text.length),
          wd = o.emPad ? tw.map((v, j) => (para[j].em ? v + 2 * o.emPad * size : v)) : tw;
        if (wd.some(w => w > maxW)) over = true;
        for (const [a, b] of breakLines(wd, space, maxW, o.balance !== false))
          lines.push({ words: para.slice(a, b).map((w, j) => (o.emPad && w.em ? { text: w.text, em: w.em, w: wd[a + j], tw: tw[a + j] } : { text: w.text, em: w.em, w: wd[a + j] })) });
      }
      if ((!over && lines.length <= maxLines) || size <= minSize) break;
      size = Math.max(minSize, size * 0.94);
    }
    let idx = 0,
      width = 0;
    const n = lines.length;
    lines.forEach((ln, li) => {
      ln.w = ln.words.reduce((s, w) => s + w.w, 0) + space * (ln.words.length - 1);
      width = Math.max(width, ln.w);
      const y = (li - (n - 1) / 2) * size * lh;
      let x = align === 'center' ? -ln.w / 2 : align === 'right' ? -ln.w : 0;
      if (rtl) {
        let xr = x + ln.w;
        for (const w of ln.words) {
          xr -= w.w;
          w.x = xr;
          xr -= space;
          w.y = y;
          w.i = idx++;
        }
      } else
        for (const w of ln.words) {
          w.x = x;
          x += w.w + space;
          w.y = y;
          w.i = idx++;
        }
    });
    L = { size, font, lines, width, height: n * size * lh, count: idx, space, rtl };
    if (lcache.size > 600) lcache.clear();
    lcache.set(key, L);
    return L;
  }
  /** Default word painter: shadow → halo → stroke → fill. */
  function paintWord(ctx, str, x, y, st) {
    if (st.shadow) {
      const s = st.shadow;
      if (s.blur) {
        ctx.save();
        shadow(ctx, s.color, s.blur, s.dx || 0, s.dy || 0);
        ctx.fillStyle = s.color;
        ctx.fillText(str, x, y);
        ctx.restore();
      } else {
        ctx.fillStyle = s.color;
        ctx.fillText(str, x + (s.dx || 0), y + (s.dy || 0));
        if (st.stroke) {
          ctx.lineJoin = 'round';
          ctx.lineWidth = st.stroke.width;
          ctx.strokeStyle = s.color;
          ctx.strokeText(str, x + (s.dx || 0), y + (s.dy || 0));
        }
      }
    }
    if (st.halo) {
      ctx.save();
      shadow(ctx, st.halo.color, st.halo.blur || 24, 0, 0);
      ctx.globalAlpha *= st.halo.alpha == null ? 1 : st.halo.alpha;
      ctx.fillStyle = st.halo.color;
      for (let i = 0; i < (st.halo.passes || 2); i++) ctx.fillText(str, x, y);
      ctx.restore();
    }
    if (st.stroke) {
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = st.stroke.width;
      ctx.strokeStyle = st.stroke.color;
      ctx.strokeText(str, x, y);
    }
    ctx.fillStyle = st.color;
    ctx.fillText(str, x, y);
  }
  /**
   * Word-by-word animated title. Effects: pop | slide | blur | fade.
   *   o.at, o.stagger, o.dur     timing (seconds, scene-local) — or o.times[i]
   *   o.enter 'none'             no entrance: every word is complete from the first instant (a scene's title gets this
   *                              from `title: { text, at: 0 }` — see titleOf)
   *   o.out, o.outDur            optional exit
   *   o.color/accent, stroke, halo, shadow, or a style `paint(ctx, word, t)`
   */
  function drawTitle(ctx, text, t, o = {}) {
    if (!text) return null;
    const L = layoutText(ctx, text, o),
      size = L.size;
    const at = o.at == null ? 0.4 : o.at,
      stagger = o.stagger == null ? 0.09 : o.stagger,
      dur = o.dur || 0.55,
      fx = o.effect || 'pop',
      here = o.enter === 'none';
    if (t < at && !o.times && !here) return L;
    ctx.save();
    ctx.translate(o.x == null ? W / 2 : o.x, o.y == null ? aspect.y(330) : o.y);
    if (o.rot) ctx.rotate(o.rot);
    ctx.font = L.font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.direction = 'ltr';
    for (const ln of L.lines)
      for (const w of ln.words) {
        const t0 = o.times ? o.times[w.i] : at + w.i * stagger,
          k = here ? 1 : clamp((t - t0) / dur);
        if (k <= 0) continue;
        const ko = o.out == null ? 0 : clamp((t - o.out - w.i * 0.03) / (o.outDur || 0.4));
        if (ko >= 1) continue;
        let alpha = 1,
          dx = 0,
          dy = 0,
          sc = 1,
          rot = 0,
          blur = 0;
        const eo = ease.outCubic(k);
        if (fx === 'pop') {
          sc = ease.springy(k);
          alpha = prog(k, 0, 0.2);
          rot = (1 - eo) * (w.i % 2 ? 0.14 : -0.14);
        } else if (fx === 'slide') {
          dy = (1 - ease.outQuart(k)) * size * 0.75;
          alpha = prog(k, 0, 0.5);
        } else if (fx === 'blur') {
          blur = (1 - eo) * size * 0.26;
          alpha = smooth(k);
          sc = lerp(1.14, 1, eo);
        } else alpha = smooth(k);
        if (ko > 0) {
          alpha *= 1 - ko;
          dy -= ease.inCubic(ko) * size * 0.3;
        }
        if (alpha <= 0.003 || sc <= 0.001) continue;
        ctx.save();
        ctx.translate(w.x + w.w / 2 + dx, w.y + dy);
        if (rot) ctx.rotate(rot);
        if (sc !== 1) ctx.scale(sc, sc);
        ctx.globalAlpha *= alpha;
        if (blur > 0.3) {
          // A filtered draw is composited through a layer the size of the clip — the whole frame unless told
          // otherwise. Clipping to the word plus generous room for the blur gives the same pixels at a fraction of the cost.
          const pad = size * 1.5 + blur * 3;
          ctx.beginPath();
          ctx.rect(-w.w / 2 - pad, -pad, w.w + 2 * pad, 2 * pad);
          ctx.clip();
          setBlur(ctx, blur);
        }
        const color = w.em ? o.accent || o.color || '#111' : o.color || '#111',
          tw = w.tw || w.w; // the word's own width: its slot is wider by the emphasis padding (o.emPad)
        if (o.paint) o.paint(ctx, { text: w.text, x: -tw / 2, y: 0, w: tw, size, em: w.em, i: w.i, k, color }, t);
        else paintWord(ctx, w.text, -tw / 2, 0, { color, stroke: o.stroke, halo: o.halo, shadow: o.shadow });
        ctx.restore();
      }
    ctx.restore();
    return L;
  }

  /** Normalise any common word-timestamp shape to {w, t0, t1}. */
  function normWords(list) {
    return (list || [])
      .map(x =>
        Array.isArray(x)
          ? { w: String(x[0]), t0: +x[1], t1: +x[2] }
          : {
              w: String(x.w != null ? x.w : x.word != null ? x.word : x.text),
              t0: +(x.t0 != null ? x.t0 : x.start),
              t1: +(x.t1 != null ? x.t1 : x.end),
            },
      )
      .filter(x => x.w && isFinite(x.t0) && isFinite(x.t1))
      .sort((a, b) => a.t0 - b.t0);
  }
  /**
   * Estimate word timings from phrases [[t0, t1, 'text'], …] — a stand-in
   * until a real aligner's word list (Whisper, ElevenLabs, …) is dropped in.
   */
  function cues(list) {
    const out = [],
      stop = /[.,!?;:…—]$/;
    for (const [a, b, text] of list) {
      const ws = String(text).trim().split(/\s+/),
        wt = ws.map(w => Math.max(2, w.replace(/[^\p{L}\p{N}]/gu, '').length) + (stop.test(w) ? 2.5 : 0));
      const sum = wt.reduce((s, v) => s + v, 0);
      let t = a;
      ws.forEach((w, i) => {
        const d = ((b - a) * wt[i]) / sum,
          pause = stop.test(w) ? (d * 2.5) / wt[i] : 0;
        out.push({ w, t0: +t.toFixed(3), t1: +(t + d - pause).toFixed(3) });
        t += d;
      });
    }
    return out;
  }
  // ── the caption phraser: where a run of spoken words may break into chips ──
  // A chip never splits a number ("four | hundred litres"), a name ("Saint | Peter"), a word from the noun its article,
  // possessive or short preposition leads into ("the | globe", "of | water") — and it prefers to break where the voice
  // pauses and before a function word ("… | and it rests"). Every chip keeps to its limits (words, letters: its width);
  // only a number phrase or a name that cannot be said inside them may run over, and as little as it must.
  const PH_NUM = new Set('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion trillion dozen half quarter'.split(' ')),
    PH_SCALE = new Set('hundred thousand million billion trillion dozen'.split(' ')),
    PH_DET = new Set('a an the this these those my your his her its our their every each no some any another such several many few next last'.split(' ')),
    PH_PREP = new Set('of in on at to by for from with into onto over under near through around about than like as per via across along inside past'.split(' ')),
    PH_PRON = new Set('i we you they he she it there'.split(' ')),
    PH_LEAD = new Set('and but or so nor yet because when where while which who whom whose that if then than as though although until unless since after before'.split(' ')),
    // what follows a number and still belongs to it: a unit, or the noun counted (a content word)
    PH_UNIT = /^(%|percent|per|degrees?|°\w*|[a-z]*metres?|[a-z]*meters?|[a-z]*litres?|[a-z]*liters?|[a-z]*grams?|kilos?|tons?|tonnes?|miles?|feet|foot|inches?|years?|days?|hours?|minutes?|seconds?|times|x|km|cm|mm|kg|mph|kmh)$/;
  const phKey = w =>
    String(w)
      .replace(/\*/g, '')
      .replace(/^[\s"'“‘(]+/, '')
      .replace(/[\s"'”’),.;:!?…—–]+$/, '');
  // a number word's part in a compound: u (one … nine), t (ten … nineteen), x (twenty … ninety), s (hundred, thousand …),
  // f (half, quarter), d (digits, 3.5, 12,000, 40%), or '' for a word that is not a number
  const phKind = k => {
    const l = k.toLowerCase();
    if (/^[$€£]?\d[\d,.]*(%|[a-z]{0,3})?$/i.test(k)) return 'd';
    if (/^(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)-\w+$/.test(l)) return 'x';
    if (!PH_NUM.has(l)) return '';
    return PH_SCALE.has(l) ? 's' : l === 'half' || l === 'quarter' ? 'f' : /teen$|^(ten|eleven|twelve)$/.test(l) ? 't' : /ty$/.test(l) ? 'x' : l === 'zero' ? 'u' : 'u';
  };
  const phNum = k => !!phKind(k);
  // two number words that are one number: twenty nine · four hundred · hundred twenty · 3 million — never "one two"
  const phJoin = (a, b) => {
    const p = phKind(a),
      q = phKind(b);
    return (p === 'x' && q === 'u') || (q === 's' && 'utxds'.includes(p)) || (p === 's' && 'utxs'.includes(q)) || (q === 'f' && p === 'u');
  };
  const phCap = k => /^[A-Z][\p{L}’'-]*$/u.test(k) && k !== 'I';
  /**
   * The cost of a break between word i and word i + 1 of `keys` (the words without stars or edge punctuation; `first`
   * marks a word that opens a sentence): 100 inside a number ("four | hundred", "a | half"), 60–80 at its "and" ("nine |
   * and a half": where a number too long for one caption may break), 50 between a
   * number and its unit or the noun it counts, or inside a name; 30 after a preposition or an article that leads into a
   * number or a name, 12 after an article or a possessive, 9 after a short preposition or a conjunction, 6 / 3 one / two content
   * words into a phrase an article or a preposition opened, 4 before an object pronoun, 3 after a subject pronoun, 2
   * between two content words, 0 before a word that leads a phrase (and, but, so, which, a preposition, an article…).
   * The pause between the two words takes up to 4 off.
   */
  function breakCost(keys, first, i, gap) {
    const a = keys[i],
      b = keys[i + 1],
      al = a.toLowerCase(),
      bl = b.toLowerCase(),
      c = keys[i + 2] != null ? keys[i + 2].toLowerCase() : '';
    let cost;
    if (phJoin(a, b)) cost = 100; // four | hundred · twenty | nine · a hundred | thousand
    else if (phNum(a) && bl === 'and' && (phNum(c) || c === 'a')) cost = 60; // nine | and a half · hundred | and twenty
    else if (al === 'and' && i > 0 && phNum(keys[i - 1]) && (phNum(b) || (bl === 'a' && keys[i + 2] && phNum(keys[i + 2])))) cost = 80; // nine and | a half
    else if ((al === 'a' || al === 'an' || al === 'minus' || al === 'plus' || al === 'negative') && phNum(b)) cost = 100; // a | hundred · and a | half · minus | forty
    else if (phNum(a) && !phNum(b) && !phCap(b) && !PH_LEAD.has(bl) && !PH_PREP.has(bl) && !PH_DET.has(bl) && !PH_PRON.has(bl) && (PH_UNIT.test(bl) || PH_SCALE.has(al) || /^\d/.test(a) || bl.length > 2)) cost = 50; // four hundred | litres · ten | metres
    else if (phCap(a) && phCap(b) && !first[i + 1]) cost = 50; // a name: Saint | Peter · New | York
    else if ((PH_PREP.has(al) || PH_DET.has(al)) && (phNum(b) || phCap(b))) cost = 30; // in | New York · to | four hundred · the | Pacific
    else if (/[’']s$/i.test(a) || PH_DET.has(al)) cost = 12; // the | globe · Sun’s | glare
    else if (PH_PREP.has(al) || PH_LEAD.has(al)) cost = 9; // of | water · and | stand
    else if (PH_PRON.has(al)) cost = 3; // it | shines
    else if (PH_PRON.has(bl) && !first[i + 1]) cost = 4; // an object pronoun stays with its verb: stand | it
    else if (PH_LEAD.has(bl) || PH_PREP.has(bl) || PH_DET.has(bl)) cost = 0; // … | and it rests
    else {
      // two content words: still inside the phrase an article or a preposition opened a word or two before
      const opens = k => k >= 0 && !first[k + 1] && (PH_DET.has(keys[k].toLowerCase()) || PH_PREP.has(keys[k].toLowerCase()));
      cost = opens(i - 1) ? 6 : opens(i - 2) ? 3 : 2; // in ancient | tombs · of hollow dead | cells
    }
    return cost - Math.min(4, Math.max(0, gap - 0.08) * 12);
  }
  /**
   * Split `items` (each { w, t0, t1 }; `hard(i)` true where a phrase must end after item i) into chips: → arrays of
   * indices. Each run between hard breaks is cut by dynamic programming: a chip costs 3 (fewer chips read calmer), a
   * one-word chip in a longer run 5 more, a break its breakCost, and a chip over the limits (`maxWords` words or
   * `maxChars` letters) is allowed only up to `overWords` (2) more words and `over` (1.6) × the letters, at 15 + 1 a
   * letter over (+ 3 a word) — so it is taken only to keep a number or a name whole.
   */
  function phrase(items, o) {
    const maxWords = o.maxWords,
      maxChars = o.maxChars,
      keys = items.map(it => phKey(it.w)),
      first = items.map((it, i) => i === 0 || /[.!?…]["'”’)*]*$/.test(String(items[i - 1].w))),
      out = [];
    let s = 0;
    for (let i = 0; i < items.length; i++) {
      if (i < items.length - 1 && !o.hard(i)) continue;
      const n = i - s + 1,
        len = Array.from({ length: n }, (_, k) => (o.len ? o.len(s + k) : String(items[s + k].w).length)),
        best = new Array(n + 1).fill(Infinity),
        from = new Array(n + 1).fill(-1);
      best[0] = 0;
      for (let e = 1; e <= n; e++)
        for (let b = e - 1; b >= 0; b--) {
          const words = e - b;
          let chars = words - 1;
          for (let k = b; k < e; k++) chars += len[k];
          if (words > maxWords + (o.overWords == null ? 2 : o.overWords) || chars > maxChars * (o.over || 1.6)) break;
          if (best[b] === Infinity) continue;
          let c = best[b] + 3;
          if (words > maxWords || chars > maxChars) c += 15 + Math.max(0, chars - maxChars) + 3 * Math.max(0, words - maxWords);
          if (words === 1 && n > 2) c += 5;
          if (b > 0) c += breakCost(keys, first, s + b - 1, items[s + b].t0 - items[s + b - 1].t1);
          if (c < best[e] - 1e-9) {
            best[e] = c;
            from[e] = b;
          }
        }
      const cuts = [];
      for (let e = n; e > 0; e = from[e]) cuts.unshift([from[e], e]);
      for (const [b, e] of cuts) out.push(Array.from({ length: e - b }, (_, k) => s + b + k));
      s = i + 1;
    }
    return out;
  }
  const chunkCache = new WeakMap();
  function chunkWords(words, o) {
    let c = chunkCache.get(words);
    if (c) return c;
    const maxWords = o.maxWords || 4,
      maxChars = o.maxChars || 22,
      stop = w => /[.!?…:;,—]$/.test(w.w);
    c = phrase(words, { maxWords, maxChars, hard: i => stop(words[i]) || words[i + 1].t0 - words[i].t1 > 0.5 }).map(ix => {
      const ws = ix.map(i => words[i]);
      const chars = ws.reduce((s, w) => s + w.w.length + 1, 0);
      // over: kept whole past the limits (a number with its unit, a name) — it shrinks onto one line, never climbs into the picture
      return { words: ws, chars, over: chars - 1 > maxChars || ws.length > maxWords, t0: ws[0].t0, t1: ws[ws.length - 1].t1, stop: stop(ws[ws.length - 1]) };
    });
    c.forEach((k, n) => {
      k.text = k.words.map(w => w.w.replace(/\*/g, '')).join(' ');
      // a chip shows a moment (0.1 s) before its first word — but never while the last word of the chip before it is still being said
      k.on = n ? Math.min(k.t0, Math.max(k.t0 - 0.1, c[n - 1].t1)) : k.t0 - 0.1;
    });
    chunkCache.set(words, c);
    return c;
  }
  // ── caption colours: every word on screen reads at 4.5 : 1 against what it sits on ──
  /** WCAG relative luminance and contrast of two opaque colours. */
  const relLum = c => {
    const p = parseColor(c);
    return 0.2126 * s2l(p[0]) + 0.7152 * s2l(p[1]) + 0.0722 * s2l(p[2]);
  };
  const contrastOf = (a, b) => {
    const x = relLum(a),
      y = relLum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  /** A colour with alpha laid over an opaque ground, as the canvas composites it. */
  const laidOver = (c, ground) => {
    const p = parseColor(c),
      g = parseColor(ground),
      a = p[3] == null ? 1 : p[3];
    return `rgb(${Math.round(p[0] * a + g[0] * (1 - a))},${Math.round(p[1] * a + g[1] * (1 - a))},${Math.round(p[2] * a + g[2] * (1 - a))})`;
  };
  /** `c` moved toward `to` only as far as it takes to reach `min` : 1 against every one of `grounds` (c itself when it does). */
  function legible(c, grounds, min, to) {
    const ok = v => grounds.every(g => contrastOf(v, g) >= min);
    if (ok(c)) return c;
    let lo = 0,
      hi = 1;
    for (let n = 0; n < 12; n++) {
      const mid = (lo + hi) / 2;
      if (ok(mix(c, to, mid))) hi = mid;
      else lo = mid;
    }
    return mix(c, to, hi);
  }
  const CAP_MIN = 4.5; // the contrast every caption word keeps (WCAG AA for text)
  const capColorCache = new Map();
  /**
   * The colours of a caption chip, made legible once per set of options: the chip is translucent, so a word is judged
   * against the chip over the brightest and over the darkest picture. → { said, unsaid, active, pill }: a word already
   * said in the caption colour, one not yet said dimmed toward the chip — as far as 4.5 : 1 allows, never by alpha — and
   * the word being said in `activeColor` on a pill whose colour is moved off the text just enough to hold 4.5 : 1.
   */
  function captionColors(o) {
    const key = [o.chip, o.color, o.highlight, o.activeColor].join('|');
    let C = capColorCache.get(key);
    if (C) return C;
    const chip = o.chip || 'rgba(22,24,36,.86)',
      grounds = [laidOver(chip, '#ffffff'), laidOver(chip, '#000000')],
      light = relLum(o.color || '#ffffff') >= relLum(laidOver(chip, '#808080')),
      away = light ? '#ffffff' : '#000000',
      said = legible(o.color || '#ffffff', grounds, CAP_MIN, away),
      solid = laidOver(chip, light ? '#000000' : '#ffffff');
    // not yet said: toward the chip's own colour (its hue, not transparency), held a hair above the floor
    let lo = 0,
      hi = 0.5;
    const ok = k => grounds.every(g => contrastOf(mix(said, solid, k), g) >= CAP_MIN + 0.2);
    if (ok(hi)) lo = hi;
    else
      for (let n = 0; n < 12; n++) {
        const mid = (lo + hi) / 2;
        if (ok(mid)) lo = mid;
        else hi = mid;
      }
    const active = o.activeColor || '#171923',
      pill = legible(o.highlight || '#ffd84d', [active], CAP_MIN, relLum(active) > 0.4 ? '#000000' : '#ffffff');
    C = { said, unsaid: mix(said, solid, lo), active, pill };
    if (capColorCache.size > 200) capColorCache.clear();
    capColorCache.set(key, C);
    return C;
  }
  /**
   * Kinetic captions: the current phrase sits in a rounded chip and the word
   * being spoken gets a highlight pill, driven by an external word-timestamp
   * list in global time T. Every word keeps 4.5 : 1 (captionColors). The chip is never a ghost — a plate whose words
   * cannot be read: it is drawn at full opacity or not at all, and moves by its scale alone. From nothing it pops in
   * with its words; once its phrase is over (0.16 s after the last word) it shrinks away in 0.1 s — unless the next
   * phrase starts within 0.6 s of that: then it holds its words until it does, and the next phrase is a clean swap: the
   * chip stays, its width and height ease to the new words' in 0.14 s (outCubic), and the new words, whole from the
   * first frame, are scaled to fit inside it while it grows. → the chip's box, with `plate` (its opacity as drawn), `ink` (the faintest word's contrast
   * on it, over the worst picture) and `shown` (words whose middle is inside it): the layout QA's caption checks.
   */
  const CAP_HOLD = 0.6, // a gap shorter than this between two phrases holds the chip: no blink out and back
    CAP_SWAP = 0.14; // the swap of one phrase for the next: the chip's size eases, the new words rise in
  function capLayout(ctx, ch, o) {
    const base = o.size || 62;
    return layoutText(ctx, ch.text, {
      font: o.font || 'body',
      weight: o.weight || 800,
      size: base,
      // in the safe layout the CHIP (text + its padding) must stay left of the button column (x 960): 840 px wide at most
      maxWidth: o.maxWidth || (o.bottom != null ? ZONES.captions.w - 60 - base * 1.2 : ZONES.captions.w - 60),
      maxLines: ch.over ? 1 : 2,
      lineHeight: 1.25,
      minSize: base * (ch.over ? 0.62 : 0.7),
    });
  }
  /** The plate a chip of `L` needs: [width, height]. */
  const capPlate = L => [L.width + L.size * 1.2, L.height + L.size * 0.72];
  /**
   * How a caption reads as composited at `alpha`: → { plate, ink } — the plate's opacity, and the contrast of the word
   * colour `word` (laid at alpha over the plate laid at alpha) against the plate, the worse of a white and a black picture.
   */
  function capInk(chip, word, alpha) {
    const p = parseColor(chip),
      pa = (p[3] == null ? 1 : p[3]) * alpha;
    let ink = Infinity;
    for (const g of ['#ffffff', '#000000']) {
      const plate = laidOver(`rgba(${p[0]},${p[1]},${p[2]},${pa})`, g),
        w = parseColor(word);
      ink = Math.min(ink, contrastOf(laidOver(`rgba(${w[0]},${w[1]},${w[2]},${alpha})`, plate), plate));
    }
    return { plate: +pa.toFixed(3), ink: +ink.toFixed(2) };
  }
  function drawCaptions(ctx, words, T, o = {}) {
    if (!words || !words.length) return;
    if (o.mode === 'word' || o.mode === 'phrase') return drawBigCaption(ctx, words, T, o);
    const chunks = chunkWords(words, o),
      tail = o.tail == null ? 0.16 : o.tail;
    // a chip whose next one takes over within CAP_HOLD s holds until it does: no chip leaves for a few frames and comes back
    const off = (c, n) => {
      const nx = chunks[n + 1];
      return nx && nx.on - (c.t1 + tail) < CAP_HOLD ? Math.max(c.t1 + tail, nx.on) : c.t1 + tail;
    };
    let n = -1;
    chunks.forEach((c, k) => {
      if (T >= c.on && T < off(c, k)) n = k;
    });
    if (n < 0) return;
    const ch = chunks[n],
      end = off(ch, n),
      // the chip before was still up when this phrase came: a swap, not an entrance
      swap = n > 0 && off(chunks[n - 1], n - 1) >= ch.on - 1e-9;
    const pm = o.place ? o.place(ch) : null; // inside a transition that moves the pictures: the matrix of the picture these words belong to
    const L = capLayout(ctx, ch, o);
    const s = L.size,
      kin = swap ? 1 : spring(T - ch.on, { stiffness: 330, damping: 24 }),
      kout = end > ch.t1 + tail ? 1 : 1 - prog(T, ch.t1 + tail - 0.1, ch.t1 + tail), // a held chip is replaced, not shrunk
      ks = swap ? ease.outCubic(prog(T, ch.on, ch.on + CAP_SWAP)) : 1, // the swap: 0 → 1
      C = captionColors(o);
    let [bw, bh] = capPlate(L);
    if (ks < 1) {
      const [pw, ph] = capPlate(capLayout(ctx, chunks[n - 1], o));
      bw = lerp(pw, bw, ks);
      bh = lerp(ph, bh, ks);
    }
    ctx.save();
    if (pm) ctx.transform(pm[0], pm[1], pm[2], pm[3], pm[4], pm[5]);
    const cx = o.x == null ? W / 2 : o.x,
      cy = o.bottom != null ? o.bottom - bh / 2 : o.y == null ? aspect.y(1590) : o.y; // o.bottom pins the chip's lower edge (safe layout)
    ctx.translate(cx, cy);
    // o.pop: how hard the chip and the highlight pop (1: as always) — a number, or a function of T (the tension curve's)
    const pop = o.pop == null ? null : Math.max(0, typeof o.pop === 'function' ? +o.pop(T) || 0 : +o.pop || 0),
      sc = (pop == null ? lerp(0.88, 1, kin) : lerp(1 - 0.12 * pop, 1, kin)) * lerp(0.7, 1, ease.outQuad(kout));
    ctx.scale(sc, sc);
    shadow(ctx, 'rgba(0,0,0,.28)', 26, 0, 10);
    const radius = o.radius == null ? s * 0.52 : o.radius;
    shapes.roundRect(ctx, -bw / 2, -bh / 2, bw, bh, Math.min(radius, bh / 2));
    ctx.fillStyle = o.chip || 'rgba(22,24,36,.86)';
    ctx.fill();
    noShadow(ctx);
    // the new words of a swap grow with the chip as it takes their size: always whole, always inside it
    const tsc = ks < 1 ? clamp(Math.min((bw - s * 1.2) / L.width, (bh - s * 0.72) / L.height), 0.4, 1) : 1;
    if (tsc < 1) ctx.scale(tsc, tsc);
    ctx.font = L.font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.direction = 'ltr';
    let shown = 0;
    for (const ln of L.lines)
      for (const w of ln.words) {
        const src = ch.words[w.i],
          next = ch.words[w.i + 1],
          end = next ? next.t0 : src.t1 + 0.1;
        const active = T >= src.t0 && T < end,
          past = T >= end;
        if (Math.abs((w.x + w.w / 2) * tsc) < bw / 2 && Math.abs(w.y * tsc) < bh / 2) shown++;
        if (active) {
          // the pill is opaque from its first frame (it arrives by its scale), so the word on it never passes through
          // a half-blended moment of low contrast
          const kp = spring(T - src.t0, { stiffness: 560, damping: 26 }),
            hx = s * 0.2;
          ctx.save();
          ctx.translate(w.x + w.w / 2, w.y);
          if (pop == null) ctx.scale(lerp(0.94, 1, kp), lerp(0.7, 1, kp));
          else ctx.scale(lerp(1 - 0.06 * pop, 1, kp), lerp(1 - 0.3 * Math.min(1.5, pop), 1, kp));
          shapes.roundRect(ctx, -w.w / 2 - hx, -s * 0.6, w.w + hx * 2, s * 1.2, s * 0.3);
          ctx.fillStyle = C.pill;
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = active ? C.active : past ? C.said : C.unsaid;
        ctx.fillText(w.text, w.x, w.y + s * 0.03);
      }
    ctx.restore();
    const out = Object.assign({ x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh, text: ch.text, alpha: 1, scale: +sc.toFixed(3), shown }, capInk(o.chip || 'rgba(22,24,36,.86)', C.unsaid, 1));
    if (pm) out.m = pm;
    return out;
  }
  /**
   * Big captions without a chip (captionStyle: 'word' — one word at a time, stage 18 — and 'phrase' — two or three
   * words at a time, the word being said in the highlight and a little larger): heavy type, centred, with a dark outline
   * that keeps it readable on any picture; each group pops in as its first word is said (a spring past full size and
   * back) and the last of a phrase lets go a moment after it ends. A *starred* word of the say carries an emphasis mark
   * (`mark`: a drawn underline — the default —, a 'box' in the highlight behind the word, or 'none') and, one word at a
   * time, the highlight colour. Options (the captionStyle object, over the style's own `captionStyle.word`): size (118;
   * 92 for groups), upper, color, highlight, outline, plate (the chip behind it), mark, scale (the said word of a
   * group, 1.12), pop, font, weight, x, y.
   */
  const wordCache = new WeakMap();
  function wordList(words) {
    let L = wordCache.get(words);
    if (L) return L;
    let on = false,
      prev = null;
    L = words.map(w => {
      let s = String(w.w),
        em = on;
      if (s[0] === '*') {
        em = on = true;
        s = s.slice(1);
      }
      const m = s.match(/^(.*?)\*([^\w*]*)$/);
      if (m) {
        s = m[1] + m[2];
        on = false;
      }
      // a caption of one word carries no comma or full stop; a question or an exclamation keeps its mark
      const text = s
        .replace(/\*/g, '')
        .replace(/^[\s"'“‘(]+/, '')
        .replace(/[\s"'”’),.;:…—–-]+$/, '');
      // a word shows a moment before it is said (0.06 s), but never before the word before it is half over
      const lead = prev == null ? 0.06 : Math.min(0.06, 0.25 * Math.max(0, w.t0 - prev));
      prev = w.t0;
      return { text: text || s.replace(/\*/g, ''), em, t0: w.t0, t1: w.t1, on: w.t0 - lead, stop: /[.!?…:;,—]["'”’)*]*$/.test(String(w.w)) };
    });
    wordCache.set(words, L);
    return L;
  }
  /**
   * The groups big captions show: one word each ('word'), or two or three ('phrase': at most `maxWords` (3) words and
   * `maxChars` (16) letters, never across a comma, a sentence end or a pause of 0.4 s, never inside a number, a name or
   * a preposition's phrase — and a word left alone only when the limits leave no other way: the chip's phraser).
   */
  const groupCache = new WeakMap();
  function wordGroups(words, o) {
    const L = wordList(words);
    if (o.mode !== 'phrase') return L.map(w => ({ words: [w], on: w.on, t0: w.t0, t1: w.t1, text: w.text }));
    const maxWords = o.maxWords || 3,
      maxChars = o.maxChars || 16,
      key = maxWords + '|' + maxChars;
    let by = groupCache.get(words);
    if (!by) groupCache.set(words, (by = {}));
    if (by[key]) return by[key];
    // the phraser of the chip (phrase): never inside a number, a name or a preposition's phrase, never across a comma, a
    // sentence end or a pause of 0.4 s, a word left alone only when the limits leave no other way
    const ix = [];
    L.forEach((w, i) => w.text && ix.push(i));
    const items = ix.map(i => ({ w: words[i].w, t0: L[i].t0, t1: L[i].t1 })),
      G = phrase(items, { maxWords, maxChars, over: 1.25, overWords: 1, len: k => L[ix[k]].text.length, hard: k => L[ix[k]].stop || L[ix[k + 1]].t0 - L[ix[k]].t1 > 0.4 }).map(g => ({ words: g.map(k => L[ix[k]]) }));
    for (const g of G) {
      g.on = g.words[0].on;
      g.t0 = g.words[0].t0;
      g.t1 = g.words[g.words.length - 1].t1;
      g.text = g.words.map(w => w.text).join(' ');
    }
    return (by[key] = G);
  }
  const OUTLINE = 'rgb(8,9,14)'; // the outline of big captions: what their colours are made legible against
  function drawBigCaption(ctx, words, T, o) {
    const G = wordGroups(words, o),
      group = o.mode === 'phrase',
      hold = 0.35;
    let lo = 0,
      hi = G.length - 1,
      n = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (G[mid].on <= T) {
        n = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    if (n < 0) return;
    const g = G[n],
      next = G[n + 1],
      t0 = g.on,
      end = next && next.on < g.t1 + hold ? next.on : g.t1 + hold;
    if (T >= end || !g.text) return;
    const pm = o.place ? o.place({ words: g.words, t0: g.t0, t1: g.t1, text: g.text }) : null,
      base = o.size || (group ? 92 : 118),
      mark = o.mark == null ? 'underline' : o.mark,
      lay = gg =>
        layoutText(
          ctx,
          // a boxed word is laid out with its plate (the stars mark it for the layout), and a group's words stand an
          // outline and the said word's swell apart
          (s => (o.upper ? s.toUpperCase() : s))(gg.words.map(w => (w.em && mark === 'box' && group ? '*' + w.text + '*' : w.text)).join(' ')),
          {
            emPad: group && mark === 'box' ? 0.16 : 0,
            gap: group ? 0.14 + (o.outline == null ? 0.16 : +o.outline || 0) + (Math.max(1, Math.min(1.4, o.scale == null ? 1.12 : +o.scale || 1)) - 1) * 0.5 : 0,
            font: o.font || 'display',
            weight: o.weight || 900,
            size: base,
            maxWidth: o.maxWidth || 840,
            maxLines: 1, // a group stays on the caption line: it shrinks before it would climb into the picture
            lineHeight: 1.12,
            minSize: base * 0.5,
          },
        ),
      Lt = lay(g);
    const s = Lt.size,
      pop = o.pop == null ? 1 : Math.max(0, typeof o.pop === 'function' ? +o.pop(T) || 0 : +o.pop || 0),
      kin = spring(T - t0, group ? { stiffness: 420, damping: 24 } : { stiffness: 520, damping: 17 }),
      kout = next && next.on <= end + 1e-9 ? 1 : 1 - prog(T, end - 0.1, end),
      grow = group ? Math.max(1, Math.min(1.4, o.scale == null ? 1.12 : +o.scale || 1)) : 1,
      // a plate is never a ghost: drawn in full or not at all. From nothing it pops in with its words and it shrinks
      // away; from the group before (held into this one) it stays, eases to the new words' size and the words pop in it
      plated = !!o.plate,
      held = plated && n > 0 && G[n - 1].t1 + hold > g.on,
      kp = held ? ease.outCubic(prog(T, t0, t0 + CAP_SWAP)) : 1,
      plateOf = L => [L.width + (L.size * 0.32 + (grow - 1) * L.size) * 2, L.height + L.size * 0.32],
      [pw, ph] = kp < 1 ? plateOf(lay(G[n - 1])) : [0, 0],
      [bw, bh] = kp < 1 ? plateOf(Lt).map((v, k) => lerp(k ? ph : pw, v, kp)) : plateOf(Lt),
      sc0 = lerp(1 - (group ? 0.16 : 0.38) * Math.min(1.5, pop), 1, kin),
      sc = plated ? (held ? 1 : sc0) * lerp(0.7, 1, ease.outQuad(kout)) : sc0,
      cx = o.x == null ? W / 2 : o.x,
      cy = o.y != null ? o.y : o.bottom != null ? o.bottom - bh / 2 - 10 : 1590,
      alpha = plated ? 1 : clamp((T - t0) / 0.05) * kout, // there in full as the word starts, however short it is
      plain = legible(o.wordColor || '#ffffff', [o.plate ? laidOver(o.chip || 'rgba(22,24,36,.86)', '#ffffff') : OUTLINE], CAP_MIN, '#ffffff'),
      hot = legible(o.highlight || '#ffd84d', [o.plate ? laidOver(o.chip || 'rgba(22,24,36,.86)', '#ffffff') : OUTLINE], CAP_MIN, '#ffffff'),
      ow = s * (o.outline == null ? 0.16 : o.outline);
    ctx.save();
    if (pm) ctx.transform(pm[0], pm[1], pm[2], pm[3], pm[4], pm[5]);
    ctx.translate(cx, cy);
    ctx.globalAlpha *= alpha;
    ctx.scale(sc, sc);
    if (o.plate) {
      shadow(ctx, 'rgba(0,0,0,.28)', 26, 0, 10);
      shapes.roundRect(ctx, -bw / 2, -bh / 2, bw, bh, o.radius == null ? s * 0.3 : o.radius);
      ctx.fillStyle = o.chip || 'rgba(22,24,36,.86)';
      ctx.fill();
      noShadow(ctx);
      if (held) ctx.scale(sc0, sc0); // the new words pop inside the plate that stays
    }
    ctx.font = Lt.font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.direction = 'ltr';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    // two passes, so a word's outline never covers the letters of the word beside it
    for (const pass of o.plate ? [1] : [0, 1])
      for (const ln of Lt.lines)
        for (let lw of ln.words) {
          const w = g.words[lw.i] || g.words[g.words.length - 1],
            nx = g.words[lw.i + 1],
            wEnd = nx ? nx.on : Infinity,
            said = group && T >= w.on && T < wEnd,
            // the said word of a group swells and settles back as the next one starts
            k = group ? spring(T - w.on, { stiffness: 560, damping: 22 }) - (nx ? spring(T - nx.on, { stiffness: 420, damping: 30 }) : 0) : 0,
            z = 1 + (grow - 1) * clamp(k, 0, 1.2),
            y = s * 0.03,
            boxed = w.em && mark === 'box',
            ku = w.em && mark === 'underline' ? ease.outCubic(clamp((T - w.on) / 0.18)) : 0;
          ctx.save();
          ctx.translate(lw.x + lw.w / 2, lw.y);
          if (z !== 1) ctx.scale(z, z);
          if (lw.tw) lw = { text: lw.text, w: lw.tw }; // a boxed word: its own width inside its padded slot
          if (pass === 0) {
            shadow(ctx, 'rgba(0,0,0,.45)', s * 0.22, 0, s * 0.06);
            ctx.lineWidth = ow;
            ctx.strokeStyle = 'rgba(8,9,14,.92)';
            if (boxed) {
              shapes.roundRect(ctx, -lw.w / 2 - s * 0.16, -s * 0.56, lw.w + s * 0.32, s * 1.12, s * 0.16);
              ctx.fillStyle = 'rgba(8,9,14,.92)';
              ctx.fill();
              ctx.stroke();
            } else ctx.strokeText(lw.text, -lw.w / 2, y);
            if (ku > 0) {
              shapes.roundRect(ctx, -lw.w / 2, s * 0.44, lw.w * ku, s * 0.1, s * 0.05);
              ctx.stroke();
            }
            noShadow(ctx);
          } else {
            if (boxed) {
              shapes.roundRect(ctx, -lw.w / 2 - s * 0.16, -s * 0.56, lw.w + s * 0.32, s * 1.12, s * 0.16);
              ctx.fillStyle = hot;
              ctx.fill();
            }
            if (ku > 0) {
              shapes.roundRect(ctx, -lw.w / 2, s * 0.44, lw.w * ku, s * 0.1, s * 0.05);
              ctx.fillStyle = hot;
              ctx.fill();
            }
            ctx.fillStyle = boxed ? legible(OUTLINE, [hot], CAP_MIN, relLum(hot) > 0.4 ? '#000000' : '#ffffff') : (group ? said : w.em) ? hot : plain;
            ctx.fillText(lw.text, -lw.w / 2, y);
          }
          ctx.restore();
        }
    ctx.restore();
    const out = { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh, text: g.text, alpha, word: true, em: g.words.some(w => w.em) };
    if (plated) Object.assign(out, { scale: +sc.toFixed(3), shown: g.words.length }, capInk(o.chip || 'rgba(22,24,36,.86)', plain, alpha));
    if (group) out.group = g.words.length;
    if (pm) out.m = pm;
    return out;
  }
  const type = { layout: layoutText, title: drawTitle, captions: drawCaptions, chunks: chunkWords, paintWord, measure, fonts, cues, words: normWords, wordList, wordGroups, phrase, breakCost, captionColors, contrast: contrastOf, legible, laidOver };

  // ══════════════════════════ 7. choreography ═══════════════════════════════
  /**
   * Declarative keyframe timeline, evaluated statelessly from scene-local time:
   *   tl.tween(obj, {x: 300, alpha: [0, 1]}, from, to, 'outBack')
   *   tl.add(tl.seq(tl.to(a, {y: 100}, .6), tl.wait(.2), tl.par(...)), 1.0)
   *   tl.loop(obj, {rot: .08}, {period: 2})        // additive idle motion
   * apply(t) writes every animated property for time t, so scrubbing backwards
   * is as exact as playing forwards.
   */
  class Timeline {
    constructor() {
      this.tracks = new Map();
      this.list = [];
      this.cursor = 0;
      this.end = 0;
    }
    _track(obj, prop) {
      let m = this.tracks.get(obj);
      if (!m) this.tracks.set(obj, (m = {}));
      if (!m[prop]) {
        m[prop] = { obj, prop, base: obj[prop] == null ? 0 : obj[prop], segs: [], adds: [] };
        this.list.push(m[prop]);
      }
      return m[prop];
    }
    _base(tr, t) {
      const s = tr.segs;
      if (!s.length) return tr.base;
      if (t <= s[0].t0) return s[0].v0;
      let cur = s[0];
      for (let i = 1; i < s.length && s[i].t0 <= t; i++) cur = s[i];
      return mixVal(cur.v0, cur.v1, cur.e(clamp((t - cur.t0) / (cur.t1 - cur.t0))));
    }
    /** Animate props of obj between two absolute times. Value or [from, to]. */
    tween(obj, props, from, to, e) {
      for (const p in props) {
        const tr = this._track(obj, p),
          v = props[p],
          pair = Array.isArray(v) && v.length === 2 && typeof tr.base !== 'object';
        const seg = { t0: from, t1: Math.max(to, from + 1e-6), v0: pair ? v[0] : this._base(tr, from), v1: pair ? v[1] : v, e: E(e) };
        tr.segs.push(seg);
        tr.segs.sort((a, b) => a.t0 - b.t0);
      }
      this.end = Math.max(this.end, to);
      return this;
    }
    // Descriptors for relative composition.
    to(obj, props, dur, e) {
      return { k: 'to', obj, props, dur, e };
    }
    wait(dur) {
      return { k: 'wait', dur };
    }
    seq(...items) {
      return { k: 'seq', items: items.flat() };
    }
    par(...items) {
      return { k: 'par', items: items.flat() };
    }
    repeat(item, count) {
      return { k: 'seq', items: Array.from({ length: count }, () => item) };
    }
    stagger(objs, props, dur, gap, e) {
      return this.par(objs.map((o, i) => this.seq(this.wait(i * gap), this.to(o, props, dur, e))));
    }
    /** Place a descriptor at `at` (default: after the previous add). Returns its end time. */
    add(d, at) {
      const t0 = at == null ? this.cursor : at;
      let end = t0;
      if (d.k === 'to') {
        this.tween(d.obj, d.props, t0, t0 + d.dur, d.e);
        end = t0 + d.dur;
      } else if (d.k === 'wait') end = t0 + d.dur;
      else if (d.k === 'seq') for (const it of d.items) end = this._place(it, end);
      else if (d.k === 'par') for (const it of d.items) end = Math.max(end, this._place(it, t0));
      this.cursor = end;
      return end;
    }
    _place(d, at) {
      const c = this.cursor,
        e = this.add(d, at);
      this.cursor = c;
      return e;
    }
    at(t) {
      this.cursor = t;
      return this;
    }
    /** Endless motion layered on top of tweens. number → ±amplitude, [a,b] → range. */
    loop(obj, props, o = {}) {
      for (const p in props) {
        const tr = this._track(obj, p),
          v = props[p];
        tr.adds.push({
          from: o.from || 0,
          until: o.until == null ? Infinity : o.until,
          period: o.period || 2,
          e: E(o.ease || 'ioSine'),
          yoyo: o.yoyo !== false,
          a: Array.isArray(v) ? v[0] : -v,
          b: Array.isArray(v) ? v[1] : v,
          phase: o.phase || 0,
          fade: o.fade == null ? 0.4 : o.fade,
        });
      }
      return this;
    }
    value(tr, t) {
      let v = this._base(tr, t);
      for (const a of tr.adds) {
        if (t < a.from || typeof v !== 'number') continue;
        const tt = Math.min(t, a.until) - a.from,
          u = tt / a.period + a.phase,
          c = Math.floor(u);
        let f = u - c;
        if (a.yoyo && c % 2) f = 1 - f;
        const gate = a.fade ? Math.min(1, tt / a.fade) * (isFinite(a.until) ? clamp((a.until - t) / a.fade + 1) : 1) : 1;
        v += lerp(a.a, a.b, a.e(f)) * gate;
      }
      return v;
    }
    apply(t) {
      for (const tr of this.list) tr.obj[tr.prop] = this.value(tr, t);
    }
  }
  const timeline = () => new Timeline();

  /** Pose tracks: [[t,'idle'],[2,'wave'],…] → pose (or blend) at time t. */
  function poseAt(track, t, blend = 0.38) {
    if (typeof track === 'string') return track;
    let j = 0;
    for (let i = 0; i < track.length; i++) if (track[i][0] <= t) j = i;
    if (j === 0) return track[0][1];
    const k = (t - track[j][0]) / blend;
    return k >= 1 ? track[j][1] : { a: track[j - 1][1], b: track[j][1], k: ease.ioCubic(clamp(k)) };
  }
  /** Resolve a pose name / blend against a pose table → plain parameter object. */
  function resolvePose(table, pose) {
    if (!pose) return table.idle;
    if (typeof pose === 'string') return table[pose] || table.idle;
    if (pose.a == null) return Object.assign({}, table.idle, pose);
    const A = table[pose.a] || table.idle,
      B = table[pose.b] || table.idle,
      k = pose.k,
      out = {};
    for (const key in A)
      out[key] =
        typeof A[key] === 'string' || typeof A[key] === 'boolean'
          ? k < 0.5
            ? A[key]
            : B[key] == null
              ? A[key]
              : B[key]
          : mixVal(A[key], B[key] == null ? A[key] : B[key], k);
    out._blend = k < 0.5 ? k * 2 : (1 - k) * 2;
    return out;
  }

  /**
   * Standard pose vocabulary. Every style's character understands these seven
   * names, so a pose track written for one style plays in all of them.
   * Arm angles are [shoulder, elbow] in radians from "hanging straight down".
   */
  // prettier-ignore
  const POSES = {
    idle:   { aL: [0.3, 0.25],   aR: [0.3, 0.25],   eyes: 'dot',    mouth: 'smile', tilt: 0,     lift: 0,  squash: 0,     perk: 0,     lookX: 0,    lookY: 0,    brow: 0,    blush: 0.55, bounce: 0, wave: 0 },
    wave:   { aL: [0.3, 0.25],   aR: [2.3, 0.75],   eyes: 'happy',  mouth: 'open',  tilt: 0.07,  lift: 0,  squash: 0,     perk: 0.2,   lookX: 0.2,  lookY: 0,    brow: 0.3,  blush: 0.75, bounce: 0, wave: 1 },
    point:  { aL: [0.25, 0.3],   aR: [1.64, 0],     eyes: 'dot',    mouth: 'smile', tilt: 0.05,  lift: 0,  squash: 0,     perk: 0.1,   lookX: 0.8,  lookY: -0.1, brow: 0.25, blush: 0.55, bounce: 0, wave: 0 },
    think:  { aL: [0.2, 0.2],    aR: [0.7, 3.3],    eyes: 'dot',    mouth: 'flat',  tilt: -0.08, lift: 0,  squash: 0.02,  perk: -0.3,  lookX: -0.6, lookY: -0.8, brow: 0.8,  blush: 0.4,  bounce: 0, wave: 0 },
    wow:    { aL: [2.05, -0.25], aR: [2.05, -0.25], eyes: 'wide',   mouth: 'o',     tilt: 0,     lift: 14, squash: -0.06, perk: 0.55,  lookX: 0,    lookY: -0.2, brow: 1,    blush: 0.8,  bounce: 0, wave: 0 },
    cheer:  { aL: [2.8, 0.25],   aR: [2.8, 0.25],   eyes: 'happy',  mouth: 'grin',  tilt: 0,     lift: 34, squash: -0.03, perk: 0.6,   lookX: 0,    lookY: -0.3, brow: 0.5,  blush: 0.9,  bounce: 1, wave: 0 },
    sleepy: { aL: [0.15, 0.1],   aR: [0.15, 0.1],   eyes: 'closed', mouth: 'flat',  tilt: 0.12,  lift: 0,  squash: 0.06,  perk: -0.75, lookX: 0,    lookY: 0.3,  brow: -0.3, blush: 0.65, bounce: 0, wave: 0 },
    // counting gestures (actor act: 'auto' ticks off a list with them, modules/kinetic.js): one hand up, the other, both
    count1: { aL: [0.3, 0.25],   aR: [2.55, 0.35],  eyes: 'dot',    mouth: 'smile', tilt: 0.06,  lift: 0,  squash: 0,     perk: 0.25,  lookX: 0.35, lookY: -0.3, brow: 0.45, blush: 0.6,  bounce: 0, wave: 0 },
    count2: { aL: [2.55, 0.35],  aR: [0.3, 0.25],   eyes: 'dot',    mouth: 'smile', tilt: -0.06, lift: 0,  squash: 0,     perk: 0.25,  lookX: -0.35, lookY: -0.3, brow: 0.45, blush: 0.6, bounce: 0, wave: 0 },
    count3: { aL: [2.4, 0.45],   aR: [2.4, 0.45],   eyes: 'happy',  mouth: 'smile', tilt: 0,     lift: 6,  squash: -0.02, perk: 0.4,   lookX: 0,    lookY: -0.3, brow: 0.5,  blush: 0.7,  bounce: 0, wave: 0 },
  };
  /**
   * Resolve a pose into joint positions for a two-armed figure at time t.
   * geo = { sx, sy, upper, lower }: shoulder offset and bone lengths.
   * Adds the idle life every character shares: breathing, blink, hop, wave.
   */
  function rig(table, pose, t, geo) {
    const p = resolvePose(table, pose),
      hop = p.bounce > 0.5 ? Math.abs(Math.sin(t * 5.4)) : 1,
      blink = (t + 0.6) % 3.7 < 0.13;
    const out = {
      p,
      hop,
      lift: p.lift * hop,
      squash: p.squash + Math.sin(t * 2.2) * 0.012 + (p.bounce > 0.5 ? (1 - hop) * 0.07 : 0),
      tilt: p.tilt + Math.sin(t * 1.3) * 0.012,
      sway: Math.sin(t * 1.7) * 0.1 + p.perk * 0.22,
      eyes: blink && p.eyes !== 'happy' ? 'closed' : p.eyes,
      arms: [],
    };
    for (const s of [-1, 1]) {
      const a = s < 0 ? p.aL : p.aR,
        a1 = a[0] + Math.sin(t * 1.9 + s) * 0.03,
        a2 = a1 + a[1] + (s > 0 ? p.wave * Math.sin(t * 9) * 0.42 : 0);
      const sx = s * geo.sx,
        sy = geo.sy,
        ex = sx + s * Math.sin(a1) * geo.upper,
        ey = sy + Math.cos(a1) * geo.upper;
      out.arms.push({ s, sx, sy, ex, ey, hx: ex + s * Math.sin(a2) * geo.lower, hy: ey + Math.cos(a2) * geo.lower });
    }
    return out;
  }
  /**
   * Draw the shared face for a rig: eyes (dot | wide | happy | closed), brows
   * and mouth (smile | open | o | flat | grin), in the style's own colours.
   * o = { x, y, eye (half spacing), size, ink, white, line, mouthY, sclera, tongue, eyes:false, mouth:false }
   */
  /**
   * The actor's mouth while it speaks — { shape: 'closed' | 'open' | 'wide' | 'round', open: 0…1 } — or null. drawActor
   * sets it around S.char from S.mouth(t) (modules/kinetic.js: lip-sync from the narration) and clears it after, so a
   * character drawn anywhere else, or an actor that is not speaking, has the mouth its pose gives it. face() draws it;
   * a style that draws its own mouth reads Reel.talking() (and Reel.mouthName(v): the pose mouth nearest the viseme).
   */
  let TALK = null;
  const talking = () => TALK,
    mouthName = v => (!v ? null : v.shape === 'closed' ? 'flat' : v.shape === 'round' ? 'o' : v.shape === 'wide' ? (v.open > 0.45 ? 'grin' : 'smile') : v.open > 0.25 ? 'open' : 'flat');
  /** The viseme mouth at (mx, my) in the shared face's own strokes: a closed line, an open mouth, a wide one, a round one. */
  function talkMouth(ctx, v, mx, my, s, o) {
    const k = clamp(+v.open || 0);
    if (v.shape === 'closed' || k < 0.06) {
      ctx.beginPath();
      ctx.moveTo(mx - 11 * s, my + s);
      ctx.quadraticCurveTo(mx, my + 2.5 * s, mx + 11 * s, my + s);
      ctx.stroke();
      return;
    }
    if (v.shape === 'round') {
      ctx.beginPath();
      ctx.ellipse(mx, my + 2 * s, (5 + 3.5 * k) * s, (5 + 8 * k) * s, 0, 0, TAU);
      ctx.fill();
      return;
    }
    const w = (v.shape === 'wide' ? 19 : 13) * s,
      hh = (v.shape === 'wide' ? 3 + 9 * k : 4 + 13 * k) * s;
    ctx.beginPath();
    ctx.moveTo(mx - w, my - 3 * s);
    ctx.quadraticCurveTo(mx, my - s, mx + w, my - 3 * s);
    ctx.quadraticCurveTo(mx + w * 0.7, my + hh, mx, my + hh);
    ctx.quadraticCurveTo(mx - w * 0.7, my + hh, mx - w, my - 3 * s);
    ctx.fill();
    if (o.tongue && hh > 9 * s) {
      ctx.fillStyle = o.tongue;
      ctx.beginPath();
      ctx.ellipse(mx, my + hh - 3.5 * s, w * 0.4, 3.5 * s, 0, 0, TAU);
      ctx.fill();
    }
  }
  function face(ctx, rg, o = {}) {
    const p = rg.p,
      s = o.size || 1,
      e = (o.eye || 31) * s,
      lx = p.lookX * 6 * s,
      ly = p.lookY * 5 * s,
      ink = o.ink || '#222',
      white = o.white || '#fff',
      lw = (o.line || 4.5) * s;
    ctx.save();
    ctx.translate(o.x || 0, o.y || 0);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = ink;
    for (const sd of o.eyes === false ? [] : [-1, 1]) {
      const x = sd * e + lx,
        y = ly;
      if (rg.eyes === 'dot' || rg.eyes === 'wide') {
        const wide = rg.eyes === 'wide',
          rr = (wide ? 8 : 9) * s;
        if (wide || o.sclera) {
          ctx.fillStyle = white;
          shapes.circle(ctx, x, y, (wide ? 16 : 14) * s);
          ctx.fill();
          ctx.lineWidth = 2.4 * s;
          ctx.stroke();
        }
        ctx.fillStyle = ink;
        shapes.circle(ctx, x, y, rr);
        ctx.fill();
        ctx.fillStyle = white;
        shapes.circle(ctx, x - rr * 0.3, y - rr * 0.36, rr * 0.32);
        ctx.fill();
      } else {
        ctx.lineWidth = lw;
        ctx.beginPath();
        if (rg.eyes === 'happy') ctx.arc(x, y + 5 * s, 10.5 * s, PI * 1.12, PI * 1.88);
        else ctx.arc(x, y - 6 * s, 10.5 * s, PI * 0.14, PI * 0.86);
        ctx.stroke();
      }
      if (Math.abs(p.brow) > 0.12 && o.brows !== false) {
        const by = y - 22 * s - p.brow * 9 * s - (p.mouth === 'flat' && sd > 0 ? 6 * s : 0),
          sl = -sd * p.brow * 2.5 * s;
        ctx.lineWidth = lw * 0.76;
        ctx.beginPath();
        ctx.moveTo(x - 10 * s, by + sl);
        ctx.quadraticCurveTo(x, by - 4 * s, x + 10 * s, by - sl);
        ctx.stroke();
      }
    }
    const mx = lx * 0.6,
      my = (o.mouthY == null ? 32 : o.mouthY) * s + ly * 0.5;
    ctx.lineWidth = lw;
    ctx.fillStyle = ink;
    if (o.mouth === false) {
      /* the style draws its own (a beak, a visor…) */
    } else if (TALK) talkMouth(ctx, TALK, mx, my, s, o);
    else if (p.mouth === 'smile') {
      ctx.beginPath();
      ctx.arc(mx, my - 9 * s, 15 * s, PI * 0.2, PI * 0.8);
      ctx.stroke();
    } else if (p.mouth === 'flat') {
      ctx.beginPath();
      ctx.moveTo(mx - 9 * s, my + 2 * s);
      ctx.quadraticCurveTo(mx, my - s, mx + 9 * s, my + 3 * s);
      ctx.stroke();
    } else if (p.mouth === 'o') {
      ctx.beginPath();
      ctx.ellipse(mx, my + 2 * s, 8 * s, 11 * s, 0, 0, TAU);
      ctx.fill();
    } else {
      const w = (p.mouth === 'grin' ? 21 : 14) * s,
        hh = (p.mouth === 'grin' ? 16 : 12) * s;
      ctx.beginPath();
      ctx.moveTo(mx - w, my - 4 * s);
      ctx.quadraticCurveTo(mx, my - s, mx + w, my - 4 * s);
      ctx.quadraticCurveTo(mx + w * 0.7, my + hh, mx, my + hh);
      ctx.quadraticCurveTo(mx - w * 0.7, my + hh, mx - w, my - 4 * s);
      ctx.fill();
      if (o.tongue) {
        ctx.fillStyle = o.tongue;
        ctx.beginPath();
        ctx.ellipse(mx, my + hh - 4 * s, w * 0.42, 4 * s, 0, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // ══════════════════════════ 8. physics ════════════════════════════════════
  /**
   * Fixed-timestep verlet world. State is a function of the step index only:
   * seek(t) steps (or restores a snapshot and re-steps) to floor(t/dt)+1 and
   * the draw pass interpolates between the last two states. Every step draws
   * its random numbers from rng(seed, stepIndex), so the simulation is the
   * same whichever way the playhead got there.
   */
  class World {
    constructor(o = {}) {
      this.dt = o.dt || 1 / 60;
      this.g = o.gravity || [0, 2400];
      this.damp = o.damping == null ? 0.997 : o.damping;
      this.iter = o.iterations || 4;
      this.seed = o.seed >>> 0 || 1;
      this.bounds = o.bounds || null;
      this.bounce = o.bounce == null ? 0.35 : o.bounce;
      this.friction = o.friction == null ? 0.1 : o.friction;
      this.collide = !!o.collide;
      this.n = 0;
      this.cap = 0;
      this.x = this.y = this.px = this.py = this.ox = this.oy = this.r = this.im = null;
      this.data = [];
      this.sticks = [];
      this.pins = [];
      this.solids = [];
      this.forces = [];
      this.events = [];
      this.stepN = 0;
      this.evI = 0;
      this.alpha = 0;
      this.snaps = [];
      this.snapEvery = o.snapEvery || 30;
      this._base = null;
      this._grow(64);
    }
    _grow(cap) {
      const g = a => {
        const b = new Float32Array(cap);
        if (a) b.set(a);
        return b;
      };
      this.x = g(this.x);
      this.y = g(this.y);
      this.px = g(this.px);
      this.py = g(this.py);
      this.ox = g(this.ox);
      this.oy = g(this.oy);
      this.r = g(this.r);
      this.im = g(this.im);
      this.cap = cap;
    }
    /** Add a particle. {x, y, vx, vy, r, mass, pinned, data} → index. */
    add(p) {
      if (this.n >= this.cap) this._grow(this.cap * 2);
      const i = this.n++;
      this.x[i] = this.ox[i] = p.x;
      this.y[i] = this.oy[i] = p.y;
      this.px[i] = p.x - (p.vx || 0) * this.dt;
      this.py[i] = p.y - (p.vy || 0) * this.dt;
      this.r[i] = p.r == null ? 6 : p.r;
      this.im[i] = p.pinned ? 0 : 1 / (p.mass || 1);
      this.data[i] = p.data || null;
      return i;
    }
    /** Distance constraint. stiff < 1 behaves as a spring. */
    stick(i, j, len, stiff = 1) {
      this.sticks.push({ i, j, len: len == null ? Math.hypot(this.x[j] - this.x[i], this.y[j] - this.y[i]) : len, k: stiff });
      return this;
    }
    /** Pin a particle to a point or to a moving anchor fn(t) → [x, y]. */
    pin(i, target) {
      this.pins.push({ i, f: typeof target === 'function' ? target : () => target });
      this.im[i] = 0;
      return this;
    }
    /** Chain of particles between two points (hair, vines, strings). */
    rope(x0, y0, x1, y1, n, o = {}) {
      const ids = [];
      for (let i = 0; i <= n; i++) ids.push(this.add({ x: lerp(x0, x1, i / n), y: lerp(y0, y1, i / n), r: o.r || 4, mass: o.mass || 1 }));
      for (let i = 0; i < n; i++) this.stick(ids[i], ids[i + 1], null, o.stiff == null ? 1 : o.stiff);
      if (o.pinStart !== false) this.pin(ids[0], o.anchor || [x0, y0]);
      if (o.pinEnd) this.pin(ids[n], o.anchorEnd || [x1, y1]);
      return ids;
    }
    /** Static circle. inside:true makes it a container. */
    circle(x, y, r, inside = false) {
      this.solids.push({ t: 'c', x, y, r, inside });
      return this;
    }
    box(x0, y0, x1, y1) {
      this.solids.push({ t: 'b', x0, y0, x1, y1 });
      return this;
    }
    /** Acceleration field fn(t, i, world) → [ax, ay] | null. */
    force(fn) {
      this.forces.push(fn);
      return this;
    }
    /** Run fn(world, rng) when the simulation reaches `time`. */
    at(time, fn) {
      this.events.push({ t: time, fn });
      this.events.sort((a, b) => a.t - b.t);
      return this;
    }
    /** Radial burst of particles — confetti, sparks, splashes. */
    burst(o, r) {
      const ids = [],
        sp = o.speed || [300, 900],
        rad = o.r || [5, 11],
        ang = o.angle == null ? -PI / 2 : o.angle,
        spread = o.spread == null ? PI : o.spread;
      for (let i = 0; i < (o.n || 30); i++) {
        const a = ang + (r() - 0.5) * spread,
          v = lerp(sp[0], sp[1], r());
        ids.push(
          this.add({
            x: o.x + (r() - 0.5) * (o.jitter || 0),
            y: o.y + (r() - 0.5) * (o.jitter || 0),
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v,
            r: lerp(rad[0], rad[1], r()),
            mass: o.mass || 1,
            data: o.data ? o.data(i, r) : { born: this.stepN * this.dt, spin: r() * TAU, rate: (r() - 0.5) * 14, hue: r() },
          }),
        );
      }
      return ids;
    }
    _snap() {
      const n = this.n;
      this.snaps.push({
        step: this.stepN,
        n,
        evI: this.evI,
        x: this.x.slice(0, n),
        y: this.y.slice(0, n),
        px: this.px.slice(0, n),
        py: this.py.slice(0, n),
        ox: this.ox.slice(0, n),
        oy: this.oy.slice(0, n),
        r: this.r.slice(0, n),
        im: this.im.slice(0, n),
      });
    }
    _restore(s) {
      this.n = s.n;
      this.stepN = s.step;
      this.evI = s.evI;
      this.data.length = s.n;
      this.x.set(s.x);
      this.y.set(s.y);
      this.px.set(s.px);
      this.py.set(s.py);
      this.ox.set(s.ox);
      this.oy.set(s.oy);
      this.r.set(s.r);
      this.im.set(s.im);
    }
    _solve() {
      const { x, y, im } = this;
      for (const s of this.sticks) {
        const dx = x[s.j] - x[s.i],
          dy = y[s.j] - y[s.i],
          d = Math.hypot(dx, dy) || 1e-6,
          w = im[s.i] + im[s.j];
        if (!w) continue;
        const f = (((d - s.len) / d) * s.k) / w;
        x[s.i] += dx * f * im[s.i];
        y[s.i] += dy * f * im[s.i];
        x[s.j] -= dx * f * im[s.j];
        y[s.j] -= dy * f * im[s.j];
      }
      if (this.collide) this._pairs();
    }
    _pairs() {
      const { x, y, r, im, n } = this;
      let cell = 8;
      for (let i = 0; i < n; i++) if (r[i] * 2 > cell) cell = r[i] * 2;
      const grid = new Map();
      for (let i = 0; i < n; i++) {
        const k = (Math.floor(x[i] / cell) * 73856093) ^ (Math.floor(y[i] / cell) * 19349663);
        let b = grid.get(k);
        if (!b) grid.set(k, (b = []));
        b.push(i);
      }
      for (let i = 0; i < n; i++) {
        const gx = Math.floor(x[i] / cell),
          gy = Math.floor(y[i] / cell);
        for (let ax = -1; ax <= 1; ax++)
          for (let ay = -1; ay <= 1; ay++) {
            const b = grid.get(((gx + ax) * 73856093) ^ ((gy + ay) * 19349663));
            if (!b) continue;
            for (const j of b) {
              if (j <= i) continue;
              const dx = x[j] - x[i],
                dy = y[j] - y[i],
                min = r[i] + r[j],
                d2 = dx * dx + dy * dy;
              if (d2 >= min * min || d2 === 0) continue;
              const d = Math.sqrt(d2),
                w = im[i] + im[j];
              if (!w) continue;
              const f = (min - d) / d / w;
              x[i] -= dx * f * im[i];
              y[i] -= dy * f * im[i];
              x[j] += dx * f * im[j];
              y[j] += dy * f * im[j];
            }
          }
      }
    }
    _contacts() {
      const { x, y, px, py, r, im, n, bounce: e, friction: fr } = this,
        b = this.bounds;
      for (let i = 0; i < n; i++) {
        if (!im[i]) continue;
        const hit = (nx, ny, depth) => {
          // push out along the normal, reflect velocity with restitution + friction
          x[i] += nx * depth;
          y[i] += ny * depth;
          const vx = x[i] - px[i],
            vy = y[i] - py[i],
            vn = vx * nx + vy * ny;
          if (vn < 0) {
            const tx = vx - vn * nx,
              ty = vy - vn * ny;
            px[i] = x[i] - (tx * (1 - fr) - vn * e * nx);
            py[i] = y[i] - (ty * (1 - fr) - vn * e * ny);
          }
        };
        if (b) {
          if (y[i] + r[i] > b.y1) hit(0, -1, y[i] + r[i] - b.y1);
          if (b.y0 != null && y[i] - r[i] < b.y0) hit(0, 1, b.y0 - (y[i] - r[i]));
          if (b.x0 != null && x[i] - r[i] < b.x0) hit(1, 0, b.x0 - (x[i] - r[i]));
          if (b.x1 != null && x[i] + r[i] > b.x1) hit(-1, 0, x[i] + r[i] - b.x1);
        }
        for (const s of this.solids) {
          if (s.t === 'c') {
            const dx = x[i] - s.x,
              dy = y[i] - s.y,
              d = Math.hypot(dx, dy) || 1e-6;
            if (s.inside) {
              if (d + r[i] > s.r) hit(-dx / d, -dy / d, d + r[i] - s.r);
            } else if (d < s.r + r[i]) hit(dx / d, dy / d, s.r + r[i] - d);
          } else if (x[i] + r[i] > s.x0 && x[i] - r[i] < s.x1 && y[i] + r[i] > s.y0 && y[i] - r[i] < s.y1) {
            const l = x[i] + r[i] - s.x0,
              rt = s.x1 - (x[i] - r[i]),
              t = y[i] + r[i] - s.y0,
              bt = s.y1 - (y[i] - r[i]),
              m = Math.min(l, rt, t, bt);
            if (m === t) hit(0, -1, t);
            else if (m === bt) hit(0, 1, bt);
            else if (m === l) hit(-1, 0, l);
            else hit(1, 0, rt);
          }
        }
      }
    }
    _step() {
      const dt = this.dt,
        t = this.stepN * dt,
        r = rng(seedOf(this.seed, this.stepN));
      while (this.evI < this.events.length && this.events[this.evI].t <= t + 1e-9) this.events[this.evI++].fn(this, r);
      const { x, y, px, py, ox, oy, im, n } = this,
        g = typeof this.g === 'function' ? this.g(t) : this.g,
        dt2 = dt * dt,
        damp = this.damp;
      for (let i = 0; i < n; i++) {
        ox[i] = x[i];
        oy[i] = y[i];
        if (!im[i]) continue;
        let ax = g[0],
          ay = g[1];
        for (const f of this.forces) {
          const a = f(t, i, this);
          if (a) {
            ax += a[0];
            ay += a[1];
          }
        }
        const vx = (x[i] - px[i]) * damp,
          vy = (y[i] - py[i]) * damp;
        px[i] = x[i];
        py[i] = y[i];
        x[i] += vx + ax * dt2;
        y[i] += vy + ay * dt2;
      }
      const tn = t + dt;
      for (const p of this.pins) {
        const q = p.f(tn);
        px[p.i] = x[p.i];
        py[p.i] = y[p.i];
        x[p.i] = q[0];
        y[p.i] = q[1];
      }
      for (let k = 0; k < this.iter; k++) this._solve();
      this._contacts();
      this.stepN++;
      if (this.stepN % this.snapEvery === 0 && !this.snaps.some(s => s.step === this.stepN)) this._snap();
    }
    /** Bring the world to time t (seconds). Safe in any direction. */
    seek(t) {
      if (!this._base) {
        this._snap();
        this._base = this.snaps[0];
      }
      const f = Math.max(0, t) / this.dt,
        target = Math.floor(f) + 1;
      this.alpha = f - Math.floor(f);
      if (target < this.stepN) {
        let best = this._base;
        for (const s of this.snaps) if (s.step <= target && s.step > best.step) best = s;
        this._restore(best);
      }
      while (this.stepN < target) this._step();
      return this;
    }
    /** Interpolated position of particle i (render pass only). */
    pos(i, out = [0, 0]) {
      out[0] = lerp(this.ox[i], this.x[i], this.alpha);
      out[1] = lerp(this.oy[i], this.y[i], this.alpha);
      return out;
    }
    each(fn) {
      const a = this.alpha;
      for (let i = 0; i < this.n; i++) fn(lerp(this.ox[i], this.x[i], a), lerp(this.oy[i], this.y[i], a), i, this.data[i], this.r[i]);
    }
    get time() {
      return (this.stepN - 1 + this.alpha) * this.dt;
    }
  }
  const physics = { World, world: o => new World(o) };

  // ══════════════════════════ 9. transitions ════════════════════════════════
  // When a transition runs, the outgoing scene is already painted on `ctx`.
  // The incoming scene arrives as an offscreen canvas B and is revealed
  // through an animated alpha mask.
  //   env = { k (eased 0..1), p (raw), t (s), i, seed, opts, layer(n), snapshot(), W, H }
  /**
   * Composite B over ctx through a mask.
   *   drawMask(c)   paint opaque where B should show. With {single:true} the
   *                 mask is ONE draw call and is cut straight into B
   *                 (destination-in), saving a full-frame layer. Return
   *                 false when the mask is empty (a path that got no shape
   *                 yet, at k ≈ 0): Chromium skips the fill of an empty path,
   *                 and 'destination-in' then clears NOTHING — the whole
   *                 incoming scene would show. Then B is not drawn at all.
   *   under / over  optional passes beneath / above the incoming scene.
   */
  function reveal(ctx, B, env, drawMask, extra = {}) {
    if (extra.under) extra.under(ctx);
    const b = B.getContext('2d');
    let shown;
    b.save();
    b.imageSmoothingEnabled = true;
    if (extra.single) {
      b.globalCompositeOperation = 'destination-in';
      shown = drawMask(b);
    } else {
      const m = env.layer(0);
      shown = drawMask(m);
      b.globalCompositeOperation = 'destination-in';
      b.drawImage(m.canvas, 0, 0, W, H);
    }
    b.restore();
    if (shown !== false) ctx.drawImage(B, 0, 0, W, H);
    if (qa.on) qa.revealed = shown !== false ? B : 'none'; // the layout QA: B's alpha is where the incoming scene shows
    if (extra.over) extra.over(ctx);
  }
  const fields = new Map();
  function fieldOf(key, build) {
    let f = fields.get(key);
    if (!f) {
      if (fields.size > 5) fields.clear();
      fields.set(key, (f = build()));
    }
    return f;
  }
  /** Small scratch canvas + ImageData that gets upscaled into a mask. */
  function scratch(fw, fh) {
    const c = makeCanvas(fw, fh),
      x = c.getContext('2d');
    return { c, x, img: x.createImageData(fw, fh) };
  }
  /** Normalised fBm field for the dissolve. */
  function noiseField(seed, scale) {
    return fieldOf('n:' + seed + ':' + scale, () => {
      const fw = 135,
        fh = 240,
        f = new Float32Array(fw * fh);
      let lo = 1,
        hi = 0;
      for (let y = 0; y < fh; y++)
        for (let x = 0; x < fw; x++) {
          const v = fbm2(x * scale, y * scale, { octaves: 4, seed });
          f[y * fw + x] = v;
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      for (let i = 0; i < f.length; i++) f[i] = (f[i] - lo) / (hi - lo || 1);
      return Object.assign({ f, fw, fh }, scratch(fw, fh));
    });
  }
  /**
   * Brush transition as an arrival-time field: f[x,y] is the moment (0..1)
   * the paint reaches that pixel. Broad strokes cross the frame in alternating
   * directions; every bristle runs a little ahead or behind, and bristles at
   * the rim of a stroke skip and fill in late — a dry-brush edge. Thresholding
   * the field at k gives the mask for any frame, and the band just ahead of
   * the threshold is the wet fringe.
   */
  function brushField(seed, n) {
    return fieldOf('b:' + seed + ':' + n, () => {
      const fw = 324,
        fh = 576,
        f = new Float32Array(fw * fh).fill(9),
        r = rng(seed),
        band = fh / n,
        dur = 0.52,
        stag = 0.4 / Math.max(1, n - 1),
        bristles = 30;
      for (let j = 0; j < n; j++) {
        const sj = seedOf(seed, 'b', j),
          y0 = (j + 0.5) * band + r.range(-0.1, 0.1) * band,
          slope = r.range(-0.06, 0.06),
          dir = j % 2 ? -1 : 1,
          half = band * r.range(0.74, 0.92),
          start = j * stag;
        const ya = Math.max(0, Math.floor(y0 - half - fw * 0.05)),
          yb = Math.min(fh - 1, Math.ceil(y0 + half + fw * 0.05));
        for (let y = ya; y <= yb; y++)
          for (let x = 0; x < fw; x++) {
            const cy = y0 + slope * (x - fw / 2) + Math.sin(x * 0.021 + j * 1.7) * band * 0.05,
              v = (y - cy) / half;
            if (v < -1 || v > 1) continue;
            const u = dir > 0 ? x / fw : 1 - x / fw,
              av = Math.abs(v),
              rim = av > 0.7 ? (av - 0.7) / 0.3 : 0;
            const lag = (noise1(v * bristles * 0.45 + 40, sj) - 0.5) * 0.2 + (noise1(v * bristles * 2.1, sj + 1) - 0.5) * 0.06 - (1 - av * av) * 0.05;
            const dry = rim > 0 && noise2(x * 0.035, v * bristles * 1.6, sj + 2) < rim * 0.9 ? 0.3 + rim * 0.4 : 0;
            const t = start + dur * (0.06 + u * 0.88 + lag) + dry,
              i = y * fw + x;
            if (t < f[i]) f[i] = t;
          }
      }
      for (let i = 0; i < f.length; i++) f[i] = clamp(f[i], 0.004, 0.9 + 0.09 * ihash((i % fw) >> 2, Math.floor(i / fw) >> 2, 3, seed)); // paint soaks into whatever is left
      return { f, fw, fh, mask: scratch(fw, fh), fringe: scratch(fw, fh) };
    });
  }
  const transitions = {
    /** A hard cut. It lasts no time at all (see cutSeconds), so render() never gets here: the new scene is simply there. */
    cut(ctx, B) {
      ctx.drawImage(B, 0, 0, W, H);
    },
    /** Angled soft wipe; opts.bands paints colour bands ahead of the reveal. */
    wipe(ctx, B, env) {
      const o = env.opts,
        ang = o.angle == null ? -0.32 : o.angle,
        feather = o.feather == null ? 90 : o.feather,
        bands = o.bands || [],
        bw = o.bandWidth || 150;
      const dx = Math.cos(ang),
        dy = Math.sin(ang),
        proj = [0, W * dx, H * dy, W * dx + H * dy],
        lo = Math.min(...proj),
        hi = Math.max(...proj);
      const pos = lerp(lo - 10, hi + feather + bands.length * bw + 10, env.k),
        a = pos - bands.length * bw;
      const half = (c, v) => {
        c.save();
        c.rotate(ang);
        c.fillRect(-4000, -4000, 4000 + v, 8000);
        c.restore();
      };
      reveal(
        ctx,
        B,
        env,
        m => {
          m.fillStyle = grad.linear(m, dx * (a - feather), dy * (a - feather), dx * a, dy * a, ['rgba(0,0,0,1)', 'rgba(0,0,0,0)']);
          m.fillRect(0, 0, W, H);
        },
        {
          single: true,
          under: c => {
            for (let i = 0; i < bands.length; i++) {
              c.fillStyle = bands[i];
              half(c, pos - i * bw);
            }
          },
        },
      );
    },
    /** Circular iris from a focal point, optional glowing ring. */
    iris(ctx, B, env) {
      const o = env.opts,
        cx = o.x == null ? W / 2 : o.x,
        cy = o.y == null ? H * 0.46 : o.y,
        feather = o.feather == null ? 40 : o.feather;
      const R = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) + feather + 20,
        r = R * env.k;
      reveal(
        ctx,
        B,
        env,
        m => {
          m.fillStyle = grad.radial(m, cx, cy, Math.max(0, r - feather), Math.max(0.01, r), ['rgba(0,0,0,1)', 'rgba(0,0,0,0)']);
          m.fillRect(0, 0, W, H);
        },
        {
          single: true,
          over: c => {
            if (!o.ring) return;
            c.save();
            c.globalAlpha = Math.sin(env.k * PI);
            c.strokeStyle = o.ring;
            c.lineWidth = o.ringWidth || 14;
            shadow(c, o.ring, o.ringGlow || 0);
            shapes.circle(c, cx, cy, Math.max(0, r - feather * 0.5));
            c.stroke();
            c.restore();
          },
        },
      );
    },
    /** Organic noise-threshold dissolve, computed on a small field and upscaled. */
    dissolve(ctx, B, env) {
      const F = noiseField(env.seed, env.opts.scale || 0.045),
        band = env.opts.band || 0.12,
        th = lerp(-band, 1 + band, env.k),
        d = F.img.data,
        f = F.f;
      for (let i = 0, j = 3; i < f.length; i++, j += 4) d[j] = 255 * (1 - smooth(clamp((f[i] - (th - band)) / (2 * band))));
      F.x.putImageData(F.img, 0, 0);
      reveal(ctx, B, env, m => m.drawImage(F.c, 0, 0, W, H), { single: true });
    },
    /** Broad brush strokes paint the new scene on, bristles first. opts.wet adds a wet pigment fringe. */
    brush(ctx, B, env) {
      const o = env.opts,
        F = brushField(env.seed, o.strokes || 6),
        f = F.f,
        soft = 0.014,
        lead = 0.045,
        k = lerp(-soft, 1 + soft, env.k);
      const md = F.mask.img.data,
        fd = F.fringe.img.data,
        wet = o.wet ? parseColor(o.wet) : null,
        wa = wet ? 255 * (o.wetAlpha == null ? 0.5 : o.wetAlpha) * (1 - smooth(prog(env.k, 0.72, 1))) : 0;
      for (let i = 0, j = 0; i < f.length; i++, j += 4) {
        md[j + 3] = 255 * clamp((k - f[i]) / soft + 0.5);
        if (wet) {
          fd[j] = wet[0];
          fd[j + 1] = wet[1];
          fd[j + 2] = wet[2];
          fd[j + 3] = wa * clamp((k + lead - f[i]) / lead);
        }
      }
      F.mask.x.putImageData(F.mask.img, 0, 0);
      reveal(ctx, B, env, m => m.drawImage(F.mask.c, 0, 0, W, H), {
        single: true,
        under: wet
          ? c => {
              F.fringe.x.putImageData(F.fringe.img, 0, 0);
              c.save();
              c.imageSmoothingEnabled = true;
              c.globalCompositeOperation = o.wetBlend || 'multiply';
              c.drawImage(F.fringe.c, 0, 0, W, H);
              c.restore();
            }
          : null,
      });
    },
    /** The top sheet is torn away: fibrous white rim plus a cast shadow. */
    tear(ctx, B, env) {
      const o = env.opts,
        k = env.k,
        tilt = o.tilt == null ? 0.16 : o.tilt,
        jag = o.jag || 70,
        rim = o.rim || 16,
        x0 = lerp(-320, W + 320, k);
      const edge = [],
        edge2 = [];
      for (let y = -24; y <= H + 24; y += 14) {
        const x =
          x0 +
          (y - H / 2) * tilt +
          (fbm2(y * 0.0045, 1.7, { octaves: 4, seed: env.seed }) - 0.5) * 2 * jag +
          (noise1(y * 0.11, env.seed + 5) - 0.5) * 12;
        edge.push([x, y]);
        edge2.push([x + rim * (0.5 + noise1(y * 0.05, env.seed + 9)) + (noise1(y * 0.3, env.seed + 3) - 0.5) * 6, y]);
      }
      const left = c => {
        c.beginPath();
        c.moveTo(-40, -40);
        edge.forEach(p => c.lineTo(p[0], p[1]));
        c.lineTo(-40, H + 40);
        c.closePath();
      };
      const right = c => {
        c.beginPath();
        c.moveTo(W + 40, -40);
        edge.forEach(p => c.lineTo(p[0], p[1]));
        c.lineTo(W + 40, H + 40);
        c.closePath();
      };
      reveal(
        ctx,
        B,
        env,
        m => {
          m.fillStyle = '#000';
          left(m);
          m.fill();
        },
        {
          single: true,
          over: c => {
            c.save();
            left(c);
            c.clip();
            shadow(c, o.shadow || 'rgba(20,14,8,.45)', 34, -12, 6);
            c.fillStyle = '#000';
            right(c);
            c.fill();
            c.restore(); // shadow cast on the new scene
            c.fillStyle = o.paper || '#f6f1e7'; // torn paper core
            c.beginPath();
            edge.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
            for (let i = edge2.length - 1; i >= 0; i--) c.lineTo(edge2[i][0], edge2[i][1]);
            c.closePath();
            c.fill();
          },
        },
      );
    },
    /** The pictures move: the incoming one pushes the outgoing one off the frame toward opts.dir (left right up down). */
    push(ctx, B, env) {
      travel(ctx, B, env, true);
    },
    /** The incoming picture slides in from the opposite side of opts.dir and comes to rest over the outgoing one, which holds still. */
    slide(ctx, B, env) {
      travel(ctx, B, env, false);
    },
  };
  // ── transitions that MOVE the pictures (push, slide; modules/morph.js adds match and morph) ──
  // A mask leaves every pixel where its scene put it; these carry whole pictures across the frame. Three things follow, and
  // env.carry() tells the engine about them: the layout QA judges the incoming scene's labels where the move has put them,
  // the captions travel with the picture they belong to, and over-layer tracks are held out of both pictures and drawn once
  // on top (modules/tracks.js reads `moves`). A style whose sheet has a border of its own (blueprint, woodcut, …: env.frame
  // px deep) keeps the border on the lens: only the picture inside it travels, and the border crossfades to the new scene's.
  const TRAVEL = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  /** Draw `src` (a full-frame canvas) at whole-device-pixel offset (dx, dy), only its part inside the sheet border m. */
  function blitInside(ctx, src, dx, dy, m) {
    if (!m) return ctx.drawImage(src, dx, dy, W, H);
    const k = src.width / W;
    ctx.drawImage(src, m * k, m * k, (W - 2 * m) * k, (H - 2 * m) * k, m + dx, m + dy, W - 2 * m, H - 2 * m);
  }
  /** Clip ctx to the inside (inner: true) or to the ring (inner: false) of a sheet border m px deep. */
  function clipSheet(ctx, m, inner) {
    ctx.beginPath();
    if (!inner) ctx.rect(0, 0, W, H);
    ctx.rect(m, m, W - 2 * m, H - 2 * m);
    ctx.clip(inner ? 'nonzero' : 'evenodd');
  }
  /** The new scene's border fades in over the old one's while the pictures inside it move (a framed style only). */
  function borderFade(ctx, B, env) {
    if (!env.frame || env.k <= 0) return;
    ctx.save();
    clipSheet(ctx, env.frame, false);
    ctx.globalAlpha = clamp(env.k);
    ctx.drawImage(B, 0, 0, W, H);
    ctx.restore();
  }
  /** push (both pictures travel) and slide (the new one travels over the old). */
  function travel(ctx, B, env, both) {
    // `soft` (0…1; modules/tension.js sets it on a cut in a calm stretch): the pictures travel only (1 − soft) of the way
    // and the new one fades in over the move — a short push that dissolves, so a calm cut changes less of the frame
    const soft = clamp(+env.opts.soft || 0),
      d = TRAVEL[env.opts.dir || 'left'] || TRAVEL.left,
      m = env.frame,
      span = (d[0] ? W - 2 * m : H - 2 * m) * (1 - soft),
      dev = B.width / W || 1,
      snap = v => Math.round(v * dev) / dev, // whole device pixels: a fractional blit is resampled (blurred, and ~6× the cost on a CPU)
      k = clamp(env.k),
      ox = both ? snap(d[0] * span * k) : 0,
      oy = both ? snap(d[1] * span * k) : 0,
      ix = snap(-d[0] * span * (1 - k)),
      iy = snap(-d[1] * span * (1 - k));
    const A = both ? env.outgoing() : null,
      fade = soft > 0 ? ease.ioSine(clamp(k / (0.2 + 0.6 * soft))) : 1; // the new picture's opacity: 1 as written
    ctx.save();
    if (m) clipSheet(ctx, m, true);
    if (A) blitInside(ctx, A, ox, oy, m);
    else if (env.opts.shadow !== false && k < 1) {
      // slide: the arriving sheet casts a soft shadow on the one it covers, just ahead of its leading edge
      const ex = d[0] < 0 ? m + ix : m + span + ix, // the leading edge of the arriving sheet
        ey = d[1] < 0 ? m + iy : m + span + iy,
        sw = 46,
        s = d[0] || d[1], // the shadow falls ahead of it, on the sheet it covers
        g = d[0] ? grad.linear(ctx, ex, 0, ex + s * sw, 0, ['rgba(0,0,0,.26)', 'rgba(0,0,0,0)']) : grad.linear(ctx, 0, ey, 0, ey + s * sw, ['rgba(0,0,0,.26)', 'rgba(0,0,0,0)']);
      ctx.fillStyle = g;
      ctx.globalAlpha = Math.min(1, (1 - k) * 6) * fade * (1 - soft); // a soft slide barely moves: no edge to shade
      if (d[0]) ctx.fillRect(s > 0 ? ex : ex - sw, 0, sw, H);
      else ctx.fillRect(0, s > 0 ? ey : ey - sw, W, sw);
      ctx.globalAlpha = 1;
    }
    if (fade < 1) ctx.globalAlpha = fade;
    blitInside(ctx, B, ix, iy, m);
    ctx.globalAlpha = 1;
    ctx.restore();
    borderFade(ctx, B, env);
    env.carry([1, 0, 0, 1, ix, iy], [1, 0, 0, 1, ox, oy]);
    if (qa.on) {
      // where the incoming scene shows: its sheet, moved (the layout QA judges a label's contrast where that covers it)
      const L = env.layer(0);
      L.fillStyle = '#000';
      L.fillRect(Math.max(m, m + ix), Math.max(m, m + iy), W - 2 * m - Math.abs(ix), H - 2 * m - Math.abs(iy));
      env.reveal(L.canvas);
    }
  }
  transitions.push.moves = transitions.slide.moves = true; // modules/tracks.js: hold the over tracks out of both pictures
  transitions.push.sfx = { fx: 'whoosh', gain: 0.6, pitch: 0.9 }; // director.js suggestSfx: the cut's own sound, on top of the style's
  transitions.slide.sfx = { fx: 'whoosh', gain: 0.5, pitch: 1.15 };
  // Heavy one-off precomputation, so it can happen before the transition is on screen.
  transitions.brush.prepare = (seed, o) => brushField(seed, o.strokes || 6);
  transitions.dissolve.prepare = (seed, o) => noiseField(seed, o.scale || 0.045);

  // ══════════════════════════ 10. scenes, player, UI ════════════════════════
  let meta = {},
    video = null,
    style = null,
    scenes = [],
    beats = [],
    words = null,
    capWords = null, // the words the captions show: `words`, less the scenes whose captions are off (Reel.internals.captionsOff)
    canvas = null,
    mctx = null,
    wrap = null;
  const buffers = [],
    ui = {},
    clock = { t0: 0, p0: 0 };

  /** Register a style module. Every style implements the same interface. */
  const STYLE_API = ['id', 'palette', 'fonts', 'background', 'texture', 'decorate', 'character', 'titleStyle', 'transition', 'sfxPalette', 'paint'];
  Reel.styles = Reel.styles || {};
  Reel.style = def => {
    const missing = STYLE_API.filter(k => def[k] == null && !(k === 'texture' && def.identity)); // identity + accent may stand in for texture
    if (missing.length) throw new Error(`style "${def.id || '?'}" is missing: ${missing.join(', ')}`);
    if (!def.character.draw || Object.keys(def.character.poses || {}).length < 5)
      throw new Error(`style "${def.id}" needs character.draw and at least 5 poses`);
    // Optional: textureMode ('static' | 'live', the style's default for //@texture) and the identity / accent pair.
    if (def.textureMode != null && def.textureMode !== 'static' && def.textureMode !== 'live')
      throw new Error(`style "${def.id}": textureMode must be 'static' or 'live' — got ${JSON.stringify(def.textureMode)}`);
    if (!def.identity !== !def.accent) throw new Error(`style "${def.id}" needs both identity(ctx, env) and accent(ctx, t, amount, env), or neither`);
    // A split style without the classic entry point still answers texture(ctx, t) — the whole texture at full accent — for
    // whatever calls it directly. The engine itself draws identity and accent (Reel.texture.draw).
    if (!def.texture) def.texture = (ctx, t) => Reel.texture.classic(def, ctx, t);
    if (instance) {
      // a world's own copy of a style (modules/worlds.js: a world with a palette of its own): build.py loads the style's
      // source once more between Reel.styleInstance(key, palette) and Reel.styleInstance(null), so everything the style
      // read from Reel.palette while it was made is that world's
      def.key = instance.key;
      def.__palette = instance.palette;
      Reel.styles[instance.key] = def;
      return def;
    }
    Reel.styles[def.id] = def;
    return def;
  };
  let instance = null; // the world copy being registered (see Reel.styleInstance), or null
  /**
   * Reel.styleInstance(key, palette) … the style's source … Reel.styleInstance(null): register the style in between under
   * `key` ('pixel@arctic') instead of its id, made with `palette` (a //@palette value as build.py resolves it; null: the
   * style's own colours) as Reel.palette. Only build.py writes these lines, around a world that carries its own palette.
   */
  Reel.styleInstance = (key, palette) => {
    if (key == null) {
      instance = null;
      Reel.palette = PALETTE;
      return;
    }
    if (typeof key !== 'string' || !key) throw new Error('Reel.styleInstance(key, palette): the key must be a name such as "pixel@arctic"');
    instance = { key, palette: resolvePalette(palette) };
    Reel.palette = instance.palette;
  };
  /** Register the video (called once by the scene file). */
  Reel.video = def => {
    // Authoring shorthand: a scene may carry its own `title` string and a single `block`; both are folded into the
    // classic shape (video.titles[], scene.blocks[]) here, so everything downstream sees one format.
    if (def && Array.isArray(def.scenes)) {
      const titles = Array.isArray(def.titles) ? def.titles.slice() : [];
      def.scenes.forEach((s, i) => {
        if (!s || typeof s !== 'object') return;
        if (typeof s.title === 'string') {
          if (titles[i] == null) titles[i] = s.title;
          s.title = undefined;
        } else if (s.title && s.title.text != null && titles[i] == null) titles[i] = s.title;
        if (s.block && !s.blocks) s.blocks = [s.block];
      });
      if (!Array.isArray(def.titles)) for (let i = 0; i < def.scenes.length; i++) if (titles[i] == null) titles[i] = '';
      def.titles = titles;
    }
    Reel._video = def;
    return def;
  };

  // ── narration timing: words per scene and word anchors ───────────────────
  const normWord = w =>
    String(w)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '');
  /** The words spoken in scene i, in scene-local seconds: [{ w, key, t0, t1 }]. Empty without a narration manifest. */
  const sceneWords = i => {
    const sc = NARRATION && NARRATION.scenes[i];
    if (!sc) return [];
    if (!sc._w) sc._w = normWords(sc.words).map(x => ({ w: x.w, key: normWord(x.w), t0: +(x.t0 - STARTS[i]).toFixed(3), t1: +(x.t1 - STARTS[i]).toFixed(3) }));
    return sc._w;
  };
  /**
   * The phonemes spoken in scene i, scene-local: [{ p, t0, t1 }] — espeak-ng's mnemonics, as `reely narrate` aligned them
   * (tools/align.py). Empty without them (an older manifest, --estimate without espeak): the mouth then reads the letters.
   */
  const scenePhones = i => {
    const sc = NARRATION && NARRATION.scenes[i];
    if (!sc || !Array.isArray(sc.phones)) return [];
    if (!sc._p) sc._p = sc.phones.map(x => ({ p: String(x[0]), t0: +(x[1] - STARTS[i]).toFixed(3), t1: +(x[2] - STARTS[i]).toFixed(3) }));
    return sc._p;
  };
  /**
   * The factor scene i's default timings shrink by — S.timeScale. 1 for a full-length scene; shortScale(its length) for
   * a short beat; and less again when the scene paces its own narration tighter than the usual lead (`lead` or
   * `pace: 'tight'` next to `say`, which `reely narrate` writes into the manifest as scenes[i].lead): the cut and the
   * title then arrive in the time the first word leaves them (never faster than ¼ of the usual: a title still pops).
   */
  function timeScale(i) {
    const sc = NARRATION && NARRATION.scenes[i],
      k = shortScale(DURS[i]);
    if (!sc || sc.lead == null) return k;
    const w = sceneWords(i)[0];
    return Math.min(k, clamp(Math.min(+sc.lead, w ? w.t0 : Infinity) / 0.9, 0.25, 1));
  }
  /**
   * A time inside scene i, in scene-local seconds. Numbers pass through. Strings anchor to the narration:
   *   '@gravity'        when the word "gravity" starts          '@gravity#2'   its second occurrence
   *   '@tiny molecules' when the phrase starts                  '@gravity+0.4' / '@gravity-0.2'   with an offset
   *   '@start' '@end'   the scene's first and last instant      '@gravity.end' when the word (or phrase) ends
   * The canonical form is @phrase[#n][.end][±seconds]; `#n` and `.end` are read in either order ('@gravity#2.end' is
   * '@gravity.end#2'). '@"beat"' — a quoted phrase — is always the spoken word, never an anchor head such as '@beat'.
   * An anchor that names a word the scene never says throws — a re-recorded narration cannot silently drop an event —
   * and so does one that cannot be read: one line with the scene, the anchor as written and the spelling that works.
   */
  function timeOf(i, spec) {
    if (typeof spec === 'number') return spec;
    if (spec == null) return 0;
    const str = String(spec).trim();
    if (str[0] !== '@') {
      if (isFinite(+str)) return +str;
      const g = /^(\d+)\s*:\s*(.+)$/.exec(str);
      if (g) throw new Error(`scene ${i + 1}: cannot read the time ${quote(spec)} — a time inside a scene is scene-local: write ${quote(g[2]).replace(/"/g, "'")}${+g[1] !== i + 1 ? `, or move it into scene ${+g[1]}` : ''} (the form 'N:…' names a scene from the video level: tracks, mix lanes, an sfx without \`scene\`)`);
      throw new Error(`scene ${i + 1}: cannot read the time ${quote(spec)} — use seconds or a word anchor such as '@gravity'`);
    }
    return anchorTime(i, str, spec);
  }

  // ── anchors: the parser, the head registry, global time specs ────────────
  // One grammar for every time written as a string. The parts of '@phrase#2.end+0.3' are peeled off the END of the
  // string — the offset first, then '#n' and '.end' in whichever order they were written — and what is left is the
  // phrase, which may itself hold any punctuation ('@thirty-seven', '@U.S.', '@number #1 hit'): matching ignores it.
  // A phrase that then matches nothing is read a second, forgiving time (respell) to say what the author meant.
  const HEADS = Object.create(null), // name → fn(arg, ctx): anchor heads registered by modules ('beat', 'bar', …)
    RESERVED = Object.create(null), // name → why '@name' cannot resolve in this build (its module is not loaded)
    FORM = '@phrase[#n][.end][±seconds]',
    quote = v => JSON.stringify(v),
    signed = v => (v < 0 ? '-' : '+') + +Math.abs(v).toFixed(3),
    spell = (phrase, nth, edge, off) => `@${phrase}${nth ? '#' + nth : ''}${edge === 'end' ? '.end' : ''}${off ? signed(off) : ''}`,
    keysOf = phrase => phrase.split(/\s+/).map(normWord).filter(Boolean),
    bare = w => String(w).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''),
    EDGE_WORDS = { ends: 'end', ending: 'end', stop: 'end', finish: 'end', done: 'end', last: 'end', e: 'end', starts: 'start', begin: 'start', beginning: 'start', first: 'start', s: 'start' }; // prettier-ignore
  RESERVED.beat = "needs a beat grid — no module of this build provides '@beat' (modules/beats.js does, from the score's tempo or a //@beats manifest)";
  RESERVED.bar = "needs a beat grid — no module of this build provides '@bar' (modules/beats.js does, from the score's tempo or a //@beats manifest)";
  /** Edit distance between two short strings. */
  function lev(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let x = 1; x <= a.length; x++) {
      const next = [x];
      for (let y = 1; y <= b.length; y++) next[y] = Math.min(row[y] + 1, next[y - 1] + 1, row[y - 1] + (a[x - 1] === b[y - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  }
  const edgeLike = w => (w === 'end' || w === 'start' ? w : EDGE_WORDS[w] || (lev(w, 'end') <= 1 ? 'end' : lev(w, 'start') <= 2 ? 'start' : ''));
  /**
   * The syntax of an anchor, without looking at any narration: '@phrase#2.end+0.3' →
   * { phrase, quoted, nth (null when not written), edge ('' | 'end' | 'start'), off, near (what follows a '~', or null) }
   * — or { error, fix } for what can never be right: no word at all, a sign with no seconds, '#0'.
   */
  function parseAnchor(str) {
    let s = String(str).trim().slice(1),
      m;
    const p = { phrase: '', quoted: false, nth: null, edge: '', off: 0, near: null };
    if ((m = /\s*([+-])\s*(\d*\.?\d+)\s*$/.exec(s))) {
      p.off = (m[1] === '-' ? -1 : 1) * +m[2];
      s = s.slice(0, m.index);
    } else if ((m = /\s*([+-])\s*$/.exec(s)) && s.slice(0, m.index).trim()) {
      const base = '@' + s.slice(0, m.index).trim(),
        q = parseAnchor(base), // the rest, in the canonical order where it reads cleanly
        canon = q.error || q.quoted || q.near != null ? base : spell(q.phrase, q.nth, q.edge, q.off);
      return { error: `the '${m[1]}' has no seconds after it`, fix: q.off ? `'${canon}'` : `'${canon}' or '${canon}${m[1]}0.3'` };
    }
    const cut = s.indexOf('~'); // '@beat~@word': the head's event nearest to another time; the offset peeled above is the whole anchor's
    if (cut >= 0) {
      p.near = s.slice(cut + 1).trim();
      s = s.slice(0, cut);
      if (!p.near) return { error: "nothing follows the '~'", fix: `'@${s.trim() || 'beat'}~@word'` };
    }
    for (;;) {
      if (p.nth == null && (m = /\s*#(\d+)\s*$/.exec(s))) p.nth = +m[1];
      else if (!p.edge && (m = /\s*\.(end|start)\s*$/i.exec(s))) p.edge = m[1].toLowerCase();
      else break;
      s = s.slice(0, m.index);
    }
    s = s.trim();
    if ((m = /^(["'“‘])(.*)(["'”’])$/.exec(s))) {
      p.quoted = true;
      s = m[2].trim();
    }
    p.phrase = s;
    if (!keysOf(s).length) return { error: 'it names no word', fix: p.off && !s ? `'@start${signed(p.off)}'` : null };
    if (p.nth === 0) return { error: 'occurrences are counted from 1', fix: `'${spell(s, 0, p.edge, p.off)}' (the first) or '${spell(s, 2, p.edge, p.off)}'` };
    return p;
  }
  /**
   * A second, forgiving reading of an anchor that did not resolve: is it one of the spellings people write for the
   * canonical form? → { what: what is wrong, fixes: [the canonical spelling(s) it probably stands for] }, or null.
   */
  function respell(s) {
    const offs = [],
      nths = [],
      edges = [],
      odd = [];
    let m,
      late = false; // an offset with something written after it
    for (let n = 0; ; n++) {
      if ((m = /\s*([+-])\s*(\d+(?:[.,]\d+)?|[.,]\d+)\s*(ms|s|secs?|seconds?)?\s*$/i.exec(s))) {
        const unit = (m[3] || '').toLowerCase();
        offs.push(((m[1] === '-' ? -1 : 1) * +m[2].replace(',', '.')) / (unit === 'ms' ? 1000 : 1));
        if (unit) odd.push(`an offset is plain seconds, without a unit ('${m[3]}')`);
        else if (m[2].includes(',')) odd.push('the decimal mark of an offset is a point');
        if (n) late = true;
      } else if ((m = /\s*#\s*(\d+)\s*$/.exec(s))) {
        nths.push(+m[1]);
        if (/#\s/.test(m[0])) odd.push("'#' and its number are written together ('#2')");
      } else if ((m = /\s*\.\s*([a-z]+)\s*$/i.exec(s)) && edgeLike(m[1].toLowerCase())) {
        const e = edgeLike(m[1].toLowerCase());
        edges.push(e);
        if (m[1].toLowerCase() !== e) odd.push(`'.${m[1]}' is not a modifier (there are '.end' and '.start')`);
        else if (/\.\s/.test(m[0])) odd.push(`'.${e}' is written without a space after the point`);
      } else break;
      s = s.slice(0, m.index);
    }
    const phrase = s.trim(),
      end = edges.includes('end') ? 'end' : '',
      off = offs.reduce((a, b) => a + b, 0);
    let what = '',
      fixes = [spell(phrase, nths[0], end, off)];
    if (offs.length > 1) what = `it has ${offs.length} offsets (${offs.slice().reverse().map(signed).join(' and ')})`;
    else if (nths.length > 1) {
      what = `it has ${nths.length} occurrence numbers (${nths.slice().reverse().map(k => '#' + k).join(' and ')})`; // prettier-ignore
      fixes = nths.slice().reverse().map(k => spell(phrase, k, end, off)); // prettier-ignore
    } else if (edges.length > 1) {
      what = new Set(edges).size > 1 ? "it says both '.start' and '.end'" : `'.${edges[0]}' is written more than once`;
      if (new Set(edges).size > 1) fixes.push(spell(phrase, nths[0], '', off));
    } else if (odd.length) what = odd[0];
    else if (late) what = `the offset ${signed(offs[0])} must come last`;
    return what && phrase ? { what, fixes } : null;
  }
  /** Where a phrase (its normalised words) starts in scene i: the word index of every occurrence. */
  function occurrences(i, want) {
    const ws = sceneWords(i),
      at = [];
    for (let a = 0; want.length && a + want.length <= ws.length; a++) if (want.every((k, j) => ws[a + j].key === k)) at.push(a);
    return at;
  }
  /** Up to three things scene i does say that are close to a phrase which it does not: the same stem ("float" in floats / floating), then by edit distance. */
  function closest(i, want) {
    const ws = sceneWords(i),
      n = want.length,
      found = [];
    for (let a = 0; n && a + n <= ws.length; a++) {
      let d = 0;
      for (let j = 0; j < n; j++) {
        const k = ws[a + j].key,
          w = want[j],
          short = Math.min(k.length, w.length),
          long = Math.max(k.length, w.length);
        let same = 0;
        while (same < short && k[same] === w[same]) same++;
        d += k === w ? 0 : same >= Math.max(3, Math.ceil(short * 0.6)) ? 0.5 : lev(w, k) <= (long <= 4 ? 1 : long <= 8 ? 2 : 3) ? lev(w, k) : 99;
      }
      const text = ws.slice(a, a + n).map(x => bare(x.w)).join(' '); // prettier-ignore
      if (d < 99 && !found.some(f => f.text.toLowerCase() === text.toLowerCase())) found.push({ d, a, text });
    }
    return found.sort((x, y) => x.d - y.d || x.a - y.a).slice(0, 3).map(f => f.text); // prettier-ignore
  }
  /** The error for a phrase that scene i does not say (or not that often): what was meant, or what is close. */
  function notSaid(i, p, str, raw, hits) {
    const where = `scene ${i + 1}: `,
      ws = sceneWords(i),
      want = keysOf(p.phrase),
      loose = respell(str.slice(1));
    if (loose) {
      const tries = loose.fixes.map(f => {
        try {
          anchorTime(i, f, f);
          return '';
        } catch (e) {
          return e.message.replace(/^scene \d+: /, '');
        }
      });
      const good = loose.fixes.filter((f, n) => !tries[n]);
      return new Error(
        `${where}cannot read the anchor ${quote(raw)} — ${loose.what} — ` +
          (good.length ? `did you mean ${good.map(f => `'${f}'`).join(' or ')}? (the form is ${FORM})` : `the form is ${FORM}, but '${loose.fixes[0]}' does not resolve either: ${tries[0]}`),
      );
    }
    let hint = '';
    if (hits.length) hint = ` — ${quote(p.phrase)} is said ${hits.length === 1 ? 'once' : hits.length + ' times'} in this scene, so there is no #${p.nth} (${hits.length === 1 ? `write '${spell(p.phrase, 0, p.edge, p.off)}'` : `use #1–#${hits.length}`})`;
    else {
      const near = closest(i, want),
        others = [];
      for (let j = 0; j < SCENES; j++) if (j !== i && occurrences(j, want).length) others.push(j + 1);
      if (!ws.length) hint = ' — this scene says nothing';
      else if (near.length) hint = ` — closest: ${near.map(w => `'@${w}'`).join(', ')}`;
      else if (want.length > 1 && want.every(k => ws.some(x => x.key === k))) hint = ' — its words are all said, but not next to each other in this order';
      if (others.length) hint += ` — scene ${others.join(' and ')} say${others.length > 1 ? '' : 's'} it: an anchor hears only the words of its own scene`;
      const low = p.phrase.toLowerCase();
      if (!p.quoted && low !== p.phrase && (low === 'start' || low === 'end' || low in HEADS || low in RESERVED)) hint += ` — the anchor head is written in lower case: '@${low}'`;
    }
    return new Error(`${where}the word anchor ${quote(raw)} matches nothing in its narration "${ws.map(x => x.w).join(' ')}"${hint}`);
  }
  /** A registered head's time: its n-th event, or — after a '~' — the one of its events nearest to `near`. */
  function headTime(i, name, arg, p, raw, near) {
    const where = i == null ? '' : `scene ${i + 1}: `,
      here = i == null ? 'the video' : 'this scene',
      fn = HEADS[name],
      word = `the spoken word ${quote(name)} is '@"${name}"${p.nth != null ? '#' + p.nth : ''}${p.edge ? '.' + p.edge : ''}${p.off ? signed(p.off) : ''}'`;
    if (!fn) throw new Error(`${where}the anchor ${quote(raw)} ${RESERVED[name]} — ${word}`);
    const ctx = k => ({ i, DURS, STARTS, DURATION, nth: k, n: k, end: p.edge === 'end', off: p.off, words: i == null ? [] : sceneWords(i), near, spec: raw }),
      num = v => typeof v === 'number' && isFinite(v);
    let t;
    if (near == null) t = fn(arg, ctx(p.nth || 1));
    else if (typeof fn.near === 'function') t = fn.near(near, arg, ctx(1));
    else
      for (let k = 1; k <= 20000; k++) {
        const v = fn(arg, ctx(k));
        if (!num(v)) break;
        if (t === undefined || Math.abs(v - near) < Math.abs(t - near)) t = v; // a tie keeps the earlier event
      }
    if (num(t)) return t;
    let count = 0;
    while (count < 20000 && num(fn(arg, ctx(count + 1)))) count++;
    const says = i != null && sceneWords(i).some(w => w.key === name); // the quoted form helps only a scene that says the word
    throw new Error(`${where}the anchor ${quote(raw)} names nothing: ${here} has ${count ? `${count} '@${name}' event${count > 1 ? 's' : ''} (#1${count > 1 ? '–#' + count : ''})` : `no '@${name}' event`}${says ? ` — ${word}` : ''}`);
  }
  /**
   * The time of an anchor string ('@…'): scene-local seconds in scene i, or — with i == null, the video level —
   * seconds on the video's timeline. `raw` is the anchor as the author wrote it, for the messages.
   */
  function anchorTime(i, str, raw) {
    const where = i == null ? '' : `scene ${i + 1}: `,
      cannot = (what, fix, also) => new Error(`${where}cannot read the anchor ${quote(raw)} — ${what}${fix ? ` — did you mean ${fix}?` : ''}${also || ''} (the form is ${FORM})`),
      p = parseAnchor(str);
    if (i != null && !(Number.isInteger(i) && i >= 0 && i < SCENES)) throw new Error(`cannot read the anchor ${quote(raw)} in scene ${i + 1}: the video has ${SCENES} scene${SCENES > 1 ? 's' : ''}`);
    if (p.error) throw cannot(p.error, p.fix);
    const mods = (p.nth != null ? '#' + p.nth : '') + (p.edge ? '.' + p.edge : ''),
      offs = p.off ? signed(p.off) : '',
      // a head is one lower-case word, exactly ('@beat'), or '@beat:arg'. Anything else — '@Start', '@end:', '@beat drops',
      // a quoted '@"beat"' — is words of the narration, as it always was.
      hm = p.quoted ? null : /^([a-z][a-z0-9]*)(?::(\S+))?$/.exec(p.phrase),
      builtin = !!hm && !hm[2] && (hm[1] === 'start' || hm[1] === 'end'),
      head = builtin || (!!hm && (hm[1] in HEADS || hm[1] in RESERVED)),
      name = head ? hm[1] : '',
      arg = (head && hm[2]) || '';
    if (p.near != null) {
      const names = Object.keys(HEADS).concat(Object.keys(RESERVED).filter(k => !(k in HEADS)));
      if (!head || builtin) throw cannot(`'~' takes the event of an anchor head that is nearest to a time, and ${quote(p.phrase)} is not one (heads: ${names.join(', ') || 'none'})`, `'@${names[0] || 'beat'}~${p.near}${offs}'`);
      if (mods) throw cannot(`with '~' the head takes no '${mods}': the time after the '~' picks its event`, `'@${p.phrase}~${p.near}${offs}'`);
      let T = 0; // a head nobody registered fails in headTime, whatever follows the '~'
      if (HEADS[name])
        try {
          T = i == null ? timeAt(p.near) : timeOf(i, p.near);
        } catch (e) {
          // the time after the '~' failed on its own: say which anchor it belongs to, and spell a spoken-word fix in full
          const inner = /anchor ("[^"]*")/.exec(e.message);
          if (inner && inner[1] !== quote(raw)) e.message = e.message.replace(inner[0], `${inner[0]} (after the '~' of ${quote(raw)})`);
          e.message = e.message.replace(/ — the spoken word "([^"]+)" is '[^']*'$/, (m, w) => ` — the spoken word ${quote(w)} is '@${p.phrase}~${p.near.replace(new RegExp(`@${w}(?![a-z0-9])`), `@"${w}"`)}${offs}'`);
          throw e;
        }
      return Math.round((headTime(i, name, arg, p, raw, T) + p.off) * 1e6) / 1e6;
    }
    if (builtin) {
      if (mods) throw cannot(`'@${name}' is the ${i == null ? "video's" : "scene's"} ${name === 'start' ? 'first' : 'last'} instant and takes only an offset`, `'@${name}${offs}'`, ` — the spoken word ${quote(name)} is '@"${name}"${mods}${offs}'`);
      return name === 'start' ? p.off : (i == null ? DURATION : DURS[i]) + p.off;
    }
    if (head) return Math.round((headTime(i, name, arg, p, raw, null) + p.off) * 1e6) / 1e6;
    if (!NARRATION) throw new Error(`${where}the word anchor ${quote(raw)} needs a narration manifest — run \`reely narrate\` and set //@narration`);
    const want = keysOf(p.phrase);
    if (i == null) {
      // A bare word at video level is fine while exactly one scene says it; otherwise the author says which scene.
      const said = [];
      for (let j = 0; j < SCENES; j++) if (occurrences(j, want).length) said.push(j);
      if (said.length === 1) return wrapAcross(STARTS[said[0]] + globally(() => anchorTime(said[0], str, raw)));
      if (said.length) throw new Error(`cannot read the time ${quote(raw)} — scenes ${said.map(j => j + 1).join(' and ')} say ${quote(p.phrase)}: at video level name the scene, ${said.map(j => `'${j + 1}:${str}'`).join(' or ')}`);
      const loose = respell(str.slice(1)); // the same diagnosis as inside a scene: a spelling that resolves, and where
      if (loose) {
        const good = [];
        for (const f of loose.fixes) {
          const at = [];
          for (let j = 0; j < SCENES; j++)
            try {
              anchorTime(j, f, f);
              at.push(j + 1);
            } catch (e) {
              /* this scene does not say it */
            }
          if (at.length === 1) good.push(`'${f}'`);
          else for (const n of at.slice(0, 3)) good.push(`'${n}:${f}'`);
        }
        if (good.length) throw new Error(`cannot read the time ${quote(raw)} — ${loose.what} — did you mean ${good.slice(0, 4).join(' or ')}? (the form is ${FORM})`);
      }
      const near = [];
      for (let j = 0; j < SCENES && near.length < 3; j++) for (const w of closest(j, want)) near.push(`'${j + 1}:@${w}'`);
      throw new Error(`cannot read the time ${quote(raw)} — no scene says ${quote(p.phrase)}${near.length ? ` (closest: ${near.slice(0, 3).join(', ')})` : ''}; at video level a word anchor is 'N:@word', scene N counted from 1`);
    }
    const ws = sceneWords(i),
      hits = occurrences(i, want),
      a = hits[(p.nth || 1) - 1];
    if (a === undefined) throw notSaid(i, p, str, raw, hits);
    const t = +((p.edge === 'end' ? ws[a + want.length - 1].t1 : ws[a].t0) + p.off).toFixed(3);
    // loop: { narration: 'across' }: a word of the last scene said after the wrap is heard in scene 1's head — the last
    // scene's own picture is over by then (on the video's timeline the time wraps: timeAt)
    if (!GLOBAL && across() && i === SCENES - 1 && t > DURS[i] + 1e-6 && ws[a].t0 >= DURS[i] - 1e-6)
      throw new Error(`${where}the anchor ${quote(raw)} is heard after the wrap — the narration runs across the loop into scene 1 (${(t - DURS[i]).toFixed(2)} s into it), when this scene's picture is over: anchor on an earlier word, or time it on the video's timeline ('${i + 1}:${str}' wraps to scene 1's head)`);
    return t;
  }
  /** Seconds the last sentence of a //@loop on video runs past its end (loop: { narration: 'across' }; tools/across.py), else 0. */
  const across = () => (NARRATION && NARRATION.across > 0 ? +NARRATION.across : 0);
  /** A time on the video's timeline past the end of a narration that runs across the wrap is that time in the loop's head. */
  const wrapAcross = T => (across() && T > DURATION + 1e-6 ? Math.round((T - DURATION) * 1e6) / 1e6 : T);
  let GLOBAL = 0; // > 0 while a scene-local anchor is read for a time on the video's timeline (timeAt)
  const globally = fn => {
    GLOBAL++;
    try {
      return fn();
    } finally {
      GLOBAL--;
    }
  };
  /**
   * A time on the VIDEO's timeline, in global seconds — what every video-level key takes (tracks, video camera keys,
   * mix lanes, tension points, sound cues, an sfx without `scene`):
   *   12.5            seconds from the start of the video
   *   '3:@word+0.2'   scene 3 (counted from 1, as `reely preview --scene 3` counts) + a scene-local anchor
   *   '3:1.5'         1.5 s into scene 3
   *   '@start' '@end' the video's first and last instant (± an offset)
   *   '@beat#12'      the twelfth event of a registered head, counted over the whole video (ctx.i is null)
   *   '@word'         a word anchor without a scene — accepted while exactly one scene says it, an error otherwise
   */
  function timeAt(spec) {
    if (typeof spec === 'number' && isFinite(spec)) return spec;
    const str = typeof spec === 'string' ? spec.trim() : '',
      cannot = () => new Error(`cannot read the time ${typeof spec === 'string' ? quote(spec) : String(spec)} — use seconds on the video's timeline, 'N:@word' or 'N:seconds' (scene N, counted from 1), '@start' or '@end'`);
    if (str === '') throw cannot();
    if (isFinite(+str)) return +str;
    const m = /^(\d+)\s*:\s*(.+)$/.exec(str);
    if (m) {
      const n = +m[1],
        local = m[2].trim(),
        secs = /^\d+(\.\d*)?$/.test(local) ? +local : null;
      // '9:00' and '1:05' are written like a clock (minutes:seconds), but 'N:…' is scene N and the seconds into it: the
      // two readings are far apart (9 min, or scene 9's start), so a clock's two-digit seconds are refused, not guessed.
      const clock = secs !== null && /^0\d/.test(local),
        has = `the video has ${SCENES} scene${SCENES > 1 ? 's' : ''}, counted from 1`;
      if (clock && n >= 1 && n <= SCENES && secs > DURS[n - 1] + 1e-6)
        throw new Error(`cannot read the time ${quote(spec)} — ${quote(local)} is written like a clock's seconds, and scene ${n} lasts only ${+DURS[n - 1].toFixed(2)} s: for ${n} min ${secs} s on the video's timeline write seconds: ${n * 60 + secs}; for the end of scene ${n} write '${n}:@end'`);
      if (clock && n >= 1 && n <= SCENES)
        throw new Error(`cannot read the time ${quote(spec)} — ${quote(local)} is written like a clock's seconds, but 'N:…' is scene N and the seconds into it: for ${secs ? `${secs} s into scene ${n} write '${n}:${secs}'` : `the start of scene ${n} write '${n}:0' or '${n}:@start'`}; for ${n} min ${secs} s on the video's timeline write seconds: ${n * 60 + secs}`);
      if (clock || (secs !== null && secs < 60 && /^\d\d(\.\d*)?$/.test(local) && (n < 1 || n > SCENES))) throw new Error(`cannot read the time ${quote(spec)} — there is no scene ${n} (${has}), and ${quote(local)} is written like a clock's seconds: for ${n} min ${secs} s on the video's timeline write seconds: ${n * 60 + secs}`);
      if (n < 1 || n > SCENES) throw new Error(`cannot read the time ${quote(spec)} — there is no scene ${n}: ${has}`);
      // seconds past the scene's end would land in a later scene — or were meant as a clock ('4:10' = 250 s)
      if (secs !== null && secs > DURS[n - 1] + 1e-6)
        throw new Error(`cannot read the time ${quote(spec)} — scene ${n} lasts ${+DURS[n - 1].toFixed(2)} s, so ${secs} s into it is past its end: for its last instant write '${n}:@end'; for a time on the video's timeline write seconds (${secs}, or ${n * 60 + secs} for ${n} min ${secs} s)`);
      return wrapAcross(STARTS[n - 1] + globally(() => timeOf(n - 1, m[2])));
    }
    if (str[0] === '@') return anchorTime(null, str, spec);
    throw cannot();
  }
  /** Global seconds → where that is, for messages: { scene (from 1), local, spec: '3:1.5', text: 'scene 3 · 1.50 s' }. */
  function whereIs(T) {
    const t = clamp(+T || 0, 0, DURATION),
      i = sceneAt(t),
      local = +(t - STARTS[i]).toFixed(3);
    return { scene: i + 1, local, spec: `${i + 1}:${local}`, text: `scene ${i + 1} · ${local.toFixed(2)} s` };
  }
  /**
   * Global seconds of one `sfx` entry. `{ scene, at }` is scene-local and its `scene` counts from 0 (the older
   * convention, kept); without `scene`, `at` (or `t`) is a global time spec — seconds, or '3:@word' with scenes from 1.
   */
  function sfxTime(e) {
    const spec = e.at != null ? e.at : e.t;
    if (e.scene == null) return timeAt(spec);
    if (!(Number.isInteger(e.scene) && e.scene >= 0 && e.scene < SCENES))
      throw new Error(`\`scene: ${quote(e.scene)}\` is outside 0–${SCENES - 1} — in sfx \`scene\` counts from 0 (the global form counts from 1: { at: '${Number.isInteger(e.scene) ? e.scene + 1 : 1}:@word' })`);
    if (typeof spec === 'string' && /^\s*\d+\s*:/.test(spec)) throw new Error(`\`scene: ${e.scene}\` and the global time ${quote(spec)} both name a scene — keep one: { scene: ${e.scene}, at: ${quote(spec.replace(/^\s*\d+\s*:\s*/, '')).replace(/"/g, "'")} } (0-based) or { at: … } alone ('N:…', scenes from 1)`);
    return wrapAcross(STARTS[e.scene] + globally(() => timeOf(e.scene, spec)));
  }
  /**
   * The anchors written as string literals in a piece of JavaScript source, where they are an argument of S.at, S.seg,
   * S.vis, S.spring, S.keys, timeOf or timeAt: [{ call, spec }]. Best effort, for the build: a time that is computed,
   * or handed through a helper, is first read when its frame is drawn (and surfaces there). Comments, template
   * literals with `${}` and strings that are glued with `+` are skipped.
   */
  function scanAnchors(src) {
    src = String(src);
    const found = [],
      open = [], // the anchor-taking calls we are inside: { name, depth }
      n = src.length,
      METHODS = { at: 1, seg: 1, vis: 1, spring: 1, keys: 1 },
      REGEX_AFTER = /^(return|typeof|case|in|of|do|else|void|delete|throw|new|yield|await)$/;
    let depth = 0,
      id = '', // the identifier just before this position ('' once anything else was written)
      dot = false, // … and whether a '.' precedes it
      last = ''; // the last significant character
    for (let k = 0; k < n; k++) {
      const c = src[k];
      if (c === '/' && src[k + 1] === '/') {
        while (k < n && src[k] !== '\n') k++;
      } else if (c === '/' && src[k + 1] === '*') {
        k = src.indexOf('*/', k + 2);
        if (k < 0) break;
        k++;
      } else if (c === '/' && (last === '' || '(,=:[!&|?{;>'.includes(last) || (last === 'a' && REGEX_AFTER.test(id)))) {
        // a regular expression literal (a '/' where a value is expected): its quotes open no string. Never past its line.
        let cls = false,
          j = k + 1;
        for (; j < n && src[j] !== '\n' && (cls || src[j] !== '/'); j++) {
          if (src[j] === '\\') j++;
          else if (src[j] === '[') cls = true;
          else if (src[j] === ']') cls = false;
        }
        k = j;
        id = '';
        last = '/';
      } else if (c === "'" || c === '"' || c === '`') {
        let text = '',
          plain = true,
          j = k + 1;
        for (; j < n && src[j] !== c; j++) {
          if (src[j] === '\\') text += src[++j] || '';
          else {
            if (c === '`' && src[j] === '$' && src[j + 1] === '{') plain = false;
            text += src[j];
          }
        }
        let next = j + 1;
        while (next < n && /\s/.test(src[next])) next++;
        const call = open.length ? open[open.length - 1].name : '',
          t = text.trim();
        if (call && plain && last !== '+' && src[next] !== '+' && (t[0] === '@' || (call === 'timeAt' && /^\d+\s*:/.test(t))) && !found.some(f => f.call === call && f.spec === text))
          found.push({ call, spec: text });
        k = j;
        id = '';
        last = c;
      } else if (/[A-Za-z0-9_$]/.test(c)) {
        let j = k;
        while (j < n && /[A-Za-z0-9_$]/.test(src[j])) j++;
        id = src.slice(k, j);
        dot = last === '.';
        last = 'a';
        k = j - 1;
      } else if (!/\s/.test(c)) {
        if (c === '(') {
          depth++;
          if ((dot && METHODS[id]) || id === 'timeOf' || id === 'timeAt') open.push({ name: id, depth });
        } else if (c === ')') {
          while (open.length && open[open.length - 1].depth >= depth) open.pop();
          depth--;
        }
        id = '';
        last = c;
      }
    }
    return found;
  }
  // Keys whose string value is words for the screen, the voice or a name — never a time, even when it starts with
  // '@' (a handle). The block catalog's text parameters, the scene's own, and the usual names of a label.
  const TEXT_KEYS = new Set(
    'title titles say text label note badge vs value unit prefix suffix when sourceLabel axis heading caption captions thesis name id about file font handle url'.split(' '),
  );
  const TIME_KEY = /^(at|.+At|t|time|from|to|start|end|enter|land|rewind)$/;
  /**
   * Build-time audit of every time written in a video: walks the WHOLE object — every scene and the video level —
   * and resolves each string that starts with '@' (and each 'N:…' global spec where a time is expected), whatever key
   * it sits under, unless that key holds text (TEXT_KEYS). Inside a scene a time is scene-local; outside `scenes` it
   * is a global spec (Reel.timeAt). The source of every function it meets (draw, setup, a block's draw) is scanned for
   * anchor literals handed to S.at / S.seg / S.vis / S.spring / S.keys / timeOf / timeAt.
   * `problems`: lines other validators already produced — a finding one of them reported is not repeated.
   * → the problems with the new lines appended (one line each: where, what was written, what to write).
   */
  function auditAnchors(video, problems) {
    const prior = (problems || []).map(String),
      out = [],
      uses = new Map(); // function → the scenes that use it (a draw shared by scenes must resolve in one of them)
    let seen = new Set(); // the objects of the scene (or level) being walked: one spec shared by two scenes is read in both
    const related = (a, b) => a === b || (a.startsWith(b) && /[^A-Za-z0-9]/.test(a[b.length])),
      local = e => e.message.replace(/^scene \d+: /, '');
    const report = (path, msg, hint) => {
      const dup = prior.concat(out).some(l => {
        const head = l.split(': ')[0];
        return l.includes(msg) && (related(path, head) || related(head, path));
      });
      if (!dup) out.push(`${path}: ${msg}${hint || ''}`);
    };
    const isTime = (v, key, slot, i) => {
      const s = v.trim();
      if (s[0] === '@' || /^\d+\s*:\s*@/.test(s)) return true;
      // 'N:seconds' is also how a clock time looks ('9:30'): it is a time only where one is expected — at video level
      // under a key that names a time or in the time cell of a keyframe row; in a scene (where it is always a mistake)
      // only under the keys that hold nothing but times
      return /^\d+\s*:\s*-?\d*\.?\d+$/.test(s) && (i == null ? slot || TIME_KEY.test(key) : /^(at|.+At|enter)$/.test(key));
    };
    /** o: the value · path: where it is, for the message · i: its scene (null at video level) · key: the key it sits under · slot: a cell where a time is expected */
    const walk = (o, path, i, key, slot) => {
      if (typeof o === 'string') {
        if (TEXT_KEYS.has(key) || !isTime(o, key, slot, i)) return;
        try {
          if (i == null) timeAt(o);
          else timeOf(i, o);
        } catch (e) {
          // a word nobody says, under a key no time is known to live in: the '@' alone made it an anchor, and it may be a
          // handle. Say how to mark words as words. (A spelling mistake in what is plainly an anchor gets no such advice.)
          const maybeText = !slot && o.trim()[0] === '@' && !TIME_KEY.test(key) && /^[A-Za-z_$][\w$]*$/.test(key) && /matches nothing in its narration|no scene says|needs a narration manifest/.test(e.message),
            words = maybeText ? ` — if \`${key}\` holds text, not a time, say so before Reel.video: Reel.anchors.text('${key}')` : '';
          report(path, i == null ? e.message : local(e), words); // a global spec keeps the scene its error names
        }
      } else if (typeof o === 'function') {
        if (!uses.has(o)) uses.set(o, { path: path.replace(/[. ]([A-Za-z_$][\w$]*)$/, ', in $1()'), scenes: [] });
        if (i != null && !uses.get(o).scenes.includes(i)) uses.get(o).scenes.push(i);
      } else if (o && typeof o === 'object' && !seen.has(o)) {
        seen.add(o);
        if (Array.isArray(o)) {
          const table = o.length > 0 && o.every(Array.isArray); // [[time, value, ease], …]: the first cell of every row is a time
          o.forEach((x, n) => {
            if (!table) return walk(x, `${path}[${n}]`, i, key, false);
            seen.add(x);
            x.forEach((c, m) => walk(c, `${path}[${n}][${m}]`, i, key, m === 0));
          });
        } else if (Object.prototype.toString.call(o) === '[object Object]') for (const k of Object.keys(o)) walk(o[k], `${path}.${k}`, i, k, false);
      }
    };
    (Array.isArray(video.scenes) ? video.scenes : []).forEach((sc, i) => {
      if (i >= SCENES) return;
      const where = `scene ${i + 1}`;
      seen = new Set();
      if (typeof sc === 'function') return walk(sc, `${where} draw`, i, 'draw', false);
      if (!sc || typeof sc !== 'object') return;
      (Array.isArray(sc.blocks) ? sc.blocks : sc.block ? [sc.block] : []).forEach((spec, n) => walk(spec, `${where} block ${n + 1} (${spec && spec.type})`, i, 'blocks', false));
      for (const k of Object.keys(sc)) if (k !== 'blocks' && k !== 'block') walk(sc[k], `${where} ${k}`, i, k, false);
      const ti = Array.isArray(video.titles) ? video.titles[i] : null; // the older shape keeps its titles beside the scenes
      if (ti && typeof ti === 'object') walk(ti, `${where} title`, i, 'title', false);
    });
    seen = new Set();
    for (const k of Object.keys(video)) {
      const v = video[k];
      if (k === 'scenes' || k === 'titles' || k === 'captions') continue;
      if (k === 'sfx' && Array.isArray(v))
        v.forEach((e, n) => {
          if (!e || typeof e !== 'object') return;
          try {
            sfxTime(e);
          } catch (err) {
            report(`sfx[${n}]`, err.message);
          }
        });
      else if (k === 'beats') {
        // the director's overrides: a list has one entry per scene; a table keyed by beat id has no scene to hear a word in
        if (Array.isArray(v))
          v.forEach((b, i) => {
            seen = new Set();
            if (i < SCENES) walk(b, `beats[${i}]`, i, 'beats', false);
          });
      } else walk(v, k, null, k, false);
    }
    // anchors written in code: a literal handed to S.at / S.seg / … must resolve in (one of) the scene(s) the function draws
    for (const [fn, use] of uses) {
      let src = '';
      try {
        src = Function.prototype.toString.call(fn);
      } catch (e) {
        continue;
      }
      for (const a of scanAnchors(src)) {
        const tryIn = j => {
          try {
            if (a.call === 'timeAt') timeAt(a.spec);
            else timeOf(j, a.spec);
            return null;
          } catch (e) {
            return e.message;
          }
        };
        // timeOf(i, …) names its own scene, and a function outside the scenes has none: such a literal must resolve somewhere
        const where = a.call === 'timeAt' ? [null] : a.call === 'timeOf' || !use.scenes.length ? Array.from({ length: SCENES }, (_, j) => j) : use.scenes,
          errs = where.map(tryIn),
          own = where.length === 1 && where[0] != null && use.scenes.length === 1; // the one scene the path already names
        if (errs.every(Boolean))
          report(use.path, `${a.call === 'timeOf' || a.call === 'timeAt' ? a.call : 'S.' + a.call}('${a.spec}') — ${own ? errs[0].replace(/^scene \d+: /, '') : where.length > 1 ? `it resolves in none of the scenes that could read it — ${errs[0]}` : errs[0]}`);
      }
    }
    return prior.concat(out);
  }
  /**
   * Reel.anchors — the anchor grammar as an API, and the registry other modules add anchor heads to.
   *   define(name, fn)   '@name', '@name#3', '@name:arg', '@name~@word'. fn(arg, ctx) → seconds, or undefined to decline (an
   *                      error for the author). ctx = { i, DURS, STARTS, DURATION, nth (= n; 1 when not written), end, off, words,
   *                      near, spec }: with ctx.i a scene index the answer is scene-local, with ctx.i === null (a video-level
   *                      key) it is global. The engine adds the offset. '~' asks fn for #1, #2, … and keeps the nearest;
   *                      give fn.near(T, arg, ctx) to answer it directly (and to reach past the scene's own events).
   *   reserve(name, why) '@name' is a head although no module provides it yet: the build says `why` instead of
   *                      searching the narration for the spoken word.
   */
  const anchors = {
    define(name, fn) {
      if (!/^[a-z][a-z0-9]*$/.test(String(name)) || name === 'start' || name === 'end') throw new Error(`Reel.anchors.define: ${quote(name)} cannot be an anchor head — use one lower-case word other than start / end`);
      if (typeof fn !== 'function') throw new Error(`Reel.anchors.define('${name}', fn): fn must be a function (arg, ctx) → seconds`);
      HEADS[name] = fn;
      return fn;
    },
    reserve(name, why) {
      RESERVED[name] = String(why);
    },
    has: name => name in HEADS,
    heads: () => Object.keys(HEADS),
    /** The parts of an anchor string: { phrase, quoted, nth, edge, off, near, canonical }. Throws what timeOf would. */
    parse(spec) {
      const p = String(spec).trim()[0] === '@' ? parseAnchor(String(spec)) : { error: "an anchor starts with '@'" };
      if (p.error) throw new Error(`cannot read the anchor ${quote(spec)} — ${p.error}${p.fix ? ` — did you mean ${p.fix}?` : ''} (the form is ${FORM})`);
      const name = p.quoted ? `"${p.phrase}"` : p.phrase;
      return Object.assign(p, { canonical: p.near != null ? `@${name}~${p.near}${p.off ? signed(p.off) : ''}` : spell(name, p.nth, p.edge, p.off) });
    },
    /** More keys whose string values are text, not times (see TEXT_KEYS). A key named here is also a legal key of the video and of a scene (see KEYS). */
    text(...keys) {
      for (const k of keys) {
        TEXT_KEYS.add(k);
        OWN_KEYS.add(k);
      }
    },
    TEXT_KEYS,
    FORM,
    audit: auditAnchors,
    scan: scanAnchors,
    sfxTime,
    where: whereIs,
  };
  Reel.anchors = anchors;
  Reel.timeAt = timeAt;
  /** Layout QA: while `on`, the title, the captions and every block report the boxes they occupy in the current frame. */
  /**
   * Where a module re-derives a colour the style hands out (modules/colorscript.js): ink(c, S) → the S.ink that reads
   * under the frame's grade. null: the style's own, untouched.
   */
  const colorHooks = { ink: null };
  const qa = {
    on: false,
    mute: false,
    marking: false, // a render only for what it reports (Reel.marks): a style may skip pixels that report nothing (a 3D shot)
    always: false, // a module reads where the text of every frame is (modules/colorscript.js): render() collects it outside the layout QA too
    items: [],
    bake: 0, // > 0 while Reel.sprite paints a sprite
    rec: null, // S.still's bake keeps its reports here: { depth, items }
    /**
     * Report a box: { kind, scene, x, y, w, h, … } in the coordinates it is DRAWN with. It is stored where the box
     * lands in the frame (0…W × 0…H), whatever translate / rotate / scale is active on the context it is drawn into —
     * see place(). That context is `ctx`; leave it out and it is the one the report's scene is being drawn into
     * (S.ctx), so a reporter that only knows its scene is still judged where its picture is. Pass null to say "these
     * numbers are frame coordinates already". `turn` = { rot, x, y } adds a rotation of the box itself about a pivot
     * (a rotated title, a leaning actor).
     * Reports count only from a frame context: the main canvas, a transition buffer, or any canvas that covers the
     * whole frame and carries its base scale in ctx.__scale. While a sprite is painted they are dropped — a sprite has
     * its own coordinates and is painted once, not once per frame; report where it is blitted instead. The one
     * exception is S.still, whose plate IS a frame: its reports are kept with the plate and made again on every frame
     * that shows it. A report from any other canvas becomes an `offscreen` item, which `reely check` prints as a warning.
     */
    add(it, ctx, turn) {
      const to = qa.bake ? qa.rec && qa.rec.depth === qa.bake && qa.rec.items : qa.on && !qa.mute && qa.items;
      if (!to) return;
      if (ctx === undefined) ctx = (scenes[it.scene] || {}).ctx;
      if (ctx && typeof ctx.getTransform === 'function' && !qa.base(ctx)) to.push({ kind: 'offscreen', scene: it.scene, of: it.kind, text: it.text || null, x: 0, y: 0, w: 0, h: 0 });
      else to.push(ctx || turn ? qa.place(it, ctx, turn) : it);
    },
    /** The base scale [x, y] of a frame context (what render() and the transition buffers set up with setTransform(cw / W, 0, 0, ch / H, 0, 0)); null for any other canvas. */
    base(ctx) {
      const s = ctx.__scale,
        cv = ctx.canvas;
      if (typeof s !== 'number' || !(s > 0)) return null;
      if (!cv || !cv.width) return [s, s];
      return Math.abs(cv.width - s * W) < 0.5 ? [s, cv.height / H] : null; // a canvas that is not the whole frame (a sprite with its own __scale) is not a frame
    },
    /** A context's transform in frame coordinates, base scale removed: [a, b, c, d, e, f]. Identity when there is nothing to read (Node, a stub). */
    matrix(ctx) {
      if (!ctx || typeof ctx.getTransform !== 'function') return [1, 0, 0, 1, 0, 0];
      const m = ctx.getTransform(),
        [bx, by] = qa.base(ctx) || [1, 1];
      return [m.a / bx, m.b / by, m.c / bx, m.d / by, m.e / bx, m.f / by];
    },
    /**
     * Map a reported box through m — a context, or a frame matrix [a, b, c, d, e, f] — and its own `turn`, in place. Afterwards:
     *   quad         the four corners where they land, in drawing order: [[x, y] top-left, top-right, bottom-right, bottom-left]
     *   x, y, w, h   the upright bounds of the quad — what every check that knows nothing about transforms reads
     *   rot          radians the box is turned by · sx, sy: how much it is scaled along its own axes (sx < 0: mirrored)
     *   own          { x, y, w, h } as reported, in its own space — only when the transform moved it (under a camera
     *                that is the box's place in the world)
     * Under the identity the numbers are exactly the ones reported. A box that already has a quad (a still's kept
     * report) is mapped again from there.
     */
    place(it, m, turn) {
      let [a, b, c, d, e, f] = Array.isArray(m) ? m : qa.matrix(m);
      if (turn && turn.rot) {
        const co = Math.cos(turn.rot),
          si = Math.sin(turn.rot),
          px = turn.x || 0,
          py = turn.y || 0,
          re = px - co * px + si * py,
          rf = py - si * px - co * py;
        [a, b, c, d, e, f] = [a * co + c * si, b * co + d * si, c * co - a * si, d * co - b * si, a * re + c * rf + e, b * re + d * rf + f];
      }
      const src = it.quad || [[it.x, it.y], [it.x + it.w, it.y], [it.x + it.w, it.y + it.h], [it.x, it.y + it.h]];
      // Nothing in the frame moves by half the last digit a quad keeps: the report stands exactly as it was made. (Not
      // "the matrix is 1 0 0 1 0 0": a canvas keeps its matrix in single precision, so on a stage a third of the frame
      // wide the base scale does not come back as the number that went in.)
      if (Math.abs(a - 1) * W + Math.abs(c) * H + Math.abs(e) < 0.005 && Math.abs(b) * W + Math.abs(d - 1) * H + Math.abs(f) < 0.005)
        return it.quad ? it : Object.assign(it, { quad: src, rot: 0, sx: 1, sy: 1 });
      const r2 = v => Math.round(v * 100) / 100,
        quad = src.map(([x, y]) => [r2(a * x + c * y + e), r2(b * x + d * y + f)]),
        xs = quad.map(p => p[0]),
        ys = quad.map(p => p[1]),
        flip = a * d - b * c < 0,
        own = it.own || { x: it.x, y: it.y, w: it.w, h: it.h };
      it.x = Math.min(...xs);
      it.y = Math.min(...ys);
      it.w = r2(Math.max(...xs) - it.x);
      it.h = r2(Math.max(...ys) - it.y);
      it.quad = quad;
      it.rot = +((it.rot || 0) + (flip ? Math.atan2(-b, -a) : Math.atan2(b, a))).toFixed(5);
      it.sx = +((it.sx == null ? 1 : it.sx) * Math.hypot(a, b) * (flip ? -1 : 1)).toFixed(4);
      it.sy = +((it.sy == null ? 1 : it.sy) * Math.hypot(c, d)).toFixed(4);
      it.own = own;
      return it;
    },
  };
  let safeLayout = false;

  function fail(msg) {
    state.errors.push(msg);
    if (typeof document !== 'undefined' && document.body) {
      const d = document.createElement('pre');
      d.style.cssText =
        'position:fixed;inset:0;margin:0;padding:32px;background:#1b1b22;color:#ff8a80;font:16px/1.5 ui-monospace,monospace;white-space:pre-wrap;z-index:99';
      d.textContent = 'Reel: ' + msg;
      document.body.appendChild(d);
    }
    throw new Error(msg);
  }
  /**
   * An exception thrown while a frame is drawn — an anchor only draw() code reads, a block that throws — is an error of
   * the video, not a frame to skip: it goes on the page (the same overlay as a boot failure), into player.errors and
   * window.__error, and playback stops, so `reely check`, `reely render` and the live preview all end on its message.
   * Once per message: the frame loop would repeat it sixty times a second. → the error, for the caller to rethrow.
   */
  function surface(err) {
    const msg = String((err && err.message) || err);
    qa.mute = false; // the throw may have left the outgoing scene of a transition muted
    if (!state.errors.includes(msg)) {
      try {
        fail(msg);
      } catch (e) {
        /* fail() throws by design; the caller rethrows the original, with its stack */
      }
    }
    if (root.__error == null) root.__error = msg;
    if (state.playing) {
      state.playing = false;
      if (audio()) audio().pause();
    }
    return err;
  }

  // ── extensions: Reel.extend() and the hook points ─────────────────────────
  /*
   * EXTENSIONS — how an engine module plugs into the player (the reference other modules are written against)
   *
   * Every modules/*.js is bundled into every video — alphabetically, after engine / audio / director / objects / blocks
   * and before the style — and so is loaded by the build's node probe, by `reely narrate` and by tests/unit/_load.js.
   * A scene file may register an extension of its own, above Reel.video({...}). Load order must not matter: look other
   * modules up lazily, when a hook runs (Reel.ext('beats') may be undefined — that module is not in this build).
   *
   *   Reel.extend({
   *     id: 'camera',               unique: a letter, then letters, digits, '-' or '_'
   *     order: 20,                  lower = earlier / outermost; default 100 (after the engine modules). Ties: by id.
   *     about: 'the virtual camera',   one line — the "Engine modules" catalog in CLAUDE.md prints it (required in modules/)
   *     keys: { scene: ['camera'], video: ['camera'], meta: [] },   the keys it reads — printed by the catalog. Registering
   *                                 a scene, video or mix key is what makes it legal: the build refuses every key of the
   *                                 video, a scene or `mix` that neither the engine nor an extension reads (see KEYS)
   *     …the hooks below. Any other key is the module's own API: Reel.ext('camera').at(T).
   *   })                            → the def. Throws on a bad id / order / hook, on a planned hook, and on an id that is
   *                                   taken (in the browser outside a build a second def replaces the first, with a warning)
   *   Reel.ext(id)                  → the registered def, or undefined
   *   Reel.ext.all()                → every registered def, in hook order
   *   Reel.validate(video, env)     → the build's problems: unknown keys + Reel.blocks.validate + every extension's validate
   *   Reel.validate.keys(where)     → the keys 'video' | 'scene' | 'mix' takes now (the engine's + the extensions' + the
   *                                   file's own); Reel.validate.planned[where] → { name: what it will be } (refused today)
   *
   * HOOKS — all optional; `this` is the def. A hook no extension uses costs nothing: the engine takes the old code path.
   *   boot(env)                once, in Reel.boot: after meta, video, style and the director's beats are resolved and the
   *                            canvas exists, BEFORE the scenes are made. May be async (awaited, in order).
   *                            env = { meta, video, style, beats, W, H, SCENES, DURS, STARTS, DURATION, seed, capture, narration }
   *   scene(S)                 once per scene, after all scenes are made (Reel.internals.scene(i ± 1) exists): add to S.
   *   anchors: { head(arg, ctx) }   anchor heads, defined through Reel.anchors.define when Reel.extend runs (so the
   *                            build's anchor audit knows them): '@head', '@head#3', '@head:arg', '@head~@word', ± seconds.
   *                            ctx = { i, DURS, STARTS, DURATION, nth, n, end, off, words, near, spec }. Return scene-local
   *                            seconds (ctx.i is a scene) or global seconds (ctx.i === null: a video-level key); undefined
   *                            when there is no such event.
   *   transition(i, tr)        the cut INTO scene i: return a replacement spec, or nothing to keep tr. A spec
   *                            without a `type` is a tweak: every key of tr it leaves out is kept (a push's dir, a
   *                            morph's from and to …). A spec with a type is a new cut: what it leaves out of type,
   *                            duration, ease and intro is kept from tr, nothing else; its duration is
   *                            clamped to the scene (type 'cut': 0 s); an unknown type is an error. Pure: it is asked on
   *                            every frame of the cut, by warm() and by Reel.internals.transitionFor.
   *   frame(ctx, F, next)      wraps the whole frame — the scene or transition composite, post, texture, captions, top,
   *                            QA, outro fade. Nested by order: the lowest order is outermost. MUST call next() exactly
   *                            once (anything else fails the frame). F = { t, T, i, local, W, H }: t the video's clock,
   *                            T the world's time (worldTime(t): equal to t unless a time hook warps it), i the scene
   *                            that owns the frame at T, local its time. next() paints the picture at F.T and the
   *                            captions at F.t.
   *                            F is one object, reused: read it during the call. The frame is filled with the page
   *                            colour (//@bg) before the outermost frame hook runs (a shake or a zoom uncovers that).
   *   world(ctx, S, local, draw)   owns the scene's WORLD. draw() paints all of it as the engine would; draw.background(),
   *                            draw.content() and draw.decorate() paint the three parts separately (a camera moves them
   *                            at different parallax); each takes an optional frame context to paint into instead.
   *                              background  style.background
   *                              content     UNDER hooks → back actor → blocks → scene draw() → front actor → OVER hooks
   *                                          (→ the title, if the scene says title: { text, world: true })
   *                              decorate    style.decorate: vignettes, frames, confetti — keep it screen-fixed unless
   *                                          the style says decorateInWorld: true
   *                            The first world hook (by order) that returns anything but false owns the scene, and the
   *                            ones after it are not asked; it may paint the parts in any order, any number of times,
   *                            or not at all. No owner: the engine paints draw() as it always did. Before the world
   *                            hooks are asked the canvas is filled with the page colour (//@bg): what the owner leaves
   *                            unpainted shows that, never the frame before.
   *   under(ctx, S, local)     world layer: after the background, before the actor and the blocks
   *   over(ctx, S, local)      world layer: after the front actor, before style.decorate (below decorate and the title)
   *   hud(ctx, S, local)       screen-fixed, per scene: after the title. The title and the captions are HUD — a world
   *                            hook never moves them (a scene opts its title into the world with world: true).
   *   post(ctx, F)             per frame: after the scene / transition composite, before the texture pass and the captions
   *   top(ctx, F)              per frame: after the captions, before the outro fade
   *   validate(video, env)     build time (the node probe — no DOM, no canvas): return an array of one-line problems that
   *                            name the scene, the key, what was found and what to write instead. A throw becomes one
   *                            problem line naming the extension; it never stops the other checks.
   *                            env = { meta (the page's //@ keys), style, W, H, SCENES, DURS, STARTS, DURATION, narration,
   *                            timeOf, timeAt }
   *   qa(F)                    while the layout QA runs (player.layout): return extra items { kind, x, y, w, h, text?,
   *                            scene? } in frame coordinates (scene defaults to F.i).
   *   styleFor(i, local)       which style renders scene i at scene-local `local` (living styles, modules/worlds.js): nothing
   *                            (the video's own //@style), a style module or its registry key (Reel.styles[key]), or a
   *                            change in flight { from, to, k, p, render(ctx, B, env), opts }: the scene is painted in both
   *                            styles — `from` onto ctx, `to` into a scratch frame B — and render() composites B over ctx
   *                            through a mask (a transition's signature: env = { k, p, t, i, seed, opts, W, H, style, layer(n),
   *                            outgoing(), from, frame, … }). Asked for every render of a scene, also off-screen ones
   *                            (Reel.marks: the world that dominates). While a style paints, everything that asks "which
   *                            style" answers with it: S.style / S.pal / S.paint / S.ink, the actor, the title's and the
   *                            captions' fonts, Reel.palette, the texture pass, the camera's traits, the motion signature
   *                            (Reel.internals.activeStyle()), and its sprites are its own (keys namespaced) — except the
   *                            video's own style, which paints exactly as it does alone.
   *   styles(video)            build time (the node probe): the styles a video names besides //@style, for build.py to bundle —
   *                            [{ style: 'pixel', palette?: <a //@palette value> }]. A world with a palette of its own is
   *                            registered as Reel.styles['pixel@<palette>'] (Reel.styleInstance).
   *   time(w, t)               the time warp (modules/timewarp.js): the clock time t of a frame → the WORLD time everything
   *                            drawn reads (S.T, S.t, the camera, the tracks, the texture, the transitions). w is what the
   *                            hooks before it made of t (t itself for the first); return seconds, or nothing to keep w.
   *                            Asked once per frame by worldTime() — the one place world time is made. The captions,
   *                            the outro fade and the narration keep the clock (F.t); the picture reads F.T.
   *   PLANNED, not built yet — Reel.extend refuses it, so nothing is silently ignored: sceneTime(S, local) (a scene's world
   *   on twos, S.clock).
   *
   * THE RULES. Hooks are pure functions of their arguments and of time — no Math.random, Date.now, performance.now, and no
   * state that depends on which frames were drawn before. Every per-scene hook runs for BOTH scenes of a transition (the
   * outgoing one with Reel.qa.mute on) and in off-screen renders (warm(), Reel.marks(…, { raw: false }),
   * Reel.internals.renderScene). Each call is wrapped in ctx.save() / ctx.restore(). An exception fails the frame (or the
   * boot) and names the extension: "extension 'camera' (world, scene 3): …". Register before Reel.boot(): a def with
   * boot or scene hooks is refused after it (render-time hooks may still arrive between frames, e.g. from a test), and
   * Reel.extend called from inside any hook is refused.
   *
   * THE ORDER OF A FRAME (capitals: hook points)
   *   FRAME( the scene — or the outgoing + incoming scene through the mask → POST → texture → captions → TOP → QA → fade )
   *   a scene: WORLD( background → UNDER → back actor → blocks → draw() → front actor → OVER → decorate ) → title → HUD
   *
   * FOR COMPOSITING MODULES (camera aiming, match cuts, world changes) — stable, tested:
   *   Reel.marks(i, { at, raw })   what scene i reports to the layout QA at scene-local `at` (seconds or an anchor;
   *                            default: the end of the scene, its settled state): [{ kind: 'title' | 'text' | 'figure' |
   *                            'actor' | <a mark's kind>, x, y, w, h, quad, scene, text?, block? }] in frame coordinates.
   *                            Rendered into a private scratch buffer with the QA on: the visible frame, the caller's QA
   *                            collection and the scene's own state are untouched. Cached per (scene, at, raw, canvas
   *                            size); frozen — copy before changing. raw: true (the default) paints without the world /
   *                            under / over / hud hooks: where things are in the world, before any camera. raw: false
   *                            paints with them. A call that would re-enter itself returns []. Throws before the player
   *                            is ready.
   *   Reel.internals.renderScene(ctx, i, local, { hooks })   paint scene i at scene-local `local` into a frame context
   *                            (one from buffer()); hooks: false leaves every extension hook out. The scene's own state
   *                            (S.t, S.ctx, its timeline) is restored afterwards. It reports to the layout QA like any
   *                            scene: set Reel.qa.mute around it when the frame will not show what it paints.
   *   Reel.internals.renderWorld(ctx, i, local)   the same, the world alone: background → UNDER → content → OVER →
   *                            decorate, without the world hooks, the title and the hud (a level of a droste frame)
   *   Reel.internals.buffer(n, clear)   a pooled full-frame scratch canvas → its 2D context, already scaled to frame
   *                            coordinates (a frame context: QA reports drawn into it land where they would on the frame).
   *                            The engine's own: 0 (transition snapshot), 1 (the incoming scene of a transition; warm()),
   *                            2 + n (transition layer n, env.layer(n)), 'marks' (Reel.marks). A module uses a string key
   *                            named after itself: buffer('camera:bg').
   *   Reel.internals.transitionFor(i)   the cut into scene i as the frame draws it (after the transition hooks)
   *   Reel.internals.styleOf(i, local)  the style module that renders scene i: while scene i is painted, the one painting
   *                            it now; otherwise the one that dominates it at scene-local `local` (default 0)
   *   Reel.internals.activeStyle()      the style painting right now (the video's own between renders; null before boot)
   *   Reel.internals.baseStyle()        the video's own style (//@style)
   *   Reel.internals.sceneAt(T)         the scene index at global time T
   *   Reel.internals.scene(i)           the scene object S of scene i (after boot)
   */
  const HOOKS = ['boot', 'scene', 'transition', 'frame', 'world', 'under', 'over', 'hud', 'post', 'top', 'validate', 'qa', 'styleFor', 'styles', 'time'],
    PLANNED = {
      sceneTime: "a scene's own world time (on twos)",
    },
    EXT = [], // the registered defs, in hook order
    HOOK = {}, // hook name → [{ id, fn }] in hook order: rebuilt by Reel.extend, read every frame
    FR = { t: 0, T: 0, i: 0, local: 0, W, H }, // F of the frame being drawn
    frameCalls = [], // per frame hook: how often it called next() in this frame
    frameNext = [], // per frame hook: its next(), made once when the list is rebuilt
    MARKS = new Map(), // Reel.marks cache: 'i|at|raw|canvas width' → frozen items
    MARKING = new Set(); // the Reel.marks renders in progress (recursion guard)
  for (const n of HOOKS) HOOK[n] = [];
  let sceneHooked = false, // any world / under / over / hud hook: renderScene takes the extension path
    busy = 0; // hooks running right now (they nest): Reel.extend cannot rebuild the lists under them

  /**
   * An exception from inside a hook, named once: "extension 'id' (where): message". id null marks an error that only
   * passes through a hook on its way out (the scene's own draw(), an inner hook) so an outer hook does not claim it.
   */
  function blame(e, id, where) {
    if (e && typeof e === 'object' && e.__ext !== undefined) return e;
    const msg = e && typeof e === 'object' && typeof e.message === 'string' ? e.message : String(e),
      text = id ? `extension '${id}' (${where}): ${msg}` : msg;
    try {
      if (text !== msg) {
        e.message = text;
        if (typeof e.stack === 'string' && e.stack.includes(msg)) e.stack = e.stack.replace(msg, text); // the stack was written with the old message, and window.__error shows it
      }
      e.__ext = id || '';
      return e;
    } catch (x) {
      const err = new Error(text); // a primitive was thrown, or its message cannot be written
      err.__ext = id || '';
      return err;
    }
  }
  /** Put the hook lists back together after a registration: sorted by order, then id. */
  function rebuildHooks() {
    EXT.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const n of HOOKS) {
      HOOK[n].length = 0;
      for (const d of EXT) if (typeof d[n] === 'function') HOOK[n].push({ id: d.id, fn: d[n].bind(d) });
    }
    sceneHooked = HOOK.world.length + HOOK.under.length + HOOK.over.length + HOOK.hud.length > 0;
    frameCalls.length = frameNext.length = 0;
    HOOK.frame.forEach((h, k) => {
      frameCalls.push(0);
      frameNext.push(() => {
        frameCalls[k]++;
        try {
          frameLevel(k + 1);
        } catch (e) {
          throw blame(e, null);
        }
      });
    });
    MARKS.clear();
    state.lastKey = null; // the same t may be a different frame now
  }
  /**
   * A key that is almost the hook `h`: the same name in other letter case, or — for the longer names, where a short
   * method name cannot collide by accident — one edit or one swap of neighbours away ('udner', 'wrold', 'scnee'). A plural
   * or a singular ('frames', 'scenes', 'style' next to the planned 'styles') is a name of its own.
   */
  function typoOf(k, h) {
    if (k === h || k === h + 's' || k + 's' === h) return false;
    const a = k.toLowerCase(),
      b = h.toLowerCase();
    if (a === b) return true;
    if (b.length < 5) return false;
    if (a.length === b.length) {
      const d = [];
      for (let n = 0; n < a.length && d.length < 3; n++) if (a[n] !== b[n]) d.push(n);
      if (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]) return true;
    }
    return lev(a, b) <= 1;
  }
  /** Register an extension (see the reference above). */
  function extend(def) {
    if (!def || typeof def !== 'object' || Array.isArray(def)) throw new Error(`Reel.extend needs one object { id, order, …hooks } — got ${def === null ? 'null' : Array.isArray(def) ? 'an array' : typeof def}`);
    const id = def.id,
      who = `Reel.extend(${quote(id)})`;
    if (typeof id !== 'string' || !/^[A-Za-z][\w-]*$/.test(id)) throw new Error(`${who}: the id must be a name — a letter, then letters, digits, '-' or '_' (e.g. id: 'camera')`);
    if (def.order != null && (typeof def.order !== 'number' || !isFinite(def.order))) throw new Error(`${who}: order must be a number (lower = earlier / outermost; motion 10, camera 20, tracks 30) — got ${quote(def.order)}`);
    for (const k of Object.keys(PLANNED))
      if (def[k] !== undefined) throw new Error(`${who}: the hook '${k}' — ${PLANNED[k]} — is planned and not built yet; nothing would call it. Leave it out for now`);
    for (const k of HOOKS)
      if (def[k] !== undefined && typeof def[k] !== 'function') throw new Error(`${who}: the hook '${k}' must be a function — got ${typeof def[k]}`);
    for (const k of Object.keys(def)) {
      const v = def[k],
        hook = typeof v === 'function' ? HOOKS.concat(Object.keys(PLANNED)).find(h => typoOf(k, h)) : v && typeof v === 'object' && (k === 'anchor' || typoOf(k, 'anchors')) ? 'anchors' : null;
      if (hook) throw new Error(`${who}: '${k}' is not a hook — did you mean '${hook}'? (rename it if it is the module's own function)`);
    }
    if (def.anchors != null && (typeof def.anchors !== 'object' || Object.values(def.anchors).some(f => typeof f !== 'function')))
      throw new Error(`${who}: anchors must be an object of functions { head(arg, ctx) → seconds }`);
    if (def.about != null && typeof def.about !== 'string') throw new Error(`${who}: about must be one line of text`);
    if (def.keys != null) {
      const bad = typeof def.keys !== 'object' || Object.entries(def.keys).some(([k, v]) => !['scene', 'video', 'meta', 'mix', 'audio'].includes(k) || !Array.isArray(v) || v.some(x => typeof x !== 'string'));
      if (bad) throw new Error(`${who}: keys must be { scene: ['…'], video: ['…'], mix: ['…'], meta: ['…'], audio: ['…'] } — the names of the keys it reads (and so makes legal: a scene, video or mix key nobody registers fails the build; \`audio\` marks those of them that change only the sound, so record.py's scene cache leaves them out)`);
    }
    if (state.ready && (def.boot || def.scene)) throw new Error(`${who}: the player has booted — its boot / scene hooks would never run. Register extensions before Reel.boot() (in a module, or above Reel.video in the scene file)`);
    if (busy) throw new Error(`${who} was called from inside a hook — the hook lists cannot change while they run. Register every extension up front: in a module, or above Reel.video in the scene file`);
    const old = EXT.find(d => d.id === id);
    if (old && typeof document === 'undefined') throw new Error(`${who}: an extension with this id is already registered (by a module or earlier in this file) — give this one another id, or remove the other`);
    // every check before anything changes: a refused def leaves the registry as it was
    for (const name of Object.keys(def.anchors || {})) {
      if (!/^[a-z][a-z0-9]*$/.test(name) || name === 'start' || name === 'end') throw new Error(`${who}: ${quote(name)} cannot be an anchor head — use one lower-case word other than start / end`);
      const by = EXT.find(d => d.anchors && d.anchors[name] === HEADS[name]);
      if (name in HEADS && !(old && by === old)) throw new Error(`${who}: the anchor head '@${name}' is already provided by ${by ? `the extension '${by.id}'` : 'Reel.anchors.define'} — one head, one meaning: give yours another name`);
    }
    if (old) {
      if (root.console) root.console.warn(`${who}${scriptName() ? ` in ${scriptName()}` : ''} replaces the extension ${EXT_SRC.get(id) ? `from ${EXT_SRC.get(id)} ` : ''}registered under the same id`);
      EXT.splice(EXT.indexOf(old), 1);
      for (const [name, fn] of Object.entries(old.anchors || {})) if (HEADS[name] === fn) delete HEADS[name];
    }
    for (const [name, fn] of Object.entries(def.anchors || {})) anchors.define(name, fn);
    if (def.order == null) def.order = 100;
    EXT.push(def);
    EXT_SRC.set(id, scriptName());
    rebuildHooks();
    return def;
  }
  /** The bundle part that is running now ('modules/camera.js', 'ice.scene.js': build.py heads every inlined script with its name), or null. */
  function scriptName() {
    const s = typeof document !== 'undefined' && document.currentScript;
    const m = s && /^\s*\/\* (\S+) \*\//.exec(String(s.textContent).slice(0, 200));
    return m ? m[1] : null;
  }
  const EXT_SRC = new Map(); // id → the script that registered it (null where unknown: node, devtools)
  /** The def registered under `id`, or undefined. */
  const ext = id => EXT.find(d => d.id === id);
  ext.all = () => EXT.slice();
  /** Which part of the bundle registered `id`: 'modules/camera.js', the scene file's name, or null where unknown. */
  ext.source = id => EXT_SRC.get(id) || null;

  // ── the keys a video, a scene and `mix` may have ─────────────────────────
  // A key nothing reads used to be ignored without a word (`tension: 0.8` looked as if it did something). Now every key
  // is one the engine reads (KEYS), one an extension registers (Reel.extend({ keys: { video, scene, mix } })), one the
  // scene file declared as its own text (Reel.anchors.text) — or a build error: a near miss gets its spelling, and a name
  // a later round will build (PLANNED_KEYS) says so. A module of a later round makes its keys legal by registering them.
  const KEYS = {
      video: 'scenes titles sfx autoSfx music beats mix captions captionStyle layout narrationAt soundscape',
      scene: 'bg title say voice block blocks shot soundscape actor transition pace lead tail texture draw setup decor stage',
      mix: 'music fx voice master duckDb',
    },
    PLANNED_KEYS = {
      video: {
        thesis: "the video's thesis (one sentence `reely check` asks for)",
      },
      scene: {},
      mix: {},
    },
    OWN_KEYS = new Set(); // Reel.anchors.text: keys of the scene file's own
  for (const k of Object.keys(KEYS)) KEYS[k] = KEYS[k].split(' ');
  /** The keys a `where` ('video' | 'scene' | 'mix') takes right now: the engine's, every extension's, the file's own. */
  function knownKeys(where) {
    const out = new Set(KEYS[where]);
    for (const d of EXT) for (const k of (d.keys && d.keys[where]) || []) out.add(k);
    if (where !== 'mix') for (const k of OWN_KEYS) out.add(k);
    return out;
  }
  /** One line per key of the video, a scene or `mix` that nothing reads. */
  function keyProblems(v) {
    const out = [],
      check = (o, where, label) => {
        if (!o || typeof o !== 'object' || Array.isArray(o)) return;
        const known = knownKeys(where),
          planned = PLANNED_KEYS[where];
        for (const k of Object.keys(o)) {
          if (known.has(k)) continue;
          if (Object.prototype.hasOwnProperty.call(planned, k)) {
            out.push(`${label}: the key '${k}' — ${planned[k]} — is planned and not built yet: nothing would read it, so the build refuses it. Leave it out for now`);
            continue;
          }
          const names = [...known].sort(),
            low = k.toLowerCase(),
            near = names
              .map(n => [n, n.toLowerCase() === low ? 0 : lev(low, n.toLowerCase())])
              .filter(([n, d]) => d <= (Math.min(k.length, n.length) <= 4 ? 1 : 2))
              .sort((a, b) => a[1] - b[1])[0];
          out.push(
            `${label}: unknown key '${k}' — ${near ? `did you mean '${near[0]}'? (` : ''}${where === 'video' ? 'a video takes' : where === 'scene' ? 'a scene takes' : '`mix` takes'}: ${names.join(', ')}${near ? ')' : ''}` +
              (near || where === 'mix' ? '' : ` — a key of your own: declare it above Reel.video with Reel.extend({ id: 'mine', keys: { ${where}: ['${k}'] } }), or Reel.anchors.text('${k}') when it holds text`),
          );
        }
      };
    if (!v || typeof v !== 'object') return out;
    check(v, 'video', 'video');
    if (v.mix != null && (typeof v.mix !== 'object' || Array.isArray(v.mix)))
      out.push(`mix: must be an object of bus levels, e.g. mix: { music: 0.42, fx: 1.5, voice: 1, duckDb: 9 } — got ${JSON.stringify(v.mix)}`);
    check(v.mix, 'mix', 'mix');
    (Array.isArray(v.scenes) ? v.scenes : []).forEach((sc, i) => check(sc, 'scene', `scene ${i + 1}`));
    return out;
  }

  /** Build time: every problem the keys, the blocks and the extensions find in a video, as one-line strings. */
  function validate(video, extra) {
    const v = video || Reel._video,
      out = keyProblems(v).concat(Reel.blocks && Reel.blocks.validate ? Reel.blocks.validate(v) : []);
    if (!HOOK.validate.length) return out;
    const env = Object.assign({ meta: meta && meta.style ? meta : FORMAT, style, W, H, SCENES, DURS, STARTS, DURATION, narration: NARRATION, timeOf, timeAt }, extra);
    for (const h of HOOK.validate) {
      let got;
      busy++;
      try {
        got = h.fn(v, env);
      } catch (e) {
        out.push(`extension '${h.id}' failed while checking the video: ${(e && e.message) || e} — its validate(video, env) threw: a bug in that extension (an engine module in modules/, or one the scene file registers), not a problem the check found`);
        continue;
      } finally {
        busy--;
      }
      if (got == null) continue;
      if (!Array.isArray(got)) out.push(`extension '${h.id}': validate(video, env) must return an array of problem lines (or nothing) — it returned ${typeof got}`);
      else for (const p of got) if (p != null && p !== '') out.push(String(p));
    }
    return out;
  }

  /**
   * Build time: the styles the extensions' styles(video) hooks say this video needs besides //@style — what build.py
   * bundles — as [{ style, palette? , from }] (one per style and palette; `from` names the extension). A hook that throws
   * is one problem in `problems` (when given; without a list it throws, blamed on the extension).
   */
  function stylesWanted(video, problems) {
    const out = [],
      seen = new Set(),
      v = video || Reel._video;
    for (const h of HOOK.styles) {
      let got;
      busy++;
      try {
        got = h.fn(v, { meta: meta && meta.style ? meta : FORMAT, timeAt, timeOf, SCENES, DURS, STARTS, DURATION });
      } catch (e) {
        if (!problems) throw blame(e, h.id, 'styles');
        problems.push((e && e.message) || String(e));
        continue;
      } finally {
        busy--;
      }
      for (const w of Array.isArray(got) ? got : []) {
        if (!w || typeof w.style !== 'string') continue;
        const k = w.style + '|' + JSON.stringify(w.palette === undefined ? null : w.palette);
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(Object.assign({ from: h.id }, w));
      }
    }
    return out;
  }
  validate.styles = stylesWanted;
  validate.keys = where => [...knownKeys(where)].sort();
  validate.planned = PLANNED_KEYS;

  /** Run per-scene layer hooks (under / over / hud), each in its own save / restore. */
  function layerHooks(list, name, ctx, S, local) {
    for (let k = 0; k < list.length; k++) {
      ctx.save();
      busy++;
      try {
        list[k].fn(ctx, S, local);
      } catch (e) {
        throw blame(e, list[k].id, `${name}, scene ${S.i + 1}`);
      } finally {
        busy--;
        ctx.restore();
      }
    }
  }
  /** Run per-frame hooks (post / top) with F. */
  function frameHooks(list, name, ctx) {
    for (let k = 0; k < list.length; k++) {
      ctx.save();
      busy++;
      try {
        list[k].fn(ctx, FR);
      } catch (e) {
        throw blame(e, list[k].id, `${name}, ${FR.t.toFixed(3)} s`);
      } finally {
        busy--;
        ctx.restore();
      }
    }
  }
  /** Extra layout-QA items from the qa hooks, in frame coordinates. */
  function qaHooks() {
    for (const h of HOOK.qa) {
      let got;
      busy++;
      try {
        got = h.fn(FR);
      } catch (e) {
        throw blame(e, h.id, `qa, ${FR.t.toFixed(3)} s`);
      } finally {
        busy--;
      }
      if (got == null) continue;
      if (!Array.isArray(got)) throw new Error(`extension '${h.id}' (qa): return an array of { kind, x, y, w, h } items in frame coordinates — got ${typeof got}`);
      for (const it of got) {
        if (!it || typeof it.kind !== 'string' || ![it.x, it.y, it.w, it.h].every(isFinite))
          throw new Error(`extension '${h.id}' (qa): every item needs kind (a string) and finite x, y, w, h in frame coordinates — got ${quote(it)}`);
        qa.add(Object.assign({ scene: FR.i }, it), null);
      }
    }
  }
  /** The k-th frame hook, wrapped around the ones after it; past the last one, the frame itself. */
  function frameLevel(k) {
    if (k >= HOOK.frame.length) return paintFrameBody(mctx, FR.T, FR.i, FR.local);
    const h = HOOK.frame[k];
    frameCalls[k] = 0;
    mctx.save();
    busy++;
    try {
      h.fn(mctx, FR, frameNext[k]);
    } catch (e) {
      throw blame(e, h.id, `frame, ${FR.t.toFixed(3)} s`);
    } finally {
      busy--;
      mctx.restore();
    }
    if (frameCalls[k] !== 1)
      throw new Error(`extension '${h.id}' (frame, ${FR.t.toFixed(3)} s): frame(ctx, F, next) must call next() exactly once — it called it ${frameCalls[k]} times${frameCalls[k] ? '' : ', so nothing of the frame was drawn'}`);
  }
  /** The world hooks of one scene render: true when one of them owned it. */
  function worldHooks(ctx, S, local, ps) {
    const draw = ps.draw || (ps.draw = makeDraw(S, ps));
    // what a hook leaves unpainted (a camera pulled back past the background's edge) shows the page colour, never
    // whatever the canvas held from the frame before: render(t) stays a function of t
    ctx.save();
    ctx.resetTransform();
    ctx.fillStyle = meta.bg || '#fff';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
    for (let k = 0; k < HOOK.world.length; k++) {
      const h = HOOK.world[k];
      let r;
      ctx.save();
      busy++;
      try {
        r = h.fn(ctx, S, local, draw);
      } catch (e) {
        throw blame(e, h.id, `world, scene ${S.i + 1}`);
      } finally {
        busy--;
        ctx.restore();
      }
      if (r !== false) return true;
    }
    return false;
  }
  /** The draw() a world hook gets for scene S: the whole world, or .background() / .content() / .decorate(). Made once per scene. */
  function makeDraw(S, ps) {
    const run = (part, c) => {
      const into = c || ps.ctx,
        was = S.ctx;
      if (!into) throw new Error(`scene ${S.i + 1}: draw() was called outside its world hook — paint the scene while the hook runs`);
      S.ctx = into; // QA marks and block figures read the transform of the context they are drawn into
      try {
        part(into, S, ps.local, ps.ti, true);
      } catch (e) {
        throw blame(e, null);
      } finally {
        S.ctx = was;
      }
    };
    const draw = c => {
      run(paintBackground, c);
      run(paintContent, c);
      run(paintDecorate, c);
    };
    draw.background = c => run(paintBackground, c);
    draw.content = c => run(paintContent, c);
    draw.decorate = c => run(paintDecorate, c);
    return draw;
  }
  /** Paint scene i at `local` into ctx without disturbing the scene's own state (S.t, S.ctx, its timeline and physics). */
  function renderAside(ctx, i, local, hooks) {
    const S = scenes[i],
      t = S.t,
      T = S.T,
      p = S.p,
      into = S.ctx,
      ready = S.ready;
    try {
      renderScene(ctx, i, local, hooks);
    } finally {
      S.t = t;
      S.T = T;
      S.p = p;
      S.ctx = into;
      if (ready) {
        S.tl.apply(t);
        for (const w of S.worlds) w.seek(t);
      }
    }
  }
  /** What scene i reports to the layout QA at scene-local `at` (see the reference above). */
  function marks(i, o) {
    o = o || {};
    if (!(Number.isInteger(i) && i >= 0 && i < SCENES)) throw new Error(`Reel.marks(${quote(i)}): scenes count from 0 here — this video has 0–${SCENES - 1}`);
    if (!state.ready || !scenes[i]) throw new Error(`Reel.marks(${i}): the player is not ready — ask while a frame is drawn (a world / under / over / hud hook, draw()), not in boot or scene hooks`);
    const raw = o.raw !== false,
      at = clamp(o.at == null ? DURS[i] : timeOf(i, o.at), 0, DURS[i]),
      key = i + '|' + at + '|' + (raw ? 1 : 0) + '|' + canvas.width; // the text is measured at the canvas' size: what the first caller saw at another quality level must not stick
    let got = MARKS.get(key);
    if (got) return got;
    if (MARKING.has(key)) return []; // asked again from inside its own render
    MARKING.add(key);
    const was = { on: qa.on, mute: qa.mute, items: qa.items, rec: qa.rec, bake: qa.bake, marking: qa.marking };
    qa.on = true;
    qa.mute = false;
    qa.marking = true;
    qa.items = [];
    qa.rec = null;
    qa.bake = 0;
    try {
      renderAside(buffer('marks', true), i, at, !raw);
      got = qa.items;
    } finally {
      Object.assign(qa, was);
      MARKING.delete(key);
    }
    for (const it of got) Object.freeze(it);
    MARKS.set(key, Object.freeze(got));
    return got;
  }

  /** Per-scene context handed to setup() and draw(). */
  function makeScene(def, i) {
    if (typeof def === 'function') def = { draw: def };
    const S = {
      i,
      def,
      t: 0,
      T: 0,
      p: 0,
      dur: DURS[i],
      start: STARTS[i],
      timeScale: timeScale(i), // 1, or less in a short or tightly paced beat: multiply any default delay by it
      blocks: def.blocks || null,
      W,
      H,
      cx: W / 2,
      cy: H / 2,
      tl: new Timeline(),
      worlds: [],
      state: null,
      ready: false,
      get beat() {
        return beats[i];
      },
      get style() {
        return style;
      },
      get pal() {
        return style.palette;
      },
      get paint() {
        return style.paint;
      },
      /** A line/label colour that reads on this scene's background, whatever the style (and under a colour script's grade). */
      get ink() {
        const c = style.contrast ? style.contrast(S) : style.palette.ink;
        return colorHooks.ink ? colorHooks.ink(c, S) : c;
      },
      /** Where blocks draw: the frame between the title and the captions (shorter when an actor stands below). */
      get stage() {
        return def.stage ? aspect.box(def.stage) : def.actor && !style.character.inStage ? ZONES.stageActor : ZONES.stage;
      },
      /** The words this scene says, scene-local: [{ w, t0, t1 }]. */
      get words() {
        return sceneWords(i);
      },
      /** The phonemes this scene says, scene-local: [{ p, t0, t1 }] (empty without them: see scenePhones). */
      get phones() {
        return scenePhones(i);
      },
      /** Scene-local seconds for a number or a word anchor ('@gravity', '@gravity+0.3', '@end-1'). Cached. */
      at(spec) {
        if (typeof spec === 'number') return spec;
        let v = S._at.get(spec);
        if (v === undefined) S._at.set(spec, (v = timeOf(i, spec)));
        return v;
      },
      _at: new Map(),
      /** Style-aware label / QA mark / library object — see blocks.js and objects.js. */
      text: (ctx, str, x, y, o) => Reel.blocks.text(ctx, S, str, x, y, o),
      /**
       * S.mark(kind, x, y, w, h, extra) — in the coordinates you draw with: the transform that is active on the scene's
       * context when you call it is applied, so a mark inside ctx.translate / rotate / scale lands where the picture does.
       * S.mark(ctx, kind, x, y, w, h, extra) names the context instead (S.ctx is the one the scene is drawn into);
       * S.mark(null, kind, …) takes the numbers as frame coordinates, whatever transform is active.
       */
      mark(...a) {
        if (!qa.on && !qa.rec) return; // nobody is asking
        const ctx = typeof a[0] === 'string' ? S.ctx : a.shift();
        qa.add(Object.assign({ kind: a[0], x: a[1], y: a[2], w: a[3], h: a[4], scene: i }, a[5]), ctx);
      },
      ctx: null,
      _still: new Map(),
      obj: (ctx, name, x, y, size, o) => Reel.objects.draw(ctx, S, name, x, y, size, o),
      /** Fresh seeded generator — same sequence every frame. */
      rng: name => rng(seedOf(Reel.seed, i, name == null ? '' : name)),
      seed: name => seedOf(Reel.seed, i, name == null ? '' : name),
      /** Eased 0..1 between two scene-local times (seconds or word anchors). */
      seg: (a, b, e) => E(e)(prog(S.t, S.at(a), S.at(b))),
      /** 0→1→0 visibility window with soft edges. */
      vis: (a, b, f = 0.35) => Math.min(smooth(prog(S.t, S.at(a), S.at(a) + f)), 1 - smooth(prog(S.t, S.at(b) - f, S.at(b)))),
      /** Keyframes [[time, value, ease], …] at this scene's time. A time may be a word anchor (they were compared as NaN, silently). */
      keys(frames) {
        let named = false;
        for (let n = 0; n < frames.length && !named; n++) named = typeof frames[n][0] === 'string';
        if (!named) return keys(S.t, frames);
        // the walk of keys(), with every time read through S.at — cached per anchor, so nothing is allocated per frame
        if (S.t <= S.at(frames[0][0])) return frames[0][1];
        for (let n = 1; n < frames.length; n++) {
          const a = frames[n - 1],
            b = frames[n];
          if (S.t <= S.at(b[0])) return mixVal(a[1], b[1], E(b[2])(prog(S.t, S.at(a[0]), S.at(b[0]))));
        }
        return frames[frames.length - 1][1];
      },
      spring: (at, o) => spring(S.t - S.at(at), o),
      world(o = {}) {
        const w = new World(Object.assign({ seed: seedOf(Reel.seed, i, 'world', S.worlds.length) }, o));
        S.worlds.push(w);
        return w;
      },
      sprite: (key, w, h, draw) => sprite(`s${i}:${key}`, w, h, draw),
      /**
       * Static plate. draw(ctx) is painted live until `readyAt`; after that it
       * is baked — together with the background — into one cached full-frame
       * image, so settled artwork costs a single blit per frame. The bake
       * always renders the scene's END state, so it is the same image
       * whichever frame triggers it. Call it first in draw().
       */
      still(ctx, key, readyAt, draw) {
        if (S.t < readyAt) {
          ctx.save();
          style.background(ctx, S, S.t);
          ctx.restore();
          draw(ctx);
          return;
        }
        ctx.drawImage(
          sprite(
            `s${i}:still:${key}`,
            W,
            H,
            c => {
              const t = S.t,
                T = S.T,
                into = S.ctx,
                rec = qa.rec;
              S.t = DURS[i];
              S.T = STARTS[i + 1];
              S.tl.apply(S.t);
              c.__scale = 1;
              S.ctx = c;
              qa.rec = { depth: qa.bake, items: [] }; // the plate is a frame: what reports to the layout QA while it is painted is kept with it
              S._still.set(key, qa.rec.items);
              c.save();
              style.background(c, S, S.t);
              c.restore();
              draw(c);
              qa.rec = rec;
              S.ctx = into;
              S.t = t;
              S.T = T;
              S.tl.apply(t);
            },
            true,
          ),
          0,
          0,
          W,
          H,
        );
        // …and is reported again on every frame that shows the plate, through the transform it is shown with
        if (qa.on && !qa.mute)
          for (const it of S._still.get(key) || []) qa.add(Object.assign({}, it, it.quad && { quad: it.quad.map(p => p.slice()) }, it.own && { own: Object.assign({}, it.own) }), it.kind === 'offscreen' ? null : ctx);
      },
      /** Draw the style's recurring character. pose: name | blend | track. */
      char(ctx, pose, x, y, scale = 1, o = {}) {
        ctx.save();
        ctx.translate(x, y);
        if (o.rot) ctx.rotate(o.rot);
        ctx.scale(scale * (o.flip ? -1 : 1), scale);
        if (o.alpha != null) ctx.globalAlpha *= clamp(o.alpha);
        style.character.draw(ctx, Array.isArray(pose) ? poseAt(pose, S.t, o.blend) : pose, o.time == null ? S.T : o.time);
        ctx.restore();
      },
    };
    if (def.actor) {
      // Word anchors in the actor's timing become plain seconds here, in place: styles that stage the actor themselves read def.actor.
      if (Array.isArray(def.actor.pose)) def.actor.pose = def.actor.pose.map(([t, p]) => [S.at(t), p]).sort((a, b) => a[0] - b[0]);
      // `enter` is a time; 'none' and 'pop' read like the blocks': standing in place from the first frame (0), and the
      // default entrance by name (0.3 s). In a //@loop on video nothing enters unless it is told to.
      const e = def.actor.enter;
      if (e != null) def.actor.enter = e === 'none' ? 0 : e === 'pop' ? 0.3 * S.timeScale : S.at(e); // 'pop': the default entrance, sooner in a short beat
      else if (meta.loop === 'on') def.actor.enter = 0;
    }
    return S;
  }
  function drawActor(ctx, S) {
    const a = S.def.actor,
      at = a.enter == null ? 0.3 * S.timeScale : a.enter,
      g = Reel.motion && Reel.motion.sigIn(S), // the active motion signature (modules/motion.js; a short beat's, in a short beat); null: the historic entrance
      k = at <= 0 ? 1 : g ? Reel.motion.shape(Reel.motion.progress(S.t, at, 0.7 * S.timeScale, g), g) : ease.outBack(prog(S.t, at, at + 0.7 * S.timeScale)); // enter ≤ 0: standing in place on the scene's first frame — no entrance to be caught in
    if (S.t < at) return;
    let x = a.x == null ? 540 : a.x,
      y = a.y == null ? 1380 : a.y,
      sc = a.scale || 1;
    if (!aspect.same) [x, y, sc] = aspect.actor(x, y, sc); // written in the 9:16 frame (the aspect map)
    const from = a.from || 'bottom';
    if (from === 'left') x -= (1 - k) * 760;
    else if (from === 'right') x += (1 - k) * 760;
    else if (from === 'pop') sc *= Math.max(0.001, k);
    else y += (1 - k) * 720;
    if (S.mouth) {
      // lip-sync (modules/kinetic.js): the mouth the narration gives the actor at this instant, for this one drawing
      TALK = S.mouth(S.t);
      try {
        S.char(ctx, a.pose || 'idle', x, y, sc, { flip: a.flip, rot: a.rot });
      } finally {
        TALK = null;
      }
    } else S.char(ctx, a.pose || 'idle', x, y, sc, { flip: a.flip, rot: a.rot });
    // roughly where the character stands: 270 × 350 of its own units above its feet (a flip mirrors that box onto itself; `rot` leans it about the feet)
    if (k >= 1) qa.add({ kind: 'actor', scene: S.i, x: x - 135 * sc, y: y - 350 * sc, w: 270 * sc, h: 350 * sc }, ctx, a.rot ? { rot: a.rot, x, y } : null);
  }
  function titleOf(S) {
    const raw = video.titles[S.i];
    if (!raw) return null;
    const t = typeof raw === 'string' ? { text: raw } : raw,
      b = beats[S.i] || {},
      // the style's and the director's timing is a default (it shrinks in a short beat); what the scene file wrote is kept
      o = Object.assign(quickTitle(Object.assign({ at: 0.55, y: 330, maxWidth: 900, maxLines: 3 }, style.titleStyle, b.title || {}), S.timeScale), S.def.title || {}, t);
    if (!aspect.same) {
      // written for the 9:16 title band (around y 330, 900 wide, three lines): carried into this frame's band — its
      // middle, its width, two lines at most, and type no taller than two lines of the band
      const Z = ZONES.title;
      o.y = Z.y + Z.h / 2 + ((o.y == null ? 330 : o.y) - 330) * (Z.h / 285);
      if (o.x != null) o.x = aspect.x(o.x);
      o.maxWidth = Math.min(Z.w, ((o.maxWidth || 900) * Z.w) / 900);
      o.maxLines = Math.min(o.maxLines || 3, 2);
      if (o.size) o.size = Math.min(o.size, Z.h / (2 * (o.lineHeight || 1.1)));
    }
    // Frame 0: a title whose `at` is at or before the scene's first instant (`at: 0`, '@start'), or that says
    // enter: 'none', is simply there — complete, no entrance. In a //@loop on video that is what a title is unless it
    // names its own time: frame 0 is the picture every pass returns to.
    if (typeof o.at === 'string') o.at = S.at(o.at);
    if (!o.rot && ![S.def.title, t].some(x => x && x.y != null)) o.fitTop = true;
    const own = [S.def.title || t, t].some(x => x.at != null || x.times != null || x.enter != null);
    // The hook: scene 1's title is on its first frame unless the scene file times it (`at`, `times`, `enter`) — a viewer
    // decides in the first second whether to stay, and an empty title band is a second spent on nothing.
    if (o.at <= 0 || o.enter === 'none' || (meta.loop === 'on' && !own) || (S.i === 0 && !own)) {
      o.at = 0;
      o.enter = 'none';
    }
    return o;
  }
  /** The title of scene i as it will be drawn (text, at, enter, …; null without one) — the sound engine asks whether it enters at all. */
  Reel.titleOf = i => (scenes[i] ? titleOf(scenes[i]) : null);
  /**
   * Paint scene i at scene-local `local` into ctx. hooks === false leaves every extension hook out (Reel.marks' raw
   * render, Reel.internals.renderScene(…, { hooks: false })). With no world / under / over / hud hook registered this is
   * exactly the engine's classic order: background → back actor → blocks → draw() → front actor → decorate → title.
   */
  // ── living styles: which style paints (modules/worlds.js answers through the styleFor hook) ──────────────────────
  // One style is the video's own (//@style, STY.base). A styleFor hook may hand a scene to another style that build.py
  // bundled (a "world"), or to two of them with a mask between (a world change in flight). While a style paints, the
  // engine's one `style` binding, the fonts, Reel.palette and the sprite namespace are its; afterwards they are put back.
  // A video whose hooks name no world never leaves the first branch of renderScene: it paints exactly as before.
  const STY = { base: null, depth: 0, per: false, t: 0, cur: -1, fonts: new Map(), own: null };
  /** Scene i's world at scene-local `local`: null (the video's own style), a style module, or a change { from, to, k, p, render, opts }. */
  function worldOf(i, local) {
    for (const h of HOOK.styleFor) {
      let r;
      busy++;
      try {
        r = h.fn(i, local);
      } catch (e) {
        throw blame(e, h.id, `styleFor, scene ${i + 1}`);
      } finally {
        busy--;
      }
      if (r == null || r === false) continue;
      if (typeof r === 'string') {
        const st = Reel.styles[r];
        if (!st) throw new Error(`extension '${h.id}' (styleFor, scene ${i + 1}): no style ${quote(r)} is loaded (have: ${Object.keys(Reel.styles).join(', ')}) — build.py bundles the styles its styles(video) hook names`);
        return st === STY.base ? null : st;
      }
      if (typeof r === 'object' && r.from && r.to && typeof r.render === 'function') return r;
      if (typeof r === 'object' && typeof r.background === 'function') return r === STY.base ? null : r;
      throw new Error(`extension '${h.id}' (styleFor, scene ${i + 1}): return nothing, a style module (or its key in Reel.styles) or a change { from, to, k, p, render } — got ${quote(r)}`);
    }
    return null;
  }
  /** The style a world answer shows most of: a change's `from` until it is half done, then its `to`. */
  const dominant = w => (!w ? STY.base || style : w.from ? (w.k < 0.5 ? w.from : w.to) : w);
  /** The style that dominates scene i at `local` (the video's own without a styleFor hook). */
  const styleAt = (i, local) => (HOOK.styleFor.length && STY.base ? dominant(worldOf(i, local)) : style);
  /** The font stacks a style paints with: the //@fonts the scene file names (fontsOwn), else the style's own. */
  function fontStacks(st) {
    const f = st === STY.base || STY.own ? STY.own || Object.assign({}, st.fonts, meta.fonts || {}) : st.fonts || {};
    return { display: fontStack(f.display), body: fontStack(f.body || f.display) };
  }
  /** Make `st` the style that paints: S.style / pal / paint / ink, the fonts, Reel.palette, the sprite namespace. → the style it replaces. */
  function useStyle(st) {
    const prev = style;
    if (!st || st === style) return prev;
    style = st;
    let f = STY.fonts.get(st);
    if (!f) STY.fonts.set(st, (f = fontStacks(st)));
    fonts.display = f.display;
    fonts.body = f.body;
    Reel.palette = st.__palette !== undefined ? st.__palette : PALETTE;
    spriteNS = st === STY.base ? '' : 'w:' + (st.key || st.id) + '|';
    return prev;
  }
  /**
   * Paint scene i at `local` in its world. With a change in flight the scene is painted twice — in the world it leaves onto
   * ctx, in the one it enters into a scratch frame — and the change's render() composites the second over the first. The
   * layout QA hears the world that shows most of the frame (the other render is muted). A top-level picture of a frame in
   * which worlds meet (STY.per) carries its own texture pass: each world's grain stays with its own picture.
   */
  function renderScene(ctx, i, local, hooks) {
    let w = HOOK.styleFor.length && STY.base ? worldOf(i, local) : null;
    if (!w && style === STY.base && !STY.per) return renderSceneIn(ctx, i, local, hooks); // the video's own style: the classic path
    if (w && w.from && hooks === false) w = dominant(w); // a raw render (Reel.marks) has no mask: the world that dominates
    STY.depth++;
    const top = STY.per && STY.depth === 1 && hooks !== false && hooks !== 'world', // a raw render (Reel.marks) or a world alone needs no texture
      prev = style,
      mute = qa.mute;
    try {
      if (!w || !w.from) {
        useStyle(w || STY.base);
        renderSceneIn(ctx, i, local, hooks);
        if (top) texture.draw(ctx, STY.t, i, local);
        return;
      }
      // read the change before anything paints: a render inside this one (Reel.marks) may ask the hook again
      const { from, to, k, p: wp, render: mask, opts, seed } = w,
        B = buffer('worlds:' + STY.depth, true),
        late = k >= 0.5;
      useStyle(from);
      qa.mute = mute || late;
      renderSceneIn(ctx, i, local, hooks);
      if (top) texture.draw(ctx, STY.t, i, local);
      useStyle(to);
      qa.mute = mute || !late;
      renderSceneIn(B, i, local, hooks);
      if (top) texture.draw(B, STY.t, i, local);
      qa.mute = mute;
      const rev = qa.revealed,
        env = {
          k,
          p: wp,
          t: local,
          i,
          seed: seed != null ? seed : seedOf(Reel.seed, 'world', i),
          opts: opts || {},
          W,
          H,
          style: to,
          layer: n => buffer('worlds:L' + n, true),
          snapshot: () => {
            const a = buffer('worlds:out');
            a.drawImage(ctx.canvas, 0, 0, W, H);
            return a.canvas;
          },
          outgoing: () => env.snapshot(),
          from: i,
          frame: sheetInset(to),
          carry: () => {},
          reveal: () => {},
          bg: meta.bg || '#000',
          border: () => {},
          styles: [from, to],
        };
      ctx.save();
      try {
        mask(ctx, B.canvas, env, transitions);
      } catch (e) {
        throw blame(e, null);
      } finally {
        ctx.restore();
        qa.revealed = rev; // a mask inside one scene reveals nothing of another: the cut's own reveal (if any) stands
      }
    } finally {
      qa.mute = mute;
      useStyle(prev);
      STY.depth--;
    }
  }
  /** Paint scene i at `local` in the style that is painting now. */
  function renderSceneIn(ctx, i, local, hooks) {
    const S = scenes[i],
      cur = STY.cur;
    STY.cur = i;
    try {
      paintSceneNow(ctx, S, i, local, hooks);
    } finally {
      STY.cur = cur;
    }
  }
  function paintSceneNow(ctx, S, i, local, hooks) {
    S.t = local;
    S.T = STARTS[i] + local;
    S.p = clamp(local / DURS[i]);
    S.ctx = ctx; // the context this scene is drawn into: S.mark and the blocks' figure marks read its transform
    if (!S.ready) {
      S.ready = true;
      if (S.def.setup) S.state = S.def.setup(S) || {};
    }
    S.tl.apply(local);
    for (const w of S.worlds) w.seek(local);
    // hooks === 'world' (Reel.internals.renderWorld): the world alone — under / over hooks yes; no world hook, no title, no hud
    const only = hooks === 'world',
      ext = hooks !== false && sceneHooked,
      ti = only ? null : titleOf(S);
    ctx.save();
    if (ext) {
      // the world through the extensions: the pass a world hook's draw() paints from, kept per scene and put back
      // afterwards, so a render of the same scene from inside a hook (Reel.marks) cannot disturb this one
      const ps = S._pass || (S._pass = { ctx: null, local: 0, ti: null, draw: null }),
        pc = ps.ctx,
        pl = ps.local,
        pt = ps.ti;
      ps.ctx = ctx;
      ps.local = local;
      ps.ti = ti;
      try {
        if (only || !HOOK.world.length || !worldHooks(ctx, S, local, ps)) {
          paintBackground(ctx, S, local);
          paintContent(ctx, S, local, ti, true);
          paintDecorate(ctx, S, local);
        }
      } finally {
        ps.ctx = pc;
        ps.local = pl;
        ps.ti = pt;
      }
    } else {
      paintBackground(ctx, S, local);
      paintContent(ctx, S, local, ti, false);
      paintDecorate(ctx, S, local);
    }
    if (ti && !ti.world && HOLD.i !== i) paintTitle(ctx, S, local, ti);
    if (ext && !only && HOOK.hud.length) layerHooks(HOOK.hud, 'hud', ctx, S, local);
    ctx.restore();
  }
  /** The world's three parts — what draw.background(), draw.content() and draw.decorate() paint. */
  function paintBackground(ctx, S, local) {
    ctx.save();
    style.background(ctx, S, local);
    ctx.restore();
  }
  function paintContent(ctx, S, local, ti, ext) {
    if (ext && HOOK.under.length) layerHooks(HOOK.under, 'under', ctx, S, local);
    const actor = S.def.actor && !style.character.inStage;
    if (actor && !S.def.actor.front) {
      ctx.save();
      drawActor(ctx, S);
      ctx.restore();
    }
    if (S.blocks && Reel.blocks) {
      ctx.save();
      Reel.blocks.render(ctx, S);
      ctx.restore();
    }
    if (S.def.draw) {
      ctx.save();
      S.def.draw(ctx, S, S.state);
      ctx.restore();
    }
    if (actor && S.def.actor.front) {
      ctx.save();
      drawActor(ctx, S);
      ctx.restore();
    }
    if (ext && HOOK.over.length) layerHooks(HOOK.over, 'over', ctx, S, local);
    if (ti && ti.world) paintTitle(ctx, S, local, ti); // title: { text, world: true } is part of the world, under its camera
  }
  function paintDecorate(ctx, S, local) {
    ctx.save();
    style.decorate(ctx, S, local);
    ctx.restore();
  }
  /** The title and its layout-QA report. */
  function paintTitle(ctx, S, local, ti) {
    if (ti.fitTop) {
      // a title whose lines (at the style's size, around the style's y) would reach into the top strip the apps cover is
      // moved down until its top is at the title band's: a two-line title in a large display face (halftone's 132 px
      // around y 330 starts at y 193). A title that fits is left where it was; a `y` the scene file writes is kept.
      const L0 = layoutText(ctx, ti.text, ti),
        y0 = ti.y == null ? aspect.y(330) : ti.y,
        top = y0 - L0.height / 2;
      if (top < ZONES.safe.y) ti = Object.assign({}, ti, { y: y0 + (ZONES.title.y - top) });
    }
    ctx.save();
    const L = drawTitle(ctx, ti.text, local, ti);
    ctx.restore();
    if (qa.on && L && local >= (ti.at == null ? 0.4 : ti.at) && !(ti.out != null && local > ti.out)) {
      const tx = ti.x == null ? W / 2 : ti.x,
        ty = ti.y == null ? aspect.y(330) : ti.y; // drawTitle lays the lines out around this point (from it, with align: 'left'), and turns them about it (title.rot)
      qa.add({ kind: 'title', scene: S.i, text: String(ti.text).replace(/\*/g, ''), x: ti.align === 'left' ? tx : ti.align === 'right' ? tx - L.width : tx - L.width / 2, y: ty - L.height / 2, w: L.width, h: L.height, size: L.size }, ctx, ti.rot ? { rot: ti.rot, x: tx, y: ty } : null);
    }
  }
  function buffer(i, clear) {
    const cw = canvas.width,
      ch = canvas.height;
    let b = buffers[i];
    if (!b) b = buffers[i] = makeCanvas(cw, ch, true);
    if (b.width !== cw || b.height !== ch) {
      b.width = cw;
      b.height = ch;
    }
    const c = b.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    if ('filter' in c) c.filter = 'none';
    if (clear) c.clearRect(0, 0, cw, ch);
    c.setTransform(cw / W, 0, 0, ch / H, 0, 0);
    c.__scale = cw / W;
    return c;
  }
  /**
   * A moving transition's state for the rest of the frame (captions, QA): the incoming scene i and the outgoing o, and the
   * matrices their pictures were drawn under. CARRY.opt is the captions' option: a chunk of words follows its own scene.
   */
  // A transition marked holdTitle (match, morph: modules/morph.js) scales the pictures it carries; the incoming scene's
  // title is painted after the composite instead, at its own size and place, fading in with the cut (HOLD.i: that scene).
  const HOLD = { i: -1 };
  const CARRY = {
    on: false,
    i: -1,
    o: -1,
    mi: null,
    mo: null,
    opt: {
      place: ch => {
        // a chunk of the last sentence heard after a loop's wrap (loop: { narration: 'across' }: its words carry wrap) is
        // the last scene's: it rides that picture, as it did on the frame before the wrap
        const s = ch.words[0] && ch.words[0].wrap ? SCENES - 1 : sceneAt(ch.t0),
          m = s === CARRY.i ? CARRY.mi : s === CARRY.o ? CARRY.mo : null;
        return m && (m[0] !== 1 || m[1] || m[2] || m[3] !== 1 || m[4] || m[5]) ? m : null; // a picture that holds still keeps its words still
      },
    },
  };
  /** The depth (frame px) of the border of the style's sheet, which stays on the lens (modules/camera.js knows each style's), or 0. */
  function sheetInset(st) {
    if (st === undefined) st = style;
    const C = Reel.camera && Reel.camera.core,
      tr = C && typeof C.traits === 'function' ? C.traits(st) : null,
      own = st && st.camera && st.camera.frame;
    const m = tr ? tr.frame : own;
    return typeof m === 'number' && m > 0 ? m : 0;
  }
  function transitionFor(i) {
    const own = scenes[i].def.transition || {},
      fn = own.type && transitions[own.type],
      o = Object.assign(
        { type: 'dissolve', duration: 0.9, ease: 'ioCubic', intro: true },
        styleAt(i, 0).transition, // the style of the world the cut leads into (the video's own: //@style)
        (beats[i] && beats[i].transition) || {},
        fn && fn.defaults ? (typeof fn.defaults === 'function' ? fn.defaults(i) : fn.defaults) : null, // a type's own length and ease (modules/cuts.js), under what the scene writes
        own,
      ),
      k = Math.min(scenes[i].timeScale, i > 0 ? shortScale(DURS[i - 1]) : 1); // around a short beat the cut is short too: the shorter neighbour decides
    o.duration = cutSeconds(o.type, o.duration, own.duration != null, DURS[i], k);
    return HOOK.transition.length ? transitionHooks(i, o) : o;
  }
  /** The transition hooks: each may hand back a replacement for the cut into scene i. */
  function transitionHooks(i, o) {
    for (const h of HOOK.transition) {
      let r;
      busy++;
      try {
        r = h.fn(i, o);
      } catch (e) {
        throw blame(e, h.id, `transition into scene ${i + 1}`);
      } finally {
        busy--;
      }
      if (r == null || r === false || r === o) continue;
      const where = `extension '${h.id}' (transition into scene ${i + 1})`;
      if (typeof r !== 'object' || Array.isArray(r)) throw new Error(`${where}: return a transition spec such as { type: 'wipe', duration: 0.6 }, or nothing to keep the cut — got ${quote(r)}`);
      // a tweak (no type: tension's length) keeps every key of the cut it tweaks; a new type is a new cut
      const n = r.type == null ? Object.assign({}, o, r) : Object.assign({ type: o.type, duration: o.duration, ease: o.ease, intro: o.intro }, r);
      if (!n.render && !transitions[n.type]) throw new Error(`${where}: unknown transition type ${quote(n.type)} (have: ${Object.keys(transitions).join(', ')}) — or give the spec its own render(ctx, incoming, env)`);
      if (n.type === 'cut') n.duration = 0;
      else if (!(typeof n.duration === 'number' && n.duration >= 0)) throw new Error(`${where}: duration must be seconds, 0 or more — got ${quote(r.duration)}`);
      else n.duration = Math.min(DURS[i], n.duration); // nothing outlasts its scene
      o = n;
    }
    return o;
  }

  // ── the texture pass: identity and accent ─────────────────────────────────
  // A style's texture is two different things. Its IDENTITY is what the style is — paper, grain, a print screen, a
  // vignette. It holds still, so a video encoder pays for it once. Its ACCENT is texture that moves on purpose — grain
  // that boils, film weave, flicker — and the encoder pays for every frame of it (retro's 12 fps weave: about ten times
  // the bitrate of the same picture on still paper). The mode says which of the two a frame gets:
  //     'static'  the identity only        'live'  identity + accent at full amount        'off'  no texture pass
  // It comes from //@texture, else from the style's own `textureMode`, else it is 'live' (what every style did before
  // the split). A scene overrides it with `texture: 'static' | 'live' | 'off'`, or lets the accent in for one beat with
  // `texture: { accent: 0…1, from, to, fade }` (scene-local seconds or word anchors; outside the window the amount is 0).
  // A style that implements identity(ctx, env) and accent(ctx, t, amount, env) is drawn that way. Any other style goes
  // through its classic texture(ctx, t): held at t = 0 while the amount is 0, live as soon as it is not.
  const texture = {
    MODES: ['static', 'live', 'off'],
    FROZEN: 0, // the time a classic texture(ctx, t) is held at in static mode: the frame keeps the grain of t = 0
    forced: null,
    drivers: [],
    env: { W: 0, H: 0, t: 0, i: 0, local: 0, amount: 0, mode: 'live' }, // what identity / accent are told about the frame
    /** The video's mode: //@texture, else the style's own default, else 'live'. */
    base() {
      return texture.forced || meta.texture || (style && style.textureMode) || 'live';
    },
    /**
     * Read one scene's `texture` key against the video's mode. Pure (i is the scene index its anchors resolve in).
     * → { mode: 'static' | 'live' | 'off' } or { mode: 'accent', accent, from, to, fade }. Throws on anything else.
     */
    resolve(key, base, i) {
      const want = "'static', 'live', 'off' or { accent: 0…1, from, to }";
      if (key == null) return { mode: base || 'live' };
      if (typeof key === 'string') {
        if (!texture.MODES.includes(key)) throw new Error(`scene ${i + 1}: texture must be ${want} — got ${JSON.stringify(key)}`);
        return { mode: key };
      }
      if (typeof key !== 'object' || Array.isArray(key)) throw new Error(`scene ${i + 1}: texture must be ${want} — got ${JSON.stringify(key)}`);
      const odd = Object.keys(key).filter(k => !['accent', 'from', 'to', 'fade'].includes(k));
      if (odd.length) throw new Error(`scene ${i + 1}: texture has no key ${JSON.stringify(odd[0])} — write { accent: 0…1, from, to, fade }`);
      const accent = key.accent == null ? 1 : key.accent,
        fade = key.fade == null ? 0 : key.fade;
      if (typeof accent !== 'number' || !(accent >= 0 && accent <= 1)) throw new Error(`scene ${i + 1}: texture.accent must be a number from 0 to 1 — got ${JSON.stringify(key.accent)}`);
      if (typeof fade !== 'number' || !(fade >= 0)) throw new Error(`scene ${i + 1}: texture.fade must be seconds, 0 or more — got ${JSON.stringify(key.fade)}`);
      const from = timeOf(i, key.from == null ? '@start' : key.from),
        to = timeOf(i, key.to == null ? '@end' : key.to);
      if (!(to > from)) throw new Error(`scene ${i + 1}: texture.from (${JSON.stringify(key.from)} = ${from} s) must come before texture.to (${JSON.stringify(key.to)} = ${to} s)`);
      return { mode: 'accent', accent, from, to, fade };
    },
    /** The accent amount (0…1) a resolved spec gives at a scene-local time. Pure. */
    amountOf(spec, local) {
      if (spec.mode === 'live') return 1;
      if (spec.mode !== 'accent' || local < spec.from || local >= spec.to) return 0;
      return spec.accent * (spec.fade > 0 ? clamp(Math.min(local - spec.from, spec.to - local) / spec.fade) : 1);
    },
    /** Scene i's resolved spec (see resolve). QA's `force` wins over everything. */
    spec(i) {
      if (texture.forced) return { mode: texture.forced };
      const S = scenes[i],
        base = texture.base();
      if (!S) return { mode: base };
      // one spec per base mode: with living styles the base changes with the world on screen, so keep each one
      const by = S._tex || (S._tex = new Map());
      let spec = by.get(base);
      if (!spec) {
        spec = texture.resolve(S.def.texture, base, i);
        spec.own = S.def.texture != null; // the scene file says it itself: that is direction, and it is final
        by.set(base, spec);
      }
      return spec;
    },
    /** 'static' | 'live' | 'off' | 'accent' for scene i. */
    mode: i => texture.spec(i).mode,
    /**
     * How much accent texture scene i gets at scene-local time `local`: 0 (still) … 1 (the style's full moving texture).
     * This is the number a driver may raise or lower (see drive) and the one styles receive in accent(ctx, t, amount).
     */
    amount(i, local) {
      const spec = texture.spec(i);
      let a = texture.amountOf(spec, local);
      // what a scene says itself is final, off is off, and a forced mode is a measurement, not a performance
      if (spec.own || spec.mode === 'off' || texture.forced) return a;
      for (const fn of texture.drivers) {
        const v = fn(i, local, a, spec);
        if (v != null && isFinite(v)) a = clamp(+v);
      }
      return a;
    },
    /**
     * Let something else move the accent — the tension curve, the music, a camera hit:
     *   Reel.texture.drive((i, local, amount, spec) => Math.max(amount, 0.6 * tensionAt(i, local)))
     * The function gets the amount resolved so far and returns the new one (undefined: no opinion). It must be a pure
     * function of its arguments. It is asked about the scenes that leave the texture to the video's mode: a scene with
     * a `texture` key of its own keeps exactly what it asked for, and under //@texture off nothing is drawn at all.
     * Returns a function that removes the driver.
     */
    drive(fn) {
      if (typeof fn !== 'function') throw new Error('Reel.texture.drive needs a function: (i, local, amount, spec) => amount');
      texture.drivers.push(fn);
      state.lastKey = null; // the same t is a different frame now
      return () => {
        const k = texture.drivers.indexOf(fn);
        if (k >= 0) texture.drivers.splice(k, 1);
        state.lastKey = null;
      };
    },
    /** Mode and amount at a global time — what tools print: { scene, mode, amount }. */
    at(T) {
      const t = clamp(+T || 0, 0, DURATION),
        i = sceneAt(t);
      return { scene: i, mode: texture.mode(i), amount: texture.amount(i, Math.max(0, t - STARTS[i])) };
    },
    /**
     * QA only: force one mode on every scene ('static' | 'off' | 'live'; null lifts it). sheet.py renders the same
     * frames with the texture held still to find out how much of a scene's motion — and bitrate — is texture.
     */
    force(mode) {
      if (mode != null && !texture.MODES.includes(mode)) throw new Error(`Reel.texture.force: ${JSON.stringify(mode)} is not one of ${texture.MODES.join(', ')}`);
      texture.forced = mode || null;
      state.lastKey = null; // the same t is a different frame now
      return texture.forced;
    },
    /** Build time (node): every scene's `texture` key, as one-line problems. */
    validate(v) {
      const out = [];
      ((v && v.scenes) || []).forEach((s, i) => {
        if (!s || typeof s !== 'object' || s.texture == null) return;
        try {
          texture.resolve(s.texture, 'live', i);
        } catch (e) {
          out.push(/texture/.test(e.message) ? e.message : e.message + ' (in its texture window)');
        }
      });
      return out;
    },
    /**
     * What tools need to know: the video's mode, where it came from, whether the style splits, each scene's spec —
     * with `own: true` where the scene file asked for it itself (a `texture` key on the scene), which makes it directed.
     */
    info() {
      return {
        mode: texture.base(),
        from: texture.forced ? 'forced' : meta.texture ? 'meta' : style && style.textureMode ? 'style' : 'default',
        split: !!(style && style.identity && style.accent),
        driven: texture.drivers.length > 0,
        scenes: scenes.map((S, i) => Object.assign({ own: false }, texture.spec(i))),
      };
    },
    /** The pass itself: after the scene (or the transition) is on the frame, before the captions. */
    draw(ctx, t, i, local) {
      const spec = texture.spec(i);
      if (spec.mode === 'off') return;
      const amount = texture.amount(i, local);
      if (style.identity && style.accent) return texture.split(style, ctx, t, i, local, amount, spec.mode);
      ctx.save();
      style.texture(ctx, amount > 0 ? t : texture.FROZEN);
      ctx.restore();
    },
    /** A split style's two layers: identity always, accent only when the amount is above 0. */
    split(st, ctx, t, i, local, amount, mode) {
      const env = texture.env; // one object for every frame (valid during the call only)
      env.W = W;
      env.H = H;
      env.t = t;
      env.i = i;
      env.local = local;
      env.amount = amount;
      env.mode = mode;
      ctx.save();
      st.identity(ctx, env);
      ctx.restore();
      if (amount > 0) {
        ctx.save();
        st.accent(ctx, t, amount, env);
        ctx.restore();
      }
    },
    /** texture(ctx, t) of a split style that does not write its own: identity + the accent at full amount, at time t. */
    classic(st, ctx, t) {
      const i = sceneAt(clamp(+t || 0, 0, DURATION));
      texture.split(st, ctx, t, i, Math.max(0, t - (STARTS[i] || 0)), 1, 'live');
    },
  };
  Reel.texture = texture;

  /**
   * WORLD TIME — the one place it is made. A frame is asked for at a clock time t (the frame index / fps: what the
   * viewer's playhead reads, what the narration, the captions and the outro fade follow). The picture is drawn at the
   * world time this returns: every S.t / S.T, the scene that is on screen, the transitions, the camera, the tracks, the
   * actor and the texture read it. The time hooks (modules/timewarp.js: `time: [[clock, world, ease], …]`, a stutter, a
   * scene's `rewind`) map one to the other; without one — or when they keep it — world time IS the clock, bit for bit.
   * A //@loop on video's world wraps round the loop; any other video's stays inside 0…DURATION.
   */
  function worldTime(t) {
    if (!HOOK.time.length) return t;
    let w = t;
    for (const h of HOOK.time) {
      let r;
      busy++;
      try {
        r = h.fn(w, t);
      } catch (e) {
        throw blame(e, h.id, `time, ${t.toFixed(3)} s`);
      } finally {
        busy--;
      }
      if (r == null) continue;
      if (typeof r !== 'number' || !isFinite(r)) throw new Error(`extension '${h.id}' (time, ${t.toFixed(3)} s): return the world time in seconds, or nothing to keep it — got ${quote(r)}`);
      w = r;
    }
    if (w === t) return t;
    return meta.loop === 'on' ? ((w % DURATION) + DURATION) % DURATION : clamp(w, 0, DURATION);
  }
  /**
   * Draw the frame for time t (seconds). Pure: the same t always produces the
   * same pixels. This is the only entry point that touches the main canvas.
   */
  function render(t, force) {
    t = clamp(+t || 0, 0, DURATION);
    const key = t + '|' + canvas.width;
    if (!force && key === state.lastKey) return;
    state.lastKey = key;
    const p0 = performance.now(); // perf probe only — never feeds drawing
    const w = worldTime(t), // the picture's time: t itself unless a time hook warps it (the captions keep t)
      i = sceneAt(w),
      local = Math.max(0, w - STARTS[i]),
      ctx = mctx,
      cw = canvas.width,
      ch = canvas.height;
    ctx.setTransform(cw / W, 0, 0, ch / H, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.__scale = state.scale = cw / W;
    FR.t = t; // the clock: captions, the outro fade
    FR.T = w; // the world: everything drawn
    FR.i = i;
    FR.local = local;
    const own = qa.always && !qa.on; // collect the frame's reports for a module that reads them (qa.always), as the layout QA would
    if (own) {
      qa.items = [];
      qa.revealed = null;
      qa.on = true;
    }
    try {
      if (HOOK.frame.length) {
        ctx.fillStyle = meta.bg || '#fff'; // a frame hook may move or shrink the frame: the edges it uncovers are the page colour
        ctx.fillRect(0, 0, W, H);
        frameLevel(0);
      } else paintFrameBody(ctx, w, i, local);
    } finally {
      if (own) {
        qa.on = false;
        qa.items = [];
        qa.revealed = null;
      }
    }
    const ms = performance.now() - p0,
      st = state.stats;
    st.last = ms;
    st.frames++;
    st.avg += (ms - st.avg) / Math.min(st.frames, 120);
    if (ms > st.max) st.max = ms;
    state.time = t;
  }
  /** Everything a frame paints, in order (the frame hooks wrap all of it): scene or transition → POST → texture → captions → TOP → QA → fade. */
  function paintFrameBody(ctx, t, i, local) {
    const tr = transitionFor(i),
      loops = meta.loop === 'on',
      wrap = i === 0 && loops && SCENES > 1, // a loop's scene 1 is cut into from its LAST scene: the wrap is a cut like any other
      cutting = local < tr.duration && (i > 0 || tr.intro) && (i > 0 || wrap || !loops);
    CARRY.on = false;
    // living styles: the world this frame shows most of (its captions, texture and frame hooks are that world's), and
    // whether two worlds meet in it (then every picture carries its own texture). Without a world: the video's own style.
    let shows = style;
    STY.per = false;
    if (HOOK.styleFor.length && STY.base) {
      const wi = worldOf(i, local);
      shows = dominant(wi);
      STY.per = !!(wi && wi.from);
      if (cutting && (i > 0 || wrap)) {
        const o = i > 0 ? i - 1 : SCENES - 1,
          wo = worldOf(o, DURS[o] + local),
          so = dominant(wo);
        if (so !== shows || (wo && wo.from)) {
          STY.per = true;
          if (E(tr.ease)(local / tr.duration) < 0.5) shows = so;
        }
      }
      STY.t = t;
    }
    STY.shown = shows;
    if (shows !== style) {
      const prev = useStyle(shows);
      try {
        paintFrameIn(ctx, t, i, local, tr, loops, wrap, cutting);
      } finally {
        useStyle(prev);
        STY.per = false;
      }
    } else
      try {
        paintFrameIn(ctx, t, i, local, tr, loops, wrap, cutting);
      } finally {
        STY.per = false;
      }
  }
  function paintFrameIn(ctx, t, i, local, tr, loops, wrap, cutting) {
    if (cutting) {
      // outgoing scene straight onto the frame, incoming scene offscreen, then the mask
      if (i > 0 || wrap) {
        const o = i > 0 ? i - 1 : SCENES - 1;
        qa.mute = true; // the outgoing scene is on its way out: layout QA judges the scene that owns this frame
        renderScene(ctx, o, DURS[o] + local);
        qa.mute = false;
      } else if (style.blank) {
        ctx.save();
        style.blank(ctx, scenes[0]);
        ctx.restore();
      } else {
        ctx.fillStyle = meta.bg || '#fff';
        ctx.fillRect(0, 0, W, H);
      }
      const B = buffer(1),
        p = local / tr.duration,
        q0 = qa.items.length; // the incoming scene's reports start here (the outgoing scene was muted)
      const holdT = !tr.render && !!(transitions[tr.type] && transitions[tr.type].holdTitle);
      HOLD.i = holdT ? i : -1;
      try {
        renderScene(B, i, local);
      } finally {
        HOLD.i = -1;
      }
      const env = {
        k: E(tr.ease)(p),
        p,
        t: local,
        i,
        seed: seedOf(Reel.seed, 'tr', i),
        opts: tr,
        W,
        H,
        style: HOOK.styleFor.length && STY.base ? styleAt(i, local) : style, // the incoming scene's (its world's)
        layer: n => buffer(2 + n, true),
        snapshot: () => {
          const a = buffer(0);
          a.drawImage(canvas, 0, 0, W, H);
          return a.canvas;
        },
        // for the transitions that MOVE the pictures (see TRAVEL): which scene is leaving (-1: the opening, from the blank
        // page), the depth of the style's sheet border, the outgoing picture as a canvas, and carry(mIn, mOut) — the frame
        // matrices [a, b, c, d, e, f] the incoming and the outgoing picture were drawn under — and reveal(mask) (QA only).
        from: i > 0 ? i - 1 : wrap ? SCENES - 1 : -1,
        get frame() {
          return sheetInset(env.style);
        },
        outgoing: () => {
          const a = buffer(0);
          a.drawImage(ctx.canvas, 0, 0, W, H);
          return a.canvas;
        },
        carry: (mIn, mOut) => {
          CARRY.on = true;
          CARRY.mi = mIn;
          CARRY.mo = mOut || null;
        },
        reveal: c => {
          if (qa.on) qa.revealed = c;
        },
        bg: meta.bg || '#000',
        border: () => borderFade(ctx, B.canvas, env), // a framed style: the new scene's sheet border fades in over the old one's
      };
      ctx.save();
      if (tr.render) tr.render(ctx, B.canvas, env, transitions);
      else (transitions[tr.type] || transitions.dissolve)(ctx, B.canvas, env);
      ctx.restore();
      if (CARRY.on) {
        CARRY.i = i;
        CARRY.o = env.from;
        // the layout QA judges the incoming scene where the move has put it; `carried` says the transition did it
        if (qa.on)
          for (let n = q0; n < qa.items.length; n++) {
            const it = qa.items[n];
            if (it.kind === 'offscreen') continue;
            qa.place(it, CARRY.mi);
            it.carried = true;
          }
      }
      const hti = holdT ? titleOf(scenes[i]) : null;
      if (hti && !hti.world) {
        // the held title: unscaled, over the composite, as the incoming picture comes in (the glue's mix)
        ctx.save();
        ctx.globalAlpha = clamp(env.incoming == null ? env.k : env.incoming);
        paintTitle(ctx, scenes[i], local, hti);
        ctx.restore();
      }
    } else renderScene(ctx, i, local);
    if (HOOK.post.length) frameHooks(HOOK.post, 'post', ctx);
    if (!STY.per) texture.draw(ctx, t, i, local); // where worlds meet, each picture has had its own
    if (capWords && capWords.length) {
      ctx.save();
      const cs = video.captionStyle,
        // one word at a time (stage 18): the style's chip colours do not apply — white type, its outline, the highlight
        wordMode = !!cs && (cs.mode === 'word' || cs.mode === 'phrase'),
        box = drawCaptions(
          ctx,
          capWords,
          loops && FR.t >= DURATION ? FR.t - DURATION : FR.t, // a loop's clock is round: the instant after the last frame is 0 s
          wordMode
            ? Object.assign(
                { highlight: (style.captionStyle && style.captionStyle.highlight) || meta.ui },
                safeLayout ? { bottom: ZONES.captions.y + ZONES.captions.h - 5 } : null,
                cs.plate && style.captionStyle ? { chip: style.captionStyle.chip } : null,
                style.captionStyle && style.captionStyle.word, // the style's own big captions: font, weight, outline, upper, mark, highlight
                cs,
                cs.color ? { wordColor: cs.color } : null,
                CARRY.on ? CARRY.opt : null,
              )
            : Object.assign({ highlight: meta.ui }, safeLayout ? { bottom: ZONES.captions.y + ZONES.captions.h - 5 } : null, style.captionStyle, cs, CARRY.on ? CARRY.opt : null),
        );
      ctx.restore();
      // a chip faded below half is reported too while its plate shows: the layout QA's ghost check (a plate with no words to read)
      if (box && (box.alpha > 0.5 || box.plate > 0.08)) {
        const it = Object.assign({ kind: 'caption', scene: i }, box);
        if (it.m) {
          const m = it.m;
          delete it.m;
          if (qa.on) {
            qa.place(it, m);
            it.carried = true;
          }
        }
        qa.add(it, ctx);
      }
    }
    if (HOOK.top.length) frameHooks(HOOK.top, 'top', ctx);
    if (HOOK.qa.length && qa.on && !qa.mute) qaHooks();
    // a loop has no end to fade out of: its last frame runs into its first
    const fade = loops ? 0 : prog(FR.t, DURATION - (meta.outro == null ? 0.45 : +meta.outro), DURATION);
    if (fade > 0) {
      ctx.globalAlpha = smooth(fade);
      ctx.fillStyle = meta.bg || '#000';
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  // No silent failures: every caller of render() — the frame loop, seek(), player.render / layout — gets the same
  // treatment of a frame that throws (see surface). The painter above stays one plain function.
  const paintFrame = render;
  render = function (t, force) {
    try {
      paintFrame(t, force);
    } catch (err) {
      state.lastKey = null; // the frame is unfinished: never treat it as drawn
      throw surface(err);
    }
  };

  const WARM_AT = [0.02, 1.3, 2.6, 4, 5.5, 7.2]; // of an 8 s scene — scaled to the scene's own length
  /**
   * Paint one more slice of scene i's sprites ahead of time so its first
   * frames do not hitch. Touches caches only — never the visible frame.
   */
  function warm(i) {
    const S = scenes[i];
    if (!S || (S.warmed || 0) >= WARM_AT.length) return false;
    if (!S.warmed) {
      const tr = transitionFor(i),
        fn = transitions[tr.type];
      if (fn && fn.prepare) fn.prepare(seedOf(Reel.seed, 'tr', i), tr);
    }
    renderScene(buffer(1), i, (WARM_AT[S.warmed || 0] * DURS[i]) / 8);
    S.warmed = (S.warmed || 0) + 1;
    return true;
  }
  // Warming draws the NEXT scene, so in the live preview it is the first to meet that scene's error: the same treatment
  // as a frame that throws, instead of an uncaught exception every eighteenth frame until the playhead gets there.
  const warmSlice = warm;
  warm = function (i) {
    try {
      return warmSlice(i);
    } catch (err) {
      throw surface(err);
    }
  };

  // ── frame-budget governor ─────────────────────────────────────────────────
  // Live playback only. Canvas work is rasterised after the script returns, so
  // script time cannot tell whether the device is holding its frame rate — the
  // spacing of animation frames can. When frames keep arriving late, the backing
  // store drops one resolution step (the one lever that scales every style, 2D
  // or WebGL). After a long clean run it climbs back, and a climb that does not
  // survive the next scene change is not tried again. Only motion is ever
  // reduced, and never below ¾ of a backing pixel per CSS pixel: a paused or
  // seeked frame is redrawn at full resolution, and capture mode never uses the
  // governor at all. Reel.config.adaptive = false pins the resolution.
  const QUALITY = [1, 0.82, 0.66, 0.5],
    RING = 24;
  const gov = {
    q: 0,
    max: QUALITY.length - 1,
    floor: 0,
    period: 0,
    idle: [],
    waited: 0,
    last: 0,
    ring: new Float32Array(RING),
    n: 0,
    skip: 0,
    gap: false,
    clean: 0,
    sinceUp: 1e9,
  };
  /** Feed one frame interval (ms): returns -1 to drop a quality step, +1 to climb, 0 to hold. A plain state machine — no DOM, no clock. */
  function govern(dt) {
    if (!(dt > 0)) return 0;
    const lone = dt > 250 && !gov.gap; // one long gap is a tab switch or a debugger pause, not a frame rate
    gov.gap = dt > 250;
    if (lone) return 0;
    if (gov.skip > 0) {
      gov.skip -= Math.min(dt, 250); // start-up and seek hitches (cold caches, shader compiles) are not the steady state
      return 0;
    }
    const late = Math.max(24, gov.period * 1.5); // slower than ~42 fps, and at least one display refresh missed
    gov.ring[gov.n++ % RING] = dt;
    gov.sinceUp += dt;
    const full = gov.n >= RING; // only a whole window at the current quality is judged
    let n = 0,
      crawl = gov.n >= 6; // …except six frames in a row under 10 fps, which cannot wait for one
    for (let i = 0; i < RING; i++) if (gov.ring[i] > late) n++;
    for (let i = 1; i <= 6 && crawl; i++) crawl = gov.ring[(gov.n - i) % RING] > 100;
    if ((full && n >= 14) || crawl) {
      gov.clean = 0;
      if (gov.q >= gov.max) return 0;
      if (gov.sinceUp < 10500) gov.floor = gov.q + 1; // the last climb did not survive a scene change: stop trying it
      return -1;
    }
    gov.clean = full && n <= 2 ? gov.clean + dt : 0;
    return gov.clean > 9500 && gov.q > gov.floor ? 1 : 0;
  }
  function setQuality(q) {
    if (q < gov.q) gov.sinceUp = 0;
    gov.q = q;
    gov.n = 0;
    gov.clean = 0;
    fit(true);
  }
  /** Playback (re)started or jumped: give the caches a moment before judging the frame rate again. */
  function settle() {
    gov.skip = 900; // ms of playback
    gov.n = 0;
    gov.clean = 0;
    gov.gap = false;
  }

  // ── clock + transport ─────────────────────────────────────────────────────
  // Audio (when running) is the master clock; otherwise the monotonic timer.
  const audio = () => Reel.audio;
  function now() {
    const a = audio();
    if (a && a.running && a.running()) return a.time();
    return clock.t0 + (performance.now() - clock.p0) / 1000;
  }
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = ts - gov.last;
    gov.last = ts;
    if (!state.playing) {
      // Nothing is drawn on idle frames, so their spacing is the display's own cadence.
      if (dt > 1 && dt < 250 && gov.idle.push(dt) >= 8) {
        gov.period = gov.idle.sort((a, b) => a - b)[4];
        gov.idle.length = 0;
      }
      if (state.preroll && (gov.period || ++gov.waited > 12)) play(); // autoplay starts as soon as the cadence is known
      return;
    }
    let t = now();
    if (t >= DURATION) {
      if (meta.loop === 'on') {
        jump(0);
        return;
      }
      t = DURATION;
      state.playing = false;
      state.ended = true;
      if (audio()) audio().pause();
      if (gov.q) fit(true); // the resting frame is full resolution
    }
    if (config.adaptive && gov.period && !state.capture) {
      const step = govern(dt);
      if (step) setQuality(gov.q - step);
    }
    render(t);
    updateUI();
    const si = sceneAt(t),
      ks = shortScale(DURS[si]); // a short beat leaves less time: the next scene is warmed sooner and in quicker slices
    if (!state.capture && t - STARTS[si] > 1.4 * ks && state.stats.frames % Math.max(4, Math.round(18 * ks)) === 0) warm(si + 1); // warm the next scene while this one is calm
  }
  function play() {
    state.preroll = false;
    if (state.playing || !state.ready) return;
    if (state.ended || state.time >= DURATION - 1e-3) {
      state.time = 0;
      state.ended = false;
    }
    setClean(false);
    settle();
    state.playing = true;
    if (gov.q) fit(true); // back to the governor's resolution for motion
    clock.t0 = state.time;
    clock.p0 = performance.now();
    if (audio()) audio().play(state.time);
    updateUI(true);
  }
  function pause() {
    state.preroll = false;
    if (!state.playing) return;
    state.time = Math.min(now(), DURATION);
    state.playing = false;
    if (audio()) audio().pause();
    if (gov.q) fit(); // a still frame has no frame rate to protect: redraw it at full resolution
    updateUI(true);
  }
  /** Interactive jump (keeps UI and play state). */
  function jump(t) {
    state.time = clamp(t, 0, DURATION);
    state.ended = false;
    settle();
    clock.t0 = state.time;
    clock.p0 = performance.now();
    if (audio()) audio().seek(state.time, state.playing);
    render(state.time, true);
    updateUI(true);
  }
  function setClean(on) {
    if (state.clean === on) return;
    state.clean = on;
    if (document.body) document.body.classList.toggle('rl-clean', on);
  }
  /**
   * Contract: render a clean, UI-free frame at s seconds. Rendering is
   * synchronous; the returned promise resolves once the frame is presented.
   */
  function seek(s) {
    if (!state.ready) return Promise.resolve(-1);
    pause();
    setClean(true);
    state.time = clamp(+s || 0, 0, DURATION);
    state.ended = false;
    if (audio()) audio().seek(state.time, false);
    render(state.time, true);
    if (root.parent && root.parent !== root) root.parent.postMessage({ type: 'seeked', time: state.time }, '*');
    return new Promise(res => {
      let done = false;
      const fin = () => {
        if (!done) {
          done = true;
          res(state.time);
        }
      };
      requestAnimationFrame(fin);
      setTimeout(fin, 120);
    });
  }

  // ── DOM + UI ──────────────────────────────────────────────────────────────
  const CSS = `
  html,body{margin:0;height:100%;background:var(--rl-bg);overflow:hidden;-webkit-tap-highlight-color:transparent}
  #rl-app{position:fixed;inset:0;display:flex;align-items:center;justify-content:center}
  #rl-wrap{position:relative;cursor:pointer;user-select:none;-webkit-user-select:none;touch-action:manipulation}
  #rl-stage{display:block;width:100%;height:100%}
  #rl-ui{position:absolute;inset:0;pointer-events:none;font:600 14px system-ui,sans-serif}
  .rl-bar{position:absolute;left:3.2%;right:3.2%;top:1.3%;height:max(3px,.42%);display:flex;gap:.7%;pointer-events:auto;padding:10px 0;margin-top:-10px;background-clip:content-box}
  .rl-seg{flex:1;height:100%;border-radius:99px;background:color-mix(in srgb,var(--rl-ui) 26%,transparent);overflow:hidden}
  .rl-seg i{display:block;height:100%;width:0;background:var(--rl-ui);border-radius:99px}
  .rl-btn{position:absolute;right:3.5%;bottom:2.2%;width:10.5%;aspect-ratio:1;border-radius:50%;border:0;pointer-events:auto;cursor:pointer;background:color-mix(in srgb,var(--rl-ui) 88%,transparent);color:var(--rl-bg);display:grid;place-items:center;box-shadow:0 6px 22px rgba(0,0,0,.22);transition:transform .15s}
  .rl-btn:active{transform:scale(.92)} .rl-btn svg{width:52%;height:52%}
  .rl-hint{position:absolute;right:15.5%;bottom:3.6%;padding:.5em .9em;border-radius:99px;background:color-mix(in srgb,var(--rl-ui) 88%,transparent);color:var(--rl-bg);opacity:0;transition:opacity .4s}
  .rl-hint.on{opacity:1}
  .rl-flash{position:absolute;left:50%;top:50%;width:19%;aspect-ratio:1;margin:-9.5% 0 0 -9.5%;border-radius:50%;background:rgba(0,0,0,.42);display:grid;place-items:center;opacity:0;transform:scale(.8);transition:opacity .25s,transform .25s}
  .rl-flash.on{opacity:1;transform:scale(1)} .rl-flash svg{width:46%;height:46%;fill:#fff}
  .rl-hud{position:absolute;left:3.5%;bottom:2.4%;padding:.45em .7em;border-radius:8px;background:rgba(0,0,0,.6);color:#9effa8;font:12px ui-monospace,monospace;display:none;white-space:pre}
  .rl-clean #rl-ui{display:none} .rl-clean #rl-wrap{cursor:default}`;
  const ICON = {
    on: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z" fill="currentColor"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.4a8 8 0 0 1 0 11.2"/></svg>',
    off: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z"/></svg>',
  };
  function mount() {
    const d = document,
      st = d.createElement('style');
    st.textContent = CSS;
    d.head.appendChild(st);
    d.documentElement.style.setProperty('--rl-bg', meta.bg || '#111');
    d.documentElement.style.setProperty('--rl-ui', meta.ui || '#fff');
    const app = d.createElement('div');
    app.id = 'rl-app';
    app.innerHTML = `<div id="rl-wrap"><canvas id="rl-stage"></canvas><div id="rl-ui"><div class="rl-bar">${'<div class="rl-seg"><i></i></div>'.repeat(SCENES)}</div>
      <div class="rl-flash"></div><div class="rl-hint">Tap for sound</div><button class="rl-btn" aria-label="Sound"></button><div class="rl-hud"></div></div></div>`;
    d.body.appendChild(app);
    wrap = app.firstChild;
    canvas = wrap.querySelector('canvas');
    mctx = canvas.getContext('2d', { alpha: false });
    ui.fills = [...wrap.querySelectorAll('.rl-seg i')];
    ui.bar = wrap.querySelector('.rl-bar');
    ui.btn = wrap.querySelector('.rl-btn');
    ui.flash = wrap.querySelector('.rl-flash');
    ui.hint = wrap.querySelector('.rl-hint');
    ui.hud = wrap.querySelector('.rl-hud');
    ui.last = [];
    // click zones: left third = back, right third = forward, middle = play/pause
    wrap.addEventListener('click', e => {
      if (state.clean) return;
      const r = wrap.getBoundingClientRect(),
        fx = (e.clientX - r.left) / r.width,
        i = sceneAt(state.time);
      if (fx < 0.28) jump(STARTS[state.time - STARTS[i] < 1.2 ? Math.max(0, i - 1) : i]);
      else if (fx > 0.72) jump(STARTS[Math.min(SCENES - 1, i + 1)]);
      else toggle();
    });
    ui.bar.addEventListener('click', e => {
      e.stopPropagation();
      const r = ui.bar.getBoundingClientRect();
      jump(clamp((e.clientX - r.left) / r.width) * DURATION);
    });
    ui.btn.addEventListener('click', e => {
      e.stopPropagation();
      if (audio()) audio().toggle(state.time, state.playing);
      updateUI(true);
    });
    d.addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const i = sceneAt(state.time),
        k = e.key;
      if (k === ' ' || k === 'k') toggle();
      else if (k === 'ArrowRight') jump(e.shiftKey ? state.time + 1 : STARTS[Math.min(SCENES - 1, i + 1)]);
      else if (k === 'ArrowLeft') jump(e.shiftKey ? state.time - 1 : STARTS[Math.max(0, state.time - STARTS[i] < 1.2 ? i - 1 : i)]);
      else if (k === '.') {
        pause();
        jump(state.time + 1 / 24);
      } else if (k === ',') {
        pause();
        jump(state.time - 1 / 24);
      } else if (k === 'Home') jump(0);
      else if (k === 'End') jump(DURATION - 0.01);
      else if (k >= '0' && k <= '9') {
        const n = (+k + 9) % 10; // 1…9 are scenes 1…9, 0 is scene 10
        if (n < SCENES) jump(STARTS[n]);
      } else if (k === 'm') {
        if (audio()) audio().toggle(state.time, state.playing);
        updateUI(true);
      } else if (k === 'f') {
        if (d.fullscreenElement) d.exitFullscreen();
        else if (app.requestFullscreen) app.requestFullscreen();
      } else if (k === 'd') ui.hud.style.display = ui.hud.style.display === 'block' ? 'none' : 'block';
      else return;
      e.preventDefault();
    });
    root.addEventListener('resize', fit);
    root.addEventListener('message', e => {
      const m = e.data;
      if (!m || typeof m !== 'object') return;
      if (m.type === 'seek') seek(m.time);
      else if (m.type === 'play') play();
      else if (m.type === 'pause') pause();
    });
  }
  function toggle() {
    if (state.playing) pause();
    else play();
    ui.flash.innerHTML = state.playing ? ICON.play : ICON.pause;
    ui.flash.classList.add('on');
    clearTimeout(ui.ft);
    ui.ft = setTimeout(() => ui.flash.classList.remove('on'), 420);
  }
  /** Fit the stage to the window; backing store follows devicePixelRatio and the governor's quality step, capped at 1080×1920. */
  function fit(quiet) {
    const vw = root.innerWidth,
      vh = root.innerHeight,
      k = Math.min(vw / W, vh / H),
      cssW = Math.max(1, Math.round(W * k)),
      cssH = Math.max(1, Math.round(H * k));
    wrap.style.width = cssW + 'px';
    wrap.style.height = cssH + 'px';
    // Full quality is one backing pixel per device pixel, never more than 1080 wide. While frames are in
    // motion the governor may lower that, but never below ¾ of a backing pixel per CSS pixel: enough to
    // help a struggling device, never enough to look out of focus.
    const base = state.capture ? 1 : clamp((cssW * (root.devicePixelRatio || 1)) / W, 0.25, 1),
      low = Math.max(0.25, Math.min(base, (cssW * 0.75) / W)),
      lowest = QUALITY.findIndex(q => base * q <= low);
    gov.max = lowest < 0 ? QUALITY.length - 1 : lowest; // the last step that still changes anything on this display
    if (gov.q > gov.max) gov.q = gov.max;
    const s = state.playing && !state.capture ? Math.max(base * QUALITY[gov.q], low) : base,
      cw = Math.round(W * s),
      ch = Math.round(H * s);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
      if (style.resize) style.resize(cw, ch);
      for (const st of Object.values(Reel.styles)) if (st !== style && st.resize) st.resize(cw, ch);
    }
    if (state.ready && quiet !== true) render(state.time, true); // quiet: the frame loop is about to draw anyway
  }
  function updateUI(force) {
    if (state.clean || !ui.fills) return;
    const i = sceneAt(state.time);
    for (let j = 0; j < SCENES; j++) {
      const v = j < i ? 100 : j > i ? 0 : Math.round(((state.time - STARTS[i]) / DURS[i]) * 200) / 2;
      if (ui.last[j] !== v) {
        ui.last[j] = v;
        ui.fills[j].style.width = v + '%';
      } // dirty-checked DOM writes
    }
    const a = audio(),
      on = !!(a && a.audible && a.audible());
    if (force || ui.snd !== on) {
      ui.snd = on;
      ui.btn.innerHTML = on ? ICON.on : ICON.off;
      ui.hint.classList.toggle('on', !on && state.playing && state.time < 6);
    } else if (state.time >= 6 && ui.hint.classList.contains('on')) ui.hint.classList.remove('on');
    if (ui.hud.style.display === 'block')
      ui.hud.textContent = `t ${state.time.toFixed(2)}  scene ${i + 1}\nrender ${state.stats.last.toFixed(1)} ms  avg ${state.stats.avg.toFixed(1)}  max ${state.stats.max.toFixed(1)}\nscale ${state.scale.toFixed(2)}`;
  }

  // ── boot ──────────────────────────────────────────────────────────────────
  Reel.boot = async function () {
    try {
      meta = root.__VIDEO_META__ || {};
      video = Reel._video;
      if (!video) fail('no video registered — the scene file must call Reel.video({...})');
      style = Reel.styles[meta.style];
      if (!style) fail(`style "${meta.style}" is not loaded (have: ${Object.keys(Reel.styles).join(', ') || 'none'})`);
      if (!Array.isArray(video.titles) || video.titles.length !== SCENES)
        fail(`scene file needs exactly ${SCENES} titles (got ${video.titles ? video.titles.length : 0})`);
      if (!Array.isArray(video.scenes) || video.scenes.length !== SCENES)
        fail(`scene file needs exactly ${SCENES} scenes (got ${video.scenes ? video.scenes.length : 0})`);
      Reel.meta = meta;
      Reel.seed = meta.seed != null ? +meta.seed || hashStr(String(meta.seed)) : hashStr(String(meta.title || 'reel'));
      state.capture = /[?#&]capture\b/.test(root.location.search + root.location.hash);
      const f = Object.assign({}, style.fonts, meta.fonts || {});
      fonts.display = fontStack(f.display);
      fonts.body = fontStack(f.body || f.display);
      STY.base = style;
      STY.own = meta.fontsOwn ? f : null; // //@fonts names the fonts: every world speaks in them (else each world its style's own)
      STY.fonts.set(style, { display: fonts.display, body: fonts.body });
      beats = Reel.director
        ? Reel.director.plan(meta.title, video.beats, { seed: Reel.seed, scenes: SCENES, sceneDuration: SCENE_DUR, durations: VARIABLE ? DURS : null })
        : Array.from({ length: SCENES }, (_, i) => ({ i, id: 'beat' + i, intensity: 0.5 }));
      Reel.beats = beats;
      // Captions: the scene file's own list, else the words of the narration manifest (video.captions: false turns them off).
      words = normWords(video.captions || (video.captions !== false && NARRATION ? NARRATION.scenes.flatMap(s => s.words || []) : null));
      capWords = words;
      // loop: { narration: 'across' } (tools/across.py): the last sentence runs on past the wrap — the head of the loop shows its
      // caption too, a copy of the last scene's words one loop earlier, so the chip at the first frame is the chip at the last
      if (meta.loop === 'on' && NARRATION && NARRATION.across > 0 && words && SCENES > 1) {
        const a = STARTS[SCENES - 1],
          tailWords = words.filter(w => w.t0 >= a - 1e-6).map(w => ({ w: w.w, t0: w.t0 - DURATION, t1: w.t1 - DURATION, wrap: true }));
        if (tailWords.length) capWords = tailWords.concat(words);
      }
      safeLayout = video.layout ? video.layout === 'safe' : video.scenes.some(s => s && typeof s === 'object' && (s.blocks || s.say != null));
      Reel.safeLayout = safeLayout;
      mount();
      for (const h of HOOK.boot) {
        busy++;
        try {
          await h.fn({ meta, video, style, beats, W, H, SCENES, DURS, STARTS, DURATION, seed: Reel.seed, capture: state.capture, narration: NARRATION });
        } catch (e) {
          throw blame(e, h.id, 'boot');
        } finally {
          busy--;
        }
      }
      scenes = video.scenes.map(makeScene);
      for (const S of scenes)
        for (const h of HOOK.scene) {
          busy++;
          try {
            h.fn(S);
          } catch (e) {
            throw blame(e, h.id, `scene, scene ${S.i + 1}`);
          } finally {
            busy--;
          }
        }
      // Sound effects may be placed by word: { scene: 3, at: '@bounce', fx: 'pop' } (`scene` counts from 0) or, without
      // `scene`, by a global time spec: { at: '4:@bounce', fx: 'pop' } (scenes from 1) → an absolute time, once, here.
      if (Array.isArray(video.sfx))
        video.sfx = video.sfx.map((e, n) => {
          if (!e || (e.scene == null && e.at == null && typeof e.t === 'number')) return e;
          try {
            return Object.assign({}, e, { t: sfxTime(e), scene: null });
          } catch (err) {
            return fail(`sfx[${n}]: ${err.message}`);
          }
        });
      // Fonts must be resolved before the first frame or text metrics would differ between runs.
      if (document.fonts && document.fonts.load) {
        const all = Object.values(Reel.styles).filter(st => st !== style && st.fonts && !STY.own), // a living-styles video: every bundled world's fonts too
          fams = [...new Set([f.display, f.body].concat(...all.map(st => [st.fonts.display, st.fonts.body])).filter(Boolean))];
        await Promise.all(fams.flatMap(n => [400, 500, 600, 700, 800, 900].map(w => document.fonts.load(`${w} 40px "${n}"`).catch(() => null))));
        await document.fonts.ready;
      }
      if (style.init) await style.init({ W, H, meta, seed: Reel.seed });
      for (const st of Object.values(Reel.styles)) if (st !== style && st.init) await st.init({ W, H, meta, seed: Reel.seed }); // the other worlds' styles
      if (audio())
        audio().init({ meta, style, video, beats, duration: DURATION, sceneDuration: SCENE_DUR, sceneStarts: STARTS, words, seed: Reel.seed, capture: state.capture });
      state.ready = true;
      if (state.capture) setClean(true);
      fit();
      if (!state.capture)
        while (warm(0)) {
          /* first scene is ready before the first frame plays */
        }
      // ?frame=12.5 or ?frame=3:@word — any global time spec (Reel.timeAt: scene 3, a word anchor or scene-local seconds):
      // open on that frame instead of the first one, so a single-frame preview does not pay for a frame nobody asked
      // for. Without it nothing changes. A spec that cannot be read is a boot failure with the parser's own message.
      const fr = /[?#&]frame=([^&#]+)/.exec(root.location.search + root.location.hash);
      let first = 0;
      if (fr) {
        let spec = fr[1];
        try {
          first = timeAt((spec = decodeURIComponent(spec)));
        } catch (err) {
          throw new Error(`?frame=${spec}: ${(err && err.message) || err}`);
        }
      }
      render(first, true);
      updateUI(true);
      requestAnimationFrame(frame);
      root.__ready = true;
      root.dispatchEvent(new Event('reel:ready'));
      if (!state.capture && meta.autoplay !== 'off') state.preroll = true; // the frame loop starts playback after a few idle frames
    } catch (err) {
      root.__error = String((err && err.stack) || err);
      if (!state.errors.length) {
        try {
          fail(String((err && err.message) || err));
        } catch (e) {
          /* already surfaced */
        }
      }
      throw err;
    }
  };

  // ── public surface ────────────────────────────────────────────────────────
  Object.assign(Reel, {
    W,
    H,
    SCENES,
    SCENE_DUR,
    SCENE_DURS: DURS,
    SCENE_STARTS: STARTS,
    DURATION,
    ZONES,
    ASPECT,
    aspect,
    qa,
    timeOf,
    sceneWords,
    scenePhones,
    sceneAt,
    SHORT_SCENE,
    shortScale,
    timeScale,
    cutSeconds,
    quickTitle,
    config,
    state,
    PI,
    TAU,
    clamp,
    lerp,
    prog,
    fract,
    remap,
    smooth,
    ease,
    E,
    spring,
    keys,
    rng,
    hashStr,
    seedOf,
    noise,
    parseColor,
    rgba,
    hex,
    lum,
    lift,
    sink,
    contrast: wcag,
    readable,
    palette: PALETTE,
    makePalette: resolvePalette,
    colorHooks,
    mix,
    shade,
    mixVal,
    grad,
    makeCanvas,
    sprite,
    xf,
    shadow,
    noShadow,
    setBlur,
    hasFilter,
    spline,
    smoothPath,
    blob,
    blobPts,
    shapes,
    pts,
    trace,
    bbox,
    ptsKey,
    type,
    cues,
    timeline,
    Timeline,
    poseAt,
    pose: resolvePose,
    POSES,
    rig,
    face,
    talking,
    mouthName,
    talkMouth,
    physics,
    World,
    transitions,
    reveal,
    warm,
    governor: { step: govern, state: gov, levels: QUALITY },
    // extensions (see "extensions: Reel.extend() and the hook points")
    extend,
    ext,
    validate,
    marks,
    internals: {
      renderScene: (ctx, i, local, o) => {
        if (!scenes[i]) throw new Error(`Reel.internals.renderScene: no scene ${quote(i)} — scenes count from 0 (0–${SCENES - 1}), after boot`);
        if (!(typeof local === 'number' && isFinite(local))) throw new Error(`Reel.internals.renderScene: local must be scene-local seconds — got ${quote(local)} (an outgoing scene runs past its end: DURS[i] + t)`);
        renderAside(ctx, i, local, !(o && o.hooks === false));
      },
      /**
       * Paint scene i's WORLD at scene-local `local` into a frame context: the background, the content with the under /
       * over hooks, the decoration — no world hook, no title, no hud (a picture of the place, as a level of a droste
       * frame shows it: modules/droste.js). The scene's own state is restored afterwards, as with renderScene.
       */
      renderWorld: (ctx, i, local) => {
        if (!scenes[i]) throw new Error(`Reel.internals.renderWorld: no scene ${quote(i)} — scenes count from 0 (0–${SCENES - 1}), after boot`);
        if (!(typeof local === 'number' && isFinite(local))) throw new Error(`Reel.internals.renderWorld: local must be scene-local seconds — got ${quote(local)}`);
        renderAside(ctx, i, local, 'world');
      },
      buffer,
      transitionFor,
      /** After player.layout(t) inside a masked cut: the incoming scene's buffer (its alpha is the mask), 'none' when the mask is empty, else null. */
      revealed: () => qa.revealed || null,
      styleOf: (i, local) => (STY.cur === i || !STY.base || !scenes[i] ? style : styleAt(i, local == null ? 0 : local)),
      activeStyle: () => (STY.base ? style : null),
      baseStyle: () => STY.base,
      sceneAt,
      scene: i => scenes[i],
      /**
       * The captions leave scene i out (a module's boot or scene hook: modules/kinetic.js, whose type is the caption).
       * The narration, its ducking and the word anchors are untouched: only what the caption chip shows.
       */
      captionsOff: i => {
        if (!words || !(i >= 0 && i < SCENES)) return;
        const a = STARTS[i],
          b = i + 1 < SCENES ? STARTS[i + 1] : Infinity;
        capWords = capWords.filter(w => !(w.t0 >= a && w.t0 < b) && !(w.wrap && w.t0 + DURATION >= a && w.t0 + DURATION < b));
      },
      /** The world time the picture is drawn at for clock time t (worldTime: t itself without a time hook). */
      worldTime: t => worldTime(clamp(+t || 0, 0, DURATION)),
    },
  });
  root.seek = seek;
  root.player = {
    seek,
    play,
    pause,
    render: t => render(t, true),
    jump,
    toggle: () => toggle(),
    /** Force pending canvas work to rasterise (QA timing only). */
    flush: () => mctx.getImageData(0, 0, 1, 1).data[0],
    get time() {
      return state.playing ? Math.min(now(), DURATION) : state.time;
    },
    get playing() {
      return state.playing;
    },
    get stats() {
      return state.stats;
    },
    get errors() {
      return state.errors;
    },
    get scenes() {
      return scenes;
    },
    get beats() {
      return beats;
    },
    /** Layout QA: draw the frame at t and return what the title, captions and blocks reported (see sheet.py). */
    layout(t) {
      qa.items = [];
      qa.revealed = null;
      qa.on = true;
      try {
        render(t, true);
      } finally {
        qa.on = false;
      }
      const w = FR.T, // the world time the frame was drawn at (the clock itself unless a time hook warps it)
        i = sceneAt(w),
        local = +(w - STARTS[i]).toFixed(3),
        tr = transitionFor(i),
        L = { scene: i, local, safe: safeLayout, zones: ZONES, items: qa.items };
      if (STY.shown && STY.base && STY.shown !== STY.base) L.world = STY.shown.key || STY.shown.id; // living styles: the world this frame shows (absent: the video's own)
      // inside the cut into this scene: how far the mask has revealed it (0 on its first frame: the frame still shows the
      // scene before it, or the blank page of the opening wipe — the pixels behind its labels are not its own yet)
      if (local < tr.duration && (i > 0 || tr.intro) && (i > 0 || meta.loop !== 'on' || SCENES > 1)) L.cut = E(tr.ease)(local / tr.duration); // a one-scene loop has no cut into it
      return (state.lastLayout = L);
    },
    /** The result of the last layout(t), without drawing the frame again (a 3D frame on a CPU costs seconds). */
    lastLayout: () => state.lastLayout,
    duration: DURATION,
    sceneDuration: SCENE_DUR,
    sceneDurations: DURS,
    sceneStarts: STARTS,
    width: W,
    height: H,
  };
})(typeof window !== 'undefined' ? window : globalThis);
