/*!
 * styles/_kit.js — shared brushes, textures, transitions and a character builder
 * ─────────────────────────────────────────────────────────────────────────────
 * Not a style. build.py inlines this file ahead of any style that lists
 * requires: ['kit']. Every function is a pure function of its arguments:
 * randomness comes from seeded generators and time only from what the caller
 * passes in, so the styles built on it stay frame-exact.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, lerp, ease, rng, noise, sprite, grad, rgba, mix, hex, lum, pts, shapes, trace, spline, bbox, hashStr } = R;
  const K = (R.kit = {});

  // ── colour ───────────────────────────────────────────────────────────────
  K.mx = (a, b, k) => hex(mix(a, b, k));
  /** The style's colour scheme: the video's //@palette when it has one, else the style's own (same shape). */
  K.palette = own => R.palette || R.makePalette(own);
  /** The scene's mood → { key, top, bottom, hue, glow, dark, def }. */
  K.mood = (S, P) => {
    const d = S.def.bg,
      name = (d && d.mood) || (typeof d === 'string' ? d : 'day'),
      key = P.moods[name] ? name : 'day';
    return {
      key,
      top: P.moods[key][0],
      bottom: P.moods[key][1],
      hue: P.hues[key],
      glow: P.glow[key],
      dark: lum(P.moods[key][0]) < 0.5,
      def: d && typeof d === 'object' ? d : {},
    };
  };
  const memo = fn => {
    const m = new Map();
    return (a, b, c) => {
      const key = a + '|' + b + '|' + c;
      let v = m.get(key);
      if (v === undefined) {
        if (m.size > 600) m.clear(); // colours that animate would otherwise grow the table without limit
        m.set(key, (v = fn(a, b, c)));
      }
      return v;
    };
  };
  // Colour policies — how a style translates whatever colour a scene hands it into its own world.
  /** Luminance only. */
  K.gray = memo(c => {
    const v = Math.round(clamp(lum(c)) * 255);
    return `rgb(${v},${v},${v})`;
  });
  /** Luminance mapped onto a two-colour ramp. */
  K.duo = memo((c, lo, hi) => K.mx(lo, hi, clamp((lum(c) - 0.3) / 0.6)));
  /** The same hue, light enough for a dark ground. */
  K.lift = memo((c, L) => R.lift(c, L || 0.72));
  /** The same hue, dark enough for a light ground. */
  K.sink = memo((c, L) => R.sink(c, L || 0.45));
  /** A colour pulled toward another: K.tint(c, '#fff', 0.6). */
  K.tint = memo((c, to, k) => K.mx(c, to, k));
  const snaps = new WeakMap();
  /** Nearest colour of a fixed set (a limited ink set, a tile box, a thread card). */
  K.snap = (c, list) => {
    let m = snaps.get(list);
    if (!m) snaps.set(list, (m = new Map()));
    let v = m.get(c);
    if (v) return v;
    const p = R.parseColor(c);
    let best = Infinity;
    for (const k of list) {
      const s = R.parseColor(k),
        d = 0.3 * (p[0] - s[0]) ** 2 + 0.59 * (p[1] - s[1]) ** 2 + 0.11 * (p[2] - s[2]) ** 2;
      if (d < best) {
        best = d;
        v = k;
      }
    }
    if (m.size > 600) m.clear();
    m.set(c, v);
    return v;
  };

  // ── geometry ─────────────────────────────────────────────────────────────
  /** Hand-drawn wobble: every point nudged by smooth noise. `boil` (an integer) re-rolls it — Math.floor(t * 8) gives a drawn-on-twos shimmer. */
  K.wobble = (P, amp, seed = 1, boil = 0) =>
    P.map(p => [
      p[0] + (noise.n2(p[0] * 0.012 + boil * 7.3, p[1] * 0.012, seed) - 0.5) * 2 * amp,
      p[1] + (noise.n2(p[0] * 0.012, p[1] * 0.012 + boil * 5.1, seed + 9) - 0.5) * 2 * amp,
    ]);
  /** Points every `gap` px along a polyline: [[x, y, angle], …]. */
  K.along = (D, gap, offset = 0) => {
    const out = [];
    let need = offset;
    for (let i = 1; i < D.length; i++) {
      const dx = D[i][0] - D[i - 1][0],
        dy = D[i][1] - D[i - 1][1],
        len = Math.hypot(dx, dy);
      if (!len) continue;
      const a = Math.atan2(dy, dx);
      while (need <= len) {
        out.push([D[i - 1][0] + (dx * need) / len, D[i - 1][1] + (dy * need) / len, a]);
        need += gap;
      }
      need -= len;
    }
    return out;
  };
  /** Centre and half-size of a point list. */
  K.box = P => {
    const b = bbox(P);
    return { x: b[0], y: b[1], w: b[2], h: b[3], cx: b[0] + b[2] / 2, cy: b[1] + b[3] / 2, r: Math.max(b[2], b[3]) / 2 };
  };
  /** Trace a scene shape: straight or spline-smoothed, as the scene asked. */
  K.path = (ctx, P, o) => trace(ctx, P, true, !!(o && o.smooth));
  K.line = (ctx, D) => trace(ctx, D, false);

  // ── brushes ──────────────────────────────────────────────────────────────
  /**
   * Wrap a style's three brushes with the bookkeeping every style shares.
   *   impl.fill(ctx, P, o, color)         P: polygon — trace it with K.path(ctx, P, o)
   *   impl.stroke(ctx, D, o, color, w)    D: polyline, already sampled and trimmed to o.progress
   *   impl.dot(ctx, x, y, r, o, color)
   * d = { fill(), line(): default colours · tone(color, o): colour policy · width · grow: easing of o.grow }
   * Handles o.alpha, o.grow (about o.cx / o.cy), o.progress, o.pencil and defaults. o.raw skips the colour policy.
   */
  K.brushes = function (impl, d = {}) {
    const tone = (o, def) => {
      const c = o.color || def();
      return d.tone && !o.raw ? d.tone(c, o) : c;
    };
    const growEase = d.grow || ease.outBack;
    return {
      fill(ctx, P, o = {}) {
        const g = o.grow == null ? 1 : clamp(o.grow);
        if (g <= 0 || P.length < 3) return;
        ctx.save();
        if (o.alpha != null) ctx.globalAlpha *= clamp(o.alpha);
        if (g < 1) {
          const b = bbox(P),
            cx = o.cx == null ? b[0] + b[2] / 2 : o.cx,
            cy = o.cy == null ? b[1] + b[3] / 2 : o.cy,
            k = Math.max(0.001, growEase(g));
          ctx.translate(cx, cy);
          ctx.scale(k, k);
          ctx.translate(-cx, -cy);
        }
        impl.fill(ctx, P, o, tone(o, d.fill));
        ctx.restore();
      },
      stroke(ctx, P, o = {}) {
        const k = o.progress == null ? 1 : clamp(o.progress);
        if (k <= 0 || P.length < 2) return;
        const full = spline.sample(P, !!o.closed, d.step || 8),
          D = k < 1 ? spline.trim(full, 0, k) : full;
        if (D.length < 2) return;
        ctx.save();
        if (o.alpha != null) ctx.globalAlpha *= clamp(o.alpha);
        ctx.lineCap = ctx.lineJoin = 'round';
        impl.stroke(ctx, D, o, tone(o, d.line), o.pencil ? Math.max(3, (o.width || 2) * 1.6) : o.width || d.width || 14);
        ctx.restore();
      },
      dot(ctx, x, y, r, o = {}) {
        if (!(r > 0)) return;
        ctx.save();
        if (o.alpha != null) ctx.globalAlpha *= clamp(o.alpha);
        impl.dot(ctx, x, y, r, o, tone(o, d.fill));
        ctx.restore();
      },
    };
  };

  // ── repeating fills ──────────────────────────────────────────────────────
  const tiles = new Map(),
    pats = new WeakMap();
  /** A small cached canvas, least-recently-used, bounded (colours may animate). */
  K.tile = function (key, w, h, draw) {
    let t = tiles.get(key);
    if (t) {
      tiles.delete(key);
      tiles.set(key, t);
      return t;
    }
    t = R.makeCanvas(w, h);
    draw(t.getContext('2d'), w, h);
    tiles.set(key, t);
    if (tiles.size > 260) tiles.delete(tiles.keys().next().value);
    return t;
  };
  /** A repeating CanvasPattern for this context, from a cached tile. */
  K.pattern = function (ctx, key, w, h, draw) {
    let m = pats.get(ctx);
    if (!m) pats.set(ctx, (m = new Map()));
    let p = m.get(key);
    if (!p) {
      if (m.size > 260) m.clear();
      m.set(key, (p = ctx.createPattern(K.tile(key, w, h, draw), 'repeat')));
    }
    return p;
  };
  /**
   * Fill the current path with a pattern. Patterns live in user space, so the canvas is moved to (ax, ay) and turned
   * by `angle` instead of the tile: anchor it on the shape and the texture travels with the shape.
   */
  K.patFill = function (ctx, pat, angle = 0, ax = 0, ay = 0, scale = 1) {
    ctx.save();
    ctx.clip();
    if (ax || ay) ctx.translate(ax, ay);
    if (angle) ctx.rotate(angle);
    if (scale !== 1) ctx.scale(scale, scale);
    ctx.fillStyle = pat;
    ctx.fillRect(-3200, -3200, 6400, 6400);
    ctx.restore();
  };
  /** Parallel lines `gap` apart (turn them with K.patFill's angle). */
  K.lines = (ctx, color, gap = 12, width = 3) =>
    K.pattern(ctx, `ln:${color}:${gap}:${width}`, 8, gap, (c, w, h) => {
      c.fillStyle = color;
      c.fillRect(0, (h - width) / 2, w, width);
    });
  /** Dots on a square grid, radius r (turn the grid with K.patFill's angle for a halftone screen). */
  K.dots = (ctx, color, gap = 16, r = 4) =>
    K.pattern(ctx, `dt:${color}:${gap}:${r}`, gap, gap, (c, w) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(w / 2, w / 2, r, 0, TAU);
      c.fill();
    });
  /** Seeded speckle: n marks of the given colours on a transparent tile. */
  K.speckle = (ctx, key, size, n, draw, seed = 7) =>
    K.pattern(ctx, 'sp:' + key, size, size, (c, w) => {
      const r = rng(hashStr(key) + seed);
      for (let i = 0; i < n; i++) draw(c, r.range(0, w), r.range(0, w), r, i);
    });

  // ── full-frame passes ────────────────────────────────────────────────────
  /** Vertical gradient over the whole frame. */
  K.wash = (ctx, top, bottom, mid) => {
    ctx.fillStyle = grad.linear(ctx, 0, 0, 0, H, mid ? [top, mid, bottom] : [top, bottom]);
    ctx.fillRect(0, 0, W, H);
  };
  /** Soft darkening (or tint) toward the corners, from a quarter-size sprite. */
  K.vignette = (ctx, color = '#000000', strength = 0.3, inner = 0.34, outer = 0.68) => {
    ctx.drawImage(
      sprite(`kit:vig:${color}:${strength}:${inner}:${outer}`, W / 4, H / 4, (c, w, h) => {
        c.fillStyle = grad.radial(c, w / 2, h / 2, h * inner, h * outer, [rgba(color, 0), rgba(color, strength)]);
        c.fillRect(0, 0, w, h);
      }),
      0,
      0,
      W,
      H,
    );
  };
  /**
   * Fine grain over the frame: light and dark specks on a 256 px tile.
   * o = { amount 0..1, dark, light, step }. `step` (an integer) moves the tile — Math.floor(t * 12) makes it film grain.
   */
  K.grain = (ctx, o = {}) => {
    const amount = o.amount == null ? 0.12 : o.amount,
      dark = o.dark || '#000000',
      light = o.light || '#ffffff',
      size = 256,
      key = `grain:${dark}:${light}:${amount}:${o.coarse || 1}`;
    const pat = K.pattern(ctx, key, size, size, (c, w) => {
      const img = c.createImageData(w, w),
        d = img.data,
        r = rng(91),
        a = R.parseColor(dark),
        b = R.parseColor(light),
        cell = o.coarse || 1;
      for (let y = 0; y < w; y += cell)
        for (let x = 0; x < w; x += cell) {
          const v = r() * 2 - 1,
            col = v < 0 ? a : b,
            al = Math.round(255 * amount * v * v);
          for (let yy = y; yy < Math.min(w, y + cell); yy++)
            for (let xx = x; xx < Math.min(w, x + cell); xx++) {
              const i = (yy * w + xx) * 4;
              d[i] = col[0];
              d[i + 1] = col[1];
              d[i + 2] = col[2];
              d[i + 3] = al;
            }
        }
      c.putImageData(img, 0, 0);
    });
    const r = rng(1000 + (o.step || 0));
    ctx.save();
    ctx.translate(-r.int(0, size - 1), -r.int(0, size - 1));
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, W + size, H + size);
    ctx.restore();
  };
  /** A cached full-frame plate (paper, wall, board…): K.plate('key', (c, w, h) => …) → canvas, drawn once at half size by default. */
  K.plate = (key, draw, scale = 0.5) =>
    sprite('kit:plate:' + key, W * scale, H * scale, (c, w, h) => {
      c.scale(scale, scale);
      draw(c, W, H);
    });
  /** Ticks along a ruler edge: every `step` px, each `major`-th one longer. */
  K.ticks = (ctx, x0, y0, x1, y1, step, len, major = 5) => {
    const d = Math.hypot(x1 - x0, y1 - y0),
      ux = (x1 - x0) / d,
      uy = (y1 - y0) / d;
    ctx.beginPath();
    for (let i = 0, s = 0; s <= d; s += step, i++) {
      const l = i % major ? len : len * 2;
      ctx.moveTo(x0 + ux * s, y0 + uy * s);
      ctx.lineTo(x0 + ux * s - uy * l, y0 + uy * s + ux * l);
    }
    ctx.stroke();
  };

  // ── a character in the style's own brushwork ─────────────────────────────
  K.BODIES = {
    squircle: () => pts.squircle(0, -190, 132, 3.4, 48),
    egg: () => pts.ellipse(0, -186, 120, 150, 44).map(([x, y]) => [x * (1 + (y + 186) / 620), y]),
    drop: () => pts.drop(0, -176, 124, 1.25, 44, 1.4),
    box: () => pts.roundRect(-122, -322, 244, 268, 46, 6),
    bean: () => pts.ellipse(0, -188, 112, 146, 44).map(([x, y]) => [x + Math.sin((y + 188) / 92) * 20, y]),
    ghost: () => {
      const o = [];
      for (let i = 0; i <= 24; i++) o.push([Math.cos(PI + (i / 24) * PI) * 128, -200 + Math.sin(PI + (i / 24) * PI) * 150]);
      for (let i = 0; i <= 12; i++) o.push([128 - (i / 12) * 256, -52 + (i % 2 ? -26 : 4)]);
      return o;
    },
    hex: () => pts.poly(0, -192, 152, 6, PI / 6),
    tri: () => [
      [0, -352],
      [150, -64],
      [-150, -64],
    ],
    dome: () => {
      const o = [];
      for (let i = 0; i <= 26; i++) o.push([Math.cos(PI + (i / 26) * PI) * 132, -150 + Math.sin(PI + (i / 26) * PI) * 196]);
      o.push([132, -58], [-132, -58]);
      return o;
    },
    cloud: () => pts.cloud(0, -210, 300, 250, 3, 48),
    gem: () => [
      [0, -356],
      [128, -250],
      [96, -70],
      [-96, -70],
      [-128, -250],
    ],
    pear: () =>
      pts
        .ellipse(0, -176, 126, 132, 44)
        .map(([x, y]) => [x * (y < -176 ? 0.72 + ((y + 308) / 132) * 0.28 : 1), y < -176 ? y - (-176 - y) * 0.32 : y]),
  };
  /**
   * K.mascot(spec) → draw(ctx, pose, t): a two-armed character, about 360 px tall with its feet at the origin,
   * painted with the style's own brushes so it belongs to the picture.
   *   paint    the style's { fill, stroke, dot } (from K.brushes)
   *   body     a key of K.BODIES or a point list            smooth   spline-smooth the outline (default true)
   *   col      { body, belly, limb, arm, hand, foot, ink, white, cheek } — a function returns them per frame
   *   legs     false for a character that floats            arm / hand / leg   widths
   *   face     options for Reel.face, or false              geo      shoulders and arm bones
   *   back(ctx, g, api, t) / extra(ctx, g, api, t)          parts behind / in front of the body; api = { fill, line, dot }
   *   squash   how strongly a pose squashes the body        shadow   ground-shadow colour, false for none
   *   rigid    true: never tilt or squash (grid-bound styles)
   */
  K.mascot = function (spec) {
    const POSES = R.POSES,
      geo = spec.geo || { sx: 100, sy: -196, upper: 64, lower: 58 },
      body = typeof spec.body === 'string' ? K.BODIES[spec.body]() : spec.body,
      P = spec.paint;
    return function draw(ctx, pose, t) {
      const g = R.rig(POSES, pose, t, geo),
        c = typeof spec.col === 'function' ? spec.col() : spec.col,
        sq = g.squash * (spec.squash == null ? 1 : spec.squash),
        fy = (spec.face && spec.face.y) || -240;
      const api = {
        fill: (p, color, o) => P.fill(ctx, p, Object.assign({ color, smooth: true, shadow: false, raw: true, char: true }, o)),
        line: (p, color, w, o) => P.stroke(ctx, p, Object.assign({ color, width: w, shadow: false, raw: true, char: true }, o)),
        dot: (x, y, r, color, o) => P.dot(ctx, x, y, r, Object.assign({ color, shadow: false, raw: true, char: true }, o)),
      };
      if (spec.shadow !== false) {
        ctx.fillStyle = spec.shadow || 'rgba(0,0,0,.16)';
        ctx.beginPath();
        ctx.ellipse(0, 8, 124 * (1 - g.lift / 260), 18, 0, 0, TAU);
        ctx.fill();
      }
      ctx.save();
      ctx.translate(0, -g.lift * 1.2 + (spec.legs === false ? Math.sin(t * 1.6) * 8 - 34 : 0));
      if (!spec.rigid) {
        ctx.rotate(g.tilt);
        ctx.scale(1 + sq, 1 - sq);
      }
      if (spec.legs !== false)
        for (const s of [-1, 1]) {
          api.line(
            [
              [s * 46, -78],
              [s * 48, -20],
            ],
            c.limb,
            spec.leg || 18,
            { seed: 3 + s },
          );
          api.fill(pts.roundRect(s * 54 - 30, -28, 60, 28, 13), c.foot || c.limb, { smooth: false, seed: 5 + s });
        }
      if (spec.back) spec.back(ctx, g, api, t);
      api.fill(body, c.body, { smooth: spec.smooth !== false, seed: 11 });
      if (c.belly) api.fill(pts.ellipse(0, -138, 80, 58, 28), c.belly, { seed: 12 });
      if (spec.extra) spec.extra(ctx, g, api, t);
      for (const a of g.arms) {
        api.line(
          [
            [a.sx, a.sy],
            [a.ex, a.ey],
            [a.hx, a.hy],
          ],
          c.arm || c.limb,
          spec.arm || 26,
          { seed: 14 + a.s },
        );
        api.dot(a.hx, a.hy, spec.hand || 20, c.hand || c.arm || c.limb, { seed: 17 + a.s });
      }
      if (c.cheek) {
        ctx.fillStyle = rgba(c.cheek, 0.4 + g.p.blush * 0.4);
        for (const s of [-1, 1]) {
          shapes.circle(ctx, s * 78, fy + 32, 18);
          ctx.fill();
        }
      }
      if (spec.face !== false)
        R.face(ctx, g, Object.assign({ x: 0, y: -240, eye: 30, size: 1.4, ink: c.ink, white: c.white, tongue: c.cheek, mouthY: 30 }, spec.face));
      ctx.restore();
    };
  };

  // ── more transitions ─────────────────────────────────────────────────────
  // Same contract as the engine's: the outgoing scene is on ctx, the incoming one is canvas B, env.k runs 0 → 1.
  // Each mask is a single fill, cut straight into B; a mask built as a path returns false while the path is still empty
  // (see reveal() in engine.js: an empty fill would leave the whole incoming scene showing).
  const T = R.transitions,
    one = { single: true };
  /** Halftone: dots swell on a 45° screen until they merge. opts.gap */
  T.dots = function (ctx, B, env) {
    const gap = env.opts.gap || 64,
      k = env.k;
    R.reveal(
      ctx,
      B,
      env,
      m => {
        let any = false;
        m.fillStyle = '#000';
        m.beginPath();
        for (let row = 0, y = -gap; y < H + gap; y += gap / 2, row++)
          for (let x = row & 1 ? 0 : -gap / 2; x < W + gap; x += gap) {
            const r = gap * 0.78 * clamp(k * 1.7 - ((x + y) / (W + H)) * 0.7);
            if (r > 0.5) {
              m.moveTo(x + r, y);
              m.arc(x, y, r, 0, TAU);
              any = true;
            }
          }
        m.fill();
        return any; // false: no dot yet — reveal() leaves the incoming scene out
      },
      one,
    );
  };
  /** Squares switch on in a seeded order. opts.cell */
  T.pixels = function (ctx, B, env) {
    const cell = env.opts.cell || 60,
      cols = Math.ceil(W / cell),
      rows = Math.ceil(H / cell),
      k = env.k;
    R.reveal(
      ctx,
      B,
      env,
      m => {
        let any = false;
        m.fillStyle = '#000';
        m.beginPath();
        for (let j = 0; j < rows; j++)
          for (let i = 0; i < cols; i++)
            if (noise.hash(i, j, 0, env.seed % 9973) * 0.8 + (j / rows) * 0.2 < k) {
              m.rect(i * cell, j * cell, cell + 1, cell + 1);
              any = true;
            }
        m.fill();
        return any; // false: no square yet — reveal() leaves the incoming scene out
      },
      one,
    );
  };
  /** Slats open like a blind. opts.slats, opts.vertical */
  T.blinds = function (ctx, B, env) {
    const n = env.opts.slats || 12,
      v = !!env.opts.vertical,
      size = (v ? W : H) / n;
    R.reveal(
      ctx,
      B,
      env,
      m => {
        m.fillStyle = '#000';
        m.beginPath();
        for (let i = 0; i < n; i++) {
          const w = size * clamp(env.k * 1.25 - (i / n) * 0.25) + 0.5;
          if (v) m.rect(i * size, 0, w, H);
          else m.rect(0, i * size, W, w);
        }
        m.fill();
      },
      one,
    );
  };
  /** A clock hand sweeps the new scene in. opts.x, opts.y */
  T.clock = function (ctx, B, env) {
    const cx = env.opts.x == null ? W / 2 : env.opts.x,
      cy = env.opts.y == null ? H / 2 : env.opts.y;
    R.reveal(
      ctx,
      B,
      env,
      m => {
        m.fillStyle = '#000';
        m.beginPath();
        m.moveTo(cx, cy);
        m.arc(cx, cy, 2400, -PI / 2, -PI / 2 + TAU * env.k);
        m.closePath();
        m.fill();
      },
      one,
    );
  };
  /** A straight edge travels down (or across) the frame with a bright line on it. opts.line, opts.lineWidth, opts.across */
  T.scan = function (ctx, B, env) {
    const o = env.opts,
      across = !!o.across,
      pos = (across ? W : H) * env.k;
    R.reveal(
      ctx,
      B,
      env,
      m => {
        m.fillStyle = '#000';
        if (across) m.fillRect(0, 0, pos, H);
        else m.fillRect(0, 0, W, pos);
      },
      {
        single: true,
        over: c => {
          if (!o.line || env.k <= 0 || env.k >= 1) return;
          const w = o.lineWidth || 6;
          c.fillStyle = rgba(o.line, 0.25);
          if (across) c.fillRect(pos - w * 4, 0, w * 8, H);
          else c.fillRect(0, pos - w * 4, W, w * 8);
          c.fillStyle = o.line;
          if (across) c.fillRect(pos - w / 2, 0, w, H);
          else c.fillRect(0, pos - w / 2, W, w);
        },
      },
    );
  };
  /** Two doors slide apart from the middle. opts.vertical */
  T.split = function (ctx, B, env) {
    const half = ((env.opts.vertical ? H : W) / 2) * env.k;
    R.reveal(
      ctx,
      B,
      env,
      m => {
        m.fillStyle = '#000';
        if (env.opts.vertical) m.fillRect(0, H / 2 - half, W, half * 2);
        else m.fillRect(W / 2 - half, 0, half * 2, H);
      },
      one,
    );
  };
  /** Diamonds grow from a grid, the classic print-shop reveal. opts.gap */
  T.diamonds = function (ctx, B, env) {
    const gap = env.opts.gap || 120;
    R.reveal(
      ctx,
      B,
      env,
      m => {
        let any = false;
        m.fillStyle = '#000';
        m.beginPath();
        for (let y = 0; y < H + gap; y += gap)
          for (let x = 0; x < W + gap; x += gap) {
            const r = gap * 1.02 * clamp(env.k * 1.6 - (y / H) * 0.6);
            if (r > 0.5) {
              m.moveTo(x, y - r);
              m.lineTo(x + r, y);
              m.lineTo(x, y + r);
              m.lineTo(x - r, y);
              m.closePath();
              any = true;
            }
          }
        m.fill();
        return any; // false: no diamond yet — reveal() leaves the incoming scene out
      },
      one,
    );
  };
})(window.Reel);
