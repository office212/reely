/*!
 * modules/accents.js — four small building blocks that make a stylized scene premium
 * ─────────────────────────────────────────────────────────────────────────────
 *   block: { type: 'ribbon', from: 'figure', to: [860, 1180], bend: 0.3, at: '@flows' }
 *       a glowing path that draws itself between two marks (or through `via` points), a bright head leading it, a
 *       light that keeps running along it afterwards
 *   block: { type: 'mosaic', object: 'globe', label: 'every tile', cols: 7, order: 'diagonal', at: '@piece' }
 *       a picture (a library object, a big value, a draw()) revealed tile by tile: the tiles flip in over a grid —
 *       diagonal, from the centre, in rows or seeded at random
 *   mesh: 'auto' | { colors: [2, 4, 'accent'], speed: 0.5, opacity: 0.9 }                    (a scene, or the video)
 *       an animated gradient mesh behind the scene: a few soft colour fields that drift on closed orbits (under
 *       //@loop on they close over the video), drawn small and scaled up — a constant cost of a few ms
 *   spotlight: '@word' | { at, on: 'figure', to, radius, dim, dur, hold, color }                (a scene)
 *       the frame dims to a vignette and a pool of light sweeps in onto a mark (and on to a second one), then lifts
 *
 * Everything is a pure function of the scene's time: any frame alone, the same pixels every time. A video that uses
 * none of these keys renders exactly as before.
 */
(function (root) {
  'use strict';
  const R = root.Reel,
    { clamp, lerp } = R,
    PI = Math.PI,
    TAU = PI * 2,
    num = v => typeof v === 'number' && isFinite(v),
    plain = v => v != null && typeof v === 'object' && !Array.isArray(v),
    pt2 = v => Array.isArray(v) && v.length === 2 && num(v[0]) && num(v[1]),
    quote = v => (typeof v === 'string' ? `'${v}'` : JSON.stringify(v)),
    smooth = (a, b, x) => {
      const k = clamp((x - a) / (b - a || 1e-9));
      return k * k * (3 - 2 * k);
    },
    E = name => R.ease[name] || R.ease.ioCubic,
    loops = () => (R.meta || root.__VIDEO_META__ || {}).loop === 'on';
  /** Deterministic 0…1 from two integers. */
  function hash(a, b) {
    let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    h ^= h >>> 12;
    return (h >>> 0) / 4294967296;
  }
  const isTarget = v => pt2(v) || typeof v === 'string' || (plain(v) && Number.isInteger(v.block));
  /** A target of scene S — [x, y], 'figure', a label's words, { block: n } — as { x, y, w, h }, or null. */
  function targetOf(S, target, fallback) {
    if (pt2(target)) {
      const p = R.aspect ? R.aspect.point(target) : target;
      return { x: p[0], y: p[1], w: 0, h: 0 };
    }
    const p = target != null && R.fx && R.fx.targetOf ? R.fx.targetOf(S.i, target) : null;
    return p || fallback || null;
  }

  // ══════════════════════════════ ribbon ═══════════════════════════════════
  /** A smooth path through `pts` as a polyline of about `step` px, with its running length: { P: [[x, y]], L: [len], total }. */
  function pathOf(pts, step) {
    const P = [];
    const n = pts.length;
    for (let i = 0; i < n - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)],
        p1 = pts[i],
        p2 = pts[i + 1],
        p3 = pts[Math.min(n - 1, i + 2)],
        seg = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / (step || 10)));
      for (let s = i ? 1 : 0; s <= seg; s++) {
        const t = s / seg,
          t2 = t * t,
          t3 = t2 * t;
        // Catmull-Rom
        P.push([
          0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
        ]);
      }
    }
    const L = [0];
    for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    return { P, L, total: L[L.length - 1] || 0 };
  }
  /** The point at length s along a path, and the index of the segment it lies in. */
  function along(path, s) {
    const { P, L } = path;
    s = clamp(s, 0, path.total);
    let lo = 0,
      hi = L.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (L[m] <= s) lo = m;
      else hi = m;
    }
    const k = L[hi] > L[lo] ? (s - L[lo]) / (L[hi] - L[lo]) : 0;
    return { x: lerp(P[lo][0], P[hi][0], k), y: lerp(P[lo][1], P[hi][1], k), i: lo };
  }
  /** The ribbon's control points: from → (via… | one bowed middle point) → to. */
  function ribbonPoints(a, b, via, bend) {
    if (via && via.length) return [a].concat(via, [b]);
    const mx = (a[0] + b[0]) / 2,
      my = (a[1] + b[1]) / 2,
      dx = b[0] - a[0],
      dy = b[1] - a[1];
    return [a, [mx - dy * bend, my + dx * bend], b];
  }
  const RIBBONS = new WeakMap();
  R.blocks.define('ribbon', {
    about:
      'A glowing path that draws itself from one mark to another — the figure, a label, a block, a point — bowed or through waypoints, a bright head leading it; once drawn, a light keeps running along it. A connection, a route, a signal.',
    params: {
      from: "where it starts: [x, y], 'figure', a label's words or { block: n } (default: the left middle of its box)",
      to: 'where it ends, the same way (default: the right middle of its box)',
      via: '[[x, y], …] — waypoints it passes through, instead of `bend`',
      bend: 'how far it bows, −1…1 of its length to one side (default 0.22)',
      color: 'its light (palette role or colour; default the accent)',
      width: 'px of its core (default 10)',
      glow: '0…2: the halo around the core (default 1)',
      dur: 'seconds it takes to draw (default 1.1)',
      head: 'false: no bright head at its tip',
      flow: 'false: no light running along it once it is drawn',
    },
    example: "{ type: 'ribbon', from: 'figure', to: [860, 1180], bend: 0.3, at: '@flows' }",
    entrance: '`dur` (1.1 s) — the path has reached its end',
    lands: spec => (num(spec.dur) ? spec.dur : 1.1),
    check(spec, fail) {
      for (const k of ['from', 'to']) if (spec[k] != null && !isTarget(spec[k])) fail(`\`${k}\` is a point [x, y], 'figure', a label's words or { block: n } (got ${quote(spec[k])})`);
      if (spec.via != null && !(Array.isArray(spec.via) && spec.via.every(pt2))) fail(`\`via\` is a list of points [[x, y], …] (got ${quote(spec.via)})`);
      if (spec.bend != null && !(num(spec.bend) && Math.abs(spec.bend) <= 1)) fail(`\`bend\` is −1…1 (got ${quote(spec.bend)})`);
      if (spec.width != null && !(num(spec.width) && spec.width >= 2 && spec.width <= 60)) fail(`\`width\` is px, 2–60 (got ${quote(spec.width)})`);
      if (spec.glow != null && !(num(spec.glow) && spec.glow >= 0 && spec.glow <= 2)) fail(`\`glow\` is 0…2 (got ${quote(spec.glow)})`);
      if (spec.dur != null && !(num(spec.dur) && spec.dur >= 0.2 && spec.dur <= 6)) fail(`\`dur\` is seconds, 0.2–6 (got ${quote(spec.dur)})`);
    },
    draw(ctx, S, spec, box, T) {
      const dur = num(spec.dur) ? spec.dur : 1.1,
        raw = R.blocks.pop(S, T, dur);
      if (raw <= 0) return;
      let path = RIBBONS.get(spec);
      if (!path || path.w !== ctx.canvas.width) {
        const a = targetOf(S, spec.from, { x: box.x + 30, y: box.y + box.h / 2 }),
          b = targetOf(S, spec.to, { x: box.x + box.w - 30, y: box.y + box.h / 2 });
        if (!a || !b) return; // asked from inside the render that measures the marks: not known yet
        const via = spec.via ? spec.via.map(p => (R.aspect ? R.aspect.point(p) : p)) : null;
        path = pathOf(ribbonPoints([a.x, a.y], [b.x, b.y], via, num(spec.bend) ? spec.bend : 0.22), 9);
        path.w = ctx.canvas.width;
        if (spec.from == null || pt2(spec.from) || (R.fx && R.fx.targetOf && R.fx.targetOf(S.i, spec.from))) RIBBONS.set(spec, path);
      }
      const k = E('ioCubic')(clamp(raw)),
        col = R.hex(R.blocks.color(S, spec.color == null ? 'accent' : spec.color)),
        hot = R.hex(R.mix(col, '#ffffff', 0.7)),
        w = num(spec.width) ? spec.width : 10,
        glow = num(spec.glow) ? spec.glow : 1,
        end = path.total * k,
        tip = along(path, end),
        trace = () => {
          ctx.beginPath();
          ctx.moveTo(path.P[0][0], path.P[0][1]);
          for (let i = 1; i <= tip.i; i++) ctx.lineTo(path.P[i][0], path.P[i][1]);
          ctx.lineTo(tip.x, tip.y);
        };
      ctx.save();
      ctx.lineCap = ctx.lineJoin = 'round';
      trace();
      if (glow > 0) {
        ctx.strokeStyle = R.rgba(col, 0.1 * glow);
        ctx.lineWidth = w * 5.2;
        ctx.stroke();
        ctx.strokeStyle = R.rgba(col, 0.2 * glow);
        ctx.lineWidth = w * 2.6;
        ctx.stroke();
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.stroke();
      ctx.strokeStyle = R.rgba(hot, 0.9);
      ctx.lineWidth = Math.max(1.5, w * 0.32);
      ctx.stroke();
      // the light that runs along it: while it draws it rides the tip, afterwards it travels the path again and again
      const dot = (x, y, r, a) => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, R.rgba('#ffffff', 0.95 * a));
        g.addColorStop(0.25, R.rgba(hot, 0.7 * a));
        g.addColorStop(1, R.rgba(col, 0));
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      };
      if (spec.head !== false && k < 1) dot(tip.x, tip.y, w * 3.4 * (0.6 + glow * 0.4), smooth(0, 0.12, raw));
      if (spec.flow !== false && k >= 1 && path.total > 0) {
        const period = loops() ? S.dur / Math.max(1, Math.round(S.dur / 1.7)) : 1.7,
          since = T === R.blocks.PRESENT || !isFinite(T) ? S.t : S.t - T - dur,
          ph = (((since / period) % 1) + 1) % 1,
          p = along(path, path.total * ph),
          a = Math.sin(PI * ph);
        dot(p.x, p.y, w * 2.8, 0.85 * a);
      }
      // both ends are plugged in: a small ring where it starts and, once there, where it lands
      const ring = (x, y, a) => {
        if (a <= 0) return;
        ctx.globalAlpha = a;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(x, y, w * 1.15, 0, TAU);
        ctx.fill();
        ctx.fillStyle = hot;
        ctx.beginPath();
        ctx.arc(x, y, w * 0.5, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      };
      ring(path.P[0][0], path.P[0][1], smooth(0, 0.15, raw));
      ring(path.P[path.P.length - 1][0], path.P[path.P.length - 1][1], smooth(0.92, 1, raw));
      ctx.restore();
    },
  });

  // ══════════════════════════════ mosaic ═══════════════════════════════════
  const ORDERS = ['diagonal', 'center', 'rows', 'columns', 'random'];
  /** When tile (i, j) of a cols × rows grid starts, 0…1 of the reveal, by order. */
  function tileDelay(order, i, j, cols, rows, seed) {
    switch (order) {
      case 'center':
        return Math.hypot((i + 0.5) / cols - 0.5, (j + 0.5) / rows - 0.5) / Math.SQRT1_2;
      case 'rows':
        return (j + (i / cols) * 0.5) / (rows - 0.5);
      case 'columns':
        return (i + (j / rows) * 0.5) / (cols - 0.5);
      case 'random':
        return hash(i * 131 + j * 17 + 7, seed | 0);
      default:
        return (i / cols + j / rows) / 2 / (1 - 0.5 / cols - 0.5 / rows || 1);
    }
  }
  /** Tile (i, j)'s own progress 0…1 at the block's raw progress `raw` (each tile takes `share` of the reveal). */
  function tileK(raw, delay, share) {
    return clamp((raw - clamp(delay) * (1 - share)) / share);
  }
  R.blocks.define('mosaic', {
    about:
      'A picture revealed tile by tile: a library object, a big value or a draw() of your own, cut into a grid whose tiles flip in one after another — in a diagonal sweep, out from the centre, in rows or columns, or seeded at random — and then lie flat as one picture.',
    params: {
      object: 'a library object (or `value`: a short text set big; or `draw(ctx, S, box, k)`)',
      value: 'a number or a word set big, instead of an object',
      label: 'text under the picture',
      cols: 'tiles across (default 6, 2–14)',
      rows: 'tiles down (default: square tiles)',
      order: "'diagonal' (default) | 'center' | 'rows' | 'columns' | 'random' — which tiles come first",
      dur: 'seconds the reveal takes (default 1.4)',
      gap: 'px between the tiles while they arrive (default 6; they close up at the end)',
      color: 'the colour of a tile’s back as it turns (default the accent)',
      size: 'edge of the picture in px (default: as large as the box allows, max 560)',
      params: 'parameters of a parametric object',
      colors: 'slot overrides of the object',
    },
    example: "{ type: 'mosaic', object: 'globe', label: 'piece by piece', cols: 7, order: 'diagonal', at: '@piece' }",
    entrance: '`dur` (1.4 s) — the last tile has turned over and the picture is whole',
    lands: spec => (num(spec.dur) ? spec.dur : 1.4),
    check(spec, fail) {
      if (!spec.object && spec.value == null && typeof spec.draw !== 'function') fail('needs an `object`, a `value` or a `draw(ctx, S, box, k)`');
      if (spec.object != null && !(typeof spec.object === 'string' && R.objects.has(spec.object))) fail(`object ${quote(spec.object)} is not in the library`);
      for (const k of ['cols', 'rows']) if (spec[k] != null && !(Number.isInteger(spec[k]) && spec[k] >= 2 && spec[k] <= 14)) fail(`\`${k}\` is a whole number 2–14 (got ${quote(spec[k])})`);
      if (spec.order != null && !ORDERS.includes(spec.order)) fail(`order must be ${ORDERS.join(', ')} (got ${quote(spec.order)})`);
      if (spec.dur != null && !(num(spec.dur) && spec.dur >= 0.3 && spec.dur <= 6)) fail(`\`dur\` is seconds, 0.3–6 (got ${quote(spec.dur)})`);
      if (spec.gap != null && !(num(spec.gap) && spec.gap >= 0 && spec.gap <= 40)) fail(`\`gap\` is px, 0–40 (got ${quote(spec.gap)})`);
    },
    draw(ctx, S, spec, box, T) {
      const B = R.blocks,
        dur = num(spec.dur) ? spec.dur : 1.4,
        raw = B.pop(S, T, dur);
      if (raw <= 0) return;
      const labelH = spec.label ? 96 : 0,
        size = Math.min(num(spec.size) ? spec.size : 560, box.w, box.h - labelH),
        x0 = box.x + (box.w - size) / 2,
        y0 = box.y + (box.h - labelH - size) / 2,
        cols = spec.cols || 6,
        rows = spec.rows || cols,
        tw = size / cols,
        th = size / rows,
        gap = num(spec.gap) ? spec.gap : 6,
        back = R.hex(B.color(S, spec.color == null ? 'accent' : spec.color)),
        back2 = R.hex(R.mix(back, '#000000', 0.25)),
        // the picture, whole — painted once per frame into the scene, tile by tile through clips
        picture = () => {
          if (typeof spec.draw === 'function') spec.draw(ctx, S, { x: x0, y: y0, w: size, h: size }, 1);
          else if (spec.object) S.obj(ctx, spec.object, x0 + size / 2, y0 + size / 2, size * 0.92, { k: 1, params: spec.params, colors: spec.colors });
          else B.text(ctx, S, String(spec.value), x0 + size / 2, y0 + size / 2, { size: size * 0.42, maxWidth: size, maxLines: 1, block: 'mosaic' });
        };
      R.qa.add({ kind: 'figure', scene: S.i, x: x0, y: y0, w: size, h: size, block: 'mosaic' }, ctx);
      if (raw >= 1) picture();
      else {
        // the tiles that show their face: one clip of all their (foreshortened) rectangles, the picture through it
        const share = 0.34,
          seed = R.hashStr ? R.hashStr('mosaic' + S.i) : S.i,
          faces = [],
          backs = [];
        for (let j = 0; j < rows; j++)
          for (let i = 0; i < cols; i++) {
            const k = tileK(raw, tileDelay(spec.order || 'diagonal', i, j, cols, rows, seed), share);
            if (k <= 0) continue;
            // a tile turns over about its vertical axis: its back first (edge-on at k = 0.5), then its face
            const turn = Math.abs(Math.cos(PI * k)),
              g = gap * (1 - smooth(0.7, 1, raw)),
              w = Math.max(0.5, (tw - g) * turn),
              h = th - g,
              cx = x0 + (i + 0.5) * tw,
              cy = y0 + (j + 0.5) * th - (1 - k) * (1 - k) * 22;
            (k > 0.5 ? faces : backs).push([cx - w / 2, cy - h / 2, w, h, turn]);
          }
        for (const [x, y, w, h, turn] of backs) {
          ctx.fillStyle = turn > 0.6 ? back : back2;
          ctx.fillRect(x, y, w, h);
        }
        if (faces.length) {
          ctx.save();
          ctx.beginPath();
          for (const [x, y, w, h] of faces) ctx.rect(x, y, w, h);
          ctx.clip();
          picture();
          // a tile still turning is in shade
          for (const [x, y, w, h, turn] of faces) {
            if (turn > 0.98) continue;
            ctx.fillStyle = `rgba(0,0,0,${0.35 * (1 - turn)})`;
            ctx.fillRect(x, y, w, h);
          }
          ctx.restore();
        }
      }
      if (spec.label) B.text(ctx, S, spec.label, box.x + box.w / 2, y0 + size + 58, { size: 64, maxWidth: box.w, maxLines: 1, k: B.pop(S, T + dur * 0.6), box, block: 'mosaic', accent: B.color(S, 'accent') });
    },
  });

  // ══════════════════════════════ mesh ═════════════════════════════════════
  const MESH_KEYS = ['colors', 'speed', 'opacity', 'points', 'seed', 'from', 'to'];
  /** The mesh spec of scene S (its own, else the video's), normalised — or null. */
  function meshOf(S, video) {
    let m = S.def && S.def.mesh;
    if (m === false) return null;
    if (m == null) m = video && video.mesh;
    if (m == null || m === false) return null;
    return m === 'auto' || m === true ? {} : m;
  }
  /** Where the mesh's colour points are at phase ph (0…1 over its cycle): [{ x, y, r, c }] in a unit square. Closed over ph. */
  function meshPoints(n, seed, ph) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const u = k => hash(i * 7 + k, seed),
        // every point rides a closed Lissajous orbit with whole-number turns: the field repeats exactly with ph
        a = 1 + Math.floor(u(1) * 2),
        b = 1 + Math.floor(u(2) * 2);
      out.push({
        x: 0.5 + (u(3) - 0.5) * 0.9 + Math.sin(TAU * (a * ph + u(4))) * 0.16,
        y: 0.5 + (u(5) - 0.5) * 0.9 + Math.cos(TAU * (b * ph + u(6))) * 0.16,
        r: 0.42 + u(7) * 0.3 + Math.sin(TAU * (ph + u(8))) * 0.05,
        c: i,
      });
    }
    return out;
  }
  let meshBuf = null;
  function paintMesh(ctx, S, m, video) {
    const pal = S.pal || {},
      list = pal.list || pal.colors || ['#888888'],
      cols = (m.colors || [0, 3, 'accent', 4]).map((c, i) => R.hex(R.blocks.color(S, c, i))),
      n = clamp(Math.round(num(m.points) ? m.points : 5), 3, 9),
      speed = num(m.speed) ? m.speed : 0.5,
      // one cycle of the field: a whole number of them in a loop's period, else 24 s / speed
      D = loops() ? R.config.duration : 0,
      cyc = D ? D / Math.max(1, Math.round((D * speed) / 24)) : 24 / Math.max(0.01, speed),
      ph = speed ? ((S.T / cyc) % 1 + 1) % 1 : 0,
      seed = (num(m.seed) ? m.seed : 0) + (video && video.mesh === m ? 0 : S.i * 31),
      P = meshPoints(n, seed, ph),
      w = 96,
      h = Math.round((96 * S.H) / S.W);
    void list;
    if (!meshBuf || meshBuf.width !== w || meshBuf.height !== h) {
      meshBuf = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    }
    const c = meshBuf.getContext('2d');
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = cols[0];
    c.fillRect(0, 0, w, h);
    for (const p of P) {
      const x = p.x * w,
        y = p.y * h,
        r = p.r * Math.max(w, h),
        col = cols[p.c % cols.length],
        g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, R.rgba(col, 0.95));
      g.addColorStop(0.5, R.rgba(col, 0.5));
      g.addColorStop(1, R.rgba(col, 0));
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
    let a = num(m.opacity) ? clamp(m.opacity) : 0.92;
    if (m.from != null) a *= smooth(0, 0.5, S.t - S.at(m.from));
    if (m.to != null) a *= 1 - smooth(0, 0.5, S.t - S.at(m.to));
    if (a <= 0.003) return;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // drawn over a little more than the frame: a camera that moves the world never finds its edge
    ctx.drawImage(meshBuf, -S.W * 0.2, -S.H * 0.2, S.W * 1.4, S.H * 1.4);
    ctx.restore();
  }

  // ══════════════════════════════ spotlight ════════════════════════════════
  const SPOT_KEYS = ['at', 'on', 'to', 'toAt', 'radius', 'dim', 'dur', 'hold', 'color', 'soft'];
  const spotsOf = v => (v == null || v === false ? [] : (Array.isArray(v) ? v : [v]).map(o => (plain(o) ? o : { at: o })));
  /**
   * The spotlight's state at scene time t: { a (0…1: how far the frame is dimmed), x, y, r } — it comes in over `dur`
   * from wide open, holds on its mark (moving on to `to` at `toAt`), and lifts over `dur` when the hold is over.
   */
  function spotAt(o, t, at, toAt, p0, p1, W, H) {
    const dur = num(o.dur) ? o.dur : 0.6,
      hold = num(o.hold) ? o.hold : 2.2,
      r0 = num(o.radius) ? o.radius : Math.max(220, Math.max(p0.w, p0.h) * 0.72),
      inn = smooth(at, at + dur, t),
      out = o.hold === 'end' ? 0 : smooth(at + dur + hold, at + dur + hold + dur, t),
      a = inn * (1 - out);
    if (a <= 0.002) return null;
    const move = p1 && toAt != null ? E('ioCubic')(clamp((t - toAt) / Math.max(0.2, dur))) : 0,
      big = Math.hypot(W, H),
      // it sweeps in: from the upper left of the frame onto its mark, closing down as it lands
      sx = lerp(p0.x - W * 0.28, p0.x, E('outCubic')(inn)),
      sy = lerp(p0.y - H * 0.12, p0.y, E('outCubic')(inn)),
      r1 = p1 ? (num(o.radius) ? o.radius : Math.max(220, Math.max(p1.w, p1.h) * 0.72)) : r0;
    return { a, x: lerp(sx, p1 ? p1.x : sx, move), y: lerp(sy, p1 ? p1.y : sy, move), r: lerp(lerp(big * 0.7, r0, E('outCubic')(inn)), r1, move) };
  }
  function paintSpot(ctx, S, o) {
    const at = o.at == null ? 0.4 : S.at(o.at),
      toAt = o.to != null ? (o.toAt != null ? S.at(o.toAt) : at + (num(o.dur) ? o.dur : 0.6) + 1.1) : null;
    if (S.t < at) return;
    const mid = { x: S.stage.x + S.stage.w / 2, y: S.stage.y + S.stage.h / 2, w: 300, h: 300 },
      p0 = targetOf(S, o.on == null ? 'figure' : o.on, mid) || mid,
      p1 = o.to != null ? targetOf(S, o.to, null) : null,
      st = spotAt(o, S.t, at, toAt, p0, p1, S.W, S.H);
    if (!st) return;
    const dim = num(o.dim) ? clamp(o.dim) : 0.62,
      soft = num(o.soft) ? clamp(o.soft, 0.05, 1) : 0.45,
      g = ctx.createRadialGradient(st.x, st.y, st.r * (1 - soft), st.x, st.y, st.r * (1 + soft * 0.9));
    g.addColorStop(0, 'rgba(6,8,20,0)');
    g.addColorStop(1, `rgba(6,8,20,${dim * st.a})`);
    ctx.save();
    ctx.fillStyle = g;
    ctx.fillRect(-S.W * 0.5, -S.H * 0.5, S.W * 2, S.H * 2);
    if (o.color !== false) {
      // the pool of light itself: a faint warm lift inside the circle
      const col = R.hex(R.blocks.color(S, o.color == null ? 'white' : o.color)),
        l = ctx.createRadialGradient(st.x, st.y, 0, st.x, st.y, st.r);
      l.addColorStop(0, R.rgba(col, 0.16 * st.a));
      l.addColorStop(1, R.rgba(col, 0));
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = l;
      ctx.fillRect(st.x - st.r, st.y - st.r, st.r * 2, st.r * 2);
    }
    ctx.restore();
  }

  let VIDEO = null;
  const def = R.extend({
    id: 'accents',
    order: 53,
    about:
      "four small premium building blocks — a `ribbon` block (a glowing path that draws itself between two marks, a light running along it), a `mosaic` block (a picture revealed tile by tile), `mesh: 'auto' | { colors, speed, opacity }` on a scene or the video (an animated gradient mesh behind the scene, closed under //@loop on) and a scene's `spotlight: '@word' | { at, on, to, radius, dim }` (the frame dims and a pool of light sweeps onto a mark)",
    keys: { scene: ['mesh', 'spotlight'], video: ['mesh'] },
    boot(env) {
      VIDEO = (env && env.video) || R._video || null;
    },
    under(ctx, S) {
      const m = meshOf(S, VIDEO || R._video);
      if (m && !R.qa.marking) paintMesh(ctx, S, m, VIDEO || R._video);
    },
    over(ctx, S) {
      if (R.qa.marking) return;
      for (const o of spotsOf(S.def && S.def.spotlight)) paintSpot(ctx, S, o);
      void VIDEO;
    },
    validate(video) {
      const problems = [],
        mesh = (m, where) => {
          if (m === 'auto' || m === true || m === false) return;
          if (!plain(m)) return problems.push(`${where}: mesh is 'auto' or { colors, speed, opacity, points, seed, from, to } — got ${quote(m)}`);
          for (const k of Object.keys(m)) if (!MESH_KEYS.includes(k)) problems.push(`${where}: mesh has no key ${quote(k)} (it takes ${MESH_KEYS.join(', ')})`);
          if (m.colors != null && !(Array.isArray(m.colors) && m.colors.length >= 2 && m.colors.length <= 6)) problems.push(`${where}: mesh.colors lists 2–6 palette roles or colours — got ${quote(m.colors)}`);
          if (m.speed != null && !(num(m.speed) && m.speed >= 0 && m.speed <= 4)) problems.push(`${where}: mesh.speed is 0…4 (1: a cycle in 24 s) — got ${quote(m.speed)}`);
          if (m.opacity != null && !(num(m.opacity) && m.opacity >= 0 && m.opacity <= 1)) problems.push(`${where}: mesh.opacity is 0…1 — got ${quote(m.opacity)}`);
          if (m.points != null && !(Number.isInteger(m.points) && m.points >= 3 && m.points <= 9)) problems.push(`${where}: mesh.points is a whole number 3–9 — got ${quote(m.points)}`);
        };
      if (video.mesh != null) {
        mesh(video.mesh, 'video');
        if (plain(video.mesh) && (video.mesh.from != null || video.mesh.to != null)) problems.push('video: mesh.from / mesh.to are scene-local times — put the mesh on that scene');
      }
      (video.scenes || []).forEach((sc, i) => {
        if (!plain(sc)) return;
        const where = `scene ${i + 1}`;
        if (sc.mesh != null) mesh(sc.mesh, where);
        for (const o of spotsOf(sc.spotlight)) {
          if (!plain(o)) continue;
          for (const k of Object.keys(o)) if (!SPOT_KEYS.includes(k)) problems.push(`${where}: spotlight has no key ${quote(k)} (it takes ${SPOT_KEYS.join(', ')})`);
          for (const k of ['on', 'to']) if (o[k] != null && !isTarget(o[k])) problems.push(`${where}: spotlight.${k} is a point [x, y], 'figure', a label's words or { block: n } — got ${quote(o[k])}`);
          if (o.at != null && !num(o.at) && typeof o.at !== 'string') problems.push(`${where}: spotlight.at is seconds or a word anchor — got ${quote(o.at)}`);
          if (o.dim != null && !(num(o.dim) && o.dim >= 0 && o.dim <= 1)) problems.push(`${where}: spotlight.dim is 0…1 — got ${quote(o.dim)}`);
          if (o.radius != null && !(num(o.radius) && o.radius >= 60 && o.radius <= 1200)) problems.push(`${where}: spotlight.radius is px, 60–1200 — got ${quote(o.radius)}`);
          if (o.dur != null && !(num(o.dur) && o.dur >= 0.1 && o.dur <= 4)) problems.push(`${where}: spotlight.dur is seconds, 0.1–4 — got ${quote(o.dur)}`);
          if (o.hold != null && o.hold !== 'end' && !(num(o.hold) && o.hold >= 0)) problems.push(`${where}: spotlight.hold is seconds, or 'end' (it stays to the cut) — got ${quote(o.hold)}`);
        }
      });
      return problems;
    },
    catalog: [
      {
        title: "Gradient mesh (`mesh: 'auto'` or `{ … }` on a scene, or next to `scenes` for every scene; a scene's `mesh: false` turns the video's off there)",
        columns: ['key', 'default', 'what it does'],
        rows: [
          ['colors', "[0, 3, 'accent', 4]", 'two to six palette roles or colours: the first is the ground, the others drift over it as soft fields'],
          ['speed', '0.5', '0…4: how fast the fields drift (1: a cycle in 24 s; 0: still). Under //@loop on a whole number of cycles fits the video'],
          ['opacity', '0.92', "0…1 over the style's own background (the style's ground, its tiles and scenery, shows through what is left)"],
          ['points', '5', 'how many colour fields, 3–9'],
          ['seed', '0', 'another layout of the fields'],
          ['from · to', 'the whole scene', "a scene's mesh only: when it fades in and out (seconds or word anchors)"],
        ],
      },
      {
        title: "Spotlight (`spotlight: '@word'` or `{ … }` on a scene; a list for several)",
        columns: ['key', 'default', 'what it does'],
        rows: [
          ['at', '0.4 s', 'when the frame starts to dim and the light sweeps in (seconds or a word anchor)'],
          ['on', "'figure'", "what it lands on: 'figure', a label's words, { block: n } or [x, y]"],
          ['to · toAt', '— · 1.1 s after it lands', 'a second mark the light moves on to, and when'],
          ['radius', "the mark's size × 0.72, at least 220", 'px of the pool of light'],
          ['dim', '0.62', '0…1: how dark the rest of the frame gets'],
          ['dur · hold', '0.6 · 2.2', "seconds it takes to come and to go · seconds it stays ('end': to the cut)"],
          ['color · soft', "'white' · 0.45", 'the tint of the light inside the pool (false: none) · how soft its edge is, 0.05…1'],
        ],
      },
    ],
  });
  def.pathOf = pathOf;
  def.along = along;
  def.ribbonPoints = ribbonPoints;
  def.tileDelay = tileDelay;
  def.tileK = tileK;
  def.meshPoints = meshPoints;
  def.spotAt = spotAt;
  R.accents = def;
})(typeof window !== 'undefined' ? window : globalThis);
