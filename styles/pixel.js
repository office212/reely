/*!
 * styles/pixel.js — pixel art on a 90 × 160 grid
 * ─────────────────────────────────────────────────────────────────────────────
 * One pixel is twelve points wide. Every shape a scene draws is rasterised onto
 * the frame's own pixel grid — whatever transform it arrives under — with a
 * one-pixel dark outline, a shadow band along its foot and a highlight on its
 * shoulder. Skies are banded and dithered, clouds move a pixel at a time.
 * Character: Bit.
 */
(function (R) {
  'use strict';
  const { W, H, clamp, rgba, pts, bbox, rng, noise } = R,
    K = R.kit;

  const P = K.palette({
    paper: '#f4f0e0',
    ink: '#1d1b2e',
    accent: '#ff4f6d',
    colors: ['#ff4f6d', '#3cb4f0', '#ffd23f', '#5ed07a', '#3b3170', '#ff9e4a'],
  });
  const C = 12, // one pixel
    INK = P.ink,
    cur = { dark: false, M: null };
  const snap = v => Math.floor(v / C) * C;

  /** Scene coordinates → frame coordinates, so the grid never tilts, scales or drifts with the scene. */
  function toFrame(ctx, Q) {
    const m = ctx.getTransform(),
      s = ctx.__scale || R.state.scale || 1;
    return Q.map(p => [(m.a * p[0] + m.c * p[1] + m.e) / s, (m.b * p[0] + m.d * p[1] + m.f) / s]);
  }
  function onGrid(ctx, draw) {
    const s = ctx.__scale || R.state.scale || 1;
    ctx.save();
    ctx.setTransform(s, 0, 0, s, 0, 0);
    draw();
    ctx.restore();
  }
  /** Rows of pixels whose centres lie inside polygon Q: [[row, firstCol, lastCol], …]. */
  function spans(Q) {
    const b = bbox(Q),
      out = [];
    for (let r = Math.floor(b[1] / C); r <= Math.floor((b[1] + b[3]) / C); r++) {
      const y = (r + 0.5) * C,
        xs = [];
      for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) {
        const a = Q[i],
          q = Q[j];
        if (a[1] > y !== q[1] > y) xs.push(a[0] + ((y - a[1]) / (q[1] - a[1])) * (q[0] - a[0]));
      }
      xs.sort((u, v) => u - v);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.ceil(xs[k] / C - 0.5),
          c1 = Math.floor(xs[k + 1] / C - 0.5);
        if (c1 >= c0) out.push([r, c0, c1]);
      }
    }
    return out;
  }
  /** Outline, body, foot shadow, shoulder highlight. */
  function blit(ctx, rows, c, flat) {
    if (!rows.length) return;
    const r0 = rows[0][0],
      r1 = rows[rows.length - 1][0],
      n = r1 - r0 + 1;
    ctx.fillStyle = INK;
    for (const [r, a, b] of rows) {
      ctx.fillRect((a - 1) * C, r * C, (b - a + 3) * C, C);
      ctx.fillRect(a * C, (r - 1) * C, (b - a + 1) * C, C * 3);
    }
    ctx.fillStyle = c;
    for (const [r, a, b] of rows) ctx.fillRect(a * C, r * C, (b - a + 1) * C, C);
    if (flat || n < 4) return;
    const shade = K.mx(c, INK, 0.3),
      foot = r1 - Math.max(0, Math.round(n * 0.22) - 1);
    ctx.fillStyle = shade;
    for (const [r, a, b] of rows) {
      if (r >= foot) ctx.fillRect(a * C, r * C, (b - a + 1) * C, C);
      else if (r === foot - 1)
        for (let x = a + ((r + a) & 1); x <= b; x += 2) ctx.fillRect(x * C, r * C, C, C); // one dithered row
      else if (b - a > 3) ctx.fillRect(b * C, r * C, C, C);
    }
    ctx.fillStyle = K.mx(c, '#ffffff', 0.45);
    for (const [r, a, b] of rows) if (r < r0 + Math.max(1, Math.round(n * 0.3)) && b - a > 2) ctx.fillRect((a + 1) * C, r * C, C, C);
  }

  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        const F = toFrame(ctx, o.smooth ? R.spline.sample(Q, true, 10) : Q);
        onGrid(ctx, () => blit(ctx, spans(F), c, o.flat));
      },
      stroke(ctx, D, o, c, w) {
        const F = toFrame(ctx, D),
          n = o.pencil ? 1 : Math.max(1, Math.round((w * (ctx.getTransform().a / (ctx.__scale || R.state.scale || 1))) / C)),
          cells = new Map();
        for (let i = 1; i < F.length; i++) {
          const steps = Math.max(1, Math.ceil(Math.hypot(F[i][0] - F[i - 1][0], F[i][1] - F[i - 1][1]) / (C / 2)));
          for (let s = 0; s <= steps; s++) {
            const x = Math.floor((F[i - 1][0] + ((F[i][0] - F[i - 1][0]) * s) / steps) / C - (n - 1) / 2),
              y = Math.floor((F[i - 1][1] + ((F[i][1] - F[i - 1][1]) * s) / steps) / C - (n - 1) / 2);
            cells.set(x + ',' + y, [x, y]);
          }
        }
        onGrid(ctx, () => {
          if (!o.pencil) {
            ctx.fillStyle = INK;
            for (const [x, y] of cells.values()) ctx.fillRect((x - 1) * C, (y - 1) * C, (n + 2) * C, (n + 2) * C);
          }
          ctx.fillStyle = c;
          for (const [x, y] of cells.values()) ctx.fillRect(x * C, y * C, n * C, n * C);
        });
      },
      dot(ctx, x, y, r, o, c) {
        const F = toFrame(ctx, pts.ellipse(x, y, r, r, 24));
        onGrid(ctx, () => {
          const rows = spans(F);
          if (rows.length) return blit(ctx, rows, c, r < 20);
          const p = toFrame(ctx, [[x, y]])[0]; // smaller than a pixel: still one pixel
          ctx.fillStyle = c;
          ctx.fillRect(snap(p[0]), snap(p[1]), C, C);
        });
      },
    },
    { fill: () => P.colors[0], line: () => (cur.dark ? P.paper : INK), grow: R.ease.outCubic },
  );

  /** Sky in six dithered bands, a sun or moon, two ranges of stepped hills. One plate per mood. */
  const world = M =>
    R.sprite('pixel:world:' + M.key + M.top + M.bottom + M.hue, W, H, c => {
      const r = rng(R.hashStr(M.key) + 2),
        bands = 6,
        bh = Math.ceil(1380 / bands / C) * C;
      for (let i = 0; i < bands + 1; i++) {
        const col = K.mx(M.top, M.bottom, i / bands);
        c.fillStyle = col;
        c.fillRect(0, i * bh, W, bh + (i === bands ? H : 0));
        if (i) for (let y = 0; y < 2; y++) for (let x = (y & 1) * C; x < W; x += C * 2) c.fillRect(x, i * bh - (y + 1) * C, C, C);
      }
      const sx = snap(r.range(600, 900)), // sun or moon
        sy = snap(r.range(420, 560));
      c.fillStyle = M.dark ? P.paper : K.mx(P.colors[2], '#ffffff', 0.35);
      for (const [row, a, b] of spans(pts.ellipse(sx, sy, 92, 92, 24))) c.fillRect(a * C, row * C, (b - a + 1) * C, C);
      for (let k = 0; k < 2; k++) {
        const col = K.mx(M.hue, INK, (M.dark ? 0.55 : 0.25) + k * 0.2);
        let h = r.range(80, 200);
        for (let x = 0; x < W; x += C * 2) {
          h = clamp(h + r.pick([-2, -1, 0, 0, 1, 2]) * C, 40, 260);
          c.fillStyle = col;
          c.fillRect(x, snap(R.aspect.y(1520) + k * 150 - h), C * 2, H);
          c.fillStyle = K.mx(col, '#ffffff', 0.2);
          c.fillRect(x, snap(R.aspect.y(1520) + k * 150 - h), C * 2, C);
        }
      }
    });

  /** Eyes and mouth as blocks of pixels (the shared face would be drawn in curves). */
  function face(ctx, g, api) {
    const open = g.eyes !== 'closed' && g.eyes !== 'happy',
      lx = Math.round(g.p.lookX) * C,
      v = R.talking && R.talking(), // lip-sync (modules/kinetic.js): the pose mouth nearest the viseme, as tall as the voice is loud
      m = v ? R.mouthName(v) : g.p.mouth;
    for (const s of [-1, 1])
      api.fill(pts.roundRect(s * 42 - 14 + lx, open ? -268 : -248, 28, open ? (g.eyes === 'wide' ? 44 : 32) : 12, 0, 1), INK, {
        smooth: false,
        flat: true,
        raw: true,
      });
    const w = m === 'grin' ? 76 : m === 'o' ? 26 : 52,
      h = v ? (v.shape === 'closed' ? 12 : 12 + 4 * Math.round(v.open * 5)) : m === 'open' || m === 'o' || m === 'grin' ? 28 : 12;
    api.fill(pts.roundRect(-w / 2 + lx, -206, w, h, 0, 1), m === 'flat' ? INK : P.accent, { smooth: false, flat: true, raw: true });
    if (m === 'smile')
      for (const s of [-1, 1]) api.fill(pts.roundRect(s * 32 - 6 + lx, -218, 12, 12, 0, 1), P.accent, { smooth: false, flat: true, raw: true });
  }
  const drawBit = K.mascot({
    paint,
    body: 'box',
    smooth: false,
    rigid: true,
    shadow: false,
    col: () => ({ body: P.colors[1], limb: INK, arm: P.colors[1], hand: P.colors[2], foot: P.colors[0], ink: INK, white: '#ffffff' }),
    face: false,
    arm: 24,
    hand: 16,
    extra(ctx, g, api) {
      api.fill(pts.roundRect(-74, -296, 148, 116, 0, 1), '#ffffff', { smooth: false, flat: true, raw: true }); // the screen
      face(ctx, g, api);
      api.fill(pts.roundRect(-12, -372 - g.p.perk * 12, 24, 52, 0, 1), INK, { smooth: false, flat: true, raw: true }); // aerial
      api.dot(0, -384 - g.p.perk * 12, 16, P.accent);
    },
  });

  R.style({
    id: 'pixel',
    requires: ['kit'],
    palette: P,
    fonts: { display: 'Pixelify Sans', body: 'Silkscreen' },
    contrast: () => (cur.dark ? P.paper : INK),
    blank: ctx => {
      ctx.fillStyle = INK;
      ctx.fillRect(0, 0, W, H);
    },

    background(ctx, S) {
      const M = (cur.M = K.mood(S, P));
      cur.dark = M.dark;
      ctx.drawImage(world(M), 0, 0);
      const r = S.rng('sky');
      if (M.dark) {
        ctx.fillStyle = P.paper; // stars that blink a whole pixel at a time
        for (let i = 0; i < 46; i++) {
          const x = snap(r.range(0, W)),
            y = snap(r.range(0, 1150)),
            ph = r();
          if ((Math.floor(S.T * 1.5 + ph * 7) + i) % 4) ctx.fillRect(x, y, C, C);
        }
        return;
      }
      ctx.fillStyle = rgba('#ffffff', 0.85); // clouds step across, one pixel at a time
      for (let i = 0; i < 4; i++) {
        const y = snap(r.range(220, 900)),
          w = r.int(8, 14),
          x = snap(((r.range(0, W) + S.T * r.range(8, 20)) % (W + 300)) - 200);
        ctx.fillRect(x, y, w * C, 2 * C);
        ctx.fillRect(x + 2 * C, y - C, (w - 5) * C, C);
        ctx.fillRect(x + 4 * C, y - 2 * C, (w - 9) * C, C);
      }
    },

    /** The pixel grid itself, faint, so even flat areas read as pixels. */
    texture(ctx) {
      ctx.fillStyle = K.pattern(ctx, 'pixel:grid', C, C, c => {
        c.fillStyle = 'rgba(0,0,20,.07)';
        c.fillRect(C - 1, 0, 1, C);
        c.fillRect(0, C - 1, C, 1);
      });
      ctx.fillRect(0, 0, W, H);
    },

    /** Plus-shaped sparkles that blink in the margins. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const r = S.rng('sparkle');
      for (let i = 0; i < 12; i++) {
        const x = snap(r() < 0.5 ? r.range(R.aspect.x(50), R.aspect.x(230)) : r.range(R.aspect.x(850), R.aspect.x(1030))),
          y = snap(r.range(R.aspect.y(540), R.aspect.y(1480))),
          col = r.pick(P.colors),
          ph = r.int(0, 5);
        if (t < 0.5 + i * 0.12 || (Math.floor(S.T * 3) + ph) % 6 > 2) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x - C, y, C * 3, C);
        ctx.fillRect(x, y - C, C, C * 3);
      }
    },

    character: { name: 'Bit', draw: drawBit, poses: R.POSES },
    aspects: ['9:16', '16:9', '1:1'], // the frames it draws (//@aspect): its world is laid out from W, H and the aspect map

    titleStyle: {
      font: 'display',
      weight: 700,
      size: 104,
      lineHeight: 1.1,
      effect: 'slide',
      stagger: 0.08,
      dur: 0.4,
      color: '#ffffff',
      accent: P.colors[2],
      y: 330,
      maxWidth: 900,
      /** Blocky outline from eight hard copies, then a two-pixel drop. */
      paint(ctx, w) {
        ctx.fillStyle = INK;
        for (const [dx, dy] of [[-6, 0], [6, 0], [0, -6], [0, 6], [-6, -6], [6, -6], [-6, 6], [6, 6], [6, 18], [0, 18], [-6, 18]]) ctx.fillText(w.text, w.x + dx, w.y + dy); // prettier-ignore
        ctx.fillStyle = w.em ? P.colors[2] : '#ffffff';
        ctx.fillText(w.text, w.x, w.y);
      },
    },
    captionStyle: { chip: rgba(INK, 0.96), color: '#ffffff', highlight: P.colors[2], activeColor: INK, weight: 700, word: { upper: true, outline: 0.2 } },

    transition: { type: 'pixels', duration: 0.8, ease: 'linear', cell: 60 },

    sfxPalette: {
      signature: ['bloop', 'click', 'zap'],
      transition: { fx: 'zap', gain: 0.5 },
      title: { fx: 'bloop', gain: 0.45 },
      accent: { fx: 'click', gain: 0.55 },
      reverb: { size: 0.6, wet: 0.05 },
      tone: 1.15,
      mood: 'playful',
    },

    paint,
  });
})(window.Reel);
