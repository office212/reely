/*!
 * styles/isometric.js — a clean isometric diorama
 * ─────────────────────────────────────────────────────────────────────────────
 * The world is built on a 30° grid: every shape a scene draws is an extruded
 * slab — its face in the colour, the top of its depth lit, the side in shade
 * (three tones) — and lays a long soft shadow down and to the right. The scene
 * stands ON a tiled ground that differs per scene and mood (a meadow in
 * terraces, water around a quay, city blocks, a laboratory floor — seeded, with
 * scenery on the tiles the scene's layout leaves free). The library's objects
 * are little models on that ground (a house, a tree, a mountain, a drop, an ice
 * cube, a phone, a bulb, a globe; the sun and a cloud float over their shadow),
 * the rest stand on a plot of tiles; graph bars are columns, flow steps tiles
 * joined by stepping stones, a timeline a road. Under a camera the sky, the
 * ground and the near scenery move at their own depths. A tilt-shift haze at
 * the top and the foot of the frame makes it a miniature. Titles are extruded
 * type. Character: Cubo, a block robot.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, rgba, pts, shapes, grad } = R,
    K = R.kit;

  const P = K.palette({
    paper: '#f4f1ea',
    ink: '#1d2340',
    accent: '#ff6b4a',
    colors: ['#ff6b4a', '#3d7bfd', '#ffc53d', '#2ec4a6', '#7a5af8', '#ff8fb1'],
    moods: {
      day: ['#c7e3ff', '#eef6ff'],
      warm: ['#ffd3ad', '#fff0e0'],
      cool: ['#bff0e6', '#eefcf8'],
      night: ['#151a45', '#2a2f72'],
      soft: ['#ffd9e8', '#fff4f8'],
      vivid: ['#ffc94a', '#ffe7a8'],
    },
  });
  const ISO = { x: Math.cos(PI / 6), y: Math.sin(PI / 6) }, // the grid's axes leave a point at ±30°
    cur = { M: null, dark: false, lifted: 0 };
  /** WCAG contrast of two colours. */
  const ratio = (a, b) => {
    const L = c => {
      const v = R.parseColor(c).slice(0, 3).map(x => ((x /= 255) <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
      return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    };
    const x = L(a),
      y = L(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const ACC = new Map();
  /** The accent, deepened on a ground it would not read on (3 : 1 against both ends of the mood's sky). */
  function accentOn(M) {
    if (!M || M.dark) return P.accent;
    const key = P.accent + M.top + M.bottom,
      floor = K.mx(M.hue, '#ffffff', 0.35); // labels stand on the ground now: the accent must read there too
    let c = ACC.get(key);
    if (c) return c;
    c = P.accent;
    for (let k = 0.1; k <= 1.001 && Math.min(ratio(c, M.top), ratio(c, M.bottom), ratio(c, floor)) < 3.2; k += 0.1) c = K.mx(P.accent, '#7a1606', k);
    ACC.set(key, c);
    return c;
  }
  const PAL = Object.assign({}, P);
  Object.defineProperty(PAL, 'accent', { enumerable: true, get: () => accentOn(cur.M) });
  const light = c => K.mx(c, '#ffffff', 0.32),
    dark = c => K.mx(c, P.ink, 0.3);

  // ── extrusion ────────────────────────────────────────────────────────────
  /** Signed area ×2 of a polygon (screen coordinates: > 0 runs clockwise). */
  function area(Q) {
    let a = 0;
    for (let i = 0, n = Q.length; i < n; i++) {
      const p = Q[i],
        q = Q[(i + 1) % n];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a;
  }
  /** Add a closed sub-path, always wound the same way (so one nonzero fill is the union, never a hole). */
  function addPoly(ctx, Q, dx, dy) {
    const n = Q.length,
      rev = area(Q) < 0;
    for (let j = 0; j < n; j++) {
      const p = Q[rev ? n - 1 - j : j];
      if (j) ctx.lineTo(p[0] + dx, p[1] + dy);
      else ctx.moveTo(p[0] + dx, p[1] + dy);
    }
    ctx.closePath();
  }
  function addQuad(ctx, a, b, ex, ey) {
    addPoly(ctx, [a, b, [b[0] + ex, b[1] + ey], [a[0] + ex, a[1] + ey]], 0, 0);
  }
  /**
   * The sides of polygon Q swept by (ex, ey): the edges that face the sweep, bucketed by where their normal points —
   * up (the lit top) and the rest (the side in shade). Returns [tops, sides] as lists of [a, b].
   */
  function sides(Q, ex, ey) {
    const sgn = area(Q) > 0 ? 1 : -1,
      tops = [],
      rest = [];
    for (let i = 0, n = Q.length; i < n; i++) {
      const a = Q[i],
        b = Q[(i + 1) % n],
        dx = b[0] - a[0],
        dy = b[1] - a[1];
      // outward normal of a clockwise (screen) polygon is (dy, −dx)
      const nx = dy * sgn,
        ny = -dx * sgn;
      if (nx * ex + ny * ey <= 0) continue;
      (ny < -Math.abs(nx) * 0.45 ? tops : rest).push([a, b]);
    }
    return [tops, rest];
  }
  const depthOf = (Q, o) => {
    if (o.char) return 16;
    const b = K.box(Q);
    return clamp(b.r * 0.2, 5, 30);
  };
  /** The long soft shadow: the shape swept down and to the right, fading with distance. */
  function longShadow(ctx, Q, b, d) {
    const L = d * 4.2,
      sx = ISO.x * L,
      sy = ISO.y * L;
    ctx.beginPath();
    addPoly(ctx, Q, 0, 0);
    addPoly(ctx, Q, sx, sy);
    for (const [a, c] of sides(Q, sx, sy).flat()) addQuad(ctx, a, c, sx, sy);
    ctx.fillStyle = grad.linear(ctx, b.cx, b.cy, b.cx + sx + b.r * 0.6, b.cy + sy + b.r * 0.4, [rgba(P.ink, cur.dark ? 0.32 : 0.16), rgba(P.ink, 0)]);
    ctx.fill();
  }
  function slab(ctx, Q, c, d, o) {
    const ex = ISO.x * d,
      ey = -ISO.y * d,
      [tops, rest] = sides(Q, ex, ey);
    if (rest.length) {
      ctx.beginPath();
      for (const [a, b] of rest) addQuad(ctx, a, b, ex, ey);
      ctx.fillStyle = dark(c);
      ctx.fill();
    }
    if (tops.length) {
      ctx.beginPath();
      for (const [a, b] of tops) addQuad(ctx, a, b, ex, ey);
      ctx.fillStyle = light(c);
      ctx.fill();
    }
    K.path(ctx, Q, o);
    ctx.fillStyle = c;
    ctx.fill();
  }

  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        if (o.as === 'bar' && o.bar) {
          // a graph's bar is a column on the tiles
          const [x, base, w, h] = o.bar,
            e = (w * 0.6) / CX;
          cast(ctx, x, base, e, Math.min(90, h * 0.5));
          return bx(ctx, x, base, e, e, Math.max(4, h - 8), c);
        }
        const d = depthOf(Q, o);
        if (!o.char && o.shadow !== false && !cur.lifted) longShadow(ctx, Q, K.box(Q), d);
        slab(ctx, Q, c, d, o);
      },
      stroke(ctx, D, o, c, w) {
        if (o.as === 'head') return; // the stepping stones need no arrow head
        if (o.as === 'path') {
          // a flow's connector: stepping stones from one tile to the next
          let run = 0;
          const tile = cur.dark ? K.mx(cur.M.hue, '#ffffff', 0.3) : '#ffffff';
          for (let i = 1; i < D.length; i++) {
            const seg = Math.hypot(D[i][0] - D[i - 1][0], D[i][1] - D[i - 1][1]);
            for (; run <= seg; run += 26) {
              const k = seg ? run / seg : 0;
              bx(ctx, D[i - 1][0] + (D[i][0] - D[i - 1][0]) * k, D[i - 1][1] + (D[i][1] - D[i - 1][1]) * k, 17, 17, 5, tile);
            }
            run -= seg;
          }
          return;
        }
        if (o.as === 'road') {
          // a timeline's line: a road with a kerb and a dashed centre line
          const road = cur.dark ? K.mx(cur.M.hue, '#ffffff', 0.25) : K.mx(P.ink, cur.M ? cur.M.hue : '#ffffff', 0.25);
          ctx.lineCap = 'butt';
          ctx.save();
          ctx.translate(5, 5);
          K.line(ctx, D);
          ctx.strokeStyle = rgba(P.ink, 0.22);
          ctx.lineWidth = 34;
          ctx.stroke();
          ctx.restore();
          K.line(ctx, D);
          ctx.strokeStyle = cur.dark ? K.mx(road, '#ffffff', 0.35) : '#ffffff';
          ctx.lineWidth = 36;
          ctx.stroke();
          ctx.strokeStyle = road;
          ctx.lineWidth = 26;
          ctx.stroke();
          ctx.setLineDash([16, 14]);
          ctx.strokeStyle = cur.dark ? P.ink : '#ffffff';
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.setLineDash([]);
          return;
        }
        if (o.pencil) {
          K.line(ctx, D);
          ctx.strokeStyle = c;
          ctx.lineWidth = w;
          return ctx.stroke();
        }
        const d = clamp(w * 0.55, 3, 12),
          ex = ISO.x * d,
          ey = -ISO.y * d;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = w;
        ctx.strokeStyle = dark(c);
        for (const k of [1, 0.5]) {
          ctx.save();
          ctx.translate(ex * k, ey * k);
          K.line(ctx, D);
          ctx.stroke();
          ctx.restore();
        }
        K.line(ctx, D);
        ctx.strokeStyle = c;
        ctx.stroke();
      },
      dot(ctx, x, y, r, o, c) {
        if (o.as === 'node' || o.as === 'stop') {
          // a flow's step, a timeline's stop: a tile of the grid, its top where the disc would be
          const e = (r * (o.as === 'stop' ? 1.5 : 1.12)) / CX,
            h = Math.max(6, r * 0.3);
          cast(ctx, x, y + h, e, r * 0.7);
          return bx(ctx, x, y + h, e, e, h, c);
        }
        const d = clamp(r * 0.34, 2, 20),
          ex = ISO.x * d,
          ey = -ISO.y * d,
          px = ISO.y * r, // the tangent points across the sweep
          py = ISO.x * r;
        if (!o.char && o.shadow !== false && r > 10) {
          const L = d * 4.2;
          ctx.beginPath();
          addPoly(ctx, [[x + px, y + py], [x - px, y - py], [x - px + ISO.x * L, y - py + ISO.y * L], [x + px + ISO.x * L, y + py + ISO.y * L]], 0, 0);
          ctx.moveTo(x + ISO.x * L + r, y + ISO.y * L);
          ctx.arc(x + ISO.x * L, y + ISO.y * L, r, 0, TAU);
          ctx.fillStyle = grad.linear(ctx, x, y, x + ISO.x * (L + r), y + ISO.y * (L + r), [rgba(P.ink, cur.dark ? 0.3 : 0.15), rgba(P.ink, 0)]);
          ctx.fill();
        }
        ctx.fillStyle = dark(c);
        ctx.beginPath();
        ctx.moveTo(x + px, y + py);
        ctx.lineTo(x - px, y - py);
        ctx.lineTo(x - px + ex, y - py + ey);
        ctx.lineTo(x + px + ex, y + py + ey);
        ctx.closePath();
        ctx.moveTo(x + ex + r, y + ey);
        ctx.arc(x + ex, y + ey, r, 0, TAU);
        ctx.fill();
        ctx.fillStyle = light(c); // the lit rim of the puck
        shapes.circle(ctx, x + ex * 0.5, y + ey * 0.5, r);
        ctx.fill();
        ctx.fillStyle = c;
        shapes.circle(ctx, x, y, r);
        ctx.fill();
      },
    },
    { fill: () => P.colors[1], line: () => (cur.dark ? '#ffffff' : P.ink), grow: R.ease.outBack },
  );

  // ── solids on the grid ───────────────────────────────────────────────────
  // Screen maths of the 30° grid: a point (a, b) of the ground lands at [(a − b)·cos 30°, (a + b)·sin 30°] from its
  // origin, and height lifts it straight up. The light comes from the upper left: tops are lit, the faces toward the
  // lower left keep the colour, the faces toward the lower right are in shade.
  const CX = ISO.x,
    SY = ISO.y,
    mid = c => K.mx(c, P.ink, 0.12),
    gp = (x, y, a, b, z) => [x + (a - b) * CX, y + (a + b) * SY - (z || 0)];
  function poly(c, Q, col) {
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(Q[0][0], Q[0][1]);
    for (let i = 1; i < Q.length; i++) c.lineTo(Q[i][0], Q[i][1]);
    c.closePath();
    c.fill();
  }
  /** A box A × B on the ground about (x, y), from height z up to z + h. */
  function bx(c, x, y, A, B, h, col, z) {
    const a = A / 2,
      b = B / 2;
    z = z || 0;
    poly(c, [gp(x, y, a, b, z), gp(x, y, a, -b, z), gp(x, y, a, -b, z + h), gp(x, y, a, b, z + h)], dark(col));
    poly(c, [gp(x, y, a, b, z), gp(x, y, -a, b, z), gp(x, y, -a, b, z + h), gp(x, y, a, b, z + h)], mid(col));
    poly(c, [gp(x, y, a, b, z + h), gp(x, y, a, -b, z + h), gp(x, y, -a, -b, z + h), gp(x, y, -a, b, z + h)], light(col));
  }
  /** A gable roof over A × B, the ridge along a: eaves at z, the ridge `rise` above. */
  function gable(c, x, y, A, B, z, rise, col, wall) {
    const a = A / 2,
      b = B / 2,
      r1 = gp(x, y, -a, 0, z + rise),
      r2 = gp(x, y, a, 0, z + rise);
    poly(c, [gp(x, y, -a, -b, z), gp(x, y, a, -b, z), r2, r1], light(col));
    poly(c, [gp(x, y, a, b, z), gp(x, y, a, -b, z), r2], dark(wall));
    poly(c, [gp(x, y, -a, b, z), gp(x, y, a, b, z), r2, r1], col);
  }
  /** A four-sided pyramid on a square of edge A. */
  function pyr(c, x, y, A, h, col, z) {
    const a = A / 2,
      top = gp(x, y, 0, 0, (z || 0) + h);
    poly(c, [gp(x, y, -a, a, z), gp(x, y, a, a, z), top], col);
    poly(c, [gp(x, y, a, a, z), gp(x, y, a, -a, z), top], dark(col));
  }
  /** An upright cylinder of radius r on (x, y). */
  function cyl(c, x, y, r, h, col, z) {
    const ry = r * 0.577;
    y -= z || 0;
    c.fillStyle = mid(col);
    c.beginPath();
    c.ellipse(x, y, r, ry, 0, 0, PI);
    c.lineTo(x - r, y - h);
    c.lineTo(x + r, y - h);
    c.closePath();
    c.fill();
    c.fillStyle = dark(col); // the half turned from the light
    c.beginPath();
    c.ellipse(x, y, r, ry, 0, 0, PI * 0.56);
    c.lineTo(x - r * 0.19, y - h);
    c.lineTo(x + r, y - h);
    c.closePath();
    c.fill();
    c.fillStyle = light(col);
    c.beginPath();
    c.ellipse(x, y - h, r, ry, 0, 0, TAU);
    c.fill();
  }
  /** A cone of radius r on (x, y). */
  function cone(c, x, y, r, h, col, z) {
    const ry = r * 0.577;
    y -= z || 0;
    c.fillStyle = col;
    c.beginPath();
    c.ellipse(x, y, r, ry, 0, 0, PI);
    c.lineTo(x, y - h);
    c.closePath();
    c.fill();
    c.fillStyle = dark(col);
    c.beginPath();
    c.ellipse(x, y, r, ry, 0, 0, PI * 0.56);
    c.lineTo(x, y - h);
    c.lineTo(x + r, y);
    c.closePath();
    c.fill();
  }
  /** A ball about (x, y) in three tones: the colour, a shade toward the lower right, a light toward the upper left. */
  function ball(c, x, y, r, col) {
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
    shade(c, x, y, r, dark(col));
    c.fillStyle = light(col);
    c.beginPath();
    c.ellipse(x - r * 0.36, y - r * 0.4, r * 0.34, r * 0.22, -PI / 4, 0, TAU);
    c.fill();
  }
  /** The crescent of a ball that is turned from the light. */
  function shade(c, x, y, r, col) {
    c.save();
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.clip();
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, r * 1.2, 0, TAU);
    c.arc(x - r * 0.3, y - r * 0.3, r * 1.04, 0, TAU, true);
    c.fill('evenodd');
    c.restore();
  }
  /** A flat rhombus of the ground: a ∈ [a0, a1], b ∈ [b0, b1]. */
  const flat = (c, x, y, a0, a1, b0, b1, col, z) => poly(c, [gp(x, y, a0, b1, z), gp(x, y, a1, b1, z), gp(x, y, a1, b0, z), gp(x, y, a0, b0, z)], col);
  /** What a solid standing on (x, y) casts on the tiles: its footprint drawn out along the grid, away from the light. */
  function cast(c, x, y, A, len, alpha) {
    const a = A / 2,
      p0 = gp(x, y, -a, 0),
      p1 = gp(x, y, a + len, 0);
    c.fillStyle = grad.linear(c, p0[0], p0[1], p1[0], p1[1], [rgba(P.ink, alpha == null ? (cur.dark ? 0.4 : 0.2) : alpha), rgba(P.ink, 0)]);
    c.beginPath();
    const Q = [gp(x, y, -a, a), gp(x, y, a + len, a), gp(x, y, a + len, -a), gp(x, y, -a, -a)];
    c.moveTo(Q[0][0], Q[0][1]);
    for (let i = 1; i < 4; i++) c.lineTo(Q[i][0], Q[i][1]);
    c.closePath();
    c.fill();
  }
  /** The soft shadow of something that floats above (x, y). */
  function blob(c, x, y, r, alpha) {
    c.fillStyle = rgba(P.ink, alpha);
    c.beginPath();
    c.ellipse(x, y, r, r * 0.577, 0, 0, TAU);
    c.fill();
    c.fillStyle = rgba(P.ink, alpha * 0.8);
    c.beginPath();
    c.ellipse(x, y, r * 0.62, r * 0.36, 0, 0, TAU);
    c.fill();
  }
  /** The plot a hero stands on: n × n raised tiles that arrive one after another (k 0…1), back to front. */
  function plot(c, x, y, A, k, col) {
    const n = 3,
      e = A / n;
    for (let s = 0; s <= 2 * (n - 1); s++)
      for (let i = 0; i < n; i++) {
        const j = s - i;
        if (j < 0 || j >= n) continue;
        const g = clamp(k * 2.6 - s * 0.32);
        if (g <= 0) continue;
        const q = g < 1 ? R.ease.outBack(g) : 1,
          [tx, ty] = gp(x, y, (i - 1) * e, (j - 1) * e);
        bx(c, tx, ty + (1 - q) * 26, e * 0.94 * q, e * 0.94 * q, 10, (i + j) & 1 ? col : K.mx(col, '#ffffff', 0.18));
      }
  }

  // ── the library, built on the grid ───────────────────────────────────────
  // Each model is drawn about its ground point (0, 0) in units of the object's size s; `y0` is where that ground point
  // sits under the object's centre (× s), `pad` the edge of the plot it stands on (0: straight on the tiles), `air` that
  // it floats. col(role) is the object's own colour for a role ('a', 'b', 'white' …), as the flat drawing would take it.
  const landPath = new Map();
  const MODELS = {
    house: {
      y0: 0.17,
      pad: 0.56,
      draw(c, s, col) {
        const A = 0.4 * s,
          wall = col('a'),
          roof = col('b'),
          h = 0.27 * s;
        cast(c, 0, 0, A, 0.3 * s);
        bx(c, 0, 0, A, A, h, wall);
        // the door in the wall that faces the lower left, a window in the other
        poly(c, [gp(0, 0, -0.05 * s, A / 2), gp(0, 0, 0.05 * s, A / 2), gp(0, 0, 0.05 * s, A / 2, 0.17 * s), gp(0, 0, -0.05 * s, A / 2, 0.17 * s)], col('c'));
        poly(c, [gp(0, 0, A / 2, -0.07 * s, 0.1 * s), gp(0, 0, A / 2, 0.05 * s, 0.1 * s), gp(0, 0, A / 2, 0.05 * s, 0.2 * s), gp(0, 0, A / 2, -0.07 * s, 0.2 * s)], K.mx(P.colors[1], '#ffffff', 0.6));
        gable(c, 0, 0, A * 1.16, A * 1.16, h, 0.2 * s, roof, wall);
      },
    },
    tree: {
      y0: 0.33,
      pad: 0.44,
      draw(c, s, col) {
        const leaf = col('a'),
          wood = col('b');
        cast(c, 0, 0, 0.2 * s, 0.26 * s);
        cyl(c, 0, 0, 0.045 * s, 0.2 * s, wood);
        ball(c, 0.1 * s, -0.33 * s, 0.15 * s, K.mx(leaf, P.ink, 0.08));
        ball(c, -0.09 * s, -0.36 * s, 0.17 * s, leaf);
        ball(c, 0.01 * s, -0.47 * s, 0.19 * s, leaf);
      },
    },
    mountain: {
      y0: 0.19,
      pad: 0,
      draw(c, s, col) {
        const rock = col('a'),
          snow = col('white'),
          A = 0.56 * s,
          h = 0.58 * s;
        cast(c, 0, 0, A, 0.3 * s);
        pyr(c, 0, 0, A, h, rock);
        // the snow cap: the top third of both faces, its lower edge a zigzag
        const top = gp(0, 0, 0, 0, h),
          L = gp(0, 0, -A / 2, A / 2),
          F = gp(0, 0, A / 2, A / 2),
          Rr = gp(0, 0, A / 2, -A / 2),
          at = (p, k) => [top[0] + (p[0] - top[0]) * k, top[1] + (p[1] - top[1]) * k],
          m1 = at([(L[0] + F[0]) / 2, (L[1] + F[1]) / 2], 0.24),
          m2 = at([(F[0] + Rr[0]) / 2, (F[1] + Rr[1]) / 2], 0.25);
        poly(c, [top, at(L, 0.36), m1, at(F, 0.4)], snow);
        poly(c, [top, at(F, 0.4), m2, at(Rr, 0.36)], K.mx(snow, P.ink, 0.16));
        // two foothills in front
        const [hx, hy] = gp(0, 0, -0.06 * s, 0.2 * s);
        pyr(c, hx, hy, 0.3 * s, 0.26 * s, K.mx(rock, '#ffffff', 0.12));
        const [ix, iy] = gp(0, 0, 0.21 * s, 0.03 * s);
        pyr(c, ix, iy, 0.2 * s, 0.17 * s, K.mx(rock, P.ink, 0.06));
      },
    },
    drop: {
      y0: 0.36,
      pad: 0.46,
      draw(c, s, col, t) {
        const w = col('a'),
          r = 0.2 * s,
          cy = -0.27 * s,
          tip = -0.74 * s;
        // a puddle on the tiles with a ring that widens
        const ph = (t * 0.5) % 1;
        c.fillStyle = rgba(K.mx(w, '#ffffff', 0.45), 0.85);
        c.beginPath();
        c.ellipse(0, 0, 0.21 * s, 0.12 * s, 0, 0, TAU);
        c.fill();
        c.strokeStyle = rgba('#ffffff', 0.7 * (1 - ph));
        c.lineWidth = Math.max(2, s * 0.008);
        c.beginPath();
        c.ellipse(0, 0, 0.21 * s * (0.3 + 0.7 * ph), 0.12 * s * (0.3 + 0.7 * ph), 0, 0, TAU);
        c.stroke();
        blob(c, 0.03 * s, 0.01 * s, 0.13 * s, 0.16);
        const tear = () => {
          c.beginPath();
          c.moveTo(0, tip);
          c.bezierCurveTo(0.05 * s, tip + 0.2 * s, r, cy - r * 0.9, r, cy);
          c.arc(0, cy, r, 0, PI);
          c.bezierCurveTo(-r, cy - r * 0.9, -0.05 * s, tip + 0.2 * s, 0, tip);
          c.closePath();
        };
        tear();
        c.fillStyle = w;
        c.fill();
        c.save();
        tear();
        c.clip();
        c.fillStyle = dark(w);
        c.beginPath();
        c.ellipse(r * 0.75, cy + r * 0.3, r * 0.8, r * 1.6, 0.3, 0, TAU);
        c.fill();
        c.fillStyle = light(w);
        c.beginPath();
        c.ellipse(-r * 0.5, cy - r * 0.2, r * 0.22, r * 0.5, 0.25, 0, TAU);
        c.fill();
        c.restore();
      },
    },
    ice: {
      y0: 0.23,
      pad: 0.6,
      draw(c, s, col) {
        const A = 0.42 * s,
          w = col('a');
        cast(c, 0, 0, A, 0.24 * s, cur.dark ? 0.3 : 0.14);
        c.save();
        c.globalAlpha *= 0.93;
        bx(c, 0, 0, A, A, A, w);
        c.restore();
        // the light caught inside: the far edges seen through the block, a glint on the top
        c.strokeStyle = rgba('#ffffff', 0.55);
        c.lineWidth = Math.max(2, s * 0.008);
        c.beginPath();
        const f0 = gp(0, 0, A / 2, A / 2),
          f1 = gp(0, 0, A / 2, A / 2, A);
        c.moveTo(f0[0], f0[1] - 4);
        c.lineTo(f1[0], f1[1]);
        const l1 = gp(0, 0, -A / 2, A / 2, A),
          r1 = gp(0, 0, A / 2, -A / 2, A);
        c.moveTo(l1[0], l1[1]);
        c.lineTo(f1[0], f1[1]);
        c.lineTo(r1[0], r1[1]);
        c.stroke();
        flat(c, 0, 0, -A * 0.34, -A * 0.08, -A * 0.34, A * 0.2, rgba('#ffffff', 0.5), A);
        poly(c, [gp(0, 0, -A * 0.3, A / 2, A * 0.55), gp(0, 0, -A * 0.12, A / 2, A * 0.55), gp(0, 0, -A * 0.12, A / 2, A * 0.86), gp(0, 0, -A * 0.3, A / 2, A * 0.86)], rgba('#ffffff', 0.35));
      },
    },
    phone: {
      y0: 0.34,
      pad: 0.5,
      draw(c, s, col) {
        const A = 0.36 * s,
          B = 0.06 * s,
          h = 0.64 * s,
          body = col('a'),
          scr = col('b'),
          f = (a0, a1, z0, z1, color) => poly(c, [gp(0, 0, a0, B / 2, z0), gp(0, 0, a1, B / 2, z0), gp(0, 0, a1, B / 2, z1), gp(0, 0, a0, B / 2, z1)], color);
        cast(c, 0, 0, B * 2.4, 0.34 * s);
        bx(c, 0, 0, A, B, h, body);
        f(-A * 0.42, A * 0.42, h * 0.1, h * 0.93, scr);
        f(-A * 0.42, A * 0.42, h * 0.62, h * 0.93, K.mx(scr, '#ffffff', 0.4)); // a card on the screen
        f(-A * 0.3, A * 0.1, h * 0.44, h * 0.5, K.mx(scr, P.ink, 0.3));
        f(-A * 0.3, A * 0.24, h * 0.32, h * 0.38, K.mx(scr, P.ink, 0.3));
        f(-A * 0.1, A * 0.1, h * 0.035, h * 0.055, '#ffffff');
      },
    },
    bulb: {
      y0: 0.37,
      pad: 0.46,
      draw(c, s, col, t) {
        const glass = col('a'),
          r = 0.25 * s,
          cy = -0.41 * s,
          g = 0.85 + 0.15 * Math.sin(t * 2.1);
        c.fillStyle = grad.radial(c, 0, cy, r * 0.6, r * 2.1, [rgba(glass, 0.42 * g), rgba(glass, 0)]);
        c.fillRect(-r * 2.2, cy - r * 2.2, r * 4.4, r * 4.4);
        c.fillStyle = grad.radial(c, 0, 0, 0, 0.3 * s, [rgba(glass, 0.5 * g), rgba(glass, 0)]); // its light pooled on the tiles
        c.save();
        c.scale(1, 0.577);
        c.fillRect(-0.3 * s, -0.3 * s, 0.6 * s, 0.6 * s);
        c.restore();
        cyl(c, 0, 0, 0.1 * s, 0.07 * s, col('b'));
        cyl(c, 0, 0, 0.085 * s, 0.07 * s, K.mx(col('b'), P.ink, 0.15), 0.07 * s);
        poly(c, [[-0.085 * s, -0.14 * s], [0.085 * s, -0.14 * s], [0.15 * s, cy + r * 0.72], [-0.15 * s, cy + r * 0.72]], K.mx(glass, P.ink, 0.12));
        ball(c, 0, cy, r, glass);
        c.strokeStyle = rgba('#ffffff', 0.85);
        c.lineWidth = Math.max(3, s * 0.014);
        c.lineJoin = c.lineCap = 'round';
        c.beginPath();
        c.moveTo(-r * 0.3, cy + r * 0.55);
        c.lineTo(-r * 0.18, cy - r * 0.05);
        c.lineTo(0, cy + r * 0.3);
        c.lineTo(r * 0.18, cy - r * 0.05);
        c.lineTo(r * 0.3, cy + r * 0.55);
        c.stroke();
      },
    },
    globe: {
      y0: 0.39,
      pad: 0.46,
      draw(c, s, col) {
        const r = 0.29 * s,
          cy = -0.4 * s,
          sea = col('a');
        blob(c, 0.05 * s, 0.015 * s, 0.17 * s, cur.dark ? 0.3 : 0.16);
        cyl(c, 0, 0, 0.13 * s, 0.035 * s, P.ink);
        cyl(c, 0, 0, 0.03 * s, 0.09 * s, P.ink, 0.03 * s);
        c.fillStyle = sea;
        c.beginPath();
        c.arc(0, cy, r, 0, TAU);
        c.fill();
        c.save();
        c.clip();
        // the land of the library's globe, on the ball
        let land = landPath.get('globe');
        if (!land) landPath.set('globe', (land = R.objects.parts('globe').slice(1)));
        const k = r / 42;
        c.fillStyle = col('b');
        for (const p of land)
          for (const sub of p.subs || []) {
            c.beginPath();
            sub.pts.forEach((q, i) => (i ? c.lineTo((q[0] - 50) * k, cy + (q[1] - 50) * k) : c.moveTo((q[0] - 50) * k, cy + (q[1] - 50) * k)));
            c.closePath();
            c.fill();
          }
        c.fillStyle = rgba('#ffffff', 0.3);
        c.beginPath();
        c.ellipse(-r * 0.4, cy - r * 0.44, r * 0.32, r * 0.2, -PI / 4, 0, TAU);
        c.fill();
        c.restore();
        shade(c, 0, cy, r, rgba(P.ink, 0.3)); // the side turned from the light
        // the axis ring
        c.strokeStyle = P.ink;
        c.lineWidth = Math.max(3, s * 0.016);
        c.beginPath();
        c.arc(0, cy, r * 1.12, PI * 0.12, PI * 0.62);
        c.stroke();
      },
    },
    sun: {
      y0: 0.44,
      pad: 0,
      air: true,
      draw(c, s, col, t) {
        const r = 0.19 * s,
          cy = -0.46 * s + Math.sin(t * 1.1) * 0.012 * s,
          w = col('a');
        blob(c, 0.04 * s, 0, 0.2 * s, cur.dark ? 0.26 : 0.13);
        c.fillStyle = grad.radial(c, 0, cy, r * 0.8, r * 2.4, [rgba(w, 0.35), rgba(w, 0)]);
        c.fillRect(-r * 2.4, cy - r * 2.4, r * 4.8, r * 4.8);
        c.lineCap = 'round';
        c.lineWidth = Math.max(4, s * 0.04);
        for (const [dx, dy, color] of [[CX * 5, -SY * 5, dark(w)], [0, 0, w]]) {
          c.strokeStyle = color;
          c.beginPath();
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * TAU + t * 0.25,
              r0 = r * 1.32,
              r1 = r * (i % 2 ? 1.62 : 1.86);
            c.moveTo(dx + Math.cos(a) * r0, cy + dy + Math.sin(a) * r0);
            c.lineTo(dx + Math.cos(a) * r1, cy + dy + Math.sin(a) * r1);
          }
          c.stroke();
        }
        ball(c, 0, cy, r, w);
      },
    },
    cloud: {
      y0: 0.42,
      pad: 0,
      air: true,
      draw(c, s, col, t) {
        const w = col('white'),
          cy = -0.44 * s + Math.sin(t * 0.9) * 0.012 * s,
          B = [[-0.21, 0.03, 0.13], [0.2, 0.04, 0.12], [-0.05, -0.07, 0.19], [0.09, -0.01, 0.16]];
        blob(c, 0.05 * s, 0, 0.3 * s, cur.dark ? 0.26 : 0.12);
        for (const [dx, dy, color] of [[0.022 * s, 0.03 * s, dark(w)], [0, 0, w]]) {
          c.fillStyle = color;
          c.beginPath();
          for (const [x, y, r] of B) {
            c.moveTo((x + r) * s + dx, cy + y * s + dy);
            c.arc(x * s + dx, cy + y * s + dy, r * s, 0, TAU);
          }
          c.rect(-0.21 * s + dx, cy + 0.03 * s + dy, 0.41 * s, 0.125 * s);
          c.fill();
        }
        c.fillStyle = light(w);
        for (const [x, y, r] of B.slice(2)) {
          c.beginPath();
          c.ellipse((x - r * 0.3) * s, cy + (y - r * 0.42) * s, r * 0.42 * s, r * 0.26 * s, -PI / 5, 0, TAU);
          c.fill();
        }
      },
    },
  };
  /**
   * The style's own picture of a library object (objects.js asks S.paint.object first): a model standing on the tiles,
   * or — for the objects without one — the flat extruded drawing lifted onto a plot. Small icons, turned and mirrored
   * objects stay flat. Returns true when it has drawn the object.
   */
  function drawObject(ctx, S, name, x, y, size, o, k, col) {
    if (o.__iso || o.rot || o.flip) return false;
    const m = MODELS[name],
      hero = size >= 200;
    if (!m && !hero) return false;
    const t = S.T,
      g = k < 1 ? R.ease.outBack(clamp(k * 1.5 - 0.5)) : 1,
      gy = y + (m ? m.y0 : 0.4) * size,
      pad = m ? m.pad : 0.46;
    ctx.save();
    if (o.alpha != null) ctx.globalAlpha *= clamp(o.alpha);
    if (hero && pad) plot(ctx, x, gy, pad * size, k, cur.dark ? K.mx(cur.M.hue, P.ink, 0.25) : K.mx(cur.M ? cur.M.hue : P.colors[1], '#ffffff', 0.62));
    if (m) {
      if (g > 0.01) {
        ctx.translate(x, gy - (hero && pad ? 10 : 0));
        ctx.scale(g, g);
        m.draw(ctx, size, col, t);
      }
    } else if (g > 0.01) {
      // no model: the flat drawing stands on the plot, its foot in a contact shadow
      blob(ctx, x + 0.03 * size, gy - 10, 0.2 * size * g, cur.dark ? 0.3 : 0.16);
      cur.lifted++;
      try {
        R.objects.draw(ctx, S, name, x, y - 0.06 * size, size * 0.86, Object.assign({}, o, { __iso: 1, alpha: null }));
      } finally {
        cur.lifted--;
      }
    }
    ctx.restore();
    return true;
  }
  paint.object = drawObject;

  // ── the diorama ──────────────────────────────────────────────────────────
  /** An isometric box standing on (x, y) — the front corner of its footprint — w × w, h tall. */
  function box(c, x, y, w, h, col) {
    bx(c, x, y - SY * w, w, w, h, col);
  }
  function tree(c, x, y, s, col) {
    bx(c, x, y, s * 0.16, s * 0.16, s * 0.5, '#8a5a3c');
    const top = y - s * 0.42;
    c.fillStyle = col; // a cone in two halves: lit and shaded
    c.beginPath();
    c.moveTo(x, top - s * 1.1);
    c.lineTo(x - s * 0.46, top + s * 0.05);
    c.lineTo(x, top + s * 0.26);
    c.closePath();
    c.fill();
    c.fillStyle = dark(col);
    c.beginPath();
    c.moveTo(x, top - s * 1.1);
    c.lineTo(x + s * 0.46, top + s * 0.05);
    c.lineTo(x, top + s * 0.26);
    c.closePath();
    c.fill();
  }
  function roundTree(c, x, y, s, col) {
    cyl(c, x, y, s * 0.07, s * 0.42, '#8a5a3c');
    ball(c, x + s * 0.12, y - s * 0.62, s * 0.26, K.mx(col, P.ink, 0.1));
    ball(c, x - s * 0.08, y - s * 0.78, s * 0.34, col);
  }
  /** A building: a tower of one or two boxes, windows on both walls (lit after dark). */
  function building(c, x, y, w, h, col, r, lit) {
    bx(c, x, y, w, w, h, col);
    const rows = Math.max(1, Math.floor(h / 46)),
      win = lit ? '#ffe58a' : K.mx(col, '#ffffff', 0.55),
      off = K.mx(col, P.ink, 0.35);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < 2; i++) {
        const z = 18 + j * 46,
          a = (i - 0.5) * w * 0.46;
        if (z + 24 > h) continue;
        poly(c, [gp(x, y, a - w * 0.13, w / 2, z), gp(x, y, a + w * 0.13, w / 2, z), gp(x, y, a + w * 0.13, w / 2, z + 24), gp(x, y, a - w * 0.13, w / 2, z + 24)], r() < (lit ? 0.6 : 1) ? win : off);
        poly(c, [gp(x, y, w / 2, a - w * 0.13, z), gp(x, y, w / 2, a + w * 0.13, z), gp(x, y, w / 2, a + w * 0.13, z + 24), gp(x, y, w / 2, a - w * 0.13, z + 24)], r() < (lit ? 0.45 : 1) ? K.mx(win, P.ink, 0.25) : off);
      }
    if (r() < 0.5) bx(c, x, y, w * 0.5, w * 0.5, 22, K.mx(col, '#ffffff', 0.12), h); // a roof house
  }
  function lamp(c, x, y, lit) {
    bx(c, x, y, 9, 9, 92, '#5b6382');
    if (lit) {
      c.fillStyle = grad.radial(c, x, y - 98, 0, 70, [rgba('#ffe58a', 0.55), rgba('#ffe58a', 0)]);
      c.fillRect(x - 70, y - 168, 140, 140);
      c.fillStyle = grad.radial(c, x, y, 0, 90, [rgba('#ffe58a', 0.3), rgba('#ffe58a', 0)]);
      c.save();
      c.translate(x, y);
      c.scale(1, 0.577);
      c.fillRect(-90, -90, 180, 180);
      c.restore();
    }
    ball(c, x, y - 100, 13, lit ? '#ffe58a' : '#ffffff');
  }

  const TAN = Math.tan(PI / 6),
    N = 10, // tiles along an edge of the ground
    PADX = 140, // the plate is drawn this much wider than the frame: a camera that drifts or pulls out finds ground there
    PADY = 80;
  /** Where the ground lies in this frame: a diamond whose back corner stands just under the title band. */
  const geom = (() => {
    let g = null;
    return () => {
      if (g) return g;
      const r = W / H,
        hw = r < 0.8 ? W * 0.926 : r > 1.3 ? W * 0.5 : W * 0.7,
        hh = hw * TAN,
        yT = R.ZONES.stage.y - 27;
      return (g = { cx: W / 2, cy: yT + hh, hw, hh, tw: hw / N, th: hh / N, u: hw / 1000 });
    };
  })();
  const GROUNDS = { day: ['meadow', 'city'], warm: ['meadow', 'lab'], cool: ['water', 'meadow'], night: ['city', 'water'], soft: ['lab', 'meadow'], vivid: ['city', 'lab'] },
    KINDS = ['meadow', 'water', 'city', 'lab'];
  /** The ground a scene stands on: its mood's (now and then the mood's second choice), or bg: { mood, ground }. */
  function groundOf(S, M) {
    if (M.def.ground && KINDS.includes(M.def.ground)) return M.def.ground;
    const two = GROUNDS[M.key] || GROUNDS.day;
    return two[R.hashStr('iso:ground:' + S.i) % 5 === 4 ? 1 : 0];
  }
  const floorOf = M => (M.dark ? (R.palette ? R.readable(K.mx(M.hue, P.ink, 0.45), '#000000', '#ffffff', 7.5) : K.mx(M.hue, P.ink, 0.45)) : K.mx(M.hue, '#ffffff', 0.35)); // a dark //@palette: a floor white lettering reads on
  function tones(M) {
    const floor = floorOf(M),
      d = M.dark;
    return {
      floor,
      grass: d ? K.mx(K.mx('#3fae7c', M.hue, 0.25), P.ink, 0.5) : K.mx(K.mx('#62cf93', M.hue, 0.25), '#ffffff', 0.12),
      water: d ? K.mx(K.mx('#2f7fe0', M.hue, 0.3), P.ink, 0.42) : K.mx(K.mx('#58b4f0', M.hue, 0.3), '#ffffff', 0.2),
      pave: d ? K.mx(M.hue, P.ink, 0.62) : K.mx(K.mx(M.hue, P.ink, 0.3), '#ffffff', 0.42),
      lab: d ? K.mx(floor, '#ffffff', 0.1) : K.mx(floor, '#ffffff', 0.5),
      leaf: d ? K.mx('#2ec4a6', P.ink, 0.3) : K.mx('#2ec4a6', P.ink, 0.06),
    };
  }
  /** What scene S draws, as boxes the scenery must keep clear of (its settled layout, and the middle of its entrance). */
  function keepOut(S) {
    const out = [],
      st = S.stage || R.ZONES.stage,
      d = S.def;
    // moving type, an edit inside the scene or raw canvas code lay out more than two frames can tell: keep the whole stage
    const all = d.kinetic || d.draw || d.insert || d.coverage || (S.blocks || (d.block ? [d.block] : [])).some(b => b && (b.type === 'kinetic' || b.type === 'particles' || b.type === 'liquid'));
    if (all || !R.marks) out.push({ x: st.x, y: st.y, w: st.w, h: st.h });
    if (R.marks)
      for (const at of [S.dur, S.dur * 0.5])
        for (const m of R.marks(S.i, { at })) if (m.w > 0 && m.h > 0 && m.kind !== 'particles') out.push({ x: m.x, y: m.y, w: m.w, h: m.h });
    return out;
  }
  const hits = (B, x0, y0, x1, y1, m) => {
    for (const b of B) if (x1 > b.x - m && x0 < b.x + b.w + m && y1 > b.y - m && y0 < b.y + b.h + m) return true;
    return false;
  };
  const PLATES = new Map();
  /**
   * The scene's ground, painted once: the tiled diamond, its floor where the scene's blocks stand and the mood's land
   * around them — a meadow that climbs in terraces, water around a quay, city blocks, a laboratory floor — with scenery
   * on the tiles the layout leaves free. Seeded by the scene. Returns { img, x, y, live: [...] } (live: what moves).
   */
  function plate(S, M) {
    const G = geom(),
      kind = groundOf(S, M),
      key = `iso:plate:${S.i}:${kind}:${M.key}:${M.top}:${M.bottom}:${M.hue}`;
    let meta = PLATES.get(key);
    if (!meta) {
      const keep = keepOut(S),
        r = R.rng(R.hashStr(key)),
        T = tones(M),
        cells = [],
        live = [];
      const at = (i, j) => [G.cx - G.hw + G.tw * (i + j + 1), G.cy + G.th * (j - i)];
      for (let i = 0; i < N; i++)
        for (let j = 0; j < N; j++) {
          const [x, y] = at(i, j),
            seen = x > -PADX - G.tw && x < W + PADX + G.tw && y < H + PADY + G.th;
          cells.push({ i, j, x, y, seen, free: seen && !hits(keep, x - G.tw, y - G.th, x + G.tw, y + G.th, 26), d: 0, h: 0, prop: null, rnd: r(), rnd2: r() });
        }
      const cell = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? null : cells[i * N + j]);
      // how many tiles a free tile lies from what the scene draws (0 beside it … 3)
      for (const q of cells) {
        if (!q.free) continue;
        let d = 3;
        for (let a = -2; a <= 2; a++)
          for (let b = -2; b <= 2; b++) {
            const o = cell(q.i + a, q.j + b);
            if (o && !o.free && o.seen) d = Math.min(d, Math.max(Math.abs(a), Math.abs(b)) - 1);
          }
        q.d = d;
      }
      const u = G.u,
        fits = (q, hw, h) => !hits(keep, q.x - hw, q.y - q.h - h, q.x + hw, q.y + G.th, 18);
      for (const q of cells) {
        q.col = T.floor;
        if (!q.free) continue;
        if (kind === 'meadow') {
          q.col = T.grass;
          q.h = q.d >= 2 ? 56 * u : q.d >= 1 ? 28 * u : 0;
          if (!fits(q, G.tw, 0)) q.h = 0;
          q.prop = q.rnd < 0.2 ? 'tree' : q.rnd < 0.32 ? 'round' : q.rnd < 0.42 ? 'rock' : q.rnd < 0.56 ? 'flowers' : null;
        } else if (kind === 'water') {
          q.col = T.water;
          q.h = -22 * u;
          q.water = true;
          q.prop = q.rnd < 0.07 ? 'buoy' : q.rnd < 0.17 ? 'lily' : q.rnd < 0.23 ? 'rock' : q.rnd < 0.3 ? 'boat' : q.rnd < 0.38 ? 'post' : null;
        } else if (kind === 'city') {
          q.col = T.pave;
          q.prop = q.rnd < 0.4 ? 'tower' : q.rnd < 0.5 ? 'lamp' : q.rnd < 0.6 ? 'tree' : null;
        } else {
          q.col = T.lab;
          q.prop = q.rnd < 0.14 ? 'tank' : q.rnd < 0.28 ? 'crate' : q.rnd < 0.36 ? 'flask' : q.rnd < 0.42 ? 'console' : null;
        }
      }
      const paintPlate = c => {
        const r = R.rng(R.hashStr(key + ':paint'));
        live.length = 0;
        c.translate(PADX, 0);
        const base = 30 * u, // every tile is a column down to here, so a lower neighbour shows its side
          th = Math.max(40, 90 * u),
          { cx, cy, hw, hh } = G;
        // the slab under the two front edges
        poly(c, [[cx - hw, cy], [cx, cy + hh], [cx, cy + hh + th], [cx - hw, cy + th]], K.mx(T.floor, P.ink, 0.24));
        poly(c, [[cx + hw, cy], [cx, cy + hh], [cx, cy + hh + th], [cx + hw, cy + th]], K.mx(T.floor, P.ink, 0.42));
        const order = cells.filter(q => q.seen).sort((a, b) => a.j - a.i - (b.j - b.i) || a.i - b.i),
          line = rgba(M.dark ? '#ffffff' : P.ink, M.dark ? 0.1 : 0.08);
        for (const q of order) {
          const y = q.y - q.h,
            hgt = q.h + base,
            chk = (q.i + q.j) & 1,
            top = q.water ? q.col : kind === 'lab' && q.free ? (chk ? q.col : K.mx(q.col, M.hue, 0.22)) : chk ? q.col : K.mx(q.col, '#ffffff', M.dark ? 0.035 : 0.13);
          if (hgt > 0.5 && !q.water) {
            poly(c, [[q.x - G.tw, y], [q.x, y + G.th], [q.x, y + G.th + hgt], [q.x - G.tw, y + hgt]], K.mx(q.col, P.ink, 0.2));
            poly(c, [[q.x + G.tw, y], [q.x, y + G.th], [q.x, y + G.th + hgt], [q.x + G.tw, y + hgt]], K.mx(q.col, P.ink, 0.38));
          }
          poly(c, [[q.x - G.tw - 0.6, y], [q.x, y - G.th - 0.4], [q.x + G.tw + 0.6, y], [q.x, y + G.th + 0.4]], top);
          c.strokeStyle = line;
          c.lineWidth = 2;
          c.beginPath();
          c.moveTo(q.x - G.tw, y);
          c.lineTo(q.x, y + G.th);
          c.lineTo(q.x + G.tw, y);
          c.stroke();
          if (q.water) live.push({ type: 'water', x: q.x, y, ph: q.rnd2 * TAU, on: q.rnd2 < 0.55 });
          if (kind === 'city' && q.free && !q.prop && q.rnd2 < 0.5) flat(c, q.x, y, -6 * u, 6 * u, -G.tw * 0.5, G.tw * 0.5, rgba('#ffffff', M.dark ? 0.25 : 0.6)); // a lane mark
          if (!q.prop) continue;
          const s = u * (0.8 + q.rnd2 * 0.4),
            L = P.colors;
          switch (q.prop) {
            case 'tree':
              if (fits(q, 46 * s, 150 * s)) {
                cast(c, q.x, y, 26 * s, 60 * s, M.dark ? 0.3 : 0.14);
                tree(c, q.x, y, 96 * s, q.rnd2 < 0.5 ? T.leaf : K.mx(T.leaf, '#ffffff', 0.16));
              }
              break;
            case 'round':
              if (fits(q, 52 * s, 130 * s)) {
                cast(c, q.x, y, 30 * s, 56 * s, M.dark ? 0.3 : 0.14);
                roundTree(c, q.x, y, 110 * s, K.mx(T.leaf, L[2], 0.25));
              }
              break;
            case 'rock':
              bx(c, q.x - 12 * s, y, 34 * s, 30 * s, 18 * s, K.mx('#9aa3b8', M.hue, 0.2));
              bx(c, q.x + 18 * s, y + 8 * s, 20 * s, 20 * s, 11 * s, K.mx('#b4bccd', M.hue, 0.2));
              break;
            case 'flowers':
              for (let f = 0; f < 5; f++) {
                const [fx, fy] = gp(q.x, y, (r() - 0.5) * 90 * u, (r() - 0.5) * 90 * u);
                bx(c, fx, fy, 3 * u, 3 * u, 12 * u, T.leaf);
                ball(c, fx, fy - 15 * u, 6.5 * u, L[f % L.length]);
              }
              break;
            case 'buoy':
              c.fillStyle = rgba('#ffffff', 0.35);
              c.beginPath();
              c.ellipse(q.x, y, 26 * s, 15 * s, 0, 0, TAU);
              c.fill();
              cyl(c, q.x, y, 13 * s, 16 * s, L[0]);
              cyl(c, q.x, y, 13 * s, 8 * s, '#ffffff', 16 * s);
              cone(c, q.x, y, 12 * s, 22 * s, L[0], 24 * s);
              live.push({ type: 'bob', x: q.x, y, ph: q.rnd2 * TAU });
              break;
            case 'lily':
              for (const [dx, dy, rr] of [[-22, 4, 22], [24, -8, 16], [6, 20, 12]]) {
                c.fillStyle = T.leaf;
                c.beginPath();
                c.ellipse(q.x + dx * s, y + dy * s, rr * s, rr * s * 0.577, 0, 0.5, TAU);
                c.lineTo(q.x + dx * s, y + dy * s);
                c.fill();
              }
              ball(c, q.x - 20 * s, y, 6 * s, L[5]);
              break;
            case 'boat':
              if (fits(q, 60 * s, 110 * s)) {
                c.fillStyle = rgba('#ffffff', 0.35);
                c.beginPath();
                c.ellipse(q.x, y + 4 * s, 62 * s, 32 * s, 0, 0, TAU);
                c.fill();
                bx(c, q.x, y, 84 * s, 34 * s, 16 * s, L[0]);
                bx(c, q.x, y, 5 * s, 5 * s, 86 * s, '#8a5a3c', 16 * s);
                poly(c, [gp(q.x, y, 3 * s, 0, 100 * s), gp(q.x, y, 3 * s, 0, 30 * s), gp(q.x, y, 40 * s, 0, 30 * s)], '#ffffff');
                poly(c, [gp(q.x, y, -3 * s, 0, 92 * s), gp(q.x, y, -3 * s, 0, 30 * s), gp(q.x, y, -34 * s, 0, 30 * s)], K.mx('#ffffff', P.ink, 0.14));
              }
              break;
            case 'post':
              cyl(c, q.x + (q.rnd2 - 0.5) * 60 * u, y + 8 * u, 9 * u, 30 * u, '#8a5a3c');
              break;
            case 'crate':
              if (fits(q, 44 * s, 70 * s)) {
                cast(c, q.x, y, 44 * s, 30 * s, M.dark ? 0.3 : 0.14);
                bx(c, q.x, y, 46 * s, 46 * s, 40 * s, L[2]);
                if (q.rnd2 < 0.5) bx(c, q.x - 4 * s, y - 2 * s, 30 * s, 30 * s, 26 * s, L[0], 40 * s);
              } else bx(c, q.x, y, 30 * s, 30 * s, 14 * s, L[2]);
              break;
            case 'tower': {
              const w = (84 + q.rnd2 * 40) * u,
                want = (110 + q.rnd2 * 90 + q.d * 60) * u,
                col = K.mx(L[(q.i * 3 + q.j) % L.length], M.dark ? P.ink : '#ffffff', M.dark ? 0.45 : 0.3);
              let h = want;
              while (h > 40 * u && !fits(q, w * CX, h + 24)) h *= 0.7;
              if (h > 40 * u) {
                cast(c, q.x, y, w, 70 * u, M.dark ? 0.3 : 0.14);
                building(c, q.x, y, w, h, col, r, M.dark);
              } else bx(c, q.x, y, 40 * u, 40 * u, 16 * u, col);
              break;
            }
            case 'lamp':
              if (fits(q, 20, 120)) lamp(c, q.x, y, M.dark);
              break;
            case 'tank':
              if (fits(q, 44 * s, 130 * s)) {
                cast(c, q.x, y, 60 * s, 46 * s, M.dark ? 0.3 : 0.14);
                cyl(c, q.x, y, 40 * s, 96 * s, K.mx(L[1], '#ffffff', 0.25));
                cyl(c, q.x, y, 34 * s, 8 * s, K.mx('#9aa3b8', M.hue, 0.2), 96 * s);
                cyl(c, q.x, y, 8 * s, 18 * s, L[0], 104 * s);
              }
              break;
            case 'flask':
              if (fits(q, 34 * s, 100 * s)) {
                cast(c, q.x, y, 40 * s, 30 * s, M.dark ? 0.3 : 0.12);
                cone(c, q.x, y, 32 * s, 64 * s, L[3]);
                cyl(c, q.x, y, 9 * s, 34 * s, K.mx(L[3], '#ffffff', 0.4), 52 * s);
              }
              break;
            case 'console':
              if (fits(q, 60 * s, 80 * s)) {
                cast(c, q.x, y, 70 * s, 30 * s, M.dark ? 0.3 : 0.12);
                bx(c, q.x, y, 86 * s, 40 * s, 52 * s, K.mx('#9aa3b8', M.hue, 0.25));
                poly(c, [gp(q.x, y, -30 * s, 20 * s, 18 * s), gp(q.x, y, 30 * s, 20 * s, 18 * s), gp(q.x, y, 30 * s, 20 * s, 42 * s), gp(q.x, y, -30 * s, 20 * s, 42 * s)], K.mx(L[1], P.ink, 0.5));
                live.push({ type: 'blink', p: gp(q.x, y, 14 * s, 20 * s, 30 * s), ph: q.rnd2 * TAU, col: L[3] });
              }
              break;
          }
        }
        // a soft light pooled where the scene stands
        c.save();
        c.beginPath();
        c.moveTo(cx, cy - hh);
        c.lineTo(cx + hw, cy);
        c.lineTo(cx, cy + hh);
        c.lineTo(cx - hw, cy);
        c.clip();
        c.fillStyle = grad.radial(c, cx, cy - hh * 0.25, 0, hw * 0.6, [rgba('#ffffff', M.dark ? 0.09 : 0.26), rgba('#ffffff', 0)]);
        c.fillRect(cx - hw, cy - hh, hw * 2, hh * 2);
        c.restore();
        // the plate thins out toward its own edge: a camera that looks past it finds haze, never a cut
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalCompositeOperation = 'destination-out';
        const w = c.canvas.width,
          f = 70;
        c.fillStyle = grad.linear(c, 0, 0, f, 0, ['rgba(0,0,0,1)', 'rgba(0,0,0,0)']);
        c.fillRect(0, 0, f, c.canvas.height);
        c.fillStyle = grad.linear(c, w - f, 0, w, 0, ['rgba(0,0,0,0)', 'rgba(0,0,0,1)']);
        c.fillRect(w - f, 0, f, c.canvas.height);
      };
      PLATES.set(key, (meta = { key, live, kind, tones: T, paint: paintPlate }));
    }
    meta.img = R.sprite(key, W + 2 * PADX, H + PADY, meta.paint); // dropped from the sprite cache, it is painted again, the same
    return meta;
  }

  // ── Cubo ─────────────────────────────────────────────────────────────────
  const drawCubo = K.mascot({
    paint,
    body: pts.roundRect(-118, -330, 236, 268, 30, 6),
    col: () => ({
      body: P.colors[1],
      belly: null,
      limb: P.ink,
      arm: K.mx(P.colors[1], P.ink, 0.25),
      hand: P.colors[2],
      foot: P.ink,
      ink: P.ink,
      white: '#ffffff',
      cheek: P.colors[5],
    }),
    smooth: false,
    squash: 0.6,
    arm: 24,
    hand: 20,
    shadow: 'rgba(29,35,64,.18)',
    face: { y: -232, size: 1.3, eye: 34 },
    back(ctx, g, api) {
      // an antenna with a lit cube on the tip
      api.line(
        [
          [0, -330],
          [g.sway * 30, -384],
        ],
        P.ink,
        8,
      );
      api.fill(pts.roundRect(g.sway * 30 - 18, -416, 36, 36, 6, 3), P.colors[2], { smooth: false });
    },
    extra(ctx, g, api) {
      // a screen for a face
      api.fill(pts.roundRect(-92, -298, 184, 136, 26, 6), K.mx(P.colors[1], '#ffffff', 0.78), { smooth: false });
      api.fill(pts.roundRect(-54, -138, 108, 46, 12, 4), K.mx(P.colors[1], P.ink, 0.2), { smooth: false });
    },
  });

  // ── a transition on the grid ─────────────────────────────────────────────
  /** Isometric tiles: the iso lattice's rhombi grow from their centres in a diagonal sweep. opts.gap */
  R.transitions.isotiles = function (ctx, B, env) {
    const gw = env.opts.gap || 150,
      gh = gw * Math.tan(PI / 6),
      k = env.k;
    R.reveal(
      ctx,
      B,
      env,
      m => {
        let any = false;
        m.fillStyle = '#000';
        m.beginPath();
        for (let j = -1, y = -gh; y < H + gh; y += gh, j++)
          for (let x = j & 1 ? gw / 2 : 0; x < W + gw; x += gw) {
            const s = clamp(k * 1.7 - ((x / W) * 0.35 + (y / H) * 0.35)) * 1.08;
            if (s <= 0.01) continue;
            const a = (gw / 2) * s,
              b = (gh / 2) * s * 2;
            m.moveTo(x, y - b);
            m.lineTo(x + a * 2, y);
            m.lineTo(x, y + b);
            m.lineTo(x - a * 2, y);
            m.closePath();
            any = true;
          }
        m.fill();
        return any;
      },
      { single: true },
    );
  };

  R.style({
    id: 'isometric',
    requires: ['kit'],
    palette: PAL,
    fonts: { display: 'Outfit', body: 'Outfit' },
    textureMode: 'static',
    contrast: () => (cur.dark ? '#ffffff' : P.ink),
    blank: ctx => {
      ctx.fillStyle = P.moods.day[1];
      ctx.fillRect(0, 0, W, H);
    },

    background(ctx, S) {
      const M = (cur.M = K.mood(S, P));
      cur.dark = M.dark;
      ctx.fillStyle = grad.linear(ctx, 0, 0, 0, H, [M.top, M.bottom]);
      ctx.fillRect(-W * 0.5, -H * 0.5, W * 2, H * 2);
      if (R.qa.marking) return; // a render for the layout's boxes: the scenery reports none (and is laid out from them)
      // cubes floating in the sky, far away and faint
      const r = S.rng('iso:sky'),
        T = S.T,
        keep = R.blocks && R.blocks.keepout ? R.blocks.keepout(S) : null,
        clampX = (x, s) => Math.max(s * 0.7, Math.min(W - s * 0.7, x));
      ctx.save();
      ctx.globalAlpha = M.dark ? 0.28 : 0.4;
      for (let i = 0; i < 6; i++) {
        const x = r.range(60, W - 60),
          y = r.range(H * 0.04, H * 0.3),
          s = r.range(22, 54),
          ph = r() * TAU;
        // never behind the block's figure: a cube that would float in the blocks' place stands beside it instead
        const kx = keep && x > keep.x - s && x < keep.x + keep.w + s && y > keep.y - s && y < keep.y + keep.h + s ? clampX(x < keep.x + keep.w / 2 ? keep.x - s - 14 : keep.x + keep.w + s + 14, s) : x;
        box(ctx, kx, y + Math.sin(T * 0.6 + ph) * 12, s, s, K.mx(M.hue, M.dark ? P.ink : '#ffffff', 0.35));
      }
      ctx.restore();
      // the ground: under a camera it moves with what stands on it (the sky stays far behind), the near scenery faster
      const B = ctx.__camBg,
        pl = plate(S, M),
        at = depth => {
          if (!B) return;
          const m = R.camera.matrix(S, depth),
            det = B[0] * B[3] - B[1] * B[2] || 1,
            // B⁻¹ · m: out of the background's own matrix, into the layer's
            ia = B[3] / det,
            ib = -B[1] / det,
            ic = -B[2] / det,
            id = B[0] / det,
            ie = (B[2] * B[5] - B[3] * B[4]) / det,
            if_ = (B[1] * B[4] - B[0] * B[5]) / det;
          ctx.transform(ia * m[0] + ic * m[1], ib * m[0] + id * m[1], ia * m[2] + ic * m[3], ib * m[2] + id * m[3], ia * m[4] + ic * m[5] + ie, ib * m[4] + id * m[5] + if_);
        };
      ctx.save();
      at(1);
      ctx.drawImage(pl.img, -PADX, 0, W + 2 * PADX, H + PADY);
      // what lives on it: light on the water, a buoy's ring, a console's lamp
      const G = geom();
      for (const q of pl.live) {
        if (q.type === 'water') {
          if (!q.on) continue;
          const a = 0.5 + 0.5 * Math.sin(T * 0.9 + q.ph),
            dx = Math.sin(T * 0.35 + q.ph) * G.tw * 0.25;
          ctx.fillStyle = rgba('#ffffff', (M.dark ? 0.1 : 0.3) * a);
          ctx.beginPath();
          ctx.ellipse(q.x + dx, q.y, G.tw * 0.42, G.th * 0.13, 0, 0, TAU);
          ctx.ellipse(q.x - dx * 0.6 - G.tw * 0.2, q.y + G.th * 0.36, G.tw * 0.22, G.th * 0.08, 0, 0, TAU);
          ctx.fill();
        } else if (q.type === 'bob') {
          const k = (T * 0.4 + q.ph) % 1;
          ctx.strokeStyle = rgba('#ffffff', 0.5 * (1 - k));
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(q.x, q.y, 20 + 40 * k, (20 + 40 * k) * 0.577, 0, 0, TAU);
          ctx.stroke();
        } else if (q.type === 'blink') {
          ctx.fillStyle = rgba(q.col, 0.5 + 0.5 * Math.sin(T * 2.2 + q.ph));
          ctx.beginPath();
          ctx.arc(q.p[0], q.p[1], 6, 0, TAU);
          ctx.fill();
        }
      }
      // a ripple of light crosses the tiles as the scene opens
      const k = S.t / 1.1;
      if (k > 0 && k < 1 && S.def.decor !== false) {
        const yy = G.cy - G.hh + 2 * G.hh * k;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(G.cx, G.cy - G.hh);
        ctx.lineTo(G.cx + G.hw, G.cy);
        ctx.lineTo(G.cx, G.cy + G.hh);
        ctx.lineTo(G.cx - G.hw, G.cy);
        ctx.clip();
        ctx.fillStyle = grad.linear(ctx, 0, yy - 120, 0, yy + 120, [rgba('#ffffff', 0), rgba('#ffffff', (M.dark ? 0.12 : 0.3) * Math.sin(k * PI)), rgba('#ffffff', 0)]);
        ctx.fillRect(G.cx - G.hw, yy - 120, G.hw * 2, 240);
        ctx.restore();
      }
      ctx.restore();
      // the near scenery, at the foot of the frame: closer than the scene, so a camera move slides it past
      ctx.save();
      at(1.35);
      const u = Math.min(W, H) / 1080,
        rf = S.rng('iso:near'),
        L = P.colors,
        Tn = pl.tones;
      for (const side of [0, 1]) {
        const x = side ? W - (10 + rf() * 40) * u : (10 + rf() * 40) * u,
          y = H - (40 + rf() * 80) * u,
          s = (1 + rf() * 0.3) * u,
          pick = rf();
        if (pl.kind === 'meadow') (pick < 0.5 ? tree : roundTree)(ctx, x, y + 60 * u, 170 * s, K.mx(Tn.leaf, P.ink, 0.12));
        else if (pl.kind === 'water') {
          cyl(ctx, x, y + 80 * u, 16 * s, 120 * s, '#8a5a3c');
          cyl(ctx, x + (side ? -46 : 46) * s, y + 100 * u, 13 * s, 84 * s, '#7a4f35');
        } else if (pl.kind === 'city') bx(ctx, x, y + 150 * u, 130 * s, 130 * s, (200 + pick * 120) * s, K.mx(L[side ? 1 : 4], P.ink, M.dark ? 0.55 : 0.25));
        else {
          cyl(ctx, x, y + 90 * u, 46 * s, 130 * s, K.mx(L[1], P.ink, 0.2));
          cyl(ctx, x, y + 90 * u, 12 * s, 30 * s, L[0], 130 * s);
        }
      }
      ctx.restore();
    },

    /** Tilt-shift: haze at the top and the foot of the frame, so the diorama reads as a miniature. */
    texture(ctx) {
      ctx.drawImage(
        R.sprite('iso:tiltshift:' + (cur.dark ? 1 : 0), W / 4, H / 4, (c, w, h) => {
          const tint = cur.dark ? '#0d1030' : '#ffffff';
          c.fillStyle = grad.linear(c, 0, 0, 0, h, [
            [0, rgba(tint, cur.dark ? 0.42 : 0.5)],
            [0.13, rgba(tint, 0)],
            [0.86, rgba(tint, 0)],
            [1, rgba(tint, cur.dark ? 0.4 : 0.36)],
          ]);
          c.fillRect(0, 0, w, h);
        }),
        0,
        0,
        W,
        H,
      );
    },

    /** Little blocks bob in the margins of the diorama. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const r = S.rng('iso:cubes'),
        T = S.T;
      for (let i = 0; i < 4; i++) {
        const left = i % 2 === 0,
          x = left ? r.range(44, 120) : r.range(960, 1036),
          y = r.range(560, 1240),
          s = r.range(14, 30),
          at = 0.3 + r() * 1.6,
          col = r.pick(P.colors),
          ph = r() * TAU,
          k = R.spring(t - at, { stiffness: 200, damping: 13 });
        if (k <= 0.01) continue;
        ctx.save();
        ctx.translate((x / 1080) * W, y + Math.sin(T * 1.3 + ph) * 10);
        ctx.scale(k, k);
        box(ctx, 0, 0, s, s, col);
        ctx.restore();
      }
    },

    character: { name: 'Cubo', draw: drawCubo, poses: R.POSES },
    aspects: ['9:16', '16:9', '1:1'],

    titleStyle: {
      font: 'display',
      weight: 800,
      size: 106,
      lineHeight: 1.06,
      maxLines: 2, // three lines of 106 px would reach the apps' top strip: a long title shrinks instead
      effect: 'slide',
      stagger: 0.08,
      dur: 0.6,
      color: P.ink,
      accent: PAL.accent,
      y: 330,
      maxWidth: 900,
      /**
       * Extruded lettering: ONE clean extrusion — the letters as blocks seen from the upper left, their solid sides
       * running down and to the right along the grid's axis in 1 px steps (a crisp edge at any size), the face on top.
       * No second shadow under it: two offsets of the same word read as a misregistered print.
       */
      paint(ctx, w) {
        const face = w.em ? accentOn(cur.M) : cur.dark ? '#ffffff' : P.ink,
          side = w.em ? K.mx(accentOn(cur.M), P.ink, 0.45) : cur.dark ? K.mx(cur.M ? cur.M.hue : P.colors[1], P.ink, 0.3) : K.mx(cur.M ? cur.M.hue : P.colors[1], P.ink, 0.2),
          depth = Math.max(4, Math.round(w.size * 0.075));
        ctx.fillStyle = side;
        for (let i = depth; i >= 1; i--) ctx.fillText(w.text, w.x + ISO.x * i, w.y + ISO.y * i);
        ctx.fillStyle = face;
        ctx.fillText(w.text, w.x, w.y);
      },
    },
    captionStyle: { chip: rgba(P.ink, 0.92), color: '#ffffff', highlight: P.colors[2], activeColor: P.ink, radius: 16, word: { mark: 'box' } },

    transition: { type: 'isotiles', duration: 0.85, ease: 'ioCubic', gap: 150 },

    sfxPalette: {
      signature: ['click', 'plop', 'pop'],
      transition: { fx: 'slide', gain: 0.6 },
      title: { fx: 'click', gain: 0.5 },
      accent: { fx: 'plop', gain: 0.5 },
      reverb: { size: 0.9, wet: 0.1 },
      tone: 1.2,
      mood: 'playful',
    },

    paint,
  });
})(window.Reel);
