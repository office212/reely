/*!
 * styles/glass.js — gradient light and frosted glass, a product-ad look
 * ─────────────────────────────────────────────────────────────────────────────
 * Behind everything an aurora: four soft blobs of colour that drift through
 * each other (drawn small and scaled up, so the gradient is free). The stage is
 * a frosted-glass card with a lit rim. Every shape a scene draws is a piece of
 * coloured glass — a translucent body, a sheen across its top, a bright rim on
 * the edge that faces the light, and a soft coloured glow under it. Lines are
 * light-pipes with a bright core. Titles are set clean with a gradient on the
 * emphasised words. Character: Iri, a glass droplet.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, rgba, pts, shapes, grad, sprite, bbox, ptsKey, trace, spline } = R,
    K = R.kit;

  const P = K.palette({
    paper: '#f4f2ff',
    ink: '#16153a',
    accent: '#ff4fa3',
    colors: ['#ff4fa3', '#5b7cff', '#ffb84d', '#3ee0c5', '#9b6bff', '#ff7a59'],
  });
  // each mood: the ground, four blobs of light, and whether it is dark
  // prettier-ignore
  const MOODS = {
    day:   { base: '#eaf0ff', blobs: ['#8fb0ff', '#c9a5ff', '#7fe0ff', '#ffc2e4'] },
    warm:  { base: '#fff0e6', blobs: ['#ffae85', '#ff8fbd', '#ffd36e', '#ffa0a0'] },
    cool:  { base: '#e6fbf7', blobs: ['#6eeed6', '#8cc2ff', '#b0f2a0', '#a3b5ff'] },
    night: { base: '#0a0a24', blobs: ['#4b2bd8', '#c2187a', '#0f6ad8', '#7a2be0'], dark: true },
    soft:  { base: '#fbf0ff', blobs: ['#f3b0ff', '#c0b0ff', '#ffcde0', '#b5dcff'] },
    vivid: { base: '#12082e', blobs: ['#ff3d8b', '#ff9f1c', '#7b2ff7', '#00c2ff'], dark: true },
  };
  const cur = { M: null, dark: false };
  /** The mood: its own, or — under a //@palette — the palette's mood ground with its colours as the light. */
  function moodOf(S) {
    const m = K.mood(S, P);
    if (!R.palette) return Object.assign({ key: m.key }, MOODS[m.key] || MOODS.day);
    const c = P.colors;
    // every light is eased toward the ground until the type stands on it (white on a dark ground, where two lights add up)
    const text = m.dark ? '#ffffff' : P.ink,
      base = R.readable(m.bottom, m.dark ? '#000000' : P.paper, text, m.dark ? 12 : 7);
    return { key: m.key, base, blobs: [m.hue, c[(c.indexOf(m.hue) + 2) % 6] || c[1], c[4], c[0]].map(b => R.readable(b, base, text, m.dark ? 10.5 : 5.2)), dark: m.dark };
  }

  // ── the aurora ────────────────────────────────────────────────────────────
  const F = { c: null, w: 0, h: 0 };
  /** The four blobs at time T, drawn into a small field and scaled up to the frame: a gradient that costs nothing. */
  function aurora(ctx, M, T, seed) {
    const fw = Math.ceil(W / 10),
      fh = Math.ceil(H / 10);
    if (!F.c || F.w !== fw || F.h !== fh) {
      F.c = R.makeCanvas(fw, fh);
      F.w = fw;
      F.h = fh;
    }
    const c = F.c.getContext('2d'),
      r = R.rng(seed);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = M.base;
    c.fillRect(0, 0, fw, fh);
    if (M.dark) c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const ox = r.range(0.15, 0.85),
        oy = r.range(0.12, 0.88),
        ax = r.range(0.12, 0.26),
        ay = r.range(0.08, 0.18),
        fx = r.range(0.05, 0.11),
        fy = r.range(0.04, 0.09),
        ph = r() * TAU,
        x = (ox + ax * Math.sin(T * fx * TAU * 0.25 + ph)) * fw,
        y = (oy + ay * Math.cos(T * fy * TAU * 0.25 + ph * 1.3)) * fh,
        rad = Math.max(fw, fh) * r.range(0.42, 0.6);
      c.fillStyle = grad.radial(c, x, y, 0, rad, [rgba(M.blobs[i], M.dark ? 0.85 : 0.95), rgba(M.blobs[i], 0)]);
      c.fillRect(0, 0, fw, fh);
    }
    c.globalCompositeOperation = 'source-over';
    // the vignette, in the field too: no composite of its own on the full frame
    const vc = M.dark ? '#05041a' : '#3a2f7a';
    c.fillStyle = grad.radial(c, fw / 2, fh / 2, fh * 0.4, fh * 0.75, [rgba(vc, 0), rgba(vc, M.dark ? 0.4 : 0.12)]);
    c.fillRect(0, 0, fw, fh);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(F.c, 0, 0, fw, fh, 0, 0, W, H);
    ctx.restore();
  }

  // ── glass ─────────────────────────────────────────────────────────────────
  /** A piece of coloured glass in the shape of polygon P, as a cached sprite: glow, body, sheen, rim. */
  function pane(P0, color, o = {}) {
    const [bx, by, bw, bh] = bbox(P0),
      size = Math.sqrt(bw * bh) || 1,
      m = Math.max(30, size * 0.22),
      res = clamp(700 / Math.max(bw, bh), 0.4, 1),
      dark = cur.dark;
    const img = sprite(o.key || `gs:${ptsKey(P0)}:${color}:${dark ? 1 : 0}:${o.smooth ? 1 : 0}`, (bw + 2 * m) * res, (bh + 2 * m) * res, c => {
      c.scale(res, res);
      c.translate(m - bx, m - by);
      const path = () => trace(c, P0, true, o.smooth);
      if (!o.char) {
        // the glow it throws on what is behind it, a little below
        c.save();
        R.shadow(c, rgba(color, dark ? 0.7 : 0.45), size * 0.16, 0, size * 0.06);
        c.fillStyle = rgba(color, 0.4);
        path();
        c.fill();
        c.restore();
      }
      // the body: translucent, lighter where the light comes in (top left)
      c.fillStyle = grad.linear(c, bx, by, bx + bw * 0.5, by + bh, [rgba(K.mx(color, '#ffffff', 0.45), 0.96), rgba(color, 0.9), rgba(K.mx(color, '#1b1450', 0.18), 0.92)]);
      path();
      c.fill();
      c.save();
      path();
      c.clip();
      // a frosted sheen over its upper half
      c.fillStyle = grad.linear(c, 0, by, 0, by + bh * 0.62, ['rgba(255,255,255,.42)', 'rgba(255,255,255,.06)', 'rgba(255,255,255,0)']);
      c.fillRect(bx, by, bw, bh);
      // light caught inside the far edge
      c.fillStyle = grad.radial(c, bx + bw * 0.78, by + bh * 0.95, 0, size * 0.55, [rgba(K.mx(color, '#ffffff', 0.55), 0.55), rgba(color, 0)]);
      c.fillRect(bx, by, bw, bh);
      c.restore();
      // the rim: bright on the lit side, fading round the shadow side
      c.lineWidth = clamp(size * 0.028, 1.6, 4);
      c.strokeStyle = grad.linear(c, bx, by, bx + bw, by + bh, ['rgba(255,255,255,.95)', 'rgba(255,255,255,.35)', 'rgba(255,255,255,.08)']);
      path();
      c.stroke();
    });
    return { img, x: bx - m, y: by - m, w: bw + 2 * m, h: bh + 2 * m };
  }
  function fill(ctx, Q, o, c) {
    const s = pane(Q, c, o);
    ctx.drawImage(s.img, s.x, s.y, s.w, s.h);
  }
  function stroke(ctx, D, o, c, w) {
    if (o.pencil) {
      K.line(ctx, D);
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      return ctx.stroke();
    }
    ctx.lineCap = ctx.lineJoin = 'round';
    K.line(ctx, D);
    ctx.strokeStyle = rgba(c, cur.dark ? 0.32 : 0.22); // the glow round the pipe
    ctx.lineWidth = w * 2.4;
    ctx.stroke();
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.stroke();
    if (w > 6) {
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; // its bright core
      ctx.lineWidth = Math.max(2, w * 0.28);
      ctx.save();
      ctx.translate(-w * 0.1, -w * 0.14);
      K.line(ctx, D);
      ctx.stroke();
      ctx.restore();
    }
  }
  const ball = pts.circle(0, 0, 64, 40);
  function dot(ctx, x, y, r, o, c) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(r / 64, r / 64);
    fill(ctx, ball, Object.assign({}, o, { key: `gs:ball:${c}:${cur.dark ? 1 : 0}:${o.char ? 1 : 0}`, smooth: true }), c);
    ctx.restore();
  }
  const paint = K.brushes({ fill, stroke, dot }, { fill: () => P.colors[1], line: () => (cur.dark ? '#ffffff' : P.ink), grow: R.ease.outCubic });

  // ── Iri ──────────────────────────────────────────────────────────────────
  const drawIri = K.mascot({
    paint,
    body: 'drop',
    col: () => ({
      body: P.colors[1],
      belly: null,
      limb: P.colors[4],
      arm: P.colors[4],
      hand: P.colors[0],
      foot: P.colors[4],
      ink: '#16153a',
      white: '#ffffff',
      cheek: P.colors[0],
    }),
    shadow: 'rgba(22,21,58,.18)',
    squash: 1.2,
    arm: 24,
    hand: 21,
    face: { y: -204, size: 1.3, eye: 32 },
    back(ctx, g) {
      // a halo of light behind the droplet
      ctx.fillStyle = grad.radial(ctx, 0, -190, 20, 230, [rgba(P.colors[0], 0.35), rgba(P.colors[0], 0)]);
      ctx.fillRect(-240, -430, 480, 480);
    },
  });

  const bubble = () =>
    sprite('gs:bubble', 128, 128, c => {
      c.fillStyle = grad.radial(c, 64, 64, 0, 62, [
        [0, 'rgba(255,255,255,.06)'],
        [0.78, 'rgba(255,255,255,.18)'],
        [0.95, 'rgba(255,255,255,.55)'],
        [1, 'rgba(255,255,255,0)'],
      ]);
      c.fillRect(0, 0, 128, 128);
      c.fillStyle = 'rgba(255,255,255,.75)';
      c.beginPath();
      c.ellipse(44, 40, 14, 7, -0.6, 0, TAU);
      c.fill();
    });
  /** The frosted card the stage sits on, with its rim and the shadow it casts: one sprite per size and mood. */
  const CARD_M = 110;
  const card = (x, y, w, h, dark) =>
    sprite(`gs:card:${x}:${y}:${w}:${h}:${dark ? 1 : 0}`, w + 2 * CARD_M, h + 2 * CARD_M, c => {
      const r = 56;
      c.translate(CARD_M - x, CARD_M - y);
      c.save();
      R.shadow(c, dark ? 'rgba(0,0,0,.45)' : 'rgba(40,30,110,.16)', 60, 0, 24);
      c.fillStyle = dark ? 'rgba(16,12,52,.46)' : 'rgba(255,255,255,.34)'; // on a dark ground: smoked glass, so white type reads over the brightest aurora
      shapes.roundRect(c, x, y, w, h, r);
      c.fill();
      c.restore();
      // frost: a pale wash over what lies behind, lighter toward the top
      c.fillStyle = grad.linear(c, 0, y, 0, y + h, dark ? ['rgba(255,255,255,.09)', 'rgba(255,255,255,.02)'] : ['rgba(255,255,255,.32)', 'rgba(255,255,255,.12)']);
      shapes.roundRect(c, x, y, w, h, r);
      c.fill();
      c.lineWidth = 2.5;
      c.strokeStyle = grad.linear(c, x, y, x + w * 0.6, y + h, dark ? ['rgba(255,255,255,.5)', 'rgba(255,255,255,.06)'] : ['rgba(255,255,255,.95)', 'rgba(255,255,255,.2)']);
      shapes.roundRect(c, x + 1, y + 1, w - 2, h - 2, r);
      c.stroke();
    });

  /** Sheets of glass leaning in the light behind the card: tilted panes with a bright rim and a sheen across each. */
  const panes = dark =>
    sprite(`gs:panes:${dark ? 1 : 0}:${W}:${H}`, W, H, c => {
      const sheets = [
        [W * 0.02, H * 0.83, W * 0.66, H * 0.3, -0.2],
        [W * 0.98, H * 0.06, W * 0.5, H * 0.2, 0.3],
        [W * 0.92, H * 0.9, W * 0.4, H * 0.17, 0.42],
      ];
      for (const [cx, cy, w, h, rot] of sheets) {
        c.save();
        c.translate(cx, cy);
        c.rotate(rot);
        shapes.roundRect(c, -w / 2, -h / 2, w, h, 44);
        c.fillStyle = grad.linear(c, -w / 2, -h / 2, w / 2, h / 2, dark ? ['rgba(255,255,255,.13)', 'rgba(255,255,255,.03)'] : ['rgba(255,255,255,.5)', 'rgba(255,255,255,.14)']);
        c.fill();
        c.save();
        c.clip();
        c.fillStyle = dark ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.3)'; // the sheen: two bands of light across the sheet
        for (const [u, bw] of [[-0.18, 0.1], [0.02, 0.04]]) {
          c.beginPath();
          c.moveTo(w * u, -h / 2);
          c.lineTo(w * (u + bw), -h / 2);
          c.lineTo(w * (u + bw) - h * 0.7, h / 2);
          c.lineTo(w * u - h * 0.7, h / 2);
          c.closePath();
          c.fill();
        }
        c.restore();
        c.lineWidth = 3;
        c.strokeStyle = grad.linear(c, -w / 2, -h / 2, w / 2, h / 2, dark ? ['rgba(255,255,255,.6)', 'rgba(255,255,255,.08)'] : ['rgba(255,255,255,1)', 'rgba(255,255,255,.3)']);
        shapes.roundRect(c, -w / 2, -h / 2, w, h, 44);
        c.stroke();
        c.restore();
      }
    });

  // the palette the blocks read: on a dark ground the accent is a light pink (the deep one does not read on smoked glass)
  const PAL = Object.assign({}, P);
  Object.defineProperty(PAL, 'accent', { enumerable: true, get: () => (cur.dark && !R.palette ? '#ffa8d8' : P.accent) });

  R.style({
    id: 'glass',
    requires: ['kit'],
    palette: PAL,
    fonts: { display: 'Sora', body: 'Sora' },
    textureMode: 'static',
    contrast: () => (cur.dark ? '#ffffff' : P.ink),
    blank: ctx => {
      ctx.fillStyle = MOODS.day.base;
      ctx.fillRect(0, 0, W, H);
    },

    background(ctx, S) {
      const M = (cur.M = moodOf(S));
      cur.dark = !!M.dark;
      aurora(ctx, M, S.T, 7 + R.hashStr(M.key) % 97);
      if (S.def.panes !== false) ctx.drawImage(panes(M.dark), 0, 0);
      // the frosted card under the stage
      const st = S.stage,
        pad = 46,
        x = Math.round(st.x - pad),
        y = Math.round(st.y - pad),
        w = Math.round(st.w + 2 * pad),
        h = Math.round(st.h + 2 * pad),
        k = R.ease.outCubic(clamp(S.t / 0.7));
      if (S.def.card === false) return;
      ctx.save();
      ctx.globalAlpha *= k;
      ctx.translate(0, (1 - k) * 40);
      ctx.drawImage(card(x, y, w, h, M.dark), x - CARD_M, y - CARD_M);
      ctx.restore();
    },

    /** Nothing over the frame: the vignette is in the aurora, and the glass is clean. */
    texture() {},

    /** Glass bubbles drifting up the margins, catching the light. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const r = S.rng('gs:bubbles'),
        T = S.T,
        b = bubble();
      for (let i = 0; i < 9; i++) {
        const left = i % 2 === 0,
          x = (left ? r.range(30, 150) : r.range(930, 1050)) * (W / 1080),
          y0 = r.range(0, H),
          s = r.range(26, 74),
          sp = r.range(14, 34),
          ph = r() * TAU,
          y = ((y0 - T * sp) % (H + 200) + H + 200) % (H + 200) - 100,
          k = clamp((t - 0.2 - i * 0.05) / 0.6);
        if (k <= 0) continue;
        ctx.globalAlpha = k * (cur.dark ? 0.8 : 0.95);
        ctx.drawImage(b, x + Math.sin(T * 0.8 + ph) * 12 - s / 2, y - s / 2, s, s);
      }
      ctx.globalAlpha = 1;
    },

    character: { name: 'Iri', draw: drawIri, poses: R.POSES },
    aspects: ['9:16', '16:9', '1:1'],

    titleStyle: {
      font: 'display',
      weight: 800,
      size: 100,
      lineHeight: 1.08,
      maxLines: 2, // three lines of 100 px reach the apps' top strip: a long title shrinks instead
      effect: 'blur',
      stagger: 0.07,
      dur: 0.7,
      color: P.ink,
      accent: P.accent,
      y: 335,
      maxWidth: 880,
      /**
       * Clean type; an emphasised word carries the accent gradient. On a dark ground the words are white (the emphasis a
       * pale pink-to-lilac gradient) over a soft dark shadow of the ground's own violet, laid twice: the blobs behind a
       * title can be bright, and the shadow keeps every word readable on them without an outline.
       */
      paint(ctx, w) {
        if (w.em) {
          const g = ctx.createLinearGradient(w.x, w.y - w.size * 0.4, w.x + w.w, w.y + w.size * 0.4);
          const VP = cur.dark && R.palette; // under a //@palette on a dark ground: the palette's accent and its next colour, lifted to read
          g.addColorStop(0, VP ? R.lift(VP.accent, 0.84) : cur.dark ? '#ffc3e4' : '#e8318f');
          g.addColorStop(1, VP ? R.lift(VP.colors[(VP.colors.indexOf(VP.accent) + 1) % 6], 0.84) : cur.dark ? '#cdbdff' : '#6a3dff');
          ctx.fillStyle = g;
        } else ctx.fillStyle = cur.dark ? '#ffffff' : P.ink;
        if (cur.dark) {
          ctx.save();
          ctx.shadowColor = 'rgba(18,8,46,.6)';
          ctx.shadowBlur = w.size * 0.24;
          ctx.shadowOffsetY = w.size * 0.03;
          ctx.fillText(w.text, w.x, w.y);
          ctx.fillText(w.text, w.x, w.y);
          ctx.restore();
        }
        ctx.fillText(w.text, w.x, w.y);
      },
    },
    captionStyle: { chip: 'rgba(22,18,58,.78)', color: '#ffffff', highlight: '#7a5cff', activeColor: '#ffffff', weight: 700, word: { outline: 0.1, weight: 800 } },

    transition: { type: 'wipe', duration: 0.9, ease: 'ioCubic', angle: -1.1, feather: 240, bands: ['rgba(255,255,255,.55)', 'rgba(255,255,255,.22)'], bandWidth: 70 },

    sfxPalette: {
      signature: ['shine', 'glassPing', 'swell'],
      transition: { fx: 'swell', gain: 0.55 },
      title: { fx: 'shine', gain: 0.45 },
      accent: { fx: 'glassPing', gain: 0.45 },
      reverb: { size: 2.2, wet: 0.26 },
      tone: 1.2,
      mood: 'dreamy',
    },

    paint,
  });
})(window.Reel);
