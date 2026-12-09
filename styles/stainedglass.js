/*!
 * styles/stainedglass.js — leaded glass with the sun behind it
 * ─────────────────────────────────────────────────────────────────────────────
 * The frame is a window: irregular panes of streaky glass in the colours of
 * the mood, held in black lead under a pointed arch, with daylight moving
 * slowly across it. Whatever a scene draws becomes a jewel set into that
 * window — bright in the middle, deep at the edge, leaded all round.
 * Character: Lumen.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, rgba, pts, shapes, rng, grad } = R,
    K = R.kit;

  const P = K.palette({
    paper: '#fff4d2',
    ink: '#17121d',
    accent: '#f2b83a',
    colors: ['#c9342f', '#2f66c9', '#f2b83a', '#2f9d6a', '#5a2d82', '#e07a2f'],
  });
  const LEAD = K.mx(P.ink, '#000000', 0.4),
    cur = { M: null };

  /** Glass: light in the middle, deep at the rim, with the streaks of hand-rolled sheet. */
  function glass(ctx, path, c, b, seed) {
    path();
    ctx.fillStyle = grad.radial(
      ctx,
      b.cx,
      b.cy,
      b.r * 0.08,
      b.r * 1.2,
      [K.mx(c, '#ffffff', 0.5), c, K.mx(c, LEAD, 0.4)],
      b.cx - b.r * 0.3,
      b.cy - b.r * 0.35,
    );
    ctx.fill();
    K.patFill(
      ctx,
      K.pattern(ctx, 'glass:streak', 96, 96, (g, w) => {
        const r = rng(3);
        for (let i = 0; i < 22; i++) {
          g.fillStyle = r() < 0.5 ? `rgba(255,255,255,${r.range(0.04, 0.14).toFixed(3)})` : `rgba(0,0,20,${r.range(0.03, 0.1).toFixed(3)})`;
          g.fillRect(0, r.range(0, w), w, r.range(1, 5));
        }
      }),
      ((seed * 1.7) % PI) - PI / 2,
      b.cx,
      b.cy,
    );
  }
  /** The lead came: a heavy dark line with a thin glint on its upper edge. */
  function came(ctx, path, lw) {
    path();
    ctx.strokeStyle = LEAD;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.save();
    ctx.translate(-lw * 0.2, -lw * 0.22);
    path();
    ctx.strokeStyle = 'rgba(255,255,255,.2)';
    ctx.lineWidth = Math.max(1.5, lw * 0.2);
    ctx.stroke();
    ctx.restore();
  }

  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        const b = K.box(Q),
          seed = o.seed || 1,
          path = () => K.path(ctx, Q, o);
        glass(ctx, path, c, b, seed);
        if (b.r > 120 && !o.char) {
          // a big piece is cut from several panes: three cames meet inside it
          const r = rng(seed * 7 + 1),
            a0 = r() * TAU;
          path();
          ctx.save();
          ctx.clip();
          ctx.strokeStyle = LEAD;
          ctx.lineWidth = 6;
          ctx.beginPath();
          for (let i = 0; i < 3; i++) {
            const a = a0 + (i / 3) * TAU + r.range(-0.3, 0.3);
            ctx.moveTo(b.cx + r.range(-0.1, 0.1) * b.r, b.cy + r.range(-0.1, 0.1) * b.r);
            ctx.lineTo(b.cx + Math.cos(a) * b.r * 2, b.cy + Math.sin(a) * b.r * 2);
          }
          ctx.stroke();
          ctx.restore();
        }
        came(ctx, path, o.char ? 8 : 10);
      },
      stroke(ctx, D, o, c, w) {
        K.line(ctx, D);
        ctx.strokeStyle = LEAD;
        ctx.lineWidth = o.pencil ? w : w + 9;
        ctx.stroke();
        if (o.pencil) return;
        ctx.strokeStyle = c;
        ctx.lineWidth = Math.max(2, w - 1);
        ctx.stroke();
        ctx.save(); // a line of light along the strip
        ctx.translate(-w * 0.16, -w * 0.18);
        K.line(ctx, D);
        ctx.strokeStyle = rgba('#ffffff', 0.38);
        ctx.lineWidth = Math.max(1.5, w * 0.2);
        ctx.stroke();
        ctx.restore();
      },
      dot(ctx, x, y, r, o, c) {
        const path = () => shapes.circle(ctx, x, y, r);
        if (r < 11) {
          path();
          ctx.fillStyle = K.mx(c, '#ffffff', 0.35);
          ctx.fill();
          ctx.strokeStyle = LEAD;
          ctx.lineWidth = Math.min(3, r * 0.4);
          return ctx.stroke();
        }
        glass(ctx, path, c, { cx: x, cy: y, r }, o.seed || 1);
        came(ctx, path, clamp(r * 0.14, 4, 10));
        ctx.fillStyle = 'rgba(255,255,255,.55)'; // the rondel's bright eye
        shapes.circle(ctx, x - r * 0.34, y - r * 0.36, r * 0.14);
        ctx.fill();
      },
    },
    { fill: () => P.colors[1], line: () => P.paper, grow: R.ease.outCubic },
  );

  const SWEEP = 524; // px of the daylight band that carry light: its gradient runs over 520, and a little margin
  /** The window: jittered panes in the mood's colours under a pointed arch. One plate per mood. */
  const window_ = M =>
    R.sprite('glass:window:' + M.key + M.top + M.bottom + M.hue + (R.palette ? 'p' : ''), W, H, c => {
      const r = rng(R.hashStr(M.key) + 31),
        cols = 5,
        rows = 9,
        V = [];
      for (let j = 0; j <= rows; j++)
        for (let i = 0; i <= cols; i++)
          V.push([(i / cols) * W + (i && i < cols ? r.range(-56, 56) : 0), (j / rows) * H + (j && j < rows ? r.range(-56, 56) : 0)]);
      c.fillStyle = LEAD;
      c.fillRect(0, 0, W, H);
      c.lineJoin = 'round';
      c.lineWidth = 9;
      c.strokeStyle = LEAD;
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const q = [V[j * (cols + 1) + i], V[j * (cols + 1) + i + 1], V[(j + 1) * (cols + 1) + i + 1], V[(j + 1) * (cols + 1) + i]],
            base = K.mx(M.top, M.bottom, clamp((j + r()) / rows)),
            col =
              r() < 0.3
                ? K.mx(base, M.hue, r.range(0.25, 0.6))
                : r() < 0.25
                  ? K.mx(base, P.paper, r.range(0.2, 0.45))
                  : K.mx(base, LEAD, r.range(0, 0.14));
          R.trace(c, q, true);
          const pane = R.palette && M.dark ? R.readable(col, LEAD, P.paper, 7) : col; // a dark //@palette: deep glass, so the pale lettering reads
          c.fillStyle = grad.linear(c, q[0][0], q[0][1], q[2][0], q[2][1], [K.mx(pane, '#ffffff', R.palette && M.dark ? 0.06 : 0.22), pane, K.mx(pane, LEAD, 0.16)]);
          c.fill();
          c.stroke();
        }
      c.fillStyle = grad.radial(c, W / 2, 800, 80, 1100, [`rgba(255,244,205,${R.palette && M.dark ? 0.08 : 0.26})`, 'rgba(255,244,205,0)']); // the sun is behind the middle
      c.fillRect(0, 0, W, H);
      c.fillStyle = K.mx(LEAD, '#3a3340', 0.5); // stone outside the arch
      for (const s of [0, 1]) {
        c.beginPath();
        c.moveTo(s ? W : 0, 0);
        c.lineTo(W / 2, 0);
        c.quadraticCurveTo(s ? W - 40 : 40, 40, s ? W : 0, 330);
        c.fill();
      }
      c.strokeStyle = LEAD;
      c.lineWidth = 16;
      c.beginPath();
      c.moveTo(0, 330);
      c.quadraticCurveTo(40, 40, W / 2, 6);
      c.quadraticCurveTo(W - 40, 40, W, 330);
      c.stroke();
      c.strokeRect(8, 8, W - 16, H - 16);
    });

  const drawLumen = K.mascot({
    paint,
    body: 'dome',
    col: () => ({
      body: P.colors[1],
      belly: K.mx(P.colors[1], '#ffffff', 0.4),
      limb: LEAD,
      arm: P.colors[4],
      hand: P.paper,
      foot: P.colors[4],
      ink: LEAD,
      white: '#ffffff',
      cheek: P.colors[0],
    }),
    shadow: false,
    squash: 0.5,
    arm: 22,
    face: { y: -244, size: 1.3 },
    back(ctx, g, api) {
      api.dot(0, -262, 172, P.colors[2], { seed: 51 }); // halo
    },
  });

  R.style({
    id: 'stainedglass',
    requires: ['kit'],
    palette: P,
    fonts: { display: 'Cinzel Decorative', body: 'Cinzel' },
    contrast: () => (R.palette && cur.M && !cur.M.dark ? P.ink : P.paper), // a //@palette's light glass takes the lead's own dark for its lettering
    blank: ctx => {
      ctx.fillStyle = LEAD;
      ctx.fillRect(0, 0, W, H);
    },

    background(ctx, S) {
      const M = (cur.M = K.mood(S, P));
      ctx.drawImage(window_(M), 0, 0);
      const x = ((S.T * 46) % (W + 1400)) - 700; // daylight crossing the glass
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.transform(1, 0, -0.5, 1, 0, 0);
      ctx.fillStyle = grad.linear(ctx, x, 0, x + 520, 0, ['rgba(255,240,200,0)', 'rgba(255,240,200,.13)', 'rgba(255,240,200,0)']);
      // the band is clear outside [x, x + 520] (and adds nothing there, 'lighter'): only that much of each rect is painted
      ctx.fillRect(x + 300, 0, SWEEP - 300, H);
      ctx.fillRect(x, 0, SWEEP, H);
      ctx.restore();
    },

    texture(ctx) {
      K.grain(ctx, { amount: 0.06, dark: '#000000', light: '#fff6d8' });
      K.vignette(ctx, '#05030a', 0.56, 0.3, 0.68);
    },

    /** Dust turning in the light. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const r = S.rng('motes');
      ctx.fillStyle = rgba('#fff3cf', 0.7);
      for (let i = 0; i < 26; i++) {
        const x = r.range(60, W - 60) + Math.sin(S.T * 0.3 + i) * 40,
          y = (r.range(0, H) + 2000 - S.T * r.range(8, 26)) % H,
          s = r.range(1.5, 4) * (0.6 + 0.4 * Math.sin(S.T * 1.7 + i * 2.1));
        if (s <= 0.2) continue;
        shapes.circle(ctx, x, y, s * clamp(t));
        ctx.fill();
      }
    },

    character: { name: 'Lumen', draw: drawLumen, poses: R.POSES },

    titleStyle: {
      font: 'display',
      weight: 700,
      size: 92,
      lineHeight: 1.16,
      effect: 'fade',
      stagger: 0.1,
      dur: 0.6,
      color: P.paper,
      accent: P.accent,
      y: 350,
      maxWidth: 860,
      /** Inscription lettering: pale gold, leaded like everything else. */
      paint(ctx, w) {
        R.type.paintWord(ctx, w.text, w.x, w.y, {
          color: w.em ? P.accent : P.paper,
          stroke: { color: LEAD, width: w.size * 0.16 },
          shadow: { color: rgba(LEAD, 0.6), dx: 0, dy: w.size * 0.07 },
        });
      },
    },
    captionStyle: { chip: rgba(LEAD, 0.93), color: P.paper, highlight: P.accent, activeColor: LEAD, weight: 800 },

    transition: { type: 'diamonds', duration: 0.9, ease: 'ioCubic', gap: 135 },

    sfxPalette: {
      signature: ['glassPing', 'chime', 'shine'],
      transition: { fx: 'swell', gain: 0.6 },
      title: { fx: 'glassPing', gain: 0.45 },
      accent: { fx: 'chime', gain: 0.45 },
      reverb: { size: 2.6, wet: 0.3 },
      tone: 1,
      mood: 'wonder',
    },

    paint,
  });
})(window.Reel);
