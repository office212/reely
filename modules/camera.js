/* modules/camera.js — the virtual camera above every 2D scene: named moves, keyframes aimed by meaning, shake, parallax.
 *
 * A scene (or the video, with global times) says how the camera moves; the camera moves the WORLD — the background at
 * `bgParallax` (default 0.35, scaled just enough that its edge never shows), the content (actor, blocks, draw(), world
 * tracks) fully — while the title, the captions and HUD decoration stay where they are.
 *
 *   camera: 'push-in'                                         a named move across the scene (table: Reel.camera.MOVES)
 *   camera: { move: 'drift', amount: 0.08, ease: 'ioSine', from: '@start', to: '@end', dir: 'left', origin: 'figure',
 *             shake: [['@boom', 0.8, 0.5]], bgParallax: 0.35, seed: 2, blur: 0.5 }
 *   camera: [['@start', { zoom: 1 }], ['@word', { zoom: 1.6, look: 'figure' }, 'ioCubic'], ['@end', { zoom: 1.5 }]]
 *   camera: { keys: [ …as above… ], shake: [[…]] }            keyframes and a shake
 *   camera: 'continue'  ·  { move: 'continue', shake: […] }   the previous scene's move runs on through this scene
 *   video level: camera: …the same, with GLOBAL times (12.5, '3:@word', '@end')  — a scene's own camera wins in its scene;
 *                video-level shakes add to every scene (a shake is an event, not a framing)
 *
 * Keys: x, y — the world point the camera centres (default the frame centre 540, 960); zoom — 1 is the authored framing
 * (0.5…4); rot — degrees the picture turns, clockwise; look — aim at a target; frame + fill — aim and choose the zoom so the
 * target's box fills `fill` (default 0.7) of the frame's shorter side. A target is 'figure' (any mark kind: all marks of
 * that kind), a label's text ('tiny molecules'), { kind: 'figure', n: 2 }, { block: 1 } (the first block, or its type),
 * { text: '…' } or [x, y]. Targets are read from the scene's own layout report at its settled end, before any camera
 * (Reel.marks — rendered once per scene). The ease on a key shapes the segment INTO it; missing properties hold.
 * `crop: true` on a key (or on the camera object) says the camera crops on purpose: the layout QA lets a FIGURE leave the
 * frame there (in the moves into and out of a crop key too); a label never. In a style whose sheet has a border (woodcut,
 * halftone, blueprint, stainedglass) a scene whose camera moves the world has the world clipped to the inside of the
 * border. Live shadows and blur filters (Reel.shadow, Reel.setBlur) read ctx.__zoom, which the camera sets while it
 * paints the world, so a glow keeps its size in the world under a zoom.
 * A fast move (a whip, a shake) smears like film: `blur` is the shutter (0.5 of a 1/24 s frame; false: none); a slow
 * move stays sharp. A snapping style (pixel) never smears.
 *
 * The camera is a pure function of time. Reel.camera.at(T, i?) → { x, y, zoom, rot, sx, sy, sr, shake, hx, hy, hz } (global T; scene i,
 * default the scene that owns T — mid-transition each scene renders with ITS camera); S.cam inside draw(). Modules add
 * energy with Reel.camera.modify(id, (state, T, S) => state); tracks and other layers place themselves at a depth with
 * Reel.camera.matrix(S, depth) / Reel.camera.layer(ctx, S, depth) (1 = content, bgParallax = background, 0 = screen).
 * Reel.camera.describe(T) says in words what the camera does to the world at T ('' at the authored framing): `reely check`
 * adds it to a finding the camera causes — a label carried into a margin, out of the frame, under the title or captions.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const W = R.W,
    H = R.H,
    CX = W / 2,
    CY = H / 2,
    DEG = Math.PI / 180,
    ZMIN = 0.5,
    ZMAX = 4,
    FILL = 0.7, // frame: share of the frame's shorter side the target fills
    PARALLAX = 0.35, // the background's share of the camera's travel (zoom: z ** p)
    SHAKE_PX = 42, // displacement of a strength-1 shake at its peak, px
    SHAKE_DEG = 1.1, // …and its roll, degrees
    BLUR = 0.5, // motion blur: the shutter, as a share of a 1/24 s frame (a 180° shutter)
    BLUR_PX = 4, // a frame moving less than this in one shutter is left sharp: only whips and shakes smear
    BLUR_TAPS = 12, // copies per pass of the smear: up to 144 in all, one per device px of travel
    { clamp, prog } = R,
    quote = v => JSON.stringify(v),
    num = v => typeof v === 'number' && isFinite(v);

  // ── the vocabulary ───────────────────────────────────────────────────────
  // The realistic catalog's names (one language for both render modes) plus whip and settle. `amount` is the zoom change
  // for push-in / pull-out / settle, and a share of the frame WIDTH for the moves that travel. `span`: seconds from
  // `from` for the moves that are gestures, not states (`to` overrides). Defaults were tuned by eye on 1080×1920 frames:
  // a 2D push-in of 6–10 % across a scene reads as direction; 30 % reads as a zoom effect.
  const MOVES = {
    'push-in': { amount: 0.08, ease: 'ioSine', about: 'slowly closer: the zoom grows by `amount` about `origin` (default: the middle of the stage)' },
    'pull-out': { amount: 0.1, ease: 'ioSine', about: 'starts `amount` closer and opens out to the authored framing' },
    drift: {
      amount: 0.06,
      ease: 'ioSine',
      dir: 'right',
      about: 'a sideways glide of `amount` × the frame width, centred on the authored framing (`dir`: left right up down)',
    },
    orbit: {
      amount: 0.05,
      ease: 'ioSine',
      dir: 'right',
      about: 'a slow arc: an `amount` × width glide on a shallow curve, a roll of 2° and a slight swell (`dir`: left right)',
    },
    rise: { amount: 0.05, ease: 'ioSine', about: 'crane up: the world sinks by `amount` × width, centred on the authored framing' },
    descend: { amount: 0.05, ease: 'ioSine', about: 'crane down: the world rises by `amount` × width, centred on the authored framing' },
    'tilt-up': {
      amount: 0.1,
      ease: 'ioCubic',
      span: 2.4,
      about: 'from the ground up to the subject: starts `amount` × width low and lands on the authored framing in 2.4 s',
    },
    static: { amount: 0, ease: 'linear', about: 'locked off — a decision, not an absence; carries a `shake`' },
    handheld: {
      amount: 0.008,
      ease: 'linear',
      about: 'a breathing handheld frame: a seeded low-frequency sway of `amount` × width and a fraction of a degree (`seed` varies it)',
    },
    whip: {
      amount: 0.5,
      ease: 'outQuint',
      span: 0.55,
      dir: 'right',
      about: 'a fast pan that lands: the world arrives from `dir`, `amount` × width away, in 0.55 s — cut into it',
    },
    settle: {
      amount: 0.08,
      ease: 'spring',
      span: 1.6,
      about: 'overshoot and come to rest: the camera lands `amount` closer, dips past the framing once (at ≈ 0.5 s) and settles in 1.6 s',
    },
  };
  const SHORT = new Set(['tilt-up', 'whip', 'settle']); // gestures: they land, so there is nothing to 'continue'
  const DIRS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] },
    DIR_MOVES = { drift: ['left', 'right', 'up', 'down'], whip: ['left', 'right', 'up', 'down'], orbit: ['left', 'right'] };
  const OBJECT_KEYS = ['move', 'amount', 'ease', 'from', 'to', 'origin', 'dir', 'shake', 'keys', 'bgParallax', 'seed', 'blur', 'crop', 'pulse'],
    // focus: the lens's focus at this key (a rack focus) — read by modules/multiplane.js, which checks the target; the camera
    // itself does not move for it
    KEY_PROPS = ['x', 'y', 'zoom', 'rot', 'look', 'frame', 'fill', 'crop', 'focus'];
  // what a target can name without a picture to look at: the kinds every scene may report (S.mark may add others)
  const KINDS = ['figure', 'text', 'block', 'actor'];

  /*
   * What each style's decorate() draws, read off the 18 styles (2026-12): 'hud' is furniture of the frame or the lens and
   * stays put; 'world' is part of the place and moves with the content. `bitmap`: the style bakes its pictures (sprites,
   * a pixel plate) at 1×, so a zoom past 2× shows it. `snap`: the art pixel, in frame px. `frame`: the background is a
   * sheet with a border of its own (`sheet` says what) that many px deep — the border stays on the lens and only the
   * picture inside it moves. A style module may say the same itself — style.camera = { decorate, bgParallax, snap,
   * bitmap, frame } or style.decorateInWorld — and wins over this table.
   */
  const STYLES = {
    blueprint: {
      decorate: 'hud',
      frame: 56,
      why: 'registration crosses at three frame corners, a set-square mark on the left ruler',
      sheet: 'the ruled border and its ticks',
    },
    chalkboard: { decorate: 'world', why: 'chalk doodles drawn on the board' },
    dotmatrix: { decorate: 'hud', why: 'corner brackets and a scale with its reading on the left edge: the display bezel' },
    flat: { decorate: 'world', why: 'confetti floating in the margins of the place' },
    glass: { decorate: 'world', bitmap: true, why: 'glass bubbles drifting up the margins' },
    glossy: { decorate: 'world', bitmap: true, why: 'glints sparkling beside the scene' },
    halftone: { decorate: 'hud', frame: 29, why: 'comic speed lines centred on the frame (sparks in its margins)', sheet: 'the panel border' },
    isometric: { decorate: 'world', why: 'little blocks bobbing in the margins of the diorama' },
    lineart: { decorate: 'world', why: 'pen doodles in the margins: a plus, a ring, a squiggle' },
    neon: { decorate: 'hud', why: 'two light trails circling the frame edge' },
    noir: { decorate: 'hud', why: 'rain streaks and fog glows over the whole frame: weather on the lens' },
    origami: { decorate: 'world', why: 'paper birds crossing the sky' },
    papercut: { decorate: 'world', bitmap: true, why: 'paper scraps tumbling down the margins' },
    pixel: { decorate: 'world', bitmap: true, snap: 12, why: 'plus-shaped sparkles in the margins' },
    realistic: { decorate: 'hud', bgParallax: 1, why: 'dark grades behind the title and the captions' },
    retro: { decorate: 'world', why: 'an atom emblem printed in a margin' },
    riso: { decorate: 'world', why: 'loose one-ink marks in the margins, printed off register' },
    space: { decorate: 'hud', why: 'a dark grade behind the title and a gold rule under it' },
    stainedglass: { decorate: 'world', frame: 16, why: 'dust motes drifting in the light', sheet: 'the lead border of the window' },
    swiss: { decorate: 'hud', why: 'crop marks in the corners, the head rule and the folio (this scene of the video, a row of squares) in the top margin' },
    thermal: { decorate: 'hud', why: 'the tear bar\'s teeth along the top and a printed cut line at the foot: the printer\'s mouth' },
    three3d: { decorate: 'hud', why: 'dark grades behind the title and the captions' },
    watercolor: { decorate: 'world', bitmap: true, why: 'paint splatters on the paper' },
    woodcut: { decorate: 'world', frame: 48, why: 'birds crossing the sky', sheet: 'the paper margin and the ruled edge of the print' },
  };

  // ── small maths ─────────────────────────────────────────────────────────
  const EASES = () => Object.keys(R.ease).filter(n => n !== 'spring'); // ease.spring is a factory, not a curve
  const easeFn = name => (typeof name === 'function' ? name : R.ease[name] && name !== 'spring' ? R.ease[name] : R.ease.ioSine);
  /** A settle: a damped spring 0 → 1 — a heavy operator's, not a UI spring: one overshoot (≈ 20 %) near a third of `span`, still by its end. */
  function settleK(t, span) {
    if (t <= 0) return 0;
    const zeta = 0.45,
      w0 = 5.3 / (zeta * Math.max(0.2, span)), // e^(−ζω₀·span) ≈ 0.005
      wd = w0 * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
  }
  /** Seeded band-limited wave: the sum of three sines of seeded frequency (within `band`, Hz) and phase, peak ≤ 1. */
  function waves(seed, band, phased, period) {
    const r = R.rng(seed),
      out = [];
    let sum = 0;
    for (let k = 0; k < 3; k++) {
      const w = [1, 0.55, 0.3][k];
      let f = band[0] + (band[1] - band[0]) * ((k + r()) / 3);
      if (period) f = Math.max(1, Math.round(f * period)) / period; // a loop: whole cycles over the video, so the wave closes
      out.push(w, 2 * Math.PI * f, phased ? r() * 2 * Math.PI : 0);
      sum += w;
    }
    for (let k = 0; k < out.length; k += 3) out[k] /= sum;
    return out;
  }
  const wave = (wv, t) => wv[0] * Math.sin(wv[1] * t + wv[2]) + wv[3] * Math.sin(wv[4] * t + wv[5]) + wv[6] * Math.sin(wv[7] * t + wv[8]);

  /** A fresh state: the authored framing. */
  // hx, hy, hz: the hand on the content alone (a world offset and a zoom factor at depth 1 and nearer) — the background and
  // the far layers hold still under it, so a sway or a punch-in does not move every pixel of a patterned ground (a
  // halftone screen, paper grain) and the encoder does not pay for a whole new frame (modules/tension.js's peak)
  // (set by a modifier only; a state without them has no hand)
  const identity = () => ({ x: CX, y: CY, zoom: 1, rot: 0, sx: 0, sy: 0, sr: 0, shake: 0 });
  const copy = (o, s) => {
    o.x = s.x;
    o.y = s.y;
    o.zoom = s.zoom;
    o.rot = s.rot;
    o.sx = s.sx;
    o.sy = s.sy;
    o.sr = s.sr;
    o.shake = s.shake;
    if (s.hx !== undefined || s.hz !== undefined || o.hx !== undefined) {
      o.hx = s.hx || 0;
      o.hy = s.hy || 0;
      o.hz = s.hz || 1;
    }
    if (s.jump !== undefined) o.jump = s.jump; // which piece of a cut-up shot (modules/edit.js): the smear stops at a cut
    return o;
  };
  /**
   * The layer matrix [a, b, c, d, e, f] (frame coordinates) of a camera state for a layer at `depth` (1 = the content,
   * 0 = the screen): q = C + shake + z^depth · R(rot) · (p − X_depth), X_depth = C + depth · (X − C). A roll and a shake turn
   * and move every layer alike (they are the camera's own); travel and zoom scale with depth (parallax).
   */
  function matrix(st, depth, out, k, centre) {
    const hand = depth >= 1 && !centre, // the content's own hand (hx, hy, hz): the content and what is nearer, never the ground
      z = Math.pow(st.zoom * (hand && st.hz ? st.hz : 1), depth) * (k || 1),
      th = (st.rot + st.sr) * DEG,
      co = Math.cos(th) * z,
      si = Math.sin(th) * z,
      X = centre ? centre[0] : CX + depth * (st.x + (hand ? st.hx || 0 : 0) - CX),
      Y = centre ? centre[1] : CY + depth * (st.y + (hand ? st.hy || 0 : 0) - CY);
    out[0] = co;
    out[1] = si;
    out[2] = -si;
    out[3] = co;
    out[4] = CX + st.sx - (co * X - si * Y);
    out[5] = CY + st.sy - (si * X + co * Y);
    return out;
  }
  /**
   * The background's own centre for a state (its point at the frame centre), kept inside the middle half of the frame so
   * that the cover below stays bounded wherever the camera looks.
   */
  function bgCentre(st, p, out) {
    out[0] = clamp(CX + p * (st.x - CX), W * 0.25, W * 0.75);
    out[1] = clamp(CY + p * (st.y - CY), H * 0.25, H * 0.75);
    return out;
  }
  /**
   * How much the background (a W×H picture) must be scaled beyond z^p, about its centre A, so that the frame is covered
   * for this state: every frame corner, mapped back into the picture, lands inside it. `slackPx` / `slackDeg` widen the
   * state by a bound (a shake still to come). With an `inset` m (a style whose sheet has a border of its own) the
   * rectangle m px inside the frame must be covered by the rectangle m px inside the picture. ≥ 1.
   */
  function coverOf(st, p, A, slackPx, slackDeg, inset) {
    const z = Math.pow(st.zoom, p),
      sp = slackPx || 0,
      sd = slackDeg || 0,
      m = inset || 0;
    let need = 1;
    // the need is linear in the shift and grows with the angle away from upright: the extremes of the slack box decide it
    for (let a = sd ? -1 : 0; a <= (sd ? 1 : 0); a += 2) {
      const th = (st.rot + st.sr + a * sd) * DEG,
        co = Math.cos(th),
        si = Math.sin(th);
      // corner c: 0 top left, 1 top right, 2 bottom left, 3 bottom right
      for (let c = 0; c < 4; c++)
        for (let ex = sp ? -1 : 0; ex <= (sp ? 1 : 0); ex += 2)
          for (let ey = sp ? -1 : 0; ey <= (sp ? 1 : 0); ey += 2) {
            const vx = (c & 1 ? W - m : m) - CX - st.sx - ex * sp,
              vy = (c & 2 ? H - m : m) - CY - st.sy - ey * sp,
              dx = (co * vx + si * vy) / z, // R⁻¹ · v / z: where the corner falls in the picture, from its centre A
              dy = (-si * vx + co * vy) / z;
            if (dx > 0) need = Math.max(need, dx / (W - m - A[0]));
            else if (dx < 0) need = Math.max(need, -dx / (A[0] - m));
            if (dy > 0) need = Math.max(need, dy / (H - m - A[1]));
            else if (dy < 0) need = Math.max(need, -dy / (A[1] - m));
          }
    }
    return need;
  }

  // ── reading a spec (shared by validate and the player) ──────────────────
  /**
   * The shape of one camera spec, without resolving times or targets: { kind: 'move' | 'keys' | 'continue' | 'none',
   * move, opts, keys, shake } and problems (one line each). `where` names it in messages ('scene 3: camera').
   */
  function parse(spec, where, level) {
    const problems = [],
      out = { kind: 'none', move: null, opts: {}, keys: null, shake: [] },
      bad = msg => problems.push(`${where}${msg}`);
    if (spec == null) return { spec: out, problems };
    if (typeof spec === 'string') spec = spec.trim() === 'continue' ? { move: 'continue' } : { move: spec };
    else if (Array.isArray(spec)) spec = { keys: spec };
    else if (typeof spec !== 'object') {
      bad(`: must be a move name such as 'push-in', keyframes [[time, { zoom, look, … }, ease], …] or { move, amount, … } — got ${quote(spec)}`);
      return { spec: out, problems };
    }
    for (const k of Object.keys(spec))
      if (!OBJECT_KEYS.includes(k)) bad(`: unknown key '${k}'${near(k, OBJECT_KEYS)} — a camera takes ${OBJECT_KEYS.join(', ')}`);
    if (spec.move != null && spec.keys != null)
      bad(
        `: give either a move or keys, not both (move ${quote(spec.move)} and keys) — keyframes say where the camera is; a move is a ready-made set of them`,
      );
    if (spec.move === 'continue') {
      out.kind = 'continue';
      if (level === 'video')
        bad(
          `: 'continue' carries a scene's move into the next scene — the video-level camera runs through every scene already: give it a move or keys`,
        );
      const extra = Object.keys(spec).filter(k => k !== 'move' && k !== 'shake');
      if (extra.length)
        bad(
          `: 'continue' runs the previous scene's move on as it is — ${extra.join(', ')} cannot change it here (only a shake of its own may be added): set them on the scene the move starts in`,
        );
    } else if (spec.move != null) {
      if (typeof spec.move !== 'string' || !MOVES[spec.move])
        bad(`: unknown move ${quote(spec.move)}${near(spec.move, Object.keys(MOVES))} — use one of ${Object.keys(MOVES).join(', ')}, or 'continue'`);
      else {
        out.kind = 'move';
        out.move = spec.move;
      }
    } else if (spec.keys != null) {
      out.kind = 'keys';
      if (!Array.isArray(spec.keys) || !spec.keys.length)
        bad(`: keyframes are a list of [time, { x, y, zoom, rot, look, frame, fill }, ease] rows — got ${quote(spec.keys)}`);
      else out.keys = spec.keys;
    }
    const o = out.opts;
    if (spec.amount != null) {
      if (!num(spec.amount)) bad(`.amount: must be a number — got ${quote(spec.amount)}`);
      else if (out.move) {
        const a = spec.amount,
          zoomy = out.move === 'push-in' || out.move === 'pull-out' || out.move === 'settle';
        if (zoomy && (1 + a > ZMAX || 1 + a < ZMIN))
          bad(
            `.amount: ${out.move} by ${a} would put the zoom at ${+(1 + a).toFixed(3)} — the camera zooms ${ZMIN}…${ZMAX} (an amount of 0.06–0.12 reads as a camera; 0.3 already reads as an effect)`,
          );
        else if (!zoomy && Math.abs(a) > 1)
          bad(
            `.amount: ${a} × the frame width is more than the frame — ${out.move} travels a share of the width (default ${MOVES[out.move].amount})`,
          );
        else o.amount = a;
      } else bad(`.amount: belongs to a named move (move: 'push-in', …) — keyframes say their own zoom and position`);
    }
    if (spec.ease != null) {
      if (typeof spec.ease !== 'string' || !R.ease[spec.ease] || spec.ease === 'spring')
        bad(`.ease: unknown ease ${quote(spec.ease)}${near(String(spec.ease), EASES())} — use one of ${EASES().join(' ')}`);
      else if (!out.move)
        bad(`.ease: belongs to a named move — on keyframes the ease is the third cell of the row it eases into: ['@word', { zoom: 1.4 }, 'ioCubic']`);
      else if (out.move === 'settle') bad(`.ease: settle is a spring of its own — leave ease out (amount and to shape it)`);
      else o.ease = spec.ease;
    }
    for (const k of ['from', 'to'])
      if (spec[k] != null) {
        if (typeof spec[k] !== 'string' && !num(spec[k])) bad(`.${k}: must be seconds or an anchor such as '@word' — got ${quote(spec[k])}`);
        else if (!out.move) bad(`.${k}: belongs to a named move — keyframes carry their own times`);
        else o[k] = spec[k];
      }
    if (spec.origin != null) {
      if (!out.move) bad(`.origin: belongs to a named move — keyframes aim with look / frame`);
      else {
        const e = targetProblem(spec.origin);
        if (e) bad(`.origin: ${e}`);
        else o.origin = spec.origin;
      }
    }
    if (spec.dir != null) {
      const ok = out.move && DIR_MOVES[out.move];
      if (!ok) bad(`.dir: only ${Object.keys(DIR_MOVES).join(', ')} take a direction${out.move ? ` — ${out.move} has its own` : ''}`);
      else if (!ok.includes(spec.dir)) bad(`.dir: ${out.move} goes ${ok.join(', ')} — got ${quote(spec.dir)}`);
      else o.dir = spec.dir;
    }
    if (spec.bgParallax != null) {
      if (!num(spec.bgParallax) || spec.bgParallax < 0 || spec.bgParallax > 1)
        bad(`.bgParallax: the background's share of the camera's travel, 0 (fixed) … 1 (moves with the content) — got ${quote(spec.bgParallax)}`);
      else o.bgParallax = spec.bgParallax;
    }
    if (spec.seed != null) {
      if (!num(spec.seed)) bad(`.seed: a number that varies the handheld sway and the shakes — got ${quote(spec.seed)}`);
      else o.seed = spec.seed;
    }
    if (spec.blur != null) {
      if (typeof spec.blur === 'boolean') o.blur = spec.blur ? BLUR : 0;
      else if (!num(spec.blur) || spec.blur < 0 || spec.blur > 1)
        bad(`.blur: the motion blur's shutter — true, false, or 0 (none) … 1 (a whole 1/24 s frame; default ${BLUR}) — got ${quote(spec.blur)}`);
      else o.blur = spec.blur;
    }
    if (spec.crop != null) {
      if (typeof spec.crop !== 'boolean')
        bad(`.crop: true says the camera crops the figures on purpose (the layout QA then lets them leave the frame) — got ${quote(spec.crop)}`);
      else if (out.kind === 'move' || out.kind === 'keys') o.crop = spec.crop;
      else if (out.kind === 'none') bad(`.crop: belongs to a camera that moves — give it a move or keys (a shake alone never crops)`);
    }
    if (spec.pulse != null) {
      // a zoom punch on the beat: only ever closer (a zoom out would uncover the background's edge between beats)
      const M = R.motion,
        e = M ? M.pulseProblem(spec.pulse, 0.3) : 'needs modules/motion.js, which is not in this build',
        a = num(spec.pulse) ? spec.pulse : spec.pulse && spec.pulse.amount;
      if (e) bad(`.pulse: ${e}`);
      else if (a != null && !(a > 0)) bad(`.pulse: the camera punches in on the beat — the amount must be above 0 (0.02–0.05 reads as a pulse) — got ${quote(a)}`);
      else if (out.kind === 'continue') bad(`.pulse: belongs to the scene the move starts in — 'continue' runs that camera on as it is`);
      else o.pulse = spec.pulse;
    }
    if (spec.shake != null) {
      if (!Array.isArray(spec.shake) || !spec.shake.every(Array.isArray))
        bad(`.shake: a list of [time, strength 0…1, seconds] rows, e.g. shake: [['@boom', 0.8, 0.5]] — got ${quote(spec.shake)}`);
      else
        spec.shake.forEach((row, n) => {
          const [t, s, d] = row,
            at = `.shake[${n}]`;
          if (row.length < 2 || row.length > 3) return bad(`${at}: [time, strength 0…1, seconds] — got ${quote(row)}`);
          if (typeof t !== 'string' && !num(t)) return bad(`${at}: the first cell is when it hits (seconds or '@word') — got ${quote(t)}`);
          if (!num(s) || s <= 0 || s > 1) return bad(`${at}: strength must be above 0 and at most 1 (0.3 a nudge, 0.8 a blast) — got ${quote(s)}`);
          if (d != null && (!num(d) || d < 0.05 || d > 10))
            return bad(`${at}: seconds must be 0.05–10 (how long it takes to die away) — got ${quote(d)}`);
          out.shake.push([t, s, d == null ? 0.5 : d]);
        });
    }
    if (out.keys)
      out.keys.forEach((row, n) => {
        const at = `[${n}]`,
          p = Array.isArray(row) ? row[1] : null;
        if (!Array.isArray(row) || row.length < 2 || row.length > 3 || !p || typeof p !== 'object' || Array.isArray(p))
          return bad(`${at}: a key is [time, { x, y, zoom, rot, look, frame, fill }, ease] — got ${quote(row)}`);
        if (typeof row[0] !== 'string' && !num(row[0])) bad(`${at}: the first cell is the key's time (seconds or '@word') — got ${quote(row[0])}`);
        if (row[2] != null && (typeof row[2] !== 'string' || !R.ease[row[2]] || row[2] === 'spring'))
          bad(`${at}: unknown ease ${quote(row[2])}${near(String(row[2]), EASES())} — use one of ${EASES().join(' ')}`);
        for (const k of Object.keys(p))
          if (!KEY_PROPS.includes(k)) bad(`${at}: unknown key property '${k}'${near(k, KEY_PROPS)} — a key takes ${KEY_PROPS.join(', ')}`);
        for (const k of ['x', 'y', 'rot']) if (p[k] != null && !num(p[k])) bad(`${at}.${k}: must be a number — got ${quote(p[k])}`);
        if (p.focus != null && !(num(p.focus) ? p.focus >= 0 && p.focus <= 3 : typeof p.focus === 'string' && p.focus.trim()))
          bad(`${at}.focus: the depth the lens focuses on — a number 0 (infinity) … 1 (the content) … 3 (close), 'figure', or a plane's id — got ${quote(p.focus)}`);
        if (p.crop != null && typeof p.crop !== 'boolean')
          bad(`${at}.crop: true says this key crops the figures on purpose (the moves into and out of it too) — got ${quote(p.crop)}`);
        if (p.zoom != null && (!num(p.zoom) || p.zoom < ZMIN || p.zoom > ZMAX))
          bad(`${at}.zoom: must be ${ZMIN}…${ZMAX} (1 is the authored framing) — got ${quote(p.zoom)}`);
        if (p.look != null && p.frame != null) bad(`${at}: look and frame both aim — keep one (frame also chooses the zoom)`);
        if ((p.look != null || p.frame != null) && (p.x != null || p.y != null))
          bad(`${at}: ${p.look != null ? 'look' : 'frame'} aims the camera, so x / y would be overwritten — keep one`);
        if (p.frame != null && p.zoom != null)
          bad(`${at}: frame chooses the zoom from fill — leave zoom out (or use look to aim without changing it)`);
        if (p.fill != null && (p.frame == null || !num(p.fill) || p.fill <= 0 || p.fill > 1))
          bad(
            `${at}.fill: ${p.frame == null ? 'belongs to frame (frame: target, fill: 0.7)' : `the share of the frame's shorter side the target fills, above 0 and at most 1 — got ${quote(p.fill)}`}`,
          );
        for (const k of ['look', 'frame']) {
          const e = p[k] != null && targetProblem(p[k]);
          if (e) bad(`${at}.${k}: ${e}`);
        }
        if (Array.isArray(p.frame))
          bad(
            `${at}.frame: a point has no size to fill the frame with — frame a mark ('figure', a label, { block: 1 }) or use look: [x, y] with a zoom`,
          );
      });
    return { spec: out, problems };
  }
  /** What is wrong with a target's shape (not whether the scene has it), or ''. */
  function targetProblem(t) {
    if (typeof t === 'string') return t.trim() ? '' : `an empty target — name a mark kind ('figure'), a label's text, { block: 1 } or [x, y]`;
    if (Array.isArray(t)) return t.length === 2 && num(t[0]) && num(t[1]) ? '' : `a point is [x, y] in frame pixels — got ${quote(t)}`;
    if (t && typeof t === 'object') {
      const ks = Object.keys(t),
        okKeys = ['kind', 'n', 'block', 'text'];
      const odd = ks.filter(k => !okKeys.includes(k));
      if (odd.length) return `unknown target key ${quote(odd[0])} — a target object is { kind, n }, { block: n } or { text }`;
      if (t.block != null && !(typeof t.block === 'string' || (Number.isInteger(t.block) && t.block >= 1)))
        return t.block === 0
          ? `blocks count from 1 here, like '@word#2': { block: 1 } is the first`
          : `{ block } is the block's number (from 1) or its type — got ${quote(t.block)}`;
      if (t.n != null && !(Number.isInteger(t.n) && t.n >= 1))
        return `n counts from 1 ({ kind: 'figure', n: 2 } is the second figure) — got ${quote(t.n)}`;
      if (t.kind == null && t.block == null && t.text == null) return `a target object needs kind, block or text — e.g. { kind: 'figure', n: 2 }`;
      return '';
    }
    return `a target is a mark kind ('figure'), a label's text, { kind, n }, { block: n } or [x, y] — got ${quote(t)}`;
  }
  /** ' — did you mean …?' for a near miss, or ''. */
  function near(word, list) {
    const w = String(word)
      .toLowerCase()
      .replace(/[_\s]+/g, '-');
    let best = null,
      bd = 3;
    for (const c of list) {
      const d = lev(w, c.toLowerCase());
      if (d < bd) ((bd = d), (best = c));
    }
    return best && bd <= Math.max(1, Math.floor(best.length / 3)) ? ` (did you mean ${quote(best)}?)` : '';
  }
  function lev(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let x = 1; x <= a.length; x++) {
      const next = [x];
      for (let y = 1; y <= b.length; y++) next[y] = Math.min(row[y] + 1, next[y - 1] + 1, row[y - 1] + (a[x - 1] === b[y - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  }

  // ── targets: aiming by meaning ───────────────────────────────────────────
  const norm = s =>
    String(s == null ? '' : s)
      .replace(/\*/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  const union = list => {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const m of list) {
      x0 = Math.min(x0, m.x);
      y0 = Math.min(y0, m.y);
      x1 = Math.max(x1, m.x + m.w);
      y1 = Math.max(y1, m.y + m.h);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  /** The marks a target can name: what the scene reports, minus the HUD (title, captions) and empty boxes. */
  const aimable = marks => marks.filter(m => m.kind !== 'title' && m.kind !== 'caption' && m.kind !== 'offscreen' && m.w > 0 && m.h > 0);
  /** A short list of what a scene has, for an error: "figure ×1, text 'tiny molecules', block 'zoom'". */
  function inventory(marks) {
    const kinds = new Map(),
      texts = [],
      blocks = [];
    for (const m of marks) {
      kinds.set(m.kind, (kinds.get(m.kind) || 0) + 1);
      if (m.text && texts.length < 6 && !texts.includes(m.text)) texts.push(m.text);
      if (m.kind === 'block') blocks.push(m.block);
    }
    const parts = [...kinds].map(([k, n]) => `${k} ×${n}`);
    if (texts.length) parts.push('labels ' + texts.map(t => quote(t)).join(', '));
    if (blocks.length) parts.push('blocks ' + blocks.map((b, n) => `${n + 1}: ${b}`).join(', '));
    return parts.length ? parts.join(' · ') : "no marks at all (draw code can report one with S.mark('figure', x, y, w, h))";
  }
  /**
   * Resolve a target against a scene's marks → { x, y, w, h } (a point has w = h = 0). Throws one line that lists what
   * the scene has when nothing matches.
   */
  function resolveTarget(target, marks, where) {
    if (Array.isArray(target)) return { x: R.aspect.x(target[0]), y: R.aspect.y(target[1]), w: 0, h: 0 }; // in the 9:16 frame (the aspect map)
    const all = aimable(marks || []),
      miss = what =>
        new Error(
          `${where}: ${what} — the scene (at its end, before any camera) has ${inventory(all)}. Aim at one of those, at { kind, n } / { block: n }, or at a point [x, y]`,
        );
    if (typeof target === 'string') {
      const want = norm(target),
        kind = all.filter(m => m.kind === target);
      if (kind.length) return union(kind);
      const exact = all.filter(m => m.text && norm(m.text) === want);
      if (exact.length) return exact[0];
      const part = all.filter(m => m.text && norm(m.text).includes(want));
      if (part.length) return part[0];
      throw miss(`no mark of the kind ${quote(target)} and no label that says it`);
    }
    if (target.block != null) {
      const blocks = all.filter(m => m.kind === 'block'),
        b = typeof target.block === 'string' ? blocks.find(m => m.block === target.block) : blocks[target.block - 1];
      if (!b) throw miss(`there is no block ${quote(target.block)}`);
      return b;
    }
    let list = all;
    if (target.kind != null) list = list.filter(m => m.kind === target.kind);
    if (target.text != null) list = list.filter(m => m.text && norm(m.text).includes(norm(target.text)));
    if (target.n != null) {
      const m = list[target.n - 1];
      if (!m) throw miss(`there is no ${target.kind || 'mark'} #${target.n} (${list.length} found)`);
      return m;
    }
    if (!list.length) throw miss(`nothing matches ${quote(target)}`);
    return target.text != null ? list[0] : union(list);
  }

  // ── compiling a spec into a rig: a function of global time ──────────────
  /**
   * Compile one parsed spec. env = { level: 'scene' | 'video', i (scene, or null), t0 / t1 (the span the move runs over,
   * global s), own (the span's end before a 'continue' stretched it), time(spec) → global s, marks(i) → marks,
   * sceneAt(T), stage(i) → the stage box, seed, period (the video's length in a loop, else 0), sig: { ease, scale } }.
   */
  function compile(ps, env) {
    const o = ps.opts,
      rig = {
        kind: ps.kind,
        move: ps.move,
        shakes: [],
        keys: null,
        parallax: o.bgParallax,
        blur: o.blur,
        seed: o.seed == null ? 0 : o.seed,
        crop: !!o.crop,
        pulse: o.pulse == null ? null : o.pulse, // the zoom breathes with the music's pulse (Reel.beats.drive)
      };
    // what describe() names: where the camera was written (the video, or the scene a move starts in) and as what
    rig.level = env.level;
    rig.head = env.i;
    const where = env.where || (env.level === 'video' ? 'camera' : `scene ${env.i + 1}: camera`),
      at = spec => env.time(spec),
      aim = (target, T, what) => {
        const i = env.level === 'video' ? env.sceneAt(T) : env.i;
        return resolveTarget(
          target,
          env.marks(i),
          `${where} ${what} ${typeof target === 'string' ? quote(target) : quote(target)}${env.level === 'video' ? ` (in scene ${i + 1}, where the key's time falls)` : ''}`,
        );
      };
    if (ps.kind === 'move') {
      const M = MOVES[ps.move],
        sig = env.sig || {};
      rig.t0 = o.from != null ? at(o.from) : env.t0;
      rig.t1 = o.to != null ? at(o.to) : M.span ? Math.min(rig.t0 + M.span, env.t1) : env.t1;
      if (!(rig.t1 > rig.t0))
        throw new Error(`${where}: ${ps.move} runs from ${rig.t0.toFixed(2)} s to ${rig.t1.toFixed(2)} s — \`to\` must come after \`from\``);
      let a = o.amount != null ? o.amount : M.amount * (sig.scale || 1);
      if (env.stretch && !SHORT.has(ps.move)) a *= env.stretch; // 'continue': the move keeps its speed through the scenes it runs on into
      rig.amount = a;
      rig.ease = easeFn(o.ease || (ps.move !== 'settle' && ps.move !== 'static' && ps.move !== 'handheld' && sig.ease) || M.ease);
      rig.dir = DIRS[o.dir || M.dir || 'right'];
      rig.from = o.from;
      rig.to = o.to;
      rig.dirName = DIR_MOVES[ps.move] ? o.dir || M.dir : null;
      const box = o.origin != null ? aim(o.origin, rig.t0, 'origin') : env.stage;
      rig.origin = [box.x + box.w / 2, box.y + box.h / 2];
      if (ps.move === 'handheld')
        rig.hand = [0, 1, 2].map(k => waves(R.seedOf('camera:hand', env.seed, rig.seed, k), [0.11, 0.62], true, env.period));
    } else if (ps.kind === 'keys') {
      let prev = { x: CX, y: CY, lz: 0, rot: 0 },
        last = -Infinity;
      rig.keys = ps.keys.map((row, n) => {
        const t = at(row[0]),
          p = row[1],
          k = { t, x: prev.x, y: prev.y, lz: prev.lz, rot: prev.rot, e: easeFn(row[2] || 'ioCubic'), spec: row[0] };
        if (t < last)
          throw new Error(
            `${where}[${n}]: the key at ${quote(row[0])} (${t.toFixed(2)} s) comes before the key above it (${last.toFixed(2)} s) — keys run in time order`,
          );
        last = t;
        if (p.x != null) k.x = R.aspect.x(p.x); // a world point written in the 9:16 frame (engine.js's aspect map; the identity there)
        if (p.y != null) k.y = R.aspect.y(p.y);
        if (p.zoom != null) k.lz = Math.log(p.zoom);
        if (p.rot != null) k.rot = p.rot;
        k.crop = p.crop === true; // a key's own: it does not hold into the next key
        const target = p.look != null ? p.look : p.frame;
        if (target != null) {
          const b = aim(target, t, `[${n}].${p.look != null ? 'look' : 'frame'}`);
          k.x = b.x + b.w / 2;
          k.y = b.y + b.h / 2;
          if (p.frame != null) k.lz = Math.log(clamp((Math.min(W, H) * (p.fill || FILL)) / Math.max(b.w, b.h, 1), ZMIN, ZMAX));
        }
        prev = k;
        return k;
      });
    }
    for (const [t, s, d] of ps.shake) {
      const t0 = at(t),
        sd = R.seedOf('camera:shake', env.seed, rig.seed, t0.toFixed(4), s);
      rig.shakes.push({
        t0,
        s,
        d,
        spec: t,
        wx: waves(sd + 1, [6.5, 15], false),
        wy: waves(sd + 2, [6.5, 15], false),
        wr: waves(sd + 3, [4.5, 10], false),
      });
    }
    return rig;
  }
  /** The base pose of a rig at global T (no shake, no modifiers) → out.x, y, zoom, rot. */
  function pose(rig, T, out) {
    out.x = CX;
    out.y = CY;
    out.zoom = 1;
    out.rot = 0;
    if (rig.kind === 'keys') {
      const K = rig.keys;
      let a = K[0],
        b = K[0],
        k = 0;
      if (T > K[0].t) {
        let n = 1;
        while (n < K.length && T > K[n].t) n++;
        if (n >= K.length) a = b = K[K.length - 1];
        else {
          a = K[n - 1];
          b = K[n];
          k = b.t > a.t ? b.e(clamp((T - a.t) / (b.t - a.t))) : 1;
        }
      }
      out.x = a.x + (b.x - a.x) * k;
      out.y = a.y + (b.y - a.y) * k;
      out.zoom = Math.exp(a.lz + (b.lz - a.lz) * k);
      out.rot = a.rot + (b.rot - a.rot) * k;
      return out;
    }
    if (rig.kind !== 'move' || rig.move === 'static') return out;
    const a = rig.amount,
      u = prog(T, rig.t0, rig.t1),
      k = rig.move === 'settle' ? settleK(T - rig.t0, rig.t1 - rig.t0) : rig.ease(u),
      [dx, dy] = rig.dir;
    let ox = 0,
      oy = 0,
      z = 1,
      r = 0;
    switch (rig.move) {
      case 'push-in':
        z = Math.exp(Math.log(1 + a) * k); // equal ratios in equal times: a zoom that does not seem to speed up
        break;
      case 'pull-out':
        z = Math.exp(Math.log(1 + a) * (1 - k));
        break;
      case 'drift':
        ox = -dx * W * a * (k - 0.5);
        oy = -dy * W * a * (k - 0.5);
        break;
      case 'orbit':
        ox = -dx * W * a * (k - 0.5);
        oy = -W * a * 0.18 * Math.sin(Math.PI * k);
        r = dx * a * 40 * (k - 0.5);
        z = 1 + a * 0.4 * Math.sin(Math.PI * k);
        break;
      case 'rise':
        oy = W * a * (k - 0.5);
        break;
      case 'descend':
        oy = -W * a * (k - 0.5);
        break;
      case 'tilt-up':
        oy = -W * a * (1 - k);
        break;
      case 'whip':
        ox = dx * W * a * (1 - k);
        oy = dy * W * a * (1 - k);
        break;
      case 'settle':
        z = 1 + a * (1 - k);
        oy = -W * a * 0.4 * (1 - k);
        break;
      case 'handheld': {
        const h = rig.hand;
        ox = W * a * wave(h[0], T);
        oy = W * a * 0.8 * wave(h[1], T);
        r = a * 30 * wave(h[2], T);
        break;
      }
    }
    // the screen-space pose (zoom z and roll r about the origin O, then a shift o) as the world point at the frame centre:
    // C = O + z·R(r)·(X − O) + o  →  X = O + R(−r)·(C − O − o) / z
    const O = rig.origin,
      vx = CX - O[0] - ox,
      vy = CY - O[1] - oy,
      th = r * DEG,
      co = Math.cos(th),
      si = Math.sin(th);
    out.x = O[0] + (co * vx + si * vy) / z;
    out.y = O[1] + (-si * vx + co * vy) / z;
    out.zoom = z;
    out.rot = r;
    return out;
  }
  /** Add the shakes of `list` at T to out.sx, sy, sr, shake (the strongest envelope). */
  function shakeAt(list, T, out) {
    for (const s of list) {
      const tau = T - s.t0;
      if (tau < 0 || tau >= s.d) continue;
      const env = s.s * (1 - tau / s.d) * (1 - tau / s.d); // decays to rest, smoothly
      out.sx += SHAKE_PX * env * wave(s.wx, tau);
      out.sy += SHAKE_PX * env * wave(s.wy, tau);
      out.sr += SHAKE_DEG * env * wave(s.wr, tau);
      out.shake = Math.max(out.shake, env);
    }
    return out;
  }
  /** The largest displacement (px) and roll (deg) the shakes of `list` can add anywhere in [a, b]. */
  function shakeBound(list, a, b) {
    let px = 0,
      deg = 0;
    for (const s of list)
      if (s.t0 < b && s.t0 + s.d > a) {
        px += SHAKE_PX * s.s;
        deg += SHAKE_DEG * s.s;
      }
    return [px, deg];
  }

  // ── the player side ─────────────────────────────────────────────────────
  const env = { meta: {}, style: null, video: null, sig: null, loop: false }; // what boot() saw
  let rigs = null, // per scene: { rig, shakes, parallax, decorWorld, blur, snap, frame, bitmap, cover, st, A, T } or null (no camera)
    videoRig = undefined, // the video-level rig (compiled lazily), null when there is none
    compiling = 0; // > 0 while targets are being read: S.cam is the authored framing in that render
  const MODS = new Map(); // id → fn(state, T, S) → state: energy added by other modules (registration order)
  const IDENT = Object.freeze(identity());
  // what the camera asks the player — replaceable in one place, so the unit tests can run the player side without a page
  const host = {
    ready: () => !!(R.state && R.state.ready),
    cut: i => R.internals.transitionFor(i).duration, // the length of the cut INTO scene i
    marks: i => R.marks(i),
    marksAt: (i, at) => R.marks(i, { at }), // what the safe guard measures: scene i's text at scene-local `at`
    scene: i => R.internals.scene(i),
    styleOf: i => R.internals.styleOf(i),
  };

  /** The video's own definition of scene i, or {} (a scene written as a function has no camera). */
  const defOf = i => {
    const v = env.video || R._video || {},
      sc = Array.isArray(v.scenes) ? v.scenes[i] : null;
    return sc && typeof sc === 'object' ? sc : {};
  };
  /**
   * The hook (scene 1 of a video that is not a loop): a named move that writes no `ease` is already moving on frame 0
   * (HOOK_EASE: at speed from the first frame, settling as it goes) instead of easing in from rest; and a scene 1 with no
   * camera of its own — no video camera, no droste, no react camera, no punch or coverage, a 2D style — takes HOOK_MOVE.
   * Whatever scene 1 writes (an ease, a move, keys, `static`) is kept as written.
   */
  const HOOK_EASE = 'outSine',
    HOOK_MOVE = 'push-in',
    HOOK_MOVES = new Set(['push-in', 'pull-out', 'drift', 'orbit', 'rise', 'descend']);
  const hookDefault = () => {
    const v = env.video || R._video || {},
      sc = defOf(0),
      st = (() => {
        try {
          const own = host.styleOf(0);
          return (own && own.id) || (env.style && env.style.id);
        } catch (e) {
          return env.style && env.style.id; // before the player is up (a fingerprint): the style boot saw
        }
      })(),
      off = x => x == null || x === false;
    if (v.camera != null || sc.punch != null || sc.coverage != null || !Array.isArray(v.scenes) || !v.scenes.length) return false;
    if (!off(sc.droste) || (sc.droste == null && !off(v.droste))) return false;
    const react = sc.react && typeof sc.react === 'object' && 'camera' in sc.react ? sc.react.camera : v.react && typeof v.react === 'object' ? v.react.camera : null;
    if (react != null) return false;
    return !(st && (st === 'realistic' || st === 'three3d' || st === 'space'));
  };
  /** Scene i's camera as the rigs read it: what the scene file wrote, with the hook's defaults on scene 1 (see HOOK_EASE). */
  const cameraOf = i => {
    const c = defOf(i).camera;
    if (i !== 0 || env.loop) return c;
    if (c == null) return hookDefault() ? { move: HOOK_MOVE, ease: HOOK_EASE } : c;
    if (typeof c === 'string') return HOOK_MOVES.has(c.trim()) ? { move: c.trim(), ease: HOOK_EASE } : c;
    if (typeof c === 'object' && !Array.isArray(c) && HOOK_MOVES.has(c.move) && c.ease == null) return Object.assign({}, c, { ease: HOOK_EASE });
    return c;
  };
  /** The style's camera traits: style.camera / decorateInWorld over this module's table. */
  function traits(st) {
    const id = st && st.id,
      own = (st && st.camera) || {},
      row = STYLES[id] || {};
    const decor = st && st.decorateInWorld != null ? (st.decorateInWorld ? 'world' : 'hud') : own.decorate || row.decorate || 'hud';
    return {
      decorWorld: decor === 'world',
      parallax: num(own.bgParallax) ? own.bgParallax : num(row.bgParallax) ? row.bgParallax : PARALLAX,
      snap: num(own.snap) ? own.snap : row.snap || 0,
      frame: num(own.frame) ? own.frame : row.frame || 0,
      bitmap: own.bitmap != null ? !!own.bitmap : !!row.bitmap,
    };
  }
  /** The motion signature's camera defaults when //@motion asks for the style's, if the motion module provides one. */
  function signature(st) {
    const mode = env.meta && env.meta.motion;
    if (!mode || mode === 'classic' || !st) return null;
    const M = (R.ext && R.ext('motion')) || R.motion,
      id = mode === 'style' ? st.id : mode;
    let sig = null;
    try {
      sig =
        M && typeof M.signature === 'function' ? M.signature(id) : (M && M.signatures && M.signatures[id]) || (mode === 'style' ? st.motion : null);
    } catch (e) {
      // the motion module decides what is valid (and says so at build time); here its failure is a failure, not a default
      throw new Error(`camera: //@motion ${mode} — the motion module could not give the signature ${quote(id)}: ${(e && e.message) || e}`);
    }
    const cam = sig && sig.camera;
    if (!cam) return null;
    return {
      ease: typeof cam.ease === 'string' && R.ease[cam.ease] && cam.ease !== 'spring' ? cam.ease : null,
      scale: num(cam.amount) && cam.amount > 0 ? cam.amount / MOVES['push-in'].amount : 1,
    };
  }
  /** The last instant scene i is on screen: its end, plus the cut into the next scene while it is still drawn. */
  function leaveOf(i) {
    if (i >= R.SCENES - 1) return R.DURATION;
    const d = host.cut(i + 1);
    return R.SCENE_STARTS[i + 1] + (num(d) ? d : 0);
  }
  /** The marks a target is read from: scene i at its settled end, before any camera (one render, cached by Reel.marks). */
  function marksOf(i) {
    compiling++;
    try {
      return host.marks(i);
    } finally {
      compiling--;
    }
  }
  /** Everything compile() needs for scene i or the video level. */
  function compileEnv(level, i, t0, t1, extra) {
    const S = level === 'scene' ? host.scene(i) : null;
    return Object.assign(
      {
        level,
        i,
        t0,
        t1,
        time: level === 'video' ? spec => R.timeAt(spec) : spec => R.SCENE_STARTS[i] + R.timeOf(i, spec),
        marks: marksOf,
        sceneAt: R.sceneAt,
        stage: S ? S.stage : R.ZONES.stage,
        seed: level === 'video' ? 'video' : i,
        period: env.loop ? R.DURATION : 0,
        sig: env.sig,
      },
      extra,
    );
  }
  /** The video-level rig, compiled once. */
  function videoLevel() {
    if (videoRig !== undefined) return videoRig;
    const v = env.video || R._video || {};
    videoRig = null;
    if (v.camera == null) return null;
    const { spec, problems } = parse(v.camera, 'camera', 'video');
    if (problems.length) throw new Error(problems[0]);
    videoRig = compile(spec, compileEnv('video', null, 0, R.DURATION));
    return videoRig;
  }
  /** Scene i's rig (its own, a 'continue' chain's, or the video's), with the style's traits and the cover — or null. */
  function rigOf(i) {
    if (!rigs) rigs = [];
    // living styles (modules/worlds.js): a scene painted in another world than the video's own gets that style's traits
    // (its border, its pixel snap, where its decoration lives) — one rig per style the scene is painted in
    const now = host.styleOf(i);
    if (now && env.style && now !== env.style) {
      const by = rigs.by || (rigs.by = new Map());
      let list = by.get(now);
      if (!list) by.set(now, (list = []));
      if (list[i] === undefined) list[i] = rigFor(i, now);
      return list[i];
    }
    if (rigs[i] !== undefined) return rigs[i];
    return (rigs[i] = rigFor(i, now));
  }
  function rigFor(i, now) {
    const own = cameraOf(i),
      vr = videoLevel();
    let rig = null,
      parsed = null;
    if (own != null) {
      parsed = parse(own, `scene ${i + 1}: camera`, 'scene');
      if (parsed.problems.length) throw new Error(parsed.problems[0]);
      rig = chainRig(i, parsed.spec);
    } else if (vr) rig = vr;
    const vshakes = vr && rig !== vr ? vr.shakes : [];
    if (!rig && !MODS.size) return null; // no camera here: the engine paints the scene as it always has
    const st = now,
      tr = traits(st),
      sc = {
        rig: rig || { kind: 'none', shakes: [] },
        shakes: (rig ? rig.shakes : []).concat(vshakes),
        parallax: rig && num(rig.parallax) ? rig.parallax : vr && num(vr.parallax) ? vr.parallax : tr.parallax,
        decorWorld: tr.decorWorld,
        blur: tr.snap ? 0 : rig && num(rig.blur) ? rig.blur : vr && num(vr.blur) ? vr.blur : BLUR,
        snap: tr.snap,
        frame: tr.frame,
        bitmap: tr.bitmap,
        pulse: rig && rig.pulse != null ? rig.pulse : vr && vr.pulse != null ? vr.pulse : null, // the scene's own pulse, else the video's
        cover: 1,
        moves: false, // the camera moves the world somewhere in this scene (set with the cover)
        st: identity(),
        A: [CX, CY],
        T: NaN,
      };
    sc.cover = coverConst(i, sc);
    return sc;
  }
  /**
   * The rig of scene i's own camera. A 'continue' chain (a move, then scenes that say 'continue') shares ONE rig whose
   * span runs from the head scene's start to the last continuing scene's leave, so position and velocity are one curve.
   */
  function chainRig(i, ps) {
    let h = i;
    if (ps.kind === 'continue') {
      while (h > 0) {
        h--;
        const p = parse(cameraOf(h), `scene ${h + 1}: camera`, 'scene').spec;
        if (p.kind !== 'continue') break;
      }
    }
    if (!rigs.chain) rigs.chain = new Map();
    if (rigs.chain.has(h)) return rigs.chain.get(h);
    const head = parse(cameraOf(h), `scene ${h + 1}: camera`, 'scene'),
      hp = head.spec;
    if (ps.kind === 'continue' && (h === i || hp.kind === 'none' || hp.kind === 'continue'))
      throw new Error(
        `scene ${i + 1}: camera 'continue' — ${h === i ? 'the first scene has nothing before it' : `scene ${h + 1} has no camera of its own`} to continue: give that scene a move ('push-in', …), or write one here`,
      );
    let last = h;
    while (last + 1 < R.SCENES && parse(defOf(last + 1).camera, '', 'scene').spec.kind === 'continue') last++;
    const t0 = R.SCENE_STARTS[h],
      ownEnd = leaveOf(h),
      t1 = leaveOf(last);
    let stretch = 1;
    if (last > h && hp.kind === 'move') {
      if (hp.opts.to != null)
        throw new Error(
          `scene ${h + 2}: camera 'continue' — scene ${h + 1}'s ${hp.move} ends at its \`to\` (${quote(hp.opts.to)}), so there is nothing left to carry over the cut: leave \`to\` out on scene ${h + 1}`,
        );
      if (SHORT.has(hp.move))
        throw new Error(
          `scene ${h + 2}: camera 'continue' — scene ${h + 1}'s ${hp.move} is a gesture that lands; 'continue' carries a move that runs to the end of its scene (${Object.keys(
            MOVES,
          )
            .filter(m => !SHORT.has(m))
            .join(', ')})`,
        );
      const from = hp.opts.from != null ? R.SCENE_STARTS[h] + R.timeOf(h, hp.opts.from) : t0;
      stretch = (t1 - from) / Math.max(1e-6, ownEnd - from);
    }
    const rig = compile(hp, compileEnv('scene', h, t0, t1, { stretch }));
    // the continuing scenes' own shakes: each belongs to the one camera, so it shakes whatever of the chain is on screen
    const extra = [];
    for (let k = h + 1; k <= last; k++) {
      const p = parse(defOf(k).camera, `scene ${k + 1}: camera`, 'scene').spec;
      if (p.shake.length) extra.push(...compile({ kind: 'none', opts: {}, shake: p.shake }, compileEnv('scene', k, t0, t1)).shakes);
    }
    rig.shakes = rig.shakes.concat(extra);
    rig.last = last;
    rigs.chain.set(h, rig);
    return rig;
  }
  /**
   * The background's cover for scene i: the largest scale it needs anywhere in the scene's time on screen (sampled, with
   * the shakes' bound), held for the whole scene so the background never breathes. Per frame the actual need is checked
   * too (a modifier may add more than was sampled), so an edge can never show.
   */
  function coverConst(i, sc) {
    const a = R.SCENE_STARTS[i],
      b = leaveOf(i),
      n = Math.max(48, Math.ceil((b - a) * 12)),
      st = identity(),
      A = [0, 0],
      [px, deg] = shakeBound(sc.shakes, a, b);
    let k = 1;
    const times = [];
    for (let s = 0; s <= n; s++) times.push(a + ((b - a) * s) / n);
    if (sc.rig.keys) for (const key of sc.rig.keys) if (key.t >= a && key.t <= b) times.push(key.t);
    // whether the camera moves the world anywhere in the scene's time on screen (a shake or a modifier may: say yes)
    sc.moves = px > 0 || deg > 0 || MODS.size > 0 || sc.pulse != null;
    for (const T of times) {
      pose(sc.rig, T, st);
      if (!sc.moves && (Math.abs(st.x - CX) + Math.abs(st.y - CY) > 1e-3 || Math.abs(st.zoom - 1) > 1e-6 || Math.abs(st.rot) > 1e-6)) sc.moves = true;
      k = Math.max(k, coverOf(st, sc.parallax, bgCentre(st, sc.parallax, A), px, deg, sc.frame));
    }
    return k > 1 ? k * 1.002 : 1;
  }
  const STATE_KEYS = ['x', 'y', 'zoom', 'rot', 'sx', 'sy', 'sr'];

  // ── the safe guard: the camera keeps the text where the apps do not cover it ──
  /*
   * A named move, the tension curve's energy and its peak (punch and sway), a punch-in or an angle of the edit may carry a
   * label (or a kinetic word) into a margin the apps cover or into the button column. The guard measures where the
   * scene's text is (Reel.marks at a sample every STEP s of the scene, before any camera) and, per frame, how far the
   * camera's departure from the authored framing may go — λ, a share of it: x, y, rot and the hand linearly, the zooms in
   * log — before any text box leaves the safe zone (by INSET px) or enters the right column. The camera is then scaled by
   * a smooth minimum of 1 and that λ (a polynomial smin with a knee of KNEE): exactly the camera as written when no text
   * comes within the knee of its limit, held just inside the edge when it would go further, and no snap between the two.
   * Each sample's boxes count around its time: fully within ±STEP (a word that lands between two samples is guarded), fading
   * out by ±2·STEP. Not guarded: the title and the captions (they stay put), keyframes (what they frame is written — only
   * what a modifier adds on top of them is guarded), a whip (it carries the world off on purpose), `crop: true` on the
   * camera or a key, a 3D style, a box the authored framing already puts outside (the layout QA's, not the camera's).
   * The shake is kept as it is (an event, not a framing). Reel.camera.core.guard(T, i) says what it did.
   */
  const GUARD = { step: 0.5, knee: 0.25, inset: 6, tol: 2, iters: 14 };
  const NOGUARD_STYLES = new Set(['realistic', 'three3d', 'space']);
  /** Whether scene sc's camera is guarded at all (cached on the rig). */
  function guarded(sc, i) {
    if (sc.guard !== undefined) return sc.guard;
    const rig = sc.rig,
      st = host.styleOf(i);
    sc.guard = !(
      rig.crop ||
      (rig.kind === 'keys' && rig.keys.some(k => k.crop)) ||
      rig.move === 'whip' ||
      (st && NOGUARD_STYLES.has(st.id))
    );
    if (sc.guard) sc.samples = new Map();
    return sc.guard;
  }
  /** Scene i's text boxes at sample k (scene-local time t): [[x0, y0, x1, y1, corners]] in the world, before any camera. */
  function sampleBoxes(sc, i, k, t) {
    let got = sc.samples.get(k);
    if (got) return got;
    let marks;
    compiling++;
    try {
      marks = host.marksAt ? host.marksAt(i, t) : host.marks(i);
    } finally {
      compiling--;
    }
    got = [];
    for (const m of marks || []) {
      if (m.kind !== 'text' || !(m.w > 0 && m.h > 0) || m.layer === 'hud') continue;
      got.push(m.quad ? m.quad.map(p => [p[0], p[1]]) : [[m.x, m.y], [m.x + m.w, m.y], [m.x + m.w, m.y + m.h], [m.x, m.y + m.h]]);
    }
    sc.samples.set(k, got);
    return got;
  }
  const smoothstep = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  /** The upright bounds of a quad under matrix m → [x0, y0, x1, y1]. */
  function boundsUnder(q, m, out) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const p of q) {
      const x = m[0] * p[0] + m[2] * p[1] + m[4],
        y = m[1] * p[0] + m[3] * p[1] + m[5];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    out[0] = x0;
    out[1] = y0;
    out[2] = x1;
    out[3] = y1;
    return out;
  }
  /** The state a share lam of the way from base to full (shake kept), into o. */
  function scaled(base, full, lam, o) {
    o.x = base.x + lam * (full.x - base.x);
    o.y = base.y + lam * (full.y - base.y);
    o.zoom = base.zoom * Math.exp(lam * Math.log(full.zoom / base.zoom));
    o.rot = base.rot + lam * (full.rot - base.rot);
    o.sx = full.sx;
    o.sy = full.sy;
    o.sr = full.sr;
    o.shake = full.shake;
    if (full.hx !== undefined || full.hz !== undefined) {
      o.hx = lam * (full.hx || 0);
      o.hy = lam * (full.hy || 0);
      o.hz = Math.exp(lam * Math.log(full.hz || 1));
    } else o.hx = o.hy = o.hz = undefined;
    return o;
  }
  const GM = [1, 0, 0, 1, 0, 0],
    GB = [0, 0, 0, 0],
    GS = identity(),
    GBASE = identity(),
    GFULL = identity(),
    GB1 = identity();
  /**
   * Scene sc's state `out` at global T, held back so its text stays safe (see GUARD). Returns the share λ it kept (1: the
   * camera as written, untouched).
   * The way back to the authored framing goes in two legs when a modifier put a hand on the content (the tension peak's
   * punch and sway): the hand gives way first, then the camera's own move — so a punch on the beat never pulls the move
   * (and with it the background) back on every beat. A position s on the way: 0 the authored framing, 1 the camera
   * without the hand, 2 all of it (1 without a hand).
   */
  function guard(sc, S, T, out) {
    const i = S.i;
    if (!(Number.isInteger(i) && i >= 0 && i < R.SCENES) || !guarded(sc, i)) return 1;
    const base = GBASE;
    base.x = CX;
    base.y = CY;
    base.zoom = 1;
    base.rot = 0;
    if (sc.rig.kind === 'keys') pose(sc.rig, env.loop && sc.rig.level === 'video' && T >= R.DURATION - 1e-9 ? T - R.DURATION : T, base);
    const hand = !!(out.hx || out.hy || (out.hz !== undefined && out.hz !== 1));
    if (out.x === base.x && out.y === base.y && out.zoom === base.zoom && out.rot === base.rot && !hand) return 1; // the authored framing: nothing to guard
    const full = copy(GFULL, out),
      b1 = copy(GB1, out),
      max = hand ? 2 : 1;
    if (hand) {
      b1.hx = b1.hy = 0;
      b1.hz = 1;
    }
    const path = (sv, o) => (!hand ? scaled(base, full, sv, o) : sv <= 1 ? scaled(base, b1, sv, o) : scaled(b1, full, sv - 1, o));
    const z = R.ZONES,
      s = z.safe,
      r = z.right,
      dur = R.SCENE_DURS ? R.SCENE_DURS[i] : R.SCENE_STARTS[i + 1] - R.SCENE_STARTS[i],
      local = T - R.SCENE_STARTS[i],
      step = GUARD.step,
      K = Math.max(1, Math.ceil(dur / step - 1e-9)),
      tk = k => Math.min(k * step, dur),
      top = max + GUARD.knee;
    let u = Infinity;
    const held = [];
    const M0 = matrix(path(0, GS), 1, [1, 0, 0, 1, 0, 0]),
      k0 = Math.max(0, Math.floor((local - 2 * step) / step)),
      k1 = Math.min(K, Math.ceil((local + 2 * step) / step));
    for (let k = k0; k <= k1; k++) {
      const t = tk(k),
        d = (k === K && local > t) || (k === 0 && local < 0) ? 0 : Math.abs(local - t),
        w = d <= step ? 1 : smoothstep(1 - (d - step) / step);
      if (!(w > 0)) continue;
      const boxes = sampleBoxes(sc, i, k, t);
      for (const q of boxes) {
        // the limits this box keeps: the safe zone INSET px in, or where the authored framing already has it (never
        // further out); a box the authored framing puts outside is not the camera's to guard
        const a = boundsUnder(q, M0, GB),
          ax0 = a[0],
          ay0 = a[1],
          ax1 = a[2],
          ay1 = a[3],
          T0 = GUARD.tol;
        if (ax0 < s.x - T0 || ay0 < s.y - T0 || ax1 > s.x + s.w + T0 || ay1 > s.y + s.h + T0 || (ax1 > r.x + T0 && ay1 > r.y + T0)) continue;
        const lx0 = Math.min(s.x + GUARD.inset, ax0),
          ly0 = Math.min(s.y + GUARD.inset, ay0),
          lx1 = Math.max(s.x + s.w - GUARD.inset, ax1),
          ly1 = Math.max(s.y + s.h - GUARD.inset, ay1),
          cx = Math.max(r.x - GUARD.inset, Math.min(ax1, r.x + T0)),
          cy = Math.max(r.y - GUARD.inset, Math.min(ay1, r.y + T0)),
          ok = lam => {
            const b = boundsUnder(q, matrix(path(lam, GS), 1, GM), GB);
            return b[0] >= lx0 && b[1] >= ly0 && b[2] <= lx1 && b[3] <= ly1 && !(b[2] > cx && b[3] > cy);
          };
        held.push({ q, w, lx0, ly0, lx1, ly1, cx, cy });
        const lim = Math.min(top, u * w); // no need to look past what already binds
        if (ok(lim)) continue;
        let lo = 0,
          hi = lim;
        for (let n = 0; n < GUARD.iters; n++) {
          const mid = (lo + hi) / 2;
          if (ok(mid)) lo = mid;
          else hi = mid;
        }
        u = Math.min(u, lo / w);
      }
    }
    if (!(u < top)) return 1; // nothing came within the knee of its limit: the camera exactly as written
    // A move held at its limit stops dead (a push-in frozen 1 % in reads as a dead scene). Before holding it back, the
    // guard reframes: the same move, the world panned just enough (at most REFRAME of the frame) that the text it would
    // carry out stays in — a push-in about another point. `v` is how far the move may go with that pan; the pan grows
    // from 0 with the overflow, so it is continuous, and the knee below eases into its limit as before.
    // only the camera's own move is reframed: a hand on top of it (the tension peak's punch and sway) still gives way first
    const v = !hand || u < 1 ? Math.max(u, reach(held, path, max, hand ? 1 : top, u)) : u;
    // the smooth minimum of the whole way and v (never above either): held at the limit when far past it, eased in over the knee
    const kn = GUARD.knee,
      h = clamp(0.5 + (0.5 * (v - max)) / kn, 0, 1),
      sv = Math.max(0, v + (max - v) * h - kn * h * (1 - h));
    const st = path(sv, GS),
      sh = v > u ? panFor(held, st) : null;
    if (sh) pan(st, sh);
    copy(out, st);
    sc.pan = sh && (sh[0] || sh[1]) ? [sh[0], sh[1]] : null;
    return Math.min(1, u / max);
  }
  const REFRAME = 0.12;
  /** The screen shift [dx, dy] that brings every held box at state st back inside its limits, or null (none can). */
  function panFor(held, st) {
    const m = matrix(st, 1, [1, 0, 0, 1, 0, 0]);
    let r = 0,
      l = 0,
      d = 0,
      up = 0;
    const b = [0, 0, 0, 0];
    for (const e of held) {
      boundsUnder(e.q, m, b);
      up = Math.max(up, e.w * (b[3] - e.ly1));
      d = Math.max(d, e.w * (e.ly0 - b[1]));
    }
    if (up > 0 && d > 0) return null;
    const dy = d - up;
    for (const e of held) {
      boundsUnder(e.q, m, b);
      const low = b[3] + dy > e.cy, // still down beside the button column after the vertical pan: keep it left of it
        right = low ? Math.min(e.lx1, e.cx) : e.lx1;
      l = Math.max(l, e.w * (b[2] - right));
      r = Math.max(r, e.w * (e.lx0 - b[0]));
    }
    if (l > 0 && r > 0) return null;
    const dx = r - l;
    if (Math.abs(dx) > REFRAME * W || Math.abs(dy) > REFRAME * H) return null;
    return [dx, dy];
  }
  /** Shift state st's picture by [dx, dy] screen px (the world point at the frame centre moves the other way). */
  function pan(st, sh) {
    const z = st.zoom * (st.hz || 1);
    st.x -= sh[0] / z;
    st.y -= sh[1] / z;
    return st;
  }
  /** Is every fully weighted held box inside its limits at state st? */
  function heldInside(held, st) {
    const m = matrix(st, 1, [1, 0, 0, 1, 0, 0]),
      b = [0, 0, 0, 0],
      T0 = 0.5;
    for (const e of held) {
      if (e.w < 1) continue;
      boundsUnder(e.q, m, b);
      if (b[0] < e.lx0 - T0 || b[1] < e.ly0 - T0 || b[2] > e.lx1 + T0 || b[3] > e.ly1 + T0 || (b[2] > e.cx + T0 && b[3] > e.cy + T0)) return false;
    }
    return true;
  }
  const RS = identity();
  /** How far along the path (u…top) the move may go when the guard may pan: the largest s whose panned state is inside. */
  function reach(held, path, max, top, u) {
    if (!held.length) return u;
    const fits = sv => {
      const st = copy(RS, path(sv, GS));
      const sh = panFor(held, st);
      return !!sh && heldInside(held, pan(st, sh));
    };
    if (fits(top)) return top;
    if (!fits(u)) return u;
    let lo = u,
      hi = top;
    for (let n = 0; n < GUARD.iters; n++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    return lo;
  }
  /** Scene S's camera state at global T, into `out` (base pose + shakes + modifiers). */
  function stateOf(sc, S, T, out) {
    // a loop's video-level camera is periodic: the outgoing picture of the cut into scene 1 (the last scene at D + local)
    // and the frame at D read it at T − D, the instant the loop is at
    pose(sc.rig, env.loop && sc.rig.level === 'video' && T >= R.DURATION - 1e-9 ? T - R.DURATION : T, out);
    if (sc.pulse != null) out.zoom = clamp(out.zoom * R.motion.pulseScale(sc.pulse, T), ZMIN, ZMAX);
    out.sx = out.sy = out.sr = out.shake = 0;
    if (out.hx !== undefined) {
      out.hx = out.hy = 0;
      out.hz = 1;
    }
    if (sc.shakes.length) shakeAt(sc.shakes, T, out);
    if (MODS.size) {
      out.jump = 0; // a modifier that cuts (modules/edit.js) numbers its pieces: the shutter never smears across a cut
      for (const [id, fn] of MODS) {
        let r;
        try {
          r = fn(out, T, S);
        } catch (e) {
          throw new Error(`camera modifier '${id}': ${(e && e.message) || e}`);
        }
        if (r != null && r !== out) copy(out, r);
        for (const k of STATE_KEYS)
          if (!num(out[k]))
            throw new Error(`camera modifier '${id}' left ${k} = ${quote(out[k])} — a modifier returns the state with finite numbers`);
      }
      out.zoom = clamp(out.zoom, ZMIN, ZMAX);
    }
    sc.lam = !compiling && !TEST.noGuard && host.ready() ? guard(sc, S, T, out) : 1; // the text kept out of the margins and the button column
    return out;
  }
  /** The clock a scene's camera reads: the unquantised global time (a style on twos still gets a smooth camera). */
  const clockOf = S => (num(S.clockT) ? S.clockT : S.T);
  /** A fresh state: scene i's camera at global T (default: the scene that owns T). */
  function stateAt(T, i) {
    if (!num(T)) throw new Error(`Reel.camera.at: T must be global seconds — got ${quote(T)}`);
    const n = i == null ? R.sceneAt(clamp(T, 0, R.DURATION)) : i;
    if (!(Number.isInteger(n) && n >= 0 && n < R.SCENES))
      throw new Error(`Reel.camera.at: no scene ${quote(i)} — scenes count from 0 here (0–${R.SCENES - 1})`);
    const sc = rigOf(n);
    return sc ? stateOf(sc, host.scene(n), T, identity()) : identity();
  }
  /** S.cam: this scene's camera now — the authored framing for a scene without one, and while targets are being read. */
  function camOf(S) {
    if (compiling || !host.ready()) return IDENT;
    const sc = rigOf(S.i);
    if (!sc) return IDENT;
    const T = clockOf(S);
    if (sc.T !== T) {
      stateOf(sc, S, T, sc.st);
      sc.T = T;
    }
    return sc.st;
  }

  // ── the camera in words (the layout QA names it in the findings it causes) ──
  const REST_PX = 4, // the authored framing, give or take: the stage centre within 4 px, the zoom within 0.5 %, no roll
    REST_ZOOM = 0.005,
    REST_DEG = 0.05,
    LANDS = { whip: 'lands', 'tilt-up': 'lands', settle: 'comes to rest', 'pull-out': 'opens out to the authored framing' }; // the moves that arrive at it
  /**
   * What scene i's camera does to the world at global T, as a clause for a layout finding — '' while the world is where it
   * was authored. "the camera (whip from 0.80 s, dir right) has the world 486 px to the right at this time; the whip lands
   * at 1.35 s". Before a move's `from` the world waits where the move starts (a whip, a pull-out start away from the
   * framing): the clause says so, and what to write instead. Times are seconds into scene i (the video's own camera:
   * on the video's timeline). Pure; it allocates, so ask it only when there is a finding.
   */
  function describe(T, i) {
    if (!num(T)) return '';
    const n = i == null ? R.sceneAt(clamp(T, 0, R.DURATION)) : i,
      sc = Number.isInteger(n) && n >= 0 && n < R.SCENES ? rigOf(n) : null;
    if (!sc) return '';
    const S = host.scene(n),
      st = stateOf(sc, S, T, identity()),
      m = matrix(st, 1, [1, 0, 0, 1, 0, 0]),
      box = (S && S.stage) || R.ZONES.stage,
      px = box.x + box.w / 2,
      py = box.y + box.h / 2,
      dx = m[0] * px + m[2] * py + m[4] - px, // where the middle of the stage went
      dy = m[1] * px + m[3] * py + m[5] - py,
      roll = st.rot + st.sr,
      moved = [];
    if (Math.hypot(dx, dy) > REST_PX) {
      if (Math.round(dx)) moved.push(`${Math.abs(Math.round(dx))} px to the ${dx > 0 ? 'right' : 'left'}`);
      if (Math.round(dy)) moved.push(`${Math.abs(Math.round(dy))} px ${dy > 0 ? 'down' : 'up'}`);
    }
    if (Math.abs(st.zoom - 1) > REST_ZOOM) moved.push(`zoomed ${st.zoom > 1 ? 'in' : 'out'} to ${st.zoom.toFixed(2)}×`);
    if (Math.abs(roll) > REST_DEG) moved.push(`turned ${Math.abs(roll).toFixed(1)}° ${roll > 0 ? 'clockwise' : 'anticlockwise'}`);
    if (!moved.length) return '';
    const rig = sc.rig,
      video = rig.level === 'video',
      chained = !video && rig.head != null && rig.head !== n,
      sec = Tg => (video ? `${Tg.toFixed(2)} s on the video's timeline` : `${(Tg - R.SCENE_STARTS[n]).toFixed(2)} s`),
      when = (Tg, spec) => (typeof spec === 'string' ? `'${spec}' (${sec(Tg)})` : sec(Tg)),
      what = [];
    if (rig.kind === 'move')
      what.push(
        chained
          ? `scene ${rig.head + 1}'s ${rig.move}, carried on here by 'continue'`
          : `${rig.move}${rig.from != null ? ` from ${when(rig.t0, rig.from)}` : ''}${rig.dirName ? `, dir ${rig.dirName}` : ''}`,
      );
    else if (rig.kind === 'keys') {
      const K = rig.keys;
      let k = 0;
      while (k < K.length && T > K[k].t) k++;
      what.push(
        k === 0
          ? `keyframes, before the first key at ${when(K[0].t, K[0].spec)}`
          : k >= K.length
            ? `keyframes, held at the last key (${when(K[K.length - 1].t, K[K.length - 1].spec)})`
            : `keyframes, between the keys at ${when(K[k - 1].t, K[k - 1].spec)} and ${when(K[k].t, K[k].spec)}`,
      );
    }
    let shake = null;
    for (const s of sc.shakes) if (T >= s.t0 && T < s.t0 + s.d && (!shake || s.s > shake.s)) shake = s;
    if (shake) what.push(`a shake at ${when(shake.t0, shake.spec)}, strength ${shake.s}`);
    if (MODS.size) what.push(`modified by ${[...MODS.keys()].map(q => `'${q}'`).join(', ')}`);
    if (!what.length) what.push('static');
    const head = `${video ? "the video's camera" : 'the camera'} (${what.join('; ')})`,
      list = moved.length > 1 ? `${moved.slice(0, -1).join(', ')} and ${moved[moved.length - 1]}` : moved[0];
    if (rig.kind !== 'move' || chained || rig.move === 'static' || rig.move === 'handheld') return `${head} has the world ${list} at this time`;
    const mv = rig.move,
      land = LANDS[mv];
    if (T < rig.t0)
      return (
        `${head} holds the world ${list} until the ${mv} starts at ${sec(rig.t0)}` +
        (land
          ? ` — a ${mv} starts away and arrives on the authored framing at ${sec(rig.t1)}: leave \`from\` out (or write from: '@start') to begin on it, or cut into this scene where the ${mv} begins`
          : '')
      );
    const runs =
      T >= rig.t1
        ? `ended at ${sec(rig.t1)} and holds there`
        : land
          ? `${land} at ${sec(rig.t1)}`
          : rig.to != null
            ? `runs until ${sec(rig.t1)}`
            : video
              ? 'runs to the end of the video'
              : rig.last > n
                ? `runs on into scene ${rig.last + 1} (camera: 'continue')`
                : 'runs until the scene leaves the screen';
    return `${head} has the world ${list} at this time; the ${mv} ${runs}`;
  }

  /**
   * Whether scene i's camera crops on purpose at global T — `crop: true` on the camera, or on a key next to T (a crop key
   * covers the move into it, its hold and the move out of it) — and, when it does not, where to say so: { crop, hint },
   * hint '' unless the camera is zoomed in at T (a whip or a drift carrying a figure off is not a crop). null without a
   * camera. `reely check` asks it with describe(): under a crop a FIGURE may leave the frame and the safe zones (and lie
   * under the title and captions once it does); text never may.
   */
  function cropOf(T, i) {
    if (!num(T)) return null;
    const n = i == null ? R.sceneAt(clamp(T, 0, R.DURATION)) : i,
      sc = Number.isInteger(n) && n >= 0 && n < R.SCENES ? rigOf(n) : null;
    if (!sc) return null;
    const rig = sc.rig,
      video = rig.level === 'video',
      chained = !video && rig.head != null && rig.head !== n,
      sec = Tg => (video ? `${Tg.toFixed(2)} s on the video's timeline` : `${(Tg - R.SCENE_STARTS[n]).toFixed(2)} s`),
      when = (Tg, spec) => (typeof spec === 'string' ? `'${spec}' (${sec(Tg)})` : sec(Tg));
    let crop = !!rig.crop,
      key = null;
    if (rig.kind === 'keys') {
      const K = rig.keys;
      let k = 0;
      while (k < K.length && T > K[k].t) k++;
      const a = K[Math.max(0, k - 1)],
        b = K[Math.min(K.length - 1, k)];
      crop = crop || a.crop || b.crop;
      key = b.lz > a.lz ? b : a.lz > b.lz ? a : b; // the crop is where the camera is closest
    }
    if (crop) return { crop: true, hint: '' };
    const st = stateOf(sc, host.scene(n), T, identity());
    if (!(st.zoom > 1 + REST_ZOOM) || rig.kind === 'none') return { crop: false, hint: '' };
    const where = chained
      ? `scene ${rig.head + 1}'s camera (its ${rig.move || 'keys'} runs on here by 'continue')`
      : key
        ? `${video ? "the video camera's key" : 'the key'} at ${when(key.t, key.spec)}`
        : `${video ? "the video's camera" : 'the camera'} ({ move: '${rig.move}', …, crop: true })`;
    return { crop: false, hint: `the camera crops it on purpose? add crop: true to ${where}` };
  }

  // the pixel matrices of one frame of one scene (reused: no allocation per frame)
  const MB = [1, 0, 0, 1, 0, 0],
    MC = [1, 0, 0, 1, 0, 0],
    FLAT = identity();
  /** The background's matrix for state st of scene sc → MB. */
  function bgMatrix(sc, st) {
    const p = sc.parallax,
      A = bgCentre(st, p, sc.A);
    if (sc.snap) {
      // a bitmap of whole art pixels: no roll, every art pixel a whole number of frame pixels, whole-pixel steps
      const flat = copy(FLAT, st);
      flat.rot = flat.sr = 0;
      let s = Math.pow(st.zoom, p) * Math.max(sc.cover, coverOf(flat, p, A, 0, 0, sc.frame));
      s = Math.ceil(s * sc.snap - 1e-6) / sc.snap;
      MB[0] = MB[3] = s;
      MB[1] = MB[2] = 0;
      MB[4] = Math.round(CX + st.sx - s * A[0]);
      MB[5] = Math.round(CY + st.sy - s * A[1]);
      return MB;
    }
    return matrix(st, p, MB, Math.max(sc.cover, coverOf(st, p, A, 0, 0, sc.frame)), A);
  }
  /** The content's matrix → MC (on a snapping style the world moves in whole art pixels). */
  function contentMatrix(sc, st) {
    matrix(st, 1, MC);
    if (sc.snap) {
      MC[4] = Math.round(MC[4] / sc.snap) * sc.snap;
      MC[5] = Math.round(MC[5] / sc.snap) * sc.snap;
    }
    return MC;
  }
  const apply = (ctx, m) => ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
  /** Clip ctx (at the frame's base transform) to the inside of a sheet's border m px deep. */
  function inside(ctx, m) {
    ctx.beginPath();
    ctx.rect(m, m, W - 2 * m, H - 2 * m);
    ctx.clip();
  }
  // Reel.camera.core.test: tests/browser/sheet_speed.py paints the whole sheet to compare; tests/browser/camera_guard.py
  // turns the safe guard off (Reel.camera.core.unguarded(true)) to see what the camera would do without it
  const TEST = { wholeSheet: false, noGuard: false };
  const BAND = 4; // px the framed sheet's own paint reaches inside its border, under the moving picture
  /**
   * Paint a framed sheet's border m px deep (and BAND px more) with paint(), not the whole frame: the moving picture
   * covers the rest, opaque. One even-odd clip (rect clips meeting inside a pixel would paint it twice). Skia rounds a
   * stroke's antialiased edge under a path clip a level apart now and then, so a line crossing the border may move by
   * a level or two — never more.
   */
  function border(ctx, m, paint) {
    const n = m + BAND;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.rect(n, n, W - 2 * n, H - 2 * n);
    ctx.clip('evenodd');
    paint();
    ctx.restore();
  }
  const ML = [1, 0, 0, 1, 0, 0]; // Reel.camera.layer's scratch (it runs per frame, per layer)

  // motion blur: where the world point now at the frame's centre was one shutter ago (frame px) → SM
  const PREV = identity(),
    MP = [1, 0, 0, 1, 0, 0],
    SM = [0, 0];
  let SMEAR = null; // the one scratch canvas the smear copies from (made once, resized only when the frame size changes)
  function travel(sc, S, T, M, cur) {
    const jump = (cur || sc.st).jump;
    stateOf(sc, S, T - sc.blur / 24, PREV);
    if ((PREV.jump || 0) !== (jump || 0)) {
      // a cut inside the shutter (a jump cut, another angle): film would not smear it
      SM[0] = SM[1] = 0;
      return SM;
    }
    matrix(PREV, 1, MP);
    const det = M[0] * M[3] - M[1] * M[2],
      ux = CX - M[4],
      uy = CY - M[5],
      px = (M[3] * ux - M[2] * uy) / det,
      py = (M[0] * uy - M[1] * ux) / det;
    SM[0] = MP[0] * px + MP[2] * py + MP[4] - CX;
    SM[1] = MP[1] * px + MP[3] * py + MP[5] - CY;
    return SM;
  }
  /**
   * A camera's motion blur, the way film has it: the layer painted so far, averaged over the path the frame travelled
   * during the shutter. Two passes of a box (n₁ taps d/n₁ apart, then n₂ taps d/(n₁n₂) apart) make n₁·n₂ evenly spaced
   * copies for the price of n₁ + n₂ — no ghost steps on text. Every copy lands on a whole device pixel: a copy at a
   * fractional offset is resampled (bilinear) and costs about six times as much on the CPU rasteriser, so the copies
   * are one device px apart instead (the box is as smooth, and a 76 px whip smear costs ≈ 25 ms instead of ≈ 95). Only a
   * fast move smears (a whip, a shake); a drift stays sharp. A pure function of T, like everything else.
   */
  function smear(ctx, sc, S, T, M) {
    const d = travel(sc, S, T, M),
      len = Math.hypot(d[0], d[1]);
    if (!(len >= BLUR_PX)) return;
    const src = ctx.canvas,
      k = src.width / W,
      m = Math.min(BLUR_TAPS * BLUR_TAPS, Math.ceil(len * k)), // a copy every device px
      n1 = Math.min(BLUR_TAPS, Math.ceil(Math.sqrt(m))),
      n2 = Math.min(BLUR_TAPS, Math.ceil(m / n1));
    if (!SMEAR) SMEAR = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(src.width, src.height) : root.document.createElement('canvas');
    if (SMEAR.width !== src.width || SMEAR.height !== src.height) {
      SMEAR.width = src.width;
      SMEAR.height = src.height;
    }
    const c = SMEAR.getContext('2d');
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (sc.frame) {
      // the sheet's border is on the lens: it does not travel, so it does not smear
      ctx.beginPath();
      ctx.rect(sc.frame * k, sc.frame * k, (W - 2 * sc.frame) * k, (H - 2 * sc.frame) * k);
      ctx.clip();
    }
    pass(ctx, c, src, d, k, n1, 1 / n1);
    pass(ctx, c, src, d, k, n2, 1 / (n1 * n2));
    ctx.restore();
  }
  /** One box pass: n copies `step`·d apart (on whole device px), averaged at equal shares onto ctx (the scratch holds the layer before it). */
  function pass(ctx, c, src, d, k, n, step) {
    if (n < 2) return;
    c.globalCompositeOperation = 'copy';
    c.drawImage(src, 0, 0);
    for (let j = 1; j < n; j++) {
      ctx.globalAlpha = 1 / (j + 1); // tap j joins the average of the j before it at an equal share
      ctx.drawImage(c.canvas, Math.round(d[0] * k * step * j), Math.round(d[1] * k * step * j)); // a whole-px blit: no resampling
    }
  }

  // ── validation (the build's node probe: no canvas, no marks) ────────────
  const TEXTY = new Set('label note badge title value unit prefix suffix when sourceLabel axis vs text heading'.split(' '));
  /** The words a scene's blocks will put on screen (for a target check without a picture), and whether code may add more. */
  function sceneTexts(sc) {
    const out = [];
    let open = typeof sc.draw === 'function' || typeof sc.setup === 'function';
    const walk = (o, key) => {
      if (typeof o === 'string') {
        if (TEXTY.has(key)) out.push(norm(o));
      } else if (typeof o === 'number') {
        if (key === 'to' || key === 'value') open = true; // a number becomes text by its block's own formatting
      } else if (typeof o === 'function') open = true;
      else if (Array.isArray(o)) o.forEach(x => walk(x, key));
      else if (o && typeof o === 'object') for (const k of Object.keys(o)) walk(o[k], k);
    };
    for (const b of Array.isArray(sc.blocks) ? sc.blocks : sc.block ? [sc.block] : []) walk(b, '');
    return { texts: out, open, blocks: (Array.isArray(sc.blocks) ? sc.blocks : sc.block ? [sc.block] : []).map(b => b && b.type), actor: !!sc.actor };
  }
  /** A static check of a string / object target against what a scene will show; '' when it may well be there. */
  function staticTarget(t, sc) {
    if (Array.isArray(t)) return '';
    const s = sceneTexts(sc);
    if (t && typeof t === 'object') {
      if (t.block != null) {
        const ok = typeof t.block === 'string' ? s.blocks.includes(t.block) : t.block <= s.blocks.length;
        return ok || s.open
          ? ''
          : `there is no block ${quote(t.block)} — the scene has ${s.blocks.length ? s.blocks.map((b, n) => `${n + 1}: ${b}`).join(', ') : 'no blocks'}`;
      }
      t = t.text != null ? t.text : null;
      if (t == null) return '';
    }
    if (KINDS.includes(t) || s.open) return '';
    const want = norm(t);
    if (s.texts.some(x => x === want || x.includes(want))) return '';
    if (/^[a-z][\w-]*$/.test(t) && !s.blocks.length) return ''; // a kind an S.mark may report
    return `no label says ${quote(t)} and it is not a mark kind (${KINDS.join(', ')}) — the scene's labels: ${s.texts.length ? s.texts.map(x => quote(x)).join(', ') : 'none'}`;
  }
  /** Every target a parsed spec names: [[target, path]]. */
  function targetsOf(ps, where) {
    const out = [];
    if (ps.opts.origin != null && !Array.isArray(ps.opts.origin)) out.push([ps.opts.origin, `${where}.origin`, ps.opts.from]); // aimed when the move starts
    if (ps.keys)
      ps.keys.forEach((row, n) => {
        const p = Array.isArray(row) && row[1];
        if (p && p.look != null) out.push([p.look, `${where}[${n}].look`, row[0]]);
        if (p && p.frame != null) out.push([p.frame, `${where}[${n}].frame`, row[0]]);
      });
    return out;
  }

  const def = R.extend({
    id: 'camera',
    order: 20,
    about:
      'the virtual camera above every 2D scene: named moves (push-in pull-out drift orbit rise descend tilt-up static handheld whip settle), keyframes aimed at marks (look, frame), shake, `continue` across a cut; the background moves at `bgParallax` and never shows an edge, the title and captions stay put. `Reel.camera.at(T)`, `S.cam`',
    keys: { scene: ['camera'], video: ['camera'], meta: ['motion', 'loop'] },
    MOVES,
    STYLES,
    // the vocabulary, for the generated catalog in CLAUDE.md
    catalog: [
      {
        title: 'Camera moves (`camera:` on a scene, or the video with global times)',
        columns: ['move', 'amount', 'ease', 'what it does'],
        rows: Object.entries(MOVES).map(([n, m]) => [n, m.amount ? String(m.amount) : '—', m.ease === 'spring' ? 'spring' : m.ease, m.about]),
      },
      {
        title: 'Camera keys',
        columns: ['key', 'what it does'],
        rows: [
          [
            'move, amount, ease, from, to',
            "a named move, how far, its curve and when (default: the scene's whole time on screen; whip, settle and tilt-up are short gestures from `from`)",
          ],
          [
            'origin',
            "push-in / pull-out / settle zoom about it, orbit circles it: a target — 'figure', a label's text, { block: 1 }, [x, y] (default: the middle of the stage)",
          ],
          ['dir', 'drift, whip: left right up down · orbit: left right'],
          [
            'keys / [[time, { x, y, zoom, rot, look, frame, fill }, ease], …]',
            'keyframes: x, y the world point at the frame centre, zoom 0.5…4 (1 = as authored), rot in degrees; look aims at a target, frame aims and zooms so it fills `fill` (0.7) of the frame width; the ease shapes the segment into the key',
          ],
          ['shake', '[[time, strength 0…1, seconds], …] — seeded, decaying, the same every render; video-level shakes add to every scene'],
          ['bgParallax', "the background's share of the travel (default 0.35): it is scaled just enough that its edge never shows"],
          ["'continue'", "the previous scene's move runs on through this scene at the same speed: one gesture, continuous over the cut"],
          ['seed', 'varies the handheld sway and the shakes'],
          ['blur', 'motion blur on fast moves (whips, shakes): the shutter, 0…1 of a 1/24 s frame (default 0.5); false for none'],
          ['focus', "on a key: where the scene's `lens` focuses from there (a rack focus, eased like the key) — a depth 0…3, 'figure' or a plane's id (modules/multiplane.js); the camera itself does not move for it"],
          [
            'crop',
            "true: the camera crops on purpose — on a key (`[1.5, { zoom: 4, look: 'figure', crop: true }]`) for the moves into and out of it, on the camera object for all of it. The layout QA then lets a figure leave the frame and the safe zones (and lie under the title and captions once it has); text is never exempt",
          ],
          ['pulse', "`0.03` or { amount, sub: 'beat' | 'bar' | 'half' | 'onset', decay, attack }: the zoom punches in on the music's pulse (Reel.beats.drive; at most 0.3 either way: a negative one pulls out on the beat); on the video's camera it pulses every scene without a pulse of its own. Needs a beat grid"],
        ],
        example: [
          "camera: 'push-in'",
          "camera: { move: 'whip', from: '@boom-0.2', dir: 'left' }",
          "camera: [['@start', { zoom: 1 }], ['@drops', { frame: 'figure', fill: 0.45 }, 'ioCubic'], ['@end', { look: 'tiny drops', zoom: 1.3 }]]",
          "camera: { move: 'static', shake: [['@boom', 0.8, 0.6]] }",
          "camera: [['@start', { zoom: 1 }], ['@sun', { zoom: 4, look: 'figure', crop: true }, 'ioCubic']]   // a crop on purpose",
          '',
          '// the layout QA judges the frame the viewer sees: a label the camera carries into a margin is an error at that time',
        ].join('\n'),
      },
      {
        title: 'Camera and the styles (a style module can say it itself: `camera: { decorate, bgParallax, snap, bitmap, frame }`)',
        columns: ['style', 'decorate', 'what its decoration is'],
        rows: Object.entries(STYLES).map(([n, s]) => [
          n,
          s.decorate === 'world' ? 'in the world' : 'on the lens',
          s.why +
            (s.frame ? ` · on the lens too: ${s.sheet} (${s.frame} px); only the picture inside it moves` : '') +
            (s.bgParallax === 1 ? ' · the shot is the whole picture: a shake moves all of it (bgParallax 1); its own lens makes the moves' : '') +
            (s.snap
              ? ` · moves in whole ${s.snap}-px art pixels, its 1× plate scaled nearest-neighbour; never rolls, never smears`
              : s.bitmap
                ? ' · baked at 1×: soft past 2× zoom'
                : ''),
        ]),
      },
    ],
    /** Reel.camera.at(T, i?) → { x, y, zoom, rot, sx, sy, sr, shake, hx, hy, hz (the hand on the content alone) }: scene i's camera at global T (default: the scene that owns T). */
    at(T, i) {
      if (!host.ready()) throw new Error('Reel.camera.at: the player is not ready — ask while a frame is drawn, or after boot');
      return stateAt(T, i);
    },
    /**
     * Reel.camera.describe(T, i?) → what scene i's camera does to the world at global T, as a clause for a layout finding
     * ("the camera (whip from 0.80 s, dir right) has the world 486 px to the right at this time; the whip lands at 1.35 s"),
     * or '' while the world is where it was authored. reely check asks it only when a finding exists.
     */
    describe(T, i) {
      return host.ready() ? describe(T, i) : '';
    },
    /**
     * Reel.camera.crop(T, i?) → { crop, hint } or null (no camera in that scene): whether the camera crops on purpose at
     * global T (`crop: true` on the camera or on a key next to T), and otherwise — while it is zoomed in — the sentence
     * that tells the author how to say so. reely check asks it with describe(), only when a finding exists.
     */
    crop(T, i) {
      return host.ready() ? cropOf(T, i) : null;
    },
    /** Reel.camera.modify(id, fn(state, T, S) → state): add energy to every scene's camera (null removes it). */
    modify(id, fn) {
      if (typeof id !== 'string' || !id) throw new Error('Reel.camera.modify(id, fn): id must be a name');
      if (fn == null) MODS.delete(id);
      else if (typeof fn !== 'function')
        throw new Error(`Reel.camera.modify('${id}', fn): fn(state, T, S) must be a function that returns the state`);
      else MODS.set(id, fn);
      if (rigs) rigs = null; // scenes without a camera get one now (or lose it)
    },
    /** The layer matrix [a, b, c, d, e, f] of scene S right now at `depth` (1 = content, 0 = screen), in frame coordinates. */
    matrix(S, depth) {
      return matrix(camOf(S), depth == null ? 1 : depth, [1, 0, 0, 1, 0, 0]);
    },
    /** Put ctx (a frame context) at `depth` of scene S's camera: for layers that live at their own distance (tracks). */
    layer(ctx, S, depth) {
      const s = ctx.__scale || 1,
        m = matrix(camOf(S), depth == null ? 1 : depth, ML);
      ctx.setTransform(s * m[0], s * m[1], s * m[2], s * m[3], s * m[4], s * m[5]);
    },
    /** The parts of the camera that are pure maths — for tests and for modules that build on them. */
    core: {
      test: TEST,
      parse,
      compile,
      pose,
      shakeAt,
      shakeBound,
      coverOf,
      bgCentre,
      matrix,
      resolveTarget,
      targetProblem,
      staticTarget,
      settleK,
      identity,
      traits,
      /** The player side without a page (tests): set the video and what the player would answer, then ask core.at(T, i). */
      session(video, answers) {
        env.video = video;
        env.meta = (answers && answers.meta) || {};
        env.loop = env.meta.loop === 'on';
        env.sig = null;
        Object.assign(host, answers || {});
        if (answers && !answers.marksAt) host.marksAt = i => host.marks(i); // a session that gives one layout gives it at every time
        rigs = null;
        videoRig = undefined;
      },
      at: (T, i) => stateAt(T, i),
      describe,
      crop: cropOf,
      /** Scene i's compiled camera (rig, shakes, parallax, blur, cover…), or null. */
      rig: i => rigOf(i),
      /** How far (frame px) the frame travels during scene i's shutter at T — the smear's length (0: left sharp). */
      /** The safe guard at global T in scene i: the share of the camera's departure from the authored framing it kept (1: all of it). */
      guard(T, i) {
        const n = i == null ? R.sceneAt(clamp(T, 0, R.DURATION)) : i,
          sc = rigOf(n);
        if (!sc) return 1;
        stateOf(sc, host.scene(n), T, identity());
        return sc.lam;
      },
      GUARD,
      /** Tests only: the camera without its safe guard (true) or with it (false). */
      unguarded(on) {
        TEST.noGuard = !!on;
        rigs = null;
      },
      smearAt(T, i) {
        const sc = rigOf(i);
        if (!sc || !sc.blur) return 0;
        const S = host.scene(i),
          st = stateOf(sc, S, T, identity()),
          d = travel(sc, S, T, contentMatrix(sc, st), st),
          len = Math.hypot(d[0], d[1]);
        return len >= BLUR_PX ? len : 0;
      },
      /** Scene i's background: its matrix and the cover it was given, at global T. */
      background(T, i) {
        const sc = rigOf(i);
        if (!sc) return null;
        const st = stateOf(sc, host.scene(i), T, identity());
        return { matrix: bgMatrix(sc, st).slice(), cover: sc.cover, parallax: sc.parallax, state: st };
      },
    },
    /**
     * What record.py's scene cache must know about scene i beyond the scene's own definition: '' for a video without a
     * camera (its fingerprints stay as they were), else every camera, the cuts that set where a move ends, and — when the
     * video-level camera aims at marks — the scenes it reads them from.
     */
    /**
     * A //@loop on video's seam, from the camera's side: [{ layer, what }] for the video-level camera when its pose (or a
     * shake of its own) just before the end is not its pose at 0 — the wrap would jump there. A scene's own camera is
     * cut away from at the wrap like at any cut, so it need not close. [] when the camera closes or there is none.
     */
    closes() {
      const out = [],
        D = R.DURATION,
        vr = videoLevel();
      if (!vr) return out;
      const a = identity(),
        b = identity();
      pose(vr, D - 1e-6, a);
      pose(vr, 0, b);
      if (vr.shakes.length) {
        shakeAt(vr.shakes, D - 1e-6, a);
        shakeAt(vr.shakes, 0, b);
      }
      const r = v => +v.toFixed(3),
        dx = Math.hypot(a.x + a.sx - b.x - b.sx, a.y + a.sy - b.y - b.sy),
        dz = Math.abs(a.zoom - b.zoom),
        dr = Math.abs(a.rot + a.sr - b.rot - b.sr);
      if (dx > 0.5 || dz > 1e-3 || dr > 0.02)
        out.push({
          layer: "the video's camera",
          what: `it ends at zoom ${r(a.zoom)}, centre [${r(a.x + a.sx)}, ${r(a.y + a.sy)}], rot ${r(a.rot + a.sr)}° and starts at zoom ${r(b.zoom)}, [${r(b.x + b.sx)}, ${r(b.y + b.sy)}], ${r(b.rot + b.sr)}° — the wrap jumps: end on the first key's pose (keys that return), use a move that cycles (handheld), or move the camera per scene`,
        });
      return out;
    },
    fingerprint(i) {
      const v = env.video || R._video || {},
        cams = (v.scenes || []).map((s, k) => (s && typeof s === 'object' ? (k ? s.camera : cameraOf(0)) : undefined));
      if (v.camera == null && cams.every(c => c == null)) return '';
      const looks = /"(look|frame|origin)"/.test(JSON.stringify(v.camera || null))
        ? JSON.stringify(v.scenes, (k, x) => (typeof x === 'function' ? String(x) : x))
        : '';
      let cuts = [];
      try {
        cuts = (v.scenes || []).map((_, k) => (k ? host.cut(k) : 0));
      } catch (e) {
        cuts = []; // before boot the cuts follow from the scenes, which are in the fingerprint already
      }
      return JSON.stringify(['camera', i, v.camera || null, cams, cuts, looks]);
    },

    boot(e) {
      env.meta = e.meta || {};
      env.style = e.style;
      env.video = e.video;
      env.loop = env.meta.loop === 'on';
      env.sig = signature(e.style);
      rigs = null;
      videoRig = undefined;
      // a bitmap style pushed far: the pictures were baked at 1×. A warning (reely check prints it), not an error.
      const tr = traits(e.style),
        max = maxZoom(e.video);
      if (tr.bitmap && max > 2 && root.console)
        root.console.warn(
          `camera: the ${e.style.id} style bakes its pictures at 1× — the camera zooms to ${max.toFixed(2)}× here, where they turn soft${tr.snap ? ' (its art pixels stay whole: the plate is scaled nearest-neighbour)' : ''}. Keep the zoom at 2× or below in this style, or accept the softness`,
        );
    },
    scene(S) {
      Object.defineProperty(S, 'cam', { get: () => camOf(S), configurable: true, enumerable: false });
    },
    world(ctx, S, local, draw) {
      const sc = rigOf(S.i);
      if (!sc) return false; // no camera: the engine paints the scene exactly as before
      const st = stateOf(sc, S, clockOf(S), sc.st);
      sc.T = clockOf(S);
      // the sheet's border is on the lens: whatever the camera moves stays inside it — the background always (it is
      // scaled to cover the frame), and the content and a world decoration in a scene whose camera moves the world
      // (an actor's entrance, a block, a track slide under the border, not over the paper margin). A scene whose camera
      // never moves paints exactly as without one. The title, the captions and the hud are painted after: on top.
      const z0 = ctx.__zoom; // live shadows and blur filters read it (Reel.shadow, Reel.setBlur): a glow zooms with the world
      try {
        ctx.save();
        if (sc.frame) {
          // a sheet with a border of its own (a print's margin, a panel's rule): the sheet as authored, then the moving
          // picture clipped to the inside of the border. The sheet as authored only shows in the border, so it is painted
          // there alone (and BAND px further in, where the moving picture paints over it, opaque), not over the whole frame
          // only to be covered again.
          if (TEST.wholeSheet) draw.background();
          else border(ctx, sc.frame, draw.background);
          inside(ctx, sc.frame);
        }
        const B = bgMatrix(sc, st);
        apply(ctx, B);
        ctx.__zoom = Math.hypot(B[0], B[1]);
        if (sc.snap) ctx.imageSmoothingEnabled = false;
        ctx.__camBg = B; // a style that paints layers at their own depths (isometric: the ground moves with the content) reads the matrix it is painted under
        try {
          draw.background();
        } finally {
          delete ctx.__camBg;
        }
        ctx.restore();
        const M = contentMatrix(sc, st),
          T = sc.T,
          clip = sc.frame && sc.moves;
        ctx.save();
        if (clip) inside(ctx, sc.frame);
        apply(ctx, M);
        ctx.__zoom = Math.hypot(M[0], M[1]);
        draw.content();
        ctx.restore();
        if (sc.blur && !sc.decorWorld) smear(ctx, sc, S, T, M);
        ctx.save();
        if (sc.decorWorld) {
          if (clip) inside(ctx, sc.frame);
          apply(ctx, M);
        } else ctx.__zoom = z0; // a hud decoration is on the lens: its glows keep the frame's size
        draw.decorate();
        ctx.restore();
        if (sc.blur && sc.decorWorld) smear(ctx, sc, S, T, M);
      } finally {
        if (z0 === undefined) delete ctx.__zoom;
        else ctx.__zoom = z0;
      }
    },
    validate(video, e) {
      const out = [],
        scenes = Array.isArray(video && video.scenes) ? video.scenes : [],
        st = e.style || null,
        styleId = st && st.id,
        timeOk = (spec, i, path) => {
          try {
            if (i == null) e.timeAt(spec);
            else e.timeOf(i, spec);
            return true;
          } catch (err) {
            // the same line the build's anchor audit would write, so it is said once
            out.push(`${path}: ${String(err.message).replace(/^scene \d+: /, '')}`);
            return false;
          }
        };
      const check = (spec, i, sc) => {
        const where = i == null ? 'camera' : `scene ${i + 1}: camera`,
          path = i == null ? 'camera' : `scene ${i + 1} camera`,
          { spec: ps, problems } = parse(spec, where, i == null ? 'video' : 'scene');
        out.push(...problems);
        if (problems.length) return null;
        if (styleId === 'realistic' && (ps.kind === 'keys' || (ps.kind === 'move' && ps.move !== 'static')))
          out.push(
            `${where}: a realistic scene moves its own lens — write the move in the shot (shot: '… slow push-in …' or shot: { camera: { move: 'push-in' } }); the 2D camera here may only shake: camera: { move: 'static', shake: [[…]] }`,
          );
        // times: each must resolve (and keyframes must run forward)
        const T = [];
        if (ps.opts.from != null) timeOk(ps.opts.from, i, `${path}.from`);
        if (ps.opts.to != null) timeOk(ps.opts.to, i, `${path}.to`);
        if (ps.opts.from != null && ps.opts.to != null) {
          try {
            const a = i == null ? e.timeAt(ps.opts.from) : e.timeOf(i, ps.opts.from),
              b = i == null ? e.timeAt(ps.opts.to) : e.timeOf(i, ps.opts.to);
            if (!(b > a))
              out.push(
                `${where}: the move runs from ${quote(ps.opts.from)} (${a.toFixed(2)} s) to ${quote(ps.opts.to)} (${b.toFixed(2)} s) — \`to\` must come after \`from\``,
              );
          } catch (err) {
            /* reported above */
          }
        }
        ps.shake.forEach((row, n) => timeOk(row[0], i, `${path}.shake[${n}][0]`));
        if (ps.keys)
          ps.keys.forEach((row, n) => {
            const p = `${path}${Array.isArray(spec) ? '' : '.keys'}[${n}][0]`;
            if (timeOk(row[0], i, p)) T.push([i == null ? e.timeAt(row[0]) : e.timeOf(i, row[0]), row[0]]);
          });
        for (let n = 1; n < T.length; n++)
          if (T[n][0] < T[n - 1][0])
            out.push(
              `${where}: the key at ${quote(T[n][1])} (${T[n][0].toFixed(2)} s) comes before the key above it (${quote(T[n - 1][1])}, ${T[n - 1][0].toFixed(2)} s) — keys run in time order`,
            );
        // targets, as far as a scene can be read without drawing it (the rest is checked on its first frame)
        for (const [t, tp, when] of targetsOf(ps, where)) {
          let k = i;
          if (k == null) {
            let Tg;
            try {
              Tg = clamp(e.timeAt(when == null ? 0 : when), 0, e.DURATION);
            } catch (err) {
              continue; // its time is reported above
            }
            k = 0;
            while (k + 1 < e.STARTS.length && e.STARTS[k + 1] <= Tg) k++;
          }
          const s = k != null && scenes[k] && typeof scenes[k] === 'object' ? scenes[k] : null,
            why = s && staticTarget(t, s);
          if (why)
            out.push(
              `${tp}: ${quote(t)} — ${why}${i == null ? ` (scene ${k + 1}, where the key's time falls)` : ''}. Aim at a mark kind, a label's text, { block: n } or [x, y]`,
            );
        }
        if (sc && /\.still\s*\(/.test(String(sc.draw || '') + String(sc.setup || '')))
          out.push(
            `${where}: this scene bakes its background into S.still's plate, so the camera would move the background with the content (no parallax, and an edge would show) — take the camera off this scene, or draw it without S.still`,
          );
        return problems.length ? null : ps;
      };
      if (video && video.camera != null) check(video.camera, null, null);
      let head = null; // the camera a 'continue' carries on: { ps, i } (ps null: it has problems of its own, said already)
      const moves = Object.keys(MOVES)
        .filter(m => !SHORT.has(m))
        .join(', ');
      scenes.forEach((sc, i) => {
        const cam = sc && typeof sc === 'object' ? sc.camera : null;
        if (cam == null) return (head = null);
        const ps = check(cam, i, sc);
        if (!ps || ps.kind !== 'continue') return (head = ps && ps.kind === 'continue' ? head : { ps, i });
        const h = head && head.ps,
          n = head && head.i + 1;
        if (i === 0) out.push(`scene 1: camera 'continue' — the first scene has nothing before it to continue: give it a move ('push-in', …)`);
        else if (!head)
          out.push(
            `scene ${i + 1}: camera 'continue' — scene ${i} has no camera of its own to continue${video.camera != null ? ' (the video-level camera already runs through both scenes: leave camera out here)' : ''}: give scene ${i} a move ('push-in', …), or write one here`,
          );
        else if (!h)
          return; // the head's own problem is reported
        else if (h.kind === 'none')
          out.push(
            `scene ${i + 1}: camera 'continue' — scene ${n}'s camera only shakes, there is no move to carry on: give scene ${n} a move, or write { move: 'static', shake: [[…]] } here`,
          );
        else if (h.kind === 'move' && h.opts.to != null)
          out.push(
            `scene ${i + 1}: camera 'continue' — scene ${n}'s ${h.move} ends at its \`to\` (${quote(h.opts.to)}), so there is nothing left to carry over the cut: leave \`to\` out on scene ${n}`,
          );
        else if (h.kind === 'move' && SHORT.has(h.move))
          out.push(
            `scene ${i + 1}: camera 'continue' — scene ${n}'s ${h.move} is a gesture that lands; 'continue' carries a move that runs to the end of its scene (${moves}) or keyframes`,
          );
      });
      return out;
    },
  });
  /** The largest zoom a video's cameras reach, as far as can be told without targets (frame: assumes the fill). */
  function maxZoom(video) {
    let z = 1;
    const one = spec => {
      const { spec: ps } = parse(spec, '', 'scene');
      if (ps.kind === 'move') {
        const a = ps.opts.amount != null ? ps.opts.amount : MOVES[ps.move].amount;
        if (ps.move === 'push-in' || ps.move === 'pull-out' || ps.move === 'settle') z = Math.max(z, 1 + a);
      } else if (ps.keys) for (const row of ps.keys) if (row && row[1] && num(row[1].zoom)) z = Math.max(z, row[1].zoom);
    };
    if (!video) return z;
    if (video.camera != null) one(video.camera);
    for (const sc of video.scenes || []) if (sc && typeof sc === 'object' && sc.camera != null) one(sc.camera);
    return z;
  }
  R.camera = def;
})(typeof window !== 'undefined' ? window : globalThis);
