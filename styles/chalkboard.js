/*!
 * styles/chalkboard.js — chalk on a dark board
 * ─────────────────────────────────────────────────────────────────────────────
 * A classroom slate in a wooden frame, wiped but never clean. Lines are drawn
 * twice with a porous chalk texture and never quite meet; shapes are filled
 * with a quick diagonal scribble over a smear of dust; everything shimmers on
 * twos like a hand-drawn loop. Character: Dusty.
 */
(function (R) {
  'use strict';
  const { W, H, PI, clamp, rgba, pts, shapes, rng } = R,
    K = R.kit;

  // paper = white chalk, ink = the board
  const P = K.palette({
    paper: '#f5f2e8',
    ink: '#22413a',
    accent: '#ffd866',
    colors: ['#ffffff', '#8fd3ff', '#ffe27a', '#a8e6a1', '#131c1f', '#ffadc6'],
  });
  const CHALK = P.paper,
    YELLOW = R.lift(P.accent, 0.86),
    cur = { board: P.ink, boil: 0 };
  /** Chalk only comes in light sticks: every colour is lifted and dusted with white. */
  const tone = c => K.tint(K.lift(c, 0.8), CHALK, 0.25);

  /** Porous chalk: the colour with a third of it knocked out in specks. */
  const chalk = (ctx, c) =>
    K.pattern(ctx, 'chalk:' + c, 128, 128, (g, w) => {
      g.fillStyle = c;
      g.fillRect(0, 0, w, w);
      g.globalCompositeOperation = 'destination-out';
      const r = rng(19);
      for (let i = 0; i < 2600; i++) {
        g.globalAlpha = r.range(0.25, 0.95);
        g.fillRect(r.range(0, w), r.range(0, w), r.range(1, 3.2), r.range(1, 2.4));
      }
    });
  /** A line gone over twice by hand. */
  function doubled(ctx, D, c, w, seed) {
    ctx.strokeStyle = chalk(ctx, c);
    ctx.lineWidth = w;
    for (let i = 0; i < 2; i++) {
      ctx.globalAlpha *= i ? 0.6 : 1;
      K.line(ctx, K.wobble(D, i ? 4.5 : 2.5, seed + i * 31, cur.boil));
      ctx.stroke();
    }
  }

  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        const b = K.box(Q),
          seed = o.seed || 1;
        K.path(ctx, Q, o);
        ctx.fillStyle = rgba(cur.board, 0.72); // rubbed out underneath
        ctx.fill();
        ctx.save();
        ctx.globalAlpha *= 0.3; // a smear of dust…
        ctx.fillStyle = chalk(ctx, c);
        ctx.fill();
        ctx.restore();
        ctx.save(); // …and a quick scribble across it
        ctx.clip();
        ctx.translate(b.cx, b.cy);
        ctx.rotate(-0.9 + (seed % 5) * 0.07);
        ctx.strokeStyle = chalk(ctx, c);
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.globalAlpha *= 0.8;
        const r = rng(seed * 13 + cur.boil),
          n = Math.ceil((b.r * 2.6) / 22);
        ctx.beginPath();
        for (let i = 0; i <= n; i++) {
          const y = -b.r * 1.3 + i * 22 + r.range(-4, 4);
          ctx.moveTo(-b.r * 1.3 + r.range(-10, 10), y + r.range(-5, 5));
          ctx.lineTo(b.r * 1.3 + r.range(-10, 10), y + r.range(-5, 5));
        }
        ctx.stroke();
        ctx.restore();
        const D = R.spline.sample(Q, true, o.smooth ? 14 : 30);
        D.push(D[0]);
        doubled(ctx, D, c, o.char ? 6.5 : 8, seed);
      },
      stroke(ctx, D, o, c, w) {
        doubled(ctx, D, c, o.pencil ? 4 : clamp(w * 0.62, 6, 16), o.seed || 1);
      },
      dot(ctx, x, y, r, o, c) {
        shapes.circle(ctx, x, y, r);
        ctx.fillStyle = chalk(ctx, c);
        if (r < 12) return ctx.fill();
        ctx.save();
        ctx.globalAlpha *= 0.55;
        ctx.fill();
        ctx.restore();
        doubled(ctx, pts.ellipse(x, y, r, r, 26).concat([[x + r, y]]), c, clamp(r * 0.14, 4, 8), (o.seed || 1) + 5);
      },
    },
    { fill: () => CHALK, line: () => CHALK, tone, grow: R.ease.outCubic },
  );

  /** Dust, eraser sweeps and old marks, the same on every board colour. */
  const dust = () =>
    K.plate('chalk:dust', (c, w, h) => {
      const r = rng(5);
      for (let i = 0; i < 70; i++) {
        const x = r.range(0, w),
          y = r.range(0, h),
          rad = r.range(140, 460);
        c.fillStyle = R.grad.radial(c, x, y, 0, rad, [`rgba(255,255,255,${r.range(0.02, 0.07).toFixed(3)})`, 'rgba(255,255,255,0)']);
        c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      c.lineCap = 'round';
      for (let i = 0; i < 26; i++) {
        // eraser sweeps
        const x = r.range(-100, w),
          y = r.range(0, h),
          len = r.range(300, 760),
          a = r.range(-0.25, 0.25);
        c.strokeStyle = `rgba(255,255,255,${r.range(0.018, 0.045).toFixed(3)})`;
        c.lineWidth = r.range(70, 150);
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        c.stroke();
      }
    });
  function board(ctx, color) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(dust(), 0, 0, W, H);
    const wood = K.pattern(ctx, 'chalk:wood', 64, 256, (c, w, h) => {
      c.fillStyle = '#7a5230';
      c.fillRect(0, 0, w, h);
      const r = rng(8);
      for (let i = 0; i < 40; i++) {
        c.fillStyle = r() < 0.5 ? 'rgba(40,22,8,.22)' : 'rgba(255,220,170,.12)';
        c.fillRect(r.range(0, w), 0, r.range(1, 3), h);
      }
    });
    ctx.fillStyle = wood; // frame and chalk tray
    ctx.fillRect(0, 0, 26, H);
    ctx.fillRect(W - 26, 0, 26, H);
    ctx.save();
    ctx.rotate(PI / 2);
    ctx.fillRect(0, -W, 26, W);
    ctx.fillRect(H - 34, -W, 34, W);
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.fillRect(26, 26, W - 52, 8);
    ctx.fillRect(26, 26, 8, H - 60);
  }

  const drawDusty = K.mascot({
    paint,
    body: 'egg',
    col: () => ({ body: CHALK, limb: CHALK, hand: YELLOW, ink: CHALK, white: cur.board, cheek: tone(P.colors[5]) }),
    shadow: false,
    arm: 16,
    leg: 14,
    hand: 16,
    face: { y: -232, line: 6 },
    extra(ctx, g, api) {
      const k = g.sway * 40; // a tuft of three chalk hairs
      for (const s of [-1, 0, 1])
        api.line(
          [
            [s * 16, -334],
            [s * 34 + k, -384],
          ],
          CHALK,
          9,
          { seed: 40 + s },
        );
    },
  });

  R.style({
    id: 'chalkboard',
    requires: ['kit'],
    palette: Object.assign({}, P, { ink: CHALK, paper: P.ink }),
    fonts: { display: 'Fredericka the Great', body: 'Patrick Hand' },
    contrast: () => CHALK,
    blank: ctx => board(ctx, P.ink),

    background(ctx, S) {
      const M = K.mood(S, P);
      cur.board = M.key === 'night' ? K.mx(P.ink, '#000000', 0.55) : R.palette ? K.mx(K.mx(P.ink, '#000000', 0.22), M.hue, 0.05) : K.mx(P.ink, M.hue, 0.07); // a //@palette's ink is a board a shade deeper: its chalk reads
      cur.boil = Math.floor(S.T * 6);
      board(ctx, cur.board);
    },

    texture(ctx) {
      K.grain(ctx, { amount: 0.08, dark: '#000000', light: '#ffffff' });
      K.vignette(ctx, '#000000', 0.34);
    },

    /** Margin doodles that draw themselves: stars, spirals and little arrows. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const r = S.rng('doodles');
      for (let i = 0; i < 7; i++) {
        const x = r() < 0.5 ? r.range(80, 210) : r.range(870, 1000),
          y = r.range(560, 1480),
          kind = r.int(0, 2),
          size = r.range(26, 44),
          at = 0.8 + r() * 3,
          k = clamp((t - at) / 0.7),
          c = tone(r.pick(P.colors.slice(0, 4)));
        if (k <= 0) continue;
        const shape =
          kind === 0
            ? pts.star(x, y, size, size * 0.45, 5)
            : kind === 1
              ? pts.spiral(x, y, 3, size, 2.2, 40)
              : pts.arrow(x - size, y + size * 0.6, x + size, y - size * 0.6, 26, 9);
        ctx.save();
        ctx.globalAlpha *= 0.75;
        paint.stroke(ctx, kind === 1 ? shape : shape.concat([shape[0]]), { color: c, width: 9, progress: k, raw: true, seed: i + 3 });
        ctx.restore();
      }
    },

    character: { name: 'Dusty', draw: drawDusty, poses: R.POSES },

    titleStyle: {
      font: 'display',
      weight: 400,
      size: 110,
      lineHeight: 1.1,
      effect: 'fade',
      stagger: 0.09,
      dur: 0.5,
      color: CHALK,
      accent: YELLOW,
      y: 330,
      maxWidth: 880,
      /** Lettering in porous chalk; emphasised words are underlined twice. */
      paint(ctx, w) {
        ctx.fillStyle = rgba(w.em ? YELLOW : CHALK, 0.5); // a first pass with the side of the stick, then the sharp one
        ctx.fillText(w.text, w.x + 1.5, w.y + 1.5);
        ctx.fillStyle = chalk(ctx, w.em ? YELLOW : CHALK);
        ctx.fillText(w.text, w.x, w.y);
        if (!w.em) return;
        ctx.strokeStyle = chalk(ctx, YELLOW);
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (const dy of [0.52, 0.64]) {
          ctx.moveTo(w.x - 4, w.y + w.size * dy);
          ctx.lineTo(w.x + w.w * w.k + 4, w.y + w.size * (dy - 0.03));
        }
        ctx.stroke();
      },
    },
    captionStyle: { chip: 'rgba(8,14,13,.9)', color: CHALK, highlight: YELLOW, activeColor: '#16211f', weight: 400 },

    transition: { type: 'wipe', duration: 0.9, ease: 'ioCubic', angle: 0.1, feather: 160, bands: ['rgba(255,255,255,.2)'], bandWidth: 110 },

    sfxPalette: {
      signature: ['brushDab', 'click', 'pop'],
      transition: { fx: 'brushSweep', gain: 0.7 },
      title: { fx: 'brushDab', gain: 0.5 },
      accent: { fx: 'click', gain: 0.5 },
      reverb: { size: 1.1, wet: 0.12 },
      tone: 0.95,
      mood: 'calm',
    },

    paint,
  });
})(window.Reel);
