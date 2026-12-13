/*!
 * styles/noir.js — black-and-white film, one red thing
 * ─────────────────────────────────────────────────────────────────────────────
 * Shot on grainy stock with a single hard lamp. Everything is grey: a lit
 * side, a shadow side, a black edge. Light falls through a venetian blind and
 * slides across the wall; the city waits at the bottom of the frame; the film
 * itself flickers, scratches and breathes. Only the accent keeps its colour.
 * Character: Sam.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, rgba, pts, shapes, rng } = R,
    K = R.kit;

  const P = K.palette({
    paper: '#ecebe6',
    ink: '#0d0d10',
    accent: '#c8102e',
    colors: ['#d8d8d4', '#8f9096', '#f4f3ee', '#6c6d74', '#18181c', '#b3b4b9'],
  });
  const BLACK = K.mx(P.ink, '#000000', 0.3),
    WHITE = P.paper,
    cur = { M: null, step: 0 };
  /** Grey by luminance, pushed toward the ends of the scale — except the accent, the one colour the film keeps. */
  const tone = c => {
    if (c === P.accent || (c === P.colors[0] && R.palette)) return c === P.accent ? c : K.gray(c);
    const v = clamp((R.lum(c) - 0.5) * 1.35 + 0.56, 0.14, 0.96);
    return K.mx(BLACK, WHITE, v);
  };

  /** Lit side, shadow side, black edge. `path()` rebuilds the outline. */
  function lit(ctx, path, c, b, lw) {
    path();
    ctx.fillStyle = c;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = K.mx(c, BLACK, 0.62);
    ctx.fillRect(b.cx - b.r * 1.5, b.cy - b.r * 1.5, b.r * 3, b.r * 3);
    ctx.translate(-(b.w * 0.22 + 6), -(b.h * 0.16 + 6)); // the lamp is up and to the left
    path();
    ctx.fillStyle = c;
    ctx.fill();
    ctx.restore();
    path();
    ctx.strokeStyle = BLACK;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        lit(ctx, () => K.path(ctx, Q, o), c, K.box(Q), o.char ? 5 : 6);
      },
      stroke(ctx, D, o, c, w) {
        K.line(ctx, D);
        if (!o.pencil) {
          ctx.save(); // a hard cast shadow, down and to the right
          ctx.translate(9, 12);
          K.line(ctx, D);
          ctx.strokeStyle = rgba(BLACK, 0.55);
          ctx.lineWidth = w;
          ctx.stroke();
          ctx.restore();
          K.line(ctx, D);
        }
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.stroke();
      },
      dot(ctx, x, y, r, o, c) {
        if (r < 10) {
          shapes.circle(ctx, x, y, r);
          ctx.fillStyle = c;
          return ctx.fill();
        }
        lit(ctx, () => shapes.circle(ctx, x, y, r), c, { cx: x, cy: y, w: r * 2, h: r * 2, r }, clamp(r * 0.08, 3, 6));
      },
    },
    { fill: () => tone('#bbbbbb'), line: () => WHITE, tone },
  );

  /** The wall and the city, one plate per mood: a soft pool of lamp light and a skyline with a few lit windows. */
  const set = M =>
    R.sprite('noir:set:' + M.key + P.paper + P.ink + (R.palette ? 'p' : ''), W, H, c => {
      const r = rng(R.hashStr(M.key) + 11),
        lift = { day: 0.3, warm: 0.26, cool: 0.2, night: 0.08, soft: 0.34, vivid: 0.4 }[M.key] * (R.palette ? 0.45 : 1); // a //@palette's paper is lighter than noir's own: the wall stays in the dark, so white type reads
      c.fillStyle = R.grad.linear(c, 0, 0, 0, H, [K.mx(BLACK, WHITE, lift * 0.55), K.mx(BLACK, WHITE, lift), K.mx(BLACK, WHITE, lift * 0.35)]);
      c.fillRect(0, 0, W, H);
      c.fillStyle = R.grad.radial(c, W * 0.42, 820, 60, 900, [rgba(WHITE, R.palette ? 0.1 + lift * 0.3 : 0.2 + lift * 0.3), rgba(WHITE, 0)]);
      c.fillRect(0, 0, W, H);
      let x = -20; // skyline
      c.fillStyle = BLACK;
      while (x < W) {
        const w = r.range(70, 170),
          h = r.range(190, 520);
        c.fillRect(x, H - h, w, h);
        if (r() < 0.4) c.fillRect(x + w * 0.4, H - h - r.range(30, 80), 8, 90); // an aerial
        c.fillStyle = rgba(WHITE, 0.5);
        for (let wy = H - h + 26; wy < H - 150; wy += 44) for (let wx = x + 14; wx < x + w - 20; wx += 30) if (r() < 0.16) c.fillRect(wx, wy, 14, 22);
        c.fillStyle = BLACK;
        x += w + r.range(-6, 14);
      }
    });

  const drawSam = K.mascot({
    paint,
    body: 'dome',
    smooth: false,
    col: () => ({ body: tone('#77787d'), limb: BLACK, arm: tone('#77787d'), hand: tone('#d9d9d5'), ink: BLACK, white: WHITE }),
    shadow: rgba(BLACK, 0.6),
    squash: 0.5,
    face: { y: -236, size: 1.3 },
    extra(ctx, g, api) {
      api.fill(pts.roundRect(-150, -330, 300, 26, 12), BLACK, { smooth: false, seed: 31 }); // hat brim
      api.fill(
        [
          [-92, -326],
          [-78, -420],
          [78, -420],
          [92, -326],
        ],
        tone('#55565b'),
        { smooth: false, seed: 32 },
      );
      api.fill(pts.roundRect(-92, -352, 184, 24, 4), P.accent, { smooth: false, seed: 33 }); // the hat band is the one red thing
      ctx.strokeStyle = BLACK; // coat lapels
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-34, -176);
      ctx.lineTo(0, -116);
      ctx.lineTo(34, -176);
      ctx.moveTo(0, -116);
      ctx.lineTo(0, -62);
      ctx.stroke();
    },
  });

  R.style({
    id: 'noir',
    requires: ['kit'],
    palette: Object.assign({}, P, { ink: WHITE, paper: BLACK, white: '#ffffff' }),
    fonts: { display: 'Abril Fatface', body: 'Special Elite' },
    contrast: () => WHITE,
    blank: ctx => {
      ctx.fillStyle = BLACK;
      ctx.fillRect(0, 0, W, H);
    },

    background(ctx, S) {
      const M = (cur.M = K.mood(S, P));
      ctx.drawImage(set(M), 0, 0);
      // light through a venetian blind, sliding slowly across the wall
      ctx.save();
      ctx.translate(W / 2, 760);
      ctx.rotate(-0.42);
      ctx.fillStyle = rgba(WHITE, M.key === 'night' ? 0.05 : 0.085);
      const drift = (S.T * 16) % 150;
      ctx.beginPath();
      for (let i = -9; i < 9; i++) ctx.rect(-1200, i * 150 + drift, 2400, 78);
      ctx.fill();
      ctx.restore();
    },

    /**
     * The film: grain, a breathing exposure, tramline scratches and dust on twos, a heavy vignette. The grain holds
     * still — grain that changes every frame cannot be compressed, and would make a recording ten times larger.
     */
    // The grain and the vignette are what this style IS; the exposure breathing twelve times a second, the scratches and the
    // dust re-drawn on twos are an accent the encoder pays for on every frame (a sixth of the style's bits on tides, and every
    // frame's exposure moves the whole picture). By default the film holds still (//@texture static: the film as it is at
    // t = 0, as any noir video that wrote the line always had it); //@texture live — or a scene's `texture: 'live'` /
    // `{ accent, from, to }` — runs the projector on purpose, exactly as it always did.
    textureMode: 'static',
    texture(ctx, t) {
      const step = (cur.step = Math.floor(t * 12)),
        r = rng(7000 + step);
      K.grain(ctx, { amount: 0.22, dark: '#000000', light: '#ffffff', coarse: 2 });
      ctx.fillStyle = rgba('#ffffff', 0.015 + 0.035 * r());
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = rgba(WHITE, 0.22);
      for (let i = 0; i < 2; i++) if (r() < 0.55) ctx.fillRect(r.range(40, W - 40), 0, r.range(1, 2.5), H);
      for (let i = 0; i < 3; i++) if (r() < 0.5) ctx.fillRect(r.range(0, W), r.range(0, H), r.range(2, 5), r.range(2, 5));
      K.vignette(ctx, '#000000', 0.62, 0.3, 0.66);
    },

    /** Rain, when the beat is tense; otherwise drifting smoke in the lamp light. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const e = S.beat ? S.beat.intensity : 0.5,
        r = S.rng('weather');
      if (e > 0.62) {
        ctx.strokeStyle = rgba(WHITE, 0.2);
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 70; i++) {
          const x = r.range(-200, W),
            y = (r.range(0, H) + S.T * r.range(1300, 1900)) % (H + 200),
            len = r.range(40, 90);
          if (Math.abs(x - W / 2 + 60) < 300 && y > 520 && y < 1500) continue;
          ctx.moveTo(x, y);
          ctx.lineTo(x + len * 0.28, y + len);
        }
        ctx.stroke();
        return;
      }
      for (let i = 0; i < 5; i++) {
        const x = r.range(0, W) + Math.sin(S.T * 0.2 + i) * 60,
          y = r.range(900 * (H / 1920), 1700 * (H / 1920)) - ((S.T * 14) % 200),
          rad = r.range(180, 320);
        ctx.fillStyle = R.grad.radial(ctx, x, y, 0, rad, [rgba(WHITE, 0.05 * clamp(t)), rgba(WHITE, 0)]);
        ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
    },

    character: { name: 'Sam', draw: drawSam, poses: R.POSES },
    aspects: ['9:16', '16:9', '1:1'], // the frames it draws (//@aspect): its world is laid out from W, H and the aspect map

    titleStyle: {
      font: 'display',
      weight: 400,
      size: 112,
      lineHeight: 1.08,
      effect: 'fade',
      stagger: 0.1,
      dur: 0.6,
      color: WHITE,
      accent: P.accent,
      y: 330,
      maxWidth: 880,
      /** Title-card lettering: white with a hard black shadow; the emphasised words are the red thing. */
      paint(ctx, w) {
        R.type.paintWord(ctx, w.text, w.x, w.y, {
          color: w.em ? P.accent : WHITE,
          shadow: { color: BLACK, dx: w.size * 0.05, dy: w.size * 0.07 },
          stroke: w.em ? { color: BLACK, width: w.size * 0.05 } : null,
        });
      },
    },
    captionStyle: { chip: rgba(BLACK, 0.92), color: WHITE, highlight: P.accent, activeColor: '#ffffff', weight: 400, word: { upper: true, outline: 0.12 } },

    transition: { type: 'iris', duration: 1.0, ease: 'ioCubic', feather: 70 },

    sfxPalette: {
      signature: ['shutter', 'heartbeat', 'thud'],
      transition: { fx: 'shutter', gain: 0.6 },
      title: { fx: 'thud', gain: 0.4 },
      accent: { fx: 'heartbeat', gain: 0.5 },
      reverb: { size: 1.8, wet: 0.2 },
      tone: 0.85,
      mood: 'tense',
    },

    paint,
  });
})(window.Reel);
