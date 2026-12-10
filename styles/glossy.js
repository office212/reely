/*!
 * styles/glossy.js — shiny 2D characters, squash and stretch, specular highlights
 * ─────────────────────────────────────────────────────────────────────────────
 * Every shape is lit from the upper left: a body gradient, a dark inner rim,
 * bounce light from below, a broad soft specular and one sharp hot-spot, plus
 * a soft drop shadow — baked into a cached sprite. Motion exaggerates: forms
 * squash on the way down, stretch on the way up, and wobble as they settle.
 * Character: Jelly.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, ease, sprite, grad, rgba, shade, pts, shapes, trace, spline, bbox, ptsKey } = R;

  const PAL = {
    ink: '#22243a',
    paper: '#eef3ff',
    white: '#ffffff',
    accent: '#ff4f8b',
    pink: '#ff4f8b',
    blue: '#3b82f6',
    aqua: '#22d3ee',
    lime: '#84cc16',
    yellow: '#facc15',
    orange: '#fb923c',
    purple: '#a855f7',
  };
  PAL.list = [PAL.blue, PAL.pink, PAL.yellow, PAL.lime, PAL.purple, PAL.orange];
  // prettier-ignore
  const MOODS = {
    day:   { sky: ['#2f9bff', '#86d2ff', '#d4f1ff'], floor: '#2f8fea' },
    warm:  { sky: ['#ff7a45', '#ffb980', '#ffe7c0'], floor: '#f56a3a' },
    cool:  { sky: ['#1fcbae', '#8eeed9', '#d6fbf2'], floor: '#14b196' },
    night: { sky: ['#15173f', '#2b2670', '#4a37a0'], floor: '#2a2470', dark: true },
    soft:  { sky: ['#ff86bd', '#dcbcff', '#f1e4ff'], floor: '#ee6fae' },
    vivid: { sky: ['#ff62b6', '#ff9d6b', '#ffd86e'], floor: '#ff4f8b' },
  };
  if (R.palette) {
    // //@palette — the video's colours moulded in the same plastic: the six slots, the accent, and per mood a studio sweep
    // of the palette's ground with a floor in its hue; the lighting, the highlights and the bokeh stay glossy's own
    const p = R.palette,
      mx = (a, b, k) => R.hex(R.mix(a, b, k));
    Object.assign(PAL, { ink: p.ink, paper: p.paper, white: p.white, accent: p.accent, blue: p.colors[0], pink: p.colors[1], yellow: p.colors[2], lime: p.colors[3], purple: p.colors[4], orange: p.colors[5], aqua: p.colors[1] });
    PAL.list = p.list.slice();
    for (const k in MOODS) {
      const dark = R.lum(p.moods[k][0]) < 0.5,
        [a, b] = p.moods[k];
      MOODS[k] = dark ? { sky: [b, a, mx(a, p.glow[k], 0.22)].map(c => R.readable(c, '#000000', p.white, 7)), floor: mx(a, p.glow[k], 0.3), dark } : { sky: [mx(a, p.hues[k], 0.3), a, mx(b, p.white, 0.5)], floor: mx(p.hues[k], a, 0.25) };
    }
  }
  const cur = { dark: false, M: MOODS.day };

  /** A lit, glossy version of polygon P as a cached sprite. */
  function gloss(P, color, o = {}) {
    const [bx, by, bw, bh] = bbox(P),
      size = Math.sqrt(bw * bh) || 1,
      m = 46,
      res = o.res || clamp(820 / Math.max(bw, bh), 0.5, 1);
    const img = sprite(o.key || `gl:${ptsKey(P)}:${color}:${o.smooth ? 1 : 0}`, (bw + 2 * m) * res, (bh + 2 * m) * res, c => {
      c.__scale = res;
      c.scale(res, res);
      c.translate(m - bx, m - by);
      const path = () => trace(c, P, true, o.smooth);
      c.save();
      R.shadow(c, 'rgba(18,22,60,.3)', 22, 0, 14);
      c.fillStyle = color;
      path();
      c.fill();
      c.restore();
      c.fillStyle = grad.linear(c, bx, by, bx + bw * 0.35, by + bh, [shade(color, 0.36), color, shade(color, -0.32)]);
      path();
      c.fill();
      c.save();
      path();
      c.clip();
      c.lineWidth = size * 0.09;
      c.strokeStyle = rgba(shade(color, -0.5), 0.42);
      path();
      c.stroke(); // dark inner rim
      c.fillStyle = grad.radial(c, bx + bw * 0.64, by + bh * 0.88, 0, size * 0.5, [rgba(shade(color, 0.55), 0.55), rgba(color, 0)]);
      c.fillRect(bx, by, bw, bh); // bounce light
      c.fillStyle = grad.radial(c, bx + bw * 0.32, by + bh * 0.2, 0, size * 0.52, ['rgba(255,255,255,.72)', 'rgba(255,255,255,0)']);
      c.fillRect(bx, by, bw, bh); // broad specular
      c.fillStyle = 'rgba(255,255,255,.94)';
      c.beginPath();
      c.ellipse(bx + bw * 0.3, by + bh * 0.17, size * 0.11, size * 0.052, -0.55, 0, TAU);
      c.fill(); // hot-spot
      c.beginPath();
      c.arc(bx + bw * 0.44, by + bh * 0.12, size * 0.022, 0, TAU);
      c.fill();
      c.restore();
    });
    return { img, x: bx - m, y: by - m, w: bw + 2 * m, h: bh + 2 * m };
  }
  // Under //@palette a light palette's slots can be paler than the studio sweep behind them (pastel on a pale sky): such a
  // colour is moulded a few shades deeper, toward its own dark tone, until it stands SEP : 1 off the sweep's lighter half.
  // Glossy in its own colours never takes this path, and a colour that already stands off the ground is kept as it is.
  const SEP = 1.75,
    deep = new Map();
  function body(color) {
    if (!R.palette || cur.dark || !cur.M || !cur.M.sky) return color;
    const ground = R.contrast(cur.M.sky[1], '#000') > R.contrast(cur.M.sky[2], '#000') ? cur.M.sky[1] : cur.M.sky[2],
      key = color + '|' + ground;
    if (!deep.has(key)) {
      let [h, s, l] = hsl(color),
        c = R.hex(color);
      for (let i = 0; i < 30 && R.contrast(c, ground) < SEP; i++) {
        l = Math.max(0.2, l - 0.025); // deeper and a little richer: a pastel moulded in a darker plastic, never a grey
        s = Math.min(Math.max(s, 0.62), s + 0.012);
        c = fromHsl(h, s, l);
      }
      deep.set(key, c);
    }
    return deep.get(key);
  }
  function hsl(color) {
    const [r, g, b] = R.parseColor(color).map(v => v / 255),
      hi = Math.max(r, g, b),
      lo = Math.min(r, g, b),
      l = (hi + lo) / 2,
      d = hi - lo;
    if (!d) return [0, 0, l];
    const h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
  }
  function fromHsl(h, s, l) {
    const a = s * Math.min(l, 1 - l),
      f = n => {
        const k = (n + h / 30) % 12;
        return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
      };
    return R.hex([f(0), f(8), f(4)]);
  }
  /** paint.fill — glossy form; grow 0..1 inflates it with an elastic pop. */
  function fill(ctx, P, o = {}) {
    const g = o.grow == null ? 1 : clamp(o.grow);
    if (g <= 0 || P.length < 3) return;
    const col = o.key ? o.color || PAL.blue : body(o.color || PAL.blue), // a ball (keyed) rolls on the floor, not the sweep
      s = gloss(P, col, o),
      k = g < 1 ? ease.outElastic(g) : 1,
      cx = s.x + s.w / 2,
      cy = s.y + s.h / 2;
    ctx.save();
    ctx.globalAlpha *= (o.alpha == null ? 1 : clamp(o.alpha)) * clamp(g * 4);
    if (k !== 1) {
      ctx.translate(cx, cy);
      ctx.scale(k, 2 - k > 0.2 ? 2 - k : 0.2);
      ctx.translate(-cx, -cy);
    } // overshoot wide, undershoot tall
    ctx.drawImage(s.img, s.x, s.y, s.w, s.h);
    ctx.restore();
  }
  /** paint.stroke — a glossy tube: shadow, body, shade line and a highlight line. */
  function stroke(ctx, P, o = {}) {
    const k = o.progress == null ? 1 : clamp(o.progress);
    if (k <= 0 || P.length < 2) return;
    const d = spline.sample(P, !!o.closed, 8),
      part = k < 1 ? spline.trim(d, 0, k) : d,
      w = o.pencil ? 4 : o.width || 14,
      color = o.color || (cur.dark ? PAL.white : PAL.ink);
    if (part.length < 2) return;
    const line = (dx, dy, lw, col) => {
      ctx.save();
      ctx.translate(dx, dy);
      ctx.lineWidth = lw;
      ctx.strokeStyle = col;
      trace(ctx, part, false);
      ctx.stroke();
      ctx.restore();
    };
    ctx.save();
    ctx.globalAlpha *= o.alpha == null ? 1 : clamp(o.alpha);
    ctx.lineCap = ctx.lineJoin = 'round';
    line(0, w * 0.45, w, 'rgba(18,22,60,.2)');
    line(0, 0, w, shade(color, -0.3));
    line(-w * 0.06, -w * 0.08, w * 0.76, color);
    if (w > 7) line(-w * 0.16, -w * 0.22, w * 0.22, 'rgba(255,255,255,.75)');
    ctx.restore();
  }
  const balls = new Map();
  function dot(ctx, x, y, r, o = {}) {
    if (r <= 0) return;
    let P = balls.get(64);
    if (!P) balls.set(64, (P = pts.circle(0, 0, 64, 40)));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(r / 64, r / 64);
    fill(ctx, P, Object.assign({}, o, { key: 'gl:ball:' + (o.color || PAL.blue), grow: 1 }));
    ctx.restore();
  }

  // ── Jelly ────────────────────────────────────────────────────────────────
  const POSES = R.POSES,
    GEO = { sx: 98, sy: -176, upper: 56, lower: 50 };
  const BODY = pts.drop(0, -165, 112, 1.22, 48, 1.1),
    ARM = pts.capsule(0, 0, 100, 0, 21, 10),
    FOOT = pts.ellipse(0, 0, 36, 18, 20);
  function eye(ctx, x, y, r, look, mode) {
    if (mode === 'happy' || mode === 'closed') {
      ctx.strokeStyle = PAL.ink;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (mode === 'happy') ctx.arc(x, y + 6, r * 0.6, PI * 1.12, PI * 1.88);
      else ctx.arc(x, y - 8, r * 0.6, PI * 0.14, PI * 0.86);
      ctx.stroke();
      return;
    }
    const k = mode === 'wide' ? 1.18 : 1;
    ctx.fillStyle = grad.radial(ctx, x, y, r * 0.2, r * k, ['#ffffff', '#ffffff', '#cdd6f2'], x - r * 0.3, y - r * 0.3);
    shapes.circle(ctx, x, y, r * k);
    ctx.fill();
    const ix = x + look[0] * r * 0.26,
      iy = y + look[1] * r * 0.22;
    ctx.fillStyle = grad.radial(ctx, ix, iy, 0, r * 0.56, ['#1b1d33', '#2c3a8c', '#3b82f6']);
    shapes.circle(ctx, ix, iy, r * 0.56);
    ctx.fill();
    ctx.fillStyle = '#10121f';
    shapes.circle(ctx, ix, iy, r * 0.28);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    shapes.circle(ctx, ix - r * 0.2, iy - r * 0.22, r * 0.17);
    ctx.fill();
    shapes.circle(ctx, ix + r * 0.18, iy + r * 0.16, r * 0.07);
    ctx.fill(); // catch-lights
  }
  function drawJelly(ctx, pose, t) {
    const g = R.rig(POSES, pose, t, GEO),
      p = g.p;
    // squash and stretch: breathing ×3, a jelly wobble, a stretch through every pose change, and a squash on each landing
    const sq = g.squash * 3 + Math.sin(t * 4.3) * 0.016 - (p._blend || 0) * 0.09;
    ctx.fillStyle = 'rgba(18,22,60,.22)';
    ctx.beginPath();
    ctx.ellipse(0, 10, 122 * (1 + sq) * (1 - g.lift / 250), 17, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.translate(0, -g.lift * 1.4);
    ctx.rotate(g.tilt);
    ctx.scale(1 + sq, 1 - sq);
    const part = (P, color, key, x, y, rot, sx) => {
      ctx.save();
      ctx.translate(x, y);
      if (rot) ctx.rotate(rot);
      if (sx) ctx.scale(sx, 1);
      fill(ctx, P, { color, key: 'gl:jelly:' + key, smooth: false });
      ctx.restore();
    };
    for (const s of [-1, 1]) part(FOOT, PAL.purple, 'foot', s * 52, -8);
    const a0 = g.arms[0],
      a1 = g.arms[1];
    part(ARM, '#e03578', 'arm', a0.sx, a0.sy, Math.atan2(a0.hy - a0.sy, a0.hx - a0.sx), Math.hypot(a0.hx - a0.sx, a0.hy - a0.sy) / 100);
    part(BODY, PAL.pink, 'body', 0, 0);
    part(ARM, '#e03578', 'arm', a1.sx, a1.sy, Math.atan2(a1.hy - a1.sy, a1.hx - a1.sx), Math.hypot(a1.hx - a1.sx, a1.hy - a1.sy) / 100);
    ctx.fillStyle = rgba('#ff9ec4', 0.5 + p.blush * 0.4);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(s * 72, -142, 22, 14, 0, 0, TAU);
      ctx.fill();
    }
    for (const s of [-1, 1]) eye(ctx, s * 40, -186, 31, [p.lookX, p.lookY], g.eyes);
    R.face(ctx, g, { x: 0, y: -186, size: 1.25, ink: '#3a1030', white: '#fff', tongue: '#ff9ec4', mouthY: 44, eyes: false });
    ctx.restore();
  }
  const BALL = pts.circle(0, 0, 250, 64);
  const bokeh = () =>
    sprite('gl:bokeh', 200, 200, c => {
      c.fillStyle = grad.radial(c, 100, 100, 0, 100, [
        [0, 'rgba(255,255,255,.5)'],
        [0.78, 'rgba(255,255,255,.62)'],
        [0.9, 'rgba(255,255,255,.9)'],
        [1, 'rgba(255,255,255,0)'],
      ]);
      c.fillRect(0, 0, 200, 200);
    });

  R.style({
    id: 'glossy',
    palette: PAL,
    fonts: { display: 'Baloo 2', body: 'Nunito' },
    moods: MOODS,
    contrast: () => (cur.dark ? PAL.white : PAL.ink),

    /** Studio backdrop: gradient sweep, light rays, drifting bokeh and a polished floor. */
    background(ctx, S) {
      const def = S.def.bg,
        M = (cur.M = Object.assign({}, MOODS[(def && def.mood) || def] || MOODS.day, def && typeof def === 'object' ? def : null)),
        T = S.T,
        r = S.rng('bg');
      cur.dark = !!M.dark;
      ctx.drawImage(
        sprite(`gl:plate:${M.sky.join()}`, W, H, (c, w, h) => {
          c.fillStyle = grad.linear(c, 0, 0, 0, h, M.sky);
          c.fillRect(0, 0, w, h);
          c.fillStyle = 'rgba(255,255,255,.12)'; // rays from the key light
          for (let i = 0; i < 5; i++) {
            c.beginPath();
            c.moveTo(-40, -40);
            c.lineTo(w * (0.25 + i * 0.22), h);
            c.lineTo(w * (0.34 + i * 0.22), h);
            c.closePath();
            c.fill();
          }
          // the studio: a pool of light on the cyclorama behind the stage, the walls falling off into the colour's depth
          const deep = shade(M.sky[0], M.dark ? -0.5 : -0.42),
            fy = h * 0.795;
          c.fillStyle = grad.radial(c, w / 2, h * 0.46, h * 0.3, h * 0.74, [rgba(deep, 0), rgba(deep, M.dark ? 0.7 : 0.5)]);
          c.fillRect(0, 0, w, h);
          c.fillStyle = grad.radial(c, w / 2, h * 0.46, 0, h * 0.4, [`rgba(255,255,255,${M.dark ? 0.16 : 0.5})`, 'rgba(255,255,255,0)']);
          c.fillRect(0, 0, w, h);
          // the floor: a polished slab that runs to a hard horizon, darker toward the lens, with the light pool mirrored in it
          c.fillStyle = grad.linear(c, 0, fy, 0, h, [shade(M.floor, -0.12), shade(M.floor, -0.58)]);
          c.fillRect(0, fy, w, h - fy);
          c.save();
          c.beginPath();
          c.rect(0, fy, w, h - fy);
          c.clip();
          c.fillStyle = grad.radial(c, w / 2, fy, 0, w * 0.62, [`rgba(255,255,255,${M.dark ? 0.3 : 0.62})`, 'rgba(255,255,255,0)']);
          c.transform(1, 0, 0, 0.42, 0, fy * 0.58);
          c.fillRect(0, fy - w, w, 2 * w);
          c.restore();
          c.fillStyle = grad.linear(c, 0, 0, w, 0, ['rgba(255,255,255,0)', 'rgba(255,255,255,.85)', 'rgba(255,255,255,0)']);
          c.fillRect(0, fy - 2, w, 4); // the horizon catches the key light
        }),
        0,
        0,
        W,
        H,
      );
      ctx.save();
      // moulded balls on the floor — three big ones at its edge, half out of frame, two small ones far back: the plastic the whole world is made of
      for (let i = 0; i < 5; i++) {
        const rad = [250, 190, 150, 64, 46][i] * (W / 1080),
          x = [-70, W + 60, W - 150, W * 0.3, W * 0.71][i] + Math.sin(T * 0.22 + i * 2.1) * 10,
          y = H * [0.865, 0.9, 0.972, 0.835, 0.822][i] + Math.cos(T * 0.27 + i) * (i < 3 ? 8 : 3);
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(rad / 250, rad / 250);
        fill(ctx, BALL, { color: PAL.list[(S.i + i * 2) % 6], key: 'gl:bigball:' + PAL.list[(S.i + i * 2) % 6] });
        ctx.restore();
      }
      ctx.globalCompositeOperation = M.dark ? 'lighter' : 'soft-light';
      const b = bokeh();
      for (let i = 0; i < 9; i++) {
        const x = r.range(0, W),
          y = r.range(200, 1300),
          s = r.range(90, 260),
          ph = r() * TAU;
        ctx.globalAlpha = r.range(0.18, 0.5) * (M.dark ? (R.palette ? 0.16 : 0.35) : 1);
        ctx.drawImage(b, x + Math.sin(T * 0.25 + ph) * 40 - s / 2, y + Math.cos(T * 0.2 + ph) * 30 - s / 2, s, s);
      }
      ctx.restore();
    },

    /** A specular sweep crosses the frame every five seconds; soft vignette. */
    texture(ctx, t) {
      const u = (t % 5) / 1.1;
      if (u < 1) {
        const x = -500 + u * (W + 1000);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.1 * Math.sin(u * PI);
        ctx.transform(1, 0, -0.45, 1, 0, 0);
        ctx.fillStyle = grad.linear(ctx, x, 0, x + 300, 0, ['rgba(255,255,255,0)', '#ffffff', 'rgba(255,255,255,0)']);
        ctx.fillRect(x, 0, 300 + H * 0.5, H);
        ctx.restore();
      }
      ctx.drawImage(
        sprite('gl:vignette', W / 4, H / 4, (c, w, h) => {
          c.fillStyle = grad.radial(c, w / 2, h / 2, h * 0.34, h * 0.64, ['rgba(20,24,70,0)', 'rgba(20,24,70,.3)']);
          c.fillRect(0, 0, w, h);
        }),
        0,
        0,
        W,
        H,
      );
    },

    /** Glints that twinkle around the edges. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const r = S.rng('glints'),
        T = S.T;
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 10; i++) {
        const x = r() < 0.5 ? r.range(60, 250) : r.range(830, 1020),
          y = r.range(520, 1450),
          ph = r() * TAU,
          size = r.range(12, 30),
          k = Math.max(0, Math.sin(T * 2.2 + ph)) * clamp(t - 0.6);
        if (k < 0.05) continue;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(T * 0.6 + ph);
        ctx.globalAlpha = k * 0.9;
        trace(ctx, pts.sparkle(0, 0, size * k, 6, 32), true);
        ctx.fill();
        ctx.restore();
      }
    },

    character: { name: 'Jelly', draw: drawJelly, poses: POSES },

    titleStyle: {
      font: 'display',
      weight: 800,
      size: 112,
      lineHeight: 1.02,
      effect: 'pop',
      stagger: 0.07,
      dur: 0.7,
      color: PAL.blue,
      accent: PAL.accent,
      y: 330,
      maxWidth: 900,
      /** Candy lettering: split gradient with a bright top half, dark outline, soft shadow. */
      paint(ctx, w) {
        const c = w.em ? PAL.accent : cur.dark ? '#7dd3fc' : PAL.blue,
          g = ctx.createLinearGradient(0, w.y - w.size * 0.44, 0, w.y + w.size * 0.4);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.47, shade(c, 0.42));
        g.addColorStop(0.5, c);
        g.addColorStop(1, shade(c, -0.32));
        ctx.lineJoin = 'round';
        ctx.lineWidth = w.size * 0.15;
        ctx.save();
        ctx.translate(0, w.size * 0.07);
        ctx.strokeStyle = 'rgba(18,22,60,.3)';
        ctx.strokeText(w.text, w.x, w.y);
        ctx.restore();
        ctx.strokeStyle = shade(c, -0.6);
        ctx.strokeText(w.text, w.x, w.y);
        ctx.fillStyle = g;
        ctx.fillText(w.text, w.x, w.y);
      },
    },
    captionStyle: { chip: 'rgba(24,26,56,.9)', color: PAL.white, highlight: PAL.yellow, activeColor: PAL.ink },

    transition: { type: 'iris', duration: 0.85, ease: 'ioCubic', feather: 8, ring: 'rgba(255,255,255,.92)', ringWidth: 20 },

    sfxPalette: {
      signature: ['squeak', 'shine', 'pop'],
      transition: { fx: 'shine', gain: 0.7 },
      title: { fx: 'pop', gain: 0.4 },
      accent: { fx: 'squeak', gain: 0.5 },
      reverb: { size: 1.3, wet: 0.18 },
      tone: 1.5,
      mood: 'playful',
    },

    paint: { fill, stroke, dot, gloss },
  });
})(window.Reel);
