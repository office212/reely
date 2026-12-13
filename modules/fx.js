/* modules/fx.js — effects that make a stylized scene dense and alive: particles, liquid, light sweeps and flares */
/**
 * Three building blocks, each a pure function of time (no stepping state: any frame renders alone, the same every time).
 *
 *   block: { type: 'particles', kind: 'confetti', burst: '@win' }          a particle system in the block's box
 *   particles: { kind: 'snow', layer: 'back' }                             the same as a layer of a scene (scene-local
 *                                                                          times) or of the video (next to `scenes`,
 *                                                                          global times, from / to) — 'back' behind the
 *                                                                          blocks, 'front' over them, 'hud' over the title
 *   block: { type: 'liquid', container: 'beaker', level: 0.7, fillAt: '@pour', pour: true }
 *   block: { type: 'figure', object: 'bulb', shine: '@new' }               a specular band sweeps across any block
 *   shine: { on: 'title', at: '@word' } · flare: { at: '@word', on: 'figure' }   the same as scene keys
 *
 * PARTICLES. A field is particles spawned by an emitter at known times; particle j is a hash of (seed, j): its spawn time,
 * place, velocity, size, colour, spin. Its position at age a is closed form — ballistic under gravity with linear drag
 * toward a wind (v → wind + g / drag), plus a seeded turbulence (Reel.noise) and a sway — so a frame needs no history.
 * A continuous emitter spawns `rate` a second (count / life: `count` is how many are alive at once); the frame looks at
 * the indices spawned within the last life only. Under //@loop on the rate is rounded so a whole number spawns in a
 * period (the video for a video-level layer, the scene otherwise) and particle j takes the properties of j mod N: the
 * field at t + period is the field at t, exactly. Bursts wrap the same way.
 * Drawing is batched: confetti, sparks and rain are a handful of paths (one per colour × shade × alpha bucket), every
 * other kind a cached sprite (Reel.sprite) blitted per particle.
 *
 * LIQUID. A container's interior is an outline in a unit box; the level follows a fill (from → level over `fill`
 * seconds), keyframes, or a counter block of the scene (`follow`). The surface is the level plus damped standing waves
 * excited where the level starts and stops moving and where a drop lands, a ripple under a pour, and a slow wave that
 * closes over a loop. Blobs (a lava lamp, droplets that merge) are a metaball field traced into crisp contours
 * (marching squares, linked into loops).
 *
 * SHINE AND FLARE. The block (or the title) is drawn again into a scratch buffer, a band is laid over it with
 * 'source-in' — only where the block has paint — and added to the frame: the premium sweep that follows the shape. A
 * flare is an additive glow, a starburst, an anamorphic streak and ghosts toward the frame's centre.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  if (!R || !R.blocks || typeof R.extend !== 'function') return;
  const W = R.W,
    H = R.H,
    TAU = Math.PI * 2,
    quote = v => JSON.stringify(v),
    num = v => typeof v === 'number' && isFinite(v),
    clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v),
    lerp = (a, b, k) => a + (b - a) * k,
    smooth = (a, b, x) => {
      const t = clamp01((x - a) / (b - a));
      return t * t * (3 - 2 * t);
    },
    fract = v => v - Math.floor(v),
    mod = (a, n) => a - n * Math.floor(a / n),
    plain = o => !!o && typeof o === 'object' && !Array.isArray(o),
    pt2 = v => Array.isArray(v) && v.length === 2 && num(v[0]) && num(v[1]);

  /** A seeded hash of three integers → 0…1 (a particle's n-th random number). */
  function hash(a, b, c) {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = Math.imul(h ^ (h >>> 16), 2246822519);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
  }
  const strSeed = s => {
    let h = 2166136261;
    for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return h >>> 0;
  };
  const loops = () => (R.meta || root.__VIDEO_META__ || {}).loop === 'on';

  // ── did you mean ─────────────────────────────────────────────────────────
  function lev(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let x = 1; x <= a.length; x++) {
      const next = [x];
      for (let y = 1; y <= b.length; y++) next[y] = Math.min(row[y] + 1, next[y - 1] + 1, row[y - 1] + (a[x - 1] === b[y - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  }
  function near(word, list) {
    const w = String(word).toLowerCase();
    let best = null,
      bd = Infinity;
    for (const c of list) {
      const d = lev(w, String(c).toLowerCase());
      if (d < bd) ((bd = d), (best = c));
    }
    return best && bd <= Math.max(1, Math.floor(String(best).length / 2)) ? ` — did you mean ${quote(best)}?` : '';
  }

  // ══════════════════════════ particles: the vocabulary ═════════════════════
  /**
   * The kinds. Every number is a default a spec may override (a range [min, max] or one value):
   *   emit     the emitter it uses when the spec names none (burst when it gives `burst`)
   *   count    particles alive at once (a continuous emitter) · per burst: burst
   *   life     seconds a particle lives (fall / rise: until it has crossed the area)
   *   size     px · speed px/s · angle degrees (0 right, 90 down, −90 up) · spread degrees either side
   *   gravity  px/s² down · drag 1/s (the velocity relaxes toward wind + gravity / drag) · wind [x, y] px/s
   *   turb     px of seeded turbulence · sway px of a side-to-side sway (swayHz) · spin rad/s · grow: size × at death
   *   blend    'add' (light) or 'normal' · fade: share of the life it fades out over
   */
  const KINDS = {
    confetti: { about: 'paper squares and strips in the palette that tumble (they flash as they turn), flutter and sway', emit: 'fall', count: 140, burst: 170, life: 4.5, size: [16, 30], speed: [140, 230], burstSpeed: [900, 2300], burstAngle: -90, burstSpread: 70, angle: 90, spread: 8, gravity: 620, drag: 2.6, wind: [0, 0], turb: 18, sway: 38, swayHz: 0.55, spin: 7, fade: 0.15, blend: 'normal' },
    sparks: { about: 'hot streaks that shoot, arc under gravity and cool from white through the accent', emit: 'fountain', count: 180, burst: 160, life: [0.5, 1.2], size: [1.8, 4.4], speed: [700, 1550], burstSpeed: [500, 1700], angle: -90, spread: 38, gravity: 1900, drag: 0.7, turb: 6, fade: 0.55, blend: 'add' },
    bubbles: { about: 'glassy bubbles with a rim and a highlight that rise and wobble', emit: 'rise', count: 36, burst: 40, life: 6, size: [10, 44], speed: [90, 210], angle: -90, spread: 4, gravity: 0, drag: 0, turb: 10, sway: 14, swayHz: 1.3, grow: 1.15, fade: 0.08, blend: 'normal' },
    dust: { about: 'motes that drift slowly and glint in the light', emit: 'area', count: 110, burst: 60, life: [4, 9], size: [2, 7], speed: [4, 22], angle: 0, spread: 180, gravity: 0, drag: 0, turb: 34, fade: 0.35, blend: 'add' },
    snow: { about: 'soft flakes that fall and sway, the near ones larger, faster and softer', emit: 'fall', count: 240, burst: 120, life: 9, size: [3, 15], speed: [60, 160], angle: 90, spread: 6, gravity: 0, drag: 0, wind: [-14, 0], turb: 16, sway: 26, swayHz: 0.28, fade: 0.05, blend: 'normal' },
    rain: { about: 'thin streaks that fall fast and slanted', emit: 'fall', count: 200, burst: 120, life: 2, size: [1.6, 3.4], speed: [1500, 2100], angle: 100, spread: 2, gravity: 0, drag: 0, fade: 0.02, blend: 'normal' },
    smoke: { about: 'billows that roll up from a point — lit on one side, in shade on the other — curl, swell and thin out', emit: 'point', count: 38, burst: 20, life: [2.4, 4.4], size: [84, 140], speed: [60, 125], angle: -90, spread: 16, gravity: 0, drag: 0.35, wind: [26, -10], turb: 58, grow: 2.7, fade: 0.55, blend: 'normal' },
    steam: { about: 'white wisps that rise fast from a point and vanish', emit: 'point', count: 20, burst: 14, life: [1.6, 2.8], size: [60, 110], speed: [90, 170], angle: -90, spread: 12, gravity: 0, drag: 0.5, wind: [12, -20], turb: 30, grow: 2.4, fade: 0.7, blend: 'normal' },
    stars: { about: 'four-pointed glints that flare and fade in place', emit: 'area', count: 46, burst: 40, life: [1.1, 2.4], size: [14, 40], speed: [0, 8], angle: 0, spread: 180, gravity: 0, drag: 0, fade: 0.5, blend: 'add' },
    petals: { about: 'petals that drift down, turning over and over in a breeze', emit: 'fall', count: 60, burst: 60, life: 9, size: [32, 58], speed: [80, 150], angle: 90, spread: 10, gravity: 0, drag: 0, wind: [36, 0], turb: 30, sway: 70, swayHz: 0.33, spin: 2.6, fade: 0.05, blend: 'normal' },
    leaves: { about: 'leaves with a midrib that tumble down in a breeze', emit: 'fall', count: 34, burst: 40, life: 9, size: [44, 78], speed: [90, 170], angle: 90, spread: 10, gravity: 0, drag: 0, wind: [44, 0], turb: 34, sway: 80, swayHz: 0.3, spin: 2.2, fade: 0.05, blend: 'normal' },
    icons: { about: 'any library object (`object`, or `objects: [...]`) emitted as particles — hearts, stars, coins of the style', emit: 'fall', count: 18, burst: 26, life: 7, size: [48, 90], speed: [110, 190], burstSpeed: [700, 1500], burstAngle: -90, burstSpread: 60, burstGravity: 900, angle: 90, spread: 8, gravity: 0, drag: 0, turb: 20, sway: 30, swayHz: 0.4, spin: 1.2, fade: 0.1, blend: 'normal' },
  };
  const ALIAS = { motes: 'dust', twinkles: 'stars', confetto: 'confetti', spark: 'sparks', bubble: 'bubbles', petal: 'petals', leaf: 'leaves', icon: 'icons', star: 'stars' };
  const EMITS = {
    area: 'anywhere in the area, moving at `speed` toward `angle` ± `spread`',
    fall: "from above the area's top edge, falling through it (wider upwind, so a wind never empties a side)",
    rise: "from below the area's bottom edge, rising through it",
    point: 'from `origin` [x, y] (default: the middle of the area’s foot), toward `angle` ± `spread`',
    line: 'from anywhere along `line: [[x0, y0], [x1, y1]]`',
    burst: "all at once at each `burst` time ('@word', a list): out of `origin` in every direction (`spread` 180), slowed by drag",
    fountain: 'a jet up out of `origin` (angle −90, spread 32) that falls back under gravity',
    orbit: 'around `center` (default the area’s middle) at `radius` px (a ring ± 15 %), `tilt` 0…1 flattening it into an ellipse; the far half dimmer',
    attract: "drawn into `target` — a mark ('figure', a label's words, { block: n }) or [x, y] — from the area around it, on a curving path, arriving as they end (`glow`: a light where they land)",
  };
  const LAYERS = ['back', 'front', 'hud'];
  const PARTICLE_KEYS = ['type', 'kind', 'emit', 'count', 'rate', 'life', 'size', 'speed', 'angle', 'spread', 'gravity', 'drag', 'wind', 'turbulence', 'sway', 'spin', 'grow', 'origin', 'line', 'area', 'target', 'center', 'radius', 'tilt', 'burst', 'until', 'colors', 'color', 'object', 'objects', 'opacity', 'blend', 'prewarm', 'seed', 'max', 'glow', 'layer', 'from', 'to', 'at', 'land', 'enter', 'slot', 'box', 'title', 'pulse', 'shine', 'flare'];
  const MAX = 6000;

  // ══════════════════════════ particles: compile ════════════════════════════
  const range = (v, d) => {
    const x = v == null ? d : v;
    return Array.isArray(x) ? [+x[0], +x[1]] : [+x, +x];
  };
  /**
   * A field from its spec → the numbers a frame needs. env:
   *   box     the area { x, y, w, h } (frame px) · time(v) → seconds on the field's clock (a word anchor, a time)
   *   t0      when the field starts (−Infinity: it was always there) · period: seconds it closes over (0: none)
   *   colors  [css, …] resolved · seed · target(): a point { x, y } for `attract` (null: not known yet)
   */
  function compile(spec, env) {
    const kind = ALIAS[spec.kind] || spec.kind || 'dust',
      K = KINDS[kind];
    if (!K) throw new Error(`particles: no kind ${quote(spec.kind)}${near(spec.kind, Object.keys(KINDS))}`);
    const box = env.box,
      time = env.time || (v => +v),
      bursts = spec.burst == null ? [] : (Array.isArray(spec.burst) ? spec.burst : [spec.burst]).map(time),
      emit = spec.emit || (bursts.length ? 'burst' : K.emit),
      cont = emit !== 'burst',
      life = range(spec.life, K.life),
      size = range(spec.size, K.size),
      bursty = emit === 'burst',
      speed = range(spec.speed, bursty && K.burstSpeed ? K.burstSpeed : K.speed),
      P = env.period > 0 ? env.period : 0,
      ang = ((spec.angle != null ? +spec.angle : bursty && K.burstAngle != null ? K.burstAngle : emit === 'fountain' ? -90 : emit === 'rise' ? -90 : emit === 'fall' ? 90 : K.angle) * Math.PI) / 180,
      spread = ((spec.spread != null ? +spec.spread : bursty && K.burstSpread != null ? K.burstSpread : emit === 'burst' ? 180 : emit === 'fountain' ? 32 : emit === 'point' || emit === 'line' ? K.spread : K.spread) * Math.PI) / 180,
      g = spec.gravity != null ? +spec.gravity : bursty && K.burstGravity != null ? K.burstGravity : emit === 'fountain' && !K.gravity ? 1200 : emit === 'burst' && kind === 'confetti' ? 620 : K.gravity,
      drag = spec.drag != null ? +spec.drag : emit === 'burst' && !K.drag ? 2.2 : K.drag,
      wind = spec.wind != null ? (pt2(spec.wind) ? spec.wind : [+spec.wind, 0]) : K.wind || [0, 0],
      turb = spec.turbulence != null ? +spec.turbulence : K.turb || 0,
      sway = spec.sway != null ? +spec.sway : K.sway || 0,
      count = Math.max(1, Math.round(spec.count != null ? +spec.count : cont ? K.count : K.burst)),
      lmean = (life[0] + life[1]) / 2,
      F = {
        kind,
        K,
        emit,
        box,
        seed: env.seed >>> 0,
        life,
        size,
        speed,
        ang,
        spread,
        g,
        drag,
        wind: [+wind[0], +wind[1]],
        turb,
        turbHz: kind === 'smoke' || kind === 'steam' ? 0.45 : 0.22,
        sway,
        swayHz: K.swayHz || 0.4,
        spin: spec.spin != null ? +spec.spin : K.spin || 0,
        grow: spec.grow != null ? +spec.grow : K.grow || 1,
        fade: K.fade,
        blend: spec.blend || K.blend,
        opacity: spec.opacity != null ? +spec.opacity : 1,
        colors: env.colors,
        objects: spec.objects ? spec.objects.slice() : spec.object ? [spec.object] : [],
        t0: env.t0 == null ? -Infinity : env.t0,
        until: spec.until != null ? time(spec.until) : Infinity,
        period: P,
        prewarm: spec.prewarm != null ? !!spec.prewarm : env.t0 === -Infinity || ['area', 'fall', 'rise', 'orbit'].includes(emit),
        bursts,
        count,
        max: Math.min(MAX, spec.max != null ? +spec.max : MAX),
        origin: spec.origin ? R.aspect.point(spec.origin) : [box.x + box.w / 2, emit === 'burst' || emit === 'orbit' || emit === 'attract' ? box.y + box.h / 2 : box.y + box.h * 0.92],
        line: spec.line ? [R.aspect.point(spec.line[0]), R.aspect.point(spec.line[1])] : [[box.x, box.y + box.h / 2], [box.x + box.w, box.y + box.h / 2]],
        center: spec.center ? R.aspect.point(spec.center) : [box.x + box.w / 2, box.y + box.h / 2],
        radius: spec.radius != null ? +spec.radius : Math.min(box.w, box.h) * 0.36,
        tilt: spec.tilt != null ? +spec.tilt : 0.32,
        glow: spec.glow != null ? !!spec.glow : emit === 'attract',
        target: env.target || null,
        cont,
      };
    // fall / rise: a particle lives until it has crossed the area (its own speed), however long the spec's life says
    F.cross = emit === 'fall' || emit === 'rise';
    if (F.cross) {
      const v = Math.max(1, Math.abs(Math.sin(ang)) * speed[0] + Math.abs(F.wind[1]));
      F.life = [Math.min(60, (box.h + 2 * size[1] + 40) / v), Math.min(60, (box.h + 2 * size[1] + 40) / v)];
    }
    F.Lmax = F.cross ? F.life[1] : life[1];
    // the rate a continuous emitter spawns at: `count` alive at once over the mean life (or the spec's own `rate`)
    let rate = spec.rate != null ? +spec.rate : count / (F.cross ? (box.h + 2 * size[1] + 40) / Math.max(1, Math.abs(Math.sin(ang)) * (speed[0] + speed[1]) * 0.5) : lmean);
    if (P > 0) {
      F.N = Math.max(1, Math.round(rate * P));
      rate = F.N / P;
    }
    F.rate = Math.max(1e-3, rate);
    return F;
  }

  // ══════════════════════════ particles: simulate ═══════════════════════════
  /** The pools a frame fills (reused: a frame writes every slot it reads). */
  function pools(n) {
    return { n: 0, cap: n, x: new Float32Array(n), y: new Float32Array(n), vx: new Float32Array(n), vy: new Float32Array(n), s: new Float32Array(n), a: new Float32Array(n), r: new Float32Array(n), f: new Float32Array(n), c: new Uint8Array(n), k: new Float32Array(n), o: new Uint16Array(n), j: new Float64Array(n), g: new Float32Array(n) };
  }
  /** Where particle `key` starts and how it moves at birth → [x, y, vx, vy]. */
  function birth(F, key, out) {
    const u = n => hash(F.seed, key, n),
      b = F.box,
      sp = lerp(F.speed[0], F.speed[1], u(3)),
      a = F.ang + (u(4) * 2 - 1) * F.spread;
    let x, y;
    switch (F.emit) {
      case 'fall':
      case 'rise': {
        // widened upwind by how far the wind carries a particle over its life
        const drift = F.wind[0] * F.life[1] + Math.cos(a) * sp * F.life[1],
          x0 = b.x - Math.max(0, drift) - 40,
          x1 = b.x + b.w - Math.min(0, drift) + 40;
        x = lerp(x0, x1, u(1));
        y = F.emit === 'fall' ? b.y - F.size[1] - 20 - u(2) * 20 : b.y + b.h + F.size[1] + 20 + u(2) * 20;
        break;
      }
      case 'area':
      case 'orbit':
        x = b.x + u(1) * b.w;
        y = b.y + u(2) * b.h;
        break;
      case 'line': {
        const k = u(1);
        x = lerp(F.line[0][0], F.line[1][0], k);
        y = lerp(F.line[0][1], F.line[1][1], k);
        break;
      }
      case 'attract': {
        const tg = F.target || { x: F.center[0], y: F.center[1] },
          th = u(1) * TAU,
          rr = Math.max(b.w, b.h) * lerp(0.42, 0.75, u(2));
        x = tg.x + Math.cos(th) * rr;
        y = tg.y + Math.sin(th) * rr * 0.8;
        break;
      }
      default: {
        // point, burst, fountain: a small disc around the origin
        const th = u(1) * TAU,
          rr = Math.sqrt(u(2)) * (F.emit === 'burst' ? 14 : 10);
        x = F.origin[0] + Math.cos(th) * rr;
        y = F.origin[1] + Math.sin(th) * rr;
      }
    }
    out[0] = x;
    out[1] = y;
    out[2] = Math.cos(a) * sp;
    out[3] = Math.sin(a) * sp;
    return out;
  }
  const B4 = [0, 0, 0, 0];
  /**
   * The particles alive at time t on the field's clock → P (pools; P.n of them). Pure: the same (F, t) gives the same
   * numbers whatever was asked before. Each slot: x y (px), vx vy (px/s), s (size px), a (alpha 0…1), r (rotation rad),
   * f (a second angle: confetti's flip, a twinkle's phase; the depth of an orbit), c (colour index), k (age / life), o (object index).
   */
  function simulate(F, t, P) {
    P = P && P.cap >= F.max ? P : pools(F.max);
    P.n = 0;
    if (!(t >= F.t0 - (F.prewarm ? Infinity : 0))) return P;
    const tt = F.t0 === -Infinity ? t : t - F.t0,
      per = F.period;
    // the field's envelope: it fades in when it starts late and was prewarmed
    let env = F.opacity;
    if (F.prewarm && F.t0 > -Infinity && per <= 0) env *= smooth(0, 0.6, tt);
    if (env <= 0) return P;
    if (F.cont) {
      const r = F.rate,
        hi = Math.floor(tt * r),
        lo0 = Math.floor((tt - F.Lmax) * r) - 1,
        lo = Math.max(F.prewarm || per > 0 ? lo0 : 0, hi - F.max * 2);
      for (let j = lo; j <= hi && P.n < F.max; j++) {
        const key = per > 0 ? mod(j, F.N) : j,
          s = (j + 0.85 * hash(F.seed, key, 0)) / r,
          age = tt - s;
        if (age < 0) continue;
        if (F.t0 > -Infinity && !F.prewarm && s < 0) continue;
        if (F.until < Infinity && s + (F.t0 === -Infinity ? 0 : F.t0) > F.until) continue;
        if (THIN < 1) {
          // a calm stretch of the tension curve thins the field: a particle stays while its own seeded rank is under the
          // share kept, fading over the last 8 % (the same particles every frame: none pops in or out at a step)
          const fade = (THIN - hash(F.seed, key, 13)) / 0.08;
          if (fade <= 0) continue;
          one(F, key, age, fade < 1 ? env * fade : env, P);
          continue;
        }
        one(F, key, age, env, P);
      }
    }
    for (let b = 0; b < F.bursts.length; b++) {
      let age = t - F.bursts[b];
      if (per > 0) age = mod(age, per);
      if (age < 0 || age > F.Lmax) continue;
      for (let j = 0; j < F.count && P.n < F.max; j++) one(F, 100003 * (b + 1) + j, age, env, P);
    }
    return P;
  }
  /** Particle `key` at `age` into its slot (or nothing, when it is dead). */
  function one(F, key, age, env, P) {
    const u = n => hash(F.seed, key, n),
      L = F.cross ? F.life[0] * lerp(1, 1.25, u(5)) : lerp(F.life[0], F.life[1], u(5));
    if (age >= L) return;
    const k = age / L,
      p = birth(F, key, B4),
      depth = u(6), // 0 far … 1 near: the size, and for snow the speed and the softness
      sz0 = lerp(F.size[0], F.size[1], F.kind === 'snow' || F.kind === 'rain' ? depth * depth : depth);
    let x, y, vx, vy;
    if (F.emit === 'orbit') {
      const w = (u(7) < 0.5 ? -1 : 1) * lerp(0.6, 1.3, u(8)) * (F.speed[1] > 0 ? Math.max(0.3, F.speed[1] / 200) : 1),
        th = u(1) * TAU + w * age,
        rr = F.radius * lerp(0.85, 1.15, u(2));
      x = F.center[0] + Math.cos(th) * rr;
      y = F.center[1] + Math.sin(th) * rr * F.tilt;
      vx = -Math.sin(th) * rr * w;
      vy = Math.cos(th) * rr * F.tilt * w;
      P.f[P.n] = Math.sin(th); // + in front, − behind
    } else if (F.emit === 'attract') {
      const tg = F.target || { x: F.center[0], y: F.center[1] },
        e = Math.pow(k, 2.1),
        mx = (p[0] + tg.x) / 2,
        my = (p[1] + tg.y) / 2,
        dx = tg.x - p[0],
        dy = tg.y - p[1],
        curl = (u(7) * 2 - 1) * 0.55,
        cx = mx - dy * curl,
        cy = my + dx * curl,
        bz = q => [(1 - q) * (1 - q) * p[0] + 2 * (1 - q) * q * cx + q * q * tg.x, (1 - q) * (1 - q) * p[1] + 2 * (1 - q) * q * cy + q * q * tg.y],
        A = bz(e),
        B = bz(Math.pow(Math.max(0, k - 0.02), 2.1));
      x = A[0];
      y = A[1];
      vx = (A[0] - B[0]) / (0.02 * L);
      vy = (A[1] - B[1]) / (0.02 * L);
    } else {
      // ballistic with linear drag toward the wind (closed form)
      const gx = 0,
        gy = F.g,
        kd = F.drag;
      if (kd > 1e-6) {
        const tx = F.wind[0] + gx / kd,
          ty = F.wind[1] + gy / kd,
          ex = Math.exp(-kd * age),
          m = (1 - ex) / kd;
        x = p[0] + tx * age + (p[2] - tx) * m;
        y = p[1] + ty * age + (p[3] - ty) * m;
        vx = tx + (p[2] - tx) * ex;
        vy = ty + (p[3] - ty) * ex;
      } else {
        x = p[0] + (p[2] + F.wind[0]) * age + 0.5 * gx * age * age;
        y = p[1] + (p[3] + F.wind[1]) * age + 0.5 * gy * age * age;
        vx = p[2] + F.wind[0] + gx * age;
        vy = p[3] + F.wind[1] + gy * age;
      }
      if (F.sway) {
        const hz = F.swayHz * lerp(0.75, 1.3, u(9)),
          ph = u(10) * TAU,
          amp = F.sway * lerp(0.5, 1, u(11)),
          w = TAU * hz;
        x += Math.sin(w * age + ph) * amp;
        vx += Math.cos(w * age + ph) * amp * w;
      }
      if (F.turb) {
        const ramp = Math.min(1, age * 1.5),
          q = age * F.turbHz,
          sd = (key * 13 + 7) % 9973;
        x += R.noise.wob(q, sd) * F.turb * ramp;
        y += R.noise.wob(q, sd + 4999) * F.turb * ramp * 0.7;
      }
    }
    // the alpha: in over a moment, out over the kind's share of the life
    const fin = Math.min(0.25, L * 0.12),
      fo = (F.emit === 'attract' ? 0.06 : Math.max(0.02, F.fade)) * L;
    let a = smooth(0, fin, age) * (1 - smooth(L - fo, L, age));
    if (F.kind === 'stars') a = Math.sin(Math.PI * k) ** 1.6;
    else if (F.kind === 'sparks') a *= Math.pow(1 - k, 0.7);
    else if (F.kind === 'dust') a *= 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(age * lerp(1.5, 4, u(12)) + u(13) * TAU));
    if (F.emit === 'orbit') a *= 0.55 + 0.45 * (0.5 + 0.5 * P.f[P.n]);
    a *= env * lerp(0.72, 1, u(14));
    if (a <= 0.004) return;
    let s = sz0 * lerp(1, F.grow, k);
    if (F.kind === 'sparks') s *= 1 - 0.6 * k;
    if (F.kind === 'stars') s *= 0.35 + 0.65 * Math.sin(Math.PI * k);
    if (F.emit === 'attract') s *= 1 - 0.55 * k;
    if (F.emit === 'orbit') s *= 0.8 + 0.25 * (0.5 + 0.5 * P.f[P.n]);
    const n = P.n++;
    P.x[n] = x;
    P.y[n] = y;
    P.vx[n] = vx;
    P.vy[n] = vy;
    P.s[n] = s;
    P.a[n] = a;
    P.r[n] = u(15) * TAU + F.spin * (u(16) * 2 - 1) * age;
    if (F.emit !== 'orbit') P.f[n] = u(17) * TAU + F.spin * lerp(0.8, 1.6, u(18)) * age; // confetti's flip about its long axis
    P.c[n] = Math.floor(u(19) * F.colors.length) % Math.max(1, F.colors.length);
    P.k[n] = k;
    P.j[n] = key;
    P.g[n] = age;
    P.o[n] = F.objects.length ? Math.floor(u(20) * F.objects.length) % F.objects.length : 0;
  }
  /** How many particles of the field arrived at its target within the last `win` seconds (attract's glow). */
  function arrivals(F, t, win) {
    if (F.emit !== 'attract' || !F.cont) return 0;
    const tt = F.t0 === -Infinity ? t : t - F.t0,
      r = F.rate;
    let n = 0;
    for (let j = Math.floor((tt - F.Lmax - win) * r) - 1; j <= Math.floor(tt * r); j++) {
      const key = F.period > 0 ? mod(j, F.N) : j,
        s = (j + 0.85 * hash(F.seed, key, 0)) / r,
        L = lerp(F.life[0], F.life[1], hash(F.seed, key, 5)),
        since = tt - s - L;
      if (!F.prewarm && s < 0) continue;
      if (since >= 0 && since < win) n += 1 - since / win;
    }
    return n;
  }

  // ══════════════════════════ particles: draw ═══════════════════════════════
  const DPR = ctx => (ctx.__scale ? ctx.__scale : ctx.canvas && ctx.canvas.width ? ctx.canvas.width / W : 1);
  /** A cached sprite (Reel.sprite) of `px` device pixels a side, painted once by paint(c, px). */
  function spr(key, px, paint) {
    px = Math.max(8, Math.min(512, Math.round(px)));
    return R.sprite('fx:' + key + ':' + px, px, px, c => paint(c, px));
  }
  const pxOf = (ctx, size) => Math.pow(2, Math.ceil(Math.log2(Math.max(16, size * DPR(ctx) * 1.15))));
  function softDisc(color, hard) {
    return (c, px) => {
      const r = px / 2,
        g = c.createRadialGradient(r, r, 0, r, r, r);
      g.addColorStop(0, R.rgba(color, 1));
      g.addColorStop(hard, R.rgba(color, 0.95));
      g.addColorStop(Math.min(1, hard + (1 - hard) * 0.55), R.rgba(color, 0.35));
      g.addColorStop(1, R.rgba(color, 0));
      c.fillStyle = g;
      c.fillRect(0, 0, px, px);
    };
  }
  function glowDisc(color) {
    return (c, px) => {
      const r = px / 2,
        g = c.createRadialGradient(r, r, 0, r, r, r);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.12, R.rgba(R.mix(color, '#ffffff', 0.5), 0.9));
      g.addColorStop(0.35, R.rgba(color, 0.35));
      g.addColorStop(1, R.rgba(color, 0));
      c.fillStyle = g;
      c.fillRect(0, 0, px, px);
    };
  }
  function bubble(color) {
    return (c, px) => {
      const r = px / 2,
        rr = r * 0.9,
        body = c.createRadialGradient(r * 0.75, r * 0.7, rr * 0.1, r, r, rr);
      body.addColorStop(0, R.rgba(color, 0.04));
      body.addColorStop(0.8, R.rgba(color, 0.16));
      body.addColorStop(1, R.rgba(color, 0.55));
      c.fillStyle = body;
      c.beginPath();
      c.arc(r, r, rr, 0, TAU);
      c.fill();
      c.lineWidth = Math.max(1, px * 0.035);
      c.strokeStyle = R.rgba(R.mix(color, '#ffffff', 0.6), 0.85);
      c.stroke();
      // the window highlight up-left and a small second one down-right
      c.fillStyle = 'rgba(255,255,255,0.9)';
      c.beginPath();
      c.ellipse(r - rr * 0.38, r - rr * 0.42, rr * 0.22, rr * 0.12, -0.7, 0, TAU);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.45)';
      c.beginPath();
      c.arc(r + rr * 0.45, r + rr * 0.4, rr * 0.08, 0, TAU);
      c.fill();
    };
  }
  /**
   * The colour of a liquid nobody coloured: water. The palette's own blue when it has one (its hue kept), else a plain
   * water blue — always at a drink's lightness and saturation, so it reads as water on any ground, in any palette.
   */
  const WATER = new Map();
  /** Does the style painting now fill its shapes as tinted panes (`glass: true` on the style, neon)? */
  function glassStyle() {
    const st = R.internals && R.internals.activeStyle ? R.internals.activeStyle() : null;
    return !!(st && st.glass);
  }
  function waterOf(S) {
    const pal = S.pal || {},
      list = pal.list || pal.colors || [],
      key = list.join(',');
    let w = WATER.get(key);
    if (w) return w;
    let hue = 204,
      best = 0;
    for (const c of list) {
      const [r, g, b] = R.parseColor(c).map(x => x / 255),
        mx = Math.max(r, g, b),
        mn = Math.min(r, g, b),
        d = mx - mn;
      if (d < 0.2 * mx || mx < 0.3) continue;
      const h = (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
      if (h >= 186 && h <= 226 && d / mx > best) {
        best = d / mx;
        hue = h;
      }
    }
    // hsl(hue, 78 %, 57 %)
    const s = 0.78,
      l = 0.57,
      c2 = (1 - Math.abs(2 * l - 1)) * s,
      x = c2 * (1 - Math.abs(((hue / 60) % 2) - 1)),
      m0 = l - c2 / 2,
      rgb = hue < 240 ? (hue < 180 ? [0, c2, x] : [0, x, c2]) : [x, 0, c2];
    w = R.hex(rgb.map(v => Math.round((v + m0) * 255)));
    if (WATER.size > 40) WATER.clear();
    WATER.set(key, w);
    return w;
  }
  function puff(color) {
    return (c, px) => {
      const r = px / 2;
      // a few overlapping soft lobes: a cloud of smoke, not a disc
      const lobes = [[0, 0, 1], [-0.32, 0.1, 0.7], [0.3, 0.12, 0.72], [0.05, -0.28, 0.66], [-0.12, 0.3, 0.6]];
      for (const [dx, dy, s] of lobes) {
        const x = r + dx * r,
          y = r + dy * r,
          rad = r * 0.62 * s,
          g = c.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(0, R.rgba(color, 0.42));
        g.addColorStop(0.55, R.rgba(color, 0.2));
        g.addColorStop(1, R.rgba(color, 0));
        c.fillStyle = g;
        c.fillRect(0, 0, px, px);
      }
    };
  }
  /**
   * A billow of smoke: a cauliflower of lobes with a body, a side toward the light (upper left) and a side in shade
   * — three layouts (`v`), so a column never repeats one shape. `hard`: a cut-out edge for the styles that draw one
   * (flat, paper, print), else a soft one.
   */
  const HARD_SMOKE = { flat: 1, papercut: 1, origami: 1, swiss: 1, isometric: 1, halftone: 1, woodcut: 1, retro: 1, pixel: 1, dotmatrix: 1, thermal: 1 };
  function billow(color, v, hard) {
    return (c, px) => {
      const r = px / 2,
        rnd = R.rng(977 + v * 131),
        lobes = [[0, 0.04, 0.6]];
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + rnd() * 0.7,
          d = 0.3 + rnd() * 0.16;
        lobes.push([Math.cos(a) * d, Math.sin(a) * d * 0.92, 0.3 + rnd() * 0.16]);
      }
      const body = (col, alpha, dx, dy, k) => {
        for (const [x, y, s] of lobes) {
          const X = r + (x + dx) * r,
            Y = r + (y + dy) * r,
            rad = r * s * k,
            g = c.createRadialGradient(X, Y, 0, X, Y, rad);
          g.addColorStop(0, R.rgba(col, alpha));
          g.addColorStop(hard ? 0.9 : 0.55, R.rgba(col, alpha * (hard ? 1 : 0.8)));
          g.addColorStop(1, R.rgba(col, 0));
          c.fillStyle = g;
          c.fillRect(0, 0, px, px);
        }
      };
      body(color, hard ? 0.95 : 0.6, 0, 0, 1);
      // light and shade lie on the smoke only: every lobe gets a lit crown and a shaded underside
      c.globalCompositeOperation = 'source-atop';
      body(R.hex(R.mix(color, '#20222c', 0.5)), hard ? 0.5 : 0.34, 0.1, 0.13, 0.86);
      body(R.hex(R.mix(color, '#ffffff', 0.7)), hard ? 0.62 : 0.4, -0.09, -0.12, 0.62);
      c.globalCompositeOperation = 'source-over';
    };
  }
  function sparkle(color) {
    return (c, px) => {
      const r = px / 2;
      const g = c.createRadialGradient(r, r, 0, r, r, r * 0.55);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.25, R.rgba(color, 0.55));
      g.addColorStop(1, R.rgba(color, 0));
      c.fillStyle = g;
      c.fillRect(0, 0, px, px);
      // four needle rays and four short diagonal ones
      c.fillStyle = R.rgba(R.mix(color, '#ffffff', 0.55), 1);
      const ray = (ang, len, wid) => {
        c.save();
        c.translate(r, r);
        c.rotate(ang);
        c.beginPath();
        c.moveTo(-len, 0);
        c.quadraticCurveTo(0, -wid, len, 0);
        c.quadraticCurveTo(0, wid, -len, 0);
        c.fill();
        c.restore();
      };
      ray(0, r * 0.98, r * 0.085);
      ray(Math.PI / 2, r * 0.98, r * 0.085);
      c.globalAlpha = 0.6;
      ray(Math.PI / 4, r * 0.42, r * 0.05);
      ray(-Math.PI / 4, r * 0.42, r * 0.05);
      c.globalAlpha = 1;
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(r, r, r * 0.07, 0, TAU);
      c.fill();
    };
  }
  function petal(color, leaf) {
    return (c, px) => {
      const r = px / 2,
        L = px * 0.46,
        Wd = leaf ? px * 0.2 : px * 0.27;
      c.translate(r, r);
      const g = c.createLinearGradient(-L, 0, L, 0);
      g.addColorStop(0, R.shade(color, -0.18));
      g.addColorStop(0.55, color);
      g.addColorStop(1, R.mix(color, '#ffffff', 0.38));
      c.fillStyle = g;
      c.beginPath();
      if (leaf) {
        c.moveTo(-L, 0);
        c.bezierCurveTo(-L * 0.4, -Wd * 1.25, L * 0.45, -Wd * 1.1, L, 0);
        c.bezierCurveTo(L * 0.45, Wd * 1.1, -L * 0.4, Wd * 1.25, -L, 0);
      } else {
        // a heart-notched petal
        c.moveTo(-L, 0);
        c.bezierCurveTo(-L * 0.3, -Wd * 1.3, L * 0.7, -Wd * 1.25, L, -Wd * 0.25);
        c.quadraticCurveTo(L * 0.82, 0, L, Wd * 0.25);
        c.bezierCurveTo(L * 0.7, Wd * 1.25, -L * 0.3, Wd * 1.3, -L, 0);
      }
      c.fill();
      c.strokeStyle = R.rgba(R.shade(color, -0.32), leaf ? 0.75 : 0.35);
      c.lineWidth = Math.max(1, px * 0.022);
      c.beginPath();
      c.moveTo(-L * 0.92, 0);
      c.quadraticCurveTo(0, leaf ? -Wd * 0.08 : -Wd * 0.15, L * 0.86, 0);
      c.stroke();
      if (leaf)
        for (let v = -0.5; v <= 0.55; v += 0.35)
          for (const sgn of [-1, 1]) {
            c.beginPath();
            c.moveTo(L * v, 0);
            c.lineTo(L * (v + 0.22), sgn * Wd * 0.7);
            c.stroke();
          }
    };
  }
  /** The palette colours a field draws in: the spec's (`colors`, `color`) or its kind's. */
  function colorsOf(S, spec, kind) {
    const C = R.blocks.color,
      pal = (S && S.pal) || {},
      list = (pal.list || pal.colors || ['#ffcc33', '#ff6b6b', '#4dabf7', '#51cf66', '#cc5de8', '#ffa94d']).slice(0, 6);
    if (spec.colors) return spec.colors.map((c, i) => R.hex(C(S, c, i)));
    if (spec.color != null) return [R.hex(C(S, spec.color))];
    const acc = pal.accent || list[0];
    switch (kind) {
      case 'sparks':
        // hot metal cools white → gold → orange whatever the palette; a touch of the accent in the embers
        return ['#ffffff', '#fff0b8', '#ffc94d', R.hex(R.mix('#ff8a2a', acc, 0.15))];
      case 'dust':
        return ['#fff3d1', R.hex(R.mix(acc, '#ffffff', 0.55))];
      case 'snow':
        return ['#ffffff', '#eaf4ff'];
      case 'rain':
        // light streaks on a dark sky, slate ones on a light sky
        return [R.lum && R.lum(S.ink) < 45 ? '#4d6582' : '#d8e8ff'];
      case 'smoke':
        return ['#7f8693', '#9aa0ac', '#b4bac5'];
      case 'steam':
        return ['#ffffff'];
      case 'stars':
        return ['#ffffff', R.hex(R.mix(acc, '#ffffff', 0.35)), R.hex(R.mix(list[2 % list.length], '#ffffff', 0.4))];
      case 'bubbles':
        return ['#ffffff', R.hex(R.mix(list[3 % list.length], '#ffffff', 0.5))];
      case 'leaves':
        return ['#6bbf59', '#e0a43a', '#d9662f', '#8cc63f'].map((c, i) => R.hex(R.mix(c, list[i % list.length], 0.25)));
      default:
        return list.concat([acc]).map(c => R.hex(c));
    }
  }
  /** Draw a field's particles (from simulate) into ctx, in the coordinates it draws with. */
  function draw(ctx, S, F, P) {
    if (!P.n) return;
    ctx.save();
    if (F.blend === 'add') ctx.globalCompositeOperation = 'lighter';
    const kind = F.kind;
    if (kind === 'confetti') drawConfetti(ctx, F, P);
    else if (kind === 'sparks' || kind === 'rain') drawStreaks(ctx, F, P);
    else if (kind === 'petals' || kind === 'leaves' || kind === 'icons' || kind === 'smoke' || kind === 'steam') drawTurned(ctx, S, F, P);
    else drawSprites(ctx, F, P);
    ctx.restore();
  }
  function drawConfetti(ctx, F, P) {
    // buckets: colour × face shade (3) × alpha (4): a handful of fills for thousands of pieces
    const nc = F.colors.length,
      paths = new Map();
    for (let n = 0; n < P.n; n++) {
      const fl = Math.cos(P.f[n]),
        af = Math.abs(fl),
        sh = af > 0.72 ? 0 : af > 0.32 ? 1 : 2,
        ab = Math.min(3, Math.floor(P.a[n] * 4)),
        key = (P.c[n] * 3 + (fl < 0 ? Math.min(2, sh + 1) : sh)) * 4 + ab;
      let p = paths.get(key);
      if (!p) paths.set(key, (p = []));
      p.push(n);
    }
    for (const [key, list] of paths) {
      const ab = key % 4,
        sh = Math.floor(key / 4) % 3,
        ci = Math.floor(key / 12) % nc,
        base = F.colors[ci];
      ctx.fillStyle = sh === 0 ? R.mix(base, '#ffffff', 0.16) : sh === 1 ? base : R.shade(base, -0.3);
      ctx.globalAlpha = (ab + 1) / 4;
      ctx.beginPath();
      for (const n of list) {
        const s = P.s[n],
          strip = (n * 7919) % 5 === 0, // one in five a long thin strip
          hw = (strip ? s * 0.22 : s * 0.36) * Math.max(0.08, Math.abs(Math.cos(P.f[n]))),
          hh = strip ? s * 0.75 : s * 0.5,
          c = Math.cos(P.r[n]),
          si = Math.sin(P.r[n]),
          x = P.x[n],
          y = P.y[n];
        ctx.moveTo(x + c * -hw - si * -hh, y + si * -hw + c * -hh);
        ctx.lineTo(x + c * hw - si * -hh, y + si * hw + c * -hh);
        ctx.lineTo(x + c * hw - si * hh, y + si * hw + c * hh);
        ctx.lineTo(x + c * -hw - si * hh, y + si * -hw + c * hh);
        ctx.closePath();
      }
      ctx.fill();
    }
  }
  function drawStreaks(ctx, F, P) {
    const rain = F.kind === 'rain',
      st = rain ? 0.036 : 0.065, // seconds of motion a streak shows
      groups = new Map();
    for (let n = 0; n < P.n; n++) {
      const ab = Math.min(4, Math.floor(P.a[n] * 5)),
        wb = P.s[n] > (F.size[0] + F.size[1]) / 2 ? 1 : 0,
        // a spark cools: white while young, the accent, then its embers
        ci = rain ? 0 : Math.min(F.colors.length - 1, Math.floor(P.k[n] * F.colors.length * 0.999)),
        key = (ci * 2 + wb) * 5 + ab;
      let g = groups.get(key);
      if (!g) groups.set(key, (g = []));
      g.push(n);
    }
    ctx.lineCap = 'round';
    for (const pass of rain ? [1] : [0, 1])
      for (const [key, list] of groups) {
        const ab = key % 5,
          wb = Math.floor(key / 5) % 2,
          ci = Math.floor(key / 10),
          wd = wb ? F.size[1] : (F.size[0] + F.size[1]) / 2 - (F.size[1] - F.size[0]) * 0.2;
        ctx.strokeStyle = F.colors[ci];
        ctx.lineWidth = pass === 0 ? wd * 2.6 : wd;
        ctx.globalAlpha = ((ab + 1) / 5) * (pass === 0 ? 0.16 : rain ? 0.55 : 1);
        ctx.beginPath();
        for (const n of list) {
          const s = rain ? 1 : 1 - 0.5 * P.k[n];
          ctx.moveTo(P.x[n], P.y[n]);
          ctx.lineTo(P.x[n] - P.vx[n] * st * s, P.y[n] - P.vy[n] * st * s);
        }
        ctx.stroke();
      }
  }
  function drawSprites(ctx, F, P) {
    const kind = F.kind,
      big = F.size[1] * (kind === 'stars' ? 1.6 : kind === 'dust' ? 3.2 : kind === 'bubbles' ? 1 : 1.25),
      px = pxOf(ctx, big),
      maker = kind === 'bubbles' ? bubble : kind === 'dust' ? glowDisc : kind === 'stars' ? sparkle : null,
      sprites = F.colors.map(c => (maker ? spr(kind + ':' + c, px, maker(c)) : null)),
      soft = kind === 'snow' ? F.colors.map(c => spr('snowsoft:' + c, px, softDisc(c, 0.05))) : null,
      hard = kind === 'snow' ? F.colors.map(c => spr('snowhard:' + c, px, softDisc(c, 0.45))) : null;
    for (let n = 0; n < P.n; n++) {
      const ci = P.c[n];
      let img = sprites[ci],
        d = P.s[n];
      if (kind === 'snow') {
        // the near flakes are larger and out of focus: the soft sprite, a little bigger
        const near = d > F.size[0] + (F.size[1] - F.size[0]) * 0.62;
        img = near ? soft[ci] : hard[ci];
        d *= near ? 1.9 : 1.25;
      } else if (kind === 'dust') d *= 3.2;
      else if (kind === 'stars') d *= 1.6;
      ctx.globalAlpha = P.a[n];
      ctx.drawImage(img, P.x[n] - d / 2, P.y[n] - d / 2, d, d);
    }
  }
  function drawTurned(ctx, S, F, P) {
    const kind = F.kind,
      m = ctx.getTransform(),
      grow = kind === 'smoke' || kind === 'steam' ? F.grow : 1,
      px = pxOf(ctx, F.size[1] * grow),
      sprites = new Map(),
      get = n => {
        const ci = P.c[n],
          oi = P.o[n],
          key = kind === 'icons' ? oi * 64 + ci : ci;
        let s = sprites.get(key);
        if (s) return s;
        const col = F.colors[ci];
        if (kind === 'icons') {
          const name = F.objects[oi];
          s = spr(`icon:${name}:${R.internals && R.internals.activeStyle && R.internals.activeStyle() ? R.internals.activeStyle().id || '' : ''}:${ci}`, px, (c, p) => {
            S.obj(c, name, p / 2, p / 2, p * 0.84, { k: 1, colors: F.iconColors ? { a: ci } : undefined });
          });
        } else if (kind === 'steam') s = spr(kind + ':' + col, px, puff(col));
        else s = spr(kind + ':' + col, px, petal(col, kind === 'leaves'));
        sprites.set(key, s);
        return s;
      };
    if (kind === 'smoke') {
      // billows keep their light: they roll a little as they rise, never turn over; the young ones are the dense ones
      const st = R.internals && R.internals.activeStyle && R.internals.activeStyle(),
        hard = st && HARD_SMOKE[st.id] ? 1 : 0;
      for (let n = 0; n < P.n; n++) {
        const v = P.j[n] % 3,
          col = F.colors[P.c[n]],
          img = spr(`billow:${col}:${v}:${hard}`, px, billow(col, v, hard)),
          d = P.s[n],
          rot = Math.sin(P.r[n]) * 0.3 + (P.k[n] - 0.5) * 0.9 * (P.j[n] & 1 ? 1 : -1),
          c = Math.cos(rot),
          s = Math.sin(rot);
        ctx.setTransform(m.a * c + m.c * s, m.b * c + m.d * s, -m.a * s + m.c * c, -m.b * s + m.d * c, m.a * P.x[n] + m.c * P.y[n] + m.e, m.b * P.x[n] + m.d * P.y[n] + m.f);
        ctx.globalAlpha = P.a[n] * (1 - 0.5 * P.k[n]);
        ctx.drawImage(img, -d / 2, -d / 2, d, d);
      }
      ctx.setTransform(m);
      return;
    }
    for (let n = 0; n < P.n; n++) {
      const img = get(n),
        d = P.s[n] * (kind === 'smoke' || kind === 'steam' ? 1 : 1.05),
        c = Math.cos(P.r[n]),
        s = Math.sin(P.r[n]),
        // petals and leaves turn over: their width follows the flip angle (a coin seen edge-on)
        fx = kind === 'petals' || kind === 'leaves' ? Math.max(0.18, Math.abs(Math.cos(P.f[n] * 0.6))) : 1,
        La = c * fx,
        Lb = s * fx,
        Lc = -s,
        Ld = c;
      ctx.setTransform(m.a * La + m.c * Lb, m.b * La + m.d * Lb, m.a * Lc + m.c * Ld, m.b * Lc + m.d * Ld, m.a * P.x[n] + m.c * P.y[n] + m.e, m.b * P.x[n] + m.d * P.y[n] + m.f);
      ctx.globalAlpha = P.a[n];
      ctx.drawImage(img, -d / 2, -d / 2, d, d);
    }
    ctx.setTransform(m);
  }

  // ══════════════════════════ fields in scenes ══════════════════════════════
  const FIELDS = new WeakMap(); // spec → Map(key → { F, P })
  const POOL = new Map(); // shared pools by size (a frame refills what it reads)
  const poolOf = n => {
    let p = POOL.get(n);
    if (!p) POOL.set(n, (p = pools(n)));
    return p;
  };
  /** A target ('figure', a label's words, { block: n }, [x, y]) of scene i → its centre { x, y }, or null while it cannot be read. */
  const TARGETS = new Map();
  function targetOf(i, target, at) {
    if (pt2(target)) {
      const p = R.aspect.point(target);
      return { x: p[0], y: p[1] };
    }
    const key = i + '|' + JSON.stringify(target) + '|' + (at == null ? '' : (+at).toFixed(3)) + '|' + W;
    if (TARGETS.has(key)) return TARGETS.get(key);
    let marks;
    try {
      marks = R.marks(i, at == null ? undefined : { at: Math.max(0, at) });
    } catch (e) {
      return null;
    }
    if (!marks || !marks.length) return null; // a render inside Reel.marks itself: not known yet (not cached)
    let b = null;
    try {
      b = R.camera && R.camera.core ? R.camera.core.resolveTarget(target, marks, `scene ${i + 1}: target`) : null;
    } catch (e) {
      b = null;
    }
    if (!b) {
      const figs = marks.filter(m => m.kind === 'figure');
      b = figs[0] || null;
    }
    const p = b ? { x: b.x + b.w / 2, y: b.y + b.h / 2, w: b.w, h: b.h } : null;
    TARGETS.set(key, p);
    return p;
  }
  /**
   * The field of a spec drawn in scene S at time t on its clock. how = { box, t0, global (video-level: times are
   * global), period }.
   */
  function fieldFor(S, spec, how) {
    let m = FIELDS.get(spec);
    if (!m) FIELDS.set(spec, (m = new Map()));
    const b = how.box,
      key = `${S.i}|${b.x}|${b.y}|${b.w}|${b.h}|${how.t0}|${how.period}|${R.hex(((S.pal || {}).list || ['#000'])[0])}`;
    let F = m.get(key);
    if (F && (F.emit !== 'attract' || F.target)) return F;
    const time = how.global ? v => R.timeAt(v) : v => S.at(v),
      seed = spec.seed != null ? +spec.seed : strSeed(`${how.global ? 'v' : S.i}|${JSON.stringify(spec, (k, v) => (typeof v === 'function' ? undefined : v))}`),
      kind = ALIAS[spec.kind] || spec.kind || 'dust',
      target = spec.target != null ? targetOf(S.i, spec.target, null) : (spec.emit === 'attract' ? targetOf(S.i, 'figure', null) : null);
    F = compile(spec, { box: b, time, t0: how.t0, period: how.period, seed, colors: colorsOf(S, spec, kind), target });
    F.iconColors = kind === 'icons' && !!spec.colors;
    m.set(key, F);
    return F;
  }
  /** Paint a field and (for an attract field with `glow`) the light where its particles land. */
  let THIN = 1; // the share of a continuous field kept now (modules/tension.js: under 1 only in a calm stretch of a curve)
  function paintField(ctx, S, F, t) {
    THIN = R.tension && R.tension.densityAt ? R.tension.densityAt(S.T) : 1;
    let P;
    try {
      P = simulate(F, t, poolOf(F.max));
    } finally {
      THIN = 1;
    }
    if (F.emit === 'attract' && P.n) trails(ctx, F, P);
    draw(ctx, S, F, P);
    if (F.kind === 'sparks' && (F.emit === 'fountain' || F.emit === 'point') && P.n) {
      // the hot spot the sparks come out of, flickering
      const tt = F.t0 === -Infinity ? t : t - F.t0,
        on = F.until < Infinity ? 1 - smooth(F.until - (F.t0 === -Infinity ? 0 : F.t0), F.until - (F.t0 === -Infinity ? 0 : F.t0) + 0.2, tt) : 1,
        fl = 0.75 + 0.25 * R.noise.wob(t * 9, 77),
        rad = 70 * fl,
        px = pxOf(ctx, rad * 2);
      if (on > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = on * smooth(0, 0.15, tt);
        ctx.drawImage(spr('glow:#ffd27a', px, glowDisc('#ffd27a')), F.origin[0] - rad, F.origin[1] - rad, rad * 2, rad * 2);
        ctx.restore();
      }
    }
    if (F.glow && F.emit === 'attract' && F.target) {
      const n = arrivals(F, t, 0.35),
        k = Math.min(1, n / Math.max(3, F.rate * 0.35 * 0.6));
      if (k > 0.01) {
        const col = F.colors[0],
          rad = Math.max(60, Math.min(F.target.w || 200, F.target.h || 200) * 0.75) * (0.85 + 0.25 * k),
          px = pxOf(ctx, rad * 2);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.55 * k;
        ctx.drawImage(spr('glow:' + col, px, glowDisc(col)), F.target.x - rad, F.target.y - rad, rad * 2, rad * 2);
        ctx.restore();
      }
    }
    return P;
  }
  /** Attract: each particle's last stretch of path as a fading trail (its own past positions: closed form too). */
  const ONE = pools(1);
  function trails(ctx, F, P) {
    const steps = 7,
      lag = 0.04,
      col = F.colors[0];
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = R.rgba(R.mix(col, '#ffffff', 0.3), 0.5);
    for (let n = 0; n < P.n; n++) {
      ctx.globalAlpha = P.a[n] * 0.8;
      ctx.lineWidth = Math.max(2, P.s[n] * 0.16);
      ctx.beginPath();
      ctx.moveTo(P.x[n], P.y[n]);
      for (let q = 1; q <= steps; q++) {
        ONE.n = 0;
        one(F, P.j[n], P.g[n] - q * lag, 1, ONE);
        if (!ONE.n) break;
        ctx.lineTo(ONE.x[0], ONE.y[0]);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  /** The live particles' box, clamped to the frame (the layout QA's 'particles' mark). */
  function extent(P) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let n = 0; n < P.n; n++) {
      if (P.a[n] < 0.2) continue;
      const r = P.s[n] / 2;
      x0 = Math.min(x0, P.x[n] - r);
      y0 = Math.min(y0, P.y[n] - r);
      x1 = Math.max(x1, P.x[n] + r);
      y1 = Math.max(y1, P.y[n] + r);
    }
    if (!(x1 > x0)) return null;
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(W, x1);
    y1 = Math.min(H, y1);
    return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  }
  const layersOf = v => (v == null || v === false ? [] : Array.isArray(v) ? v : [v]);
  const kindOf = spec => ALIAS[spec.kind] || spec.kind || 'dust';
  const defaultLayer = spec => spec.layer || (spec.burst != null || spec.emit === 'attract' || spec.emit === 'burst' || ['confetti', 'sparks', 'icons'].includes(kindOf(spec)) ? 'front' : 'back');
  /** A layer's area: written (frame px of the 9:16 frame), the whole frame for the kinds that fill the air, else the stage. */
  function areaOf(S, spec) {
    if (spec.area === 'stage') return S.stage;
    if (spec.area === 'frame') return { x: 0, y: 0, w: W, h: H };
    if (plain(spec.area)) return R.aspect.box(spec.area);
    const e = spec.emit || (spec.burst != null ? 'burst' : KINDS[kindOf(spec)] ? KINDS[kindOf(spec)].emit : 'area');
    return ['fall', 'rise', 'area'].includes(e) ? { x: 0, y: 0, w: W, h: H } : S.stage;
  }
  /** Paint the scene's and the video's particle layers that sit on `layer`. */
  function paintLayers(ctx, S, layer) {
    const own = layersOf(S.def && S.def.particles),
      vid = layersOf(R._video && R._video.particles),
      loop = loops();
    for (const spec of own) {
      if (!plain(spec) || defaultLayer(spec) !== layer) continue;
      const t0 = spec.from != null ? S.at(spec.from) : -Infinity,
        t1 = spec.to != null ? S.at(spec.to) : Infinity;
      const F = fieldFor(S, spec, { box: areaOf(S, spec), t0: t0 > 0 ? t0 : -Infinity, period: loop ? S.dur : 0 });
      if (t1 < Infinity) F.until = t1;
      paintField(ctx, S, F, S.t);
    }
    for (const spec of vid) {
      if (!plain(spec) || defaultLayer(spec) !== layer) continue;
      const t0 = spec.from != null ? R.timeAt(spec.from) : -Infinity,
        t1 = spec.to != null ? R.timeAt(spec.to) : Infinity;
      if (S.T > t1 + 30) continue;
      const F = fieldFor(S, spec, { box: areaOf(S, spec), t0: t0 > 0 ? t0 : -Infinity, period: loop ? R.DURATION : 0, global: true });
      if (t1 < Infinity) F.until = t1;
      paintField(ctx, S, F, S.T);
    }
  }

  // ══════════════════════════ the particles block ═══════════════════════════
  function checkParticles(spec, fail, where) {
    const pre = where ? where + ': ' : '';
    if (!plain(spec)) return fail(`${pre}particles is an object { kind: 'snow', … } (or a list of them) — got ${quote(spec)}`);
    for (const k of Object.keys(spec)) if (!PARTICLE_KEYS.includes(k)) fail(`${pre}unknown particles key ${quote(k)}${near(k, PARTICLE_KEYS)}`);
    const kind = spec.kind == null ? 'dust' : ALIAS[spec.kind] || spec.kind;
    if (!KINDS[kind]) fail(`${pre}kind ${quote(spec.kind)} is not a particle kind${near(spec.kind, Object.keys(KINDS).concat(Object.keys(ALIAS)))} (have: ${Object.keys(KINDS).join(', ')})`);
    if (spec.emit != null && !EMITS[spec.emit]) fail(`${pre}emit ${quote(spec.emit)} is not an emitter${near(spec.emit, Object.keys(EMITS))} (have: ${Object.keys(EMITS).join(', ')})`);
    if (spec.emit === 'burst' && spec.burst == null) fail(`${pre}emit: 'burst' needs \`burst\`: when it goes off ('@word', seconds, or a list)`);
    for (const k of ['life', 'size', 'speed'])
      if (spec[k] != null && !(num(spec[k]) ? spec[k] >= 0 : Array.isArray(spec[k]) && spec[k].length === 2 && spec[k].every(num) && spec[k][0] <= spec[k][1] && spec[k][0] >= 0))
        fail(`${pre}${k} is a number or a range [min, max] (≥ 0) — got ${quote(spec[k])}`);
    if (spec.life != null && (num(spec.life) ? spec.life : (spec.life[1] || 0)) > 60) fail(`${pre}life is at most 60 s — got ${quote(spec.life)}`);
    for (const k of ['count', 'rate', 'angle', 'spread', 'gravity', 'drag', 'turbulence', 'sway', 'spin', 'grow', 'radius', 'tilt', 'opacity', 'seed', 'max'])
      if (spec[k] != null && !num(spec[k])) fail(`${pre}${k} is a number — got ${quote(spec[k])}`);
    if (num(spec.count) && (spec.count < 1 || spec.count > MAX)) fail(`${pre}count is 1…${MAX} — got ${spec.count}`);
    if (num(spec.drag) && spec.drag < 0) fail(`${pre}drag is ≥ 0 (1/s) — got ${spec.drag}`);
    if (spec.wind != null && !(num(spec.wind) || pt2(spec.wind))) fail(`${pre}wind is [x, y] px/s (or one number: across) — got ${quote(spec.wind)}`);
    for (const k of ['origin', 'center']) if (spec[k] != null && !pt2(spec[k])) fail(`${pre}${k} is a point [x, y] in frame px — got ${quote(spec[k])}`);
    if (spec.line != null && !(Array.isArray(spec.line) && spec.line.length === 2 && spec.line.every(pt2))) fail(`${pre}line is [[x0, y0], [x1, y1]] in frame px — got ${quote(spec.line)}`);
    if (spec.area != null && !(spec.area === 'stage' || spec.area === 'frame' || (plain(spec.area) && ['x', 'y', 'w', 'h'].every(k => num(spec.area[k])) && spec.area.w > 0 && spec.area.h > 0)))
      fail(`${pre}area is { x, y, w, h } in frame px, 'stage' or 'frame' — got ${quote(spec.area)}`);
    if (spec.target != null && spec.emit !== 'attract') fail(`${pre}target is where an \`emit: 'attract'\` field flies — add emit: 'attract' (or leave target out)`);
    if (spec.target != null && R.camera && R.camera.core) {
      const e = R.camera.core.targetProblem(spec.target);
      if (e) fail(`${pre}target: ${e}`);
    }
    if (spec.blend != null && !['add', 'normal'].includes(spec.blend)) fail(`${pre}blend is 'add' (light) or 'normal' — got ${quote(spec.blend)}`);
    if (spec.layer != null && !LAYERS.includes(spec.layer)) fail(`${pre}layer is ${LAYERS.map(quote).join(', ')} — got ${quote(spec.layer)}${near(spec.layer, LAYERS)}`);
    if (kind === 'icons') {
      const list = spec.objects || (spec.object != null ? [spec.object] : []);
      if (!list.length) fail(`${pre}kind 'icons' emits library objects — give it object: 'heart' (or objects: ['heart', 'star'])`);
      for (const o of list) if (R.objects && R.objects.has && !R.objects.has(o)) fail(`${pre}no object ${quote(o)} in the library${near(o, R.objects.names())}`);
    } else if (spec.object != null || spec.objects != null) fail(`${pre}object / objects belong to kind: 'icons'`);
    if (spec.colors != null && !Array.isArray(spec.colors)) fail(`${pre}colors is a list of palette roles or colours — got ${quote(spec.colors)}`);
  }
  R.blocks.define('particles', {
    about:
      'A particle system in the block’s box: confetti, sparks, bubbles, dust, snow, rain, smoke, steam, stars, petals, leaves or any library object (icons), from an emitter — an area, a point, a line, a burst on a word, a fountain, an orbit, or drawn into a target. Closed-form physics: every frame stands alone, and a //@loop on video closes.',
    params: {
      kind: "`confetti` `sparks` `bubbles` `dust` (`motes`) `snow` `rain` `smoke` `steam` `stars` (`twinkles`) `petals` `leaves` `icons` (default `dust`; see \"Particle kinds\")",
      emit: '`area` `fall` `rise` `point` `line` `burst` `fountain` `orbit` `attract` (default: the kind’s; `burst` when `burst` is given — see "Emitters")',
      burst: "when it goes off: `'@word'`, seconds, or a list — `count` particles at once",
      count: 'particles alive at once (a continuous emitter), or per burst',
      life: 'seconds a particle lives, or [min, max]',
      size: 'px, or [min, max] (the near ones are the large ones)',
      speed: 'px/s at birth, or [min, max]',
      'angle · spread': 'degrees of the birth direction (0 right, 90 down, −90 up) and either side of it',
      'gravity · drag · wind': 'px/s² down · 1/s (velocity relaxes toward `wind` + gravity / drag) · [x, y] px/s',
      'turbulence · sway · spin': 'px of seeded wander · px of side-to-side sway · rad/s of turning',
      origin: '[x, y] — a point emitter’s, a burst’s, a fountain’s source (default: the box’s middle; a point’s: its foot)',
      line: '[[x0, y0], [x1, y1]] — a line emitter',
      area: "{ x, y, w, h }, 'stage' or 'frame' (default: the block's box)",
      target: "emit: 'attract' — where they fly: 'figure', a label's words, { block: n } or [x, y] (default 'figure')",
      'center · radius · tilt': 'emit: \'orbit\' — the ring’s middle, its radius px and how flat it is (0…1, default 0.32)',
      until: 'when a continuous emitter stops (the last ones live out their life)',
      'colors · color': 'palette roles or colours (default: the kind’s — the palette for confetti, white-hot to the accent for sparks …)',
      'object · objects': "kind: 'icons' — the library object(s) it emits",
      'opacity · blend · glow': "0…1 · 'add' or 'normal' (default: the kind's) · attract: a light where they land (default on)",
      'prewarm · seed · max': 'true: full from the first frame (default for fall, rise, area and orbit) · varies the field · a cap on the particles drawn (6000)',
    },
    example: "{ type: 'particles', kind: 'confetti', burst: '@won', origin: [540, 1100] }",
    entrance: "none of its own: a continuous emitter is full from the block's start (prewarmed, faded in over 0.6 s) or starts emitting there; a burst goes off at `burst`",
    lands: () => 0.6,
    check: (spec, fail) => checkParticles(spec, fail),
    draw(ctx, S, spec, box, T) {
      if (spec.layer) return; // a block is drawn in its place among the blocks; `layer` is for scene / video keys
      const t0 = T === -Infinity ? -Infinity : T,
        F = fieldFor(S, spec, { box: spec.area ? areaOf(S, spec) : box, t0, period: loops() ? S.dur : 0 });
      const P = paintField(ctx, S, F, S.t),
        e = extent(P);
      if (e) R.qa.add({ kind: 'particles', scene: S.i, x: e.x, y: e.y, w: e.w, h: e.h, block: 'particles' }, ctx);
    },
  });

  // ══════════════════════════ liquid ═══════════════════════════════════════
  /**
   * Containers: the interior's outline in a unit box (u across, v down), open at the top (v = 0), clockwise from the
   * mouth's left; `aspect` is width / height of the whole container; `lip` the rim's outward flare (beaker's spout).
   */
  const arcPts = (cx, cy, r, a0, a1, n = 8, sy = 1) => Array.from({ length: n + 1 }, (_, k) => [cx + Math.cos(lerp(a0, a1, k / n)) * r, cy + Math.sin(lerp(a0, a1, k / n)) * r * sy]);
  const CONTAINERS = {
    glass: { about: 'a tumbler: a little wider at the mouth, a thick base', aspect: 0.66, base: 0.07, pts: () => [[0, 0], [0.075, 0.9]].concat(arcPts(0.175, 0.93, 0.1, Math.PI, Math.PI / 2, 6, 0.66), arcPts(0.825, 0.93, 0.1, Math.PI / 2, 0, 6, 0.66), [[0.925, 0.9], [1, 0]]) },
    beaker: { about: 'a lab beaker: straight sides, a spout, graduation marks', aspect: 0.78, ticks: true, lip: true, pts: () => [[0, 0]].concat(arcPts(0.06, 0.955, 0.06, Math.PI, Math.PI / 2, 5, 0.78), arcPts(0.94, 0.955, 0.06, Math.PI / 2, 0, 5, 0.78), [[1, 0]]) },
    flask: { about: 'an Erlenmeyer flask: a narrow neck over a cone', aspect: 0.8, ticks: true, pts: () => [[0.36, 0], [0.36, 0.3], [0.03, 0.9]].concat(arcPts(0.11, 0.92, 0.08, Math.PI * 0.92, Math.PI / 2, 5, 0.8), arcPts(0.89, 0.92, 0.08, Math.PI / 2, Math.PI * 0.08, 5, 0.8), [[0.97, 0.9], [0.64, 0.3], [0.64, 0]]) },
    bottle: { about: 'a bottle: a neck, round shoulders, a straight body', aspect: 0.44, pts: () => [[0.34, 0]].concat(arcPts(0.34, 0.36, 0.34, -Math.PI / 2, -Math.PI, 8, 0.647), arcPts(0.12, 0.92, 0.12, Math.PI, Math.PI / 2, 5, 0.44), arcPts(0.88, 0.92, 0.12, Math.PI / 2, 0, 5, 0.44), arcPts(0.66, 0.36, 0.34, 0, -Math.PI / 2, 8, 0.647), [[0.66, 0]]) },
    jar: { about: 'a jar: a wide rounded box', aspect: 0.82, pts: () => [[0.03, 0]].concat(arcPts(0.15, 0.9, 0.12, Math.PI, Math.PI / 2, 6, 0.82), arcPts(0.85, 0.9, 0.12, Math.PI / 2, 0, 6, 0.82), [[0.97, 0]]) },
    tank: { about: 'a tank: a wide box with square corners', aspect: 1.3, ticks: true, pts: () => [[0, 0]].concat(arcPts(0.03, 0.96, 0.03, Math.PI, Math.PI / 2, 3, 1.3), arcPts(0.97, 0.96, 0.03, Math.PI / 2, 0, 3, 1.3), [[1, 0]]) },
    round: { about: 'a round-bottomed flask: a neck over a sphere', aspect: 0.84, pts: () => [[0.38, 0]].concat(arcPts(0.5, 0.58, 0.5, Math.PI + Math.acos(0.24), -Math.acos(0.24), 30, 0.84), [[0.62, 0]]) },
    none: { about: 'no container: blobs and drops float in the box', aspect: 0.8, pts: () => [[0, 0], [0, 1], [1, 1], [1, 0]], bare: true },
  };
  const LIQUID_KEYS = ['type', 'container', 'shape', 'level', 'from', 'fill', 'fillAt', 'levels', 'follow', 'color', 'pour', 'drops', 'bubbles', 'blobs', 'slosh', 'value', 'label', 'note', 'ticks', 'size', 'at', 'land', 'enter', 'slot', 'box', 'title', 'pulse', 'shine', 'flare'];
  /** The level 0…1 at scene time t: keyframes, a counter block followed, or from → level over `fill` from its start. */
  function levelAt(S, spec, t, T, ev) {
    if (Array.isArray(spec.levels)) {
      const ks = spec.levels;
      if (t <= S.at(ks[0][0])) return +ks[0][1];
      for (let n = 1; n < ks.length; n++) {
        const a = ks[n - 1],
          b = ks[n],
          ta = S.at(a[0]),
          tb = S.at(b[0]);
        if (t <= tb) return lerp(+a[1], +b[1], R.ease[b[2] || 'ioCubic'] ? R.ease[b[2] || 'ioCubic'](clamp01((t - ta) / Math.max(1e-6, tb - ta))) : clamp01((t - ta) / Math.max(1e-6, tb - ta)));
      }
      return +ks[ks.length - 1][1];
    }
    const lv = spec.level == null ? 0.7 : +spec.level,
      l0 = spec.from == null ? 0 : +spec.from,
      span = fillSpan(S, spec, T, ev);
    if (!span) return lv;
    const k = clamp01((t - span[0]) / (span[1] - span[0]));
    return lerp(l0, lv, span[2] ? R.ease.outCubic(k) : R.ease.ioSine(k));
  }
  /** [start, end, counter?] of the fill, or null when the level is there from the start. */
  function fillSpan(S, spec, T, ev) {
    if (spec.follow != null) {
      const c = (S.blocks || [])[spec.follow - 1];
      if (c && c.type === 'counter') {
        const tm = R.blocks.timing(S, c),
          t0 = tm.ev(0),
          d = c.dur || 1.6 * (R.shortScale ? R.shortScale(S.dur) : 1);
        return t0 === -Infinity ? null : [t0, t0 + d, true];
      }
    }
    const t0 = spec.fillAt != null ? S.at(spec.fillAt) : ev ? ev(0.45) : T + 0.45;
    if (!(t0 > -Infinity)) return null;
    const d = spec.fill != null ? +spec.fill : 1.8;
    return [t0, t0 + Math.max(0.05, d), false];
  }
  /** The events that make the surface move: [{ t, x (0…1 across, or null: the whole surface), amp (share of the width) }]. */
  function surfaceEvents(S, spec, T, ev, geo) {
    const out = [],
      sl = spec.slosh == null ? 1 : +spec.slosh;
    if (!sl) return out;
    const span = Array.isArray(spec.levels) ? null : fillSpan(S, spec, T, ev);
    if (span) {
      const dl = Math.abs((spec.level == null ? 0.7 : +spec.level) - (spec.from == null ? 0 : +spec.from));
      out.push({ t: span[0], x: null, amp: 0.05 * sl * Math.min(1, dl * 2.2), sign: 1 });
      out.push({ t: span[1], x: null, amp: 0.045 * sl * Math.min(1, dl * 2.2), sign: -1 });
    }
    if (Array.isArray(spec.levels))
      for (let n = 1; n < spec.levels.length; n++) {
        const d = Math.abs(spec.levels[n][1] - spec.levels[n - 1][1]);
        out.push({ t: S.at(spec.levels[n - 1][0]), x: null, amp: 0.05 * sl * Math.min(1, d * 2.2), sign: 1 });
        out.push({ t: S.at(spec.levels[n][0]), x: null, amp: 0.045 * sl * Math.min(1, d * 2.2), sign: -1 });
      }
    for (const d of dropsOf(S, spec, geo)) out.push({ t: d.hit, x: d.u, amp: 0.035 * sl * d.size, sign: 1, drop: true });
    return out;
  }
  /** The drops: [{ t (released), u (0…1 across the interior), y0 (release y), size (×), hit (when it lands) }]. */
  function dropsOf(S, spec, geo) {
    if (spec.drops == null) return [];
    const o = plain(spec.drops) ? spec.drops : { at: spec.drops },
      ats = Array.isArray(o.at) ? o.at : [o.at],
      g = 2600;
    return ats.map((a, n) => {
      const t = S.at(a),
        u = o.origin ? clamp01((R.aspect.point(o.origin)[0] - geo.x) / geo.w) : 0.5 + (hash(7, n, 3) - 0.5) * 0.36,
        y0 = o.origin ? R.aspect.point(o.origin)[1] : geo.top - Math.min(260, geo.h * 0.42),
        ys = geo.surfY(u, levelAt(S, spec, t, geo.T, geo.ev)),
        fall = Math.sqrt(Math.max(1, 2 * (ys - y0)) / g);
      return { t, u, y0, size: o.size != null ? +o.size : 1, hit: t + fall, g, ys };
    });
  }
  /** The surface's offset (px, + down) at u (0…1 across) and time t. */
  function surface(geo, events, u, t, period) {
    let y = 0;
    const w = geo.w;
    // the slow wave that is always there (closing over a loop: a whole number of cycles in the period)
    const f = period > 0 ? Math.max(1, Math.round(0.55 * period)) / period : 0.55;
    y += Math.sin(TAU * (u * 1.3 - f * t)) * w * 0.006 + Math.sin(TAU * (u * 2.7 + f * 2 * t) + 1.3) * w * 0.0035;
    for (const e of events) {
      const a = t - e.t;
      if (a <= 0 || a > 4) continue;
      if (e.x == null) {
        // the first standing mode: one side up while the other is down, damped
        y += e.sign * e.amp * w * Math.exp(-1.6 * a) * Math.sin(TAU * 1.25 * a) * Math.cos(Math.PI * u) * smooth(0, 0.12, a);
        y += e.sign * e.amp * w * 0.35 * Math.exp(-2.4 * a) * Math.sin(TAU * 2.1 * a + 0.6) * Math.cos(2 * Math.PI * u);
      } else {
        // a drop: a dip where it lands that rebounds, and a ring that runs out from it
        const d = Math.abs(u - e.x) * w,
          ring = Math.exp(-Math.pow((d - a * w * 0.9) / (w * 0.06), 2));
        y += e.amp * w * (Math.exp(-5 * a) * Math.cos(16 * a) * Math.exp(-Math.pow(d / (w * 0.07), 2)) * 1.6 - ring * Math.exp(-2.2 * a) * 0.7);
      }
    }
    return y;
  }
  /** The geometry of a container in its box: the interior outline in px, the mouth, the level's y. */
  function geometry(spec, box, labels) {
    const C = CONTAINERS[spec.container || 'beaker'] || CONTAINERS.beaker,
      pts = Array.isArray(spec.shape) ? spec.shape : C.pts(),
      aspect = Array.isArray(spec.shape) ? 0.8 : C.aspect,
      room = box.h - labels,
      h = Math.min(spec.size || 900, room * 0.9, (box.w * 0.82) / aspect),
      w = h * aspect,
      x = box.x + (box.w - w) / 2,
      top = box.y + Math.max(0, (room - h) / 2) + h * 0.03,
      ih = h * (1 - (C.base || 0)),
      P = pts.map(([u, v]) => [x + u * w, top + v * ih]);
    let minX = Infinity,
      maxX = -Infinity;
    for (const p of P) ((minX = Math.min(minX, p[0])), (maxX = Math.max(maxX, p[0])));
    const geo = { C, P, x, w, h, top, ih, bottom: top + ih, minX, maxX };
    /** The interior's width at y (its two walls), by scanning the outline. */
    geo.span = y => {
      let a = Infinity,
        b = -Infinity;
      for (let n = 0; n + 1 < P.length; n++) {
        const [x0, y0] = P[n],
          [x1, y1] = P[n + 1];
        if ((y >= y0 && y <= y1) || (y >= y1 && y <= y0)) {
          const k = y1 === y0 ? 0.5 : (y - y0) / (y1 - y0),
            xx = x0 + (x1 - x0) * k;
          a = Math.min(a, xx);
          b = Math.max(b, xx);
        }
      }
      return a < b ? [a, b] : [x + w / 2, x + w / 2];
    };
    geo.levelY = lv => top + ih * (1 - clamp01(lv));
    geo.surfY = (u, lv) => geo.levelY(lv);
    return geo;
  }
  function tracePath(ctx, P, close) {
    ctx.beginPath();
    ctx.moveTo(P[0][0], P[0][1]);
    for (let n = 1; n < P.length; n++) ctx.lineTo(P[n][0], P[n][1]);
    if (close) ctx.closePath();
  }
  /** Contours of a metaball field over the rectangle (x, y, w, h), as closed loops of points — marching squares, linked. */
  function metaballs(balls, x, y, w, h, cell) {
    const nx = Math.max(2, Math.ceil(w / cell)) + 2,
      ny = Math.max(2, Math.ceil(h / cell)) + 2,
      cx = w / (nx - 2),
      cy = h / (ny - 2),
      X0 = x - cx,
      Y0 = y - cy,
      F = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) continue; // a border of zeros: every contour closes
        const px = X0 + i * cx,
          py = Y0 + j * cy;
        let f = 0;
        for (const b of balls) {
          const dx = px - b.x,
            dy = (py - b.y) / (b.sy || 1),
            d2 = dx * dx + dy * dy;
          f += (b.r * b.r) / (d2 + 1e-3);
        }
        F[j * nx + i] = f;
      }
    // edge ids: horizontal edge (i, j) → (j * nx + i) * 2, vertical → … * 2 + 1; each crossing point by its edge
    const pt = new Map(),
      next = new Map(),
      at = (i, j) => F[j * nx + i] - 1,
      cross = id => {
        let p = pt.get(id);
        if (p) return p;
        const e = id >> 1,
          i = e % nx,
          j = (e - i) / nx,
          a = at(i, j),
          b = id & 1 ? at(i, j + 1) : at(i + 1, j),
          k = a / (a - b);
        p = id & 1 ? [X0 + i * cx, Y0 + (j + k) * cy] : [X0 + (i + k) * cx, Y0 + j * cy];
        pt.set(id, p);
        return p;
      };
    const seg = (a, b) => next.set(a, b);
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const tl = at(i, j) > 0,
          tr = at(i + 1, j) > 0,
          br = at(i + 1, j + 1) > 0,
          bl = at(i, j + 1) > 0,
          c = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
        if (c === 0 || c === 15) continue;
        const T = (j * nx + i) * 2, // top edge
          B = ((j + 1) * nx + i) * 2, // bottom
          L = (j * nx + i) * 2 + 1, // left
          Rr = (j * nx + i + 1) * 2 + 1; // right
        // oriented so the inside is on one side (a consistent winding: loops link head to tail)
        switch (c) {
          case 1: seg(L, B); break;
          case 2: seg(B, Rr); break;
          case 3: seg(L, Rr); break;
          case 4: seg(Rr, T); break;
          case 5: seg(L, T); seg(Rr, B); break;
          case 6: seg(B, T); break;
          case 7: seg(L, T); break;
          case 8: seg(T, L); break;
          case 9: seg(T, B); break;
          case 10: seg(T, Rr); seg(B, L); break;
          case 11: seg(T, Rr); break;
          case 12: seg(Rr, L); break;
          case 13: seg(Rr, B); break;
          case 14: seg(B, L); break;
        }
      }
    const loopsOut = [],
      seen = new Set();
    for (const start of next.keys()) {
      if (seen.has(start)) continue;
      const loop = [];
      let id = start,
        guard = 0;
      while (id != null && !seen.has(id) && guard++ < 100000) {
        seen.add(id);
        loop.push(cross(id));
        id = next.get(id);
      }
      if (loop.length > 2) loopsOut.push(loop);
    }
    return loopsOut;
  }
  /** The blobs at scene time t: [{ x, y, r, sy }] in px. */
  function blobsAt(S, spec, geo, t, lv, period) {
    const o = num(spec.blobs) ? { count: spec.blobs } : spec.blobs === true ? {} : spec.blobs,
      n = Math.max(1, Math.min(12, o.count || 5)),
      mode = o.mode || 'lava',
      out = [],
      cx = geo.x + geo.w / 2,
      yTop = Math.max(geo.levelY(lv), geo.top + geo.ih * 0.08),
      yBot = geo.bottom,
      span = Math.max(1, yBot - yTop),
      rUnit = geo.w * 0.12;
    if (mode === 'merge') {
      const t0 = o.at != null ? S.at(o.at) : 1.2,
        k = R.ease.ioCubic(clamp01((t - t0) / 1.6)),
        cy = geo.C.bare ? geo.top + geo.h * 0.5 : yTop + span * 0.55;
      for (let i = 0; i < n; i++) {
        const th = (i / n) * TAU + 0.4,
          rr = geo.w * 0.3 * (1 - k),
          wob = Math.sin(t * 2.1 + i * 1.7) * geo.w * 0.01;
        out.push({ x: cx + Math.cos(th) * rr + wob, y: cy + Math.sin(th) * rr * 0.75, r: rUnit * lerp(0.7, 1, hash(3, i, 1)) * (1 + 0.25 * k), sy: 1 + 0.08 * Math.sin(t * 3 + i) });
      }
      return out;
    }
    for (let i = 0; i < n; i++) {
      let per = lerp(7, 12, hash(5, i, 1));
      if (period > 0) per = period / Math.max(1, Math.round(period / per));
      const ph = hash(5, i, 2),
        q = 0.5 - 0.5 * Math.cos(TAU * (t / per + ph)),
        vy = Math.sin(TAU * (t / per + ph)), // −1…1: rising or sinking — it stretches as it moves
        r = rUnit * lerp(0.55, 1.05, hash(5, i, 3)),
        bx = cx + (hash(5, i, 4) - 0.5) * geo.w * 0.42 + Math.sin(TAU * (t / (per * 0.5) + ph * 3)) * geo.w * 0.04,
        wall = geo.span(Math.min(yBot - r, Math.max(yTop + r, yBot - q * span)));
      out.push({ x: Math.max(wall[0] + r * 0.6, Math.min(wall[1] - r * 0.6, bx)), y: yBot - r * 0.4 - q * (span - r * 1.1), r, sy: 1 + 0.22 * Math.abs(vy) });
    }
    // a pool that the blobs leave and fall back into, along the bottom
    if (!geo.C.bare) for (let i = 0; i < 3; i++) out.push({ x: geo.x + geo.w * (0.25 + 0.25 * i), y: yBot + rUnit * 0.25, r: rUnit * 0.75, sy: 0.6 });
    return out;
  }
  function drawLiquid(ctx, S, spec, box, T, ev) {
    const B = R.blocks,
      C = CONTAINERS[spec.container || 'beaker'] || CONTAINERS.beaker,
      labels = (spec.label ? 80 : 0) + (spec.note ? 58 : 0),
      geo = geometry(spec, box, labels),
      kIn = B.pop(S, T, 0.6),
      t = S.t,
      period = loops() ? S.dur : 0;
    geo.T = T;
    geo.ev = ev;
    if (kIn <= 0) return;
    const lv = levelAt(S, spec, t, T, ev),
      liq = spec.color != null ? R.hex(B.color(S, spec.color)) : waterOf(S),
      ink = S.ink,
      events = surfaceEvents(S, spec, T, ev, geo),
      ySurf = u => geo.levelY(lv) + surface(geo, events, u, t, period),
      cx = geo.x + geo.w / 2,
      bottomY = geo.top + geo.h;
    ctx.save();
    // the entrance: the container rises into place
    if (kIn < 1) {
      const s = lerp(0.86, 1, R.ease.outBack(kIn));
      ctx.translate(cx, bottomY);
      ctx.scale(s, s);
      ctx.translate(-cx, -bottomY);
      ctx.globalAlpha *= clamp01(kIn * 2);
    }
    const bare = !!C.bare;
    // the back of the glass: a faint fill of the interior
    if (!bare) {
      tracePath(ctx, geo.P, true);
      ctx.fillStyle = R.rgba(ink, 0.07);
      ctx.fill();
    }
    // the liquid, clipped to the interior: a gradient body, a lighter band under the surface, the surface's lit line
    const surfPts = [];
    for (let k = 0; k <= 48; k++) {
      const u = k / 48;
      surfPts.push([geo.minX - 4 + (geo.maxX - geo.minX + 8) * u, ySurf(u)]);
    }
    if (lv > 0.002 && !bare) {
      ctx.save();
      tracePath(ctx, geo.P, true);
      ctx.clip();
      const yl = geo.levelY(lv),
        g = ctx.createLinearGradient(0, yl, 0, geo.bottom);
      g.addColorStop(0, R.mix(liq, '#ffffff', 0.22));
      g.addColorStop(0.35, liq);
      g.addColorStop(1, R.shade(liq, -0.28));
      ctx.beginPath();
      ctx.moveTo(surfPts[0][0], surfPts[0][1]);
      for (const p of surfPts) ctx.lineTo(p[0], p[1]);
      ctx.lineTo(geo.maxX + 4, geo.bottom + 40);
      ctx.lineTo(geo.minX - 4, geo.bottom + 40);
      ctx.closePath();
      ctx.fillStyle = g;
      // a style of light on the dark (neon: `glass: true`) fills a shape as a tinted pane: an opaque body is bloomed white
      const pane = glassStyle();
      if (pane) ctx.globalAlpha *= 0.4;
      ctx.fill();
      if (pane) ctx.globalAlpha /= 0.4;
      // a darker wall on the left, light through the right: the liquid is round
      const side = ctx.createLinearGradient(geo.minX, 0, geo.maxX, 0);
      side.addColorStop(0, 'rgba(0,0,0,0.16)');
      side.addColorStop(0.3, 'rgba(0,0,0,0)');
      side.addColorStop(0.78, 'rgba(255,255,255,0)');
      side.addColorStop(1, 'rgba(255,255,255,0.14)');
      ctx.fillStyle = side;
      ctx.fill();
      // the band under the surface and the lit surface line
      ctx.beginPath();
      ctx.moveTo(surfPts[0][0], surfPts[0][1]);
      for (const p of surfPts) ctx.lineTo(p[0], p[1]);
      for (let k = surfPts.length - 1; k >= 0; k--) ctx.lineTo(surfPts[k][0], surfPts[k][1] + geo.w * 0.05);
      ctx.closePath();
      ctx.fillStyle = R.rgba(R.mix(liq, '#ffffff', 0.5), 0.32);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(surfPts[0][0], surfPts[0][1]);
      for (const p of surfPts) ctx.lineTo(p[0], p[1]);
      ctx.lineWidth = Math.max(3, geo.w * 0.014);
      ctx.strokeStyle = R.mix(liq, '#ffffff', 0.7);
      ctx.stroke();
      // bubbles rising through the liquid (fizz)
      if (spec.bubbles) drawFizz(ctx, spec, geo, t, lv, ySurf, liq, period);
      // blobs (a lava lamp)
      if (spec.blobs) drawBlobs(ctx, S, spec, geo, t, lv, period);
      ctx.restore();
    } else if (bare && spec.blobs) drawBlobs(ctx, S, spec, geo, t, lv, period);
    // the pour, the drops and their splashes (over the liquid, under the glass's highlights)
    if (spec.pour) drawPour(ctx, S, spec, geo, t, T, ev, lv, ySurf, liq);
    if (spec.drops != null) drawDrops(ctx, S, spec, geo, t, ySurf, liq);
    if (!bare) drawGlass(ctx, S, spec, geo, C, ink);
    R.qa.add({ kind: 'figure', scene: S.i, x: geo.minX - 8, y: geo.top - 8, w: geo.maxX - geo.minX + 16, h: geo.h + 16, block: 'liquid' }, ctx);
    ctx.restore();
    // the readout beside the level, the label and the note under the container
    // the readout never sinks onto the label: its 58 px type keeps above the label's 56 px line at bottomY + 52
    if (spec.value) readout(ctx, S, spec, box, geo, lv, T, ev, spec.label ? bottomY - 13 : Infinity);
    let y = bottomY + 52;
    if (spec.label) {
      B.text(ctx, S, spec.label, cx, y, { size: 56, maxWidth: box.w, maxLines: 1, k: B.pop(S, T + 0.25), box, block: 'liquid', accent: B.color(S, 'accent') });
      y += 64;
    }
    if (spec.note) B.text(ctx, S, spec.note, cx, y + 4, { size: 40, font: 'body', maxWidth: box.w * 0.9, maxLines: 1, k: B.pop(S, T + 0.45), box, block: 'liquid' });
  }
  function drawGlass(ctx, S, spec, geo, C, ink) {
    const lw = Math.max(5, geo.w * 0.028);
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // the thick base under a tumbler
    if (C.base) {
      const by = geo.bottom,
        bh = geo.h * C.base,
        sp = geo.span(by - 2);
      R.shapes.roundRect(ctx, sp[0] - lw * 0.3, by, sp[1] - sp[0] + lw * 0.6, bh, bh * 0.45);
      ctx.fillStyle = R.rgba(ink, 0.22);
      ctx.fill();
    }
    // the inner highlights: a long band up the left, a short one, a glint down the right
    ctx.save();
    tracePath(ctx, geo.P, true);
    ctx.clip();
    const hx = geo.minX + (geo.maxX - geo.minX) * 0.1,
      hy0 = geo.top + geo.ih * 0.12,
      hy1 = geo.top + geo.ih * 0.84,
      hw = Math.max(6, geo.w * 0.05);
    const band = ctx.createLinearGradient(hx, 0, hx + hw, 0);
    band.addColorStop(0, 'rgba(255,255,255,0)');
    band.addColorStop(0.4, 'rgba(255,255,255,0.5)');
    band.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = band;
    R.shapes.roundRect(ctx, hx, hy0, hw, hy1 - hy0, hw / 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    R.shapes.roundRect(ctx, hx + hw * 1.6, hy0 + geo.ih * 0.04, hw * 0.35, geo.ih * 0.22, hw * 0.2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    R.shapes.roundRect(ctx, geo.maxX - hw * 1.6, hy0 + geo.ih * 0.3, hw * 0.45, geo.ih * 0.42, hw * 0.25);
    ctx.fill();
    ctx.restore();
    // graduation marks
    if (spec.ticks != null ? spec.ticks : C.ticks) {
      ctx.strokeStyle = R.rgba(ink, 0.55);
      ctx.lineWidth = Math.max(2, lw * 0.32);
      for (let k = 1; k <= 9; k++) {
        const y = geo.levelY(k / 10);
        if (y < geo.top + geo.ih * 0.08) continue;
        const sp = geo.span(y),
          len = k % 5 === 0 ? geo.w * 0.12 : geo.w * 0.065;
        ctx.beginPath();
        ctx.moveTo(sp[1] - lw * 0.9, y);
        ctx.lineTo(sp[1] - lw * 0.9 - len, y);
        ctx.stroke();
      }
    }
    // the wall: the outline, open at the mouth, with a rim
    tracePath(ctx, geo.P, false);
    ctx.lineWidth = lw;
    ctx.strokeStyle = R.rgba(ink, 0.9);
    ctx.stroke();
    if (C.lip) {
      const [x0, y0] = geo.P[0];
      ctx.beginPath();
      ctx.moveTo(x0, y0 + lw);
      ctx.quadraticCurveTo(x0 - lw * 0.4, y0 - lw * 0.2, x0 - lw * 2.2, y0 - lw * 1.1);
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawFizz(ctx, spec, geo, t, lv, ySurf, liq, period) {
    const n = Math.max(1, Math.min(80, num(spec.bubbles) ? spec.bubbles : 16)),
      yl = geo.levelY(lv),
      depth = geo.bottom - yl;
    if (depth < 10) return;
    ctx.save();
    for (let i = 0; i < n; i++) {
      let per = lerp(1.8, 3.6, hash(11, i, 1));
      if (period > 0) per = period / Math.max(1, Math.round(period / per));
      const q = fract(t / per + hash(11, i, 2)),
        u = lerp(0.18, 0.82, hash(11, i, 3)),
        x0 = geo.minX + (geo.maxX - geo.minX) * u + Math.sin(TAU * (q * 2.5 + hash(11, i, 4))) * geo.w * 0.012,
        y = geo.bottom - q * (depth + 6),
        r = Math.max(2, geo.w * lerp(0.007, 0.018, hash(11, i, 5)) * (0.7 + 0.6 * q)),
        a = smooth(0, 0.08, q) * (1 - smooth(0.92, 1, q));
      if (y < ySurf(u) + r) continue;
      ctx.globalAlpha = a * 0.9;
      ctx.beginPath();
      ctx.arc(x0, y, r, 0, TAU);
      ctx.fillStyle = R.rgba(R.mix(liq, '#ffffff', 0.75), 0.35);
      ctx.fill();
      ctx.lineWidth = Math.max(1.2, r * 0.28);
      ctx.strokeStyle = R.rgba('#ffffff', 0.75);
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawBlobs(ctx, S, spec, geo, t, lv, period) {
    const o = plain(spec.blobs) ? spec.blobs : {},
      col = R.hex(R.blocks.color(S, o.color != null ? o.color : 'accent')),
      balls = blobsAt(S, spec, geo, t, lv, period),
      x0 = geo.minX - geo.w * 0.05,
      y0 = geo.top - geo.w * 0.05,
      loopsOut = metaballs(balls, x0, y0, geo.maxX - geo.minX + geo.w * 0.1, geo.h + geo.w * 0.1, Math.max(6, geo.w / 70));
    if (!loopsOut.length) return;
    const path = () => {
      ctx.beginPath();
      for (const L of loopsOut) {
        ctx.moveTo(L[0][0], L[0][1]);
        for (let n = 1; n < L.length; n++) ctx.lineTo(L[n][0], L[n][1]);
        ctx.closePath();
      }
    };
    ctx.save();
    path();
    const g = ctx.createLinearGradient(0, geo.top, 0, geo.bottom);
    g.addColorStop(0, R.mix(col, '#ffffff', 0.25));
    g.addColorStop(0.6, col);
    g.addColorStop(1, R.shade(col, -0.25));
    ctx.fillStyle = g;
    ctx.fill('nonzero');
    ctx.lineWidth = Math.max(2, geo.w * 0.008);
    ctx.strokeStyle = R.rgba(R.shade(col, -0.35), 0.45);
    ctx.stroke();
    ctx.clip('nonzero');
    // a highlight on each blob, up and to the left
    for (const b of balls) {
      if (b.sy < 0.8) continue;
      const hg = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.45 * b.sy, 0, b.x - b.r * 0.35, b.y - b.r * 0.45 * b.sy, b.r * 0.6);
      hg.addColorStop(0, 'rgba(255,255,255,0.55)');
      hg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hg;
      ctx.fillRect(b.x - b.r, b.y - b.r * 1.3, b.r * 2, b.r * 2.6);
    }
    ctx.restore();
  }
  /** The pour: a stream from above into the surface while the level rises (its front falls in, its tail falls after). */
  function drawPour(ctx, S, spec, geo, t, T, ev, lv, ySurf, liq) {
    const o = plain(spec.pour) ? spec.pour : {},
      span = fillSpan(S, spec, T, ev),
      g = 2600;
    if (!span && o.from == null) return;
    const ps = o.from != null ? S.at(o.from) : span[0] - 0.18,
      pe = o.to != null ? S.at(o.to) : span ? span[1] : ps + 1.5,
      src = o.origin ? R.aspect.point(o.origin) : [geo.x + geo.w * 0.56, geo.top - Math.min(280, geo.h * 0.38)],
      u = clamp01((src[0] - geo.minX) / (geo.maxX - geo.minX)),
      yEnd = ySurf(u),
      head = t - ps,
      tail = t - pe;
    if (head <= 0 || tail > 1.2) return;
    const yFront = Math.min(yEnd, src[1] + 0.5 * g * head * head),
      yBack = tail > 0 ? Math.min(yEnd, src[1] + 0.5 * g * tail * tail) : src[1];
    if (yFront - yBack < 2) return;
    const w0 = Math.max(10, geo.w * (o.width || 0.055));
    ctx.save();
    // a ribbon that thins as it falls and speeds up, wobbling a little
    const pts = [],
      n = 24;
    for (let k = 0; k <= n; k++) {
      const y = lerp(yBack, yFront, k / n),
        fall = Math.max(0, y - src[1]),
        wd = w0 * (0.55 + 0.45 / Math.sqrt(1 + fall / 60)),
        wob = Math.sin(y * 0.035 - t * 14) * w0 * 0.06;
      pts.push([src[0] + wob, y, wd]);
    }
    ctx.beginPath();
    for (let k = 0; k <= n; k++) ctx[k ? 'lineTo' : 'moveTo'](pts[k][0] - pts[k][2] / 2, pts[k][1]);
    for (let k = n; k >= 0; k--) ctx.lineTo(pts[k][0] + pts[k][2] / 2, pts[k][1]);
    ctx.closePath();
    const sg = ctx.createLinearGradient(src[0] - w0 / 2, 0, src[0] + w0 / 2, 0);
    sg.addColorStop(0, R.shade(liq, -0.12));
    sg.addColorStop(0.55, R.mix(liq, '#ffffff', 0.12));
    sg.addColorStop(1, R.shade(liq, -0.05));
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.beginPath();
    for (let k = 0; k <= n; k++) ctx[k ? 'lineTo' : 'moveTo'](pts[k][0] + pts[k][2] * 0.12, pts[k][1]);
    ctx.lineWidth = Math.max(2, w0 * 0.14);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineCap = 'round';
    ctx.stroke();
    // where it lands: a churn of foam and spray
    if (yFront >= yEnd - 1 && tail < 0.25) {
      ctx.fillStyle = R.mix(liq, '#ffffff', 0.6);
      for (let k = 0; k < 9; k++) {
        const ph = fract(t * 2.6 + hash(17, k, 1)),
          dx = (hash(17, k, 2) - 0.5) * w0 * 3.2 * (0.4 + ph),
          dy = -Math.sin(Math.PI * ph) * w0 * lerp(0.6, 1.6, hash(17, k, 3)),
          r = w0 * lerp(0.09, 0.2, hash(17, k, 4)) * (1 - ph * 0.6);
        ctx.globalAlpha = 1 - ph;
        ctx.beginPath();
        ctx.arc(src[0] + dx, yEnd + dy, r, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  function drawDrops(ctx, S, spec, geo, t, ySurf, liq) {
    ctx.save();
    for (const d of dropsOf(S, spec, geo)) {
      const a = t - d.t;
      if (a < 0) continue;
      const x = geo.minX + (geo.maxX - geo.minX) * d.u,
        r = Math.max(8, geo.w * 0.032) * d.size;
      if (t < d.hit) {
        // a falling teardrop, longer as it speeds up
        const y = d.y0 + 0.5 * d.g * a * a,
          v = d.g * a,
          st = 1 + Math.min(0.9, v / 2400),
          k = smooth(0, 0.12, a);
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(k / st, k * st);
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.9);
        ctx.bezierCurveTo(r * 0.5, -r * 0.9, r, -r * 0.2, r, r * 0.2);
        ctx.arc(0, r * 0.2, r, 0, Math.PI);
        ctx.bezierCurveTo(-r, -r * 0.2, -r * 0.5, -r * 0.9, 0, -r * 1.9);
        ctx.fillStyle = liq;
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.ellipse(-r * 0.35, -r * 0.05, r * 0.2, r * 0.32, -0.3, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else {
        // the crown: droplets thrown up and out, falling back (closed form), and the drop's rebound column
        const s = t - d.hit;
        if (s > 0.9) continue;
        const ys = ySurf(d.u);
        for (let k = 0; k < 8; k++) {
          const ang = -Math.PI / 2 + (k / 7 - 0.5) * 2.2 + (hash(23, k, 1) - 0.5) * 0.3,
            sp = lerp(380, 620, hash(23, k, 2)) * Math.sqrt(d.size),
            px = x + Math.cos(ang) * sp * s,
            py = ys + Math.sin(ang) * sp * s + 0.5 * 2600 * s * s;
          if (py > ys + 4) continue;
          ctx.globalAlpha = 1 - smooth(0.5, 0.9, s);
          ctx.fillStyle = liq;
          ctx.beginPath();
          ctx.arc(px, py, r * lerp(0.22, 0.4, hash(23, k, 3)), 0, TAU);
          ctx.fill();
        }
        const col = Math.sin(Math.PI * clamp01((s - 0.12) / 0.4)) * r * 3.2;
        if (col > 1) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = liq;
          R.shapes.roundRect(ctx, x - r * 0.35, ys - col, r * 0.7, col + 4, r * 0.35);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(x, ys - col - r * 0.3, r * 0.45, 0, TAU);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }
  /** A readout beside the level: a tick from the wall and the value it stands for, moving with the level. */
  function readout(ctx, S, spec, box, geo, lv, T, ev, floor = Infinity) {
    const B = R.blocks,
      o = spec.value === true ? {} : spec.value,
      lo = spec.from == null ? 0 : +spec.from,
      hi = spec.level == null ? 0.7 : +spec.level,
      k = Math.abs(hi - lo) > 1e-9 ? (lv - lo) / (hi - lo) : 1,
      v = lerp(o.from != null ? +o.from : lo * 100, o.to != null ? +o.to : hi * 100, k),
      d = o.decimals || 0,
      str = (o.prefix || '') + v.toFixed(d) + (o.suffix != null ? o.suffix : spec.value === true || o.to == null ? '%' : ''),
      y = geo.levelY(lv),
      sp = geo.span(Math.max(geo.top + 1, Math.min(geo.bottom - 1, y))),
      right = box.x + box.w - (sp[1] + 40) > 150,
      x0 = right ? sp[1] + 14 : sp[0] - 14,
      x1 = right ? x0 + 34 : x0 - 34,
      kk = B.pop(S, ev ? ev(0.3) : T + 0.3, 0.45);
    if (kk <= 0) return;
    ctx.save();
    ctx.globalAlpha *= clamp01(kk * 2);
    ctx.strokeStyle = S.ink;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    ctx.restore();
    const room = right ? box.x + box.w - x1 - 10 : x1 - box.x - 10;
    B.text(ctx, S, str, right ? x1 + 12 : x1 - 12, Math.max(box.y + 40, Math.min(box.y + box.h - 40, floor, y)), { size: 58, maxWidth: Math.max(80, room), maxLines: 1, align: right ? 'left' : 'right', k: kk, box, block: 'liquid', color: o.color != null ? B.color(S, o.color) : S.ink });
  }
  function checkLiquid(spec, fail) {
    for (const k of Object.keys(spec)) if (!LIQUID_KEYS.includes(k)) fail(`unknown liquid key ${quote(k)}${near(k, LIQUID_KEYS)}`);
    if (spec.container != null && !CONTAINERS[spec.container]) fail(`container ${quote(spec.container)} is not a container${near(spec.container, Object.keys(CONTAINERS))} (have: ${Object.keys(CONTAINERS).join(', ')}; or shape: [[u, v], …])`);
    if (spec.shape != null && !(Array.isArray(spec.shape) && spec.shape.length >= 3 && spec.shape.every(p => pt2(p) && p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1)))
      fail(`shape is the interior's outline [[u, v], …] in a 0…1 box (u across, v down), open at the top, at least three points — got ${quote(spec.shape)}`);
    for (const k of ['level', 'from']) if (spec[k] != null && !(num(spec[k]) && spec[k] >= 0 && spec[k] <= 1)) fail(`${k} is 0…1 (empty … full) — got ${quote(spec[k])}`);
    if (spec.fill != null && !(num(spec.fill) && spec.fill > 0 && spec.fill <= 30)) fail(`fill is the seconds the level takes to rise, 0…30 — got ${quote(spec.fill)}`);
    if (spec.levels != null) {
      if (!(Array.isArray(spec.levels) && spec.levels.length >= 2 && spec.levels.every(k => Array.isArray(k) && k.length >= 2 && num(k[1]) && k[1] >= 0 && k[1] <= 1)))
        fail(`levels is keyframes [[time or '@word', 0…1, ease], …] (at least two) — got ${quote(spec.levels)}`);
      if (spec.level != null || spec.fillAt != null || spec.follow != null) fail('levels replaces level / fillAt / follow — keep one way to set the level');
      if (Array.isArray(spec.levels)) spec.levels.forEach(k => k[2] != null && !R.ease[k[2]] && fail(`levels: no ease ${quote(k[2])}${near(k[2], Object.keys(R.ease))}`));
    }
    if (spec.follow != null && !(Number.isInteger(spec.follow) && spec.follow >= 1)) fail(`follow is the number (from 1) of a counter block in this scene's blocks — got ${quote(spec.follow)}`);
    if (spec.pour != null && !(spec.pour === true || spec.pour === false || plain(spec.pour))) fail(`pour is true or { origin: [x, y], from, to, width } — got ${quote(spec.pour)}`);
    if (plain(spec.pour) && spec.pour.origin != null && !pt2(spec.pour.origin)) fail(`pour.origin is a point [x, y] in frame px — got ${quote(spec.pour.origin)}`);
    if (spec.bubbles != null && !(typeof spec.bubbles === 'boolean' || (num(spec.bubbles) && spec.bubbles >= 0 && spec.bubbles <= 80))) fail(`bubbles is true or how many (0…80) — got ${quote(spec.bubbles)}`);
    if (spec.blobs != null) {
      const o = spec.blobs;
      if (!(o === true || (num(o) && o >= 1 && o <= 12) || (plain(o) && (o.count == null || (num(o.count) && o.count >= 1 && o.count <= 12)))))
        fail(`blobs is a count 1…12 or { count, color, mode: 'lava' | 'merge', at } — got ${quote(o)}`);
      if (plain(o) && o.mode != null && !['lava', 'merge'].includes(o.mode)) fail(`blobs.mode is 'lava' (rise and sink) or 'merge' (flow together at \`at\`) — got ${quote(o.mode)}`);
    }
    if (spec.drops != null && !(typeof spec.drops === 'string' || num(spec.drops) || Array.isArray(spec.drops) || (plain(spec.drops) && spec.drops.at != null)))
      fail(`drops is when they fall ('@word', seconds or a list) or { at, origin: [x, y], size } — got ${quote(spec.drops)}`);
    if (spec.value != null && !(spec.value === true || plain(spec.value))) fail(`value is true (the level in %) or { from, to, decimals, prefix, suffix, color } — got ${quote(spec.value)}`);
    if (spec.slosh != null && !(num(spec.slosh) && spec.slosh >= 0 && spec.slosh <= 3)) fail(`slosh is 0…3 (× the waves) — got ${quote(spec.slosh)}`);
  }
  R.blocks.define('liquid', {
    about:
      'A container — a glass, a beaker, a flask, a bottle, a jar, a tank, a round flask or an outline of your own — that fills to a level on a word with a sloshing surface; a stream poured into it, drops that fall and splash, bubbles that rise, blobs that merge (a lava lamp); the level can follow a counter, with a readout that counts beside it.',
    params: {
      container: "`glass` `beaker` `flask` `bottle` `jar` `tank` `round` `none` (default `beaker`; see \"Containers\")",
      shape: 'instead: the interior’s outline [[u, v], …] in a 0…1 box (u across, v down), open at the top',
      level: 'how full it ends, 0…1 (default 0.7)',
      from: 'how full it starts, 0…1 (default 0)',
      fill: 'seconds the level takes to rise (default 1.8)',
      fillAt: 'when the fill starts (default: 0.45 s into the entrance; a word anchor)',
      levels: "instead: keyframes [[time or '@word', 0…1, ease], …] — it can rise, fall and rise again",
      follow: 'the number (from 1) of a counter block in this scene: the level rises as it counts',
      color: 'the liquid’s colour (palette role or colour; default: water — the palette’s own blue when it has one, else a plain water blue)',
      pour: 'true, or { origin: [x, y], from, to, width }: a stream poured in from above while the level rises',
      drops: "'@word', seconds or a list — or { at, origin: [x, y], size }: drops that fall in and splash",
      bubbles: 'true or a count: bubbles rising through the liquid',
      blobs: "a count, or { count, color, mode: 'lava' | 'merge', at }: metaball blobs — a lava lamp, or droplets that flow together",
      slosh: '0…3: how much the surface moves (default 1)',
      value: 'true (the level in %) or { from, to, decimals, prefix, suffix, color }: a readout beside the level that counts with it',
      label: 'text under the container',
      note: 'a smaller second line under the label',
      ticks: 'graduation marks (default on a beaker, flask and tank)',
      size: 'the container’s height in px (default: as tall as the box allows)',
    },
    example: "{ type: 'liquid', container: 'beaker', level: 0.75, fillAt: '@pour', pour: true, value: { to: 250, suffix: ' ml' }, label: 'water' }",
    entrance: '0.6 s for the container; the level then rises over `fill` (1.8 s) from 0.45 s into the entrance — `land` counts back from the full level',
    lands: (spec, inside, k = 1) => (spec.fill != null ? 0.45 + +spec.fill : 0.45 + 1.8 * k),
    check: (spec, fail) => checkLiquid(spec, fail),
    draw(ctx, S, spec, box, T, ev) {
      drawLiquid(ctx, S, spec, box, T, ev);
    },
  });

  // ══════════════════════════ shine and flare ═══════════════════════════════
  const SHINE_KEYS = ['on', 'at', 'dur', 'width', 'angle', 'color', 'strength', 'glint', 'every', 'repeat'];
  const FLARE_KEYS = ['on', 'at', 'dur', 'size', 'color', 'rays', 'streak', 'ghosts', 'strength'];
  const shinesOf = v => (v == null || v === false ? [] : (Array.isArray(v) ? v : [v]).map(s => (plain(s) ? s : { at: s })));
  /** The times a shine passes: its `at`, then every `every` s `repeat` more times. */
  const passes = (S, o) => {
    const t0 = S.at(o.at == null ? 0.6 : o.at),
      out = [t0];
    if (o.every && o.repeat) for (let n = 1; n <= o.repeat; n++) out.push(t0 + n * o.every);
    return out;
  };
  /** Lay the band (at progress p, 0…1 across `b`) into ctx, in the coordinates it draws with. */
  function band(ctx, b, p, o) {
    const ang = ((o.angle == null ? 24 : +o.angle) * Math.PI) / 180,
      nx = Math.cos(ang),
      ny = Math.sin(ang),
      cs = [b.x * nx + b.y * ny, (b.x + b.w) * nx + b.y * ny, b.x * nx + (b.y + b.h) * ny, (b.x + b.w) * nx + (b.y + b.h) * ny],
      lo = Math.min(...cs),
      hi = Math.max(...cs),
      wB = Math.max(30, (o.width == null ? 0.16 : +o.width) * Math.hypot(b.w, b.h)),
      c = lerp(lo - wB * 1.6, hi + wB, p),
      col = o.color || '#ffffff',
      // the gradient runs along the band's normal; the band is everything inside ±wB of c
      g = ctx.createLinearGradient((c - wB * 1.8) * nx, (c - wB * 1.8) * ny, (c + wB) * nx, (c + wB) * ny),
      at = q => clamp01(q);
    g.addColorStop(0, R.rgba(col, 0));
    g.addColorStop(at(0.2), R.rgba(col, 0));
    g.addColorStop(at(0.3), R.rgba(col, 0.5)); // a thin trailing streak
    g.addColorStop(at(0.36), R.rgba(col, 0));
    g.addColorStop(at(0.48), R.rgba(col, 0));
    g.addColorStop(at(0.66), R.rgba(col, 0.55));
    g.addColorStop(at(0.74), R.rgba(col, 1));
    g.addColorStop(at(0.82), R.rgba(col, 0.55));
    g.addColorStop(1, R.rgba(col, 0));
    ctx.fillStyle = g;
    ctx.fillRect(b.x - 40, b.y - 40, b.w + 80, b.h + 80);
  }
  /**
   * Paint `what(c)` (the block or the title, into a scratch buffer under the same transform), lay the band over it where
   * it has paint, and add the result to ctx.
   */
  function sweep(ctx, what, b, p, o) {
    if (!R.internals || !R.internals.buffer) return;
    const buf = R.internals.buffer('fx:shine', true),
      m = ctx.getTransform(),
      mute = R.qa.mute;
    buf.setTransform(m);
    R.qa.mute = true;
    try {
      what(buf);
    } finally {
      R.qa.mute = mute;
    }
    buf.setTransform(m);
    buf.globalAlpha = 1;
    buf.globalCompositeOperation = 'source-in';
    band(buf, b, p, o);
    buf.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = o.strength == null ? 0.85 : clamp01(+o.strength);
    ctx.drawImage(buf.canvas, 0, 0);
    ctx.restore();
  }
  /** A four-pointed glint at (x, y): size px, k 0…1 of its life. */
  function glint(ctx, x, y, size, k, color) {
    const e = Math.sin(Math.PI * clamp01(k)),
      d = size * (0.4 + 0.6 * e);
    if (e <= 0.01) return;
    const px = pxOf(ctx, size);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = e;
    ctx.translate(x, y);
    ctx.rotate(k * 0.6);
    ctx.drawImage(spr('sparkle:' + color, px, sparkle(color)), -d / 2, -d / 2, d, d);
    ctx.restore();
  }
  /** The block's own box (as blocks.js lays it out: its slot or box, less its heading). */
  function blockBox(S, spec) {
    let b = spec.box ? R.aspect.box(spec.box) : R.blocks.slotBox(S.stage, spec.slot);
    if (spec.title) b = { x: b.x, y: b.y + 96, w: b.w, h: b.h - 96 };
    return b;
  }
  /** The part of a block worth shining: its figures' and labels' union at the end of the scene (else its box). */
  function blockTarget(S, n, spec) {
    const key = S.i + '|block' + n + '|' + W;
    if (TARGETS.has(key)) return TARGETS.get(key);
    let marks = null;
    try {
      marks = R.marks(S.i);
    } catch (e) {
      marks = null;
    }
    if (!marks || !marks.length) return blockBox(S, spec);
    const box = blockBox(S, spec),
      mine = marks.filter(m => (m.kind === 'figure' || m.kind === 'text') && m.block === spec.type && m.x + m.w > box.x - 4 && m.x < box.x + box.w + 4 && m.y + m.h > box.y - 4 && m.y < box.y + box.h + 4);
    let b = box;
    if (mine.length) {
      const x0 = Math.min(...mine.map(m => m.x)),
        y0 = Math.min(...mine.map(m => m.y)),
        x1 = Math.max(...mine.map(m => m.x + m.w)),
        y1 = Math.max(...mine.map(m => m.y + m.h));
      b = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    TARGETS.set(key, b);
    return b;
  }
  function shineBlock(ctx, S, n, spec, o) {
    const dur = o.dur == null ? 0.9 : +o.dur;
    for (const t0 of passes(S, o)) {
      const p = (S.t - t0) / dur;
      if (p < 0 || p > 1.25) continue;
      const def = R.blocks.types[spec.type],
        b = blockTarget(S, n, spec);
      if (p <= 1)
        sweep(ctx, c => {
          const { T, ev } = R.blocks.timing(S, spec);
          c.save();
          def.draw(c, S, spec, blockBox(S, spec), T, ev);
          c.restore();
        }, b, R.ease.ioCubic(clamp01(p)), o);
      if (o.glint !== false) glint(ctx, b.x + b.w * 0.86, b.y + b.h * 0.12, Math.max(70, Math.min(b.w, b.h) * 0.32), (p - 0.55) / 0.7, o.color || '#ffffff');
    }
  }
  function shineTitle(ctx, S, local, o) {
    const ti = R.titleOf ? R.titleOf(S.i) : null;
    if (!ti || !ti.text) return;
    const dur = o.dur == null ? 0.9 : +o.dur;
    for (const t0 of passes(S, o)) {
      const p = (local - t0) / dur;
      if (p < 0 || p > 1.25) continue;
      const L = R.type.layout(ctx, ti.text, ti),
        cx = ti.x == null ? W / 2 : ti.x,
        cy = ti.y == null ? R.aspect.y(330) : ti.y,
        b = { x: cx - L.width / 2, y: cy - L.height / 2, w: L.width, h: L.height };
      if (p <= 1) sweep(ctx, c => R.type.title(c, ti.text, local, ti), b, R.ease.ioCubic(clamp01(p)), Object.assign({ width: 0.12 }, o));
      if (o.glint !== false) glint(ctx, b.x + b.w - 20, b.y + 10, 90, (p - 0.55) / 0.7, o.color || '#ffffff');
    }
  }
  /** A lens flare at (x, y): k 0…1 of its life (a quick rise, a long fall). */
  function flareAt(ctx, S, x, y, k, o) {
    const rise = smooth(0, 0.1, k),
      fall = Math.pow(1 - clamp01((k - 0.1) / 0.9), 1.6),
      e = rise * fall * (o.strength == null ? 1 : +o.strength);
    if (e <= 0.01) return;
    const size = o.size == null ? 300 : +o.size,
      col = R.hex(o.color != null ? R.blocks.color(S, o.color) : R.mix((S.pal && S.pal.accent) || '#ffcc66', '#ffffff', 0.25)),
      px = pxOf(ctx, size * 2);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // the bloom
    ctx.globalAlpha = e;
    const r = size * (0.7 + 0.5 * rise);
    ctx.drawImage(spr('glow:' + col, px, glowDisc(col)), x - r, y - r, r * 2, r * 2);
    // the starburst: rays of seeded lengths, turning slowly
    const rays = o.rays == null ? 12 : +o.rays;
    if (rays > 0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(k * 0.35);
      ctx.fillStyle = R.rgba(R.mix(col, '#ffffff', 0.5), 0.55 * e);
      for (let n = 0; n < rays; n++) {
        const a = (n / rays) * TAU + (hash(29, n, 1) - 0.5) * 0.2,
          len = size * lerp(0.6, 1.35, hash(29, n, 2)) * (0.6 + 0.4 * rise),
          wd = size * 0.022;
        ctx.save();
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(0, -wd);
        ctx.lineTo(len, 0);
        ctx.lineTo(0, wd);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
    // the anamorphic streak across the frame
    if (o.streak !== false) {
      const sw = size * 3.6 * (0.5 + 0.5 * rise),
        sh = size * 0.07,
        g = ctx.createLinearGradient(x - sw, 0, x + sw, 0);
      g.addColorStop(0, R.rgba(col, 0));
      g.addColorStop(0.5, R.rgba(R.mix(col, '#ffffff', 0.6), 0.85 * e));
      g.addColorStop(1, R.rgba(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, sw, sh, 0, 0, TAU);
      ctx.fill();
    }
    // a thin halo ring and the ghosts along the line through the frame's centre
    ctx.globalAlpha = 0.22 * e;
    ctx.strokeStyle = col;
    ctx.lineWidth = size * 0.02;
    ctx.beginPath();
    ctx.arc(x, y, size * 0.9, 0, TAU);
    ctx.stroke();
    if (o.ghosts !== false) {
      const cx = W / 2,
        cy = H / 2,
        list = S.pal && S.pal.list ? S.pal.list : [col];
      [[-0.35, 0.16], [-0.7, 0.09], [0.45, 0.22], [1.25, 0.12]].forEach(([q, s], n) => {
        const gx = cx + (cx - x) * q,
          gy = cy + (cy - y) * q,
          gr = size * s,
          gc = R.hex(R.mix(list[n % list.length], '#ffffff', 0.4));
        ctx.globalAlpha = 0.28 * e;
        ctx.drawImage(spr('glow:' + gc, pxOf(ctx, gr * 2), glowDisc(gc)), gx - gr, gy - gr, gr * 2, gr * 2);
      });
    }
    ctx.restore();
  }
  function flareOn(ctx, S, o, fallback) {
    const t0 = S.at(o.at == null ? 0.6 : o.at),
      dur = o.dur == null ? 1.3 : +o.dur,
      k = (S.t - t0) / dur;
    if (k < 0 || k > 1) return;
    let p = null;
    if (o.on != null) p = targetOf(S.i, o.on, null);
    if (!p && fallback) p = fallback();
    if (!p) p = targetOf(S.i, 'figure', null);
    if (!p) p = { x: S.stage.x + S.stage.w / 2, y: S.stage.y + S.stage.h / 2 };
    flareAt(ctx, S, p.x, p.y, k, o);
  }
  function checkShine(v, fail, where, title) {
    for (const o of shinesOf(v)) {
      if (!plain(o)) return fail(`${where}: shine is a time ('@word', seconds) or { at, dur, width, angle, color, strength, glint, every, repeat } — got ${quote(o)}`);
      for (const k of Object.keys(o)) if (!SHINE_KEYS.includes(k)) fail(`${where}: unknown shine key ${quote(k)}${near(k, SHINE_KEYS)}`);
      if (o.on != null && !title) fail(`${where}: a block's shine sweeps that block — \`on\` belongs to the scene's shine ('title', 'blocks' or a block's number)`);
      if (title && o.on != null && !(o.on === 'title' || o.on === 'blocks' || (Number.isInteger(o.on) && o.on >= 1)))
        fail(`${where}: shine.on is 'title', 'blocks' (every block: the default) or a block's number (from 1) — got ${quote(o.on)}`);
      for (const k of ['dur', 'width', 'angle', 'strength', 'every', 'repeat']) if (o[k] != null && !num(o[k])) fail(`${where}: shine.${k} is a number — got ${quote(o[k])}`);
      if (num(o.dur) && !(o.dur > 0.1 && o.dur <= 6)) fail(`${where}: shine.dur is 0.1…6 s — got ${o.dur}`);
      if (o.repeat != null && !(o.every > 0)) fail(`${where}: shine.repeat needs every: seconds between the passes`);
    }
  }
  function checkFlare(v, fail, where, block) {
    for (const o of shinesOf(v)) {
      if (!plain(o)) return fail(`${where}: flare is a time ('@word', seconds) or { at, on, dur, size, color, rays, streak, ghosts, strength } — got ${quote(o)}`);
      for (const k of Object.keys(o)) if (!FLARE_KEYS.includes(k)) fail(`${where}: unknown flare key ${quote(k)}${near(k, FLARE_KEYS)}`);
      if (block && o.on != null) fail(`${where}: a block's flare lights that block — \`on\` belongs to the scene's flare`);
      if (o.on != null && R.camera && R.camera.core) {
        const e = R.camera.core.targetProblem(o.on);
        if (e) fail(`${where}: flare.on: ${e}`);
      }
      for (const k of ['dur', 'size', 'rays', 'strength']) if (o[k] != null && !num(o[k])) fail(`${where}: flare.${k} is a number — got ${quote(o[k])}`);
    }
  }

  // ══════════════════════════ the extension ═════════════════════════════════
  const def = R.extend({
    id: 'fx',
    order: 54,
    about:
      "effects that make a stylized scene alive — the `particles` block and a scene's or the video's `particles: { kind, emit, … }` layer (confetti, sparks, bubbles, dust, snow, rain, smoke, steam, stars, petals, leaves, icons; area, fall, rise, point, line, burst on a word, fountain, orbit, attract into a mark: closed-form physics, periodic under //@loop on), the `liquid` block (a container that fills on a word, sloshes, pours, drips, fizzes and grows lava blobs) and light: `shine: '@word'` on any block or a scene's `shine` / `flare` — a specular band that sweeps the shape, a lens flare on a word",
    keys: { scene: ['particles', 'shine', 'flare'], video: ['particles'] },
    under(ctx, S) {
      paintLayers(ctx, S, 'back');
    },
    over(ctx, S, local) {
      paintLayers(ctx, S, 'front');
      const blocks = S.blocks || [];
      blocks.forEach((spec, n) => {
        if (spec.shine != null && R.blocks.types[spec.type]) for (const o of shinesOf(spec.shine)) shineBlock(ctx, S, n, spec, o);
        if (spec.flare != null) for (const o of shinesOf(spec.flare)) flareOn(ctx, S, o, () => {
          const b = blockTarget(S, n, spec);
          return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
        });
      });
      for (const o of shinesOf(S.def && S.def.shine)) {
        if (o.on === 'title') continue;
        blocks.forEach((spec, n) => {
          if (o.on == null || o.on === 'blocks' || o.on === n + 1) shineBlock(ctx, S, n, spec, o);
        });
      }
      for (const o of shinesOf(S.def && S.def.flare)) flareOn(ctx, S, o, null);
      void local;
    },
    hud(ctx, S, local) {
      paintLayers(ctx, S, 'hud');
      for (const o of shinesOf(S.def && S.def.shine)) if (o.on === 'title') shineTitle(ctx, S, local, o);
    },
    validate(video) {
      const problems = [];
      (video.scenes || []).forEach((sc, i) => {
        if (!plain(sc)) return;
        const where = `scene ${i + 1}`;
        if (sc.particles != null) layersOf(sc.particles).forEach((p, n) => checkParticles(p, m => problems.push(m), `${where} particles${Array.isArray(sc.particles) ? `[${n}]` : ''}`));
        if (sc.shine != null) checkShine(sc.shine, m => problems.push(m), `${where}`, true);
        if (sc.flare != null) checkFlare(sc.flare, m => problems.push(m), `${where}`, false);
        (sc.blocks || (sc.block ? [sc.block] : [])).forEach((b, n) => {
          if (!plain(b)) return;
          const at = `${where} block ${n + 1} (${b.type})`;
          if (b.shine != null) checkShine(b.shine, m => problems.push(m), at, false);
          if (b.flare != null) checkFlare(b.flare, m => problems.push(m), at, true);
        });
        if (plain(sc.shine) && Number.isInteger(sc.shine.on) && sc.shine.on > (sc.blocks || (sc.block ? [sc.block] : [])).length)
          problems.push(`${where}: shine.on is block ${sc.shine.on}, but the scene has ${(sc.blocks || (sc.block ? [sc.block] : [])).length} block(s)`);
      });
      if (video.particles != null)
        layersOf(video.particles).forEach((p, n) => {
          const at = `particles${Array.isArray(video.particles) ? `[${n}]` : ''}`;
          checkParticles(p, m => problems.push(m), at);
          if (plain(p) && p.target != null && !pt2(p.target)) problems.push(`${at}: a video-level field flies into a point [x, y] — a mark belongs to one scene (put the field on that scene)`);
        });
      return problems;
    },
    catalog: [
      {
        title: 'Particle kinds (`kind:` of a `particles` block, or of a scene\'s or the video\'s `particles: { … }` layer)',
        columns: ['kind', 'what it is', 'emitter · count · life · size · speed'],
        rows: Object.keys(KINDS).map(k => {
          const K = KINDS[k],
            r = v => (Array.isArray(v) ? `${v[0]}–${v[1]}` : String(v));
          return [k + ({ dust: ' (`motes`)', stars: ' (`twinkles`)' }[k] || ''), K.about, `${K.emit} · ${K.count} (burst ${K.burst}) · ${r(K.life)} s · ${r(K.size)} px · ${r(K.speed)} px/s`];
        }),
      },
      {
        title: 'Emitters (`emit:`)',
        columns: ['emit', 'where the particles come from'],
        rows: Object.keys(EMITS).map(k => [k, EMITS[k]]),
      },
      {
        title: "Particle layers (`particles: { kind, …, layer }` on a scene — scene-local times — or next to `scenes` — global times; a list for several)",
        columns: ['key', 'what it does'],
        rows: [
          ['layer', "'back' (behind the actor and the blocks; the default for the kinds that fill the air) · 'front' (over them; the default for bursts, confetti, sparks and icons) · 'hud' (over the title)"],
          ['from · to', 'when the field starts (it fades in, full: prewarmed) and when it stops emitting'],
          ['area', "default: the whole frame for `area` `fall` `rise` fields, the stage for the rest; { x, y, w, h }, 'stage' or 'frame'"],
          ['…', 'every key of the `particles` block (kind, emit, count, …)'],
        ],
      },
      {
        title: 'Containers (`container:` of a `liquid` block)',
        columns: ['container', 'what it is'],
        rows: Object.keys(CONTAINERS).map(k => [k, CONTAINERS[k].about]),
      },
      {
        title: "Shine and flare (`shine: '@word'` or `flare: '@word'` on any block; a scene's `shine: { on: 'title' | 'blocks' | n, at }`, `flare: { at, on }`)",
        columns: ['key', 'what it does'],
        rows: [
          ['shine', "a specular band that sweeps across the block's own shape (drawn again into a buffer, the band laid only where it has paint), a glint at its corner as it leaves: `'@word'` or { at, dur (0.9 s), width (0.16 of the diagonal), angle (24°), color, strength (0.85), glint, every, repeat }"],
          ['shine.on', "a scene's shine: 'blocks' (every block: the default), a block's number (from 1), or 'title' (the title's letters)"],
          ['flare', "a lens flare: a bloom, a starburst of rays, an anamorphic streak, a halo and ghosts along the line through the frame's centre — `'@word'` or { at, on (a scene's: 'figure', a label's words, { block: n }, [x, y]), dur (1.3 s), size (300 px), color, rays (12), streak, ghosts, strength }"],
        ],
      },
    ],
  });
  def.KINDS = KINDS;
  def.EMITS = EMITS;
  def.CONTAINERS = CONTAINERS;
  def.compile = compile;
  def.simulate = simulate;
  def.draw = draw;
  def.colorsOf = colorsOf;
  def.arrivals = arrivals;
  def.targetOf = targetOf;
  def.surface = surface;
  def.metaballs = metaballs;
  def.hash = hash;
  /** One particle spec painted as a scene's back layer (modules/ambient.js): the field closes over the scene under //@loop on. */
  def.paintAmbient = (ctx, S, spec) => paintField(ctx, S, fieldFor(S, spec, { box: areaOf(S, spec), t0: -Infinity, period: loops() ? S.dur : 0 }), S.t);
  def.layersOf = layersOf;
  def.checkParticles = checkParticles;
  def.defaultLayer = defaultLayer;
  R.fx = def;
})(typeof window !== 'undefined' ? window : globalThis);
