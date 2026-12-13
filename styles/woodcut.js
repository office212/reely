/*!
 * styles/woodcut.js — relief print cut in wood
 * ─────────────────────────────────────────────────────────────────────────────
 * One black key block over one or two flat colour blocks, pulled by hand on
 * cream paper. Outlines are knife-cut and angular; shade is a rank of gouge
 * lines that thin toward the light; solid ink shows the grain of the plank
 * and the paper through it. Character: Burl.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, rgba, pts, shapes, rng } = R,
    K = R.kit;

  const P = K.palette({
    paper: '#f1e6cc',
    ink: '#1c1712',
    accent: '#b8402a',
    colors: ['#b8402a', '#3f6f7a', '#d9a441', '#6e8b4e', '#2a2f45', '#c98a6b'],
  });
  const INK = P.ink,
    cur = { dark: false, M: null };
  /** Colour blocks are few and earthy: every colour is taken a step toward the paper. */
  const tone = c => K.tint(c, P.paper, 0.18);

  /** Gouge lines: black hatching that tapers from heavy to nothing, as cut with a V-tool. */
  const gouge = (ctx, c) =>
    K.pattern(ctx, 'wood:gouge:' + c, 320, 13, (g, w, h) => {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, h / 2 - 4.2);
      g.lineTo(w * 0.72, h / 2 - 0.4);
      g.lineTo(w * 0.72, h / 2 + 0.4);
      g.lineTo(0, h / 2 + 4.2);
      g.fill();
    });
  /** Knife-cut outline: the smooth path broken into short straight facets. */
  const facets = (Q, o, step) => K.wobble(R.spline.sample(Q, true, step), 2.6, (o.seed || 1) + 3);

  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        const b = K.box(Q),
          F = facets(Q, o, o.smooth ? 30 : 60);
        R.trace(ctx, F, true);
        ctx.fillStyle = c;
        ctx.fill();
        ctx.save(); // shade side: a rank of gouges from the lower right, thinning toward the light
        ctx.clip();
        ctx.translate(b.cx + b.r * 1.15, b.cy + b.r * 1.15);
        ctx.rotate(PI * 1.25);
        ctx.fillStyle = gouge(ctx, K.mx(INK, c, 0.08));
        ctx.fillRect(0, -b.r * 2.4, b.r * 3.3, b.r * 4.8);
        ctx.restore();
        R.trace(ctx, F, true);
        ctx.strokeStyle = INK;
        ctx.lineWidth = o.char ? 8 : 10;
        ctx.lineJoin = 'miter';
        ctx.miterLimit = 3;
        ctx.stroke();
      },
      stroke(ctx, D, o, c, w) {
        const lw = o.pencil ? Math.max(4, w) : w;
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'miter';
        K.line(ctx, D);
        ctx.strokeStyle = INK;
        ctx.lineWidth = lw + (o.pencil ? 0 : 7);
        ctx.stroke();
        if (o.pencil) return;
        ctx.strokeStyle = c;
        ctx.lineWidth = Math.max(2, lw - 3);
        ctx.stroke();
        ctx.strokeStyle = INK; // chatter marks across the band
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (const [x, y, a] of K.along(D, 26, 13)) {
          const nx = Math.cos(a + PI / 2) * lw * 0.42,
            ny = Math.sin(a + PI / 2) * lw * 0.42;
          ctx.moveTo(x - nx, y - ny);
          ctx.lineTo(x + nx * 0.2, y + ny * 0.2);
        }
        ctx.stroke();
      },
      dot(ctx, x, y, r, o, c) {
        if (r < 12) {
          shapes.circle(ctx, x, y, r);
          ctx.fillStyle = INK;
          return ctx.fill();
        }
        const F = facets(pts.ellipse(x, y, r, r, 20), o, 40);
        R.trace(ctx, F, true);
        ctx.fillStyle = c;
        ctx.fill();
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = INK; // concentric cuts on the shade side
        ctx.lineWidth = clamp(r * 0.05, 2.5, 5);
        for (let i = 1; i <= 3; i++) {
          ctx.beginPath();
          ctx.arc(x, y, r * (1 - i * 0.18), -0.1, PI * 0.62);
          ctx.stroke();
        }
        ctx.restore();
        R.trace(ctx, F, true);
        ctx.strokeStyle = INK;
        ctx.lineWidth = clamp(r * 0.13, 5, 10);
        ctx.lineJoin = 'miter';
        ctx.stroke();
      },
    },
    { fill: () => tone(P.colors[0]), line: () => INK, tone, grow: R.ease.outCubic },
  );

  /** The sheet: paper, one colour block for the sky, radiating cuts, a black ground with white cuts. One print per mood. */
  const print = M =>
    R.sprite('woodcut:print:' + M.key + M.top + M.hue, W, H, c => {
      const r = rng(R.hashStr(M.key) + 3),
        sky = M.dark ? K.mx(M.top, INK, 0.25) : K.mx(P.paper, M.hue, 0.42);
      c.fillStyle = P.paper;
      c.fillRect(0, 0, W, H);
      c.fillStyle = sky; // the colour block stops short of the deckle edge
      c.fillRect(44, 44, W - 88, H - 88);
      c.save();
      c.beginPath();
      c.rect(44, 44, W - 88, H - 88);
      c.clip();
      // the sun or moon disc with radiating cuts stands to one side of the stage: in the middle it sat right behind the
      // hero, and a moon or a globe drawn there read as an eclipse of the sky's own disc
      const side = r.range(0, 1) < 0.5,
        cx = side ? r.range(150, 250) : r.range(830, 930),
        cy = r.range(520, 700);
      c.strokeStyle = M.dark ? rgba(P.paper, 0.5) : rgba(INK, 0.5);
      c.lineCap = 'butt';
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * TAU,
          r0 = 230 + (i % 2) * 60,
          r1 = r0 + r.range(160, 520);
        c.lineWidth = i % 2 ? 3 : 6;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        c.stroke();
      }
      c.fillStyle = M.dark ? P.paper : K.mx(P.paper, P.colors[2], 0.6);
      c.beginPath();
      c.arc(cx, cy, 190, 0, TAU);
      c.fill();
      for (let k = 0; k < 2; k++) {
        // two ranges of hills: a colour block, then solid black with white cuts
        const top = 1360 + k * 190,
          ridge = pts.hill(-40, W + 40, top, 70 - k * 20, H + 40, 5 + k * 3 + (R.hashStr(M.key) % 7), 14);
        R.trace(c, ridge, true);
        c.fillStyle = k ? INK : K.mx(M.hue, INK, M.dark ? 0.55 : 0.3);
        c.fill();
        c.save();
        c.clip();
        c.strokeStyle = k ? rgba(P.paper, 0.85) : rgba(INK, 0.8);
        c.lineWidth = 3;
        for (let i = 0; i < 90; i++) {
          const x = r.range(0, W),
            y = top + r.range(-40, 560),
            len = r.range(30, 110);
          c.beginPath();
          c.moveTo(x, y);
          c.quadraticCurveTo(x + len / 2, y - 12, x + len, y);
          c.stroke();
        }
        c.restore();
      }
      c.restore();
      c.strokeStyle = INK;
      c.lineWidth = 9;
      c.strokeRect(44, 44, W - 88, H - 88);
    });

  const drawBurl = K.mascot({
    paint,
    body: 'pear',
    col: () => ({ body: tone(P.colors[2]), belly: P.paper, limb: INK, hand: INK, ink: INK, white: P.paper }),
    shadow: rgba(INK, 0.9),
    squash: 0.6,
    arm: 20,
    face: { y: -250, size: 1.3, line: 6 },
    extra(ctx, g, api) {
      for (const s of [-1, 1])
        api.fill(
          [
            [s * 44, -388],
            [s * 102, -420 - g.p.perk * 14],
            [s * 96, -352],
          ],
          INK,
          { smooth: false, seed: 30 + s },
        ); // ear tufts
    },
  });

  R.style({
    id: 'woodcut',
    requires: ['kit'],
    palette: P,
    fonts: { display: 'Alfa Slab One', body: 'IM Fell English' },
    contrast: () => (cur.dark ? P.paper : INK),
    blank: ctx => {
      ctx.fillStyle = P.paper;
      ctx.fillRect(0, 0, W, H);
    },

    background(ctx, S) {
      const M = (cur.M = K.mood(S, P));
      cur.dark = M.dark;
      ctx.drawImage(print(M), 0, 0);
    },

    /** Hand-pulled ink: the paper shows through the blacks, the grain of the plank runs down the sheet. */
    texture(ctx) {
      ctx.fillStyle = K.pattern(ctx, 'wood:grain', 256, 512, (c, w, h) => {
        const r = rng(4);
        for (let i = 0; i < 70; i++) {
          c.fillStyle = `rgba(241,230,204,${r.range(0.03, 0.12).toFixed(3)})`;
          c.fillRect(r.range(0, w), 0, r.range(1, 2.6), h);
        }
      });
      ctx.fillRect(0, 0, W, H);
      K.grain(ctx, { amount: 0.2, dark: INK, light: P.paper, coarse: 2 });
    },

    /** Birds cut as single V strokes drift across the sky block. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const r = S.rng('birds');
      ctx.strokeStyle = cur.dark ? P.paper : INK;
      ctx.lineWidth = 5;
      ctx.lineJoin = 'miter';
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const x = ((r.range(0, W) + S.T * r.range(14, 30)) % (W + 120)) - 60,
          y = r.range(480, 760) + Math.sin(S.T * 0.8 + i) * 12,
          s = r.range(14, 24),
          flap = Math.sin(S.T * 5 + i * 1.7) * 6;
        if (Math.abs(x - W / 2) < 300 && t < 2) continue;
        ctx.moveTo(x - s, y - flap);
        ctx.lineTo(x, y + 6);
        ctx.lineTo(x + s, y - flap);
      }
      ctx.stroke();
    },

    character: { name: 'Burl', draw: drawBurl, poses: R.POSES },

    titleStyle: {
      font: 'display',
      weight: 400,
      size: 108,
      lineHeight: 1.1,
      effect: 'slide',
      stagger: 0.08,
      dur: 0.5,
      color: INK,
      accent: P.accent,
      y: 320,
      maxWidth: 880,
      /** Poster wood type: solid black, emphasis in the red block with a white cut behind it. */
      paint(ctx, w) {
        R.type.paintWord(ctx, w.text, w.x, w.y, {
          color: w.em ? P.accent : cur.dark ? P.paper : INK,
          stroke: { color: cur.dark && !w.em ? INK : P.paper, width: w.size * 0.1 },
        });
      },
    },
    captionStyle: { chip: rgba(INK, 0.95), color: P.paper, highlight: K.mx(P.colors[2], P.paper, 0.2), activeColor: INK, weight: 400 },

    transition: { type: 'wipe', duration: 0.8, ease: 'ioQuart', angle: 0, feather: 3, bands: [INK], bandWidth: 70 },

    sfxPalette: {
      signature: ['thud', 'paperRustle', 'click'],
      transition: { fx: 'paperRustle', gain: 0.7 },
      title: { fx: 'thud', gain: 0.45 },
      accent: { fx: 'click', gain: 0.5 },
      reverb: { size: 0.9, wet: 0.08 },
      tone: 0.9,
      mood: 'calm',
    },

    paint,
  });
})(window.Reel);
