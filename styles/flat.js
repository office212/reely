/*!
 * styles/flat.js — bold flat vector, candy colours, springy motion
 * ─────────────────────────────────────────────────────────────────────────────
 * No gradients, no outlines: solid shapes with a hard offset shadow, big
 * breathing blobs behind, confetti that springs in at the edges, sticker-style
 * titles. Everything overshoots a little and settles. Character: Bobo.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, ease, spring, sprite, grad, rgba, shade, pts, shapes, trace, spline, bbox } = R;

  const PAL = {
    ink: '#1f2340',
    paper: '#fff6ea',
    white: '#ffffff',
    accent: '#ff5d73',
    coral: '#ff5d73',
    sun: '#ffc93c',
    mint: '#3ddc97',
    sky: '#4cc9f0',
    violet: '#9b5de5',
    orange: '#ff924c',
    pink: '#ff8fab',
  };
  PAL.list = [PAL.coral, PAL.sky, PAL.sun, PAL.mint, PAL.violet, PAL.orange];
  // prettier-ignore
  const MOODS = {
    day:   { bg: '#bfe9ff', blob: ['#9bdcff', '#e3f6ff'], ground: '#3ddc97' },
    warm:  { bg: '#ffe2b8', blob: ['#ffc98f', '#fff1d6'], ground: '#ff924c' },
    cool:  { bg: '#c9f2e3', blob: ['#9be7cf', '#e6fbf3'], ground: '#4cc9f0' },
    night: { bg: '#272a5a', blob: ['#34387a', '#1f2148'], ground: '#9b5de5', dark: true },
    soft:  { bg: '#ffe3ec', blob: ['#ffc7d9', '#fff3f7'], ground: '#ff8fab' },
    vivid: { bg: '#ffd166', blob: ['#ff9f6b', '#ffe8a3'], ground: '#ff5d73' },
  };
  if (R.palette) {
    // //@palette — the video's colours: the six slots, the accent and a ground per mood (its hue as the hill, the blobs a
    // step either side of the ground); the hard shadows, the dot grid and the confetti stay flat's own
    const p = R.palette,
      mx = (a, b, k) => R.hex(R.mix(a, b, k));
    Object.assign(PAL, { ink: p.ink, paper: p.paper, white: p.white, accent: p.accent, coral: p.colors[0], sky: p.colors[1], sun: p.colors[2], mint: p.colors[3], violet: p.colors[4], orange: p.colors[5], pink: mx(p.colors[5], p.white, 0.35) });
    PAL.list = p.list.slice();
    for (const k in MOODS) {
      const dark = R.lum(p.moods[k][0]) < 0.5,
        bg = p.moods[k][0];
      MOODS[k] = { bg, blob: dark ? [mx(bg, p.glow[k], 0.16), mx(bg, '#000000', 0.22)] : [mx(bg, p.hues[k], 0.22), mx(bg, p.white, 0.55)], ground: dark ? p.glow[k] : mx(p.hues[k], p.white, 0.4), dark }; // a light mood's hill is a pale tint of its hue: dark labels stand on it
    }
  }
  const cur = { dark: false, M: MOODS.day },
    SHADOW = 'rgba(31,35,64,.17)';

  // ── paint ────────────────────────────────────────────────────────────────
  /** Solid shape with a hard offset shadow. grow 0..1 springs it in from its centre. */
  function fill(ctx, P, o = {}) {
    const g = o.grow == null ? 1 : clamp(o.grow);
    if (g <= 0 || P.length < 3) return;
    const b = bbox(P),
      cx = o.cx == null ? b[0] + b[2] / 2 : o.cx,
      cy = o.cy == null ? b[1] + b[3] / 2 : o.cy,
      k = g < 1 ? ease.springy(g) : 1;
    ctx.save();
    ctx.globalAlpha *= o.alpha == null ? 1 : clamp(o.alpha);
    if (k !== 1) {
      ctx.translate(cx, cy);
      ctx.scale(k, k);
      ctx.translate(-cx, -cy);
    }
    if (o.shadow !== false) {
      ctx.save();
      ctx.translate(10, 12);
      ctx.fillStyle = SHADOW;
      trace(ctx, P, true, o.smooth);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = o.color || PAL.coral;
    trace(ctx, P, true, o.smooth);
    ctx.fill();
    ctx.restore();
  }
  /** Fat round-capped line; progress 0..1 draws it on. */
  function stroke(ctx, P, o = {}) {
    const k = o.progress == null ? 1 : clamp(o.progress);
    if (k <= 0 || P.length < 2) return;
    const d = spline.sample(P, !!o.closed, 8),
      part = k < 1 ? spline.trim(d, 0, k) : d;
    if (part.length < 2) return;
    ctx.save();
    ctx.globalAlpha *= o.alpha == null ? 1 : clamp(o.alpha);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.lineWidth = o.pencil ? Math.max(3, (o.width || 2) * 1.6) : o.width || 14;
    if (o.shadow !== false && !o.pencil) {
      ctx.save();
      ctx.translate(6, 8);
      ctx.strokeStyle = SHADOW;
      trace(ctx, part, false);
      ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = o.color || (cur.dark ? PAL.white : PAL.ink);
    trace(ctx, part, false);
    ctx.stroke();
    ctx.restore();
  }
  function dot(ctx, x, y, r, o = {}) {
    if (r <= 0) return;
    ctx.save();
    ctx.globalAlpha *= o.alpha == null ? 1 : clamp(o.alpha);
    if (o.shadow !== false && r > 8) {
      ctx.fillStyle = SHADOW;
      shapes.circle(ctx, x + r * 0.16, y + r * 0.2, r);
      ctx.fill();
    }
    ctx.fillStyle = o.color || PAL.coral;
    shapes.circle(ctx, x, y, r);
    ctx.fill();
    ctx.restore();
  }

  // ── Bobo ─────────────────────────────────────────────────────────────────
  const POSES = R.POSES,
    GEO = { sx: 100, sy: -196, upper: 64, lower: 58 },
    BODY = pts.squircle(0, -190, 132, 3.4, 56);
  function drawBobo(ctx, pose, t) {
    const g = R.rig(POSES, pose, t, GEO),
      p = g.p,
      col = PAL.coral,
      dark = shade(col, -0.16),
      sq = g.squash * 2.4; // flat = extra squash and stretch
    ctx.fillStyle = 'rgba(31,35,64,.16)';
    ctx.beginPath();
    ctx.ellipse(0, 8, 124 * (1 - g.lift / 260), 18, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.translate(0, -g.lift * 1.3);
    ctx.rotate(g.tilt);
    ctx.scale(1 + sq, 1 - sq);
    ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      // legs + shoes
      ctx.strokeStyle = PAL.ink;
      ctx.lineWidth = 20;
      ctx.beginPath();
      ctx.moveTo(s * 46, -74);
      ctx.lineTo(s * 48, -14);
      ctx.stroke();
      ctx.fillStyle = PAL.ink;
      shapes.roundRect(ctx, s * 54 - 30, -24, 60, 26, 13);
      ctx.fill();
    }
    ctx.fillStyle = col;
    trace(ctx, BODY, true);
    ctx.fill();
    ctx.fillStyle = shade(col, 0.24);
    ctx.beginPath();
    ctx.ellipse(0, -138, 82, 60, 0, 0, TAU);
    ctx.fill(); // belly
    const ax = g.sway * 92 + 12; // springy antenna
    ctx.strokeStyle = PAL.ink;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(0, -318);
    ctx.quadraticCurveTo(g.sway * 58, -362, ax, -386);
    ctx.stroke();
    ctx.fillStyle = PAL.sun;
    shapes.circle(ctx, ax, -396, 18);
    ctx.fill();
    for (const a of g.arms) {
      // noodle arms
      ctx.strokeStyle = dark;
      ctx.lineWidth = 30;
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.quadraticCurveTo(a.ex, a.ey, a.hx, a.hy);
      ctx.stroke();
      ctx.fillStyle = dark;
      shapes.circle(ctx, a.hx, a.hy, 22);
      ctx.fill();
    }
    ctx.fillStyle = rgba(PAL.pink, 0.5 + p.blush * 0.5);
    for (const s of [-1, 1]) {
      shapes.circle(ctx, s * 76, -208, 20);
      ctx.fill();
    }
    R.face(ctx, g, { x: 0, y: -240, eye: 30, size: 1.4, ink: PAL.ink, white: PAL.white, tongue: PAL.pink, mouthY: 30 });
    ctx.restore();
  }

  R.style({
    id: 'flat',
    palette: PAL,
    fonts: { display: 'Fredoka', body: 'Fredoka' },
    moods: MOODS,
    contrast: () => (cur.dark ? PAL.white : PAL.ink),

    background(ctx, S) {
      const def = S.def.bg,
        M = (cur.M = Object.assign({}, MOODS[(def && def.mood) || def] || MOODS.day, def && typeof def === 'object' ? def : null)),
        T = S.T,
        r = S.rng('bg');
      cur.dark = !!M.dark;
      ctx.fillStyle = M.bg;
      ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 3; i++) {
        // big blobs that breathe
        const x = r.range(100, 980),
          y = r.range(320, 1250),
          rad = r.range(260, 420);
        ctx.fillStyle = M.blob[i % 2];
        R.blob(ctx, x + Math.sin(T * 0.3 + i * 2) * 30, y + Math.cos(T * 0.25 + i) * 24, rad, {
          seed: S.seed('b' + i),
          wobble: 0.22,
          t: T,
          speed: 0.25,
          points: 9,
        });
        ctx.fill();
      }
      const off = (T * 12) % 90; // drifting dot grid, one path
      ctx.fillStyle = rgba(M.dark ? '#ffffff' : PAL.ink, 0.07);
      ctx.beginPath();
      for (let row = -1, y = off - 90; y < H; y += 90, row++)
        for (let x = row & 1 ? 45 : 0; x < W; x += 90) {
          ctx.moveTo(x + 5, y);
          ctx.arc(x, y, 5, 0, TAU);
        }
      ctx.fill();
      ctx.fillStyle = M.ground; // the hill everyone stands on
      ctx.beginPath();
      ctx.ellipse(W / 2, H + 200, W * 1.15, 720, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = rgba('#ffffff', 0.16);
      ctx.beginPath();
      ctx.ellipse(W / 2 - 160, H + 240, W * 1.05, 720, 0, 0, TAU);
      ctx.fill();
    },

    /** Soft corner vignette — the only gradient in the style. */
    texture(ctx) {
      ctx.drawImage(
        sprite('flat:vignette', W / 4, H / 4, (c, w, h) => {
          c.fillStyle = grad.radial(c, w / 2, h / 2, h * 0.34, h * 0.62, ['rgba(31,35,64,0)', 'rgba(31,35,64,.2)']);
          c.fillRect(0, 0, w, h);
        }),
        0,
        0,
        W,
        H,
      );
    },

    /** Confetti springs in around the edges; busier on high-energy beats. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const r = S.rng('confetti'),
        n = Math.round(10 + 14 * (S.beat ? S.beat.intensity : 0.5)),
        T = S.T;
      for (let i = 0; i < n; i++) {
        const x = r.range(60, 1020),
          y = r.range(560, 1480),
          kind = r.int(0, 4),
          col = r.pick(PAL.list),
          size = r.range(14, 30),
          at = 0.5 + r() * 2.5,
          ph = r() * TAU,
          rot = r() * TAU;
        if (Math.abs(x - W / 2) < 330 * (W / 1080)) continue; // the middle belongs to the scene
        const k = spring(t - at, { stiffness: 220, damping: 11 });
        if (k <= 0) continue;
        ctx.save();
        ctx.translate(x + Math.sin(T * 0.9 + ph) * 10, y + Math.cos(T * 1.1 + ph) * 14);
        ctx.rotate(rot + Math.sin(T * 0.7 + ph) * 0.4);
        ctx.scale(k, k);
        ctx.fillStyle = ctx.strokeStyle = col;
        ctx.lineWidth = size * 0.3;
        ctx.lineCap = 'round';
        if (kind === 0) {
          shapes.circle(ctx, 0, 0, size * 0.5);
          ctx.fill();
        } else if (kind === 1) {
          shapes.cross(ctx, 0, 0, size * 1.2);
          ctx.fill();
        } else if (kind === 2) {
          shapes.ring(ctx, 0, 0, size * 0.6, size * 0.32);
          ctx.fill('evenodd');
        } else if (kind === 3) {
          shapes.star(ctx, 0, 0, size * 0.7, size * 0.3, 5);
          ctx.fill();
        } else {
          trace(ctx, pts.wave(-size, 0, size, size * 0.3, size, 0, 12), false);
          ctx.stroke();
        }
        ctx.restore();
      }
    },

    character: { name: 'Bobo', draw: drawBobo, poses: POSES },
    aspects: ['9:16', '16:9', '1:1'], // the frames it draws (//@aspect): its world is laid out from W and H

    titleStyle: {
      font: 'display',
      weight: 700,
      size: 108,
      lineHeight: 1.06,
      effect: 'pop',
      stagger: 0.08,
      dur: 0.6,
      color: PAL.ink,
      accent: PAL.accent,
      y: 330,
      maxWidth: 900,
      /** Sticker lettering: thick contrasting outline and a hard drop shadow. */
      paint(ctx, w) {
        R.type.paintWord(ctx, w.text, w.x, w.y, {
          color: w.em ? PAL.accent : cur.dark ? PAL.white : PAL.ink,
          stroke: { color: cur.dark ? PAL.ink : PAL.white, width: w.size * 0.15 },
          shadow: { color: 'rgba(31,35,64,.3)', dx: 0, dy: w.size * 0.09 },
        });
      },
    },
    captionStyle: { chip: 'rgba(31,35,64,.92)', color: PAL.white, highlight: PAL.sun, activeColor: PAL.ink },

    transition: { type: 'wipe', duration: 0.85, ease: 'ioQuart', angle: -0.3, feather: 3, bands: [PAL.sun, PAL.accent], bandWidth: 170 },

    sfxPalette: {
      signature: ['bloop', 'slide', 'pop'],
      transition: { fx: 'whoosh', gain: 0.7 },
      title: { fx: 'bloop', gain: 0.4 },
      accent: { fx: 'boing', gain: 0.5 },
      reverb: { size: 1.0, wet: 0.1 },
      tone: 1,
      mood: 'playful',
    },

    paint: { fill, stroke, dot },
  });
})(window.Reel);
