/*!
 * styles/neon.js — glowing line-art on dark
 * ─────────────────────────────────────────────────────────────────────────────
 *   tubes    every line is drawn four times with additive blending: a wide
 *            faint halo, a mid glow, the coloured tube, and a white-hot core.
 *   bloom    multi-pass: the finished frame is copied down to 1/4, squared
 *            (a soft bright-pass), halved twice more, and all three levels are
 *            added back — small, medium and wide glow.
 *   flicker  tubes dip for a frame now and then, driven by seeded noise.
 *   trails   two lights run round the frame edge dragging tapered tails.
 * Character: Volt, a hovering line-art robot.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, ease, noise, sprite, makeCanvas, grad, rgba, pts, shapes, trace, spline, bbox } = R;

  const PAL = {
    ink: '#eaf6ff',
    paper: '#0b0d1f',
    white: '#ffffff',
    accent: '#ff3df0',
    magenta: '#ff3df0',
    cyan: '#22e3ff',
    lime: '#b6ff3d',
    yellow: '#ffe53d',
    orange: '#ff7a3d',
    violet: '#8a5cff',
  };
  PAL.list = [PAL.cyan, PAL.magenta, PAL.yellow, PAL.lime, PAL.orange, PAL.violet];
  // Every mood is dark; they differ in the colour of the horizon and the grid.
  // prettier-ignore
  const MOODS = {
    day:   { sky: ['#0a1030', '#131a52', '#1b2a78'], glow: '#22e3ff', grid: '#22e3ff', sun: ['#ffe53d', '#ff3df0'] },
    warm:  { sky: ['#1a0a26', '#3a1040', '#6a1a48'], glow: '#ff7a3d', grid: '#ff3df0', sun: ['#ffe53d', '#ff7a3d'] },
    cool:  { sky: ['#041a26', '#07304a', '#0b4a66'], glow: '#22e3ff', grid: '#b6ff3d', sun: ['#b6ff3d', '#22e3ff'] },
    night: { sky: ['#05060f', '#0b0d1f', '#141838'], glow: '#8a5cff', grid: '#8a5cff', sun: ['#eaf6ff', '#8a5cff'] },
    soft:  { sky: ['#120a2e', '#2a1458', '#472080'], glow: '#ff3df0', grid: '#8a5cff', sun: ['#ffd1f7', '#8a5cff'] },
    vivid: { sky: ['#20062c', '#56105a', '#a01868'], glow: '#ffe53d', grid: '#ff3df0', sun: ['#ffe53d', '#ff3df0'] },
  };
  if (R.palette) {
    // //@palette — the video's colours as gas in the tubes: each slot lifted until it glows on the dark, every mood a
    // night sky built from the palette's ink and that mood's hue; the tubes, the bloom, the grid and the sun stay neon's
    const p = R.palette,
      mx = (a, b, k) => R.hex(R.mix(a, b, k)),
      B = p.colors.map(c => R.lift(c, 0.82)),
      base = mx(p.ink, '#02030a', 0.74);
    Object.assign(PAL, { ink: mx(p.paper, '#ffffff', 0.5), paper: base, accent: R.lift(p.accent, 0.72), magenta: R.lift(p.accent, 0.72), cyan: B[1], yellow: B[2], lime: B[3], violet: B[4], orange: B[5] });
    if (PAL.cyan === PAL.magenta) PAL.cyan = B[0];
    PAL.list = [B[1], B[0], B[2], B[3], B[5], B[4]];
    /** Is a colour a yellow (hue 40°…100°, saturated)? */
    const yellowish = c => {
      const [r, gg, b] = [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)],
        mxc = Math.max(r, gg, b),
        mnc = Math.min(r, gg, b);
      if (mxc - mnc < 60) return false;
      let h = mxc === r ? ((gg - b) / (mxc - mnc)) * 60 : mxc === gg ? (2 + (b - r) / (mxc - mnc)) * 60 : (4 + (r - gg) / (mxc - mnc)) * 60;
      if (h < 0) h += 360;
      return h >= 40 && h <= 100;
    };
    for (const k in MOODS) {
      const g = R.lift(p.hues[k], 0.72),
        n = (['day', 'warm', 'cool', 'night', 'soft', 'vivid'].indexOf(k) + 2) % 6;
      // a yellow sunk into a night sky is olive mud: the sky takes it warmed toward the accent (a synthwave dusk) instead
      const sk = yellowish(g) ? mx(g, PAL.accent, 0.6) : g;
      MOODS[k] = { sky: [mx(base, '#000000', 0.3), R.sink(mx(base, sk, k === 'night' ? 0.1 : 0.2), 0.3), R.sink(mx(base, sk, k === 'night' ? 0.2 : k === 'vivid' ? 0.3 : 0.26), 0.4)], glow: g, grid: k === 'night' ? g : B[n] === g ? PAL.magenta : B[n], sun: [mx(B[2], '#ffffff', 0.3), g === PAL.magenta ? B[4] : PAL.magenta] };
    }
  }
  const cur = { M: MOODS.day },
    // the floor's horizon. At 9:16 it lies under the caption chip (y 1525, where the apps' bottom strip starts): the
    // night sky is the picture from the title down to the captions and the grid floor runs under them. (Before, at the
    // stage's foot — y 1330 — the floor took the lower third and every scene sat in the top 55 % of the frame.)
    // The wide and square frames keep the stage's foot.
    HORIZON = R.aspect.id === '9:16' ? 1525 : R.aspect.y(1330);

  // ── glow primitives ──────────────────────────────────────────────────────
  /** Stroke the current path as a neon tube. path(ctx) must (re)build the path. */
  function tube(ctx, path, color, width, alpha = 1) {
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'lighter';
    for (const [w, a] of [
      [width * 3.6, 0.09],
      [width * 2, 0.2],
      [width, 0.78],
    ]) {
      ctx.lineWidth = w;
      ctx.strokeStyle = rgba(color, a * alpha);
      path(ctx);
      ctx.stroke();
    }
    ctx.lineWidth = Math.max(1.4, width * 0.34);
    ctx.strokeStyle = rgba('#ffffff', 0.9 * alpha);
    path(ctx);
    ctx.stroke();
  }
  function glowDot(ctx, x, y, r, color, alpha = 1) {
    const s = sprite('neon:dot:' + color, 128, 128, c => {
      c.fillStyle = grad.radial(c, 64, 64, 0, 64, [
        [0, '#ffffff'],
        [0.16, '#ffffff'],
        [0.3, color],
        [0.55, rgba(color, 0.3)],
        [1, rgba(color, 0)],
      ]);
      c.fillRect(0, 0, 128, 128);
    });
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= alpha;
    ctx.drawImage(s, x - r * 2.6, y - r * 2.6, r * 5.2, r * 5.2);
    ctx.restore();
  }
  /** paint.fill — a tinted pane of glass with a neon outline. */
  function fill(ctx, P, o = {}) {
    const g = o.grow == null ? 1 : clamp(o.grow);
    if (g <= 0 || P.length < 3) return;
    const b = bbox(P),
      cx = o.cx == null ? b[0] + b[2] / 2 : o.cx,
      cy = o.cy == null ? b[1] + b[3] / 2 : o.cy,
      k = g < 1 ? ease.outBack(g) : 1,
      color = o.color || PAL.cyan,
      a = (o.alpha == null ? 1 : clamp(o.alpha)) * clamp(g * 3);
    ctx.save();
    if (k !== 1) {
      ctx.translate(cx, cy);
      ctx.scale(k, k);
      ctx.translate(-cx, -cy);
    }
    ctx.fillStyle = rgba(color, 0.16 * a);
    trace(ctx, P, true, o.smooth);
    ctx.fill();
    tube(ctx, c => trace(c, P, true, o.smooth), color, o.line || 6, a);
    ctx.restore();
  }
  /** paint.stroke — a neon tube along a path; progress 0..1 lights it up end to end. */
  function stroke(ctx, P, o = {}) {
    const k = o.progress == null ? 1 : clamp(o.progress);
    if (k <= 0 || P.length < 2) return;
    const d = spline.sample(P, !!o.closed, 8),
      part = k < 1 ? spline.trim(d, 0, k) : d;
    if (part.length < 2) return;
    ctx.save();
    const w = o.pencil ? 2.5 : Math.max(3, (o.width || 14) * 0.5);
    tube(ctx, c => trace(c, part, false), o.color || PAL.cyan, w, o.alpha == null ? 1 : clamp(o.alpha));
    if (k < 1) {
      const h = part[part.length - 1];
      glowDot(ctx, h[0], h[1], w * 1.6, o.color || PAL.cyan);
    } // the lit end leads
    ctx.restore();
  }
  function dot(ctx, x, y, r, o = {}) {
    if (r <= 0) return;
    // a large disc of a picture (a bee's head, a flower's heart) is a pane with a tube round it, as every other shape:
    // as a light its white-hot core and the bloom turned it into a white blob. Nodes, stops and points (`as`) and
    // small discs stay lights.
    if (o.as == null && r > DISC) return fill(ctx, pts.circle(x, y, r, 36), { color: o.color, alpha: o.alpha, line: clamp(r * 0.12, 3, 6) });
    glowDot(ctx, x, y, r * 0.72, o.color || PAL.cyan, o.alpha == null ? 1 : clamp(o.alpha));
  }
  const DISC = 26;

  // ── Volt ─────────────────────────────────────────────────────────────────
  const POSES = R.POSES,
    GEO = { sx: 78, sy: -128, upper: 60, lower: 54 };
  function drawVolt(ctx, pose, t) {
    const g = R.rig(POSES, pose, t, GEO),
      p = g.p,
      hover = 26 + Math.sin(t * 2.1) * 7,
      fl = noise.n1(t * 11, 3) > 0.14 ? 1 : 0.45; // a tube that dips now and then
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = grad.radial(ctx, 0, 6, 0, 120, [rgba(PAL.cyan, 0.3), rgba(PAL.cyan, 0)]);
    ctx.save();
    ctx.scale(1, 0.22);
    ctx.beginPath();
    ctx.arc(0, 30, 120 * (1 - g.lift / 300), 0, TAU);
    ctx.fill();
    ctx.restore(); // pool of light on the floor
    ctx.translate(0, -g.lift - hover);
    ctx.rotate(g.tilt);
    ctx.scale(1 + g.squash, 1 - g.squash);
    const C = PAL.cyan,
      Mg = PAL.magenta;
    for (const s of [-1, 1])
      tube(
        ctx,
        c => {
          c.beginPath();
          c.moveTo(s * 30, -44);
          c.lineTo(s * 34, -8);
          c.lineTo(s * 26, 10 + Math.sin(t * 20 + s) * 4);
        },
        PAL.orange,
        4,
        0.8,
      ); // thrusters
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(7,9,26,.82)'; // dark glass behind the tubes, so Volt reads against bright backgrounds
    shapes.roundRect(ctx, -66, -150, 132, 108, 30);
    ctx.fill();
    shapes.roundRect(ctx, -102, -330, 204, 166, 54);
    ctx.fill();
    tube(ctx, c => shapes.roundRect(c, -66, -150, 132, 108, 30), C, 5, fl); // body
    tube(ctx, c => shapes.roundRect(c, -102, -330, 204, 166, 54), C, 6, fl); // head
    for (const s of [-1, 1])
      tube(
        ctx,
        c => {
          c.beginPath();
          c.moveTo(s * 86, -316);
          c.lineTo(s * 104, -372);
          c.lineTo(s * 48, -330);
        },
        Mg,
        4.5,
      ); // ears
    const ax = g.sway * 70;
    tube(
      ctx,
      c => {
        c.beginPath();
        c.moveTo(0, -330);
        c.quadraticCurveTo(ax * 0.5, -372, ax, -398);
      },
      C,
      3.5,
    );
    glowDot(ctx, ax, -404, 12, PAL.yellow, 0.7 + 0.3 * Math.sin(t * 6));
    for (const a of g.arms) {
      tube(
        ctx,
        c => {
          c.beginPath();
          c.moveTo(a.sx, a.sy);
          c.lineTo(a.ex, a.ey);
          c.lineTo(a.hx, a.hy);
        },
        Mg,
        5,
      );
      tube(ctx, c => shapes.circle(c, a.hx, a.hy, 13), Mg, 4);
    }
    tube(ctx, c => shapes.heart(c, 0, -98, 16), PAL.lime, 3, 0.6 + 0.4 * Math.sin(t * 4)); // chest light
    ctx.globalAlpha *= fl;
    R.face(ctx, g, { x: 0, y: -262, eye: 44, size: 1.5, ink: rgba(C, 0.35), white: 'rgba(0,0,0,0)', line: 13, mouthY: 32 }); // glow pass
    R.face(ctx, g, { x: 0, y: -262, eye: 44, size: 1.5, ink: '#eaffff', white: 'rgba(0,0,0,0)', line: 4.5, mouthY: 32 }); // core
    ctx.restore();
  }

  // Bloom buffers (1/4, 1/8, 1/16 of the frame).
  const B = [
    [270, 480],
    [135, 240],
    [68, 120],
  ].map(([w, h]) => ({ w, h, c: null, x: null }));
  function bloomBuf(i) {
    const b = B[i];
    if (!b.c) {
      b.c = makeCanvas(b.w, b.h);
      b.x = b.c.getContext('2d');
    }
    return b;
  }

  R.style({
    id: 'neon',
    palette: PAL,
    glass: true, // its shapes are tinted panes of glass with a tube round them (modules/fx.js fills a liquid so too)
    fonts: { display: 'Orbitron', body: 'Space Grotesk' },
    moods: MOODS,
    contrast: () => PAL.ink,
    /** The colours behind the stage — the sky and the horizon's glow — for words that must read on them (modules/kinetic.js). */
    grounds: () => cur.M.sky.concat([R.hex(R.mix(cur.M.sky[2], cur.M.glow, R.palette ? 0.3 : 0.5))]), // the sky's stops and its glow

    /** Night sky, a slotted sun on the horizon and a perspective grid rolling toward the camera. */
    background(ctx, S) {
      const def = S.def.bg,
        M = (cur.M = Object.assign({}, MOODS[(def && def.mood) || def] || MOODS.day, def && typeof def === 'object' ? def : null)),
        T = S.T;
      // Everything that never moves — sky, stars, sun, horizon glow, the grid's vanishing lines — is one cached plate.
      ctx.drawImage(
        sprite(`neon:plate:${S.i}:${M.sky.join()}:${M.grid}`, W, H, c => {
          const r = S.rng('bg');
          c.fillStyle = grad.linear(c, 0, 0, 0, HORIZON, M.sky);
          c.fillRect(0, 0, W, HORIZON);
          for (let i = 0; i < 80; i++) {
            const x = r() * W,
              y = r() * (HORIZON - 80),
              sz = r.range(1, 3.2);
            c.fillStyle = rgba('#ffffff', r.range(0.25, 0.8));
            c.fillRect(x, y, sz, sz);
          }
          // Synthwave sun: a gradient disc centred on the horizon, so its upper half rises out of the grid, cut by slots
          // that widen toward the horizon. 420 px across, it stays in the lower part of the stage, under the blocks
          // rather than behind them. (Before, a 600 px disc stood 120 px above the horizon with its slots almost all
          // below it, a wide bright shape behind the lower half of every diagram.)
          const sun = makeCanvas(520, 520),
            sc = sun.getContext('2d');
          sc.fillStyle = grad.linear(sc, 0, 10, 0, 260, M.sun);
          sc.beginPath();
          sc.arc(260, 260, 250, 0, TAU);
          sc.fill();
          sc.globalCompositeOperation = 'destination-out';
          for (let i = 0; i < 6; i++) sc.fillRect(0, 254 - i * 24 - (3 + (5 - i) * 1.6), 520, 3 + (5 - i) * 1.6);
          c.save();
          c.beginPath();
          c.rect(0, 0, W, HORIZON);
          c.clip();
          c.globalAlpha = R.palette ? 0.045 : 0.72; // under a //@palette the sun is an afterglow: the labels at the stage's foot read over it
          // at 9:16 the horizon lies under the captions: a larger sun (720 px) rises over them into the stage's foot, where
          // the 420 px one stood before
          const sz = HORIZON > 1400 ? 720 : 420;
          c.drawImage(sun, W / 2 - sz / 2, HORIZON - sz / 2, sz, sz);
          c.restore();
          c.fillStyle = '#05060f';
          c.fillRect(0, HORIZON, W, H - HORIZON);
          c.globalCompositeOperation = 'lighter';
          // the horizon's glow: at 9:16 it rises behind the captions into the stage's lower half, so the sky is lit
          // down there rather than an empty band above a floor
          const low = HORIZON > 1400;
          c.fillStyle = grad.radial(c, W / 2, HORIZON, 0, 760, [rgba(M.glow, R.palette ? (low ? 0.18 : 0.05) : 0.42), rgba(M.glow, R.palette ? (low ? 0.07 : 0.02) : 0.1), rgba(M.glow, 0)]);
          c.save();
          c.translate(W / 2, HORIZON);
          c.scale(1, low ? 0.6 : 0.34);
          c.translate(-W / 2, -HORIZON);
          c.fillRect(-300, HORIZON - 800, W + 600, 1600);
          c.restore();
          c.strokeStyle = rgba(M.grid, 0.34);
          c.lineWidth = 2;
          c.beginPath();
          for (let j = -9; j <= 9; j++) {
            c.moveTo(W / 2 + j * 26, HORIZON);
            c.lineTo(W / 2 + j * 330 * (W / 1080), H + 20);
          }
          c.stroke();
        }),
        0,
        0,
        W,
        H,
      );
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const ph = (T * 0.35) % 1; // the rungs of the grid roll toward the camera
      for (let k = 0; k < 12; k++) {
        const z = (k + ph) / 12,
          y = HORIZON + (H - HORIZON) * Math.pow(z, 2.3);
        ctx.strokeStyle = rgba(M.grid, 0.12 + 0.5 * z);
        ctx.lineWidth = 1 + 2.4 * z;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      ctx.restore();
    },

    /**
     * Multi-pass bloom over the finished frame, then scanlines and a vignette.
     * Down: frame → 1/4 (squared = soft bright-pass) → 1/8 → 1/16.
     * Up:   1/16 is added into 1/8, that into 1/4, and one additive blit puts
     *       the combined glow back on the frame.
     */
    // The bloom, the scanlines and the vignette are what this style IS. The tubes' flicker — the bloom's strength re-drawn
    // fourteen times a second over the whole picture — is an accent the encoder pays for on every frame (a tenth of the
    // style's bits). By default the tubes burn steady (//@texture static: the bloom at its strength at t = 0, which is
    // still drawn from each frame's own picture); //@texture live — or a scene's `texture: 'live'` / `{ accent, from, to }`
    // — flickers them on purpose, exactly as they always did.
    textureMode: 'static',
    texture(ctx, t) {
      const b1 = bloomBuf(0),
        b2 = bloomBuf(1),
        b3 = bloomBuf(2),
        fl = 0.93 + 0.07 * noise.n1(t * 14, 5);
      b1.x.globalAlpha = 1;
      b1.x.globalCompositeOperation = 'copy';
      b1.x.imageSmoothingQuality = 'medium';
      b1.x.drawImage(ctx.canvas, 0, 0, b1.w, b1.h);
      b1.x.globalCompositeOperation = 'multiply';
      b1.x.drawImage(b1.c, 0, 0);
      b2.x.globalAlpha = 1;
      b2.x.globalCompositeOperation = 'copy';
      b2.x.drawImage(b1.c, 0, 0, b2.w, b2.h);
      b3.x.globalCompositeOperation = 'copy';
      b3.x.drawImage(b2.c, 0, 0, b3.w, b3.h);
      b2.x.globalCompositeOperation = 'lighter';
      b2.x.globalAlpha = 0.9;
      b2.x.drawImage(b3.c, 0, 0, b2.w, b2.h);
      b1.x.globalCompositeOperation = 'lighter';
      b1.x.globalAlpha = 0.9;
      b1.x.drawImage(b2.c, 0, 0, b1.w, b1.h);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'low';
      ctx.globalAlpha = 0.5 * fl;
      ctx.drawImage(b1.c, 0, 0, W, H);
      ctx.restore();
      ctx.drawImage(
        sprite('neon:overlay', W, H, (c, w, h) => {
          c.fillStyle = 'rgba(0,0,0,.16)';
          for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1.4); // scanlines
          c.fillStyle = grad.radial(c, w / 2, h / 2, h * 0.3, h * 0.62, ['rgba(0,0,0,0)', 'rgba(0,0,0,.55)']);
          c.fillRect(0, 0, w, h);
        }),
        0,
        0,
        W,
        H,
      );
    },

    /** Two lights circling the frame edge with tapered trails. */
    decorate(ctx, S) {
      if (S.def.decor === false) return;
      const T = S.T;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (let i = 0; i < 2; i++) {
        const col = i ? PAL.magenta : PAL.cyan,
          sp = 0.42 + i * 0.11,
          pos = tt => {
            const a = tt * sp + i * PI;
            return [W / 2 + Math.cos(a) * (W / 2 - 35) * (1 + 0.03 * Math.sin(a * 3)), H / 2 + Math.sin(a) * (H / 2 - 60)];
          };
        for (let k = 26; k >= 1; k--) {
          const a = pos(T - k * 0.03),
            b = pos(T - (k - 1) * 0.03),
            u = 1 - k / 26;
          ctx.strokeStyle = rgba(col, 0.55 * u * u);
          ctx.lineWidth = 2 + 9 * u;
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
          ctx.stroke();
        }
        const h = pos(T);
        glowDot(ctx, h[0], h[1], 9, col);
      }
      ctx.restore();
    },

    character: { name: 'Volt', draw: drawVolt, poses: POSES },
    aspects: ['9:16', '16:9', '1:1'], // the frames it draws (//@aspect): its world is laid out from W, H and the aspect map

    titleStyle: {
      font: 'display',
      weight: 700,
      size: 80,
      lineHeight: 1.24,
      tracking: 0.03,
      effect: 'blur',
      stagger: 0.1,
      dur: 0.6,
      color: PAL.ink,
      accent: PAL.accent,
      y: 330,
      maxWidth: 900,
      /** A sign: coloured tube glow around a white-hot letter, with the odd flicker. */
      paint(ctx, w, t) {
        const col = w.em ? PAL.magenta : PAL.cyan,
          fl = noise.n1(t * 9 + w.i * 7.3, 2) > 0.1 ? 1 : 0.5;
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineJoin = 'round';
        for (const [lw, a] of [
          [w.size * 0.2, 0.06],
          [w.size * 0.09, 0.16],
        ]) {
          ctx.lineWidth = lw;
          ctx.strokeStyle = rgba(col, a * fl);
          ctx.strokeText(w.text, w.x, w.y);
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.lineWidth = w.size * 0.07;
        ctx.strokeStyle = rgba(col, 0.95 * fl);
        ctx.strokeText(w.text, w.x, w.y); // the coloured tube
        ctx.fillStyle = rgba('#ffffff', fl);
        ctx.fillText(w.text, w.x, w.y); // white-hot centre
      },
    },
    captionStyle: { chip: 'rgba(8,10,28,.88)', color: PAL.ink, highlight: PAL.magenta, activeColor: '#ffffff', word: { outline: 0.1, highlight: PAL.magenta } },

    transition: { type: 'iris', duration: 0.85, ease: 'ioCubic', feather: 30, ring: PAL.cyan, ringWidth: 9, ringGlow: 34 },

    sfxPalette: {
      signature: ['neonBuzz', 'zap', 'neonFlick'],
      transition: { fx: 'neonBuzz', gain: 0.6 },
      title: { fx: 'neonFlick', gain: 0.4 },
      accent: { fx: 'zap', gain: 0.5 },
      reverb: { size: 2.2, wet: 0.24 },
      tone: 2,
      mood: 'wonder',
    },

    paint: { fill, stroke, dot, tube, glowDot },
  });
})(window.Reel);
