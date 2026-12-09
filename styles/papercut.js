/*!
 * styles/papercut.js — layered paper, soft shadows, torn edges, subtle warp
 * ─────────────────────────────────────────────────────────────────────────────
 * Every shape is a "piece": a slightly irregular cut-out with a torn white
 * core at its rim, paper fibre, a top-lit bevel and a soft shadow baked into
 * one cached sprite. Backgrounds are stacks of such pieces that sway a few
 * pixels against each other, which is what sells the depth.
 * Character: Piper, a bird built from seven pieces.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, lerp, ease, rng, seedOf, noise, sprite, grad, rgba, shade, pts, shapes, trace, spline, bbox, ptsKey } = R;

  const PAL = {
    ink: '#3a3238',
    paper: '#f4ecdf',
    white: '#fffaf2',
    accent: '#e4572e',
    orange: '#e4572e',
    gold: '#f3a712',
    leaf: '#a8c256',
    navy: '#29335c',
    blue: '#669bbc',
    rose: '#c84b6b',
    teal: '#2a9d8f',
  };
  PAL.list = [PAL.orange, PAL.blue, PAL.gold, PAL.leaf, PAL.rose, PAL.teal];
  // prettier-ignore
  const MOODS = {
    day:   { sky: '#cfe8ef', layers: ['#a8d0c6', '#7fb8a4', '#5b9a86', '#3f7d6e'], sun: '#f3a712', cloud: '#fffaf2' },
    warm:  { sky: '#f8dcb4', layers: ['#f0b97a', '#e4955c', '#c96f4a', '#9c4f3d'], sun: '#fff1c9', cloud: '#fff3df' },
    cool:  { sky: '#d6ecec', layers: ['#a9d3d8', '#7bb3c4', '#5690a8', '#3c6f8a'], sun: '#fffaf2', cloud: '#ffffff' },
    night: { sky: '#232846', layers: ['#343c6b', '#2c3460', '#252c53', '#1c2242'], sun: '#f6e7c1', cloud: '#414a80', dark: true },
    soft:  { sky: '#f5e1e4', layers: ['#eac3cc', '#d9a3b4', '#bf829c', '#9c6585'], sun: '#fff6e6', cloud: '#fff8f4' },
    vivid: { sky: '#ffd27a', layers: ['#ff9f5a', '#f0704a', '#c84b6b', '#7d3a6e'], sun: '#fff3c4', cloud: '#ffe9b8' },
  };
  if (R.palette) {
    // //@palette — the video's colours as the paper stock: the six slots, the accent, and per mood a sky of the palette's
    // ground with four hill sheets stepping from it down into its hue; the torn rims, the fibre and the shadows stay papercut's
    const p = R.palette,
      mx = (a, b, k) => R.hex(R.mix(a, b, k));
    Object.assign(PAL, { ink: p.ink, paper: p.paper, white: p.white, accent: p.accent, orange: p.colors[0], blue: p.colors[1], gold: p.colors[2], leaf: p.colors[3], rose: p.colors[4], teal: p.colors[5], navy: p.ink });
    PAL.list = p.list.slice();
    for (const k in MOODS) {
      const dark = R.lum(p.moods[k][0]) < 0.5,
        sky = p.moods[k][0],
        deep = dark ? mx(p.ink, '#000000', 0.35) : mx(p.hues[k], p.ink, 0.35);
      MOODS[k] = { sky, layers: [0.24, 0.46, 0.7, 0.94].map((t, i) => (i > 1 ? mx(sky, deep, dark ? t * 0.8 : t) : R.readable(mx(sky, deep, dark ? t * 0.8 : t), sky, dark ? p.white : p.ink, i ? 5 : 6.5))), sun: dark ? p.glow[k] : mx(p.colors[2], p.white, 0.35), cloud: dark ? mx(sky, p.white, 0.22) : p.white, dark };
    }
  }
  const cur = { dark: false, M: MOODS.day };

  // ── paper ────────────────────────────────────────────────────────────────
  const fibre = () =>
    sprite('pc:fibre', 256, 256, c => {
      c.fillStyle = '#fff';
      c.fillRect(0, 0, 256, 256);
      const r = rng(41);
      for (let i = 0; i < 520; i++) {
        const x = r() * 256,
          y = r() * 256,
          a = r() * TAU,
          l = r.range(6, 26);
        c.strokeStyle = `rgba(90,70,50,${r.range(0.03, 0.09).toFixed(3)})`;
        c.lineWidth = r.range(0.6, 1.4);
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        c.stroke();
      }
      for (let i = 0; i < 900; i++) {
        c.fillStyle = `rgba(80,60,40,${r.range(0.02, 0.06).toFixed(3)})`;
        c.fillRect(r() * 256, r() * 256, 1.5, 1.5);
      }
    });
  function densify(P, maxSeg) {
    const out = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length],
        n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / maxSeg));
      for (let j = 0; j < n; j++) out.push([lerp(a[0], b[0], j / n), lerp(a[1], b[1], j / n)]);
    }
    return out;
  }
  /** Hand-cut wobble of an outline; `inset` pulls it toward the centre (the coloured face sits inside the torn core). */
  function cut(P, amp, seed, inset) {
    let cx = 0,
      cy = 0;
    for (const p of P) {
      cx += p[0];
      cy += p[1];
    }
    cx /= P.length;
    cy /= P.length;
    return P.map((p, i) => {
      const dx = p[0] - cx,
        dy = p[1] - cy,
        d = Math.hypot(dx, dy) || 1,
        k = (noise.n1(i * 0.37, seed) - 0.5) * 2 * amp - inset;
      return [p[0] + (dx / d) * k, p[1] + (dy / d) * k];
    });
  }
  /** One paper piece as a cached sprite: shadow, torn core, face, fibre, bevel. */
  function piece(P, color, o = {}) {
    const [bx, by, bw, bh] = bbox(P),
      m = 44,
      res = o.res || clamp(900 / Math.max(bw, bh), 0.5, 1),
      seed = o.seed | 0,
      torn = o.torn !== false;
    const key = o.key || `pc:${ptsKey(P)}:${color}:${seed}:${torn}:${o.shadow}`;
    const img = sprite(key, (bw + 2 * m) * res, (bh + 2 * m) * res, c => {
      c.__scale = res;
      c.scale(res, res);
      c.translate(m - bx, m - by);
      const D = densify(P, 12),
        core = cut(D, torn ? 2.6 : 0.8, seed + 1, 0),
        face = cut(D, torn ? 1.8 : 0.6, seed + 2, torn ? 3.2 : 0);
      c.save();
      R.shadow(c, `rgba(40,26,18,${o.shadow == null ? 0.34 : o.shadow})`, 16, 0, 9);
      c.fillStyle = torn ? '#fbf6ec' : color;
      trace(c, core, true);
      c.fill();
      c.restore();
      c.fillStyle = color;
      trace(c, face, true);
      c.fill();
      c.save();
      trace(c, face, true);
      c.clip();
      c.globalCompositeOperation = 'multiply';
      c.fillStyle = c.createPattern(fibre(), 'repeat');
      c.fillRect(bx - m, by - m, bw + 2 * m, bh + 2 * m);
      c.globalCompositeOperation = 'source-over';
      c.lineWidth = 3;
      c.translate(1.5, 2.2);
      c.strokeStyle = 'rgba(255,255,255,.34)';
      trace(c, face, true);
      c.stroke(); // lit upper-left edge
      c.translate(-3, -4.4);
      c.strokeStyle = 'rgba(0,0,0,.13)';
      trace(c, face, true);
      c.stroke(); // shaded lower-right edge
      c.restore();
    });
    return { img, x: bx - m, y: by - m, w: bw + 2 * m, h: bh + 2 * m };
  }
  /** paint.fill — a paper cut-out. grow 0..1 drops it into place with a little turn. */
  function fill(ctx, P, o = {}) {
    const g = o.grow == null ? 1 : clamp(o.grow);
    if (g <= 0 || P.length < 3) return;
    const s = piece(P, o.color || PAL.orange, o),
      k = g < 1 ? ease.outBack(g) : 1,
      cx = s.x + s.w / 2,
      cy = s.y + s.h / 2;
    ctx.save();
    ctx.globalAlpha *= (o.alpha == null ? 1 : clamp(o.alpha)) * clamp(g * 3);
    if (k !== 1) {
      ctx.translate(cx, cy);
      ctx.rotate((1 - k) * -0.22);
      ctx.scale(k, k);
      ctx.translate(-cx, -cy);
    }
    ctx.drawImage(s.img, s.x, s.y, s.w, s.h);
    ctx.restore();
  }
  /** paint.stroke — a strip of paper laid along a path. */
  function stroke(ctx, P, o = {}) {
    const k = o.progress == null ? 1 : clamp(o.progress);
    if (k <= 0 || P.length < 2) return;
    const d = spline.sample(P, !!o.closed, 8),
      part = k < 1 ? spline.trim(d, 0, k) : d,
      w = o.pencil ? Math.max(3, (o.width || 2) * 1.5) : o.width || 14;
    if (part.length < 2) return;
    ctx.save();
    ctx.globalAlpha *= o.alpha == null ? 1 : clamp(o.alpha);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.save();
    ctx.translate(0, 6);
    ctx.lineWidth = w + 2;
    ctx.strokeStyle = 'rgba(40,26,18,.22)';
    trace(ctx, part, false);
    ctx.stroke();
    ctx.restore();
    ctx.lineWidth = w;
    ctx.strokeStyle = o.color || (cur.dark ? PAL.white : PAL.ink);
    trace(ctx, part, false);
    ctx.stroke();
    if (w > 8) {
      ctx.translate(-1, -w * 0.22);
      ctx.lineWidth = Math.max(1.5, w * 0.16);
      ctx.strokeStyle = 'rgba(255,255,255,.28)';
      trace(ctx, part, false);
      ctx.stroke();
    }
    ctx.restore();
  }
  const discs = new Map();
  function dot(ctx, x, y, r, o = {}) {
    if (r <= 0) return;
    const rq = Math.max(4, Math.round(r / 4) * 4);
    let P = discs.get(rq);
    if (!P) discs.set(rq, (P = pts.circle(0, 0, rq, Math.max(12, Math.round(rq / 2.5)))));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(r / rq, r / rq);
    fill(ctx, P, Object.assign({ color: PAL.gold, torn: rq > 20 }, o, { key: `pc:dot:${rq}:${o.color || PAL.gold}` }));
    ctx.restore();
  }

  // ── Piper ────────────────────────────────────────────────────────────────
  const POSES = R.POSES,
    GEO = { sx: 96, sy: -206, upper: 70, lower: 64 };
  const BODY = pts.ellipse(0, -170, 120, 152, 40),
    BELLY = pts.ellipse(0, -132, 80, 98, 32),
    WING = pts.leaf(0, 0, 150, 88, 0, 12),
    TUFT = pts.leaf(0, 0, 62, 30, 0, 8),
    BEAK = [
      [-24, -10],
      [24, -10],
      [0, 28],
    ],
    EYE = pts.circle(0, 0, 34, 20);
  const part = (ctx, P, color, key, x, y, rot, sx, sy) => {
    ctx.save();
    ctx.translate(x || 0, y || 0);
    if (rot) ctx.rotate(rot);
    if (sx != null) ctx.scale(sx, sy == null ? sx : sy);
    fill(ctx, P, { color, key: 'pc:piper:' + key, seed: 3 });
    ctx.restore();
  };
  function drawPiper(ctx, pose, t) {
    const g = R.rig(POSES, pose, t, GEO),
      p = g.p;
    ctx.fillStyle = 'rgba(40,26,18,.2)';
    ctx.beginPath();
    ctx.ellipse(0, 10, 118 * (1 - g.lift / 260), 16, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.translate(0, -g.lift);
    ctx.rotate(g.tilt);
    ctx.scale(1 + g.squash, 1 - g.squash);
    for (const s of [-1, 1])
      stroke(
        ctx,
        [
          [s * 40, -30],
          [s * 42, -2],
          [s * 66, 0],
        ],
        { color: PAL.orange, width: 10 },
      );
    for (let i = -1; i <= 1; i++) part(ctx, TUFT, i ? PAL.gold : PAL.orange, 'tuft' + i, 0, -312, -PI / 2 + i * 0.5 + g.sway * 0.9);
    part(
      ctx,
      WING,
      '#1f7f73',
      'wingL',
      g.arms[0].sx,
      g.arms[0].sy,
      Math.atan2(g.arms[0].hy - g.arms[0].sy, g.arms[0].hx - g.arms[0].sx),
      Math.hypot(g.arms[0].hx - g.arms[0].sx, g.arms[0].hy - g.arms[0].sy) / 128,
      1,
    );
    part(ctx, BODY, PAL.teal, 'body');
    part(ctx, BELLY, PAL.white, 'belly');
    part(
      ctx,
      WING,
      '#1f7f73',
      'wingR',
      g.arms[1].sx,
      g.arms[1].sy,
      Math.atan2(g.arms[1].hy - g.arms[1].sy, g.arms[1].hx - g.arms[1].sx),
      Math.hypot(g.arms[1].hx - g.arms[1].sx, g.arms[1].hy - g.arms[1].sy) / 128,
      1,
    );
    for (const s of [-1, 1]) part(ctx, EYE, PAL.white, 'eye', s * 42 + p.lookX * 4, -232 + p.lookY * 3);
    R.face(ctx, g, { x: 0, y: -232, eye: 42, size: 1.25, ink: PAL.ink, white: PAL.white, mouth: false, line: 5 });
    const v = R.talking && R.talking(), // lip-sync: the beak opens as far as the voice does (modules/kinetic.js)
      open = v ? (v.shape === 'closed' ? 0 : clamp(v.open)) : p.mouth === 'open' || p.mouth === 'grin' || p.mouth === 'o' ? 1 : 0;
    if (open > 0.12) part(ctx, BEAK, '#c04a22', 'beak2', p.lookX * 4, -176 - (1 - open) * 8, 0.12, 0.8, 1);
    part(ctx, BEAK, PAL.gold, 'beak', p.lookX * 4, -190 - open * 6);
    ctx.restore();
  }

  R.style({
    id: 'papercut',
    palette: PAL,
    fonts: { display: 'Playpen Sans', body: 'Nunito' },
    moods: MOODS,
    contrast: () => (cur.dark ? PAL.white : PAL.ink),
    init() {
      fibre();
    },

    /** Sky sheet, a sun disc, drifting clouds, and four hill layers swaying against each other. */
    background(ctx, S) {
      const def = S.def.bg,
        M = (cur.M = Object.assign({}, MOODS[(def && def.mood) || def] || MOODS.day, def && typeof def === 'object' ? def : null)),
        T = S.T,
        seed = S.seed('bg'),
        r = S.rng('bg');
      cur.dark = !!M.dark;
      ctx.fillStyle = M.sky;
      ctx.fillRect(0, 0, W, H);
      // A scene built from blocks keeps the middle of the sky for its figure: the disc peeks in at a top corner and the
      // clouds cross the strip above the title — never behind the block (Reel.blocks.keepout). A scene without blocks
      // keeps the historic sky.
      const keep = R.blocks && R.blocks.keepout ? R.blocks.keepout(S) : null,
        nine = W === 1080 && H === 1920,
        sx0 = r.range(640, 860),
        sy0 = r.range(600, 760),
        left = keep ? (S.seed('sun') & 1) === 1 : false,
        sx = keep ? (left ? (nine ? 170 : 96) : W - (nine ? 170 : 96)) : sx0,
        sy = keep ? (nine ? 64 : 20) : sy0;
      ctx.save();
      ctx.translate(sx, sy + Math.sin(T * 0.5) * 6);
      fill(ctx, pts.circle(0, 0, 128, 40), { color: M.sun, key: 'pc:sun:' + M.sun, shadow: 0.22 });
      ctx.restore();
      for (let i = 0; i < 2; i++) {
        const y0 = r.range(520, 900),
          sp = r.range(6, 14) * (i ? -1 : 1),
          x0 = r.range(100, 900),
          y = keep ? (nine ? 84 + i * 62 : H * (0.035 + i * 0.04)) + ((y0 - 520) / 380) * 26 : y0,
          sc = keep ? 0.52 + i * 0.16 : 0.8 + i * 0.3,
          span = W + 420;
        ctx.save();
        ctx.translate(((((x0 + T * sp) % span) + span) % span) - 200, y);
        ctx.scale(sc, sc);
        fill(ctx, pts.cloud(0, 0, 300, 120, 2 + i), { color: M.cloud, key: `pc:cloud:${i}:${M.cloud}`, shadow: 0.18 });
        ctx.restore();
      }
      for (let i = 0; i < 4; i++) {
        const y0 = 1060 + i * 165,
          s = piece(pts.hill(-90, 1170, y0, 76 - i * 10, 2020, (seed % 97) + i * 3, 18), M.layers[i], {
            key: `pc:hill:${S.i}:${i}:${M.layers[i]}`,
            seed: i,
            res: 1,
          });
        // the warp: each sheet drifts a few pixels against its neighbours — nearer sheets move more, in whole-pixel steps like stop-motion
        ctx.drawImage(
          s.img,
          Math.round(s.x + Math.sin(T * 0.35 + i * 1.3) * (4 + i * 4)),
          Math.round(s.y + Math.sin(T * 0.27 + i * 2.1) * (1 + i)),
          s.w,
          s.h,
        );
      }
    },

    /** Fibre over the whole sheet and a soft vignette. */
    texture(ctx) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(
        sprite('pc:fibre:full', W, H, (c, w, h) => {
          c.fillStyle = c.createPattern(fibre(), 'repeat');
          c.fillRect(0, 0, w, h);
          c.fillStyle = grad.radial(c, w / 2, h / 2, h * 0.32, h * 0.62, ['rgba(255,255,255,0)', 'rgba(120,90,60,.28)']);
          c.fillRect(0, 0, w, h);
        }),
        0,
        0,
        W,
        H,
      );
    },

    /** Paper snippets tumbling down the edges of the frame. */
    decorate(ctx, S) {
      if (S.def.decor === false) return;
      const r = S.rng('bits'),
        T = S.T;
      for (let i = 0; i < 9; i++) {
        const x0 = r() < 0.5 ? r.range(R.aspect.x(60), R.aspect.x(230)) : r.range(R.aspect.x(850), R.aspect.x(1020)),
          sp = r.range(26, 60),
          y = ((r.range(0, H - 220) + T * sp) % (H - 220)) + 120,
          col = r.pick(PAL.list),
          size = r.range(12, 24),
          ph = r() * TAU;
        ctx.save();
        ctx.translate(x0 + Math.sin(T * 0.8 + ph) * 26, y);
        ctx.rotate(T * 0.9 + ph);
        ctx.scale(1, 0.45 + 0.55 * Math.abs(Math.sin(T * 1.3 + ph))); // flat pieces flipping as they fall
        ctx.fillStyle = 'rgba(40,26,18,.18)';
        ctx.fillRect(-size / 2 + 3, -size / 2 + 5, size, size);
        ctx.fillStyle = col;
        ctx.fillRect(-size / 2, -size / 2, size, size);
        ctx.restore();
      }
    },

    character: { name: 'Piper', draw: drawPiper, poses: POSES },
    aspects: ['9:16', '16:9', '1:1'], // the frames it draws (//@aspect): its world is laid out from W, H and the aspect map

    titleStyle: {
      font: 'display',
      weight: 800,
      size: 92,
      lineHeight: 1.22, // two strips of paper on neighbouring lines keep a gap between them
      emPad: 0.17, // the strip behind an emphasised word (0.14 of the size each side) and air beyond it: it never touches the next word
      effect: 'slide',
      stagger: 0.09,
      dur: 0.6,
      color: PAL.ink,
      accent: PAL.accent,
      y: 330,
      maxWidth: 900,
      /** Cut-out lettering; emphasised words sit on their own strip of paper. */
      paint(ctx, w) {
        if (w.em) {
          ctx.save();
          ctx.rotate(-0.025);
          R.shadow(ctx, 'rgba(40,26,18,.3)', 12, 0, 7);
          ctx.fillStyle = PAL.accent;
          shapes.roundRect(ctx, w.x - w.size * 0.14, w.y - w.size * 0.56, w.w + w.size * 0.28, w.size * 1.12, 8);
          ctx.fill();
          ctx.restore();
          ctx.fillStyle = PAL.white;
          ctx.fillText(w.text, w.x, w.y);
          return;
        }
        ctx.fillStyle = 'rgba(40,26,18,.24)';
        ctx.fillText(w.text, w.x + 2, w.y + 5);
        ctx.fillStyle = cur.dark ? PAL.white : PAL.ink;
        ctx.fillText(w.text, w.x, w.y);
      },
    },
    captionStyle: { chip: 'rgba(58,50,56,.92)', color: PAL.white, highlight: PAL.gold, activeColor: PAL.ink },

    transition: { type: 'tear', duration: 1.0, ease: 'ioCubic', paper: '#fbf6ec', jag: 80, rim: 18 },

    sfxPalette: {
      signature: ['paperRustle', 'paperTear', 'click'],
      transition: { fx: 'paperTear', gain: 0.9 },
      title: { fx: 'paperRustle', gain: 0.4 },
      accent: { fx: 'click', gain: 0.6 },
      reverb: { size: 1.1, wet: 0.12 },
      tone: 0,
      mood: 'calm',
    },

    paint: { fill, stroke, dot, piece },
  });
})(window.Reel);
