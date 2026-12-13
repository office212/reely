/*!
 * styles/lineart.js — monoline illustration: one thin line, one accent fill
 * ─────────────────────────────────────────────────────────────────────────────
 * Everything is drawn with the same pen: a 5 px line of one ink, round caps, no shading and no texture. A shape is
 * its outline on the bare page; behind it, slid down and to the right, lies one flat block of the scene's accent —
 * the only colour in the picture. The page is a calm sheet with a single large ring over a disc of pen hatching and a
 * horizon line; small pen doodles (a plus, a ring, a squiggle) sit in the margins. Titles are a light serif whose letters
 * cast the same accent block, with a pen stroke under the emphasised word. Character: Lin, an outline with an accent shadow.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, rgba, pts, shapes } = R,
    K = R.kit;

  const P = K.palette({
    paper: '#f7f3ec',
    ink: '#23202b',
    accent: '#ff5a3c',
    colors: ['#ff5a3c', '#3f6fe0', '#f2b21c', '#16a085', '#5b3fd0', '#f08aa6'],
  });
  const PEN = 5,
    OFF = [13, 15], // how far the accent block lies from its outline
    cur = { dark: false, M: null, line: P.ink, page: P.paper, inside: P.paper, spot: P.accent, tint: P.accent };

  // its own pages: one bold sheet of colour per mood
  const OWN = { day: '#ffd23f', warm: '#ff9a84', cool: '#7cc6ff', soft: '#d4b8ff', vivid: '#ff86bb' };
  /** The page of a mood: almost the paper itself (a breath of the mood's colour), or a deep sheet at night. */
  function sheet(M) {
    if (M.dark) return K.mx(M.top, P.ink, 0.55);
    if (!R.palette) return OWN[M.key] || OWN.day;
    return K.mx(K.mx(P.paper, M.top, 0.7), M.hue, 0.1);
  }
  /** The one colour of a mood: the palette's accent on the three calm moods, the mood's own hue on the others. */
  function spotOf(M) {
    if (M.dark) return K.lift(M.key === 'night' ? P.accent : M.hue, 0.74);
    return M.key === 'day' || M.key === 'soft' ? P.accent : K.sink(M.hue, 0.62);
  }
  const isAccent = c => c === P.accent || c === cur.spot;
  /**
   * The one colour of a library object whose colour IS its meaning (objects.js `semantic`: the sea, a leaf, the sun, the
   * lit Moon): its own hue takes the accent's place — the same lightness the accent has on this page, so the picture
   * keeps one weight of colour; a palette of few inks has already made it a tint (objects.js semanticOf), and it stays one.
   */
  const semSpot = c => (cur.dark ? K.lift(c, 0.74) : K.sink(c, 0.62));

  /** A shape: the accent block behind (a semantic object's own hue), the page inside, the pen line around. */
  function form(ctx, path, c, o, lw) {
    const sem = o.semantic && !o.char ? semSpot(c) : null;
    if (!o.char || o.block) {
      ctx.save();
      ctx.translate(OFF[0], OFF[1]);
      path();
      ctx.fillStyle = sem ? K.mx(cur.page, sem, cur.dark ? 0.8 : 0.85) : isAccent(c) ? cur.spot : cur.tint;
      ctx.fill();
      ctx.restore();
    }
    path();
    ctx.fillStyle = sem ? K.mx(cur.inside, sem, cur.dark ? 0.85 : 0.34) : isAccent(c) && !o.char ? K.mx(cur.inside, cur.spot, 0.3) : cur.inside;
    ctx.fill();
    path();
    ctx.strokeStyle = cur.line;
    ctx.lineWidth = lw;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.stroke();
  }

  const paint = K.brushes(
    {
      fill(ctx, Q, o) {
        form(ctx, () => K.path(ctx, Q, o), o.color || P.colors[0], o, PEN);
      },
      stroke(ctx, D, o, c, w) {
        K.line(ctx, D);
        ctx.strokeStyle = o.semantic ? semSpot(c) : isAccent(c) ? cur.spot : cur.line;
        ctx.lineWidth = o.pencil ? 3 : w > 20 ? PEN * 1.6 : PEN;
        ctx.stroke();
      },
      dot(ctx, x, y, r, o, c) {
        if (r < 12) {
          shapes.circle(ctx, x, y, r);
          ctx.fillStyle = o.semantic ? semSpot(c) : isAccent(c) ? cur.spot : cur.line;
          return ctx.fill();
        }
        form(ctx, () => shapes.circle(ctx, x, y, r), c, o, PEN);
      },
    },
    { fill: () => P.colors[0], line: () => cur.line, grow: R.ease.outCubic },
  );

  /** The sheet, drawn once per mood: the page, one large ring behind the stage, a horizon, a dotted margin rule. */
  const page = M =>
    R.sprite('lineart:page5:' + M.key + M.top + M.hue + W, W, H, c => {
      const bg = sheet(M),
        line = M.dark ? K.mx(P.paper, bg, 0.12) : P.ink,
        spot = spotOf(M),
        st = R.ZONES ? R.ZONES.stage : { x: 120, y: 540, w: 840, h: 790 },
        cx = st.x + st.w * 0.5,
        cy = st.y + st.h * 0.52,
        rad = Math.min(st.w, st.h) * 0.62;
      c.fillStyle = bg;
      c.fillRect(0, 0, W, H);
      c.lineCap = 'round';
      c.fillStyle = K.mx(bg, spot, M.dark ? 0.16 : 0.13); // the accent's own disc, slid off the ring like every block
      c.beginPath();
      c.arc(cx + 26, cy + 30, rad, 0, TAU);
      c.fill();
      c.save(); // …shaded the pen's way: diagonal hatching, never a gradient
      c.clip();
      c.strokeStyle = K.mx(bg, spot, M.dark ? 0.42 : 0.4);
      c.lineWidth = 2.5;
      c.beginPath();
      for (let d = -rad * 2; d < rad * 2; d += 15) {
        c.moveTo(cx + 26 + d - rad, cy + 30 + rad);
        c.lineTo(cx + 26 + d + rad, cy + 30 - rad);
      }
      c.stroke();
      c.restore();
      c.strokeStyle = rgba(line, M.dark ? 0.34 : 0.26);
      c.lineWidth = 3;
      c.beginPath();
      c.arc(cx, cy, rad, 0, TAU);
      c.stroke();
      c.setLineDash([2, 16]); // a second, dotted ring
      c.beginPath();
      c.arc(cx, cy, rad + 46, 0, TAU);
      c.stroke();
      c.setLineDash([]);
      c.strokeStyle = rgba(line, M.dark ? 0.16 : 0.15); // contour lines out to the page's corners: the pen never lifts
      c.lineWidth = 2;
      for (let q = rad + 104; q < Math.hypot(W, H) * 0.72; q += 46) {
        c.beginPath();
        c.arc(cx, cy, q, 0, TAU);
        c.stroke();
      }
      const hy = st.y + st.h + (H - st.y - st.h) * 0.34; // the line everything stands on
      c.strokeStyle = rgba(line, 0.5);
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(W * 0.07, hy);
      c.lineTo(W * 0.93, hy);
      c.stroke();
      c.lineWidth = 3;
      c.strokeStyle = rgba(line, 0.3);
      for (let i = 0; i < 3; i++) {
        c.beginPath();
        c.moveTo(W * (0.16 + i * 0.05), hy + 26 + i * 22);
        c.lineTo(W * (0.84 - i * 0.05), hy + 26 + i * 22);
        c.stroke();
      }
    });

  const drawLin = K.mascot({
    paint: {
      fill: (ctx, Q, o) => paint.fill(ctx, Q, Object.assign({}, o, { block: o.seed === 11 })), // the body alone casts the accent block
      stroke: (ctx, Q, o) => paint.stroke(ctx, Q, Object.assign({}, o, { width: 6 })),
      dot: (ctx, x, y, r, o) => paint.dot(ctx, x, y, r, o),
    },
    body: 'pear',
    col: () => ({ body: P.colors[1], limb: cur.line, arm: cur.line, hand: P.colors[1], foot: P.colors[1], ink: cur.line, white: cur.page }),
    shadow: false,
    squash: 0.8,
    arm: 6,
    leg: 6,
    hand: 15,
    face: { y: -236, size: 1.2, eye: 24, mouthY: 30, line: 5 },
    extra(ctx, g, api) {
      api.line(
        [
          [-22, -330],
          [g.sway * 26, -372],
          [24, -336],
        ],
        cur.line,
        6,
      ); // a curl of hair, one stroke
    },
  });

  R.style({
    id: 'lineart',
    requires: ['kit'],
    palette: P,
    fonts: { display: 'Cormorant Garamond', body: 'Outfit' },
    textureMode: 'static',
    contrast: () => cur.line,
    blank: ctx => {
      ctx.fillStyle = P.paper;
      ctx.fillRect(0, 0, W, H);
    },

    background(ctx, S) {
      const M = (cur.M = K.mood(S, P));
      cur.dark = M.dark;
      cur.page = sheet(M);
      cur.inside = M.dark ? cur.page : K.mx(P.paper, '#ffffff', 0.5); // a shape is a cut of white paper on the tinted page
      cur.line = M.dark ? K.mx(P.paper, '#ffffff', 0.4) : P.ink;
      cur.spot = spotOf(M);
      cur.tint = K.mx(cur.page, cur.spot, M.dark ? 0.55 : 0.6);
      ctx.drawImage(page(M), 0, 0);
    },

    /** Nothing over the frame: the page is clean, and an encoder loves it. */
    texture() {},

    /** Pen doodles in the margins: a plus, a ring, a squiggle, a few dots — each drawn on with the same pen. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const r = S.rng('lineart:doodles'),
        T = S.T;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.lineWidth = 4;
      for (let i = 0; i < 9; i++) {
        const left = i % 2 === 0,
          x = (left ? r.range(50, 190) : r.range(890, 1030)) * (W / 1080),
          y = r.range(0.29, 0.77) * H,
          kind = r.int(0, 3),
          s = r.range(16, 30),
          ph = r() * TAU,
          k = R.ease.outCubic(clamp((t - 0.3 - i * 0.12) / 0.6));
        if (k <= 0) continue;
        ctx.save();
        ctx.translate(x, y + Math.sin(T * 0.8 + ph) * 7);
        ctx.rotate(Math.sin(T * 0.5 + ph) * 0.25);
        ctx.strokeStyle = ctx.fillStyle = i % 3 === 0 ? cur.spot : rgba(cur.line, 0.7);
        ctx.beginPath();
        if (kind === 0) {
          ctx.moveTo(-s * k, 0);
          ctx.lineTo(s * k, 0);
          ctx.moveTo(0, -s * k);
          ctx.lineTo(0, s * k);
        } else if (kind === 1) ctx.arc(0, 0, s * 0.7, -PI / 2, -PI / 2 + TAU * k);
        else if (kind === 2)
          for (let j = 0; j <= 20 * k; j++) ctx.lineTo(-s * 1.4 + j * s * 0.14, Math.sin(j * 0.9) * s * 0.34);
        else
          for (let j = 0; j < 3; j++) {
            ctx.moveTo(j * 16 - 16 + 3 * k, 0);
            ctx.arc(j * 16 - 16, 0, 3 * k, 0, TAU);
          }
        if (kind === 3) ctx.fill();
        else ctx.stroke();
        ctx.restore();
      }
    },

    character: { name: 'Lin', draw: drawLin, poses: R.POSES },
    aspects: ['9:16', '16:9', '1:1'], // the frames it draws (//@aspect): the page is laid out from W, H and the stage zone

    titleStyle: {
      font: 'display',
      weight: 600,
      size: 124,
      lineHeight: 1.02,
      effect: 'fade',
      stagger: 0.09,
      dur: 0.7,
      color: P.ink,
      accent: P.accent,
      y: 330,
      maxWidth: 900,
      /** A light serif in the pen's ink; the emphasised word in italics' place gets one pen stroke under it, in the accent. */
      paint(ctx, w) {
        const o = Math.max(3, w.size * 0.045); // the letters cast the accent block too, slid down and to the right
        ctx.fillStyle = cur.tint;
        ctx.fillText(w.text, w.x + o, w.y + o * 1.15);
        ctx.fillStyle = cur.line;
        ctx.fillText(w.text, w.x, w.y);
        if (!w.em) return;
        const k = R.ease.outCubic(clamp(w.k == null ? 1 : w.k)),
          y = w.y + w.size * 0.36;
        ctx.strokeStyle = cur.spot;
        ctx.lineWidth = Math.max(6, w.size * 0.07);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(w.x, y);
        ctx.quadraticCurveTo(w.x + w.w * 0.5 * k, y + w.size * 0.1, w.x + w.w * k, y - w.size * 0.02);
        ctx.stroke();
      },
    },
    captionStyle: { chip: rgba(P.ink, 0.94), color: P.paper, highlight: K.lift(P.accent, 0.72), activeColor: P.ink, weight: 500 },

    transition: { type: 'scan', duration: 0.8, ease: 'ioCubic', line: P.ink, lineWidth: 5 },

    motion: { ease: 'ioCubic', enter: 0.7, exit: 0.4, overshoot: 0, anticipation: 0, settle: 0, follow: 0.1, twos: false, stagger: 1.15, entrance: 'fade', camera: { ease: 'ioSine', amount: 0.05 } },

    sfxPalette: {
      signature: ['click', 'slide', 'pop'],
      transition: { fx: 'slide', gain: 0.5 },
      title: { fx: 'click', gain: 0.35 },
      accent: { fx: 'pop', gain: 0.35 },
      reverb: { size: 0.9, wet: 0.08 },
      tone: 1.1,
      mood: 'calm',
    },

    paint,
  });
})(window.Reel);
