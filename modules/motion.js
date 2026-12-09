/* modules/motion.js — motion signatures: how a style moves (//@motion), S.move and the Reel.motion primitives */
/**
 * A MOTION SIGNATURE is how a material moves: cut paper slides and stops dead, rubber overshoots, ink flows, pixels step,
 * film is heavy and slow. Every style has one (SIGNATURES below; a style module may declare its own `motion: { … }`).
 *
 *   //@motion classic        the default: exactly the engine's historic motion (an outBack pop for everything)
 *   //@motion style          blocks, the actor, tracks' entrances and the camera move by the video's own style
 *   //@motion noir           …or borrow another style's signature
 *   motion: { overshoot: 0 } video-level key next to `scenes`: overrides single fields of the active signature (without
 *                            //@motion it means //@motion style; with //@motion classic it is a build error)
 *
 * THE FIELDS (every one optional in a style's or the video's `motion`; the rest come from the style's table row)
 *   ease          the curve the travel follows ('outQuart', any Reel.ease name but 'spring')
 *   enter         seconds an entrance takes (the classic pop: 0.5) — the blocks' pops, the actor (0.7 × enter / 0.5),
 *                 a track's entrance (0.45 × enter / 0.5). A block's `land` counts back from the longer entrance
 *   exit          seconds an exit takes (a track's default exit; classic 0.35)
 *   overshoot     how far past rest it travels, 0…0.6 of the move (0: it stops dead)
 *   anticipation  how far it first moves the wrong way, 0…0.5 of the move (a wind-up in the first 20 % of the time)
 *   settle        the share of the entrance spent coming back to rest after an overshoot (0…0.8: a damped swing);
 *                 0 with an overshoot: one clean back-curve (outBack with that overshoot)
 *   follow        seconds an attached part trails the one before it (S.move's `part`), 0…0.5
 *   twos          false · true (= 2) · 2 · 3: entrances and S.move step on twos / threes (held //@fps frames); the
 *                 camera, the captions and the transitions always run on ones
 *   stagger       a factor on the blocks' default stagger between items (1: as fitted to the scene)
 *   entrance      what a pop looks like: pop (scale up + fade) · rise (slides up + fades) · fade (a slow fade, almost no
 *                 scale) · bloom (spreads out like ink) · stamp (pressed down onto the page) · step (scales in, no fade:
 *                 sprites have no alpha) · flicker (a tube striking: on, off, on)
 *   camera        { ease, amount }: the camera's named moves take this ease and amount (as a push-in's amount) unless
 *                 the scene says its own (modules/camera.js reads it)
 *
 * PRIMITIVES (pure functions; k is linear progress 0…1, t seconds)
 *   Reel.motion.shape(k, sig)          the signature's curve: 0 → 1 with its anticipation, overshoot and settle
 *   Reel.motion.anticipate(k, amount = 0.15, ease = 'outCubic')   a wind-up the wrong way, then the travel
 *   Reel.motion.overshoot(k, amount = 0.12, settle = 0.35, ease = 'outCubic')   past the target and back to rest
 *   Reel.motion.follow(fn, t, { lag = 0.12, swing = 0.35 })   follow-through: fn(t) as an attached part sees it — late,
 *                                      and swinging past where the lead stops (a damped response; pure in t)
 *   Reel.motion.arc(k, x0, y0, x1, y1, bend = 0.2) → [x, y]   living things move on arcs: a bow of `bend` × the distance
 *   Reel.motion.hold(t, n = 2, fps)    time on twos (threes…): held for n frames of //@fps (24) — what it moves steps
 *   Reel.motion.signature(id)          the normalised signature of a style id (the active one, overrides included)
 *   Reel.motion.sig()                  the active signature, or null under //@motion classic
 *   S.move(at, opts) → { k, x, y, scale, rot, alpha }   an entrance starting at `at` (seconds or '@word'), shaped by the
 *                                      active signature (classic: the historic pop): offsets FROM REST — x, y, rot add, scale
 *                                      multiplies; k the shaped progress. opts: from { x, y, scale, rot } (default by the
 *                                      signature's entrance), dur, ease, overshoot, anticipation, settle, twos, part (n:
 *                                      the n-th attached part — later by n × follow, swinging further), arc (bend of x/y)
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const { clamp, lerp, PI } = R;
  const quote = v => JSON.stringify(v),
    num = v => typeof v === 'number' && isFinite(v),
    plain = v => !!v && typeof v === 'object' && !Array.isArray(v),
    smooth = k => k * k * (3 - 2 * k);
  const WIND = 0.2, // the share of the entrance an anticipation winds up in
    POP_FROM = 0.72; // the classic pop's starting scale (blocks.js text(), tracks' 'pop')

  /** What a pop looks like in each kind of entrance (the catalog prints this). */
  const ENTRANCES = {
    pop: 'scales up from 0.72 and fades in quickly (the historic pop)',
    rise: 'slides up into place and fades in',
    fade: 'a slow fade with almost no scale',
    bloom: 'spreads out from 0.9 like ink soaking in',
    stamp: 'pressed down onto the page from 1.28',
    step: 'scales in with no fade (a sprite has no alpha)',
    flicker: 'a tube striking: on, off, on, then steady',
  };
  const FLICKER = [0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1, 1]; // flicker's on / off pattern over the first two thirds of the entrance

  const CLASSIC = { ease: 'outBack', enter: 0.5, exit: 0.35, overshoot: 0, anticipation: 0, settle: 0, follow: 0.1, twos: false, stagger: 1, entrance: 'pop', camera: null };
  /**
   * Every style's signature. The camera's amount is a push-in's (0.08 is the engine's default): a slow tight style moves
   * less, a loud one more. A style module's own `motion: { … }` wins field by field.
   */
  const SIGNATURES = {
    flat: { ease: 'outCubic', enter: 0.45, exit: 0.3, overshoot: 0.16, anticipation: 0.06, settle: 0.42, follow: 0.08, twos: false, stagger: 0.9, entrance: 'pop', camera: { ease: 'ioCubic', amount: 0.09 } },
    glossy: { ease: 'outCubic', enter: 0.5, exit: 0.32, overshoot: 0.22, anticipation: 0.08, settle: 0.5, follow: 0.1, twos: false, stagger: 1, entrance: 'pop', camera: { ease: 'ioSine', amount: 0.08 } },
    watercolor: { ease: 'outSine', enter: 0.95, exit: 0.6, overshoot: 0, anticipation: 0, settle: 0, follow: 0.18, twos: false, stagger: 1.3, entrance: 'bloom', camera: { ease: 'ioSine', amount: 0.06 } },
    papercut: { ease: 'outQuart', enter: 0.55, exit: 0.35, overshoot: 0, anticipation: 0.04, settle: 0, follow: 0.07, twos: false, stagger: 1, entrance: 'rise', camera: { ease: 'ioQuart', amount: 0.07 } },
    origami: { ease: 'outQuart', enter: 0.6, exit: 0.38, overshoot: 0.06, anticipation: 0.05, settle: 0, follow: 0.1, twos: false, stagger: 1.1, entrance: 'rise', camera: { ease: 'ioCubic', amount: 0.07 } },
    neon: { ease: 'outExpo', enter: 0.5, exit: 0.3, overshoot: 0.04, anticipation: 0, settle: 0, follow: 0.06, twos: false, stagger: 0.9, entrance: 'flicker', camera: { ease: 'ioSine', amount: 0.09 } },
    retro: { ease: 'outCubic', enter: 0.5, exit: 0.33, overshoot: 0.12, anticipation: 0.06, settle: 0, follow: 0.1, twos: 2, stagger: 1, entrance: 'pop', camera: { ease: 'ioCubic', amount: 0.07 } },
    halftone: { ease: 'outExpo', enter: 0.42, exit: 0.26, overshoot: 0.24, anticipation: 0.14, settle: 0.4, follow: 0.08, twos: 2, stagger: 0.8, entrance: 'pop', camera: { ease: 'ioQuart', amount: 0.1 } },
    woodcut: { ease: 'outQuart', enter: 0.6, exit: 0.4, overshoot: 0.04, anticipation: 0, settle: 0, follow: 0.12, twos: 2, stagger: 1.15, entrance: 'stamp', camera: { ease: 'ioCubic', amount: 0.06 } },
    pixel: { ease: 'outQuad', enter: 0.42, exit: 0.25, overshoot: 0.12, anticipation: 0, settle: 0, follow: 0.08, twos: 3, stagger: 0.85, entrance: 'step', camera: { ease: 'ioQuad', amount: 0.08 } },
    dotmatrix: { ease: 'outQuart', enter: 0.5, exit: 0.3, overshoot: 0, anticipation: 0, settle: 0, follow: 0.08, twos: 2, stagger: 0.9, entrance: 'step', camera: { ease: 'ioCubic', amount: 0.07 } },
    chalkboard: { ease: 'outQuad', enter: 0.6, exit: 0.4, overshoot: 0.05, anticipation: 0.05, settle: 0, follow: 0.12, twos: 2, stagger: 1.1, entrance: 'fade', camera: { ease: 'ioSine', amount: 0.06 } },
    blueprint: { ease: 'ioCubic', enter: 0.6, exit: 0.4, overshoot: 0, anticipation: 0, settle: 0, follow: 0.1, twos: false, stagger: 1.1, entrance: 'fade', camera: { ease: 'ioCubic', amount: 0.06 } },
    stainedglass: { ease: 'ioSine', enter: 0.85, exit: 0.55, overshoot: 0, anticipation: 0, settle: 0, follow: 0.15, twos: false, stagger: 1.25, entrance: 'bloom', camera: { ease: 'ioSine', amount: 0.05 } },
    noir: { ease: 'outQuart', enter: 0.95, exit: 0.6, overshoot: 0, anticipation: 0, settle: 0, follow: 0.16, twos: false, stagger: 1.4, entrance: 'fade', camera: { ease: 'ioQuart', amount: 0.045 } },
    space: { ease: 'outQuint', enter: 0.8, exit: 0.5, overshoot: 0, anticipation: 0, settle: 0, follow: 0.14, twos: false, stagger: 1.2, entrance: 'rise', camera: { ease: 'ioSine', amount: 0.07 } },
    thermal: { ease: 'outExpo', enter: 0.55, exit: 0.3, overshoot: 0, anticipation: 0, settle: 0, follow: 0.05, twos: 2, stagger: 0.8, entrance: 'fade', camera: { ease: 'ioQuad', amount: 0.04 } },
    three3d: { ease: 'outCubic', enter: 0.55, exit: 0.35, overshoot: 0.12, anticipation: 0.04, settle: 0.4, follow: 0.1, twos: false, stagger: 1, entrance: 'pop', camera: { ease: 'ioSine', amount: 0.08 } },
    realistic: { ease: 'outQuint', enter: 0.8, exit: 0.5, overshoot: 0, anticipation: 0, settle: 0, follow: 0.15, twos: false, stagger: 1.2, entrance: 'fade', camera: { ease: 'ioSine', amount: 0.06 } },
    isometric: { ease: 'outQuart', enter: 0.5, exit: 0.3, overshoot: 0.1, anticipation: 0, settle: 0.3, follow: 0.08, twos: false, stagger: 0.95, entrance: 'rise', camera: { ease: 'ioCubic', amount: 0.07 } },
    swiss: { ease: 'outExpo', enter: 0.42, exit: 0.25, overshoot: 0, anticipation: 0, settle: 0, follow: 0.05, twos: false, stagger: 0.7, entrance: 'rise', camera: { ease: 'ioQuart', amount: 0.1 } },
    lineart: { ease: 'ioCubic', enter: 0.7, exit: 0.4, overshoot: 0, anticipation: 0, settle: 0, follow: 0.1, twos: false, stagger: 1.15, entrance: 'fade', camera: { ease: 'ioSine', amount: 0.05 } },
    riso: { ease: 'outExpo', enter: 0.45, exit: 0.28, overshoot: 0.06, anticipation: 0, settle: 0, follow: 0.06, twos: 2, stagger: 0.85, entrance: 'stamp', camera: { ease: 'ioQuart', amount: 0.07 } },
    glass: { ease: 'outQuint', enter: 0.75, exit: 0.45, overshoot: 0.04, anticipation: 0, settle: 0.3, follow: 0.12, twos: false, stagger: 1.1, entrance: 'bloom', camera: { ease: 'ioSine', amount: 0.06 } },
  };

  // ── reading a signature ──────────────────────────────────────────────────
  const EASES = () => Object.keys(R.ease).filter(n => n !== 'spring' && typeof R.ease[n] === 'function');
  /** Field → (value) → '' or what is wrong, ending in what to write instead. */
  const FIELDS = {
    ease: v => (typeof v === 'string' && v !== 'spring' && typeof R.ease[v] === 'function' ? '' : `an ease name such as 'outQuart' (${EASES().join(' ')}) — got ${quote(v)}`),
    enter: v => (num(v) && v >= 0.1 && v <= 2 ? '' : `seconds an entrance takes, 0.1–2 (the classic pop: 0.5) — got ${quote(v)}`),
    exit: v => (num(v) && v >= 0.05 && v <= 2 ? '' : `seconds an exit takes, 0.05–2 (classic 0.35) — got ${quote(v)}`),
    overshoot: v => (num(v) && v >= 0 && v <= 0.6 ? '' : `how far past rest it travels, 0 (stops dead) … 0.6 of the move — got ${quote(v)}`),
    anticipation: v => (num(v) && v >= 0 && v <= 0.5 ? '' : `how far it first moves the wrong way, 0 … 0.5 of the move — got ${quote(v)}`),
    settle: v => (num(v) && v >= 0 && v <= 0.8 ? '' : `the share of the entrance spent settling after the overshoot, 0 … 0.8 — got ${quote(v)}`),
    follow: v => (num(v) && v >= 0 && v <= 0.5 ? '' : `seconds an attached part trails the one before it, 0 … 0.5 — got ${quote(v)}`),
    twos: v => (v === false || v === true || v === 1 || v === 2 || v === 3 || v === 4 ? '' : `false (ones), true or 2 (twos), 3 (threes), 4 — got ${quote(v)}`),
    stagger: v => (num(v) && v >= 0.25 && v <= 3 ? '' : `a factor on the default stagger between a block's items, 0.25 … 3 (1: as fitted to the scene) — got ${quote(v)}`),
    entrance: v => (typeof v === 'string' && ENTRANCES[v] ? '' : `what a pop looks like: ${Object.keys(ENTRANCES).join(', ')} — got ${quote(v)}${typeof v === 'string' ? near(v, Object.keys(ENTRANCES)) : ''}`),
    camera: v => {
      if (v === null) return '';
      if (!plain(v)) return `{ ease, amount } — the camera's named moves' ease and amount (as a push-in's: 0.08) — got ${quote(v)}`;
      const odd = Object.keys(v).filter(k => k !== 'ease' && k !== 'amount');
      if (odd.length) return `has no ${quote(odd[0])} — it is { ease, amount }`;
      if (v.ease != null && FIELDS.ease(v.ease)) return `.ease: ${FIELDS.ease(v.ease)}`;
      if (v.amount != null && !(num(v.amount) && v.amount >= 0.01 && v.amount <= 0.3)) return `.amount: as a push-in's amount, 0.01 … 0.3 (the engine's default 0.08) — got ${quote(v.amount)}`;
      return '';
    },
  };
  /** " — did you mean 'x'?" for a near miss among `names`, else ''. */
  function near(s, names) {
    const low = String(s).toLowerCase();
    let best = null,
      bd = 3;
    for (const n of names) {
      const d = lev(low, n.toLowerCase());
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best && bd <= (Math.min(s.length, best.length) <= 4 ? 1 : 2) ? ` — did you mean '${best}'?` : '';
  }
  function lev(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); // a swap: one edit
      }
    return d[a.length][b.length];
  }
  /** Problems of a partial signature (a style's `motion`, the video's `motion`), each prefixed with `where`. */
  function fieldProblems(o, where) {
    if (!plain(o)) return [`${where}: a motion signature is an object { ${Object.keys(FIELDS).join(', ')} } — got ${quote(o)}`];
    const out = [];
    for (const k of Object.keys(o)) {
      if (!FIELDS[k]) {
        out.push(`${where}: unknown field '${k}'${near(k, Object.keys(FIELDS))} — a signature takes ${Object.keys(FIELDS).join(', ')}`);
        continue;
      }
      const e = FIELDS[k](o[k]);
      if (e) out.push(`${where}.${k}: ${e}`);
    }
    return out;
  }
  /** The outBack constant whose single overshoot is `o`: 4c³ / (27 (c + 1)²) = o (bisection; once per signature). */
  function backConstant(o) {
    let lo = 0,
      hi = 60;
    for (let n = 0; n < 60; n++) {
      const c = (lo + hi) / 2;
      if ((4 * c * c * c) / (27 * (c + 1) * (c + 1)) < o) lo = c;
      else hi = c;
    }
    return (lo + hi) / 2;
  }
  /** A complete signature with its derived numbers: _e (the ease), _c (back constant), n (frames held), tempo, exitTempo. */
  function normalise(o, id) {
    const s = Object.assign({}, CLASSIC, o);
    s.camera = o.camera === undefined ? CLASSIC.camera : o.camera ? Object.assign({}, o.camera) : null;
    s.id = id;
    s._e = R.ease[s.ease];
    s._c = s.overshoot > 0 && !(s.settle > 0) ? backConstant(s.overshoot) : 0;
    s.n = s.twos === true ? 2 : num(s.twos) && s.twos > 1 ? s.twos : 1;
    s.tempo = s.enter / CLASSIC.enter;
    s.exitTempo = s.exit / CLASSIC.exit;
    return Object.freeze(s);
  }
  const CLASSIC_SIG = normalise({}, 'classic');

  // ── the active signature ─────────────────────────────────────────────────
  const metaOf = () => root.__PAGE_META__ || R.meta || root.__VIDEO_META__ || {};
  const st = { key: null, sig: null, err: null, table: new Map() };
  /** The style module of the video (the build's probe and the page both register it in Reel.styles). */
  const styleOf = meta => (R.styles || {})[meta && meta.style] || null;
  /** The style painting right now — another world's in a living-styles video (modules/worlds.js) — else the video's. */
  const paintingOf = meta => {
    const In = R.internals,
      now = In && typeof In.activeStyle === 'function' ? In.activeStyle() : null;
    return now || styleOf(meta);
  };
  /** A style id's signature before the video's overrides: the table row, the style module's own `motion` over it. */
  function base(id) {
    const own = styleOf({ style: id }),
      row = SIGNATURES[id];
    if (!row && !(own && plain(own.motion))) return null;
    return Object.assign({}, row || CLASSIC, own && plain(own.motion) ? own.motion : null);
  }
  /** Which signature the page asks for: { mode, id } (id null: classic). Throws a build-style line on a bad value. */
  function modeOf(meta, video, style) {
    const raw = meta && meta.motion,
      over = video && video.motion;
    const mode = raw == null || raw === '' ? (over != null ? 'style' : 'classic') : String(raw).trim();
    if (mode === 'classic') return { mode, id: null };
    const id = mode === 'style' ? (style && style.id) || (meta && meta.style) : mode; // `style`: the world's own signature
    return { mode, id };
  }
  /**
   * The active signature, or null under //@motion classic (the engine's historic motion: callers take their old code
   * path). Cached by identity of what it is made from — every frame asks.
   */
  function active() {
    const meta = metaOf(),
      video = R._video || null,
      style = paintingOf(meta),
      k = st.key;
    if (k && k[0] === meta && k[1] === video && k[2] === style) {
      if (st.err) throw st.err;
      return st.sig;
    }
    // several worlds take turns (modules/worlds.js): one signature per style, kept, so a frame that paints two worlds
    // does not rebuild one
    if (k && k[0] === meta && k[1] === video && st.by && st.by.has(style)) {
      const got = st.by.get(style);
      st.key = [meta, video, style];
      st.sig = got.sig;
      st.err = got.err;
      if (st.err) throw st.err;
      return st.sig;
    }
    if (!k || k[0] !== meta || k[1] !== video) st.by = new Map();
    st.key = [meta, video, style];
    st.sig = null;
    st.err = null;
    try {
      const { id } = modeOf(meta, video, style);
      if (id) {
        const b = base(id);
        if (!b) throw new Error(`//@motion ${meta.motion}: no motion signature for the style ${quote(id)} — write classic, style or one of ${Object.keys(SIGNATURES).join(', ')}`);
        const over = video && plain(video.motion) ? video.motion : null;
        st.sig = normalise(Object.assign(b, over), id);
      }
    } catch (e) {
      st.err = e;
      st.by.set(style, { sig: null, err: e });
      throw e;
    }
    st.by.set(style, { sig: st.sig, err: null });
    return st.sig;
  }
  /** The normalised signature of a style id (the active one when it is that id: the video's overrides included). */
  function signature(id) {
    const a = active();
    if (a && a.id === id) return a;
    if (id === 'classic') return CLASSIC_SIG;
    if (st.table.has(id)) return st.table.get(id);
    const b = base(id);
    if (!b) throw new Error(`no motion signature for ${quote(id)} — the styles that have one: ${Object.keys(SIGNATURES).join(', ')}`);
    const s = normalise(b, id);
    st.table.set(id, s);
    return s;
  }

  // ── the curve ────────────────────────────────────────────────────────────
  /**
   * 0 → 1 over linear progress k, the way the signature moves: a wind-up of `anticipation` the wrong way in the first 20 %,
   * the travel on its ease — to 1 + overshoot, then a damped swing back over the last `settle` of the time; or, with no
   * settle, one back-curve whose single overshoot is `overshoot`. With neither it is the ease itself (classic: outBack).
   */
  function shape(k, sig) {
    if (!(k > 0)) return 0;
    if (k >= 1) return 1;
    const s = sig || CLASSIC_SIG,
      a = s.anticipation,
      o = s.overshoot,
      pa = a > 0 ? WIND : 0;
    if (k < pa) return -a * Math.sin((PI * k) / pa);
    const end = o > 0 && s.settle > 0 ? 1 - s.settle : 1;
    if (k < end) {
      const u = pa ? (k - pa) / (end - pa) : end < 1 ? k / end : k;
      if (o > 0 && end === 1) {
        const x = u - 1,
          c = s._c;
        return 1 + (c + 1) * x * x * x + c * x * x; // the back curve with this overshoot
      }
      return end < 1 ? (1 + o) * s._e(u) : s._e(u);
    }
    const u = (k - end) / (1 - end),
      env = 1 - smooth(u);
    return 1 + o * env * env * Math.cos(2 * PI * u); // velocity 0 at both ends: one damped swing through rest
  }
  /** Time on twos (threes…): held for n frames of //@fps (default 24). n ≤ 1: t itself. */
  function hold(t, n = 2, fps) {
    if (!(n > 1) || !num(t)) return t;
    const f = num(fps) && fps > 0 ? fps : fpsOf();
    return (Math.floor((t * f) / n + 1e-6) * n) / f;
  }
  const fpsOf = () => {
    const f = +metaOf().fps;
    return f > 0 ? f : 24;
  };
  /** A wind-up the wrong way, then the travel: the bigger the action, the bigger the amount. */
  function anticipate(k, amount = 0.15, ez = 'outCubic') {
    return shape(k, quick(ez, 0, amount, 0));
  }
  /** Past the target and back to rest: `settle` > 0 swings once, damped; 0 is one back-curve. */
  function overshoot(k, amount = 0.12, settle = 0.35, ez = 'outCubic') {
    return shape(k, quick(ez, amount, 0, settle));
  }
  const QUICK = new Map(); // primitive signatures by their numbers: made once, then reused every frame
  function quick(ez, o, a, s) {
    const key = ez + '|' + o + '|' + a + '|' + s;
    let q = QUICK.get(key);
    if (!q) {
      const named = [['ease', ez], ['overshoot', o], ['anticipation', a], ['settle', s]].find(([f, v]) => FIELDS[f](v));
      if (named) throw new Error(`Reel.motion: the ${named[0]} is ${FIELDS[named[0]](named[1])}`);
      q = normalise({ ease: ez, overshoot: o, anticipation: a, settle: s }, 'primitive');
      if (QUICK.size > 200) QUICK.clear();
      QUICK.set(key, q);
    }
    return q;
  }
  /**
   * Follow-through: what an attached part does when its lead moves along fn(t) — it arrives `lag` seconds late and swings
   * past where the lead stops by about `swing` of the lead's last speed × lag, then settles. A damped second-order response
   * evaluated as a fixed weighted sum of fn over the last 4 × lag seconds: pure in t, 33 calls of fn.
   */
  function follow(fn, t, o = {}) {
    if (typeof fn !== 'function') throw new Error('Reel.motion.follow(fn, t, { lag, swing }): fn is the lead — a function of time returning a number');
    const lag = o.lag == null ? 0.12 : +o.lag,
      swing = o.swing == null ? 0.35 : +o.swing;
    if (!(lag >= 0 && lag <= 2)) throw new Error(`Reel.motion.follow: lag is seconds, 0 … 2 — got ${quote(o.lag)}`);
    if (!(swing >= 0 && swing <= 1)) throw new Error(`Reel.motion.follow: swing is 0 (none) … 1 — got ${quote(o.swing)}`);
    if (lag === 0) return fn(t);
    const w = weights(swing);
    let v = 0;
    for (let j = 0; j < w.length; j++) v += w[j] * fn(t - (j * 4 * lag) / (w.length - 1));
    return v;
  }
  const WEIGHTS = new Map();
  /** The impulse response of a damped spring (ζ from swing), sampled at 33 taps over 4 lags, normalised to sum 1. */
  function weights(swing) {
    const key = Math.round(swing * 1000);
    let w = WEIGHTS.get(key);
    if (w) return w;
    const N = 33,
      zeta = lerp(1, 0.35, clamp(swing)), // 1: critically damped (no swing) … 0.35: a clear swing past
      wn = 2.2; // natural frequency in 1 / lag: the response's centre of mass sits near one lag
    w = new Float64Array(N);
    let sum = 0;
    for (let j = 0; j < N; j++) {
      const x = (j * 4) / (N - 1),
        wd = wn * Math.sqrt(Math.max(1e-6, 1 - zeta * zeta)),
        h = zeta >= 0.999 ? wn * wn * x * Math.exp(-wn * x) : ((wn * wn) / wd) * Math.exp(-zeta * wn * x) * Math.sin(wd * x);
      w[j] = h;
      sum += h;
    }
    for (let j = 0; j < N; j++) w[j] /= sum;
    WEIGHTS.set(key, w);
    return w;
  }
  /** A point on an arc from (x0, y0) to (x1, y1) at progress k: a bow of `bend` × the distance, to the left of travel. */
  function arc(k, x0, y0, x1, y1, bend = 0.2) {
    const dx = x1 - x0,
      dy = y1 - y0,
      b = 4 * k * (1 - k) * bend;
    return [x0 + dx * k - dy * b, y0 + dy * k + dx * b];
  }

  // ── entrances: what blocks.js, the actor and tracks ask ─────────────────
  /**
   * The signature as a short beat plays it. In a scene under 3.5 s (S.timeScale < 1) the engine shrinks every default
   * timing with the scene, which the classic entrances are fitted to; a slow signature plays there at the classic tempo
   * and stagger (its curve, its overshoot and its look stay), so its entrances still land inside the scene. A fast or
   * tight signature is kept as it is. Cached.
   */
  const SHORT = new WeakMap();
  function forScene(sig, S) {
    const k = S && num(S.timeScale) && S.timeScale < 1 ? S.timeScale : 1;
    if (!sig || k === 1 || (sig.tempo <= 1 && sig.stagger <= 1)) return sig;
    let m = SHORT.get(sig);
    if (!m) SHORT.set(sig, (m = new Map()));
    let s = m.get(k);
    if (!s) {
      const toward = v => Math.min(v, 1);
      m.set(k, (s = Object.freeze(Object.assign({}, sig, { tempo: toward(sig.tempo), stagger: toward(sig.stagger) }))));
    }
    return s;
  }
  /** Linear progress of an entrance starting at t0 that takes dur seconds at the classic tempo — on the signature's clock. */
  function progress(t, t0, dur, sig) {
    const d = dur * sig.tempo;
    return clamp((hold(t, sig.n) - t0) / (d > 0 ? d : 1e-9));
  }
  /** The scale of a label or a figure popping in at progress k (classic: lerp(from, 1, outBack(k))). */
  function scaleIn(k, from, sig) {
    const c = shape(k, sig),
      e = sig.entrance;
    if (e === 'pop' || e === 'step') return lerp(from, 1, c);
    if (e === 'rise') return lerp(0.96, 1, c);
    if (e === 'fade') return lerp(0.97, 1, c);
    if (e === 'bloom') return lerp(0.9, 1, c);
    if (e === 'stamp') return lerp(1.28, 1, c);
    return 1;
  }
  /** Its opacity at progress k (classic: k × 2.2, clamped). */
  function alphaIn(k, sig) {
    if (!(k > 0)) return 0;
    const e = sig.entrance;
    if (e === 'pop') return clamp(k * 2.2);
    if (e === 'rise') return clamp(k * 1.8);
    if (e === 'fade') return smooth(clamp(k));
    if (e === 'bloom') return smooth(clamp(k * 1.25));
    if (e === 'stamp') return clamp(k * 5);
    if (e === 'step') return 1;
    return k >= 2 / 3 ? 1 : FLICKER[Math.min(FLICKER.length - 1, Math.floor((k * 1.5 * FLICKER.length)))];
  }
  /** How far below its rest it is at progress k (px; 'rise' only). */
  const dyIn = (k, sig) => (sig.entrance === 'rise' ? 54 * (1 - shape(k, sig)) : 0);
  /** A dot's radius factor at progress k (classic: outBack(k)). */
  const grow = (k, sig) => shape(k, sig);

  const ENV = { scale: 1, alpha: 1 };
  /**
   * A track's entrance ('enter') or exit ('exit') of `type` at progress k → { scale, alpha } (one object, reused), or null
   * under //@motion classic (tracks.js keeps its own shapes). 'pop' and 'scale' take the signature; 'fade' stays a fade.
   */
  function envelope(phase, type, k) {
    const sig = active();
    if (!sig || (type !== 'pop' && type !== 'scale')) return null;
    if (phase === 'enter') {
      ENV.scale = type === 'scale' ? Math.max(0, shape(k, sig)) : scaleIn(k, POP_FROM, sig);
      ENV.alpha = type === 'scale' ? (k > 0 ? 1 : 0) : alphaIn(k, sig);
    } else {
      const c = sig._e(clamp(k));
      ENV.scale = type === 'scale' ? c : sig.entrance === 'pop' || sig.entrance === 'step' ? lerp(0.86, 1, c) : 1;
      ENV.alpha = type === 'scale' ? (k > 0 ? 1 : 0) : sig.entrance === 'step' ? (k > 0 ? 1 : 0) : smooth(clamp(k));
    }
    return ENV;
  }
  /** A track's default entrance / exit length: the classic default under //@motion classic, else the signature's. */
  function duration(phase, classic) {
    const sig = active();
    if (!sig) return classic;
    return phase === 'enter' ? classic * sig.tempo : sig.exit;
  }

  // ── S.move ───────────────────────────────────────────────────────────────
  const MOVE_OPTS = ['from', 'dur', 'ease', 'overshoot', 'anticipation', 'settle', 'twos', 'part', 'arc'];
  const FROM = { pop: { scale: POP_FROM }, step: { scale: POP_FROM }, rise: { y: 54 }, fade: { scale: 0.97 }, bloom: { scale: 0.9 }, stamp: { scale: 1.28 }, flicker: {} };
  /** The signature S.move uses for these options: the active one (or classic) with the options' fields over it. Cached. */
  const MOVE_SIGS = new Map();
  function moveSig(o, where) {
    const b = active() || CLASSIC_SIG;
    if (o.ease == null && o.overshoot == null && o.anticipation == null && o.settle == null && o.twos == null) return b;
    const key = [b.id, o.ease, o.overshoot, o.anticipation, o.settle, o.twos].join('|');
    let s = MOVE_SIGS.get(key);
    if (!s) {
      const pick = {};
      for (const k of ['ease', 'overshoot', 'anticipation', 'settle', 'twos']) if (o[k] != null) pick[k] = o[k];
      const bad = fieldProblems(pick, where() + ' opts');
      if (bad.length) throw new Error(bad[0]);
      s = normalise(Object.assign({}, b, pick, { camera: b.camera }), b.id);
      if (MOVE_SIGS.size > 200) MOVE_SIGS.clear();
      MOVE_SIGS.set(key, s);
    }
    return s;
  }
  /**
   * S.move(at, opts) → { k, x, y, scale, rot, alpha }: an entrance that starts at `at`, as offsets from rest (x, y, rot are
   * added, scale multiplies), shaped by the active signature. A fresh object per call.
   */
  function move(S, at, o) {
    const where = () => `scene ${S.i + 1}: S.move(${quote(at)})`; // made only for an error: S.move runs every frame
    o = o || {};
    if (!plain(o)) throw new Error(`${where()}: the options are an object { ${MOVE_OPTS.join(', ')} } — got ${quote(o)}`);
    for (const k of Object.keys(o)) if (!MOVE_OPTS.includes(k)) throw new Error(`${where()}: unknown option '${k}'${near(k, MOVE_OPTS)} — S.move takes ${MOVE_OPTS.join(', ')}`);
    const sig = moveSig(o, where),
      part = o.part == null ? 0 : o.part;
    if (!(Number.isInteger(part) && part >= 0)) throw new Error(`${where()}: part is which attached part this is — 0 (the lead), 1, 2 … — got ${quote(o.part)}`);
    if (o.dur != null && !(num(o.dur) && o.dur > 0)) throw new Error(`${where()}: dur is seconds, more than 0 — got ${quote(o.dur)}`);
    if (o.arc != null && !num(o.arc)) throw new Error(`${where()}: arc is how far the path bows, a share of the distance (0.2) — got ${quote(o.arc)}`);
    const from = o.from == null ? FROM[sig.entrance] || FROM.pop : o.from;
    if (!plain(from)) throw new Error(`${where()}: from is { x, y, scale, rot } — where it starts, relative to rest — got ${quote(o.from)}`);
    const t0 = S.at(at) + part * sig.follow,
      dur = o.dur != null ? o.dur : sig.enter,
      lin = clamp((hold(S.t, sig.n) - t0) / dur),
      // an attached part swings further: its overshoot grows by half for every part before it
      k = part && sig.overshoot > 0 ? 1 + (shape(lin, sig) - 1) * (1 + 0.5 * part) : shape(lin, sig),
      fx = num(from.x) ? from.x : 0,
      fy = num(from.y) ? from.y : 0,
      fs = num(from.scale) ? from.scale : 1,
      fr = num(from.rot) ? from.rot : 0;
    let x = fx * (1 - k),
      y = fy * (1 - k);
    if (o.arc && (fx || fy)) {
      const p = arc(clamp(k), fx, fy, 0, 0, o.arc);
      x = p[0] + (fx * (1 - k) - fx * (1 - clamp(k)));
      y = p[1] + (fy * (1 - k) - fy * (1 - clamp(k)));
    }
    return { k, x, y, scale: lerp(fs, 1, k), rot: fr * (1 - k), alpha: alphaIn(lin, sig) };
  }

  // ── the declarative pulse: key ───────────────────────────────────────────
  const SUBS = ['beat', 'bar', 'half', 'onset'];
  /** What is wrong with a `pulse:` value ('' when nothing): an amount, or { amount, sub, decay, attack }. max: the largest amount. */
  function pulseProblem(v, max = 0.5) {
    const want = `an amount (0.06: 6 % bigger on every beat) or { amount, sub: ${SUBS.map(s => `'${s}'`).join(' | ')}, decay, attack }`;
    if (num(v)) return v !== 0 && Math.abs(v) <= max ? '' : `the amount is a share of the size, not 0 and at most ${max} either way (0.03–0.08 reads as a pulse; a negative one shrinks on the beat) — got ${quote(v)}`;
    if (!plain(v)) return `${want} — got ${quote(v)}`;
    const odd = Object.keys(v).filter(k => !['amount', 'sub', 'decay', 'attack'].includes(k));
    if (odd.length) return `has no ${quote(odd[0])}${near(odd[0], ['amount', 'sub', 'decay', 'attack'])} — it is ${want}`;
    if (v.amount != null && !(num(v.amount) && v.amount !== 0 && Math.abs(v.amount) <= max)) return `.amount is a share of the size, not 0 and at most ${max} either way (a negative one shrinks on the beat) — got ${quote(v.amount)}`;
    if (v.sub != null && !SUBS.includes(v.sub)) return `.sub is ${SUBS.map(s => `'${s}'`).join(', ')} — got ${quote(v.sub)}`;
    if (v.decay != null && !(num(v.decay) && v.decay > 0 && v.decay <= 4)) return `.decay is seconds above 0, at most 4 (default a quarter of the unit) — got ${quote(v.decay)}`;
    if (v.attack != null && !(num(v.attack) && v.attack >= 0 && v.attack <= 2)) return `.attack is seconds, 0 … 2 — got ${quote(v.attack)}`;
    return '';
  }
  /** The scale a `pulse:` gives at global T: Reel.beats.drive(1, T, spec). */
  const pulseScale = (spec, T) => R.beats.drive(1, T, spec);
  /** Every `pulse:` in a video: [{ where, v }] — blocks, scene cameras, the video's camera, tracks. */
  function pulses(video) {
    const out = [];
    if (!video || typeof video !== 'object') return out;
    (Array.isArray(video.scenes) ? video.scenes : []).forEach((sc, i) => {
      if (!sc || typeof sc !== 'object') return;
      const blocks = sc.blocks || (sc.block ? [sc.block] : []);
      (Array.isArray(blocks) ? blocks : []).forEach((b, n) => {
        if (b && typeof b === 'object' && b.pulse != null) out.push({ where: `scene ${i + 1} block ${n + 1} (${b.type})`, v: b.pulse });
      });
      if (plain(sc.camera) && sc.camera.pulse != null) out.push({ where: `scene ${i + 1}: camera`, v: sc.camera.pulse });
    });
    if (plain(video.camera) && video.camera.pulse != null) out.push({ where: 'camera', v: video.camera.pulse });
    (Array.isArray(video.tracks) ? video.tracks : []).forEach((tr, n) => {
      if (plain(tr) && tr.pulse != null) out.push({ where: `tracks[${n}]${typeof tr.id === 'string' ? ` (track '${tr.id}')` : ''}`, v: tr.pulse });
    });
    return out;
  }

  // ── the extension ────────────────────────────────────────────────────────
  const api = {
    shape,
    hold,
    anticipate,
    overshoot,
    follow,
    arc,
    signature,
    sig: active,
    /** The active signature in scene S (a short beat shrinks a slow one: see forScene); null under classic. */
    sigIn: S => forScene(active(), S),
    forScene,
    /** Linear progress of an entrance on the signature's clock (blocks.js pop): null under classic. */
    progress,
    scaleIn,
    alphaIn,
    dyIn,
    grow,
    envelope,
    duration,
    pulseProblem,
    pulseScale,
    pulses,
    fieldProblems,
    ENTRANCES,
    SIGNATURES,
    CLASSIC: CLASSIC_SIG,
    /** Forget the cached signature (tests swap meta and video in one context). */
    reset() {
      st.key = null;
      st.sig = null;
      st.err = null;
      st.by = null;
      st.table.clear();
    },
  };
  const def = R.extend({
    id: 'motion',
    order: 10,
    about:
      "motion signatures — //@motion classic | style | <style id> and a video-level `motion` give blocks' entrances, the actor, tracks' enter / exit and the camera the style's ease, overshoot, anticipation, settle, twos and stagger; S.move(at, opts), Reel.motion.anticipate / overshoot / follow / arc / hold; the `pulse:` key's checks",
    keys: { video: ['motion'], meta: ['motion'] },
    boot() {
      api.reset();
      active(); // a bad signature fails the boot, named, before any frame is drawn
    },
    /** S.move(at, opts) — see the reference above. */
    scene(S) {
      if (!('move' in S)) S.move = (at, o) => move(S, at, o);
    },
    /**
     * Build time: //@motion names a signature; the style's and the video's `motion` fields are valid; //@motion classic is
     * not combined with a video-level `motion`; every `pulse:` has a beat grid to read (the same rule as S.pulse).
     */
    validate(video, env) {
      const out = [],
        meta = (env && env.meta) || metaOf(),
        mode = meta.motion == null || meta.motion === '' ? null : String(meta.motion).trim(),
        style = (env && env.style) || styleOf(meta);
      if (mode && mode !== 'classic' && mode !== 'style' && !base(mode))
        out.push(`//@motion ${mode}: not a motion signature${near(mode, Object.keys(SIGNATURES).concat(['classic', 'style']))} — write classic (the engine's historic motion), style (the video's own style's) or a style id: ${Object.keys(SIGNATURES).join(', ')}`);
      if (style && style.motion != null) out.push(...fieldProblems(style.motion, `style '${style.id}': motion`));
      if (video && video.motion != null) {
        if (mode === 'classic')
          out.push(`motion: overrides fields of a motion signature, and //@motion classic has none — remove //@motion classic (the video's \`motion\` then refines its style's signature) or remove the \`motion\` key`);
        else out.push(...fieldProblems(video.motion, 'motion'));
      }
      const ps = pulses(video);
      if (ps.length && R.beats && typeof R.beats.has === 'function' && !R.beats.has()) {
        let why = 'has no beat grid';
        try {
          R.beats.pulse(0);
        } catch (e) {
          why = String(e.message).replace(/^Reel\.beats\.pulse: /, '');
        }
        for (const p of ps) out.push(`${p.where}.pulse: ${why}`);
      }
      return out;
    },
    /** What record.py's scene cache must know: the active signature ('' under classic: fingerprints stay as they were). */
    fingerprint() {
      let s = null;
      try {
        s = active();
      } catch (e) {
        return JSON.stringify(['motion', 'error', e.message]);
      }
      if (!s) return '';
      const o = {};
      for (const k of Object.keys(CLASSIC)) o[k] = s[k];
      return JSON.stringify(['motion', s.id, o]);
    },
    // the vocabulary, for the generated catalog in CLAUDE.md
    catalog: [
      {
        title: 'Motion signatures (`//@motion style` moves blocks, the actor, track entrances and the camera by the style; `//@motion <style id>` borrows one; a video-level `motion: { … }` overrides fields)',
        columns: ['style', 'ease', 'enter · exit (s)', 'overshoot · anticipation · settle', 'follow (s)', 'cadence', 'stagger ×', 'entrance', 'camera'],
        rows: Object.keys(SIGNATURES)
          .sort()
          .map(id => {
            const s = SIGNATURES[id];
            return [id, s.ease, `${s.enter} · ${s.exit}`, `${s.overshoot} · ${s.anticipation} · ${s.settle}`, String(s.follow), s.twos === 2 ? 'twos' : s.twos === 3 ? 'threes' : 'ones', String(s.stagger), s.entrance, s.camera ? `${s.camera.ease} ${s.camera.amount}` : '—'];
          }),
      },
      {
        title: 'Entrances (the signature\'s `entrance`: what a pop looks like)',
        columns: ['entrance', 'what it does'],
        rows: Object.keys(ENTRANCES).map(k => [k, ENTRANCES[k]]),
      },
    ],
  });
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.motion = def;
})(typeof window !== 'undefined' ? window : globalThis);
