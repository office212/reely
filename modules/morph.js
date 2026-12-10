/* modules/morph.js — match cuts and morphs: the cut hides in a movement */
/**
 * Two transitions that MOVE the pictures (like push and slide in engine.js: `moves: true`, so over tracks are held out of
 * both pictures and drawn once, the layout QA judges the incoming scene where the move has put it, and the captions travel
 * with their picture), and the geometry under them as a primitive.
 *
 *   transition: { type: 'match', from: 'figure', to: 'figure', duration: 1 }
 *       The outgoing scene's marked box travels and scales into the incoming scene's, and each picture follows its box:
 *       the two boxes are glued together on screen for the whole cut, so the eye rides the object while the pictures
 *       change around it. A target is a layout-QA mark as the camera aims at one: a kind ('figure'), a label's words,
 *       { kind, n }, { block: n } or a point [x, y]. `from` is read off the outgoing scene at its end, `to` off the
 *       incoming scene's FIRST frame (its own layout, as it is when the cut starts — so the block it names must be there
 *       then: at: 0 or enter: 'none'). Both default to 'figure'.
 *   transition: { type: 'morph', from: 'sun', to: 'globe' }
 *       The same movement, and over the glued boxes the outgoing library object turns into the incoming one: their paths
 *       are resampled to equal point counts, matched by start point and winding, and interpolated; colours go through
 *       Lab. Drawn with the active style's brushes. `from` / `to` name the objects (or { object, at: <target>, params,
 *       colors }); each is found in its scene's blocks (a figure, a comparison side, a flow step), or at `at`.
 *
 *   Reel.morph.path(a, b, k, { closed, n })   two point lists → the list between them at k (0 = a, 1 = b): resampled to n
 *                                              points, b's start and winding matched to a's. For draw() code and tracks.
 *   Reel.morph.shapes(from, to, k, o)         two library objects at k: [{ kind: 'fill' | 'stroke', pts (100 × 100 box),
 *                                              closed, color, width, alpha }] — o = { S, Sto, params, paramsTo, colors, colorsTo }
 *   Reel.morph.draw(ctx, S, from, to, k, x, y, size, o)   …painted with the style's brushes, centred on (x, y), `size` the box edge
 *   Reel.morph.lab(a, b, k)                    two colours mixed in CIE Lab → '#rrggbb'
 *
 * Everything here is a pure function of its arguments: the alignment of two paths is computed once and cached.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const W = R.W,
    H = R.H,
    num = v => typeof v === 'number' && isFinite(v),
    quote = v => JSON.stringify(v),
    clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v),
    smooth = (a, b, x) => {
      const t = clamp01((x - a) / (b - a));
      return t * t * (3 - 2 * t);
    };
  const N_FILL = 96, // points per filled outline
    N_STROKE = 48; // …per stroked line

  // ══════════════════════════ geometry: pure ═════════════════════════════════
  function polyLength(p, closed) {
    let L = 0;
    for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (closed && p.length > 1) L += Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]);
    return L;
  }
  /** n points at equal arc length along p (closed: around the loop, the first point not repeated). */
  function resample(p, n, closed) {
    const pts = closed ? p.concat([p[0]]) : p,
      L = polyLength(p, closed),
      out = [];
    if (!(L > 0)) {
      for (let i = 0; i < n; i++) out.push([p[0][0], p[0][1]]);
      return out;
    }
    const step = L / (closed ? n : n - 1);
    let j = 1,
      acc = 0,
      seg = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
    for (let i = 0; i < n; i++) {
      const want = i * step;
      while (j < pts.length - 1 && acc + seg < want) {
        acc += seg;
        j++;
        seg = Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]);
      }
      const u = seg > 0 ? clamp01((want - acc) / seg) : 0;
      out.push([pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * u, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * u]);
    }
    return out;
  }
  /** Twice the signed area of a closed outline (> 0: clockwise on screen, y down). */
  function area2(p) {
    let s = 0;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1];
    return s;
  }
  function centroid(p) {
    let x = 0,
      y = 0;
    for (const q of p) {
      x += q[0];
      y += q[1];
    }
    return [x / p.length, y / p.length];
  }
  const ssd = (a, b, shift, n) => {
    let s = 0;
    for (let i = 0; i < n; i++) {
      const q = b[(i + shift) % n],
        dx = a[i][0] - q[0],
        dy = a[i][1] - q[1];
      s += dx * dx + dy * dy;
    }
    return s;
  };
  /**
   * b, resampled like a, re-ordered to travel with a: a closed outline gets a's winding and the start point that puts
   * every point nearest its partner (the least total squared distance over all n rotations); an open line runs the way
   * that does (as drawn, or reversed). Both are resampled to n points. → [a', b'].
   */
  function align(a, b, n, closed) {
    const A = resample(a, n, closed);
    let Bp = resample(b, n, closed);
    if (closed) {
      if (area2(A) * area2(Bp) < 0) Bp = Bp.reverse();
      let best = 0,
        bd = Infinity;
      for (let s = 0; s < n; s++) {
        const d = ssd(A, Bp, s, n);
        if (d < bd - 1e-9) {
          bd = d;
          best = s;
        }
      }
      if (best) Bp = Bp.slice(best).concat(Bp.slice(0, best));
    } else if (ssd(A, Bp.slice().reverse(), 0, n) < ssd(A, Bp, 0, n) - 1e-9) Bp = Bp.reverse();
    return [A, Bp];
  }
  const ALIGNED = new WeakMap(); // a → Map(b → Map('n|closed' → [a', b']))
  function aligned(a, b, n, closed) {
    let m = ALIGNED.get(a);
    if (!m) ALIGNED.set(a, (m = new Map()));
    let mb = m.get(b);
    if (!mb) m.set(b, (mb = new Map()));
    const key = n + '|' + (closed ? 1 : 0);
    let r = mb.get(key);
    if (!r) mb.set(key, (r = align(a, b, n, closed)));
    return r;
  }
  const isPts = p => Array.isArray(p) && p.length >= 2 && p.every(q => Array.isArray(q) && num(q[0]) && num(q[1]));
  /**
   * Reel.morph.path(a, b, k, { closed, n }): the point list between a (k = 0) and b (k = 1). closed (default: both have
   * three points or more) treats them as outlines; n (default 96 closed, 48 open) is how many points come back.
   */
  function path(a, b, k, o) {
    o = o || {};
    if (!isPts(a) || !isPts(b)) throw new Error(`Reel.morph.path(a, b, k): a and b are point lists [[x, y], …] of two points or more — got ${quote(isPts(a) ? b : a).slice(0, 80)}`);
    if (!num(k)) throw new Error(`Reel.morph.path(a, b, k): k is a number, 0 (a) … 1 (b) — got ${quote(k)}`);
    const closed = o.closed == null ? a.length >= 3 && b.length >= 3 : !!o.closed,
      n = o.n == null ? (closed ? N_FILL : N_STROKE) : o.n;
    if (!(Number.isInteger(n) && n >= 3)) throw new Error(`Reel.morph.path: n is how many points come back, a whole number from 3 — got ${quote(o.n)}`);
    const [A, B] = aligned(a, b, n, closed),
      out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = [A[i][0] + (B[i][0] - A[i][0]) * k, A[i][1] + (B[i][1] - A[i][1]) * k];
    return out;
  }

  // ══════════════════════════ colour: CIE Lab ════════════════════════════════
  const lin = v => ((v /= 255) <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)),
    gam = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055),
    fLab = t => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116),
    fInv = t => (t * t * t > 216 / 24389 ? t * t * t : (116 * t - 16) / (24389 / 27));
  const WX = 0.95047,
    WZ = 1.08883;
  function toLab(c) {
    const [r, g, b] = R.parseColor(c).map(lin),
      x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / WX,
      y = 0.2126 * r + 0.7152 * g + 0.0722 * b,
      z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / WZ,
      fx = fLab(x),
      fy = fLab(y),
      fz = fLab(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }
  function fromLab([L, A, B]) {
    const fy = (L + 16) / 116,
      x = fInv(fy + A / 500) * WX,
      y = fInv(fy),
      z = fInv(fy - B / 200) * WZ,
      r = 3.2406 * x - 1.5372 * y - 0.4986 * z,
      g = -0.9689 * x + 1.8758 * y + 0.0415 * z,
      b = 0.0557 * x - 0.204 * y + 1.057 * z;
    return '#' + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, gam(Math.max(0, v))))).toString(16).padStart(2, '0')).join('');
  }
  const LABS = new Map();
  function labOf(c) {
    let v = LABS.get(c);
    if (!v) {
      if (LABS.size > 256) LABS.clear();
      LABS.set(c, (v = toLab(c)));
    }
    return v;
  }
  /** Two colours mixed at k in CIE Lab: the lightness moves evenly, without the dark, muddy middle of an sRGB mix. */
  function lab(a, b, k) {
    if (a === b || k <= 0) return k <= 0 ? a : b;
    if (k >= 1) return b;
    const p = labOf(a),
      q = labOf(b);
    return fromLab([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]);
  }

  // ══════════════════════════ objects → shapes ═══════════════════════════════
  /** An object as a list of shapes in its 100 × 100 box: [{ kind, pts, closed, role, width, alpha }] (a dot is a filled circle). */
  function shapesOf(name, params) {
    const out = [];
    for (const p of R.objects.parts(name, params)) {
      if (p.dot) {
        const [x, y, r] = p.dot;
        out.push({ kind: 'fill', closed: true, role: p.fill || 'a', alpha: p.alpha, pts: Array.from({ length: 40 }, (_, i) => [x + r * Math.cos((i / 40) * 2 * Math.PI), y + r * Math.sin((i / 40) * 2 * Math.PI)]) });
        continue;
      }
      for (const sub of p.subs || []) {
        if (p.fill != null && sub.pts.length >= 3) out.push({ kind: 'fill', closed: true, role: p.fill, alpha: p.alpha, pts: sub.pts });
        if (p.stroke != null) out.push({ kind: 'stroke', closed: !!(sub.closed && p.fill == null), role: p.stroke, width: p.width || 5, alpha: p.alpha, pts: sub.pts });
      }
    }
    return out;
  }
  const size = s => (s.kind === 'fill' ? Math.abs(area2(s.pts)) : polyLength(s.pts, s.closed));
  /** A shape shrunk to its own centre: what an unmatched shape grows from or shrinks into. */
  const point = s => {
    const c = centroid(s.pts);
    return Object.assign({}, s, { pts: s.pts.map(() => [c[0], c[1]]), none: true });
  };
  /**
   * Pair two objects' shapes: fills with fills and strokes with strokes, the largest with the largest; a shape without a
   * partner pairs with itself shrunk to a point (it grows in or shrinks away where it stands). Each pair is aligned.
   */
  function pairUp(A, B) {
    const pairs = [];
    for (const kind of ['fill', 'stroke']) {
      const a = A.filter(s => s.kind === kind).sort((x, y) => size(y) - size(x)),
        b = B.filter(s => s.kind === kind).sort((x, y) => size(y) - size(x));
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const sa = a[i] || point(b[i]),
          sb = b[i] || point(a[i]),
          closed = kind === 'fill' || (sa.closed && sb.closed),
          n = kind === 'fill' ? N_FILL : N_STROKE,
          [pa, pb] = align(sa.pts, sb.pts, n, closed);
        pairs.push({ kind, closed, a: sa, b: sb, pa, pb });
      }
    }
    return pairs;
  }
  const PLANS = new Map();
  function planOf(from, to, pf, pt) {
    const key = from + '|' + to + '|' + JSON.stringify(pf || {}) + '|' + JSON.stringify(pt || {});
    let p = PLANS.get(key);
    if (!p) {
      if (PLANS.size > 64) PLANS.clear();
      PLANS.set(key, (p = pairUp(shapesOf(from, pf), shapesOf(to, pt))));
    }
    return p;
  }
  /** Reel.morph.shapes(from, to, k, o) — see the reference at the top. Colours need a scene: o.S (and o.Sto for `to`). */
  function shapes(from, to, k, o) {
    o = o || {};
    for (const n of [from, to]) if (!R.objects.has(n)) throw new Error(`Reel.morph: no library object ${quote(n)}${near(n, R.objects.names())} — the objects: ${R.objects.names().join(', ')}`);
    const plan = planOf(from, to, o.params, o.paramsTo),
      Sa = o.S,
      Sb = o.Sto || o.S,
      x = clamp01(k);
    return plan.map(pr => {
      const pts = new Array(pr.pa.length);
      for (let i = 0; i < pts.length; i++) pts[i] = [pr.pa[i][0] + (pr.pb[i][0] - pr.pa[i][0]) * x, pr.pa[i][1] + (pr.pb[i][1] - pr.pa[i][1]) * x];
      const ca = Sa ? R.objects.colour(Sa, from, pr.a.role, o.colors) : null,
        cb = Sb ? R.objects.colour(Sb, to, pr.b.role, o.colorsTo) : null,
        aa = pr.a.none ? 0 : pr.a.alpha == null ? 1 : pr.a.alpha,
        ab = pr.b.none ? 0 : pr.b.alpha == null ? 1 : pr.b.alpha;
      return {
        kind: pr.kind,
        closed: pr.closed,
        pts,
        color: ca && cb ? lab(pr.a.none ? cb : ca, pr.b.none ? ca : cb, x) : ca || cb,
        width: pr.kind === 'stroke' ? (pr.a.width || pr.b.width) + ((pr.b.width || pr.a.width) - (pr.a.width || pr.b.width)) * x : 0,
        alpha: aa + (ab - aa) * x,
      };
    });
  }
  /**
   * Reel.morph.draw(ctx, S, from, to, k, x, y, size, o): the morph painted with the style's brushes of scene S. Colours:
   * `from`'s are read in o.Sfrom (default S) and `to`'s in o.Sto (default S) — two scenes of a cut differ in their ink.
   * o = { alpha, params, paramsTo, colors, colorsTo, Sfrom, Sto }.
   */
  function draw(ctx, S, from, to, k, x, y, edge, o) {
    o = o || {};
    if (!S || !S.paint) throw new Error('Reel.morph.draw(ctx, S, from, to, k, x, y, size): S is the scene (draw(ctx, S) gets it; a track has K.S)');
    for (const [v, what] of [[k, 'k'], [x, 'x'], [y, 'y'], [edge, 'size']]) if (!num(v)) throw new Error(`Reel.morph.draw: ${what} is a number — got ${quote(v)}`);
    const list = shapes(from, to, k, Object.assign({}, o, { S: o.Sfrom || S, Sto: o.Sto || S })),
      sc = edge / 100,
      seed = (R.hashStr(from + '>' + to) % 97) | 0;
    ctx.save();
    if (o.alpha != null) ctx.globalAlpha *= clamp01(o.alpha);
    list.forEach((s, n) => {
      if (!(s.alpha > 0.002)) return;
      const pts = s.pts.map(([px, py]) => [x + (px - 50) * sc, y + (py - 50) * sc]);
      if (s.kind === 'fill') S.paint.fill(ctx, pts, { color: s.color, seed: seed + n, alpha: s.alpha, live: true, cx: x, cy: y });
      else S.paint.stroke(ctx, s.closed ? pts.concat([pts[0]]) : pts, { color: s.color, width: Math.max(3, s.width * sc), seed: seed + n, alpha: s.alpha });
    });
    ctx.restore();
  }

  // ══════════════════════════ did you mean ═══════════════════════════════════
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

  // ══════════════════════════ the transitions ════════════════════════════════
  const KEYS = {
    match: ['type', 'duration', 'ease', 'intro', 'from', 'to', 'moves'],
    morph: ['type', 'duration', 'ease', 'intro', 'from', 'to', 'moves'],
    push: ['type', 'duration', 'ease', 'intro', 'dir', 'moves'],
    slide: ['type', 'duration', 'ease', 'intro', 'dir', 'shadow', 'moves'],
  };
  const DIRS = ['left', 'right', 'up', 'down'];
  const camCore = () => (R.camera && R.camera.core) || null;
  const blocksOf = sc => (Array.isArray(sc.blocks) ? sc.blocks : sc.block ? [sc.block] : []);
  /** Where a library object stands in a scene's blocks: { block (from 1), item (from 1, or null: the block's figures) } or null. */
  function objectIn(sc, name) {
    const bs = blocksOf(sc);
    for (let n = 0; n < bs.length; n++) {
      const b = bs[n] || {};
      if (b.object === name) return { block: n + 1, item: b.type === 'figure' ? 1 : null };
      if (b.type === 'comparison') for (const [k, side] of [['left', 1], ['right', 2]]) if (b[k] && b[k].object === name) return { block: n + 1, item: side };
      if (b.type === 'flow' && Array.isArray(b.steps)) {
        const j = b.steps.findIndex(s => s && s.object === name);
        if (j >= 0) return { block: n + 1, item: j + 1 };
      }
      if (JSON.stringify(b, (k, v) => (typeof v === 'function' ? undefined : v)).includes(`"object":${quote(name)}`)) return { block: n + 1, item: null };
    }
    return null;
  }
  /** A morph end: 'sun' or { object, at, params, colors } → { object, at, params, colors }. */
  const endOf = e => (typeof e === 'string' ? { object: e } : e && typeof e === 'object' && !Array.isArray(e) ? e : { object: e });
  /** Is the block a target lands on there on its scene's first frame? (at ≤ 0, '@start', enter: 'none', or a loop.) */
  function present(b, loop) {
    if (!b || typeof b !== 'object') return true;
    if (loop) return b.at == null && b.land == null ? true : b.enter === 'none' || early(b.at);
    return b.enter === 'none' || early(b.at);
  }
  const early = at => (num(at) && at <= 0) || at === '@start';
  /** The blocks a target names, for the first-frame check: [n…] (from 1), or null when it cannot be told without a picture. */
  function blocksNamed(target, sc) {
    const bs = blocksOf(sc);
    if (Array.isArray(target)) return null;
    if (target && typeof target === 'object' && target.block != null)
      return typeof target.block === 'number' ? [target.block] : bs.map((b, n) => (b && b.type === target.block ? n + 1 : 0)).filter(Boolean);
    const text = typeof target === 'string' ? target : target && target.text;
    if (text == null || ['figure', 'block'].includes(text)) return bs.map((_, n) => n + 1);
    const want = String(text).replace(/\*/g, '').trim().toLowerCase();
    const hit = bs.map((b, n) => (JSON.stringify(b, (k, v) => (typeof v === 'function' ? undefined : v)).replace(/\*/g, '').toLowerCase().includes(want) ? n + 1 : 0)).filter(Boolean);
    return hit.length ? hit : null;
  }
  /** Build time: every moving cut's own spec, as one-line problems. */
  function validate(video, env) {
    const out = [],
      scenes = (video && video.scenes) || [],
      meta = (env && env.meta) || root.__PAGE_META__ || {},
      loop = meta.loop === 'on',
      C = camCore();
    scenes.forEach((sc, i) => {
      const tr = sc && typeof sc === 'object' ? sc.transition : null;
      if (!tr || typeof tr !== 'object' || !KEYS[tr.type]) return;
      const where = `scene ${i + 1}: transition ${tr.type}`,
        ok = KEYS[tr.type];
      for (const k of Object.keys(tr))
        if (!ok.includes(k)) out.push(`${where} has no key ${quote(k)}${near(k, ok)} (${tr.type} takes ${ok.filter(x => x !== 'moves').join(', ')})`);
      if (tr.dir != null && !DIRS.includes(tr.dir)) out.push(`${where}: dir is where the pictures travel — ${DIRS.join(', ')} — got ${quote(tr.dir)}${near(tr.dir, DIRS)}`);
      if (tr.type !== 'match' && tr.type !== 'morph') return;
      if (i === 0 && !loop && tr.intro !== false) {
        out.push(`${where}: a ${tr.type} cut carries the scene before into this one, and scene 1 has none — use it on a later scene (or a wipe here)`);
        return;
      }
      const prev = scenes[i > 0 ? i - 1 : scenes.length - 1] || {},
        ends = [
          [prev, tr.from, 'from', i > 0 ? i : scenes.length, 'at its end'],
          [sc, tr.to, 'to', i + 1, 'on its first frame'],
        ];
      for (const [s, raw, key, n, when] of ends) {
        if (typeof s !== 'object' || s == null) continue;
        let target = raw == null ? 'figure' : raw;
        if (tr.type === 'morph') {
          if (raw == null) {
            out.push(`${where}: ${key} names the library object the morph ${key === 'from' ? 'starts from' : 'turns into'} — e.g. ${key}: '${key === 'from' ? 'sun' : 'globe'}'`);
            continue;
          }
          const e = endOf(raw);
          if (typeof e.object !== 'string' || !R.objects.has(e.object)) {
            out.push(`${where}: ${key} ${quote(e.object)} is not a library object${typeof e.object === 'string' ? near(e.object, R.objects.names()) : ''} — the objects: ${R.objects.names().join(', ')}`);
            continue;
          }
          const odd = Object.keys(e).filter(k => !['object', 'at', 'params', 'colors'].includes(k));
          if (odd.length) out.push(`${where}: ${key} has no key ${quote(odd[0])}${near(odd[0], ['object', 'at', 'params', 'colors'])} — write { object, at, params, colors }`);
          if (e.at != null) target = e.at;
          else {
            const hit = objectIn(s, e.object);
            if (!hit && typeof s.draw !== 'function') {
              out.push(`${where}: scene ${n} shows no ${quote(e.object)} for the morph to ${key === 'from' ? 'start from' : 'land on'} — give that scene a block with object: ${quote(e.object)}, or say where: ${key}: { object: ${quote(e.object)}, at: [x, y] }`);
              continue;
            }
            target = hit ? { block: hit.block } : null;
          }
        }
        if (target == null) continue;
        const shape = C && C.targetProblem ? C.targetProblem(target) : '';
        if (shape) {
          out.push(`${where}.${key}: ${shape}`);
          continue;
        }
        const miss = C && C.staticTarget && typeof s.draw !== 'function' ? C.staticTarget(target, s) : '';
        if (miss) {
          out.push(`${where}.${key}: scene ${n} ${when} — ${miss}`);
          continue;
        }
        if (key === 'to') {
          const named = blocksNamed(target, s),
            bs = blocksOf(s);
          if (named && named.length && !named.some(b => present(bs[b - 1], loop)))
            out.push(
              `${where}.${key}: the cut lands on ${quote(target)}, which is not on scene ${n}'s first frame yet (${named.length > 1 ? 'its blocks enter' : `block ${named[0]} (${(bs[named[0] - 1] || {}).type}) enters`} after it) — a match lands on what is already there when the cut starts: give ${named.length > 1 ? 'one of them' : 'that block'} at: 0 (or enter: 'none')`,
            );
        }
      }
    });
    return out;
  }

  // ── the player side: where the two boxes are ─────────────────────────────
  const GEO = new Map(); // 'i|scale' → { A, B, from, to } (frame px)
  const marksOf = (i, at) => R.marks(i, at == null ? { raw: false } : { at, raw: false }).filter(m => m.track == null);
  /** The box of library object `name` in scene s's marks: the figure of the block that shows it. */
  function objectBox(marks, hit) {
    let n = 0,
      figs = null;
    for (const m of marks) {
      if (m.kind === 'block') {
        n++;
        if (n > hit.block) break;
        if (n === hit.block) figs = [];
        continue;
      }
      if (figs && m.kind === 'figure' && m.w > 0 && m.h > 0) figs.push(m);
    }
    if (!figs || !figs.length) return null;
    if (hit.item != null && figs[hit.item - 1]) return figs[hit.item - 1];
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const m of figs) {
      x0 = Math.min(x0, m.x);
      y0 = Math.min(y0, m.y);
      x1 = Math.max(x1, m.x + m.w);
      y1 = Math.max(y1, m.y + m.h);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  function boxOf(type, raw, scene, at, key, i) {
    const marks = marksOf(scene, at),
      when = at == null ? 'at its end' : 'on its first frame',
      where = `scene ${i + 1}: transition ${type}.${key}`,
      lands = at == null ? '' : " — a match lands on what is already there when the cut starts: give that block at: 0 (or enter: 'none')";
    if (type === 'morph') {
      const e = endOf(raw),
        def = R._video.scenes[scene] || {};
      if (e.at == null) {
        const hit = objectIn(def, e.object),
          b = hit && objectBox(marks, hit);
        if (!b) throw new Error(`${where}: scene ${scene + 1} ${when} shows no ${quote(e.object)} to ${key === 'from' ? 'start' : 'land'} the morph on${lands}`);
        return b;
      }
      raw = e.at;
    }
    const C = camCore();
    if (!C) throw new Error(`${where}: the camera module (modules/camera.js) reads targets, and it is not in this build`);
    try {
      return C.resolveTarget(raw == null ? 'figure' : raw, marks, `${where} ${quote(raw == null ? 'figure' : raw)} (scene ${scene + 1} ${when})`);
    } catch (e) {
      throw new Error(String(e.message).replace(' (at its end, before any camera)', '') + lands);
    }
  }
  function geometry(env) {
    const key = env.i + '|' + ((R.state && R.state.scale) || 1);
    let g = GEO.get(key);
    if (!g) {
      const tr = env.opts;
      if (env.from < 0) throw new Error(`scene ${env.i + 1}: transition ${tr.type} carries the scene before into this one, and there is none — use it on a later scene`);
      g = { A: boxOf(tr.type, tr.from, env.from, null, 'from', env.i), B: boxOf(tr.type, tr.to, env.i, 0, 'to', env.i) };
      if (GEO.size > 64) GEO.clear();
      GEO.set(key, g);
    }
    return g;
  }
  const FEATHER = 90, // px of soft edge on a picture that does not fill the frame while it fades…
    FEATHER_K = 0.5; // …or this share of its shorter side, whichever is more
  /**
   * The match motion shared by match and morph: both pictures are glued to one travelling box. The picture that is scaled
   * up all the way (the base) is drawn whole; the other fades in (or out) over it with soft edges that harden as it
   * reaches the frame. Both are zoomed a little more (Z, about the glue point) wherever an edge would show. → { c, Z, so,
   * k } for the morph to draw on.
   */
  function glue(ctx, B, env, mix) {
    const { A: a, B: b } = geometry(env),
      k = clamp01(env.k),
      m = env.frame,
      cA = [a.x + a.w / 2, a.y + a.h / 2],
      cB = [b.x + b.w / 2, b.y + b.h / 2],
      sa = Math.sqrt(a.w * a.h),
      sb = Math.sqrt(b.w * b.h),
      rho = sa > 0 && sb > 0 ? sb / sa : 1,
      c = [cA[0] + (cB[0] - cA[0]) * k, cA[1] + (cB[1] - cA[1]) * k],
      so = Math.pow(rho, k),
      si = Math.pow(rho, k - 1),
      v = mix == null ? smooth(0.25, 0.9, k) : mix, // how much of the incoming picture shows (a morph says: on its shape's clock)
      outBase = rho >= 1,
      at = outBase ? v : 1 - v; // the opacity of the picture on top
    env.incoming = v; // engine.js: how much of the incoming scene shows — its held title fades in by it
    // the zoom a picture (scale s, glued at its own point gp) needs to cover the sheet — the frame, or inside a framed
    // style's border — about the glue point c
    const need = (s, gp) => {
      let z = 1;
      for (const [cv, gv, lo, hi] of [
        [c[0], gp[0], m - 1, W - m + 1], // a pixel to spare: an edge that lands on the frame's edge leaves a hairline
        [c[1], gp[1], m - 1, H - m + 1],
      ]) {
        if (gv - lo > 1) z = Math.max(z, (cv - lo) / (gv - lo) / s);
        if (hi - gv > 1) z = Math.max(z, (hi - cv) / (hi - gv) / s);
      }
      return z;
    };
    // the base covers mid-cut (at the ends the other picture does), and the top covers as it becomes opaque; where a
    // picture is at rest (k = 0 for the outgoing, 1 for the incoming) its need is 1, so the zoom lands on 1 as the cut ends
    const Z = Math.max(1 + (need(outBase ? so : si, outBase ? cA : cB) - 1) * Math.min(1, 8 * k * (1 - k)), 1 + (need(outBase ? si : so, outBase ? cB : cA) - 1) * at * at),
      M = (s, cg) => [Z * s, 0, 0, Z * s, c[0] - Z * s * cg[0], c[1] - Z * s * cg[1]],
      mo = M(so, cA),
      mi = M(si, cB),
      A = env.outgoing(),
      base = outBase ? A : B,
      top = outBase ? B : A,
      mb = outBase ? mo : mi,
      mt = outBase ? mi : mo;
    ctx.save();
    if (m) {
      // the clip on whole device pixels, outward: at a scale where the border's inner edge falls inside a pixel (the
      // proxy's 0.5: 14.5 px) that pixel keeps the picture under the border's soft edge, as an uncut frame has it — so a
      // loop's seam (frame D against frame 0) is the same picture at any scale (at 1× m is whole: nothing moves)
      const sx = Math.abs(ctx.getTransform().a) || 1,
        mm = Math.floor(m * sx + 1e-6) / sx;
      ctx.beginPath();
      ctx.rect(mm, mm, W - 2 * mm, H - 2 * mm);
      ctx.clip();
    }
    ctx.fillStyle = env.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.transform(mb[0], mb[1], mb[2], mb[3], mb[4], mb[5]);
    ctx.drawImage(base, 0, 0, W, H);
    ctx.restore();
    const L = env.layer(0);
    if (at > 0.002) {
      L.save();
      L.globalAlpha = at;
      L.transform(mt[0], mt[1], mt[2], mt[3], mt[4], mt[5]);
      L.drawImage(top, 0, 0, W, H);
      L.restore();
      const x0 = mt[4],
        y0 = mt[5],
        x1 = mt[4] + mt[0] * W,
        y1 = mt[5] + mt[3] * H,
        // a picture that does not cover the frame yet is a soft-edged glow around the object: the edge hardens only as it
        // grows (or shrinks) to the frame, never while the other picture still shows around it
        f = Math.max(FEATHER, FEATHER_K * Math.min(x1 - x0, y1 - y0)) * (outBase ? 1 - k : k);
      if (f > 0.5) {
        // soft edges: erase a ramp f px deep inside each edge of the picture
        L.save();
        L.globalCompositeOperation = 'destination-out';
        const ramp = (gx0, gy0, gx1, gy1, rx, ry, rw, rh) => {
          const gr = L.createLinearGradient(gx0, gy0, gx1, gy1);
          gr.addColorStop(0, 'rgba(0,0,0,1)');
          gr.addColorStop(1, 'rgba(0,0,0,0)');
          L.fillStyle = gr;
          L.fillRect(rx, ry, rw, rh);
        };
        // only the edges that lie inside the sheet: an edge on (or past) the frame's is not seen, and softening it showed the
        // other picture as a pale border round the whole frame (two boxes of one size: the top picture covers the frame)
        if (x0 > m + 0.5) ramp(x0, 0, x0 + f, 0, x0 - 1, y0 - 1, f + 1, y1 - y0 + 2);
        if (x1 < W - m - 0.5) ramp(x1, 0, x1 - f, 0, x1 - f, y0 - 1, f + 1, y1 - y0 + 2);
        if (y0 > m + 0.5) ramp(0, y0, 0, y0 + f, x0 - 1, y0 - 1, x1 - x0 + 2, f + 1);
        if (y1 < H - m - 0.5) ramp(0, y1, 0, y1 - f, x0 - 1, y1 - f, x1 - x0 + 2, f + 1);
        L.restore();
      }
      ctx.drawImage(L.canvas, 0, 0, W, H);
    }
    ctx.restore();
    env.border();
    env.carry(mi, mo);
    // the layout QA: where the incoming scene shows — the top layer's alpha, or everywhere the outgoing one does not cover
    if (outBase) env.reveal(L.canvas);
    else if (env.layer && R.qa && R.qa.on) {
      const Q = env.layer(1);
      Q.fillStyle = '#000';
      Q.fillRect(0, 0, W, H);
      if (at > 0.002) {
        Q.globalCompositeOperation = 'destination-out';
        Q.drawImage(L.canvas, 0, 0, W, H);
        Q.globalCompositeOperation = 'source-over';
      }
      env.reveal(Q.canvas);
    }
    return { c, Z, so, sa, k };
  }
  // The video's opening has no scene before it to carry (the build refuses a match or morph authored on scene 1 without
  // a loop): asked to open the video anyway — a style's default, a test of every type — it fades in from the blank page.
  const opening = (ctx, B, env) => env.from < 0 && (R.transitions.dissolve(ctx, B, env), true);
  function match(ctx, B, env) {
    if (!opening(ctx, B, env)) glue(ctx, B, env);
  }
  function morph(ctx, B, env) {
    if (opening(ctx, B, env)) return;
    // the shape turns on the cut's own clock, eased once: env.k is already the transition's ease (ioCubic, ioQuart, …), and
    // a second S-curve on top of it packed the whole change into a tenth of the cut — a swap, not a morph. The pictures
    // around it cross on the same clock, around its middle: the outgoing object shows round a shape that is still near it,
    // the incoming one round a shape that has nearly arrived.
    const u = smooth(0.06, 0.94, env.p == null ? clamp01(env.k) : env.p),
      G = glue(ctx, B, env, smooth(0.3, 0.7, u)), // the pictures cross while the shape is between the two objects
      tr = env.opts,
      f = endOf(tr.from),
      t = endOf(tr.to),
      { A: a } = geometry(env),
      In = R.internals,
      So = In.scene(env.from),
      Si = In.scene(env.i),
      edge = G.Z * G.so * Math.max(a.w, a.h),
      alpha = Math.min(1, u / 0.1, (1 - u) / 0.1);
    if (alpha <= 0) return;
    ctx.save();
    if (env.frame) {
      ctx.beginPath();
      ctx.rect(env.frame, env.frame, W - 2 * env.frame, H - 2 * env.frame);
      ctx.clip();
    }
    draw(ctx, Si, f.object, t.object, u, G.c[0], G.c[1], edge, { Sfrom: So, Sto: Si, alpha, params: f.params, paramsTo: t.params, colors: f.colors, colorsTo: t.colors });
    ctx.restore();
  }
  match.moves = morph.moves = true; // modules/tracks.js: hold the over tracks out of both pictures
  match.holdTitle = morph.holdTitle = true; // engine.js: the incoming title is not scaled with its picture — painted after the composite
  match.sfx = { fx: 'whoosh', gain: 0.5, pitch: 0.8 }; // director.js: the cut's own sound
  morph.sfx = { fx: 'whoosh', gain: 0.5, pitch: 0.7 };
  if (R.transitions) {
    R.transitions.match = match;
    R.transitions.morph = morph;
  }

  const api = { path, shapes, draw, lab, core: { resample, align, area2, centroid, shapesOf, pairUp, toLab, fromLab, objectIn, present } };
  const def = R.extend({
    id: 'morph',
    order: 50,
    about:
      "match cuts and morphs — transition: { type: 'match', from, to } glues the outgoing scene's marked box to the incoming scene's and carries both pictures with it; { type: 'morph', from: 'sun', to: 'globe' } turns one library object into the other over that movement (paths resampled and matched, colours in Lab, the style's brushes); Reel.morph.path(a, b, k) for draw() code and tracks",
    validate,
  });
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.morph = def;
})(typeof window !== 'undefined' ? window : globalThis);
