/* modules/cuts.js — premium cuts and paper folds for the stylized videos */
/**
 * Eight transition types (`transition: { type, duration, ease, … }` on the scene the cut leads into) and a block.
 *
 *   fold     the outgoing picture folds in half along a crease like a sheet of paper (perspective, a lit front, the paper's
 *            back, a shadow on what is under it), and the folded half-sheet lifts and leaves. dir: left right up down (where
 *            the folded packet goes; default left), crease 0.2…0.8 (0.5), paper (the sheet's back), shadow 0…1 (0.5)
 *   curl     a page curl: a corner of the outgoing picture peels back over the page and off it, the new scene under it.
 *            from: 'bottom-right' (default) 'bottom-left' 'top-right' 'top-left', paper, shadow
 *   shape    the new scene grows through a shape from a point, a band of colour just ahead of it. shape: circle (default)
 *            diamond blob or a library object ('star', 'heart', 'drop', …); at: [x, y] (default the stage's middle), color
 *            (the band: a palette role or '#hex'; false for none), spin (degrees it turns while it grows)
 *   liquid   a fluid wipe: two waves of colour with a meniscus (a lit rim, droplets) rise through the frame, the new scene
 *            in the last. dir: up (default: it rises) down left right, color, color2, waves (1…3: how choppy)
 *   zoom     zoom-through: the camera rushes into the outgoing picture and the incoming one pulls out of the same point,
 *            with motion blur and a breath of light where they meet. at: [x, y], amount (1.5…6, default 3), blur 0…1 (1)
 *   flash    a light leak: warm light flares in from the edges of the frame and blooms, the new scene under its brightest moment.
 *            color (the leak, default warm orange), color2 (its core), peak 0…1 (how white it gets, 0.6)
 *   panels   the outgoing picture splits into panels that slide apart (alternate ones each way, staggered, each with a
 *            shadow), the new scene settling in from just behind it. count 2…6 (3), dir: left (rows) right up (columns).
 *            (Not `split`: the kit's two doors, styles/_kit.js, keep that name.)
 *            down, color (a thin edge on each panel; false: none)
 *   stripes  venetian stripes: the new scene slides in stripe by stripe from alternating sides, a stripe of colour
 *            leading each. count 3…14 (7), angle (degrees, −45…45; −12), color (false: none)
 *
 * Every type has its own default length and ease (Reel.transitions.<type>.defaults, read by engine.js transitionFor under
 * what the scene writes); with //@motion style the eased ones take the signature's camera ease and its tempo. Each has a
 * subtle sound of its own (`.sfx`: director.js adds it at the cut, on top of the style's). fold, curl, zoom and panels move
 * pictures (`moves`: over tracks are held out of both pictures and drawn once); zoom scales the incoming picture, so its
 * labels and captions are carried (`env.carry`) and its title is held (`holdTitle`) like a match cut. Every type tells the
 * layout QA where the new scene shows (`env.reveal`). A framed style (blueprint, woodcut, …) keeps its border on the
 * lens: only the picture inside it folds, curls, zooms or slides apart. Each is a pure function of the cut's progress: any
 * frame alone is the same frame; a //@loop on video's cut into scene 1 from the last is one of them like any other.
 *
 *   block: { type: 'fold', style: 'gatefold' | 'accordion' | 'corner', label, note, object, color, paper, at }
 *       A card that unfolds from a crease — two doors swinging open, a zig-zag of panels dropping open, or a folded
 *       corner turning back — each facet foreshortened and lit by its angle. Its face (the object, the label, the note) is
 *       drawn once into a sprite while it unfolds and drawn live once it is open (the layout QA reads it there).
 *
 *   rack: '@word'  ·  rack: { at, from: 'near', to: 'figure', dur: 0.6, aperture: 0.6 }   (a scene key)
 *       One line for a rack focus (modules/multiplane.js's lens): the lens opens on `from` and pulls focus onto `to` on
 *       the word. It writes the scene's `lens.focus` (a lens the scene writes keeps its other keys; one with a focus of
 *       its own is refused).
 *
 * Pure, for tests: Reel.cuts.core — { flapStrips, curlGeometry, shapePath, liquidEdge, zoomScale, flashEnvelope,
 * panelOffsets, stripeSpans, rackFocus, defaultsOf }.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const { clamp, lerp, PI, TAU } = R;
  const quote = v => JSON.stringify(v),
    num = v => typeof v === 'number' && isFinite(v),
    plain = v => !!v && typeof v === 'object' && !Array.isArray(v),
    smooth = (a, b, x) => {
      const t = clamp((x - a) / (b - a));
      return t * t * (3 - 2 * t);
    },
    E = n => R.ease[n] || R.ease.ioCubic;

  // ══════════════════════════ the vocabulary ══════════════════════════════════
  const DIRS = ['left', 'right', 'up', 'down'],
    CORNERS = ['bottom-right', 'bottom-left', 'top-right', 'top-left'],
    SHAPES = ['circle', 'diamond', 'blob'];
  const COMMON = ['type', 'duration', 'ease', 'intro', 'moves'];
  // per type: its keys, its default length and ease, whether a motion signature eases it, its sound, what it does
  const TYPES = {
    fold: { keys: ['dir', 'crease', 'paper', 'shadow'], duration: 1.15, ease: 'ioSine', sig: true, sfx: { fx: 'paperRustle', gain: 0.55, pitch: 0.9 }, moves: true,
      about: 'the outgoing picture folds in half along a crease like paper (a lit front, the back of the sheet, a shadow), then the folded half-sheet lifts and leaves', example: "{ type: 'fold', dir: 'left' }" },
    curl: { keys: ['from', 'paper', 'shadow'], duration: 1.05, ease: 'ioCubic', sig: true, sfx: { fx: 'paperRustle', gain: 0.5, pitch: 1.15 }, moves: true,
      about: 'a page curl: a corner of the outgoing picture peels back over the page and off it, the new scene under it', example: "{ type: 'curl', from: 'bottom-right' }" },
    shape: { keys: ['shape', 'at', 'color', 'spin'], duration: 0.95, ease: 'ioCubic', sig: true, sfx: { fx: 'whoosh', gain: 0.45, pitch: 1.1 }, moves: false,
      about: 'the new scene grows through a shape from a point (circle, diamond, blob, or a library object), a band of colour just ahead of it', example: "{ type: 'shape', shape: 'star', at: [540, 900] }" },
    liquid: { keys: ['dir', 'color', 'color2', 'waves'], duration: 1.2, ease: 'ioSine', sig: true, sfx: { fx: 'splash', gain: 0.35, pitch: 0.8 }, moves: false,
      about: 'a fluid wipe: two waves of colour with a lit meniscus and droplets rise through the frame, the new scene in the last', example: "{ type: 'liquid', dir: 'up' }" },
    zoom: { keys: ['at', 'amount', 'blur'], duration: 0.8, ease: 'linear', sig: false, sfx: { fx: 'whoosh', gain: 0.6, pitch: 0.65 }, moves: true, holdTitle: true,
      about: 'zoom-through: the camera rushes into the outgoing picture and the incoming one pulls out of the same point, with motion blur and a breath of light', example: "{ type: 'zoom', at: [540, 900], amount: 3 }" },
    flash: { keys: ['color', 'color2', 'peak'], duration: 0.8, ease: 'linear', sig: false, sfx: { fx: 'shine', gain: 0.45, pitch: 0.8 }, moves: false,
      about: 'a light leak: warm light flares in from the edges of the frame and blooms, the new scene under its brightest moment', example: "{ type: 'flash', color: '#ff8a3d' }" },
    panels: { keys: ['count', 'dir', 'color'], duration: 0.95, ease: 'linear', sig: true, sfx: { fx: 'whoosh', gain: 0.5, pitch: 1.25 }, moves: true,
      about: 'the outgoing picture splits into panels that slide apart, alternate ones each way, the new scene settling in behind them', example: "{ type: 'panels', count: 3, dir: 'left' }" },
    stripes: { keys: ['count', 'angle', 'color'], duration: 0.95, ease: 'linear', sig: true, sfx: { fx: 'whoosh', gain: 0.45, pitch: 1.4 }, moves: false,
      about: 'venetian stripes: the new scene slides in stripe by stripe from alternating sides, a stripe of colour leading each', example: "{ type: 'stripes', count: 7, angle: -12 }" },
  };

  // ══════════════════════════ helpers ═════════════════════════════════════════
  /** The written spec of the cut into scene i when it is this type: the scene's own keys over the type's defaults — never a style's (flat's wipe has an `angle` of its own). */
  function optsOf(env) {
    const v = R._video || {},
      sc = (v.scenes || [])[env.i],
      own = sc && plain(sc.transition) && sc.transition.type === env.opts.type ? sc.transition : null;
    return Object.assign({}, own || {}, { type: env.opts.type, duration: env.opts.duration, ease: env.opts.ease });
  }
  /** The palette the incoming scene paints with. */
  const palOf = env => R.palette || (env.style && env.style.palette) || {};
  /** A colour option: a palette index, 'accent' | 'ink' | 'white' | 'paper', a literal — or the fallback. */
  function colorOf(env, v, fallback) {
    const p = palOf(env),
      list = p.list || p.colors || [];
    if (v == null) v = fallback;
    if (typeof v === 'number') return list.length ? list[((v % list.length) + list.length) % list.length] : '#888888';
    if (v === 'accent') return p.accent || list[0] || '#ff5d73';
    if (v === 'ink') return p.ink || '#1f2340';
    if (v === 'white') return p.white || '#ffffff';
    if (v === 'paper') return p.paper || '#f6f1e7';
    return v;
  }
  /** The sheet the pictures live in: inside a framed style's border (env.frame px deep), else the whole frame. */
  const sheet = env => {
    const m = env.frame || 0;
    return { x: m, y: m, w: env.W - 2 * m, h: env.H - 2 * m, m };
  };
  const clipTo = (ctx, s) => {
    ctx.beginPath();
    ctx.rect(s.x, s.y, s.w, s.h);
    ctx.clip();
  };
  const QA = () => !!(R.qa && R.qa.on);
  /**
   * A calm cut (env.opts.soft 0…1: modules/tension.js sets it where the curve is calm): the new picture dissolves in over
   * the moving sheet, up to soft × 1.4 of the way by half the cut, so the move is half seen and the frame changes less.
   */
  function softOver(ctx, B, env, s) {
    const soft = clamp(+env.opts.soft || 0);
    if (!(soft > 0)) return;
    const a = Math.min(1, soft * 1.4) * smooth(0, 0.5, env.p);
    if (!(a > 0)) return;
    ctx.save();
    clipTo(ctx, s);
    ctx.globalAlpha = a;
    ctx.drawImage(B, 0, 0, env.W, env.H);
    ctx.restore();
  }
  /** The layout QA: where the new scene shows — a layer filled where `paint(m)` paints black (inverted: where it does not). */
  function revealBy(env, paint, inverted) {
    if (!QA()) return;
    const L = env.layer(3);
    L.fillStyle = '#000';
    if (inverted) {
      L.fillRect(0, 0, env.W, env.H);
      L.globalCompositeOperation = 'destination-out';
    }
    paint(L);
    L.globalCompositeOperation = 'source-over';
    env.reveal(L.canvas);
  }
  /** A centre point option: [x, y] in frame px (carried into another aspect's frame), else the stage's middle. */
  function pointOf(at) {
    if (Array.isArray(at) && at.length === 2 && num(at[0]) && num(at[1])) return R.aspect && R.aspect.point ? R.aspect.point(at) : at;
    const z = (R.ZONES && R.ZONES.stage) || { x: 0, y: 0, w: R.W, h: R.H };
    return [z.x + z.w / 2, z.y + z.h / 2];
  }

  // ══════════════════════════ geometry: pure ══════════════════════════════════
  /**
   * A flap of `len` px folded up by θ about a crease at `c` along an axis whose middle is `mid` (where the perspective
   * vanishes), seen from `P` px away: n strips, each { a0, a1 (screen, along the axis, a0 < a1), s (its perspective
   * scale), front (its front faces the lens), lit (0…1: how much light its face takes) }. sgn: the side of the crease
   * the flap lies on at rest (+1: beyond it).
   */
  function flapStrips(c, len, theta, sgn, mid, P, n) {
    const out = [],
      cos = Math.cos(theta),
      sin = Math.sin(theta),
      L = [-0.42 * sgn, 0.9], // the light: from the side the flap comes from, mostly from the front (along, depth)
      ln = Math.hypot(L[0], L[1]),
      front = cos >= 0,
      nrm = front ? [-sgn * sin, cos] : [sgn * sin, -cos],
      lit = clamp((nrm[0] * L[0] + nrm[1] * L[1]) / ln);
    for (let j = 0; j < n; j++) {
      const u0 = (j / n) * len,
        u1 = ((j + 1) / n) * len,
        um = (u0 + u1) / 2,
        z0 = u0 * sin,
        z1 = u1 * sin,
        s0 = P / (P - z0),
        s1 = P / (P - z1),
        x0 = mid + (c + sgn * u0 * cos - mid) * s0,
        x1 = mid + (c + sgn * u1 * cos - mid) * s1;
      out.push({ u0, u1, x0, x1, s0, s1, a0: Math.min(x0, x1), a1: Math.max(x0, x1), s: P / (P - um * sin), front, lit });
    }
    return out;
  }
  /**
   * The page curl at progress k: the fold line sweeps from the corner `from` to the opposite one. → { d (the unit
   * direction it sweeps in), q0 / q1 (the corner's and the far corner's projection on d), L (the line's), flat (the
   * page left: the frame's polygon with q ≥ L), flap (the peeled part reflected over the line), tip (the corner's image) }.
   */
  function curlGeometry(k, from, x0, y0, w, h) {
    const sx = /right/.test(from) ? -1 : 1,
      sy = /bottom/.test(from) ? -1 : 1,
      cx = sx < 0 ? x0 + w : x0,
      cy = sy < 0 ? y0 + h : y0,
      dl = Math.hypot(1, 0.62),
      d = [sx / dl, (sy * 0.62) / dl],
      poly = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]],
      q = p => p[0] * d[0] + p[1] * d[1],
      qs = poly.map(q),
      q0 = q([cx, cy]),
      q1 = Math.max(...qs),
      L = lerp(q0, q1 + 2, clamp(k)),
      cut = (P, keep) => {
        // the polygon P clipped to the half-plane keep(q - L) (Sutherland–Hodgman against one line)
        const o = [];
        for (let i = 0; i < P.length; i++) {
          const a = P[i],
            b = P[(i + 1) % P.length],
            fa = q(a) - L,
            fb = q(b) - L,
            ia = keep(fa),
            ib = keep(fb);
          if (ia) o.push(a);
          if (ia !== ib) {
            const t = fa / (fa - fb);
            o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
          }
        }
        return o;
      },
      refl = p => {
        const s = 2 * (q(p) - L);
        return [p[0] - s * d[0], p[1] - s * d[1]];
      };
    const flat = cut(poly, f => f >= 0),
      lifted = cut(poly, f => f < 0);
    return { d, q0, q1, L, flat, flap: lifted.map(refl), tip: refl([cx, cy]) };
  }
  /**
   * A shape's outline at `size` px about (cx, cy), turned by rot: → [[x, y], …] closed, or null for a library object
   * (its own paths). The cover size is the size at which the shape covers a circle of radius r.
   */
  function shapePath(kind, cx, cy, size, rot, t, seed) {
    const n = kind === 'blob' ? 48 : kind === 'diamond' ? 4 : 64,
      out = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rot + (kind === 'diamond' ? PI / 4 : 0);
      let r = size / 2;
      if (kind === 'blob') r *= 1 + 0.09 * Math.sin(3 * a + t * 2.1 + seed) + 0.06 * Math.sin(5 * a - t * 3.3 + seed * 1.7) + 0.04 * Math.sin(8 * a + t * 4.1);
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return out;
  }
  /** The size a shape needs to cover a disc of radius r (its inscribed circle is what covers). */
  const coverOf = (kind, r) => (kind === 'circle' ? 2 * r : kind === 'diamond' ? 2 * r * Math.SQRT2 : kind === 'blob' ? (2 * r) / 0.8 : (2 * r) / 0.42);
  /** A liquid edge: where the surface stands along the cross axis at position x, time t, for a fill level (px from the far side). */
  function liquidEdge(level, x, t, amp, waves, seed) {
    const f = 0.0062 + waves * 0.0016;
    return level + amp * (0.62 * Math.sin(x * f + t * 4.6 + seed) + 0.38 * Math.sin(x * f * 2.3 - t * 6.9 + seed * 2.1) + (waves > 2 ? 0.22 * Math.sin(x * f * 4.1 + t * 9.7) : 0));
  }
  /**
   * The zoom-through at raw progress p: { a (the outgoing picture's scale), b (the incoming one's), mix (how much of the
   * incoming shows), va / vb (the speed of the log-scale: the motion blur's length), flash (the breath of light) }.
   */
  function zoomScale(p, amount) {
    const Z = Math.max(1.2, amount),
      Zb = 1 + (Z - 1) * 0.6,
      pa = clamp(p / 0.56),
      pb = clamp((p - 0.44) / 0.56),
      ia = pa * pa * pa, // in: it rushes on
      ob = 1 - Math.pow(1 - pb, 3); // out: it lands softly
    return {
      a: Math.exp(Math.log(Z) * ia),
      b: Math.exp(Math.log(Zb) * (1 - ob)),
      mix: smooth(0.4, 0.6, p),
      va: Math.log(Z) * 3 * pa * pa * (pa < 1 ? 1 : 0),
      vb: Math.log(Zb) * 3 * (1 - pb) * (1 - pb) * (pb > 0 ? 1 : 0),
      flash: Math.exp(-Math.pow((p - 0.5) / 0.09, 2)),
    };
  }
  /** The light leak at raw progress p: { leak (its strength), white (the blow-out), mix (how much of the new scene shows) }. */
  function flashEnvelope(p, peak) {
    return { leak: Math.pow(Math.sin(PI * clamp(p)), 0.7), white: peak * Math.exp(-Math.pow((p - 0.5) / 0.1, 2)), mix: smooth(0.42, 0.58, p) };
  }
  /** The panels cut at raw progress p: each panel's offset 0…1 (of the distance it travels), staggered. */
  function panelOffsets(p, n, ease) {
    const out = [],
      st = n > 1 ? 0.22 / (n - 1) : 0,
      span = 1 - 0.22;
    for (let j = 0; j < n; j++) {
      const order = j % 2 ? n - 1 - j : j, // the outer panels first, the middle last… from both ends inward
        u = clamp((p - order * st * (n > 2 ? 0.9 : 1)) / span);
      out.push(E(ease || 'inOutQuart')(u));
    }
    return out;
  }
  /** The stripes at raw progress p: for each stripe, how far the colour (c) and the picture (b) have slid in, 0…1. */
  function stripeSpans(p, n, ease) {
    const out = [],
      st = 0.34 / Math.max(1, n - 1),
      span = 1 - 0.34 - 0.12;
    for (let j = 0; j < n; j++) {
      const f = E(ease || 'ioCubic');
      out.push({ c: f(clamp((p - j * st) / span)), b: f(clamp((p - j * st - 0.12) / span)) });
    }
    return out;
  }

  /** The outline of a flap made of strips (flapStrips): its near edge along b0, its far edge along b1, each foreshortened. → [[x, y], …] */
  function flapPoly(strips, cmid, b0, b1, hor) {
    const top = [],
      bot = [],
      at = (a, b) => (hor ? [a, b] : [b, a]);
    strips.forEach((st, j) => {
      if (j === 0) {
        top.push(at(st.x0, cmid + (b0 - cmid) * st.s0));
        bot.push(at(st.x0, cmid + (b1 - cmid) * st.s0));
      }
      top.push(at(st.x1, cmid + (b0 - cmid) * st.s1));
      bot.push(at(st.x1, cmid + (b1 - cmid) * st.s1));
    });
    return top.concat(bot.reverse());
  }
  const tracePoly = (c, P) => {
    c.beginPath();
    P.forEach((p, n) => (n ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.closePath();
  };

  // ══════════════════════════ the transitions ═════════════════════════════════
  const T = {};
  // ── fold ──
  T.fold = function (ctx, B, env) {
    const o = optsOf(env),
      s = sheet(env),
      W = env.W,
      H = env.H,
      dir = DIRS.includes(o.dir) ? o.dir : 'left',
      hor = dir === 'left' || dir === 'right',
      sgn = dir === 'left' || dir === 'up' ? 1 : -1, // the flap lies beyond the crease (right / below) and folds back over it
      a0 = hor ? s.x : s.y,
      a1 = hor ? s.x + s.w : s.y + s.h,
      b0 = hor ? s.y : s.x,
      b1 = hor ? s.y + s.h : s.x + s.w,
      cr = num(o.crease) ? clamp(o.crease, 0.2, 0.8) : 0.5,
      c = sgn > 0 ? lerp(a0, a1, cr) : lerp(a1, a0, cr),
      len = sgn > 0 ? a1 - c : c - a0, // the flap
      keep = sgn > 0 ? c - a0 : a1 - c, // the half that stays (the packet's base)
      mid = hor ? W / 2 : H / 2,
      cmid = hor ? H / 2 : W / 2,
      P = 1.45 * Math.max(W, H),
      p = env.p,
      k1 = E(env.opts.ease)(clamp(p / 0.6)), // the fold
      k2 = clamp((p - 0.4) / 0.6),
      go = k2 * k2 * (3 - 2 * k2) * (0.55 + 0.45 * k2), // the packet leaves: it gathers speed
      theta = PI * k1,
      paper = colorOf(env, o.paper, 'paper'),
      shade = num(o.shadow) ? clamp(o.shadow) : 0.5,
      A = env.outgoing(),
      dev = A.width / W;
    // where the packet goes: off the sheet on the crease's far side, turning a little as it lifts
    const travel = (keep + Math.min(len, keep) + 80) * go * -sgn * (1 - clamp(+env.opts.soft || 0)), // a calm cut: a shorter way out
      tilt = -sgn * 0.07 * go,
      lift = Math.sin(PI * clamp(p * 1.2 - 0.1)) * 0.6 + go * 0.4;
    const R2 = (aa, bb, aw, bw) => (hor ? [aa, bb, aw, bw] : [bb, aa, bw, aw]); // (along, cross) → (x, y, w, h)
    ctx.save();
    clipTo(ctx, s);
    ctx.drawImage(B, 0, 0, W, H);
    // the room under the paper: the new scene is in its shadow while the sheet still covers it
    const strips = flapStrips(c, len, theta, sgn, mid, P, 48),
      poly = flapPoly(strips, cmid, b0, b1, hor),
      up = smooth(0, 0.2, p), // first the picture lifts off the frame as a sheet…
      sig = 1 - 0.075 * up;
    const geo = mctx => {
      // the sheet's transform: lifted (a little smaller, about the frame's middle), then the packet's travel about the crease
      mctx.translate(W / 2, H / 2);
      mctx.scale(sig, sig);
      mctx.translate(-W / 2, -H / 2);
      const px = hor ? c : cmid,
        py = hor ? cmid : c;
      mctx.translate(px + (hor ? travel : 0), py + (hor ? 0 : travel));
      mctx.rotate(tilt);
      mctx.translate(-px, -py);
    };
    // the new scene in the sheet's shade while it is still over it
    if (go < 1) {
      ctx.fillStyle = `rgba(0,0,0,${0.12 * (1 - go) * up})`;
      ctx.fillRect(0, 0, W, H);
    }
    // the sheet's own shadow on the new scene: the half that stays and the flap
    if (shade > 0 && up > 0) {
      ctx.save();
      geo(ctx);
      const r = R2(sgn > 0 ? a0 : c, b0, keep, b1 - b0),
        l = Math.max(up * 0.6, lift);
      softShadow(
        ctx,
        q => {
          q.rect(r[0] + 2, r[1] + 2, r[2] - 4, r[3] - 4);
          if (theta < PI - 0.01) {
            poly.forEach((pt, n) => (n ? q.lineTo(pt[0], pt[1]) : q.moveTo(pt[0], pt[1])));
            q.closePath();
          }
        },
        20 + 70 * l,
        (hor ? sgn * 10 : 8) * (0.4 + l) * 2,
        (hor ? 14 : sgn * 10) * (0.4 + l) * 2,
        `rgba(0,0,0,${Math.min(1, (0.3 + 0.25 * l) * shade * 1.6)})`,
      );
      ctx.restore();
      // the flap's shadow, cast on the uncovered new scene while it stands up, then on the half it lands on
      const sin = Math.sin(theta),
        reach = len * 0.42 * sin + 20,
        al = 0.5 * shade * sin;
      if (al > 0.01 && go < 1) {
        ctx.save();
        geo(ctx);
        const onB = theta < PI / 2,
          from = c,
          to = onB ? c + sgn * reach : c - sgn * reach * 0.6,
          g = hor ? ctx.createLinearGradient(from, 0, to, 0) : ctx.createLinearGradient(0, from, 0, to);
        g.addColorStop(0, `rgba(0,0,0,${al})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        if (onB) {
          const r = R2(Math.min(from, to), b0, Math.abs(to - from), b1 - b0);
          ctx.fillRect(r[0], r[1], r[2], r[3]);
        }
        ctx.restore();
      }
    }
    // the packet: the half that stays, then the flap over it
    ctx.save();
    geo(ctx);
    {
      const r = R2(sgn > 0 ? a0 : c, b0, keep, b1 - b0);
      ctx.drawImage(A, r[0] * dev, r[1] * dev, r[2] * dev, r[3] * dev, r[0], r[1], r[2], r[3]);
      // the flap's shadow on the half it is landing on
      const sin = Math.sin(theta);
      if (theta > PI / 2 && shade > 0) {
        const reach = len * 0.5 * sin + 16,
          g = hor ? ctx.createLinearGradient(c, 0, c - sgn * reach, 0) : ctx.createLinearGradient(0, c, 0, c - sgn * reach);
        g.addColorStop(0, `rgba(0,0,0,${0.45 * shade * sin})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        const q = R2(Math.min(c, c - sgn * reach), b0, reach, b1 - b0);
        ctx.fillRect(q[0], q[1], q[2], q[3]);
      }
    }
    // the flap: the picture strip by strip (each foreshortened by its own depth), then its light as ONE shape over all of
    // them (a fill per strip would seam), or the back of the sheet: paper over the picture seen faintly through it
    {
      const front = strips[0].front;
      ctx.save();
      tracePoly(ctx, poly); // the strips are cut to the flap's true (slanted) outline: no staircase on its edges
      ctx.clip();
      if (front) {
        for (const st of strips) {
          const w = st.a1 - st.a0 + 0.75, // a hair of overlap: no seam between strips
            sm = Math.max(st.s0, st.s1),
            cb0 = cmid + (b0 - cmid) * sm,
            cb1 = cmid + (b1 - cmid) * sm,
            r = R2(st.a0 - 0.35, cb0, w, cb1 - cb0),
            sa = sgn > 0 ? c + st.u0 : c - st.u1, // the strip of the picture this piece of the flap carries
            sr = R2(sa, b0, st.u1 - st.u0, b1 - b0);
          ctx.drawImage(A, sr[0] * dev, sr[1] * dev, sr[2] * dev, sr[3] * dev, r[0], r[1], r[2], r[3]);
        }
      } else {
        // seen from behind the picture shows only faintly through the paper laid over it (3.5 %): one mirrored blit of
        // the whole flap at its mean foreshortening — every strip flipped in place and the strips in reverse order is the
        // picture mirrored, and the per-strip perspective is lost under the paper (48 flipped blits cost ~85 ms a frame)
        let lo = Infinity,
          hi = -Infinity,
          sm = 0;
        for (const st of strips) {
          lo = Math.min(lo, st.a0);
          hi = Math.max(hi, st.a1);
          sm += Math.max(st.s0, st.s1) / strips.length;
        }
        const cb0 = cmid + (b0 - cmid) * sm,
          cb1 = cmid + (b1 - cmid) * sm,
          r = R2(lo, cb0, hi - lo, cb1 - cb0),
          sr = R2(sgn > 0 ? c : c - len, b0, len, b1 - b0);
        if (hi > lo) {
          ctx.save();
          if (hor) {
            ctx.translate(r[0] + r[2], 0);
            ctx.scale(-1, 1);
            ctx.drawImage(A, sr[0] * dev, sr[1] * dev, sr[2] * dev, sr[3] * dev, 0, r[1], r[2], r[3]);
          } else {
            ctx.translate(0, r[1] + r[3]);
            ctx.scale(1, -1);
            ctx.drawImage(A, sr[0] * dev, sr[1] * dev, sr[2] * dev, sr[3] * dev, r[0], 0, r[2], r[3]);
          }
          ctx.restore();
        }
      }
      ctx.restore();
      tracePoly(ctx, poly);
      if (front && theta > 0.002) {
        // lit by its angle, a little darker toward the crease (the paper bends there)
        const dark = (1 - strips[0].lit) * 0.6 + 0.04 * Math.sin(theta),
          e = strips[strips.length - 1],
          g = hor ? ctx.createLinearGradient(c, 0, e.x1, 0) : ctx.createLinearGradient(0, c, 0, e.x1);
        g.addColorStop(0, `rgba(0,0,0,${clamp(dark + 0.12 * Math.sin(theta))})`);
        g.addColorStop(1, `rgba(0,0,0,${clamp(dark - 0.06 * Math.sin(theta))})`);
        ctx.fillStyle = g;
        ctx.fill();
      } else if (!front) {
        // the back: the paper, lit by its angle, a little darker in the crease and lighter toward the free edge
        const lit = strips[0].lit,
          base = R.mix(paper, '#000000', clamp((1 - lit) * 0.38)),
          e = strips[strips.length - 1],
          g = hor ? ctx.createLinearGradient(c, 0, e.x1, 0) : ctx.createLinearGradient(0, c, 0, e.x1);
        // the print shows through the sheet (a quarter of it, mirrored): the folded packet still carries its picture
        g.addColorStop(0, R.rgba(R.mix(base, '#000000', 0.2 * Math.sin(theta) + 0.08), 0.84));
        g.addColorStop(0.14, R.rgba(base, 0.76));
        g.addColorStop(1, R.rgba(R.mix(base, '#ffffff', 0.3), 0.7));
        ctx.fillStyle = g;
        ctx.fill();
        // the sheet is not flat: a soft band of light where it bows, a shade along its free edge
        const g2 = hor ? ctx.createLinearGradient(c, 0, e.x1, 0) : ctx.createLinearGradient(0, c, 0, e.x1);
        g2.addColorStop(0, 'rgba(255,255,255,0)');
        g2.addColorStop(0.45, `rgba(255,255,255,${0.16 * lit})`);
        g2.addColorStop(0.7, 'rgba(255,255,255,0)');
        g2.addColorStop(0.93, 'rgba(0,0,0,0)');
        g2.addColorStop(1, 'rgba(0,0,0,0.14)');
        ctx.fillStyle = g2;
        ctx.fill();
      }
      // the paper's thickness: a hairline of light along the folded edge
      if (theta > 0.02 && theta < PI - 0.01) {
        const e = strips[strips.length - 1],
          cb0 = cmid + (b0 - cmid) * e.s1,
          cb1 = cmid + (b1 - cmid) * e.s1,
          r = R2(e.x1 - 1.5, cb0, 3, cb1 - cb0);
        ctx.fillStyle = 'rgba(255,255,255,.6)';
        ctx.fillRect(r[0], r[1], r[2], r[3]);
      }
    }
    ctx.restore();
    ctx.restore();
    softOver(ctx, B, env, s);
    env.border();
    // the layout QA: the new scene shows wherever the packet and its flap are not
    revealBy(
      env,
      m => {
        m.save();
        geo(m);
        const r = R2(sgn > 0 ? a0 : c, b0, keep, b1 - b0);
        m.fillRect(r[0], r[1], r[2], r[3]);
        if (theta > 0.002) {
          tracePoly(m, poly);
          m.fill();
        }
        m.restore();
      },
      true,
    );
  };

  // ── curl ──
  T.curl = function (ctx, B, env) {
    const o = optsOf(env),
      s = sheet(env),
      W = env.W,
      H = env.H,
      from = CORNERS.includes(o.from) ? o.from : 'bottom-right',
      G = curlGeometry(env.k, from, s.x, s.y, s.w, s.h),
      paper = colorOf(env, o.paper, 'paper'),
      shade = num(o.shadow) ? clamp(o.shadow) : 0.5,
      A = env.outgoing(),
      path = (c, P) => {
        c.beginPath();
        P.forEach((p, n) => (n ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
        c.closePath();
      },
      d = G.d,
      onLine = t => [G.L * d[0] + -d[1] * t, G.L * d[1] + d[0] * t]; // a point on the fold line
    ctx.save();
    clipTo(ctx, s);
    ctx.drawImage(B, 0, 0, W, H);
    const diag = Math.hypot(W, H),
      span = G.L - G.q0, // how far the line has come
      lifted = span > 0.5 && G.flat.length > 2;
    if (lifted || env.k > 0) {
      // the shadow on the new scene along the fold line: the page still stands over it there
      const w = 40 + Math.min(110, span * 0.25),
        p0 = onLine(0),
        g = ctx.createLinearGradient(p0[0], p0[1], p0[0] - d[0] * w, p0[1] - d[1] * w);
      g.addColorStop(0, `rgba(0,0,0,${0.42 * shade * 2 * clamp(span / 80)})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    // the page that is still down
    if (G.flat.length > 2) {
      ctx.save();
      path(ctx, G.flat);
      ctx.clip();
      ctx.drawImage(A, 0, 0, W, H);
      ctx.restore();
    }
    if (G.flap.length > 2 && span > 0.5) {
      // the peeled flap's shadow on the page under it
      ctx.save();
      if (G.flat.length > 2) {
        path(ctx, G.flat);
        ctx.clip();
      }
      ctx.shadowColor = `rgba(0,0,0,${0.5 * shade * 1.4})`;
      ctx.shadowBlur = 18 + Math.min(40, span * 0.08);
      ctx.shadowOffsetX = d[0] * 10;
      ctx.shadowOffsetY = d[1] * 10 + 6;
      ctx.fillStyle = paper;
      path(ctx, G.flap);
      ctx.fill();
      ctx.restore();
      // the flap: the back of the page, the picture showing faintly through it, lit like a curl (dark in the fold, a
      // highlight a little way out, darker again toward the tip)
      ctx.save();
      path(ctx, G.flap);
      ctx.clip();
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, W, H);
      // the picture seen through the paper: A mirrored over the fold line
      ctx.globalAlpha = 0.1;
      const a = d[0],
        b = d[1]; // reflection over the line q = L: x' = x − 2 (q(x) − L) d
      ctx.transform(1 - 2 * a * a, -2 * a * b, -2 * a * b, 1 - 2 * b * b, 2 * G.L * a, 2 * G.L * b);
      ctx.drawImage(A, 0, 0, W, H);
      ctx.restore();
      ctx.save();
      path(ctx, G.flap);
      ctx.clip();
      const p0 = onLine(0),
        ext = Math.max(60, span),
        g = ctx.createLinearGradient(p0[0], p0[1], p0[0] + d[0] * ext, p0[1] + d[1] * ext);
      g.addColorStop(0, 'rgba(0,0,0,.34)');
      g.addColorStop(0.07, 'rgba(0,0,0,.08)');
      g.addColorStop(0.2, 'rgba(255,255,255,.55)');
      g.addColorStop(0.42, 'rgba(255,255,255,.12)');
      g.addColorStop(1, 'rgba(0,0,0,.16)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      // the fold's own edge
      const e0 = onLine(-diag),
        e1 = onLine(diag);
      ctx.save();
      if (G.flat.length > 2) {
        path(ctx, G.flat);
        ctx.clip();
      }
      ctx.strokeStyle = 'rgba(0,0,0,.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(e0[0], e0[1]);
      ctx.lineTo(e1[0], e1[1]);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    softOver(ctx, B, env, s);
    env.border();
    revealBy(env, m => {
      m.beginPath();
      m.rect(0, 0, W, H);
      if (G.flat.length > 2) {
        path(m, G.flat);
        m.fill('evenodd');
      } else m.fill();
      if (G.flap.length > 2 && span > 0.5) {
        m.globalCompositeOperation = 'destination-out';
        path(m, G.flap);
        m.fill();
      }
    });
  };

  // ── shape ──
  /** Trace the shape onto c: a built-in outline or a library object's filled parts, centred on (cx, cy), `size` px. → false when nothing yet. */
  function traceShape(c, kind, cx, cy, size, rot, t, seed) {
    if (!(size > 0.5)) return false;
    c.beginPath();
    if (SHAPES.includes(kind)) {
      const P = shapePath(kind, cx, cy, size, rot, t, seed);
      if (kind === 'blob') R.smoothPath(c, P, true);
      else P.forEach((p, n) => (n ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
      c.closePath();
      return true;
    }
    const parts = R.objects.parts(kind),
      k = size / 100,
      cs = Math.cos(rot),
      sn = Math.sin(rot);
    let any = false;
    for (const part of parts) {
      if (!part.fill || !part.subs) continue;
      for (const sub of part.subs) {
        if (!sub.closed || sub.pts.length < 3) continue;
        sub.pts.forEach((p, n) => {
          const x = (p[0] - 50) * k,
            y = (p[1] - 50) * k,
            X = cx + x * cs - y * sn,
            Y = cy + x * sn + y * cs;
          if (n) c.lineTo(X, Y);
          else c.moveTo(X, Y);
        });
        c.closePath();
        any = true;
      }
    }
    return any;
  }
  T.shape = function (ctx, B, env) {
    const o = optsOf(env),
      kind = o.shape == null ? 'circle' : o.shape,
      [cx, cy] = pointOf(o.at),
      Rmax = Math.max(Math.hypot(cx, cy), Math.hypot(env.W - cx, cy), Math.hypot(cx, env.H - cy), Math.hypot(env.W - cx, env.H - cy)) + 6,
      big = coverOf(kind, Rmax),
      lead = o.color === false ? 0 : 1.32, // the band runs this much larger than the opening it leads
      sizeAt = k => (k <= 0 ? 0 : big * Math.pow(clamp(k), 1.7)),
      spin = ((num(o.spin) ? o.spin : kind === 'diamond' ? 45 : kind === 'circle' ? 0 : 20) * PI) / 180,
      kb = env.k,
      kc = env.k,
      band = o.color === false ? null : colorOf(env, o.color, 'accent'),
      seed = (env.seed % 997) / 97;
    R.reveal(ctx, B, env, m => {
      m.fillStyle = '#000';
      if (!traceShape(m, kind, cx, cy, sizeAt(kb), spin * kb, env.t, seed)) return false;
      m.fill();
      return true;
    }, {
      single: true,
      under: band
        ? c => {
            if (kb >= 1) return;
            c.save();
            c.fillStyle = band;
            if (traceShape(c, kind, cx, cy, sizeAt(kc) * lead + 4, spin * kc, env.t, seed)) c.fill();
            c.restore();
          }
        : null,
      over: c => {
        // a fine lit rim on the edge the new scene comes through
        if (kb <= 0 || kb >= 1) return;
        c.save();
        c.strokeStyle = 'rgba(255,255,255,.5)';
        c.lineWidth = 3;
        if (traceShape(c, kind, cx, cy, sizeAt(kb), spin * kb, env.t, seed)) c.stroke();
        c.restore();
      },
    });
  };

  // ── liquid ──
  T.liquid = function (ctx, B, env) {
    const o = optsOf(env),
      W = env.W,
      H = env.H,
      dir = DIRS.includes(o.dir) ? o.dir : 'up',
      hor = dir === 'left' || dir === 'right',
      along = hor ? H : W, // the surface runs along this
      depth = hor ? W : H, // and rises through this
      waves = num(o.waves) ? clamp(Math.round(o.waves), 1, 3) : 2,
      amp = depth * 0.035 * (0.8 + 0.25 * waves),
      seed = (env.seed % 997) / 61,
      c1 = colorOf(env, o.color, 'accent'),
      c2 = o.color2 != null ? colorOf(env, o.color2) : R.mix(c1, '#ffffff', 0.38),
      lagB = 0.24,
      lag2 = 0.12,
      ks = [clamp(env.k / (1 - lagB)), clamp((env.k - lag2) / (1 - lagB)), clamp((env.k - lagB) / (1 - lagB))],
      // the fill level (px from the far side) at k: from below the edge to past the other one
      levelAt = k => lerp(depth + amp * 1.6, -amp * 2.2, k),
      calm = k => Math.sin(PI * clamp(k)) * 0.85 + 0.15, // the surface is choppy mid-way, calmer at the ends
      step = 12,
      // a point of the surface (u along it, v how far it has risen from the frame's edge on the rising side) → frame xy
      XY = (u, v) => (dir === 'up' ? [u, v] : dir === 'down' ? [u, depth - v] : dir === 'left' ? [v, u] : [depth - v, u]);
    const trace = (c, k, phase) => {
      if (k <= 0) return false;
      const lv = levelAt(k),
        a = amp * calm(k);
      c.beginPath();
      let first = true;
      for (let u = -step; u <= along + step; u += step) {
        const p = XY(u, liquidEdge(lv, u, env.t + phase, a, waves, seed + phase * 3));
        if (first) c.moveTo(p[0], p[1]);
        else c.lineTo(p[0], p[1]);
        first = false;
      }
      const e1 = XY(along + step, depth + 40),
        e0 = XY(-step, depth + 40);
      c.lineTo(e1[0], e1[1]);
      c.lineTo(e0[0], e0[1]);
      c.closePath();
      return true;
    };
    const meniscus = (c, k, phase, color, alpha) => {
      if (k <= 0 || k >= 1) return;
      const lv = levelAt(k),
        a = amp * calm(k);
      c.save();
      c.strokeStyle = color;
      c.globalAlpha = alpha;
      c.lineWidth = 7;
      c.lineJoin = 'round';
      c.beginPath();
      for (let u = -step, n = 0; u <= along + step; u += step, n++) {
        const p = XY(u, liquidEdge(lv, u, env.t + phase, a, waves, seed + phase * 3) + 5);
        if (n) c.lineTo(p[0], p[1]);
        else c.moveTo(p[0], p[1]);
      }
      c.stroke();
      c.restore();
    };
    const drops = (c, k, color) => {
      // droplets thrown off the leading surface: seeded, each rises and falls back on its own arc
      if (k <= 0.03 || k >= 0.97) return;
      const lv = levelAt(k),
        rng = R.rng(env.seed + 17);
      c.save();
      c.fillStyle = color;
      for (let j = 0; j < 14; j++) {
        const u = rng() * along,
          ph = rng(),
          life = (k * 2.4 + ph) % 1,
          hgt = (18 + 70 * rng()) * Math.sin(PI * life) * calm(k),
          r = (3 + 7 * rng()) * (1 - life * 0.6);
        const p = XY(u + (rng() - 0.5) * 30 * life, liquidEdge(lv, u, env.t, amp * calm(k), waves, seed) - hgt - 6);
        c.beginPath();
        c.arc(p[0], p[1], r, 0, TAU);
        c.fill();
      }
      c.restore();
    };
    R.reveal(ctx, B, env, m => {
      m.fillStyle = '#000';
      if (!trace(m, ks[2], 0.7)) return false;
      m.fill();
      return true;
    }, {
      single: true,
      under: c => {
        if (ks[2] >= 1) return;
        c.save();
        if (trace(c, ks[0], 0)) {
          c.fillStyle = c1;
          c.fill();
        }
        drops(c, ks[0], c1);
        meniscus(c, ks[0], 0, '#ffffff', 0.35);
        if (trace(c, ks[1], 0.35)) {
          c.fillStyle = c2;
          c.fill();
        }
        meniscus(c, ks[1], 0.35, '#ffffff', 0.45);
        c.restore();
      },
      over: c => meniscus(c, ks[2], 0.7, '#ffffff', 0.4),
    });
  };

  // ── zoom ──
  /** Draw src (a full frame) scaled by sc about (cx, cy), smeared along the zoom over a log-scale span `smear` (motion blur), onto c. */
  // a half-resolution scratch canvas for a long smear's first pass: a streak has no detail to keep, and a quarter of
  // the pixels makes the zoom-through cost about what the other cuts cost (cleared on every use: no frame leaks into the next)
  let half = null;
  function halfOf(w, h) {
    if (typeof document === 'undefined') return null;
    if (!half || half.canvas.width !== w || half.canvas.height !== h) {
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      half = cv.getContext('2d');
    }
    half.setTransform(1, 0, 0, 1, 0, 0);
    half.globalAlpha = 1;
    half.clearRect(0, 0, w, h);
    return half;
  }
  function zoomBlit(c, src, cx, cy, sc, smear, W, H, tmp) {
    const k = c.canvas.width / W,
      n = smear > 0.012 ? Math.min(7, 2 + Math.ceil(smear / 0.05)) : 1,
      at = (t, z, kk = k) => t.setTransform(kk * z, 0, 0, kk * z, kk * (cx - z * cx), kk * (cy - z * cy));
    // pass 1: n samples spread over the smear; pass 2 (a long smear): that, four times, a quarter of a gap apart — the
    // gaps between the copies filled, so the streak is a smear and never a row of ghosts (4n samples for 2n draws).
    // A long smear's first pass is drawn at half size: pass 2 blurs it further anyway.
    const two = n > 2 && tmp,
      h2 = two ? halfOf(Math.ceil(c.canvas.width / 2), Math.ceil(c.canvas.height / 2)) : null,
      d = two ? h2 || tmp : c,
      kd = h2 ? k / 2 : k;
    for (let j = 0; j < n; j++) {
      const z = sc * Math.exp(-smear * (n > 1 ? j / (n - 1) - 0.5 : 0));
      d.globalAlpha = 1 / (j + 1); // a running mean of the samples
      at(d, z, kd);
      d.drawImage(src, 0, 0, W, H);
    }
    if (two) {
      const gap = smear / (n - 1);
      for (let j = 0; j < 4; j++) {
        c.globalAlpha = 1 / (j + 1);
        at(c, Math.exp(-gap * (j / 4 - 0.375)));
        c.drawImage(d.canvas, 0, 0, W, H);
      }
      d.globalAlpha = 1;
      if (d === tmp) tmp.setTransform(k, 0, 0, k, 0, 0);
    }
    c.globalAlpha = 1;
    c.setTransform(k, 0, 0, k, 0, 0);
  }
  T.zoom = function (ctx, B, env) {
    const o = optsOf(env),
      W = env.W,
      H = env.H,
      s = sheet(env),
      [cx, cy] = pointOf(o.at),
      Z = zoomScale(env.p, num(o.amount) ? clamp(o.amount, 1.5, 6) : 3),
      blur = num(o.blur) ? clamp(o.blur) : o.blur === false ? 0 : 1,
      shutter = 0.5 * (1 / 24) / Math.max(0.2, env.opts.duration || 0.8), // half a frame's worth of progress
      A = env.outgoing();
    const LA = env.layer(0),
      LB = env.layer(1);
    if (Z.mix < 1) zoomBlit(LA, A, cx, cy, Z.a, blur * Z.va * shutter * 8, W, H, env.layer(4));
    if (Z.mix > 0) zoomBlit(LB, B, cx, cy, Z.b, blur * Z.vb * shutter * 8, W, H, env.layer(4));
    ctx.save();
    clipTo(ctx, s);
    if (Z.mix < 1) ctx.drawImage(LA.canvas, 0, 0, W, H);
    if (Z.mix > 0) {
      ctx.globalAlpha = Z.mix;
      ctx.drawImage(LB.canvas, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (Z.flash > 0.01) {
      // a breath of light where the two pictures meet: a glow about the point the camera flies through
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(W, H) * 0.6);
      g.addColorStop(0, `rgba(255,255,255,${0.55 * Z.flash})`);
      g.addColorStop(1, `rgba(255,255,255,${0.12 * Z.flash})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
    env.border();
    env.incoming = Z.mix; // engine.js: the held title fades in by it
    const M = z => [z, 0, 0, z, cx - z * cx, cy - z * cy];
    env.carry(M(Z.b), M(Z.a));
    if (QA()) {
      const L = env.layer(3);
      L.globalAlpha = Z.mix;
      L.drawImage(LB.canvas, 0, 0, W, H);
      L.globalAlpha = 1;
      env.reveal(L.canvas);
    }
  };

  // ── flash ──
  T.flash = function (ctx, B, env) {
    const o = optsOf(env),
      W = env.W,
      H = env.H,
      F = flashEnvelope(env.p, num(o.peak) ? clamp(o.peak) : 0.6),
      c1 = colorOf(env, o.color, '#ff8a3d'),
      c2 = colorOf(env, o.color2, '#ffd9a0'),
      rng = R.rng(env.seed + 5),
      sweep = (rng() < 0.5 ? -1 : 1) * 1; // which way the leak drifts
    // the new scene comes in under the brightest moment
    R.reveal(ctx, B, env, m => {
      if (F.mix <= 0) return false;
      m.fillStyle = `rgba(0,0,0,${F.mix})`;
      m.fillRect(0, 0, W, H);
      return true;
    }, { single: true });
    ctx.save();
    // the blow-out: the picture added to itself (its highlights clip first), then the leak, then the white
    if (F.white > 0.02) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = F.white * 0.22;
      ctx.drawImage(ctx.canvas, 0, 0, W, H);
    }
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 1;
    let hx = W / 2,
      hy = H / 2;
    for (let j = 0; j < 3; j++) {
      // a leak enters from an edge of the frame (where the film was fogged), never a wash over the middle
      const side = (j + (rng() < 0.5 ? 0 : 1)) % 2,
        x0 = side ? W * (0.92 + 0.2 * rng()) : W * (0.08 - 0.2 * rng()),
        y0 = (0.12 + 0.76 * rng()) * H,
        r = (0.32 + 0.22 * rng()) * Math.max(W, H),
        x = x0 + sweep * (env.p - 0.5) * W * (0.35 + 0.4 * rng()),
        y = y0 + (rng() - 0.5) * 0.25 * H * env.p,
        g = ctx.createRadialGradient(x, y, 0, x, y, r),
        col = j === 1 ? c2 : c1;
      if (j === 0) (hx = x), (hy = y);
      g.addColorStop(0, R.rgba(col, 0.68 * F.leak));
      g.addColorStop(0.4, R.rgba(col, 0.3 * F.leak));
      g.addColorStop(1, R.rgba(col, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    if (F.white > 0.01) {
      // the blow-out blooms from the brightest leak: never one flat colour over the frame (the frame guard)
      const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, Math.hypot(W, H));
      // warm, and never the whole frame at full white: the leak keeps its colour and the picture its shapes
      const wc = R.mix(c2, '#ffffff', 0.5);
      g.addColorStop(0, R.rgba(wc, F.white));
      g.addColorStop(0.5, R.rgba(wc, F.white * 0.45));
      g.addColorStop(1, R.rgba(wc, F.white * 0.2));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  };

  // ── panels ──
  T.panels = function (ctx, B, env) {
    const o = optsOf(env),
      W = env.W,
      H = env.H,
      s = sheet(env),
      n = num(o.count) ? clamp(Math.round(o.count), 2, 6) : 3,
      dir = DIRS.includes(o.dir) ? o.dir : 'left',
      rows = dir === 'left' || dir === 'right', // rows slide sideways, columns up and down
      first = dir === 'left' || dir === 'up' ? -1 : 1,
      off = panelOffsets(env.p, n, 'inOutQuart'),
      A = env.outgoing(),
      dev = A.width / W,
      edge = o.color === false ? null : colorOf(env, o.color, 'accent'),
      kIn = E('outCubic')(clamp(env.p * 1.1)),
      zb = 1 + 0.07 * (1 - kIn),
      cx = W / 2,
      cy = H / 2;
    ctx.save();
    clipTo(ctx, s);
    // the new scene, settling in from just behind the panels, in their shade at first
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(zb, zb);
    ctx.translate(-cx, -cy);
    ctx.drawImage(B, 0, 0, W, H);
    ctx.restore();
    ctx.fillStyle = `rgba(0,0,0,${0.38 * (1 - kIn)})`;
    ctx.fillRect(0, 0, W, H);
    const span = rows ? s.h / n : s.w / n,
      travel = (rows ? s.w : s.h) + 120;
    for (let j = 0; j < n; j++) {
      const sg = j % 2 ? -first : first,
        d = off[j] * travel * sg,
        x = rows ? s.x + d : s.x + j * span,
        y = rows ? s.y + j * span : s.y + d,
        w = rows ? s.w : span,
        h = rows ? span : s.h,
        sx = rows ? s.x : s.x + j * span,
        sy = rows ? s.y + j * span : s.y;
      if (off[j] >= 1) continue;
      if (off[j] > 0) {
        // its shadow on the new scene
        softShadow(ctx, q => q.rect(x + 2, y + 2, w - 4, h - 4), 40, 0, 10, `rgba(0,0,0,${0.45 * Math.sin(PI * Math.min(1, off[j] * 1.6 + 0.2))})`);
      }
      ctx.drawImage(A, Math.round(sx * dev), Math.round(sy * dev), Math.round(w * dev), Math.round(h * dev), x, y, w, h);
      if (edge && off[j] > 0) {
        // a thin edge of colour on the cut sides of the panel
        ctx.fillStyle = edge;
        const t = 6;
        if (rows) {
          if (j > 0) ctx.fillRect(x, y, w, t);
          if (j < n - 1) ctx.fillRect(x, y + h - t, w, t);
        } else {
          if (j > 0) ctx.fillRect(x, y, t, h);
          if (j < n - 1) ctx.fillRect(x + w - t, y, t, h);
        }
      }
    }
    ctx.restore();
    env.border();
    env.carry([zb, 0, 0, zb, cx - zb * cx, cy - zb * cy], null);
    revealBy(
      env,
      m => {
        for (let j = 0; j < n; j++) {
          if (off[j] >= 1) continue;
          const sg = j % 2 ? -first : first,
            d = off[j] * travel * sg;
          if (rows) m.fillRect(s.x + d, s.y + j * span, s.w, span);
          else m.fillRect(s.x + j * span, s.y + d, span, s.h);
        }
      },
      true,
    );
  };

  // ── stripes ──
  T.stripes = function (ctx, B, env) {
    const o = optsOf(env),
      W = env.W,
      H = env.H,
      n = num(o.count) ? clamp(Math.round(o.count), 3, 14) : 7,
      ang = ((num(o.angle) ? clamp(o.angle, -45, 45) : -12) * PI) / 180,
      D = Math.hypot(W, H) + 20,
      bw = D / n,
      sp = stripeSpans(env.p, n, env.opts.ease === 'linear' ? 'ioCubic' : env.opts.ease),
      band = o.color === false ? null : colorOf(env, o.color, 'accent'),
      band2 = band ? R.hex(R.mix(band, '#ffffff', 0.22)) : null; // a colour string: a bare [r, g, b] is no fillStyle (the band came out white)
    // in the stripes' own frame: rotated about the frame's centre, x along a stripe, y across
    const frame = c => {
        c.translate(W / 2, H / 2);
        c.rotate(ang);
      },
      span = (c, j, k) => {
        if (k <= 0) return false;
        const from = j % 2 ? 1 : -1, // alternate stripes come in from opposite sides
          y = -D / 2 + j * bw,
          len = D * k;
        c.rect(from < 0 ? -D / 2 : D / 2 - len, y - 0.5, len, bw + 1);
        return true;
      };
    R.reveal(ctx, B, env, m => {
      m.save();
      frame(m);
      m.fillStyle = '#000';
      m.beginPath();
      let any = false;
      for (let j = 0; j < n; j++) any = span(m, j, sp[j].b) || any;
      if (any) m.fill();
      m.restore();
      return any;
    }, {
      single: true,
      under: band
        ? c => {
            c.save();
            frame(c);
            for (let j = 0; j < n; j++) {
              if (sp[j].b >= 1) continue;
              c.beginPath();
              if (span(c, j, sp[j].c)) {
                c.fillStyle = j % 2 ? band2 : band;
                c.fill();
              }
            }
            c.restore();
          }
        : null,
    });
  };

  // ── registration ──
  /** The type's default length and ease for the cut into scene i — a motion signature's ease and tempo where it applies. */
  function defaultsOf(type, sig) {
    const d = TYPES[type],
      out = { duration: d.duration, ease: d.ease };
    if (sig && d.sig) {
      if (sig.camera && sig.camera.ease && R.ease[sig.camera.ease]) out.ease = sig.camera.ease;
      if (num(sig.tempo)) out.duration = +(d.duration * clamp(Math.sqrt(sig.tempo), 0.85, 1.3)).toFixed(3);
    }
    return out;
  }
  const sigNow = () => {
    try {
      return R.motion && R.motion.sig ? R.motion.sig() : null;
    } catch (e) {
      return null;
    }
  };
  // a cut that moves the pictures draws the outgoing one itself: at its first instant (k = 0) that is exactly the frame
  // before — no sub-pixel resample of a half, no lifted sheet — so a cut at a loop's seam closes byte for byte
  const still = draw =>
    function (ctx, B, env) {
      if (!(env.k <= 0)) return draw(ctx, B, env);
      const s = sheet(env);
      ctx.save();
      clipTo(ctx, s);
      ctx.drawImage(env.outgoing(), 0, 0, env.W, env.H);
      ctx.restore();
      env.border();
      env.incoming = 0;
      revealBy(env, () => {});
    };
  for (const name of Object.keys(T)) if (TYPES[name].moves) T[name] = still(T[name]);
  for (const [name, fn] of Object.entries(T)) {
    const d = TYPES[name];
    fn.defaults = () => defaultsOf(name, sigNow());
    fn.sfx = Object.assign({}, d.sfx);
    if (d.moves) fn.moves = true;
    if (d.holdTitle) fn.holdTitle = true;
    if (R.transitions) R.transitions[name] = fn;
  }

  // ══════════════════════════ the fold block ══════════════════════════════════
  const FOLDS = ['gatefold', 'accordion', 'corner'];
  const SPRITES = new Map();
  /** The card's face — paper, object, label, note — painted into a sprite (the layout QA muted: it reads the live face once the card is open). */
  function faceSprite(S, spec, w, h, paint) {
    const scale = (R.state && R.state.scale) || 1,
      key = [S.i, spec.__n, Math.round(w), Math.round(h), scale, R.palette && R.palette.accent, S.style && S.style.id].join('|');
    let c = SPRITES.get(key);
    if (c) return c;
    if (SPRITES.size > 24) SPRITES.clear();
    c = R.makeCanvas(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
    const x = c.getContext('2d'),
      mute = R.qa.mute;
    x.setTransform(scale, 0, 0, scale, 0, 0);
    R.qa.mute = true;
    try {
      paint(x, 0, 0);
    } finally {
      R.qa.mute = mute;
    }
    SPRITES.set(key, c);
    return c;
  }
  /** The card's size inside the block's box. */
  function cardBox(spec, box) {
    const w = Math.min(box.w * 0.86, spec.style === 'accordion' ? 720 : 760),
      h = Math.min(box.h * 0.94, spec.style === 'accordion' ? w * 1.05 : w * 1.02);
    return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
  }
  /** The card's paper: as written, else white on a light scene and a dark sheet (the readable ink, nearly black) on a dark one. */
  function paperOf(S, spec) {
    if (spec.paper != null) return R.blocks.color(S, spec.paper);
    return R.lum(S.ink) > 0.5 ? R.mix(S.ink, '#0b0b14', 0.86) : R.blocks.color(S, 'white');
  }
  /** Paint the card's face at (x, y): the paper, the object, the label and the note (reported to the QA when it is the live face). */
  function paintFace(ctx, S, spec, cb, x, y) {
    const paper = paperOf(S, spec),
      ink = spec.ink ? R.blocks.color(S, spec.ink) : R.lum(paper) > 0.45 ? '#1f2340' : '#ffffff',
      accent = R.blocks.color(S, spec.color == null ? 'accent' : spec.color),
      r = Math.min(34, cb.w * 0.05);
    ctx.save();
    R.shapes.roundRect(ctx, x, y, cb.w, cb.h, r);
    ctx.fillStyle = paper;
    ctx.fill();
    ctx.clip();
    // a band of the accent across the top: where the card's object sits
    const top = cb.h * (spec.label ? 0.6 : 1);
    ctx.fillStyle = R.mix(accent, paper, 0.78);
    ctx.fillRect(x, y, cb.w, top);
    ctx.restore();
    if (R.lum(paper) < 0.25) {
      // a dark sheet on a dark scene: a faint rim of light shows its edge
      R.shapes.roundRect(ctx, x + 1, y + 1, cb.w - 2, cb.h - 2, r);
      ctx.strokeStyle = 'rgba(255,255,255,.14)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    const size = Math.min(cb.w * 0.5, top * 0.78);
    if (spec.object) S.obj(ctx, spec.object, x + cb.w / 2, y + top / 2, size, { k: 1, params: spec.params, colors: spec.colors });
    let ty = y + top + (cb.h - top) * (spec.note ? 0.36 : 0.5);
    if (spec.label) {
      R.blocks.text(ctx, S, spec.label, x + cb.w / 2, ty, { size: Math.min(78, cb.w * 0.11), maxWidth: cb.w * 0.86, maxLines: 1, color: ink, accent, block: 'fold', box: { x, y, w: cb.w, h: cb.h } });
      ty += Math.min(78, cb.w * 0.11) * 0.95;
    }
    if (spec.note) R.blocks.text(ctx, S, spec.note, x + cb.w / 2, ty, { size: Math.min(46, cb.w * 0.065), font: 'body', weight: 500, maxWidth: cb.w * 0.86, maxLines: 1, color: R.mix(ink, paper, 0.25), block: 'fold', box: { x, y, w: cb.w, h: cb.h } });
  }
  /**
   * A soft shadow of a large shape, drawn at a quarter of the canvas's size and laid over it: a blur of 40–90 px over most
   * of the frame is the costliest thing a 2D canvas does on a CPU, and a shadow that soft has no detail a quarter of the
   * pixels would lose. `shape(c)` traces the path in the coordinates of ctx's current transform; only the shadow lands
   * (the shape itself is thrown off the small canvas). The current clip of ctx still applies.
   */
  let quarter = null;
  function softShadow(ctx, shape, blur, ox, oy, color) {
    const cw = ctx.canvas.width,
      ch = ctx.canvas.height,
      w = Math.max(1, Math.ceil(cw / 4)),
      h = Math.max(1, Math.ceil(ch / 4));
    if (typeof document === 'undefined') return;
    if (!quarter || quarter.canvas.width !== w || quarter.canvas.height !== h) {
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      quarter = cv.getContext('2d');
    }
    const q = quarter,
      m = ctx.getTransform(),
      D = 4 * Math.max(cw, ch) + 1000;
    q.setTransform(1, 0, 0, 1, 0, 0);
    q.globalAlpha = 1;
    q.shadowColor = 'rgba(0,0,0,0)';
    q.clearRect(0, 0, w, h);
    // ctx's transform at a quarter, then everything moved D device px left — the shadow's offset brings it back
    q.setTransform(m.a / 4, m.b / 4, m.c / 4, m.d / 4, m.e / 4 - D / 4, m.f / 4);
    q.shadowColor = color;
    q.shadowBlur = blur / 4;
    q.shadowOffsetX = (D + ox * Math.hypot(m.a, m.b)) / 4;
    q.shadowOffsetY = (oy * Math.hypot(m.c, m.d)) / 4;
    q.beginPath();
    shape(q);
    q.fillStyle = '#000';
    q.fill();
    q.shadowColor = 'rgba(0,0,0,0)';
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(q.canvas, 0, 0, w, h, 0, 0, w * 4, h * 4);
    ctx.restore();
  }
  /** Only the soft shadow of a filled shape (the shape itself lands far off the canvas): a contact shadow under paper. */
  function shadowOnly(ctx, path, blur, offY, alpha) {
    const m = ctx.getTransform(),
      D = 20000;
    ctx.save();
    ctx.shadowColor = `rgba(0,0,0,${alpha})`;
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = D * m.a;
    ctx.shadowOffsetY = D * m.b + offY;
    ctx.translate(-D, 0);
    ctx.beginPath();
    path(ctx);
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.restore();
  }
  /** Strips of the face sprite foreshortened about a hinge, lit by angle (the same model as the fold cut). */
  function drawFlap(ctx, img, scale, o) {
    // o: { hinge (screen along), len, theta, sgn, src0 (sprite along of the hinge), cross0, cross1, hor, back, mid, P }
    const strips = flapStrips(o.hinge, o.len, o.theta, o.sgn, o.mid, o.P, 24),
      cm = (o.cross0 + o.cross1) / 2;
    for (const st of strips) {
      const s0 = cm + (o.cross0 - cm) * (1 + (st.s - 1) * 0.6),
        s1 = cm + (o.cross1 - cm) * (1 + (st.s - 1) * 0.6),
        w = st.a1 - st.a0 + 0.75;
      const dst = o.hor ? [st.a0 - 0.35, s0, w, s1 - s0] : [s0, st.a0 - 0.35, s1 - s0, w];
      if (st.front) {
        const sa = o.sgn > 0 ? o.src0 + st.u0 : o.src0 - st.u1,
          src = o.hor ? [sa, o.scross0, st.u1 - st.u0, o.scross1 - o.scross0] : [o.scross0, sa, o.scross1 - o.scross0, st.u1 - st.u0];
        ctx.drawImage(img, src[0] * scale, src[1] * scale, Math.max(1, src[2] * scale), Math.max(1, src[3] * scale), dst[0], dst[1], dst[2], dst[3]);
        const dark = (1 - st.lit) * 0.5;
        if (dark > 0.004) {
          // the shade on the strip's own width (the 0.75 px overlap left out: no darker seams between strips)
          ctx.fillStyle = `rgba(0,0,0,${dark})`;
          ctx.fillRect(dst[0], dst[1], o.hor ? dst[2] - 0.75 : dst[2], o.hor ? dst[3] : dst[3] - 0.75);
        }
      } else {
        const f = clamp(st.u0 / o.len); // 0 at the crease, 1 at the free edge: the paper darkens into the fold
        ctx.fillStyle = R.mix(R.mix(o.back, '#ffffff', 0.1 * f), '#000000', clamp((1 - st.lit) * 0.32 + 0.16 * (1 - f) * (1 - f)));
        ctx.fillRect(dst[0], dst[1], dst[2], dst[3]);
      }
    }
  }
  R.blocks.define('fold', {
    about:
      'A card that unfolds from a crease — a gatefold (two doors swinging open), an accordion (a zig-zag of panels dropping open) or a folded corner turning back — each facet foreshortened and lit by its angle, its face (an object, a label, a note) revealed as it opens.',
    params: {
      style: "'gatefold' (default) | 'accordion' | 'corner' — how the card is folded",
      label: 'the card’s headline (one line)',
      note: 'a smaller line under it',
      object: 'a library object on the card’s face',
      panels: "accordion: 2–5 panels (default 3)",
      color: 'the accent: the band behind the object and the back of the folded paper (default the accent)',
      paper: "the card's paper (default: white on a light scene, a dark sheet on a dark one)",
      dur: 'seconds the unfolding takes (default 1.1)',
      params: 'parameters of a parametric object',
      colors: 'slot overrides of the object',
    },
    example: "{ type: 'fold', style: 'gatefold', object: 'bulb', label: 'one idea', note: 'unfolded', at: '@idea' }",
    entrance: '`dur` (1.1 s) — the card is fully open and its face settled',
    lands: (spec, inside, k) => (num(spec.dur) ? spec.dur : 1.1) * (inside ? 1 : 1),
    check(spec, fail) {
      if (spec.style != null && !FOLDS.includes(spec.style)) fail(`style must be ${FOLDS.join(', ')} (got ${quote(spec.style)})`);
      if (spec.panels != null && !(Number.isInteger(spec.panels) && spec.panels >= 2 && spec.panels <= 5)) fail(`panels must be a whole number 2–5 (got ${quote(spec.panels)})`);
      if (spec.dur != null && !(num(spec.dur) && spec.dur >= 0.3 && spec.dur <= 4)) fail(`dur must be seconds, 0.3–4 (got ${quote(spec.dur)})`);
      if (!spec.label && !spec.object) fail('needs a `label` or an `object` for the card’s face');
    },
    draw(ctx, S, spec, box, T) {
      const style = spec.style || 'gatefold',
        dur = num(spec.dur) ? spec.dur : 1.1,
        raw = R.blocks.pop(S, T, dur),
        k = E('ioCubic')(clamp(raw)),
        cb = cardBox(spec, box),
        accent = R.blocks.color(S, spec.color == null ? 'accent' : spec.color),
        back = R.mix(accent, paperOf(S, spec), 0.22); // the outside of the fold: the accent, a little chalky
      if (raw <= 0) return;
      // the card itself arrives folded: it pops in over the first fifth, then opens
      const appear = clamp(raw / 0.22),
        sc = lerp(0.86, 1, E('outBack')(appear));
      R.qa.add({ kind: 'figure', scene: S.i, x: cb.x, y: cb.y, w: cb.w, h: cb.h, block: 'fold' }, ctx);
      if (k >= 1) {
        // open: the live face, every label reported where it lands
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,.22)';
        ctx.shadowBlur = 30;
        ctx.shadowOffsetY = 12;
        R.shapes.roundRect(ctx, cb.x, cb.y, cb.w, cb.h, Math.min(34, cb.w * 0.05));
        ctx.fillStyle = '#000';
        ctx.fill();
        ctx.restore();
        paintFace(ctx, S, spec, cb, cb.x, cb.y);
        return;
      }
      spec.__n = spec.__n || (S.blocks || []).indexOf(spec);
      const img = faceSprite(S, spec, cb.w, cb.h, (x, X, Y) => paintFace(x, S, spec, cb, X, Y)),
        scale = img.width / cb.w,
        P = 1.5 * Math.max(R.W, R.H),
        kk = clamp((raw - 0.15) / 0.85),
        open = E('ioCubic')(kk);
      ctx.save();
      ctx.globalAlpha *= clamp(appear * 2.5);
      const cx = cb.x + cb.w / 2,
        cy = cb.y + cb.h / 2;
      ctx.translate(cx, cy);
      ctx.scale(sc, sc);
      ctx.translate(-cx, -cy);
      // the contact shadow, as wide as what is open
      if (style === 'gatefold') {
        const q = cb.w / 4,
          theta = PI * (1 - open); // π: shut over the middle, 0: open flat
        // the middle panel
        const sw = 2 * q + 2 * q * Math.max(0, Math.cos(theta)); // the middle panel and the doors' footprint on the page
        shadowOnly(ctx, c => c.rect(cx - sw / 2 + 6, cb.y + 6, sw - 12, cb.h - 12), 26, 12, 0.25);
        ctx.drawImage(img, q * scale, 0, 2 * q * scale, cb.h * scale, cb.x + q, cb.y, 2 * q, cb.h);
        // its shade where the doors still stand over it
        const sh = 0.3 * Math.pow(Math.sin(theta), 1.5),
          reach = q * (0.25 + 0.45 * Math.sin(theta)); // a standing door shades the panel by its hinge, not across it
        if (sh > 0.01) {
          for (const sg of [-1, 1]) {
            const hx = sg < 0 ? cb.x + q : cb.x + 3 * q,
              g = ctx.createLinearGradient(hx, 0, hx - sg * reach, 0);
            g.addColorStop(0, `rgba(0,0,0,${sh})`);
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.fillRect(Math.min(hx, hx - sg * reach), cb.y, reach, cb.h);
          }
        }
        // the two doors: hinged at the middle panel's edges; the left one lies to the left at rest (sgn −1)
        for (const sg of [-1, 1])
          drawFlap(ctx, img, scale, {
            hinge: sg < 0 ? cb.x + q : cb.x + 3 * q,
            len: q,
            theta,
            sgn: sg,
            src0: sg < 0 ? q : 3 * q,
            cross0: cb.y,
            cross1: cb.y + cb.h,
            scross0: 0,
            scross1: cb.h,
            hor: true,
            back,
            mid: cx,
            P,
          });
        if (theta > PI * 0.82) {
          // shut: the doors meet in a seam down the middle, a sliver of shade between them
          const a = clamp((theta - PI * 0.82) / (PI * 0.18));
          ctx.fillStyle = `rgba(0,0,0,${0.28 * a})`;
          ctx.fillRect(cx - 1.5, cb.y, 3, cb.h);
          ctx.fillStyle = `rgba(255,255,255,${0.35 * a})`;
          ctx.fillRect(cx + 1.5, cb.y, 1.5, cb.h);
        }
      } else if (style === 'accordion') {
        const n = Number.isInteger(spec.panels) ? spec.panels : 3,
          ph = cb.h / n,
          phi = (PI / 2) * 0.92 * (1 - open); // each panel's tilt out of the page
        let y = cb.y;
        // the stack's shadow
        shadowOnly(ctx, c => c.rect(cb.x + 6, cb.y + 4, cb.w - 12, Math.max(1, n * ph * Math.cos(phi) - 8)), 24, 10, 0.25);
        for (let j = 0; j < n; j++) {
          const hj = ph * Math.cos(phi),
            up = j % 2 === 0, // a mountain fold: the panel's lower edge comes toward the lens; a valley: its upper edge
            rows = 16;
          // the facet's light: the panels facing up take the light, the ones facing down are in shade (per row, on the
          // row's own foreshortened width: no shade past the paper's edge)
          const dark = up ? 0.04 + 0.1 * Math.sin(phi) : 0.08 + 0.42 * Math.sin(phi),
            d0 = up ? dark * 0.4 : dark,
            d1 = up ? dark : dark * 0.55;
          // the panel is a trapezoid (its near edge wider): clipped to it, so its sides are straight lines, never steps
          const wAt = v => cb.w * (P / (P - ph * Math.sin(phi) * (up ? v : 1 - v))),
            wt = wAt(0),
            wb = wAt(1);
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(cx - wt / 2, y);
          ctx.lineTo(cx + wt / 2, y);
          ctx.lineTo(cx + wb / 2, y + hj);
          ctx.lineTo(cx - wb / 2, y + hj);
          ctx.closePath();
          ctx.clip();
          for (let r = 0; r < rows; r++) {
            const v0 = r / rows,
              v1 = (r + 1) / rows,
              w = Math.max(wAt(v0), wAt(v1)) + 2;
            ctx.drawImage(img, 0, (j * ph + v0 * ph) * scale, cb.w * scale, Math.max(1, (v1 - v0) * ph * scale), cx - w / 2, y + hj * v0, w, hj * (v1 - v0) + 0.75);
          }
          if (Math.max(d0, d1) > 0.004) {
            const g = ctx.createLinearGradient(0, y, 0, y + hj);
            g.addColorStop(0, `rgba(0,0,0,${d0})`);
            g.addColorStop(1, `rgba(0,0,0,${d1})`);
            ctx.fillStyle = g;
            ctx.fillRect(cx - Math.max(wt, wb) / 2 - 2, y, Math.max(wt, wb) + 4, hj + 1);
          }
          ctx.restore();
          y += hj;
        }
      } else {
        // corner: the bottom-right corner is folded over the face and turns back to lie flat
        const span = Math.min(cb.w, cb.h) * 0.42, // folded: a dog-ear over the corner, most of the face already seen
          q = lerp(span, 0, open), // how far the fold line stands from the corner (along the diagonal)
          ux = -Math.SQRT1_2,
          uy = -Math.SQRT1_2,
          C = [cb.x + cb.w, cb.y + cb.h],
          dist = p => (p[0] - C[0]) * ux + (p[1] - C[1]) * uy, // from the corner, inward
          poly = [[cb.x, cb.y], [cb.x + cb.w, cb.y], C, [cb.x, cb.y + cb.h]];
        // the part of the face that is flat: farther from the corner than the line
        const cut = [];
        for (let i = 0; i < 4; i++) {
          const a = poly[i],
            b = poly[(i + 1) % 4],
            fa = dist(a) - q,
            fb = dist(b) - q;
          if (fa >= 0) cut.push(a);
          if (fa >= 0 !== fb >= 0) {
            const t = fa / (fa - fb);
            cut.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
          }
        }
        shadowOnly(ctx, c => cut.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))), 26, 12, 0.25);
        ctx.save();
        ctx.beginPath();
        cut.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(img, 0, 0, img.width, img.height, cb.x, cb.y, cb.w, cb.h);
        ctx.restore();
        if (q > 1) {
          // the folded triangle: the corner reflected over the line, the paper's back, lit like a curl
          const L = [C[0] + ux * q, C[1] + uy * q],
            a = [L[0] - uy * q * 1.6, L[1] + ux * q * 1.6],
            b = [L[0] + uy * q * 1.6, L[1] - ux * q * 1.6],
            refl = p => {
              const s2 = 2 * (dist(p) - q);
              return [p[0] - s2 * ux, p[1] - s2 * uy];
            },
            tri = [];
          // the lifted part of the card (nearer the corner than the line), reflected
          for (let i = 0; i < 4; i++) {
            const p0 = poly[i],
              p1 = poly[(i + 1) % 4],
              fa = dist(p0) - q,
              fb = dist(p1) - q;
            if (fa < 0) tri.push(refl(p0));
            if (fa < 0 !== fb < 0) {
              const t = fa / (fa - fb);
              tri.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]);
            }
          }
          void a;
          void b;
          if (tri.length > 2) {
            ctx.save();
            ctx.shadowColor = 'rgba(0,0,0,.3)';
            ctx.shadowBlur = 18;
            ctx.shadowOffsetX = -6;
            ctx.shadowOffsetY = -4;
            ctx.beginPath();
            tri.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
            ctx.closePath();
            ctx.fillStyle = back;
            ctx.fill();
            ctx.restore();
            ctx.save();
            ctx.beginPath();
            tri.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
            ctx.closePath();
            ctx.clip();
            const g = ctx.createLinearGradient(L[0], L[1], L[0] + ux * q, L[1] + uy * q);
            g.addColorStop(0, 'rgba(0,0,0,.28)');
            g.addColorStop(0.18, 'rgba(255,255,255,.28)');
            g.addColorStop(1, 'rgba(0,0,0,.06)');
            ctx.fillStyle = g;
            ctx.fillRect(cb.x - 10, cb.y - 10, cb.w + 20, cb.h + 20);
            ctx.restore();
          }
        }
      }
      ctx.restore();
    },
  });

  // ══════════════════════════ rack focus ══════════════════════════════════════
  const RACK_KEYS = ['at', 'from', 'to', 'dur', 'aperture'];
  /** The lens focus track a rack writes: [[0, from], [at, from], [at + dur, to, 'ioCubic']] (scene-local seconds). */
  function rackFocus(at, o) {
    const dur = num(o.dur) ? o.dur : 0.6,
      t0 = Math.max(0, at - dur * 0.5);
    return [[0, o.from == null ? 'near' : o.from], [t0, o.from == null ? 'near' : o.from], [t0 + dur, o.to == null ? 'figure' : o.to, 'ioCubic']];
  }
  const rackOf = v => (typeof v === 'string' || num(v) ? { at: v } : plain(v) ? v : null);
  function validate(video) {
    const out = [],
      scenes = (video && video.scenes) || [];
    scenes.forEach((sc, i) => {
      if (!plain(sc)) return;
      const where = `scene ${i + 1}`;
      const tr = sc.transition;
      if (plain(tr) && TYPES[tr.type]) {
        const ok = COMMON.concat(TYPES[tr.type].keys),
          t = tr.type;
        for (const k of Object.keys(tr)) if (!ok.includes(k)) out.push(`${where}: transition ${t} has no key ${quote(k)} (${t} takes ${ok.filter(x => x !== 'moves').join(', ')})`);
        if (tr.dir != null && !DIRS.includes(tr.dir)) out.push(`${where}: transition ${t}.dir must be ${DIRS.join(', ')} — got ${quote(tr.dir)}`);
        if (t === 'curl' && tr.from != null && !CORNERS.includes(tr.from)) out.push(`${where}: transition curl.from is the corner that peels — ${CORNERS.join(', ')} — got ${quote(tr.from)}`);
        if (t === 'shape' && tr.shape != null && !(SHAPES.includes(tr.shape) || (typeof tr.shape === 'string' && R.objects.has(tr.shape))))
          out.push(`${where}: transition shape.shape must be ${SHAPES.join(', ')} or a library object (${R.objects.names().join(', ')}) — got ${quote(tr.shape)}`);
        if (tr.at != null && !(Array.isArray(tr.at) && tr.at.length === 2 && num(tr.at[0]) && num(tr.at[1]))) out.push(`${where}: transition ${t}.at is a point [x, y] in frame px — got ${quote(tr.at)}`);
        for (const [k, lo, hi] of [['crease', 0.2, 0.8], ['shadow', 0, 1], ['amount', 1.5, 6], ['blur', 0, 1], ['peak', 0, 1], ['count', t === 'panels' ? 2 : 3, t === 'panels' ? 6 : 14], ['angle', -45, 45], ['waves', 1, 3], ['spin', -720, 720]])
          if (tr[k] != null && !(k === 'blur' && tr[k] === false) && !(num(tr[k]) && tr[k] >= lo && tr[k] <= hi)) out.push(`${where}: transition ${t}.${k} must be a number ${lo}…${hi} — got ${quote(tr[k])}`);
      }
      if (sc.rack != null) {
        const r = rackOf(sc.rack);
        if (!r || r.at == null) {
          out.push(`${where}: rack is a word ('@word') or { at, from, to, dur, aperture } — got ${quote(sc.rack)}`);
          return;
        }
        for (const k of Object.keys(r)) if (!RACK_KEYS.includes(k)) out.push(`${where}: rack has no key ${quote(k)} (it takes ${RACK_KEYS.join(', ')})`);
        try {
          R.timeOf(i, r.at);
        } catch (e) {
          out.push(`${where} rack.at: ${String(e.message).replace(/^scene \d+: /, '')}`);
        }
        if (r.dur != null && !(num(r.dur) && r.dur >= 0.1 && r.dur <= 4)) out.push(`${where}: rack.dur must be seconds, 0.1–4 — got ${quote(r.dur)}`);
        if (r.aperture != null && !(num(r.aperture) && r.aperture > 0 && r.aperture <= 1)) out.push(`${where}: rack.aperture must be 0…1 — got ${quote(r.aperture)}`);
        if (plain(sc.lens) && sc.lens.focus != null) out.push(`${where}: rack writes the lens's focus, and this scene's lens has a focus of its own — keep one (rack: '@word', or lens.focus as a track)`);
        if (sc.lens === false) out.push(`${where}: rack racks the lens, and lens: false turns it off here — drop one`);
      }
    });
    return out;
  }
  /** Boot: a scene's `rack` becomes its lens's focus track (modules/multiplane.js reads the lens after this). */
  function boot(env) {
    const v = (env && env.video) || R._video;
    if (!v || !Array.isArray(v.scenes)) return;
    v.scenes.forEach((sc, i) => {
      if (!plain(sc) || sc.rack == null) return;
      const r = rackOf(sc.rack);
      if (!r || r.at == null) return;
      const at = R.timeOf(i, r.at),
        lens = Object.assign({ aperture: num(r.aperture) ? r.aperture : 0.6 }, plain(sc.lens) ? sc.lens : null);
      lens.focus = rackFocus(at, r);
      sc.lens = lens;
    });
  }

  const def = R.extend({
    id: 'cuts',
    order: 16,
    about:
      "premium cuts and paper folds — transition types fold (a paper fold), curl (a page curl), shape (circle, diamond, blob or a library object grows from a point), liquid (a fluid wipe with a meniscus), zoom (zoom-through with motion blur), flash (a light leak), panels (the picture splits into panels that slide apart), stripes (venetian stripes), each with its own length, ease and sound; a `fold` block (a card that unfolds: gatefold, accordion, corner); a scene's `rack: '@word'` racks the lens's focus onto the figure on the word",
    keys: { scene: ['rack'] },
    boot,
    validate,
    catalog: [
      {
        title: "Transitions (`transition: { type, duration, ease, … }` on the scene the cut leads into; modules/cuts.js adds the premium ones)",
        columns: ['type', 'length · ease', 'keys', 'what it does'],
        rows: [
          ['cut', '0', '—', 'a hard cut: the new scene is simply there (no sound)'],
          ['dissolve', '0.9 · ioCubic', 'scale, band', 'an organic noise dissolve (the default when a style names none)'],
          ['wipe', 'the style’s', 'angle, feather, bands, bandWidth', 'an angled soft wipe, bands of colour ahead of it'],
          ['iris', 'the style’s', 'x, y, feather, ring, ringWidth, ringGlow', 'a circle opens from a point, a glowing ring on its edge'],
          ['brush', 'the style’s', 'strokes, wet, wetAlpha', 'broad brush strokes paint the new scene on'],
          ['tear', 'the style’s', 'tilt, jag, rim, paper, shadow', 'the top sheet is torn away'],
          ['push · slide', '0.9 · ioCubic', 'dir, shadow', 'the pictures move (engine.js): see "Cuts that move"'],
          ['match · morph · into', '0.9 · ioCubic', 'from, to · target, stop', 'the cut hides in a movement (modules/morph.js, modules/graphics.js)'],
          ['dots · pixels · blinds · clock · scan · split · diamonds', 'the style’s', 'gap · cell · slats, vertical · — · line, lineWidth · vertical · gap', 'the kit’s masks (styles/_kit.js), for a style built on the kit or a genome: dots, pixels, slats, a clock hand, a scan line, two doors from the middle, diamonds'],
        ].concat(Object.entries(TYPES).map(([n, d]) => [n, `${d.duration} · ${d.ease}${d.sig ? ' (a signature’s under //@motion style)' : ''}`, d.keys.join(', '), d.about])),
        example: [
          "transition: { type: 'fold', dir: 'left' }                     // the old picture folds in half like paper and leaves",
          "transition: { type: 'curl', from: 'bottom-right' }             // a page curl",
          "transition: { type: 'shape', shape: 'star', at: [540, 900] }   // the new scene grows through a star",
          "transition: { type: 'liquid', dir: 'up', color: 2 }             // a fluid wipe in palette colour 2",
          "transition: { type: 'zoom', amount: 3 }                          // zoom-through",
          "transition: { type: 'flash' }  ·  { type: 'panels', count: 3 }  ·  { type: 'stripes', count: 7, angle: -12 }",
        ].join('\n'),
      },
    ],
  });
  def.core = { flapStrips, curlGeometry, shapePath, coverOf, liquidEdge, zoomScale, flashEnvelope, panelOffsets, stripeSpans, rackFocus, defaultsOf, TYPES };
  R.cuts = def;
})(typeof window !== 'undefined' ? window : globalThis);
