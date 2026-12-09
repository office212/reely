/*!
 * styles/halftone.js — vintage comic print: Ben-Day dots and bold ink
 * ─────────────────────────────────────────────────────────────────────────────
 * Four-colour letterpress on cheap paper. Every shape is a flat colour plate,
 * printed a little off-register, shaded with a 45° screen of dots along its
 * lower-right edge and closed with a heavy black outline. The page behind is a
 * big halftone gradient; speed lines crowd in when a beat gets loud.
 * Character: Zap.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, rgba, pts, shapes, rng } = R,
    K = R.kit;

  const P = K.palette({
    paper: '#f6ecd2',
    ink: '#1b1a1f',
    accent: '#e4372e',
    colors: ['#e4372e', '#2f80c2', '#f7c531', '#3aa76d', '#2a2c6c', '#f08bb1'],
  });
  const INK = P.ink,
    cur = { dark: false, M: null, q: 0 };
  const SCREEN = PI / 4;

  /** Colour plate → dot shading on the lower-right edge → key line. `path()` rebuilds the outline. */
  function plate(ctx, path, c, b, lw, o) {
    ctx.save(); // the colour plate lands a few points off the key plate
    ctx.translate(5, 4);
    path();
    ctx.fillStyle = c;
    ctx.fill();
    ctx.restore();
    path();
    ctx.save();
    ctx.clip();
    const gap = b.r > 150 ? 17 : 13;
    ctx.save();
    ctx.translate(b.cx, b.cy);
    ctx.rotate(SCREEN);
    ctx.fillStyle = K.dots(ctx, K.mx(c, INK, 0.5), gap, gap * 0.33);
    ctx.fillRect(-b.r * 1.6, -b.r * 1.6, b.r * 3.2, b.r * 3.2);
    ctx.restore();
    ctx.translate(-(b.w * 0.13 + 7), -(b.h * 0.13 + 7)); // the lit part is plain colour again
    path();
    ctx.fillStyle = c;
    ctx.fill();
    ctx.restore();
    path();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();
    if (o.char || b.r < 60) return;
    ctx.strokeStyle = rgba('#ffffff', 0.85); // one hard highlight tick, upper left
    ctx.lineWidth = Math.max(4, b.r * 0.045);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(b.cx, b.cy, b.r * 0.62, PI * 1.12, PI * 1.34);
    ctx.stroke();
  }

  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        plate(ctx, () => K.path(ctx, Q, o), c, K.box(Q), o.char ? 7 : 8.5, o);
      },
      stroke(ctx, D, o, c, w) {
        K.line(ctx, D);
        ctx.strokeStyle = INK;
        if (o.pencil) {
          ctx.lineWidth = w;
          return ctx.stroke();
        }
        ctx.lineWidth = w + 9;
        ctx.stroke();
        ctx.strokeStyle = c;
        ctx.lineWidth = Math.max(2, w - 2);
        ctx.stroke();
      },
      dot(ctx, x, y, r, o, c) {
        if (r < 11) {
          shapes.circle(ctx, x, y, r);
          ctx.fillStyle = c;
          ctx.fill();
          ctx.strokeStyle = INK;
          ctx.lineWidth = Math.min(4, r * 0.5);
          return ctx.stroke();
        }
        plate(ctx, () => shapes.circle(ctx, x, y, r), c, { cx: x, cy: y, w: r * 2, h: r * 2, r }, clamp(r * 0.12, 4, 8.5), o);
      },
    },
    { fill: () => P.colors[0], line: () => INK },
  );

  /** The page: paper tinted by the mood under one big halftone gradient, printed once per mood. */
  const page = M =>
    R.sprite('halftone:page:' + M.key + M.top + M.hue, W, H, c => {
      c.fillStyle = M.dark ? K.mx(M.top, INK, 0.2) : K.mx(P.paper, M.top, 0.55);
      c.fillRect(0, 0, W, H);
      c.fillStyle = M.dark ? K.mx(M.hue, P.paper, 0.2) : K.mx(M.hue, P.paper, 0.15);
      c.globalAlpha = M.dark ? 0.5 : 0.62;
      const gap = 30,
        cx = W / 2,
        cy = 760;
      c.beginPath();
      for (let j = -40, row = 0; j < 110; j++, row++)
        for (let i = -40; i < 80; i++) {
          const u = i * gap + (row & 1 ? gap / 2 : 0),
            v = j * gap * 0.5,
            x = cx + u,
            y = v + 400;
          if (x < -gap || x > W + gap || y < -gap || y > H + gap) continue;
          const burst = clamp(1 - Math.hypot(x - cx, y - cy) / 760), // clear in the middle of the page, dense at the foot
            k = clamp((y - 520) / 1500) * 0.95 + clamp((330 - y) / 700) * 0.5,
            r = gap * 0.36 * clamp(k * (1 - burst * 0.75) + 0.06);
          if (r > 0.9) {
            c.moveTo(x + r, y);
            c.arc(x, y, r, 0, TAU);
          }
        }
      c.fill();
      c.globalAlpha = 1;
      c.strokeStyle = INK; // panel border, hand-ruled
      c.lineWidth = 10;
      c.lineJoin = 'round';
      c.strokeRect(24, 24, W - 48, H - 48);
    });

  const drawZap = K.mascot({
    paint,
    body: 'bean',
    col: () => ({
      body: P.colors[0],
      belly: K.mx(P.colors[0], '#ffffff', 0.45),
      limb: INK,
      arm: P.colors[0],
      hand: P.colors[2],
      foot: P.colors[1],
      ink: INK,
      white: '#ffffff',
      cheek: P.colors[5],
    }),
    shadow: 'rgba(0,0,0,.2)',
    squash: 1.8,
    face: { y: -246 },
    extra(ctx, g, api) {
      api.fill(pts.star(0, -136, 34, 15, 5), P.colors[2], { smooth: false, seed: 21 }); // chest emblem
      const k = g.sway * 30; // cowlick
      api.line(
        [
          [-10, -330],
          [k, -372],
          [26 + k, -350],
        ],
        INK,
        7,
      );
    },
  });

  R.style({
    id: 'halftone',
    requires: ['kit'],
    palette: P,
    fonts: { display: 'Bangers', body: 'Comic Neue' },
    contrast: () => (cur.dark ? P.paper : INK),
    blank: ctx => {
      ctx.fillStyle = P.paper;
      ctx.fillRect(0, 0, W, H);
    },

    background(ctx, S) {
      const M = (cur.M = K.mood(S, P));
      cur.dark = M.dark;
      ctx.drawImage(page(M), 0, 0);
    },

    texture(ctx) {
      K.grain(ctx, { amount: 0.13, dark: '#4a3212', light: '#fff7dd', coarse: 2 });
      K.vignette(ctx, '#6b4310', 0.2, 0.36, 0.7);
    },

    /** Speed lines crowd in from the edges on loud beats; quiet beats get a few ink sparkles. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const e = S.beat ? S.beat.intensity : 0.5,
        boil = Math.floor(S.T * 10),
        r = rng(S.seed('lines') + boil),
        cx = W / 2,
        cy = 900;
      ctx.fillStyle = cur.dark ? P.paper : INK;
      if (e > 0.6) {
        ctx.globalAlpha *= clamp((e - 0.6) * 2.2) * clamp(t * 2);
        ctx.beginPath();
        for (let i = 0; i < 46; i++) {
          const a = r() * TAU,
            r0 = r.range(500, 700),
            wdt = r.range(0.006, 0.02);
          ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 1.7);
          ctx.lineTo(cx + Math.cos(a - wdt) * 1500, cy + Math.sin(a - wdt) * 1900);
          ctx.lineTo(cx + Math.cos(a + wdt) * 1500, cy + Math.sin(a + wdt) * 1900);
        }
        ctx.fill();
        return;
      }
      const q = S.rng('sparks');
      for (let i = 0; i < 7; i++) {
        const x = q() < 0.5 ? q.range(70, 230) : q.range(850, 1010),
          y = q.range(520, 1500),
          s = q.range(12, 26) * (0.75 + 0.25 * Math.sin(S.T * 3 + i * 2)),
          at = 0.6 + q() * 2;
        if (t < at) continue;
        R.shapes.sparkle(ctx, x, y, s, 5);
        ctx.fill();
      }
    },

    character: { name: 'Zap', draw: drawZap, poses: R.POSES },
    aspects: ['9:16', '16:9', '1:1'], // the frames it draws (//@aspect): its world is laid out from W, H and the aspect map

    titleStyle: {
      font: 'display',
      weight: 400,
      size: 132,
      lineHeight: 1.04,
      effect: 'pop',
      stagger: 0.07,
      dur: 0.5,
      color: P.colors[2],
      accent: '#ffffff',
      y: 330,
      maxWidth: 900,
      /** Comic lettering: yellow (or white) with a thick key line and a red drop block. */
      paint(ctx, w) {
        R.type.paintWord(ctx, w.text, w.x, w.y, {
          color: w.em ? '#ffffff' : P.colors[2],
          stroke: { color: INK, width: w.size * 0.14 },
          shadow: { color: P.accent, dx: w.size * 0.06, dy: w.size * 0.08 },
        });
      },
    },
    captionStyle: { chip: rgba(INK, 0.95), color: P.paper, highlight: P.colors[2], activeColor: INK, weight: 700, word: { upper: true, outline: 0.2 } },

    transition: { type: 'dots', duration: 0.8, ease: 'ioCubic', gap: 72 },

    sfxPalette: {
      signature: ['pop', 'boing', 'zap'],
      transition: { fx: 'whoosh', gain: 0.7 },
      title: { fx: 'pop', gain: 0.5 },
      accent: { fx: 'boing', gain: 0.45 },
      reverb: { size: 0.8, wet: 0.08 },
      tone: 1.05,
      mood: 'playful',
    },

    paint,
  });
})(window.Reel);
