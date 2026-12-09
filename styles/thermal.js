/*!
 * styles/thermal.js — a thermal receipt: nothing is drawn, everything is burned in
 * ─────────────────────────────────────────────────────────────────────────────
 * The medium is a roll of thermal paper under a print head: a row of tiny
 * heaters that can only say "hot" or "not hot". So there is no ink and no grey.
 * Every tone is a 1-bit ordered dither of round dots, every line is solid
 * black, and the one other colour is the red of two-colour thermal stock.
 * Type is the printer's monospace; an emphasised word prints in reverse (a
 * black bar, the paper showing through). A cut is the head printing the next
 * picture row by row, its heater line glowing at the edge. The paper holds
 * still (its tooth is the identity texture); what may move is a failing
 * heater: a white streak down the print. Night is paper that met a flame:
 * burned black, the print showing pale through it.
 * Bred from dotmatrix × retro (`reely style breed … --seed 9`, styles/genomes/thermal.json), finished by hand.
 * Character: Roll, a pocket printer with a receipt curling out of its slot.
 */
(function (R) {
  'use strict';
  const { W, H, TAU, clamp, rgba, pts, shapes, rng } = R,
    K = R.kit;

  const P = K.palette({
    paper: '#f4f2ec',
    ink: '#151515',
    accent: '#c3202a',
    colors: ['#b9b5ab', '#d8d3c8', '#e6b8b2', '#b3b8ba', '#3a3a3a', '#cfc8b8'],
  });
  const INK = K.mx(P.ink, '#000000', 0.2),
    PAPER = P.paper,
    RED = P.accent,
    DOT = 6, // one heater: the dither cell in px
    cur = { M: null };
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

  /** The scene's mood, light or burned. */
  const moodOf = S => (cur.M = K.mood(S, P));
  const dark = () => !!(cur.M && cur.M.dark);
  /** What the head prints with on this ground: black on paper, pale paper-white through burned paper. */
  const headInk = () => (dark() ? PAPER : INK);

  /** Is a colour the stock's second colour (red)? */
  const isRed = c => {
    if (c === RED) return true;
    const p = R.parseColor(c);
    return p[0] > 110 && p[0] > p[1] * 1.7 && p[0] > p[2] * 1.5;
  };
  /** A colour → how much heat (0 paper … 1 solid), from its luminance, stretched so a palette's colours stay apart. */
  const heat = c => clamp((0.86 - R.lum(c)) * 1.45 + 0.08, 0, 1);
  /** The dither pattern for one heat level (nine levels: 0/16 … 16/16 of the cells), in one colour. */
  const dither = (ctx, level, color) =>
    K.pattern(ctx, `th:${level}:${color}`, DOT * 4, DOT * 4, c => {
      c.fillStyle = color;
      for (let i = 0; i < 16; i++)
        if (BAYER[i] < level) {
          c.beginPath();
          c.arc((i % 4) * DOT + DOT / 2, Math.floor(i / 4) * DOT + DOT / 2, DOT * 0.46, 0, TAU);
          c.fill();
        }
    });
  const levelOf = c => Math.round(heat(c) * 16);

  /** Fill a traced path with the dither of colour c, then print its edge solid. */
  function burn(ctx, path, c, lw) {
    const red = isRed(c),
      onDark = dark(),
      ink = red ? RED : headInk();
    let level = red ? 9 : levelOf(c);
    if (onDark) level = 16 - level; // burned paper: the light parts are the ones still showing
    path();
    if (level >= 16) {
      ctx.fillStyle = ink;
      ctx.fill();
    } else if (level > 0) {
      ctx.fillStyle = dither(ctx, level, ink);
      ctx.fill();
    }
    if (lw > 0) {
      path();
      ctx.strokeStyle = red ? RED : headInk();
      ctx.lineWidth = lw;
      ctx.lineJoin = 'miter';
      ctx.stroke();
    }
  }

  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        burn(ctx, () => K.path(ctx, Q, o), c, o.char ? 5 : 6);
      },
      stroke(ctx, D, o, c, w) {
        K.line(ctx, D);
        ctx.lineCap = 'butt';
        ctx.strokeStyle = isRed(c) ? RED : heat(c) < 0.35 && !o.raw ? rgba(headInk(), 0.55) : headInk();
        ctx.lineWidth = Math.max(4, Math.round(w / 2) * 2); // whole heater rows
        ctx.stroke();
      },
      dot(ctx, x, y, r, o, c) {
        if (r < 10) {
          shapes.circle(ctx, x, y, r);
          ctx.fillStyle = isRed(c) ? RED : headInk();
          return ctx.fill();
        }
        burn(ctx, () => shapes.circle(ctx, x, y, r), c, clamp(r * 0.08, 3, 6));
      },
    },
    { fill: () => '#8a8a8a', line: () => INK },
  );

  /** The paper, one plate per mood and palette: the mood's ground, the paper's tooth, a few heat ghosts along the feed. */
  const plate = M =>
    K.plate('thermal:' + M.key + P.paper + P.ink + M.top + M.bottom, (c, w, h) => {
      const r = rng(R.hashStr(M.key) + 29);
      c.fillStyle = R.grad.linear(c, 0, 0, 0, h, [M.top, K.mx(M.top, M.bottom, 0.55), M.bottom]);
      c.fillRect(0, 0, w, h);
      // heat ghosts: faint horizontal bands where the paper was warmed and not printed
      for (let i = 0; i < 7; i++) {
        const y = r.range(0, h);
        c.fillStyle = rgba(M.dark ? '#000000' : INK, r.range(0.012, 0.028));
        c.fillRect(0, y, w, r.range(4, 26));
      }
      // the coating's tooth: very fine specks, still
      for (let i = 0; i < 2600; i++) {
        c.fillStyle = rgba(M.dark ? PAPER : INK, r.range(0.03, 0.08));
        c.fillRect(r.range(0, w), r.range(0, h), 2, 2);
      }
      if (M.dark) {
        // burned paper is never quite even: a darker scorch toward the bottom
        c.fillStyle = R.grad.radial(c, w * 0.5, h * 1.05, 80, h * 0.75, [rgba('#000000', 0.45), rgba('#000000', 0)]);
        c.fillRect(0, 0, w, h);
      }
    });

  /** Roll: a pocket printer, a receipt curling out of its slot. */
  const drawRoll = K.mascot({
    paint,
    body: 'box',
    smooth: false,
    col: () => ({ body: '#9a9a9a', limb: INK, arm: '#6e6e6e', hand: '#cfcfcf', ink: INK, white: PAPER, foot: INK }),
    shadow: rgba(INK, 0.25),
    squash: 0.4,
    face: { y: -210, size: 1.15 },
    back(ctx, g, api, t) {
      // the receipt: a strip out of the slot, curling back, with printed rows on it
      const sway = Math.sin(t * 1.3) * 6,
        strip = [
          [-70, -318],
          [70, -318],
          [78 + sway, -420],
          [40 + sway * 1.4, -476],
          [-46 + sway * 1.4, -468],
          [-74 + sway, -412],
        ];
      api.fill(strip, '#fbfaf6', { smooth: false, seed: 41 });
      ctx.fillStyle = INK;
      for (let i = 0; i < 4; i++) ctx.fillRect(-50 + sway * 0.7, -350 - i * 26, i === 1 ? 64 : 96, 8);
      ctx.fillStyle = RED;
      ctx.fillRect(-50 + sway * 0.7, -454, 50, 8);
    },
    extra(ctx) {
      ctx.fillStyle = INK; // the paper slot
      ctx.fillRect(-84, -312, 168, 12);
      for (let i = 0; i < 3; i++) ctx.fillRect(-90 + i * 26, -86, 14, 14); // the feed button and lights
      ctx.fillStyle = RED;
      ctx.fillRect(66, -86, 22, 14);
    },
  });

  /** The tear bar's teeth along a horizontal edge. */
  function teeth(ctx, y, dir, color, band) {
    if (band == null) band = 60;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-10, y);
    for (let x = -10, i = 0; x <= W + 30; x += 18, i++) ctx.lineTo(x, y + (i % 2 ? 0 : 14 * dir));
    ctx.lineTo(W + 30, y - band * dir);
    ctx.lineTo(-10, y - band * dir);
    ctx.closePath();
    ctx.fill();
  }

  R.style({
    id: 'thermal',
    requires: ['kit'],
    palette: Object.assign({}, P, { ink: INK, white: '#ffffff' }),
    fonts: { display: 'JetBrains Mono', body: 'JetBrains Mono' },
    textureMode: 'static',
    contrast: S => (moodOf(S).dark ? PAPER : INK),
    blank: ctx => {
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, W, H);
    },

    background(ctx, S) {
      ctx.drawImage(plate(moodOf(S)), 0, 0, W, H);
    },

    /** Identity: the paper's tooth is in the plate; nothing here moves. */
    identity() {},
    /** Accent: a failing heater — a white streak down the print, and a faint uneven burn, stepped on twos. */
    accent(ctx, t, amount) {
      if (amount <= 0) return;
      const r = rng(4400 + Math.floor(t * 12));
      ctx.fillStyle = rgba(dark() ? '#000000' : PAPER, 0.85 * amount);
      for (let i = 0; i < 2; i++) if (r() < 0.6) ctx.fillRect(Math.round(r.range(R.ZONES.stage.x, R.ZONES.stage.x + R.ZONES.stage.w) / DOT) * DOT, R.ZONES.stage.y, DOT, R.ZONES.stage.h);
      ctx.fillStyle = rgba(dark() ? PAPER : INK, 0.03 * amount * r());
      ctx.fillRect(0, Math.round(r.range(R.aspect.y(500), R.aspect.y(1300)) / DOT) * DOT, W, DOT * r.int(2, 8));
    },

    /** On the lens: the tear bar's teeth at the top and a printed cut line at the foot. */
    decorate(ctx, S) {
      if (S.def.decor === false) return;
      const d = dark();
      // the bar above the title band and the cut line under the captions, carried by the aspect map (the same at 9:16)
      const top = R.aspect.y(30),
        cut = R.aspect.y(1640);
      teeth(ctx, top, -1, rgba(d ? '#000000' : '#2a2724', d ? 0.6 : 0.85), R.aspect.y(90) - top);
      ctx.fillStyle = rgba(headInk(), 0.55);
      for (let x = 40; x < W - 40; x += 28) ctx.fillRect(x, cut, 14, 4);
      ctx.font = '700 30px "JetBrains Mono"';
      ctx.textBaseline = 'middle';
      ctx.fillText('✂', 40, cut + 1);
    },

    character: { name: 'Roll', draw: drawRoll, poses: R.POSES },
    aspects: ['9:16', '16:9', '1:1'], // the frames it draws (//@aspect): its world is laid out from W, H and the aspect map

    titleStyle: {
      font: 'display',
      weight: 700,
      size: 96,
      lineHeight: 1.18,
      tracking: -0.01,
      effect: 'print',
      stagger: 0.07,
      dur: 0.42,
      color: INK,
      accent: RED,
      y: 340,
      maxWidth: 900,
      /**
       * Printed, not animated: each word is burned in by the head, row by row from its top (whole 6-px rows), at full
       * strength — no fade. An emphasised word prints in reverse: a solid bar with the paper showing through the letters.
       */
      paint(ctx, w) {
        const s = w.size,
          top = -s * 0.62,
          h = s * 1.24,
          rows = Math.ceil(h / DOT),
          shown = Math.floor(clamp(w.k * 1.15) * rows),
          a = w.k > 0 ? 3 * w.k * w.k - 2 * w.k * w.k * w.k : 0;
        if (shown <= 0) return;
        if (a > 0.004) ctx.globalAlpha = Math.min(1, ctx.globalAlpha / a); // undo the engine's fade: a printer has no half-tone in time
        ctx.save();
        ctx.beginPath();
        ctx.rect(w.x - s * 0.3, top, w.w + s * 0.6, shown * DOT);
        ctx.clip();
        const ink = headInk();
        if (w.em) {
          ctx.fillStyle = RED;
          ctx.fillRect(w.x - s * 0.16, top + s * 0.08, w.w + s * 0.32, h - s * 0.12);
          ctx.fillStyle = dark() ? INK : PAPER;
          ctx.fillText(w.text, w.x, w.y);
        } else {
          ctx.fillStyle = ink;
          ctx.fillText(w.text, w.x, w.y);
        }
        ctx.restore();
        if (shown < rows) {
          // the heater line, where the head is now
          ctx.fillStyle = w.em ? RED : ink;
          ctx.fillRect(w.x - s * 0.3, top + shown * DOT, w.w + s * 0.6, 3);
        }
      },
    },
    captionStyle: { chip: rgba(INK, 0.94), color: PAPER, highlight: RED, activeColor: '#ffffff', radius: 2, weight: 700, size: 54, maxWidth: 740, word: { upper: true, outline: 0.12 } },

    transition: {
      type: 'scan',
      duration: 0.8,
      ease: 'linear',
      /** The head prints the next picture: whole rows from the top, its heater line burning at the edge, the paper fed up a notch per row. */
      render(ctx, B, env) {
        const row = DOT * 3,
          pos = Math.floor((H * env.k) / row) * row;
        R.reveal(
          ctx,
          B,
          env,
          m => {
            if (pos <= 0) return false;
            m.fillStyle = '#000';
            m.fillRect(0, 0, W, pos);
          },
          {
            single: true,
            over: c => {
              if (pos <= 0 || pos >= H) return;
              c.fillStyle = rgba(INK, 0.9);
              c.fillRect(0, pos, W, 5);
              c.fillStyle = rgba(RED, 0.55);
              c.fillRect(0, pos + 5, W, 3);
              c.fillStyle = rgba(INK, 0.12);
              c.fillRect(0, pos + 8, W, 22);
            },
          },
        );
      },
    },

    sfxPalette: {
      signature: ['printFeed', 'headTick', 'paperTear'],
      transition: { fx: 'printFeed', gain: 0.55 },
      title: { fx: 'headTick', gain: 0.45 },
      accent: { fx: 'paperTear', gain: 0.35 },
      reverb: { size: 0.5, wet: 0.04 },
      tone: 0.6,
      mood: 'calm',
    },

    motion: { ease: 'outExpo', enter: 0.55, exit: 0.3, overshoot: 0, anticipation: 0, settle: 0, follow: 0.05, twos: 2, stagger: 0.8, entrance: 'fade', camera: { ease: 'ioQuad', amount: 0.04 } },

    paint,
  });
})(window.Reel);
