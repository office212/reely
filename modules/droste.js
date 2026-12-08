/* modules/droste.js — the video that contains itself: a recursive Droste frame, an endless zoom, a Shepard rise */
/**
 * A scene (or the whole video) shows its own picture inside itself: a phone screen, a picture frame, a window holds the
 * scene's world at the same instant, which holds it again, `depth` levels down.
 *
 *   droste: { frame: 'figure', depth: 4, zoom: 'loop', rot: 0, sound: 'shepard' }        on a scene, or next to `scenes`
 *
 *   frame   where the picture goes: 'figure' (the scene's first figure mark, at its settled end), { block: n } (the figure
 *           inside block n, counted from 1; the block's box when it has none) or [x, y, w, h] in frame px. A figure that
 *           is a known object with a screen (`phone`) frames its screen; `inset: [l, t, r, b]` (0…1 of the figure's box)
 *           frames any other part of it.
 *   depth   levels drawn inside the outer one (0…8, default 4). 0 with no zoom: no droste at all, byte for byte.
 *   zoom    0 (default) · a number n: the camera flies n levels into the frame over the droste's span (the video for a
 *           video-level droste, the scene for a scene's own; negative flies out) · 'loop': one level over the span — over
 *           a //@loop on video's length D it carries frame(D) onto frame(0): an endless zoom.
 *   rot     degrees each level turns against the one around it (default 0): a turning tunnel.
 *   lag     seconds each level runs behind the one around it (default 0: every level is the frame at T). Not with a zoom.
 *   at      when the inner picture fades in (0.35 s). Default: when the block that holds the frame has landed (blocks.js
 *           timing), from the first frame for a present block, a rect or a draw() figure. Not written with a zoom (whose
 *           default holds too: the outer level zooms from the first frame, the inner ones fade in once the block has landed).
 *   sound   'shepard' or { gain, partials, base }: a Shepard-tone bed over the droste's span that rises one octave per
 *           level of zoom (falls when the zoom flies out) — its loop point is the span, so a //@loop on video's picture and
 *           sound are both endless. The bed joins `sound.beds` (modules/sound.js) as { id: 'droste', … }.
 *   spiral  true is refused: the Escher log-polar spiral is not built (see SPIRAL below).
 *   droste: false on a scene turns a video-level droste off there.
 *
 * THE MATHS. The frame rectangle R gets the whole frame F = [0, W] × [0, H] contained and centred in it, turned by rot:
 * a similarity M(p) = c_R + s · Rot(rot) · (p − c_F), with s the largest scale whose turned frame fits in R
 * (min(w / W, h / H) without a turn) — s < 1. Its fixed point p* solves
 * (I − s · Rot) p* = c_R − s · Rot · c_F. Level k is the world drawn under M^k = p* + s^k Rot(k · rot) (p − p*), a
 * similarity about p*, so the levels nest around p* for ever. The zoom at phase u (u = n · t / span) views everything
 * through M^−u: level k sits under M^(k − u), magnified s^−u — zoom(t) = s^(−t / D) for 'loop'. At u = 1 level 1 stands
 * exactly where level 0 stood at u = 0 (M^0 = identity): the picture at D is the picture at 0, shifted one level.
 * Contained, not covering: the part of R that the frame's aspect (or its turn) leaves over shows the world's own frame
 * (the screen's glass), and only so is the picture exactly self-similar: a level that spilled out of R would have to be
 * clipped to it, and at u = 1 the clipped level 1 would not fill the screen that level 0 filled at u = 0.
 *
 * PAINTING — bounded and deterministic. The world at T is painted once into a pooled frame buffer (draw(), the scene's
 * world without its title, hud and captions: those stay on the outer level). The levels are then painted outermost
 * first, each over the one around it: the same picture as painting bottom-up from the innermost level, with one resample
 * per level instead of k compounded ones. A level shown at 1:1 or smaller is the buffer, resampled ('high' smoothing);
 * one the zoom magnifies (at most two: the outer level, and the one around it when a turn leaves the corners open) is
 * painted again as vectors under its matrix, so the zoom stays sharp. Levels: from the outermost that covers the frame
 * to floor(u) + depth, and the next one fading in with frac(u) — so the deepest level never pops, and at every whole u
 * the set of levels is the set at u = 0 shifted by one; a level under half a frame px is not painted. With lag every
 * inner level is the world at its own time (Reel.internals.renderWorld into one pooled buffer, painted at once).
 *
 * THE LAYOUT QA judges the outer level as authored — where the author put things, before the zoom (the zoom carries
 * everything out of the frame and brings it back as the next level, by design): the buffer pass reports, the magnified
 * vector passes are muted. The inner levels are one figure mark (`droste: 1`) over the frame's region. The encoding
 * cost is the real one (`reely check` measures the rendered frames): a zoom moves every pixel on every frame, so a
 * zooming droste warns once with what it costs.
 *
 * A droste paints its scene's world itself (it is a world hook, order 19, before the camera's): a scene with a droste
 * takes no `camera` and no react camera — the zoom is its camera move — and the build says so.
 *
 * SPIRAL. The Escher spiral is a conformal map (log-polar: w = log z, rotated by atan(log s / 2π), exp back) applied per
 * output pixel. On the CPU rasteriser that is a read-back of the composite and ≈ 2 M complex exp / log per 1080 × 1920
 * frame — several times the 16 ms budget — and the per-pixel sampling would not match the canvas' own resampling of
 * the nested levels at the seam, so the loop could not be made exact. The nested rectangles with `rot` are the
 * exact version; `spiral: true` fails the build and says so.
 *
 * Pure, for tests and other modules: Reel.droste.solve(rect, rot) → { s, th, px, py, m }, .power(sol, t) → the canvas
 * matrix [a, b, c, d, e, f] of M^t, .levels(u, depth, sol, moving) → [{ k, alpha, scale }], .phase(spec, i, T, local).
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const W = R.W,
    H = R.H,
    DEG = Math.PI / 180,
    KEYS = ['frame', 'depth', 'zoom', 'rot', 'lag', 'at', 'inset', 'sound', 'spiral'],
    SOUND = ['gain', 'partials', 'base'],
    MAX_DEPTH = 8,
    MAX_ZOOM = 8,
    FADE = 0.35, // seconds the inner picture takes to fade in at `at`
    MIN_PX = 0.5, // a level narrower than this (frame px) is not painted
    // the screen of a library object that has one, as [l, t, r, b] of its 100 × 100 box (objects.js)
    SCREENS = { phone: [0.3, 0.16, 0.7, 0.8] },
    THREE_D = { realistic: 1, three3d: 1, space: 1 }, // 3D stages (lit WebGL shots): no droste
    num = v => typeof v === 'number' && isFinite(v),
    quote = v => (typeof v === 'string' ? `'${v}'` : JSON.stringify(v)),
    isObj = v => v && typeof v === 'object' && !Array.isArray(v),
    clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  const metaOf = () => root.__PAGE_META__ || R.meta || root.__VIDEO_META__ || {};

  // ══════════════════════════ the maths: pure ═══════════════════════════════
  /**
   * The similarity that puts the whole frame into rect [x, y, w, h] (contained, centred, turned `rot` degrees) and its
   * fixed point: { s, th, px, py, m } — m the canvas matrix [a, b, c, d, e, f] of M (x' = a x + c y + e, y' = b x + d y + f).
   */
  function solve(rect, rot = 0) {
    if (!(Array.isArray(rect) && rect.length === 4 && rect.every(num) && rect[2] > 0 && rect[3] > 0))
      throw new Error(`droste: a frame rect is [x, y, w, h] with w, h above 0 — got ${quote(rect)}`);
    const [x, y, w, h] = rect,
      th = (num(rot) ? rot : 0) * DEG,
      cs = Math.abs(Math.cos(th)),
      sn = Math.abs(Math.sin(th)),
      // the turned frame's bounding box contained in R: M(F) ⊂ R, so a level never needs R's clip to stay in its screen
      s = Math.min(w / (W * cs + H * sn), h / (W * sn + H * cs)),
      a = s * Math.cos(th),
      b = s * Math.sin(th),
      e = x + w / 2 - (a * W) / 2 + (b * H) / 2,
      f = y + h / 2 - (b * W) / 2 - (a * H) / 2,
      det = (1 - a) * (1 - a) + b * b; // (I − A) = [1 − a, b; −b, 1 − a]
    return { s, th, px: ((1 - a) * e - b * f) / det, py: (b * e + (1 - a) * f) / det, m: [a, b, -b, a, e, f], rect: [x, y, w, h] };
  }
  /** The canvas matrix of M^t (any real t): about the fixed point, scale s^t, turn t · th. `out` is reused when given. */
  function power(sol, t, out) {
    const k = Math.pow(sol.s, t),
      a = k * Math.cos(t * sol.th),
      b = k * Math.sin(t * sol.th),
      m = out || [0, 0, 0, 0, 0, 0];
    m[0] = a;
    m[1] = b;
    m[2] = -b;
    m[3] = a;
    m[4] = sol.px - (a * sol.px - b * sol.py);
    m[5] = sol.py - (b * sol.px + a * sol.py);
    return m;
  }
  const TMP = [0, 0, 0, 0, 0, 0],
    CORNERS = [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
    ];
  /**
   * Whether level k at phase u covers the whole frame: every corner of the frame, mapped back through M^(u − k), lies in
   * the frame — and, for an inner level (clipped to its frame rect R one level up), mapped back through M^(u − k + 1), in R.
   */
  function covers(sol, k, u, tmp) {
    const eps = 1e-6 * W,
      inside = (m, x0, y0, x1, y1) => {
        for (const [x, y] of CORNERS) {
          const X = m[0] * x + m[2] * y + m[4],
            Y = m[1] * x + m[3] * y + m[5];
          if (X < x0 - eps || X > x1 + eps || Y < y0 - eps || Y > y1 + eps) return false;
        }
        return true;
      };
    if (!inside(power(sol, u - k, tmp), 0, 0, W, H)) return false;
    const r = sol.rect;
    return k < 1 || inside(power(sol, u - k + 1, tmp), r[0], r[1], r[0] + r[2], r[1] + r[3]);
  }
  /**
   * The levels painted at phase u, outermost first: [{ k, alpha, scale }] (scale: on screen, against the frame). From the
   * outermost level that covers the frame to floor(u) + depth; with a zoom (`moving`) the next level fades in with frac(u).
   * A level under MIN_PX frame px wide is left out (and every one inside it). `out` is reused when given.
   */
  function levels(u, depth, sol, moving, out) {
    const list = out || [],
      tmp = TMP,
      fl = Math.floor(u);
    list.length = 0;
    let k0 = fl;
    while (k0 > fl - 4 && !covers(sol, k0, u, tmp)) k0--;
    const kmax = fl + depth,
      last = moving && u - fl > 0 ? kmax + 1 : kmax;
    for (let k = k0; k <= last; k++) {
      const scale = Math.pow(sol.s, k - u);
      if (scale * W < MIN_PX) break;
      list.push({ k, alpha: k > kmax ? u - fl : 1, scale });
    }
    return list;
  }
  /**
   * The zoom's phase u for droste `d` (normalised) in scene i: n levels over the span — the video (global T) or the scene
   * (scene-local seconds). 0 without a zoom.
   */
  function phase(d, i, T, local) {
    if (!d.zoom) return 0;
    // not wrapped: the outgoing scene of the loop's cut runs on past D (u past n), which is the same picture as u − n
    if (d.level === 'video') return (d.zoom * T) / R.DURATION;
    return (d.zoom * local) / R.SCENE_DURS[i];
  }

  // ══════════════════════════ the spec ══════════════════════════════════════
  /** A droste spec, normalised: { level, frame, depth, zoom, rot, lag, at, inset, sound } (no checks: validate() does them). */
  function norm(spec, level) {
    const z = spec.zoom === 'loop' ? 1 : num(spec.zoom) ? spec.zoom : 0;
    return {
      level,
      frame: spec.frame == null ? 'figure' : spec.frame,
      depth: spec.depth == null ? 4 : spec.depth,
      zoom: z,
      rot: num(spec.rot) ? spec.rot : 0,
      lag: num(spec.lag) ? spec.lag : 0,
      at: spec.at == null ? null : spec.at,
      inset: spec.inset || null,
      sound: spec.sound || null,
    };
  }
  /** The droste that applies to scene i of `video`: its own, the video's, or null (droste: false, none, or nothing to draw). */
  function specOf(video, i) {
    const sc = video && Array.isArray(video.scenes) ? video.scenes[i] : null,
      own = sc && typeof sc === 'object' ? sc.droste : undefined;
    if (own === false) return null;
    if (isObj(own)) return norm(own, 'scene');
    if (own == null && isObj(video && video.droste)) return norm(video.droste, 'video');
    return null;
  }
  const active = d => !!d && (d.depth > 0 || d.zoom !== 0);

  // ══════════════════════════ the player side ═══════════════════════════════
  const SPECS = [], // per scene: the normalised spec (boot)
    FRAMES = new Map(), // scene → { sol, rect } (resolved on the first frame that needs it)
    ARRIVE = new Map(), // scene → when its inner picture fades in, scene-local
    LV = [],
    MX = [0, 0, 0, 0, 0, 0];
  let ready = false;

  /** The block specs of a scene (block or blocks). */
  const blocksOf = def => (Array.isArray(def.blocks) ? def.blocks : def.block ? [def.block] : []);
  /** Whether box a lies inside box b (a mark inside a block). */
  const within = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
  /** What a scene reports, for an error: "figure ×1 · block 'figure'". */
  function inventory(marks) {
    const kinds = new Map();
    for (const m of marks) kinds.set(m.kind, (kinds.get(m.kind) || 0) + 1);
    return kinds.size ? [...kinds].map(([k, n]) => `${k} ×${n}`).join(' · ') : 'no marks at all';
  }
  /** The frame rect of scene i's droste, from its marks at the scene's settled end, and its solved similarity. */
  function frameOf(i, d) {
    const key = i;
    let got = FRAMES.get(key);
    if (got) return got;
    const where = `scene ${i + 1}: droste.frame`,
      def = R.internals.scene(i).def,
      blocks = blocksOf(def);
    let rect, object;
    if (Array.isArray(d.frame)) {
      rect = d.frame.slice();
      if (!R.aspect.same) {
        const b = R.aspect.box({ x: rect[0], y: rect[1], w: rect[2], h: rect[3] }); // written in the 9:16 frame (the aspect map)
        rect = [b.x, b.y, b.w, b.h];
      }
    }
    else {
      const marks = R.marks(i).filter(m => m.w > 0 && m.h > 0),
        figs = marks.filter(m => m.kind === 'figure' && !m.droste);
      let box;
      if (d.frame === 'figure') {
        box = figs[0];
        object = (blocks.find(b => b && b.object) || {}).object;
        if (!box)
          throw new Error(`${where} 'figure' — the scene (at its end) reports no figure: it has ${inventory(marks)}. Give it a figure block, report one from draw() with S.mark('figure', x, y, w, h), or write the frame as [x, y, w, h]`);
      } else {
        const n = d.frame.block,
          ofBlock = marks.filter(m => m.kind === 'block'),
          b = ofBlock[n - 1];
        if (!b) throw new Error(`${where} { block: ${n} } — the scene (at its end) shows ${ofBlock.length} block(s): count from 1`);
        box = figs.find(m => within(m, b)) || b;
        object = (blocks[n - 1] || {}).object;
      }
      const ins = d.inset || (object && SCREENS[object]) || null;
      rect = ins ? [box.x + ins[0] * box.w, box.y + ins[1] * box.h, (ins[2] - ins[0]) * box.w, (ins[3] - ins[1]) * box.h] : [box.x, box.y, box.w, box.h];
    }
    const sol = solve(rect, d.rot);
    if (!(sol.s < 0.95))
      throw new Error(`${where}: the frame [${rect.map(v => Math.round(v)).join(', ')}] holds the picture at ${(sol.s * 100).toFixed(0)} % — a droste needs a frame smaller than the picture (under 95 % of its width or height) to have anything to nest`);
    got = { sol, rect };
    FRAMES.set(key, got);
    return got;
  }
  /** Fill a pooled buffer with the page colour (what the world hooks' canvas starts as). */
  function page(B) {
    B.save();
    B.fillStyle = metaOf().bg || '#fff';
    B.fillRect(0, 0, W, H);
    B.restore();
  }
  /** Global seconds T into the video: wrapped in a loop, held at the ends otherwise. */
  function wrapT(T) {
    const D = R.DURATION;
    if (metaOf().loop === 'on') return T - D * Math.floor(T / D);
    return T < 0 ? 0 : T > D ? D : T;
  }
  /**
   * When the inner picture starts to fade in, scene-local: `at` as written; without it, when the block that holds the frame
   * has landed (its start + its entrance, blocks.js) — a phone that pops in shows the video once it is there — and 0 for a
   * block that is present, a rect frame or a draw() figure. Cached per scene.
   */
  function arrivalAt(d, S) {
    if (ARRIVE.has(S.i)) return ARRIVE.get(S.i);
    let t0 = 0;
    if (d.at != null) t0 = d.level === 'video' ? R.timeAt(d.at) - R.SCENE_STARTS[S.i] : S.at(d.at);
    else if (!Array.isArray(d.frame) && R.blocks && typeof R.blocks.timing === 'function') {
      const blocks = blocksOf(S.def),
        spec = d.frame === 'figure' ? blocks.find(b => b && b.object) || blocks[0] : blocks[d.frame.block - 1];
      if (spec) {
        const { T, present } = R.blocks.timing(S, spec),
          def = (R.blocks.types || {})[spec.type] || {},
          len = typeof def.lands === 'function' ? def.lands(spec, false, 1) : 0.8;
        t0 = present ? 0 : T + len * (S.timeScale || 1);
      }
    }
    ARRIVE.set(S.i, t0);
    return t0;
  }
  /**
   * The inner picture's fade-in (1 when it is there from the first frame). Under a zoom too: a phone that pops in shows
   * an empty screen until it has landed, then the levels fade in (the outer level zooms from the first frame regardless).
   */
  function arrival(d, S, local) {
    const t0 = arrivalAt(d, S);
    if (!(t0 > 0)) return 1;
    const k = clamp01((local - t0) / FADE);
    return k * k * (3 - 2 * k);
  }

  /** The world hook: paint scene S's world and its levels (see PAINTING above). */
  function paint(ctx, S, local, draw, d) {
    const { sol } = frameOf(S.i, d),
      u = phase(d, S.i, S.T, local),
      a = arrival(d, S, local),
      list = levels(u, d.depth, sol, d.zoom !== 0, LV),
      qa = R.qa,
      mute = qa.mute,
      B = R.internals.buffer('droste:world', true);
    // the world at T, once: the bitmap the small levels are, and what the layout QA hears (where the author put it)
    page(B);
    draw(B);
    if (a > 0 && list.some(L => L.k >= 1)) {
      // the inner levels, for the layout QA: one figure over the frame's region (level 1, as authored)
      // (the picture contained in the frame rect; a turned one is marked by the rect around it)
      if (sol.th) qa.add({ kind: 'figure', scene: S.i, x: sol.rect[0], y: sol.rect[1], w: sol.rect[2], h: sol.rect[3], droste: 1 }, B);
      else {
        B.save();
        B.transform(sol.m[0], sol.m[1], sol.m[2], sol.m[3], sol.m[4], sol.m[5]);
        qa.add({ kind: 'figure', scene: S.i, x: 0, y: 0, w: W, h: H, droste: 1 }, B);
        B.restore();
      }
    }
    qa.mute = true;
    const z0 = ctx.__zoom;
    try {
      for (const L of list) {
        const inner = L.k >= 1,
          alpha = L.alpha * (inner ? a : 1);
        if (!(alpha > 0)) continue;
        ctx.save();
        ctx.globalAlpha = alpha;
        if (inner) {
          // inside the frame rect one level up (a turned level stays in its screen): M^(k − u) = M^(k − 1 − u) · M
          const c = power(sol, L.k - 1 - u, MX),
            r = sol.rect;
          ctx.transform(c[0], c[1], c[2], c[3], c[4], c[5]);
          ctx.beginPath();
          ctx.rect(r[0], r[1], r[2], r[3]);
          ctx.clip();
          const m = sol.m;
          ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
        } else {
          const m = power(sol, L.k - u, MX);
          ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
        }
        if (L.scale > 1 + 1e-9) {
          // magnified by the zoom: painted again as vectors, so it stays sharp (only levels at full alpha get here)
          ctx.__zoom = L.scale;
          draw(ctx);
        } else {
          let src = B;
          if (inner && d.lag) {
            const T = wrapT(S.T - L.k * d.lag),
              j = R.internals.sceneAt(T);
            src = R.internals.buffer('droste:lag', true);
            page(src);
            R.internals.renderWorld(src, j, T - R.SCENE_STARTS[j]);
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(src.canvas, 0, 0, W, H);
        }
        ctx.restore();
      }
    } finally {
      qa.mute = mute;
      if (z0 === undefined) delete ctx.__zoom;
      else ctx.__zoom = z0;
    }
  }

  // ══════════════════════════ the sound: a Shepard bed that rises with the zoom ═══
  /** The bed a droste asks for, as a modules/sound.js bed spec (scene-local for a scene's droste: the whole scene). */
  function bedOf(d) {
    const o = isObj(d.sound) ? d.sound : {};
    return {
      id: 'droste',
      synth: { type: 'shepard', partials: o.partials == null ? 9 : o.partials, base: o.base == null ? 30 : o.base, direction: d.zoom < 0 ? 'down' : 'up', octaves: Math.max(1, Math.round(Math.abs(d.zoom))) },
      gain: o.gain == null ? 0.5 : o.gain,
    };
  }
  const withBed = (sound, d) => Object.assign({}, isObj(sound) ? sound : {}, { beds: (isObj(sound) && Array.isArray(sound.beds) ? sound.beds : []).concat([bedOf(d)]) });
  /** The video as the sound module should plan it: a copy with every droste's bed added (the video itself when none asks). */
  function withBeds(video) {
    if (!video || typeof video !== 'object') return video;
    const scenes = Array.isArray(video.scenes) ? video.scenes : [];
    let out = video;
    if (isObj(video.droste) && video.droste.sound) out = Object.assign({}, video, { sound: withBed(video.sound, norm(video.droste, 'video')) });
    if (scenes.some(sc => sc && typeof sc === 'object' && isObj(sc.droste) && sc.droste.sound))
      out = Object.assign({}, out, {
        scenes: scenes.map(sc => (sc && typeof sc === 'object' && isObj(sc.droste) && sc.droste.sound ? Object.assign({}, sc, { sound: withBed(sc.sound, norm(sc.droste, 'scene')) }) : sc)),
      });
    return out;
  }
  /**
   * Let the sound module plan the droste beds: Reel.sound.plan sees the video with them. modules/sound.js loads after this
   * file (alphabetical order), so its Reel.sound is wrapped the moment it is assigned — every path that plans the sound
   * (the page's audio.js, the build's soundtrack signature, a unit test's Reel.audio.init) sees the same beds. Idempotent.
   */
  function wrap(S) {
    if (!S || typeof S.plan !== 'function' || S.plan.droste) return;
    const plan = S.plan;
    S.plan = (video, env) => plan(withBeds(video), env);
    S.plan.droste = true;
  }
  if (R.sound) wrap(R.sound);
  else {
    let held;
    Object.defineProperty(R, 'sound', {
      configurable: true,
      enumerable: true,
      get: () => held,
      set(v) {
        held = v;
        wrap(v);
      },
    });
  }

  // ══════════════════════════ the build's checks ════════════════════════════
  function check(spec, i, video, env) {
    const out = [],
      where = i == null ? 'droste' : `scene ${i + 1}: droste`;
    if (spec === false && i != null) return out;
    if (!isObj(spec))
      return [`${where}: an object { frame: 'figure' | { block: n } | [x, y, w, h], depth: 4, zoom: 'loop' | n, rot } — got ${JSON.stringify(spec)}${i != null ? " (false turns the video's droste off on this scene)" : ''}`];
    for (const k of Object.keys(spec))
      if (!KEYS.includes(k)) {
        const n = R.synth && R.synth.near ? R.synth.near(k, KEYS) : null;
        out.push(`${where}: no key '${k}' — ${n ? `did you mean '${n[0]}'? (` : ''}it takes ${KEYS.join(', ')}${n ? ')' : ''}`);
      }
    const f = spec.frame;
    if (f != null && f !== 'figure' && !(isObj(f) && Object.keys(f).length === 1 && Number.isInteger(f.block) && f.block >= 1) && !Array.isArray(f))
      out.push(`${where}.frame: 'figure', { block: n } (n from 1) or [x, y, w, h] in frame px — got ${JSON.stringify(f)}`);
    if (Array.isArray(f)) {
      if (!(f.length === 4 && f.every(num) && f[2] > 0 && f[3] > 0)) out.push(`${where}.frame: [x, y, w, h] — four numbers, w and h above 0 — got ${JSON.stringify(f)}`);
      else if (f[0] < 0 || f[1] < 0 || f[0] + f[2] > 1080 || f[1] + f[3] > 1920) // written in the 9:16 frame at every aspect (the aspect map carries it)
        out.push(`${where}.frame: [${f.join(', ')}] reaches outside the 1080×1920 frame — the picture nests inside itself: keep the frame within 0…1080 × 0…1920`);
      else if (!(Math.min(f[2] / W, f[3] / H) < 0.95))
        out.push(`${where}.frame: [${f.join(', ')}] holds the picture at ${((Math.min(f[2] / W, f[3] / H)) * 100).toFixed(0)} % — make it smaller than 95 % of the frame's width or height, or there is nothing to nest`);
    }
    if (isObj(f) && Number.isInteger(f.block) && i != null) {
      const sc = video.scenes[i],
        n = sc && typeof sc === 'object' ? blocksOf(sc).length : 0;
      if (f.block > n) out.push(`${where}.frame: { block: ${f.block} } — this scene has ${n} block${n === 1 ? '' : 's'}: count from 1`);
    }
    if (spec.inset != null && !(Array.isArray(spec.inset) && spec.inset.length === 4 && spec.inset.every(v => num(v) && v >= 0 && v <= 1) && spec.inset[2] > spec.inset[0] && spec.inset[3] > spec.inset[1]))
      out.push(`${where}.inset: [left, top, right, bottom] as shares 0…1 of the figure's box (right > left, bottom > top) — got ${JSON.stringify(spec.inset)}`);
    if (spec.inset != null && Array.isArray(f)) out.push(`${where}.inset: the frame is a rect already — leave inset out, or write the frame as 'figure' / { block: n }`);
    if (spec.depth != null && !(Number.isInteger(spec.depth) && spec.depth >= 0 && spec.depth <= MAX_DEPTH))
      out.push(`${where}.depth: a whole number of levels 0…${MAX_DEPTH} (each costs a resample of the frame; under a pixel they are not painted) — got ${JSON.stringify(spec.depth)}`);
    const z = spec.zoom;
    if (z != null && z !== 'loop' && !(num(z) && Math.abs(z) <= MAX_ZOOM))
      out.push(`${where}.zoom: 'loop' (one level over the span: an endless zoom) or a number of levels −${MAX_ZOOM}…${MAX_ZOOM} (negative flies out) — got ${JSON.stringify(z)}`);
    if (z === 'loop' && i != null && (video.scenes || []).length > 1)
      out.push(`${where}.zoom: 'loop' closes over the video, and this is one scene of ${(video.scenes || []).length} — put the droste next to \`scenes\` (droste: { …, zoom: 'loop' }), or write zoom: 1 for one level across this scene`);
    if (spec.rot != null && !(num(spec.rot) && Math.abs(spec.rot) < 180)) out.push(`${where}.rot: degrees each level turns, −180…180 — got ${JSON.stringify(spec.rot)}`);
    if (spec.lag != null && !(num(spec.lag) && spec.lag >= 0 && spec.lag <= 10)) out.push(`${where}.lag: seconds each level runs behind the one around it, 0…10 — got ${JSON.stringify(spec.lag)}`);
    const zooms = z === 'loop' || (num(z) && z !== 0);
    if (zooms && num(spec.lag) && spec.lag > 0)
      out.push(`${where}: lag shows each level at another time, so when the zoom turns one level into the next the picture jumps — use lag without a zoom, or the zoom without lag`);
    if (spec.at != null) {
      if (zooms) out.push(`${where}.at: a zoom runs from the first frame — its inner levels arrive when the block that holds the frame has landed; leave at out, or zoom: 0`);
      else
        try {
          if (i == null) env.timeAt(spec.at);
          else env.timeOf(i, spec.at);
        } catch (e) {
          out.push(`${where}.at: ${String(e.message).replace(/^scene \d+: /, '')}`);
        }
    }
    if (spec.spiral != null && spec.spiral !== false)
      out.push(
        `${where}.spiral: the Escher log-polar spiral is not built — a per-pixel conformal remap of every 1080×1920 frame is several times the frame budget on the CPU and would not close the loop exactly. Leave spiral out and write rot: <degrees per level> for a turning tunnel`,
      );
    const snd = spec.sound;
    if (snd != null && snd !== 'shepard') {
      if (!isObj(snd)) out.push(`${where}.sound: 'shepard' or { gain, partials, base } — got ${JSON.stringify(snd)}`);
      else
        for (const k of Object.keys(snd))
          if (!SOUND.includes(k)) out.push(`${where}.sound: no key '${k}' — it takes ${SOUND.join(', ')} (a Shepard bed: its direction and octaves follow the zoom)`);
    }
    if (isObj(snd)) {
      if (snd.gain != null && !(num(snd.gain) && snd.gain >= 0 && snd.gain <= 2)) out.push(`${where}.sound.gain: 0…2 (linear) — got ${JSON.stringify(snd.gain)}`);
      if (snd.partials != null && !(Number.isInteger(snd.partials) && snd.partials >= 2 && snd.partials <= 16)) out.push(`${where}.sound.partials: a whole number 2…16 — got ${JSON.stringify(snd.partials)}`);
      if (snd.base != null && !(num(snd.base) && snd.base >= 10 && snd.base <= 200)) out.push(`${where}.sound.base: Hz of the lowest voice, 10…200 — got ${JSON.stringify(snd.base)}`);
    }
    if (isObj(snd) && (snd.partials == null || Number.isInteger(snd.partials)) && (snd.base == null || num(snd.base))) {
      const P = snd.partials == null ? 9 : snd.partials,
        b = snd.base == null ? 30 : snd.base;
      if (b * Math.pow(2, P) >= 22000)
        out.push(`${where}.sound: the top voice reaches ${Math.round(b * Math.pow(2, P))} Hz (base ${b} · 2^${P}), past what a 44.1 kHz bounce can hold — lower base to ${Math.floor(21999 / Math.pow(2, P))} or fewer partials`);
    }
    if (zooms && snd && num(z) && Math.abs(z - Math.round(z)) > 1e-9)
      out.push(`${where}.sound: a Shepard bed rises a whole number of octaves over its span to close on itself, and zoom ${z} is not whole — write zoom: ${Math.max(1, Math.round(Math.abs(z))) * Math.sign(z)}, or leave sound out`);
    return out;
  }
  /** A camera on a droste scene: the droste owns the scene's world (its zoom is its camera move). */
  function cameraClash(video, i) {
    const sc = video.scenes[i] || {},
      out = [];
    if (sc.camera != null) out.push(`scene ${i + 1}: a droste paints this scene's world itself (its zoom is the camera move), so its camera would never run — remove camera here, or droste: false`);
    else if (video.camera != null)
      out.push(`scene ${i + 1}: a droste paints this scene's world itself, so the video's camera would not move it — put the camera on the scenes without a droste, or droste: false on this one`);
    const cam = isObj(sc.react) && 'camera' in sc.react ? sc.react.camera : isObj(video.react) ? video.react.camera : null; // a scene's part replaces the video's
    if (isObj(cam) && !(cam.amount === 0))
      out.push(`scene ${i + 1}: react.camera shakes the camera, and a droste paints this scene's world itself — turn it off here (react: { camera: { shake: 'bass', amount: 0 } }) or droste: false`);
    return out;
  }

  const def = R.extend({
    id: 'droste',
    order: 19,
    about:
      "the video that contains itself — `droste: { frame: 'figure' | { block: n } | [x, y, w, h], depth, zoom: 'loop' | n, rot, lag, sound: 'shepard' }` on a scene or the video draws the world at T into its own frame, recursively, outermost first from one buffer; zoom 'loop' flies one level in over the video (magnified s^(−t/D) about the frame's fixed point), so a //@loop on video's last frame runs into its first, and the Shepard bed rises with it",
    keys: { scene: ['droste'], video: ['droste'] },
    boot(env) {
      FRAMES.clear();
      ARRIVE.clear();
      SPECS.length = 0;
      for (let i = 0; i < env.SCENES; i++) SPECS.push(specOf(env.video, i));
      ready = true;
      const moving = SPECS.map((d, i) => (d && d.zoom ? i + 1 : 0)).filter(Boolean);
      if (moving.length && root.console)
        root.console.warn(
          `droste: the zoom of scene${moving.length > 1 ? 's' : ''} ${moving.join(', ')} moves every pixel on every frame — the encoder pays for the whole picture (the cost estimate measures it), and each frame paints the world twice plus one resample per level`,
        );
    },
    /**
     * record.py's scene cache: a lagged level shows the video at an earlier time, which may be another scene (the one
     * before; in a loop, the last) — such a scene depends on every scene's definition. '' otherwise: a video-level
     * droste is in the fingerprint already (keys.video), and a scene's own is part of the scene.
     */
    fingerprint(i) {
      const v = R._video,
        d = v ? specOf(v, i) : null;
      if (!active(d) || !(d.lag > 0) || d.zoom) return '';
      const ser = x => JSON.stringify(x === undefined ? null : x, (k, val) => (typeof val === 'function' ? 'fn:' + val.toString() : val));
      return `|droste-lag:${ser(v.scenes)}`;
    },
    world(ctx, S, local, draw) {
      const d = ready ? SPECS[S.i] : null;
      if (!active(d)) return false; // no droste here: the camera, or the engine, paints the scene as before
      if (!d.zoom && arrival(d, S, local) <= 0) return false; // before it arrives: the world alone, as without a droste (a zoom moves from the first frame)
      paint(ctx, S, local, draw, d);
    },
    validate(video, env) {
      const out = [],
        scenes = Array.isArray(video && video.scenes) ? video.scenes : [];
      if (video && video.droste != null) {
        if (video.droste === false) out.push("droste: false turns a video's droste off on a scene — at video level leave droste out");
        else out.push(...check(video.droste, null, video, env));
      }
      scenes.forEach((sc, i) => {
        if (sc && typeof sc === 'object' && sc.droste != null) out.push(...check(sc.droste, i, video, env));
      });
      const st = env && env.style && env.style.id;
      scenes.forEach((sc, i) => {
        const d = specOf(video, i);
        if (!active(d)) return;
        out.push(...cameraClash(video, i));
        const s = sc && typeof sc === 'object' ? sc : {},
          n = blocksOf(s).length,
          where = `scene ${i + 1}: droste.frame${d.level === 'video' ? " (the video's droste)" : ''}`;
        if (d.frame === 'figure' && !n && typeof s.draw !== 'function')
          out.push(`${where} 'figure' — this scene has no block and no draw() to show one: give it a figure block, or write the frame as [x, y, w, h]${d.level === 'video' ? ', or droste: false on this scene' : ''}`);
        if (isObj(d.frame) && Number.isInteger(d.frame.block) && d.level === 'video' && d.frame.block > n)
          out.push(`${where}: { block: ${d.frame.block} } — this scene has ${n} block${n === 1 ? '' : 's'}: count from 1, or droste: false on this scene`);
      });
      if (st && THREE_D[st] && scenes.some((sc, i) => active(specOf(video, i))))
        out.push(`droste: //@style ${st} is a 3D stage (seconds a frame on the CPU), and a droste paints the world again for every magnified level — use a 2D style for the droste`);
      return out;
    },
  });
  const api = { solve, power, levels, phase, covers, norm, specOf, withBeds, bedOf, SCREENS };
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.droste = def;
})(typeof window !== 'undefined' ? window : globalThis);
