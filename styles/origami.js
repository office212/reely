/*!
 * styles/origami.js — folded paper
 * ─────────────────────────────────────────────────────────────────────────────
 * Nothing is round. Every outline is creased into a few straight edges, every
 * face is split by a fold into a lit half and a shaded half with a pale flap
 * turned over at one corner, and every piece floats a finger above the table
 * on a soft shadow. Lines are accordion-folded strips. Character: Ori, a fox.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, rgba, pts, rng, trace } = R,
    K = R.kit;

  const P = K.palette({
    paper: '#f7f2e8',
    ink: '#34313d',
    accent: '#e8553d',
    colors: ['#e8553d', '#3d8fd1', '#f2b632', '#52b788', '#3b3a6b', '#ef8fa8'],
  });
  const INK = P.ink,
    SHADOW = rgba(K.mx(P.ink, '#201030', 0.5), 0.17),
    cur = { dark: false, M: null };

  /** Crease an outline into n straight edges. Polygons that already have few corners are kept as drawn. */
  function crease(Q, o) {
    if (!o.smooth && Q.length <= 12) return Q;
    const D = R.spline.sample(Q, true, 8);
    let len = 0;
    for (let i = 1; i < D.length; i++) len += Math.hypot(D[i][0] - D[i - 1][0], D[i][1] - D[i - 1][1]);
    const n = clamp(Math.round(len / 150), 6, 11),
      V = K.along(D.concat([D[0]]), len / n, ((o.seed || 1) * 37) % (len / n)).slice(0, n);
    // a deep concave outline (a horseshoe's U) loses its hollow to a few even corners: when the creased face strays
    // more than a tenth of the outline's size from it, the outline's own sharp corners are kept and only the curves
    // between them are creased (an outline the even corners already hold is folded exactly as before)
    const b = K.box(D);
    if (stray(D, V) <= 0.1 * Math.hypot(b.w, b.h)) return V;
    return keepCorners(Q, len / n);
  }
  /** The farthest any point of D lies from the polygon V's edges. */
  function stray(D, V) {
    let worst = 0;
    for (let i = 0; i < D.length; i += 2) {
      let best = Infinity;
      for (let j = 0, k = V.length - 1; j < V.length; k = j++) best = Math.min(best, segDist(D[i], V[k], V[j]));
      worst = Math.max(worst, best);
    }
    return worst;
  }
  function segDist(p, a, b) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      L = dx * dx + dy * dy,
      u = L ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L, 0, 1) : 0;
    return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
  }
  /** The outline's corners (a turn over 40°) kept, each run between two of them creased into edges about `gap` long. */
  function keepCorners(Q, gap) {
    const m = Q.length,
      turn = i => {
        const p = Q[(i + m - 1) % m],
          q = Q[i],
          r = Q[(i + 1) % m];
        let d = Math.atan2(r[1] - q[1], r[0] - q[0]) - Math.atan2(q[1] - p[1], q[0] - p[0]);
        while (d > PI) d -= TAU;
        while (d < -PI) d += TAU;
        return Math.abs(d);
      },
      C = [];
    for (let i = 0; i < m; i++) if (turn(i) > 0.7) C.push(i);
    if (C.length < 2) return Q;
    const out = [];
    for (let c = 0; c < C.length; c++) {
      const i0 = C[c],
        i1 = C[(c + 1) % C.length],
        run = [];
      for (let i = i0; ; i = (i + 1) % m) {
        run.push(Q[i]);
        if (i === i1) break;
      }
      let rl = 0;
      for (let i = 1; i < run.length; i++) rl += Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]);
      const k = Math.max(1, Math.round(rl / gap));
      out.push(Q[i0]);
      if (k > 1) for (const p of K.along(run, rl / k).slice(1, k)) out.push([p[0], p[1]]);
    }
    return out;
  }
  /** A folded face: lit half, shaded half, a flap turned over, a crease, a paper-white edge. */
  function folded(ctx, V, c, seed, lw) {
    const b = K.box(V),
      a = ((seed * 2.399) % PI) - PI / 2;
    ctx.save();
    ctx.translate(11, 15);
    trace(ctx, V, true);
    ctx.fillStyle = SHADOW;
    ctx.fill();
    ctx.restore();
    trace(ctx, V, true);
    ctx.fillStyle = c;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.translate(b.cx, b.cy);
    ctx.rotate(a);
    ctx.fillStyle = K.mx(c, INK, 0.2);
    ctx.fillRect(-b.r * 2, 0, b.r * 4, b.r * 2);
    ctx.fillStyle = rgba('#ffffff', 0.5); // the crease catches the light
    ctx.fillRect(-b.r * 2, -1.5, b.r * 4, 3);
    ctx.rotate(2.1);
    ctx.fillStyle = K.mx(c, '#ffffff', 0.34);
    ctx.fillRect(-b.r * 2, b.r * 0.5, b.r * 4, b.r * 2);
    ctx.restore();
    trace(ctx, V, true);
    ctx.strokeStyle = rgba('#ffffff', 0.75);
    ctx.lineWidth = lw;
    ctx.lineJoin = 'miter';
    ctx.stroke();
  }

  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        folded(ctx, crease(Q, o), c, o.seed || 1, o.char ? 2 : 2.5);
      },
      stroke(ctx, D, o, c, w) {
        if (o.pencil) {
          ctx.setLineDash([18, 8, 4, 8]); // a fold line, as in a diagram
          K.line(ctx, D);
          ctx.strokeStyle = c;
          ctx.lineWidth = w;
          ctx.stroke();
          return ctx.setLineDash([]);
        }
        const A = K.along(D, Math.max(30, w * 2.2)),
          last = D[D.length - 1],
          dark = K.mx(c, INK, 0.22);
        A.push([last[0], last[1], A.length ? A[A.length - 1][2] : 0]);
        for (let pass = 0; pass < 2; pass++)
          for (let i = 1; i < A.length; i++) {
            const p = A[i - 1],
              q = A[i],
              a = Math.atan2(q[1] - p[1], q[0] - p[0]) + PI / 2,
              nx = (Math.cos(a) * w) / 2,
              ny = (Math.sin(a) * w) / 2,
              k = i & 1 ? 0.5 : -0.5; // each panel leans the other way
            ctx.beginPath();
            ctx.moveTo(p[0] - nx + (pass ? 0 : 8), p[1] - ny + (pass ? 0 : 11));
            ctx.lineTo(q[0] - nx * (1 + k * 0.3) + (pass ? 0 : 8), q[1] - ny * (1 + k * 0.3) + (pass ? 0 : 11));
            ctx.lineTo(q[0] + nx * (1 + k * 0.3) + (pass ? 0 : 8), q[1] + ny * (1 + k * 0.3) + (pass ? 0 : 11));
            ctx.lineTo(p[0] + nx + (pass ? 0 : 8), p[1] + ny + (pass ? 0 : 11));
            ctx.closePath();
            ctx.fillStyle = pass ? (i & 1 ? c : dark) : SHADOW;
            ctx.fill();
          }
      },
      dot(ctx, x, y, r, o, c) {
        const n = r < 16 ? 4 : 8,
          rot = ((o.seed || 1) * 0.7) % TAU,
          tones = [c, K.mx(c, INK, 0.2), K.mx(c, '#ffffff', 0.3), K.mx(c, INK, 0.1)];
        if (r >= 16) {
          ctx.fillStyle = SHADOW;
          trace(ctx, pts.poly(x + 9, y + 12, r, n, rot), true);
          ctx.fill();
        }
        for (let i = 0; i < n; i++) {
          const a0 = rot + (i / n) * TAU,
            a1 = rot + ((i + 1) / n) * TAU;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(a0) * r, y + Math.sin(a0) * r);
          ctx.lineTo(x + Math.cos(a1) * r, y + Math.sin(a1) * r);
          ctx.closePath();
          ctx.fillStyle = tones[i % 4];
          ctx.fill();
        }
      },
    },
    { fill: () => P.colors[0], line: () => (cur.dark ? P.paper : INK), grow: R.ease.outBack },
  );

  /** The table: graded paper and a range of folded peaks, one plate per mood. */
  const table = M =>
    R.sprite('origami:table:' + M.key + M.top + M.bottom + M.hue, W, H, c => {
      const r = rng(R.hashStr(M.key) + 21);
      c.fillStyle = R.grad.linear(c, 0, 0, 0, H, [M.top, M.bottom]);
      c.fillRect(0, 0, W, H);
      // the sheet itself has been folded and opened again: a crease pattern of triangles, each facet a shade off its
      // neighbour, a thin lit crease between them
      const q = rng(R.hashStr(M.key) + 55),
        cell = 216,
        cols = Math.ceil(W / cell) + 1,
        rows = Math.ceil(H / (cell * 0.87)) + 1,
        V = [];
      for (let j = 0; j <= rows; j++) {
        V.push([]);
        for (let i = 0; i <= cols; i++) V[j].push([(i - (j & 1 ? 0.5 : 0)) * cell + q.range(-26, 26), j * cell * 0.87 + q.range(-26, 26)]);
      }
      const facet = (a, b, d) => {
        const y = (a[1] + b[1] + d[1]) / 3,
          k = q.range(-1, 1);
        c.fillStyle = K.mx(K.mx(M.top, M.bottom, clamp(y / H)), k < 0 ? (M.dark ? '#000000' : INK) : '#ffffff', Math.abs(k) * (M.dark ? 0.16 : k < 0 ? 0.07 : 0.3));
        c.beginPath();
        c.moveTo(a[0], a[1]);
        c.lineTo(b[0], b[1]);
        c.lineTo(d[0], d[1]);
        c.closePath();
        c.fill();
        c.stroke();
      };
      c.lineWidth = 2;
      c.strokeStyle = rgba('#ffffff', M.dark ? 0.07 : 0.42);
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const o = j & 1;
          facet(V[j][i], V[j][i + 1], V[j + 1][i + (o ? 0 : 1)]);
          facet(V[j][i + (o ? 1 : 0)], V[j + 1][i], V[j + 1][i + 1]);
        }
      for (let i = 0; i < 6; i++) {
        const x = (i / 5) * W + r.range(-90, 90),
          w = r.range(330, 560),
          top = r.range(1040, 1420),
          ridge = x + r.range(-0.2, 0.2) * w,
          base = H + 20,
          col = K.mx(M.hue, M.dark ? INK : P.paper, 0.25 + (i % 3) * 0.14);
        c.fillStyle = K.mx(col, '#ffffff', 0.16);
        c.beginPath();
        c.moveTo(x - w / 2, base);
        c.lineTo(ridge, top);
        c.lineTo(ridge + r.range(-40, 40), base);
        c.fill();
        c.fillStyle = K.mx(col, INK, 0.16);
        c.beginPath();
        c.moveTo(ridge, top);
        c.lineTo(x + w / 2, base);
        c.lineTo(ridge + r.range(-40, 40), base);
        c.fill();
      }
      c.fillStyle = R.grad.linear(c, 0, H - 380, 0, H, [rgba(M.bottom, 0), rgba(M.bottom, 0.5)]);
      c.fillRect(0, H - 380, W, 380);
    });

  const drawOri = K.mascot({
    paint,
    body: 'gem',
    smooth: false,
    col: () => ({
      body: P.colors[0],
      limb: K.mx(P.colors[0], INK, 0.35),
      hand: P.paper,
      foot: K.mx(P.colors[0], INK, 0.35),
      ink: INK,
      white: '#ffffff',
    }),
    shadow: SHADOW,
    squash: 0.5,
    arm: 22,
    face: { y: -238, size: 1.25, mouthY: 34 },
    back(ctx, g, api) {
      api.fill(
        [
          [84, -96],
          [214, -168 + g.sway * 60],
          [150, -60],
        ],
        K.mx(P.colors[0], '#ffffff', 0.2),
        { smooth: false, seed: 41 },
      ); // tail
    },
    extra(ctx, g, api) {
      for (const s of [-1, 1])
        api.fill(
          [
            [s * 40, -336],
            [s * 122, -404 - g.p.perk * 18],
            [s * 124, -262],
          ],
          K.mx(P.colors[0], INK, 0.12),
          { smooth: false, seed: 44 + s },
        ); // ears
      api.fill(
        [
          [-66, -214],
          [0, -150],
          [66, -214],
          [0, -196],
        ],
        P.paper,
        { smooth: false, seed: 47 },
      ); // white muzzle
    },
  });

  R.style({
    id: 'origami',
    requires: ['kit'],
    palette: P,
    fonts: { display: 'Josefin Sans', body: 'Josefin Sans' },
    contrast: () => (cur.dark ? P.paper : INK),
    blank: ctx => {
      ctx.fillStyle = P.paper;
      ctx.fillRect(0, 0, W, H);
    },

    background(ctx, S) {
      const M = (cur.M = K.mood(S, P));
      cur.dark = M.dark;
      ctx.drawImage(table(M), 0, 0);
    },

    /** Paper tooth and a soft falloff toward the corners. */
    texture(ctx) {
      K.grain(ctx, { amount: 0.07, dark: '#5a4a3a', light: '#ffffff' });
      K.vignette(ctx, K.mx(P.ink, '#201030', 0.5), 0.2, 0.4, 0.74);
    },

    /** Paper birds: two triangles each, crossing the upper sky with a slow wing beat. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const r = S.rng('birds');
      for (let i = 0; i < 5; i++) {
        const col = r.pick(P.colors),
          s = r.range(22, 40),
          x = ((r.range(0, W) + S.T * r.range(18, 36)) % (W + 200)) - 100,
          y = r.range(470, 720) + Math.sin(S.T * 0.7 + i) * 16,
          flap = Math.sin(S.T * 4 + i * 1.3);
        if (t < 0.4 + i * 0.25) continue;
        for (const side of [0, 1]) {
          ctx.beginPath();
          ctx.moveTo(x - s, y);
          ctx.lineTo(x + s, y);
          ctx.lineTo(x - s * 0.1, y + (side ? s * 0.5 : -s * (0.5 + flap * 0.5)));
          ctx.closePath();
          ctx.fillStyle = side ? K.mx(col, INK, 0.25) : col;
          ctx.fill();
        }
      }
    },

    character: { name: 'Ori', draw: drawOri, poses: R.POSES },

    titleStyle: {
      font: 'display',
      weight: 700,
      size: 104,
      lineHeight: 1.12,
      effect: 'slide',
      stagger: 0.08,
      dur: 0.5,
      color: INK,
      accent: P.accent,
      y: 330,
      maxWidth: 880,
      /** Emphasised words sit on a strip of paper with one corner folded over. */
      paint(ctx, w) {
        if (w.em) {
          const x0 = w.x - 16,
            x1 = w.x + w.w + 16,
            y0 = w.y - w.size * 0.56,
            y1 = w.y + w.size * 0.44;
          ctx.fillStyle = SHADOW;
          ctx.fillRect(x0 + 7, y0 + 10, x1 - x0, y1 - y0);
          ctx.fillStyle = P.accent;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1 - 26, y0);
          ctx.lineTo(x1, y0 + 26);
          ctx.lineTo(x1, y1);
          ctx.lineTo(x0, y1);
          ctx.fill();
          ctx.fillStyle = K.mx(P.accent, '#ffffff', 0.45);
          ctx.beginPath();
          ctx.moveTo(x1 - 26, y0);
          ctx.lineTo(x1, y0 + 26);
          ctx.lineTo(x1 - 26, y0 + 26);
          ctx.fill();
        }
        ctx.fillStyle = w.em ? '#ffffff' : cur.dark ? P.paper : INK;
        ctx.fillText(w.text, w.x, w.y + w.size * 0.04);
      },
    },
    captionStyle: { chip: rgba(INK, 0.93), color: P.paper, highlight: P.colors[2], activeColor: INK, weight: 700 },

    transition: { type: 'blinds', duration: 0.85, ease: 'ioCubic', slats: 6, vertical: true },

    sfxPalette: {
      signature: ['paperRustle', 'click', 'chime'],
      transition: { fx: 'paperRustle', gain: 0.7 },
      title: { fx: 'click', gain: 0.45 },
      accent: { fx: 'chime', gain: 0.4 },
      reverb: { size: 1.0, wet: 0.1 },
      tone: 1,
      mood: 'calm',
    },

    paint,
  });
})(window.Reel);
