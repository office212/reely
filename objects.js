/*!
 * objects.js — Reel object library
 * ─────────────────────────────────────────────────────────────────────────────
 * Icons defined once as paths and drawn through the active style's brushes
 * (S.paint.fill / stroke / dot), so the same sun is a wet wash in watercolor,
 * a paper cut-out in papercut and a glowing tube in neon — with no extra work.
 *
 *   S.obj(ctx, 'sun', x, y, size, { k, colors, rot, flip, alpha, seed })
 *   Reel.objects.draw(ctx, S, 'sun', x, y, size, opts)       the same call
 *   Reel.objects.define('kite', { parts: [...] })            add your own
 *   Reel.objects.fromSVG('kite', '<svg viewBox="0 0 100 100">…</svg>')
 *
 * An object lives in a 100 × 100 box centred on (50, 50); `size` is the edge
 * of that box on screen and (x, y) is its centre. Every part is one of
 *   { d: 'M10 80 L50 10 …Z', fill: 'a' }          an SVG path, filled
 *   { d: 'M10 50 H90', stroke: 'ink', width: 6 }   an SVG path, stroked
 *   { dot: [50, 50, 12], fill: 'b' }               a disc
 * Colours are roles, resolved against the active palette at draw time:
 *   'a' 'b' 'c'   the object's own slots — each object names a natural colour
 *                 per slot (the sun's 'a' is yellow) and the slot becomes the
 *                 palette colour closest to it, so objects always sit inside
 *                 the video's palette
 *   'ink' 'white' 'accent'   palette roles         0…5   palette list index
 *   '#rrggbb'     a literal colour (use sparingly — it ignores the palette)
 * opts.colors overrides slots per call: { a: 2 } or { a: '#ff0000' }.
 * opts.k (0…1) grows the object in; strokes draw on with the same progress.
 */
(function (root) {
  'use strict';
  const R = (root.Reel = root.Reel || {});
  const { clamp, PI, TAU } = R;
  const defs = new Map(),
    placed = new Map();

  // ── SVG path data → polylines ────────────────────────────────────────────
  const NUM = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
  function arcPts(x0, y0, rx, ry, phi, large, sweep, x1, y1, out) {
    // SVG endpoint arc → centre form (SVG 1.1 implementation notes, F.6.5)
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    if (!rx || !ry) return out.push([x1, y1]);
    const c = Math.cos(phi),
      s = Math.sin(phi),
      dx = (x0 - x1) / 2,
      dy = (y0 - y1) / 2,
      xp = c * dx + s * dy,
      yp = -s * dx + c * dy;
    const lam = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
    if (lam > 1) {
      rx *= Math.sqrt(lam);
      ry *= Math.sqrt(lam);
    }
    const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp,
      den = rx * rx * yp * yp + ry * ry * xp * xp,
      co = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den)),
      cxp = (co * rx * yp) / ry,
      cyp = (-co * ry * xp) / rx,
      cx = c * cxp - s * cyp + (x0 + x1) / 2,
      cy = s * cxp + c * cyp + (y0 + y1) / 2;
    const ang = (ux, uy, vx, vy) => {
      const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      return a;
    };
    const a0 = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry);
    let da = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
    if (!sweep && da > 0) da -= TAU;
    if (sweep && da < 0) da += TAU;
    const n = Math.max(4, Math.ceil(Math.abs(da) / (PI / 14)));
    for (let i = 1; i <= n; i++) {
      const a = a0 + (da * i) / n,
        ex = rx * Math.cos(a),
        ey = ry * Math.sin(a);
      out.push([cx + c * ex - s * ey, cy + s * ex + c * ey]);
    }
  }
  /** 'M… L… C… A… Z' → [{ pts: [[x, y], …], closed }] — every command of SVG path data, absolute and relative. */
  function parsePath(d) {
    const subs = [];
    let cur = null,
      x = 0,
      y = 0,
      sx = 0,
      sy = 0,
      px = 0,
      py = 0,
      last = '';
    const SEG = 12;
    for (const m of String(d).matchAll(/([MLHVCSQTAZ])([^MLHVCSQTAZ]*)/gi)) {
      const cmd = m[1],
        up = cmd.toUpperCase(),
        rel = cmd !== up,
        a = (m[2].match(NUM) || []).map(Number);
      const per = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }[up];
      if (up === 'Z') {
        if (cur) cur.closed = true;
        x = sx;
        y = sy;
        last = 'Z';
        continue;
      }
      for (let i = 0; i + per <= a.length; i += per) {
        const v = a.slice(i, i + per),
          ox = rel ? x : 0,
          oy = rel ? y : 0;
        if (up === 'M' && i === 0) {
          x = v[0] + ox;
          y = v[1] + oy;
          sx = x;
          sy = y;
          cur = { pts: [[x, y]], closed: false };
          subs.push(cur);
        } else if (up === 'M' || up === 'L') {
          x = v[0] + ox;
          y = v[1] + oy;
          cur.pts.push([x, y]);
        } else if (up === 'H') {
          x = v[0] + ox;
          cur.pts.push([x, y]);
        } else if (up === 'V') {
          y = v[0] + oy;
          cur.pts.push([x, y]);
        } else if (up === 'C' || up === 'S') {
          let x1, y1, x2, y2, x3, y3;
          if (up === 'C') [x1, y1, x2, y2, x3, y3] = [v[0] + ox, v[1] + oy, v[2] + ox, v[3] + oy, v[4] + ox, v[5] + oy];
          else {
            [x1, y1] = /[CS]/.test(last) ? [2 * x - px, 2 * y - py] : [x, y];
            [x2, y2, x3, y3] = [v[0] + ox, v[1] + oy, v[2] + ox, v[3] + oy];
          }
          for (let k = 1; k <= SEG; k++) {
            const t = k / SEG,
              u = 1 - t;
            cur.pts.push([
              u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
              u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
            ]);
          }
          px = x2;
          py = y2;
          x = x3;
          y = y3;
        } else if (up === 'Q' || up === 'T') {
          let x1, y1, x2, y2;
          if (up === 'Q') [x1, y1, x2, y2] = [v[0] + ox, v[1] + oy, v[2] + ox, v[3] + oy];
          else {
            [x1, y1] = /[QT]/.test(last) ? [2 * x - px, 2 * y - py] : [x, y];
            [x2, y2] = [v[0] + ox, v[1] + oy];
          }
          for (let k = 1; k <= SEG; k++) {
            const t = k / SEG,
              u = 1 - t;
            cur.pts.push([u * u * x + 2 * u * t * x1 + t * t * x2, u * u * y + 2 * u * t * y1 + t * t * y2]);
          }
          px = x1;
          py = y1;
          x = x2;
          y = y2;
        } else if (up === 'A') {
          const ex = v[5] + ox,
            ey = v[6] + oy;
          arcPts(x, y, v[0], v[1], (v[2] * PI) / 180, !!v[3], !!v[4], ex, ey, cur.pts);
          x = ex;
          y = ey;
        }
        last = up;
      }
    }
    return subs.filter(s => s.pts.length > 1);
  }

  // ── definitions ──────────────────────────────────────────────────────────
  /**
   * Register an object.
   *   def.parts    the list described at the top of this file — or a function (opts) → parts for parametric objects
   *   def.natural  { a: '#fbbf24', b: … } the real-world colour of each slot (matched to the palette at draw time)
   *   def.about    one line for the catalog
   *   def.semantic { a: HUES.water, … }: the slots whose colour carries the meaning (the sea is blue, a leaf green, the
   *                sun yellow) and the hues that read as it — the slot keeps such a hue in every palette (semanticOf below)
   */
  function define(name, def) {
    const compile = parts =>
      parts.map(p => Object.assign({}, p, { subs: p.d ? parsePath(p.d) : p.pts ? [{ pts: p.pts, closed: p.closed !== false && !!p.fill }] : null }));
    defs.set(name, { name, about: def.about || '', natural: def.natural || {}, semantic: def.semantic || {}, make: typeof def.parts === 'function' ? o => compile(def.parts(o)) : null, parts: typeof def.parts === 'function' ? null : compile(def.parts) });
    return name;
  }
  /** Import an SVG document (or fragment) as an object: path, circle, ellipse, rect, line, polyline and polygon elements. */
  function fromSVG(name, svg, def = {}) {
    const vb = (String(svg).match(/viewBox\s*=\s*["']([^"']+)["']/) || [])[1],
      [vx, vy, vw, vh] = vb ? vb.trim().split(/[\s,]+/).map(Number) : [0, 0, 100, 100],
      k = 100 / Math.max(vw, vh),
      parts = [];
    const attr = (tag, n) => (tag.match(new RegExp('\\s' + n + '\\s*=\\s*["\']([^"\']*)["\']')) || [])[1];
    const num = (tag, n) => +attr(tag, n) || 0;
    for (const m of String(svg).matchAll(/<(path|circle|ellipse|rect|line|polyline|polygon)\b[^>]*>/g)) {
      const tag = m[0],
        el = m[1];
      let d = '';
      if (el === 'path') d = attr(tag, 'd') || '';
      else if (el === 'circle' || el === 'ellipse') {
        const cx = num(tag, 'cx'),
          cy = num(tag, 'cy'),
          rx = el === 'circle' ? num(tag, 'r') : num(tag, 'rx'),
          ry = el === 'circle' ? rx : num(tag, 'ry');
        d = `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
      } else if (el === 'rect') {
        const x = num(tag, 'x'),
          y = num(tag, 'y'),
          w = num(tag, 'width'),
          h = num(tag, 'height');
        d = `M${x} ${y} H${x + w} V${y + h} H${x} Z`;
      } else if (el === 'line') d = `M${num(tag, 'x1')} ${num(tag, 'y1')} L${num(tag, 'x2')} ${num(tag, 'y2')}`;
      else d = 'M' + (attr(tag, 'points') || '').trim() + (el === 'polygon' ? ' Z' : '');
      const fill = attr(tag, 'fill'),
        stroke = attr(tag, 'stroke');
      const subs = parsePath(d).map(s => ({ closed: s.closed, pts: s.pts.map(([x, y]) => [(x - vx) * k + (100 - vw * k) / 2, (y - vy) * k + (100 - vh * k) / 2]) }));
      for (const s of subs) {
        if (fill !== 'none' && (fill || !stroke)) parts.push({ pts: s.pts, closed: true, fill: fill || 'a' });
        if (stroke && stroke !== 'none') parts.push({ pts: s.closed ? s.pts.concat([s.pts[0]]) : s.pts, closed: false, stroke, width: (+attr(tag, 'stroke-width') || 2) * k });
      }
    }
    return define(name, Object.assign({ parts }, def));
  }

  // ── colour roles ─────────────────────────────────────────────────────────
  const nearCache = new WeakMap();
  /** The palette colour closest to a natural colour (so a sun is the palette's yellow-most colour). */
  function nearest(list, natural) {
    let m = nearCache.get(list);
    if (!m) nearCache.set(list, (m = new Map()));
    if (m.has(natural)) return m.get(natural);
    const a = R.parseColor(natural);
    let best = list[0],
      bd = Infinity;
    for (const c of list) {
      const b = R.parseColor(c),
        dr = a[0] - b[0],
        dg = a[1] - b[1],
        db = a[2] - b[2],
        d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    m.set(natural, best);
    return best;
  }
  // ── semantic colours ─────────────────────────────────────────────────────
  // An object whose colour IS what it shows (a globe's sea and land, a drop of water, a leaf, the sun, ice) names, per
  // slot, the hues that read as that thing (`semantic: { a: HUES.water }`: an OKLCh hue range in degrees, from → to going
  // round the wheel). The palette colour nearest the natural one (as for every object) when its hue is in the range; else
  // the nearest palette colour whose hue is; else — the palette has none — a hint: the nearest colour turned to the
  // natural hue, its lightness kept, its chroma no stronger than the palette's own; in a palette of one or two inks
  // (mono, duotone, luxe: fewer than three hue families) only a tint of the hue (SEM_TINT), so the limited look holds;
  // a palette of greys alone (noir) is left as it is, and so is an achromatic natural (white, grey).
  const HUES = {
      water: [195, 275], // cyan through ultramarine — never violet
      green: [100, 192], // yellow-green through teal
      sunny: [40, 110], // orange through yellow
      icy: [170, 275], // pale mint through blue
      fire: [350, 115], // red through yellow
    },
    SEM_HUED = 0.045, // OKLCh chroma under which a colour has no hue to speak of
    SEM_TINT = 0.035; // the chroma of a hint in a palette of one or two inks
  const s2l = v => ((v /= 255) <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const l2s = v => Math.round(255 * clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
  const lchCache = new Map();
  function lchOf(c) {
    let o = lchCache.get(c);
    if (o) return o;
    const p = R.parseColor(c),
      r = s2l(p[0]),
      g = s2l(p[1]),
      b = s2l(p[2]),
      l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
      m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
      q = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b),
      A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * q,
      B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * q;
    o = { L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * q, C: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / PI + 360) % 360 };
    lchCache.set(c, o);
    return o;
  }
  /** OKLCh → '#rrggbb', the chroma reduced until the colour is inside sRGB. */
  function fromLch(L, C, h) {
    for (let c = C; ; c *= 0.92) {
      const A = c * Math.cos((h * PI) / 180),
        B = c * Math.sin((h * PI) / 180),
        l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3),
        m = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3),
        q = Math.pow(L - 0.0894841775 * A - 1.291485548 * B, 3),
        rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * q, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * q, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * q];
      if (c < 0.002 || rgb.every(v => v >= -1e-4 && v <= 1 + 1e-4)) return '#' + rgb.map(v => l2s(v).toString(16).padStart(2, '0')).join('');
    }
  }
  const hueGap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const inRange = (h, [from, to]) => ((h - from + 360) % 360) <= ((to - from + 360) % 360);
  const semCache = new WeakMap();
  function semanticOf(list, natural, range) {
    let m = semCache.get(list);
    if (!m) semCache.set(list, (m = new Map()));
    const key = natural + '|' + range;
    if (m.has(key)) return m.get(key);
    const near = nearest(list, natural),
      n = lchOf(natural),
      q = lchOf(near),
      fits = z => z.C >= SEM_HUED && inRange(z.h, range);
    let out = near;
    if (n.C >= SEM_HUED && !fits(q)) {
      const right = list.filter(c => fits(lchOf(c))),
        maxC = Math.max(...list.map(c => lchOf(c).C)),
        families = [];
      for (const c of list) {
        const z = lchOf(c);
        if (z.C >= SEM_HUED && !families.some(h => hueGap(h, z.h) < 35)) families.push(z.h);
      }
      if (right.length) out = nearest(right, natural);
      else if (!families.length) out = near; // a palette of greys (noir): black and white is the look
      else if (families.length >= 3) out = fromLch(q.L, Math.min(n.C, Math.max(q.C, Math.min(0.08, maxC))), n.h);
      else out = fromLch(q.L, Math.min(n.C, SEM_TINT), n.h);
    }
    m.set(key, out);
    return out;
  }
  function colourOf(S, def, role, over) {
    if (over && over[role] != null) role = over[role];
    const pal = S.pal || {},
      list = pal.list || pal.colors || ['#888888'];
    if (typeof role === 'number') return list[role % list.length];
    if (role === 'ink') return S.ink;
    if (role === 'white') return pal.white || '#ffffff';
    if (role === 'accent') return pal.accent || list[0];
    if (role === 'a' || role === 'b' || role === 'c')
      return def.natural[role]
        ? def.semantic[role]
          ? semanticOf(list, def.natural[role], def.semantic[role])
          : nearest(list, def.natural[role])
        : list['abc'.indexOf(role) % list.length];
    return role; // a literal colour
  }

  /** Is this role of the object one whose colour carries the meaning (not overridden by the call)? A style may show it its own way (lineart). */
  const semanticRole = (def, role, over) => !(over && over[role] != null) && (role === 'a' || role === 'b' || role === 'c') && !!def.natural[role] && !!def.semantic[role];
  /** A brush's options, with `semantic: true` only when the role is semantic (every other style sees the same options as before). */
  const withSem = (o, def, role, over) => (semanticRole(def, role, over) ? Object.assign(o, { semantic: true }) : o);

  // ── drawing ──────────────────────────────────────────────────────────────
  /** A dot's radius factor at progress k: outBack, or the active motion signature's curve (modules/motion.js). */
  function grow(k) {
    const g = R.motion ? R.motion.sig() : null;
    return g ? R.motion.grow(k, g) : R.ease.outBack(k);
  }
  /** Draw a library object through the style's brushes. Returns its box { x, y, w, h }. */
  function draw(ctx, S, name, x, y, size, o = {}) {
    const def = defs.get(name);
    if (!def) throw new Error(`object "${name}" is not in the library (have: ${[...defs.keys()].join(', ')})`);
    const k = o.k == null ? 1 : clamp(o.k),
      box = { x: x - size / 2, y: y - size / 2, w: size, h: size };
    if (k <= 0) return box;
    // a style may build an object itself (isometric: a little model standing on the tiles): S.paint.object returns true when it has
    if (S.paint.object && S.paint.object(ctx, S, name, x, y, size, o, k, role => colourOf(S, def, role, o.colors))) return box;
    const key = [name, x, y, size, o.rot || 0, o.flip ? 1 : 0, def.make ? JSON.stringify(o.params || {}) : ''].join('|');
    let P = placed.get(key);
    if (!P) {
      const sc = size / 100,
        c = Math.cos(o.rot || 0),
        s = Math.sin(o.rot || 0),
        fx = o.flip ? -1 : 1;
      const tr = ([px, py]) => {
        const dx = (px - 50) * sc * fx,
          dy = (py - 50) * sc;
        return [+(x + dx * c - dy * s).toFixed(2), +(y + dx * s + dy * c).toFixed(2)];
      };
      P = (def.make ? def.make(o.params || {}) : def.parts).map(p => ({ p, subs: p.subs ? p.subs.map(sub => ({ closed: sub.closed, pts: sub.pts.map(tr) })) : null, dot: p.dot ? [...tr(p.dot), p.dot[2] * sc] : null, sc }));
      if (placed.size > 400) placed.clear();
      placed.set(key, P);
    }
    const seed = o.seed == null ? R.hashStr(name) % 97 : o.seed;
    ctx.save();
    if (o.alpha != null) ctx.globalAlpha *= clamp(o.alpha);
    P.forEach((q, n) => {
      const p = q.p;
      if (q.dot) {
        S.paint.dot(ctx, q.dot[0], q.dot[1], q.dot[2] * (k < 1 ? grow(k) : 1), withSem({ color: colourOf(S, def, p.fill || 'a', o.colors), seed: seed + n, alpha: p.alpha, shadow: p.shadow }, def, p.fill || 'a', o.colors));
        return;
      }
      for (const sub of q.subs) {
        if (p.fill != null) S.paint.fill(ctx, sub.pts, withSem({ color: colourOf(S, def, p.fill, o.colors), grow: k, cx: x, cy: y, seed: seed + n, alpha: p.alpha, shadow: p.shadow }, def, p.fill, o.colors));
        if (p.stroke != null)
          S.paint.stroke(
            ctx,
            sub.closed && p.fill == null ? sub.pts.concat([sub.pts[0]]) : sub.pts,
            withSem(
              {
                color: colourOf(S, def, p.stroke, o.colors),
                width: Math.max(3, (p.width || 5) * q.sc),
                progress: clamp(k * 1.4 - 0.4 * (n / P.length)),
                seed: seed + n,
                alpha: p.alpha,
                shadow: p.shadow,
              },
              def,
              p.stroke,
              o.colors,
            ),
          );
      }
    });
    ctx.restore();
    return box;
  }

  // ── starter set ──────────────────────────────────────────────────────────
  const circle = (cx, cy, r) => `M${cx - r} ${cy} A${r} ${r} 0 1 0 ${cx + r} ${cy} A${r} ${r} 0 1 0 ${cx - r} ${cy} Z`;
  const YELLOW = '#fbbf24',
    GREEN = '#22a559',
    BROWN = '#8b5a2b',
    BLUE = '#3b82f6',
    RED = '#ef4444',
    GREY = '#8d8d94',
    ORANGE = '#f97316',
    PALEBLUE = '#8ecae6';
  define('sun', {
    about: 'a disc with twelve rays',
    semantic: { a: HUES.sunny },
    natural: { a: YELLOW },
    parts: [{ d: circle(50, 50, 21), fill: 'a' }].concat(
      Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * TAU,
          c = Math.cos(a),
          s = Math.sin(a);
        return { d: `M${50 + c * 30} ${50 + s * 30} L${50 + c * (i % 2 ? 40 : 46)} ${50 + s * (i % 2 ? 40 : 46)}`, stroke: 'a', width: 5 };
      }),
    ),
  });
  define('moon', { about: 'a crescent', natural: { a: YELLOW }, parts: [{ d: 'M62 10 A42 42 0 1 0 90 62 A32 32 0 1 1 62 10 Z', fill: 'a' }] });
  define('star', {
    about: 'a five-pointed star',
    natural: { a: YELLOW },
    parts: [{ d: 'M50 6 L61 38 L95 38 L67 58 L78 91 L50 71 L22 91 L33 58 L5 38 L39 38 Z', fill: 'a' }],
  });
  define('cloud', {
    about: 'a puffy cloud',
    natural: { a: '#ffffff' },
    parts: [{ d: 'M24 72 A16 16 0 0 1 22 40 A20 20 0 0 1 58 30 A17 17 0 0 1 82 46 A13 13 0 0 1 78 72 Z', fill: 'white' }],
  });
  define('tree', {
    about: 'a round-crowned tree on a trunk',
    semantic: { a: HUES.green },
    natural: { a: GREEN, b: BROWN },
    parts: [
      { d: 'M44 58 H56 V94 H44 Z', fill: 'b' },
      { d: 'M50 6 A22 22 0 0 1 72 28 A20 20 0 0 1 70 66 H30 A20 20 0 0 1 28 28 A22 22 0 0 1 50 6 Z', fill: 'a' },
    ],
  });
  define('leaf', {
    about: 'a single leaf with a midrib',
    semantic: { a: HUES.green },
    natural: { a: GREEN },
    parts: [
      { d: 'M50 6 C82 26 86 62 50 94 C14 62 18 26 50 6 Z', fill: 'a' },
      { d: 'M50 22 V88', stroke: 'ink', width: 3 },
    ],
  });
  define('seed', {
    about: 'a seed with a sprout',
    semantic: { b: HUES.green },
    natural: { a: BROWN, b: GREEN },
    parts: [
      { d: 'M50 44 C74 50 76 84 50 94 C24 84 26 50 50 44 Z', fill: 'a' },
      { d: 'M50 46 C50 34 50 28 50 22', stroke: 'b', width: 5 },
      { d: 'M50 26 C40 8 22 12 20 14 C24 30 40 32 50 26 Z', fill: 'b' },
      { d: 'M50 22 C58 6 76 8 80 10 C76 26 60 30 50 22 Z', fill: 'b' },
    ],
  });
  define('drop', { about: 'a water drop', semantic: { a: HUES.water }, natural: { a: BLUE }, parts: [{ d: 'M50 6 C62 30 80 46 80 64 A30 30 0 0 1 20 64 C20 46 38 30 50 6 Z', fill: 'a' }, { d: 'M34 62 A17 17 0 0 0 46 80', stroke: 'white', width: 4 }] });
  define('flame', {
    about: 'a flame',
    semantic: { a: HUES.fire, b: HUES.fire }, // fire is any hue from red to yellow
    natural: { a: ORANGE, b: YELLOW },
    parts: [
      { d: 'M50 4 C58 28 82 40 80 66 A30 30 0 0 1 20 66 C20 52 28 44 34 34 C38 44 42 46 44 44 C40 28 44 14 50 4 Z', fill: 'a' },
      { d: 'M50 50 C56 62 66 66 64 78 A14 14 0 0 1 36 78 C36 68 46 62 50 50 Z', fill: 'b' },
    ],
  });
  define('phone', {
    about: 'a smartphone',
    natural: { a: '#2b3050', b: PALEBLUE },
    parts: [
      { d: 'M32 6 H68 A8 8 0 0 1 76 14 V86 A8 8 0 0 1 68 94 H32 A8 8 0 0 1 24 86 V14 A8 8 0 0 1 32 6 Z', fill: 'a' },
      { d: 'M30 16 H70 V80 H30 Z', fill: 'b' },
      { dot: [50, 87, 3], fill: 'white' },
    ],
  });
  define('arrow', { about: 'a block arrow pointing right (rotate with opts.rot)', natural: {}, parts: [{ d: 'M8 40 H58 V22 L94 50 L58 78 V60 H8 Z', fill: 'accent' }] });
  define('person', {
    about: 'a simple standing figure',
    natural: { a: BLUE },
    parts: [
      { dot: [50, 18, 12], fill: 'a' },
      { d: 'M34 36 H66 A8 8 0 0 1 74 44 V66 H64 V96 H52 V70 H48 V96 H36 V66 H26 V44 A8 8 0 0 1 34 36 Z', fill: 'a' },
    ],
  });
  define('house', {
    about: 'a house with a door',
    natural: { a: '#f2cc8f', b: RED, c: BROWN },
    parts: [
      { d: 'M20 46 H80 V92 H20 Z', fill: 'a' },
      { d: 'M8 48 L50 10 L92 48 Z', fill: 'b' },
      { d: 'M43 64 H57 V92 H43 Z', fill: 'c' },
    ],
  });
  define('globe', {
    about: 'the Earth: ocean disc with two land masses',
    semantic: { a: HUES.water, b: HUES.green },
    natural: { a: BLUE, b: GREEN },
    parts: [
      { d: circle(50, 50, 42), fill: 'a' },
      { d: 'M30 22 C42 16 54 22 50 32 C46 42 54 46 46 56 C40 64 44 74 36 78 C26 70 16 56 18 42 C20 32 24 26 30 22 Z', fill: 'b' },
      { d: 'M66 30 C76 32 86 42 86 54 C84 66 76 72 70 66 C64 60 70 52 64 46 C60 40 60 32 66 30 Z', fill: 'b' },
    ],
  });
  define('mountain', {
    about: 'a mountain with a snow cap',
    natural: { a: GREY },
    parts: [
      { d: 'M4 90 L40 20 L60 54 L70 40 L96 90 Z', fill: 'a' },
      { d: 'M40 20 L51 39 L44 36 L38 44 L31 37 Z', fill: 'white' },
    ],
  });
  define('fish', {
    about: 'a fish facing right',
    natural: { a: ORANGE },
    parts: [
      { d: 'M92 50 C78 30 52 26 34 44 L10 28 V72 L34 56 C52 74 78 70 92 50 Z', fill: 'a' },
      { dot: [74, 46, 3.5], fill: 'ink' },
    ],
  });
  define('snowflake', {
    about: 'a six-armed ice crystal',
    semantic: { a: HUES.icy },
    natural: { a: PALEBLUE },
    parts: Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * TAU - PI / 2,
        c = Math.cos(a),
        s = Math.sin(a),
        P = (r, da = 0) => `${(50 + Math.cos(a + da) * r).toFixed(1)} ${(50 + Math.sin(a + da) * r).toFixed(1)}`;
      return [
        { d: `M50 50 L${50 + c * 44} ${50 + s * 44}`, stroke: 'a', width: 5 },
        { d: `M${P(40, 0.28)} L${P(27)} L${P(40, -0.28)}`, stroke: 'a', width: 4 },
      ];
    }).flat(),
  });
  define('ice', {
    about: 'an ice cube',
    semantic: { a: HUES.icy },
    natural: { a: PALEBLUE, b: '#ffffff' },
    parts: [
      { d: 'M18 34 L50 20 L82 34 V72 L50 88 L18 72 Z', fill: 'a' },
      { d: 'M18 34 L50 48 L82 34 L50 20 Z', fill: 'white', alpha: 0.75 },
      { d: 'M50 48 V88', stroke: 'white', width: 3 },
    ],
  });
  define('thermometer', {
    about: 'a thermometer',
    natural: { a: RED, b: '#ffffff' },
    parts: [
      { d: 'M42 14 A8 8 0 0 1 58 14 V60 A16 16 0 1 1 42 60 Z', fill: 'white' },
      { d: 'M46 34 H54 V62 A10 10 0 1 1 46 62 Z', fill: 'a' },
    ],
  });
  define('bolt', { about: 'a lightning bolt', natural: { a: YELLOW }, parts: [{ d: 'M58 4 L20 56 H44 L36 96 L80 40 H54 Z', fill: 'a' }] });
  define('heart', { about: 'a heart', natural: { a: RED }, parts: [{ d: 'M50 88 C20 66 8 48 8 32 A21 21 0 0 1 50 26 A21 21 0 0 1 92 32 C92 48 80 66 50 88 Z', fill: 'a' }] });
  define('bulb', {
    about: 'a light bulb',
    natural: { a: YELLOW, b: GREY },
    parts: [
      { d: 'M50 8 A28 28 0 0 1 66 58 V68 H34 V58 A28 28 0 0 1 50 8 Z', fill: 'a' },
      { d: 'M36 72 H64 V84 A8 8 0 0 1 56 92 H44 A8 8 0 0 1 36 84 Z', fill: 'b' },
    ],
  });
  define('eye', {
    about: 'an eye',
    natural: { a: '#ffffff', b: BLUE },
    parts: [
      { d: 'M4 50 C24 20 76 20 96 50 C76 80 24 80 4 50 Z', fill: 'white' },
      { dot: [50, 50, 17], fill: 'b' },
      { dot: [50, 50, 7], fill: 'ink' },
    ],
  });
  define('magnifier', {
    about: 'a magnifying glass',
    natural: { a: PALEBLUE },
    parts: [
      { d: circle(42, 42, 26), fill: 'a', alpha: 0.6 },
      { d: circle(42, 42, 26), stroke: 'ink', width: 6 },
      { d: 'M62 62 L90 90', stroke: 'ink', width: 9 },
    ],
  });
  define('prism', { about: 'a glass prism (triangle)', natural: { a: '#8b5cf6' }, parts: [{ d: 'M50 12 L92 84 H8 Z', fill: 'a' }] });
  const SPECTRUM = ['#ef4444', '#f97316', '#fbbf24', '#22c55e', '#3b82f6', '#8b5cf6'];
  define('rainbow', {
    about: 'six concentric arcs in the spectrum colours (literal colours: a rainbow is a rainbow in every palette)',
    parts: SPECTRUM.map((c, i) => ({ d: `M${8 + i * 6} 78 A${42 - i * 6} ${42 - i * 6} 0 0 1 ${92 - i * 6} 78`, stroke: c, width: 5.5 })),
  });
  define('spectrum', {
    about: 'a fan of six coloured rays leaving a point on the left (literal spectrum colours)',
    parts: SPECTRUM.map((c, i) => ({ d: `M6 50 L94 ${15 + i * 14}`, stroke: c, width: 5 })),
  });
  define('wave', {
    about: 'a sine wave — params: { cycles: 3, amp: 22 }. Short blue waves: cycles 7; long red waves: cycles 2.5',
    natural: { a: BLUE },
    parts: o => {
      const cycles = o.cycles || 3,
        amp = o.amp == null ? 22 : o.amp,
        n = Math.max(24, Math.round(cycles * 16));
      return [{ pts: Array.from({ length: n + 1 }, (_, i) => [4 + (92 * i) / n, 50 - Math.sin((i / n) * cycles * TAU) * amp]), closed: false, stroke: 'a', width: 5 }];
    },
  });
  define('molecule', {
    about: 'a water molecule: one large atom, two small ones',
    natural: { a: RED, b: PALEBLUE },
    parts: [
      { d: 'M50 44 L24 70', stroke: 'ink', width: 4 },
      { d: 'M50 44 L76 70', stroke: 'ink', width: 4 },
      { dot: [50, 42, 22], fill: 'a' },
      { dot: [22, 72, 13], fill: 'b' },
      { dot: [78, 72, 13], fill: 'b' },
    ],
  });
  define('hexagon', {
    about: 'an open six-sided ring with an atom on every corner (an ice crystal cell)',
    natural: { a: PALEBLUE, b: RED },
    parts: [{ d: 'M50 10 L85 30 V70 L50 90 L15 70 V30 Z', stroke: 'ink', width: 4 }].concat([[50, 10], [85, 30], [85, 70], [50, 90], [15, 70], [15, 30]].map(([x, y]) => ({ dot: [x, y, 9], fill: 'b' }))),
  });
  define('question', {
    about: 'a question mark',
    parts: [
      { d: 'M30 32 A20 20 0 1 1 58 50 C52 54 50 58 50 66', stroke: 'accent', width: 11 },
      { dot: [50, 86, 7], fill: 'accent' },
    ],
  });
  define('check', { about: 'a tick', natural: { a: GREEN }, parts: [{ d: 'M14 54 L40 78 L88 22', stroke: 'a', width: 12 }] });
  define('cross', { about: 'an X', natural: { a: RED }, parts: [{ d: 'M20 20 L80 80', stroke: 'a', width: 12 }, { d: 'M80 20 L20 80', stroke: 'a', width: 12 }] });

  // ── the library, grown: what the topics ask for ──────────────────────────
  // Chosen from the evidence: the topic library (bees, magnets, batteries, coffee, planets, the tides), the productions'
  // stand-ins (a drop for a bee, a mountain for a volcano, a house for a water tower, a bolt for a neuron, a molecule for
  // soil bacteria, a crescent for every phase of the Moon) and the director's concepts.
  /** An ellipse as path data, turned `deg` degrees about its centre. */
  const ellipse = (cx, cy, rx, ry, deg = 0) => {
    const a = (deg * PI) / 180,
      dx = Math.cos(a) * rx,
      dy = Math.sin(a) * rx,
      f = v => +v.toFixed(2);
    return `M${f(cx - dx)} ${f(cy - dy)} A${rx} ${ry} ${deg} 1 0 ${f(cx + dx)} ${f(cy + dy)} A${rx} ${ry} ${deg} 1 0 ${f(cx - dx)} ${f(cy - dy)} Z`;
  };
  /** Points of path data turned `deg` degrees about (cx, cy). */
  const turned = (d, deg, cx = 50, cy = 50) => {
    const a = (deg * PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    return parsePath(d)[0].pts.map(([x, y]) => [+(cx + (x - cx) * c - (y - cy) * s).toFixed(2), +(cy + (x - cx) * s + (y - cy) * c).toFixed(2)]);
  };
  /** The part of an ellipse (cx, cy, rx, ry) between x0 and x1, as a closed band of points (a bee's stripe). */
  const band = (cx, cy, rx, ry, x0, x1) => {
    const n = 8,
      top = [],
      bot = [];
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n,
        h = ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2));
      top.push([+x.toFixed(2), +(cy - h).toFixed(2)]);
      bot.unshift([+x.toFixed(2), +(cy + h).toFixed(2)]);
    }
    return top.concat(bot);
  };

  const STRIPE = '#231f20'; // a bee's black and a clock's hands: dark on every page
  /** The Moon's phases by name: share of the month from new (0) through full (0.5) back to new (1). */
  const PHASES = {
    new: 0,
    crescent: 0.14,
    'waxing crescent': 0.14,
    quarter: 0.25,
    half: 0.25,
    'first quarter': 0.25,
    gibbous: 0.37,
    'waxing gibbous': 0.37,
    full: 0.5,
    'waning gibbous': 0.63,
    'last quarter': 0.75,
    'third quarter': 0.75,
    'waning crescent': 0.86,
  };
  /** A phase (a number 0…1 or a name) → 0…1. */
  function phaseOf(p) {
    if (p == null) return PHASES.crescent;
    if (typeof p === 'number' && isFinite(p)) return ((p % 1) + 1) % 1;
    const k = String(p).trim().toLowerCase();
    if (k in PHASES) return PHASES[k];
    throw new Error(`moonphase: unknown phase "${p}" — a number 0…1 (new → full → new) or one of ${Object.keys(PHASES).join(', ')}`);
  }
  define('moonphase', {
    about:
      "the Moon in a phase — params: { phase: 0…1 } (0 new → 0.25 first quarter → 0.5 full → 0.75 last quarter → 1 new; waxing lit on the right) or a name: 'new' 'crescent' 'quarter' 'gibbous' 'full' 'waning gibbous' 'last quarter' 'waning crescent'",
    semantic: { a: HUES.sunny },
    natural: { a: '#f3e6b4' },
    parts: o => {
      const p = phaseOf(o.phase),
        r = 41,
        side = p <= 0.5 ? 1 : -1, // waxing: lit on the right (as seen from the north)
        T = Math.cos(TAU * p), // the terminator: side × T × the limb's half-width from the middle — on the lit limb at new, the far one at full
        lit = (1 - Math.cos(TAU * p)) / 2,
        n = 28,
        parts = [{ d: circle(50, 50, r), fill: 'a', alpha: 0.2 }]; // the dark side: earthshine, a ghost of the lit colour on any page
      if (lit > 0.004) {
        const pts = [];
        for (let i = 0; i <= n; i++) {
          const th = -PI / 2 + (PI * i) / n;
          pts.push([+(50 + side * r * Math.cos(th)).toFixed(2), +(50 + r * Math.sin(th)).toFixed(2)]);
        }
        for (let i = 1; i < n; i++) {
          const th = PI / 2 - (PI * i) / n;
          pts.push([+(50 + side * T * r * Math.cos(th)).toFixed(2), +(50 + r * Math.sin(th)).toFixed(2)]);
        }
        parts.push({ pts, closed: true, fill: 'a' });
        // maria on the lit side only: a crater shows once the light has reached all of it
        for (const [cx, cy, cr] of [[38, 38, 7], [60, 32, 5], [62, 60, 8], [40, 64, 4.5]]) {
          const w = r * Math.sqrt(Math.max(0, 1 - ((cy - 50) / r) ** 2)),
            lo = side > 0 ? 50 + T * w : 50 - w,
            hi = side > 0 ? 50 + w : 50 - T * w;
          if (cx - cr >= lo + 2 && cx + cr <= hi - 2) parts.push({ dot: [cx, cy, cr], fill: '#000000', alpha: 0.12 });
        }
      }
      if (lit < 0.996) parts.push({ d: circle(50, 50, r), stroke: 'a', width: 2.5, alpha: 0.6 }); // the dark limb still reads
      return parts;
    },
  });
  define('bee', {
    about: 'a honeybee facing right: a striped body, two wings, antennae',
    // the stripes and the head are black on any page (the readable ink turns white on a dark one)
    semantic: { a: HUES.sunny },
    natural: { a: YELLOW },
    parts: [
      { d: ellipse(36, 34, 16, 10, -30), fill: 'white', alpha: 0.6 },
      { d: ellipse(36, 34, 16, 10, -30), stroke: 'ink', width: 2.5 },
      { d: ellipse(54, 32, 13, 8.5, 26), fill: 'white', alpha: 0.6 },
      { d: ellipse(54, 32, 13, 8.5, 26), stroke: 'ink', width: 2.5 },
      { d: 'M14 58 L4 61 L14 65 Z', fill: STRIPE },
      { d: ellipse(42, 60, 30, 21), fill: 'a' },
      { pts: band(42, 60, 30, 21, 26, 35), fill: STRIPE },
      { pts: band(42, 60, 30, 21, 44, 53), fill: STRIPE },
      { pts: band(42, 60, 30, 21, 61, 68), fill: STRIPE },
      { dot: [78, 56, 12], fill: STRIPE },
      { dot: [83, 52, 3], fill: 'white' },
      { d: 'M82 46 C84 36 88 32 94 30', stroke: 'ink', width: 3 },
      { d: 'M76 45 C75 34 78 28 84 24', stroke: 'ink', width: 3 },
    ],
  });
  define('flower', {
    about: 'a flower: five petals round a yellow heart on a green stem with a leaf',
    semantic: { b: HUES.sunny, c: HUES.green },
    natural: { a: '#f472b6', b: YELLOW, c: GREEN },
    parts: [
      { d: 'M50 52 C50 66 50 80 50 96', stroke: 'c', width: 5 },
      { d: 'M50 80 C56 66 70 62 80 64 C76 76 62 82 50 80 Z', fill: 'c' },
      ...Array.from({ length: 5 }, (_, i) => {
        const a = -PI / 2 + (i / 5) * TAU;
        return { d: ellipse(+(50 + Math.cos(a) * 17).toFixed(2), +(34 + Math.sin(a) * 17).toFixed(2), 13, 10, (a * 180) / PI), fill: 'a' };
      }),
      { dot: [50, 34, 10], fill: 'b' },
    ],
  });
  define('bacteria', {
    about: 'a rod-shaped bacterium with a whip of a flagellum (bacteria, germs, microbes)',
    natural: { a: GREEN },
    parts: [
      { pts: turned('M13 72 C7 66 15 60 9 54 C4 48 11 42 7 36', -24), closed: false, stroke: 'a', width: 3 },
      { pts: turned('M16 50 C10 46 16 38 11 32', -24), closed: false, stroke: 'a', width: 3 },
      { pts: turned('M30 36 H70 A14 14 0 0 1 70 64 H30 A14 14 0 0 1 30 36 Z', -24), fill: 'a' },
      { pts: turned('M32 50 C38 44 44 56 50 50 C56 44 62 56 68 50', -24), closed: false, stroke: 'ink', width: 3, alpha: 0.55 },
      ...[[36, 43], [44, 58], [58, 42], [66, 57]].map(([x, y]) => ({ dot: turned(`M${x} ${y} L${x} ${y}`, -24)[0].concat([2.6]), fill: 'ink', alpha: 0.45 })),
    ],
  });
  define('brain', {
    about: 'a human brain from the side: the folded cerebrum, the cerebellum and the stem',
    natural: { a: '#f4a6b8', b: '#d97a96' },
    parts: [
      { d: 'M44 70 C46 80 44 88 40 95 H52 C52 88 54 80 56 70 Z', fill: 'b' },
      { d: ellipse(30, 70, 15, 9, 8), fill: 'b' },
      { d: 'M16 56 C8 44 14 26 30 22 C36 12 54 8 64 16 C78 14 92 26 90 42 C96 54 88 68 74 68 C70 76 56 78 50 72 C42 78 28 74 24 66 C18 66 14 62 16 56 Z', fill: 'a' },
      { d: 'M56 14 C50 26 60 34 52 46 C48 52 54 58 50 64', stroke: 'ink', width: 3, alpha: 0.42 },
      { d: 'M26 34 C32 28 40 36 46 30', stroke: 'ink', width: 3, alpha: 0.42 },
      { d: 'M64 26 C70 32 76 26 82 34', stroke: 'ink', width: 3, alpha: 0.42 },
      { d: 'M20 48 C28 42 34 52 42 46', stroke: 'ink', width: 3, alpha: 0.42 },
      { d: 'M60 46 C66 40 74 50 80 44 C84 48 86 52 86 56', stroke: 'ink', width: 3, alpha: 0.42 },
      { d: 'M30 60 C36 56 42 64 48 58', stroke: 'ink', width: 3, alpha: 0.42 },
      { d: 'M62 58 C66 62 72 58 76 62', stroke: 'ink', width: 3, alpha: 0.42 },
    ],
  });
  define('volcano', {
    about: 'an erupting volcano: a cone, lava pouring from the crater, a plume of ash',
    semantic: { b: HUES.fire },
    natural: { a: '#7a5a48', b: ORANGE, c: '#a8a8b2' },
    parts: [
      { dot: [42, 20, 9], fill: 'c' },
      { dot: [55, 14, 12], fill: 'c' },
      { dot: [68, 22, 8], fill: 'c' },
      { dot: [50, 26, 7], fill: 'c' },
      { d: 'M4 94 L36 36 H64 L96 94 Z', fill: 'a' },
      { d: 'M36 36 H64 L68 44 C62 44 61 52 63 60 C58 62 56 52 54 48 C52 56 50 68 46 72 C43 64 46 52 42 46 C40 50 36 54 32 56 C32 48 35 42 33 41 Z', fill: 'b' },
      { dot: [30, 22, 3], fill: 'b' },
      { dot: [76, 12, 3], fill: 'b' },
    ],
  });
  define('bottle', {
    about: 'a glass bottle with a cap and a label, half full (soda, water, a drink)',
    semantic: { b: HUES.water },
    natural: { a: PALEBLUE, b: BLUE, c: RED },
    parts: [
      { d: 'M39 4 H61 A2 2 0 0 1 63 6 V13 H37 V6 A2 2 0 0 1 39 4 Z', fill: 'c' },
      { d: 'M41 13 H59 V22 C59 28 72 32 72 44 V88 A6 6 0 0 1 66 94 H34 A6 6 0 0 1 28 88 V44 C28 32 41 28 41 22 Z', fill: 'a', alpha: 0.6 },
      { d: 'M31 52 H69 V87 A4 4 0 0 1 65 91 H35 A4 4 0 0 1 31 87 Z', fill: 'b' },
      { d: 'M28 60 H72 V76 H28 Z', fill: 'c' },
      { dot: [40, 84, 2.4], fill: 'white', alpha: 0.8 },
      { dot: [58, 82, 2], fill: 'white', alpha: 0.8 },
      { dot: [50, 56, 1.8], fill: 'white', alpha: 0.8 },
      { d: 'M35 40 V48', stroke: 'white', width: 3, alpha: 0.8 },
    ],
  });
  define('tap', {
    about: 'a water tap (a faucet) with a drop falling from it',
    semantic: { b: HUES.water },
    natural: { a: GREY, b: BLUE },
    parts: [
      { d: 'M4 22 H12 V56 H4 Z', fill: 'a' },
      { d: 'M12 32 H60 A22 22 0 0 1 82 54 V62 H68 V54 A8 8 0 0 0 60 46 H12 Z', fill: 'a' },
      { d: 'M36 32 V20', stroke: 'a', width: 6 },
      { d: 'M23 14 H49 A3 3 0 0 1 49 20 H23 A3 3 0 0 1 23 14 Z', fill: 'a' },
      { d: 'M75 66 C78 72 82 76 82 80 A7 7 0 0 1 68 80 C68 76 72 72 75 66 Z', fill: 'b' },
      { dot: [75, 94, 3.4], fill: 'b' },
    ],
  });
  define('magnet', {
    about: 'a horseshoe magnet: a red U with silver poles',
    natural: { a: RED, b: '#cfd4dc' },
    parts: [
      { d: 'M12 46 A38 38 0 0 1 88 46 V76 H66 V46 A16 16 0 0 0 34 46 V76 H12 Z', fill: 'a' },
      { d: 'M12 76 H34 V92 H12 Z', fill: 'b' },
      { d: 'M66 76 H88 V92 H66 Z', fill: 'b' },
    ],
  });
  define('battery', {
    about: 'a battery standing up, its charge in bars — params: { charge: 0…1 } (default 0.75; a quarter or less shows red)',
    semantic: { a: HUES.green },
    natural: { a: GREEN, b: '#2b3050', c: RED },
    parts: o => {
      const charge = clamp(o.charge == null ? 0.75 : +o.charge || 0),
        bars = Math.ceil(charge * 4 - 1e-9),
        fill = charge <= 0.25 ? 'c' : 'a';
      return [
        { d: 'M40 5 H60 A3 3 0 0 1 63 8 V15 H37 V8 A3 3 0 0 1 40 5 Z', fill: 'b' },
        { d: 'M30 15 H70 A7 7 0 0 1 77 22 V87 A7 7 0 0 1 70 94 H30 A7 7 0 0 1 23 87 V22 A7 7 0 0 1 30 15 Z', stroke: 'b', width: 6 },
        ...Array.from({ length: bars }, (_, i) => ({ d: `M32 ${72 - i * 16} H68 V${85 - i * 16} H32 Z`, fill })),
      ];
    },
  });
  define('cup', {
    about: 'a mug of hot coffee, steam rising (coffee, tea, a hot drink)',
    natural: { a: '#e76f51', b: BROWN },
    parts: [
      { d: 'M36 26 C30 20 40 16 34 8', stroke: 'ink', width: 3.5, alpha: 0.45 },
      { d: 'M48 24 C42 18 52 14 46 4', stroke: 'ink', width: 3.5, alpha: 0.45 },
      { d: 'M60 26 C54 20 64 16 58 8', stroke: 'ink', width: 3.5, alpha: 0.45 },
      { d: 'M70 44 C88 42 88 74 68 72', stroke: 'a', width: 8 },
      { d: 'M20 34 H74 V76 A14 14 0 0 1 60 90 H34 A14 14 0 0 1 20 76 Z', fill: 'a' },
      { d: ellipse(47, 35, 25, 5), fill: 'b' },
    ],
  });
  define('atom', {
    about: 'an atom: a nucleus and three electrons on crossed orbits',
    natural: { a: BLUE, b: RED },
    parts: [0, 60, 120]
      .map(deg => ({ d: ellipse(50, 50, 44, 15, deg), stroke: 'a', width: 3.5 }))
      .concat([0, 60, 120].map((deg, i) => {
        const a = (deg * PI) / 180,
          t = [0.6, 2.4, 4.3][i],
          ex = 44 * Math.cos(t),
          ey = 15 * Math.sin(t);
        return { dot: [+(50 + ex * Math.cos(a) - ey * Math.sin(a)).toFixed(2), +(50 + ex * Math.sin(a) + ey * Math.cos(a)).toFixed(2), 5], fill: 'a' };
      }))
      .concat([{ dot: [50, 50, 10], fill: 'b' }]),
  });
  define('clock', {
    about: 'a clock face — params: { h: 10, m: 10 } (the time it shows)',
    natural: { a: '#2b3050' },
    parts: o => {
      const h = o.h == null ? 10 : +o.h || 0,
        m = o.m == null ? 10 : +o.m || 0,
        hand = (turn, len) => {
          const a = turn * TAU - PI / 2;
          return `M50 50 L${(50 + Math.cos(a) * len).toFixed(2)} ${(50 + Math.sin(a) * len).toFixed(2)}`;
        };
      return [
        { d: circle(50, 50, 43), fill: 'white' },
        { d: circle(50, 50, 43), stroke: 'a', width: 6 },
        ...Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * TAU,
            r0 = i % 3 ? 34 : 30;
          return { d: `M${(50 + Math.cos(a) * r0).toFixed(2)} ${(50 + Math.sin(a) * r0).toFixed(2)} L${(50 + Math.cos(a) * 37).toFixed(2)} ${(50 + Math.sin(a) * 37).toFixed(2)}`, stroke: STRIPE, width: i % 3 ? 2.5 : 4 };
        }),
        { d: hand(((h % 12) + m / 60) / 12, 20), stroke: STRIPE, width: 6 },
        { d: hand((m % 60) / 60, 29), stroke: STRIPE, width: 4 },
        { dot: [50, 50, 4.5], fill: 'a' },
      ];
    },
  });

  R.objects = {
    define,
    fromSVG,
    draw,
    parsePath,
    nearest,
    has: n => defs.has(n),
    /** An object's compiled parts in its 100 × 100 box (a parametric one made with `params`): [{ fill, stroke, width, dot, subs: [{ pts, closed }] }] — read only (modules/morph.js). */
    parts(name, params) {
      const def = defs.get(name);
      if (!def) throw new Error(`object "${name}" is not in the library (have: ${[...defs.keys()].join(', ')})`);
      return def.make ? def.make(params || {}) : def.parts;
    },
    /** The colour a role of an object takes in scene S ('a', 'ink', 2, '#hex'; `over` = opts.colors) — what draw() paints it with. */
    colour(S, name, role, over) {
      const def = defs.get(name);
      if (!def) throw new Error(`object "${name}" is not in the library (have: ${[...defs.keys()].join(', ')})`);
      return colourOf(S, def, role, over);
    },
    names: () => [...defs.keys()],
    catalog: () => [...defs.values()].map(d => ({ name: d.name, about: d.about, parametric: !!d.make })),
  };
})(typeof window !== 'undefined' ? window : globalThis);
