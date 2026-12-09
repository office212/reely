/*!
 * styles/dotmatrix.js — a world made of glowing dots
 * ─────────────────────────────────────────────────────────────────────────────
 * Near-black, cinematic, technical. Nothing is drawn with a solid edge: a
 * shape is a field of points with a brighter dotted rim, a line is a string of
 * lights, a ball is a small particle sphere. The floor is a depth map whose
 * dots rise and bend as a wave passes under them, and the character is a real
 * 3D head built from about a thousand points on stacked rings, lit from the
 * front in cyan, falling away to magenta and violet, swept by a scan line.
 *
 * Extra brushes for scenes written for this style (all on S.paint):
 *   callout(ctx, x, y, text, { dx, dy, k, color })     label on a leader line
 *   projector(ctx, x, y, tx, ty, { spread, n, t })     an emitter throwing dots at a target
 *   depthMap(ctx, x, y, w, h, { t, cols, rows })       a face-shaped relief of dots that shifts and bends
 *   head(ctx, x, y, size, { t, yaw, pitch, scan })     the point-cloud head on its own, any size
 * Character: Iris.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, lerp, rgba, pts, shapes, rng, noise, grad } = R,
    K = R.kit;

  // paper = the light, ink = the dark; the six colours are lifted so they glow
  const P = K.palette({
    paper: '#eaf6ff',
    ink: '#070812',
    accent: '#ff4fd8',
    colors: ['#27e0ff', '#ff4fd8', '#a56bff', '#5cf2c8', '#16123a', '#7aa2ff'],
  });
  const B = P.bright,
    BG = K.mx(P.ink, '#000000', 0.45),
    LIGHT = P.paper,
    HOT = R.lift(P.accent, 0.74),
    cur = { M: null, T: 0 };
  const RAMP = [B[0], B[0], K.mx(B[0], HOT, 0.35), K.mx(B[0], HOT, 0.7), HOT, K.mx(HOT, B[2], 0.5), K.mx(B[2], BG, 0.3), K.mx(B[2], BG, 0.55)]; // near → far
  const tone = c => K.lift(c, 0.74);
  const g1 = (v, s) => Math.exp(-(v * v) / (2 * s * s));

  /** Many dots, few fills: add(x, y, r, bucket) then flush(). Each bucket is one colour; every dot gets a soft halo. */
  function batch(ctx, colors) {
    const cores = colors.map(() => []);
    return {
      add(x, y, r, b) {
        cores[b].push(x, y, r);
      },
      flush(alpha = 1, halo = 0.16, skip = () => false) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let b = 0; b < colors.length; b++) {
          const a = cores[b];
          if (!a.length) continue;
          ctx.fillStyle = colors[b];
          if (halo && !skip(b)) {
            ctx.globalAlpha = alpha * halo;
            ctx.beginPath();
            for (let i = 0; i < a.length; i += 3) {
              ctx.moveTo(a[i] + a[i + 2] * 3, a[i + 1]);
              ctx.arc(a[i], a[i + 1], a[i + 2] * 3, 0, TAU);
            }
            ctx.fill();
          }
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          for (let i = 0; i < a.length; i += 3) {
            ctx.moveTo(a[i] + a[i + 2], a[i + 1]);
            ctx.arc(a[i], a[i + 1], a[i + 2], 0, TAU);
          }
          ctx.fill();
        }
        ctx.restore();
      },
    };
  }

  // ── the head ─────────────────────────────────────────────────────────────
  /** Height of the face above the skull at (x, y): nose, brow, lips and chin stand out, the eye sockets sink in. */
  function relief(x, y) {
    const ax = Math.abs(x);
    return (
      0.3 * g1(x, 0.1) * g1(y + 0.16, 0.2) * (y > -0.36 ? 1 : g1(y + 0.36, 0.04)) + // nose
      0.07 * g1(y - 0.2, 0.07) * g1(x, 0.5) + // brow
      -0.1 * g1(ax - 0.3, 0.13) * g1(y - 0.07, 0.085) + // eye sockets
      0.05 * g1(ax - 0.44, 0.2) * g1(y + 0.22, 0.2) + // cheekbones
      0.085 * g1(x, 0.2) * g1(y + 0.5, 0.055) + // lips
      0.07 * g1(x, 0.2) * g1(y + 0.82, 0.1) // chin
    );
  }
  /** Half-width of the head at height y (1 = crown, −1 = chin). */
  function outline(y) {
    if (y > 0.2) return 0.8 * Math.sqrt(Math.max(0, 1 - ((y - 0.2) / 0.82) ** 2));
    const r = 0.8 - 0.36 * clamp((0.2 - y) / 1.1) ** 2.3; // cheeks stay full, the jaw closes late
    return y < -0.8 ? r * Math.sqrt(Math.max(0, 1 - ((-0.8 - y) / 0.21) ** 2)) : r;
  }
  let HEAD = null;
  function headPoints() {
    if (HEAD) return HEAD;
    const out = [];
    for (let j = 0; j <= 34; j++) {
      const y = 1 - (j / 34) * 2,
        rad = outline(y),
        n = Math.max(1, Math.round(rad * 46));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + (j % 2 ? PI / n : 0),
          front = Math.max(0, Math.cos(a));
        out.push(Math.sin(a) * rad * 0.84, y, Math.cos(a) * rad + relief(Math.sin(a) * rad * 0.84, y) * front * front);
      }
    }
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 20; i++) out.push(Math.sin((i / 20) * TAU) * 0.36, -1.0 - j * 0.085, Math.cos((i / 20) * TAU) * 0.36 - 0.14); // neck
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * TAU,
          w = 0.6 + j * 0.34;
        out.push(Math.sin(a) * w, -1.34 - j * 0.07 - 0.1 * Math.abs(Math.sin(a)) * j, Math.cos(a) * w * 0.4 - 0.14); // shoulders, sloping
      }
    return (HEAD = new Float32Array(out));
  }
  /** Eyes and mouth as extra points on the face, for the pose's expression. */
  function features(eyes, mouth) {
    const out = [];
    const put = (x, y) => out.push(x, y, outline(y) * Math.sqrt(Math.max(0, 1 - (x / (outline(y) * 0.84 || 1)) ** 2)) + relief(x, y) + 0.03);
    for (const s of [-1, 1]) {
      if (eyes === 'closed') for (let i = -2; i <= 2; i++) put(s * 0.3 + i * 0.045, 0.06);
      else if (eyes === 'happy') for (let i = -2; i <= 2; i++) put(s * 0.3 + i * 0.045, 0.06 + 0.035 * (1 - (i * i) / 4));
      else {
        const rr = eyes === 'wide' ? 0.095 : 0.07;
        for (let i = 0; i < 9; i++) put(s * 0.3 + Math.cos((i / 9) * TAU) * rr, 0.07 + Math.sin((i / 9) * TAU) * rr * 0.9);
        put(s * 0.3, 0.07);
      }
    }
    if (mouth === 'o' || mouth === 'open')
      for (let i = 0; i < 10; i++) put(Math.cos((i / 10) * TAU) * (mouth === 'o' ? 0.07 : 0.12), -0.52 + Math.sin((i / 10) * TAU) * 0.065);
    else {
      const w = mouth === 'grin' ? 0.22 : 0.16,
        bend = mouth === 'flat' ? 0 : mouth === 'grin' ? 0.07 : 0.05;
      for (let i = -4; i <= 4; i++) put((i / 4) * w, -0.53 + bend * ((i * i) / 16 - 0.5));
      if (mouth === 'grin') for (let i = -3; i <= 3; i++) put((i / 4) * w, -0.57 + bend * ((i * i) / 16 - 0.5));
    }
    return out;
  }
  /**
   * The head at (x, y) (its chin-to-crown centre), `size` px tall, turned by yaw / pitch.
   * o.scan (0..1) is a band of light travelling down it; o.eyes / o.mouth give it a face.
   */
  function head(ctx, x, y, size, o = {}) {
    const A = headPoints(),
      s = size / 2,
      cy = Math.cos(o.yaw || 0),
      sy = Math.sin(o.yaw || 0),
      cp = Math.cos(o.pitch || 0),
      sp = Math.sin(o.pitch || 0),
      scanY = o.scan == null ? 9 : 1.1 - o.scan * 2.9,
      bt = batch(ctx, RAMP.concat([LIGHT]));
    const plot = (px, py, pz, hot) => {
      const x1 = px * cy + pz * sy,
        z1 = pz * cy - px * sy,
        y1 = py * cp - z1 * sp,
        z2 = z1 * cp + py * sp,
        k = 1 + z2 * 0.13,
        lit = hot || Math.abs(py - scanY) < 0.07;
      bt.add(
        x + x1 * s * k,
        y - y1 * s * k,
        (lit ? 2.5 : 1.25 + (z2 + 1) * 0.62) * (size / 250) ** 0.6 * (hot ? 1.2 : 1),
        lit ? 8 : clamp(Math.round((1 - z2) * 3.1 - 0.4), 0, 7),
      );
    };
    for (let i = 0; i < A.length; i += 3) plot(A[i], A[i + 1], A[i + 2], false);
    if (o.eyes) {
      const F = features(o.eyes, o.mouth);
      for (let i = 0; i < F.length; i += 3) plot(F[i], F[i + 1], F[i + 2], true);
    }
    bt.flush(o.alpha == null ? 1 : o.alpha, 0.14, b => b > 2 && b < 8); // only the near side and the lit points bloom
  }

  // ── brushes ──────────────────────────────────────────────────────────────
  const field = (ctx, c) =>
    K.pattern(ctx, 'dm:field:' + c, 15, 15, (g, w) => {
      g.fillStyle = grad.radial(g, w / 2, w / 2, 0, w * 0.48, [rgba(c, 0.95), rgba(c, 0.5), rgba(c, 0.1), rgba(c, 0)]);
      g.fillRect(0, 0, w, w);
    });
  /** A string of lights along a polyline. */
  function lights(ctx, D, c, gap, r, alpha) {
    const bt = batch(ctx, [c]);
    for (const p of K.along(D, gap)) bt.add(p[0], p[1], r, 0);
    bt.flush(alpha, 0.2);
  }
  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        const b = K.box(Q);
        K.path(ctx, Q, o);
        ctx.fillStyle = rgba(BG, 0.7);
        ctx.fill();
        ctx.fillStyle = rgba(c, 0.07);
        ctx.fill();
        K.patFill(ctx, field(ctx, c), PI / 4, b.cx, b.cy);
        const D = R.spline.sample(Q, true, o.smooth ? 10 : 400);
        D.push(D[0]);
        lights(ctx, D, K.tint(c, LIGHT, 0.45), 14, o.char ? 2.6 : 3.2, ctx.globalAlpha);
      },
      stroke(ctx, D, o, c, w) {
        K.line(ctx, D);
        ctx.strokeStyle = rgba(c, o.pencil ? 0.5 : 0.22);
        ctx.lineWidth = o.pencil ? 1.5 : 2;
        ctx.stroke();
        if (o.pencil) return lights(ctx, D, c, 16, 2, ctx.globalAlpha);
        lights(ctx, D, c, Math.max(10, w * 0.85), clamp(w * 0.25, 2.6, 6), ctx.globalAlpha);
      },
      dot(ctx, x, y, r, o, c) {
        const bt = batch(ctx, [c, K.tint(c, LIGHT, 0.6)]);
        if (r < 14) {
          bt.add(x, y, Math.max(1.6, r * 0.5), 1);
          return bt.flush(ctx.globalAlpha, 0.3);
        }
        ctx.fillStyle = grad.radial(ctx, x, y, 0, r * 1.25, [rgba(c, 0.22), rgba(c, 0.06), rgba(c, 0)]);
        ctx.fillRect(x - r * 1.3, y - r * 1.3, r * 2.6, r * 2.6);
        const rings = clamp(Math.round(r / 15), 2, 6),
          spin = cur.T * 0.25 + (o.seed || 0); // a small particle sphere: rings of points, turning
        for (let j = 1; j <= rings; j++) {
          const rr = (j / rings) * r,
            n = Math.max(5, Math.round((rr * TAU) / 12)),
            a0 = spin * (j % 2 ? 1 : -1);
          for (let i = 0; i < n; i++)
            bt.add(x + Math.cos(a0 + (i / n) * TAU) * rr, y + Math.sin(a0 + (i / n) * TAU) * rr, j === rings ? 2.8 : 2, j === rings ? 1 : 0);
        }
        bt.add(x, y, 3, 1);
        bt.flush(ctx.globalAlpha, 0.2);
      },
    },
    { fill: () => B[0], line: () => B[0], tone, grow: R.ease.outCubic },
  );
  /** Label on a leader line: a ring on the target, an elbow, a short shelf and the text. o.k (0..1) draws it on. */
  paint.callout = function (ctx, x, y, text, o = {}) {
    const k = o.k == null ? 1 : clamp(o.k),
      c = tone(o.color || B[0]),
      dx = o.dx == null ? 150 : o.dx,
      dy = o.dy == null ? -110 : o.dy,
      dir = dx < 0 ? -1 : 1;
    if (k <= 0) return;
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = c;
    ctx.lineWidth = 2;
    shapes.circle(ctx, x, y, 9);
    ctx.stroke();
    shapes.circle(ctx, x, y, 3);
    ctx.fill();
    const D = R.spline.trim(
      [
        [x + dir * 8, y - Math.sign(-dy) * 6],
        [x + dx, y + dy],
        [x + dx + dir * 56, y + dy],
      ],
      0,
      k,
    );
    K.line(ctx, D);
    ctx.stroke();
    if (k >= 1) {
      ctx.font = `500 ${o.size || 38}px ${R.type.fonts.body}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = dir < 0 ? 'right' : 'left';
      ctx.fillStyle = LIGHT;
      ctx.fillText(text, x + dx + dir * 70, y + dy);
    }
    ctx.restore();
  };
  /** An emitter at (x, y) throwing a cone of dots at a target: faint rays, a point of light where each one lands, one in flight. */
  paint.projector = function (ctx, x, y, tx, ty, o = {}) {
    const n = o.n || 70,
      spread = o.spread || 240,
      t = o.t == null ? cur.T : o.t,
      r = rng(o.seed || 77),
      c = tone(o.color || P.accent),
      bt = batch(ctx, [c, LIGHT]);
    ctx.save();
    ctx.strokeStyle = rgba(c, 0.07);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = r() * TAU,
        d = Math.sqrt(r()) * spread,
        ex = tx + Math.cos(a) * d,
        ey = ty + Math.sin(a) * d * 1.2,
        ph = r(),
        u = (t * 0.9 + ph) % 1;
      ctx.moveTo(x, y);
      ctx.lineTo(ex, ey);
      bt.add(ex, ey, 2.4 * (0.6 + 0.4 * Math.sin(t * 6 + ph * 40)), 0);
      bt.add(lerp(x, ex, u), lerp(y, ey, u), 1.6, 1);
    }
    ctx.stroke();
    ctx.restore();
    bt.flush((o.alpha == null ? 1 : o.alpha) * ctx.globalAlpha, 0.2);
    paint.dot(ctx, x, y, 12, { color: c, raw: true });
  };
  /** A face-shaped relief of dots in a w × h panel: near points are bigger and brighter and slide as the view angle sways. */
  paint.depthMap = function (ctx, x, y, w, h, o = {}) {
    const cols = o.cols || 26,
      rows = o.rows || 34,
      t = o.t == null ? cur.T : o.t,
      sway = Math.sin(t * 0.9) * (o.sway == null ? 22 : o.sway),
      bt = batch(ctx, RAMP);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const u = (i / (cols - 1)) * 2 - 1,
          v = 1.1 - (j / (rows - 1)) * 2.3,
          inside = Math.abs(u * 0.9) < outline(v),
          z = inside
            ? Math.sqrt(Math.max(0, 1 - (u * 0.9) ** 2 / (outline(v) ** 2 || 1))) * 0.6 + relief(u * 0.9, v) * 1.4
            : 0.04 * noise.n3(i * 0.3, j * 0.3, t * 0.4, 3);
        bt.add(x + (i / (cols - 1)) * w + z * sway, y + (j / (rows - 1)) * h - z * 10, 1.4 + z * 3.2, clamp(Math.round((1 - z) * 7), 0, 7));
      }
    bt.flush((o.alpha == null ? 1 : o.alpha) * ctx.globalAlpha, 0.15);
  };
  paint.head = (ctx, x, y, size, o = {}) => head(ctx, x, y, size, Object.assign({ scan: ((o.t == null ? cur.T : o.t) * 0.3) % 1 }, o));

  /** Iris: the head, floating, with two hands of light on dotted arms. */
  function drawIris(ctx, pose, t) {
    const g = R.rig(R.POSES, pose, t, { sx: 150, sy: -128, upper: 64, lower: 62 }),
      p = g.p,
      bob = Math.sin(t * 1.5) * 8 - g.lift;
    ctx.fillStyle = grad.radial(ctx, 0, 6, 0, 150, [rgba(B[0], 0.22), rgba(B[0], 0)]); // a pool of light on the floor
    ctx.save();
    ctx.scale(1, 0.22);
    ctx.fillRect(-150, -150, 300, 300);
    ctx.restore();
    ctx.save();
    ctx.translate(0, bob);
    const bt = batch(ctx, [B[0], LIGHT]);
    for (const a of g.arms) {
      const D = R.spline.sample(
        [
          [a.sx, a.sy],
          [a.ex, a.ey],
          [a.hx, a.hy],
        ],
        false,
        8,
      );
      for (const q of K.along(D, 13)) bt.add(q[0], q[1], 2, 0);
      for (let i = 0; i < 9; i++) bt.add(a.hx + Math.cos((i / 9) * TAU + t) * 17, a.hy + Math.sin((i / 9) * TAU + t) * 17, 2.3, 1);
      bt.add(a.hx, a.hy, 3.2, 1);
    }
    bt.flush(1, 0.2);
    head(ctx, 0, -262, 296, {
      yaw: Math.sin(t * 0.55) * 0.34 + p.lookX * 0.4,
      pitch: p.lookY * 0.22 + g.tilt * 1.5,
      scan: (t * 0.32) % 1.3,
      eyes: g.eyes,
      mouth: (R.talking && R.mouthName(R.talking())) || p.mouth, // lip-sync (modules/kinetic.js): the dots take the viseme's mouth
    });
    ctx.restore();
  }

  R.style({
    id: 'dotmatrix',
    requires: ['kit'],
    palette: Object.assign({}, P, { ink: LIGHT, paper: BG, white: '#ffffff', colors: B, list: B, accent: HOT }),
    fonts: { display: 'Cormorant Garamond', body: 'JetBrains Mono' },
    contrast: () => LIGHT,
    blank: ctx => {
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, W, H);
    },

    background(ctx, S) {
      const M = (cur.M = K.mood(S, P)),
        T = (cur.T = S.T),
        glow = M.key === 'night' ? B[2] : M.glow;
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = grad.radial(ctx, W / 2, 800, 40, 1100, [rgba(glow, 0.16), rgba(glow, 0.05), rgba(glow, 0)]);
      ctx.fillRect(0, 0, W, H);
      // the floor is a depth map: rows of dots in perspective, lifted by a slow swell and a passing wave
      const bt = batch(ctx, [K.mx(B[2], BG, 0.25), B[2], HOT, B[0], LIGHT]),
        nx = 36,
        nz = 24;
      for (let j = 0; j < nz; j++) {
        const d = j / (nz - 1),
          s = lerp(0.4, 1.3, d * d),
          y0 = lerp(1300, H + 60, d ** 1.6);
        for (let i = 0; i < nx; i++) {
          const wave = Math.sin(i * 0.42 - T * 1.3 + j * 0.3) * 0.5 + 0.5,
            hgt = noise.n3(i * 0.19, j * 0.24, T * 0.18, 5) * 0.75 + wave * wave * 0.35;
          bt.add(W / 2 + (i / (nx - 1) - 0.5) * W * 1.7 * s, y0 - hgt * 120 * s, (0.9 + hgt * 2.4) * s, clamp(Math.floor(hgt * 5.2), 0, 4));
        }
      }
      bt.flush(0.9, 0.12, b => b < 3);
      const r = S.rng('dust'); // motes hanging in the dark
      ctx.fillStyle = rgba(LIGHT, 0.5);
      for (let i = 0; i < 70; i++) {
        const x = r.range(0, W),
          y = r.range(0, 1250),
          a = 0.5 + 0.5 * Math.sin(T * r.range(0.4, 1.4) + i);
        ctx.globalAlpha = 0.12 + a * 0.3;
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.globalAlpha = 1;
    },

    texture(ctx) {
      ctx.fillStyle = K.pattern(ctx, 'dm:scan', 4, 4, c => {
        c.fillStyle = 'rgba(0,0,0,.14)';
        c.fillRect(0, 3, 4, 1);
      });
      ctx.fillRect(0, 0, W, H);
      K.vignette(ctx, '#000000', 0.6, 0.3, 0.68);
    },

    /** Instrument chrome: corner brackets, a tick scale down one side, a hairline under the title. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const k = clamp(t * 1.4);
      ctx.strokeStyle = rgba(B[0], 0.55 * k);
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const [x, y, sx, sy] of [
        [44, 44, 1, 1],
        [W - 44, 44, -1, 1],
        [44, H - 44, 1, -1],
        [W - 44, H - 44, -1, -1],
      ]) {
        ctx.moveTo(x + sx * 54, y);
        ctx.lineTo(x, y);
        ctx.lineTo(x, y + sy * 54);
      }
      ctx.stroke();
      ctx.strokeStyle = rgba(B[0], 0.3 * k);
      K.ticks(ctx, 44, 620, 44, 1300, 20, -8);
      const y = 620 + ((S.T * 46) % 680); // the reading on the scale
      ctx.fillStyle = HOT;
      ctx.fillRect(40, y - 1.5, 26, 3);
    },

    character: { name: 'Iris', draw: drawIris, poses: R.POSES },

    titleStyle: {
      font: 'display',
      weight: 600,
      size: 116,
      lineHeight: 1.06,
      effect: 'fade',
      stagger: 0.12,
      dur: 0.9,
      color: LIGHT,
      accent: HOT,
      y: 330,
      maxWidth: 900,
      /** Serif title in cool white with a breath of glow; emphasis in the hot colour. */
      paint(ctx, w) {
        const c = w.em ? HOT : LIGHT;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = rgba(c, 0.055); // two wide, faint passes: a glow without a blur
        for (const k of [0.3, 0.14]) {
          ctx.lineWidth = w.size * k;
          ctx.strokeText(w.text, w.x, w.y);
        }
        ctx.fillStyle = c;
        ctx.fillText(w.text, w.x, w.y);
      },
    },
    captionStyle: { chip: rgba(BG, 0.9), color: LIGHT, highlight: B[0], activeColor: BG, weight: 700, word: { upper: true, outline: 0.1 } },

    transition: { type: 'pixels', duration: 0.9, ease: 'linear', cell: 30 },

    sfxPalette: {
      signature: ['zap', 'glassPing', 'click'],
      transition: { fx: 'swell', gain: 0.6 },
      title: { fx: 'glassPing', gain: 0.4 },
      accent: { fx: 'click', gain: 0.5 },
      reverb: { size: 2.2, wet: 0.26 },
      tone: 0.9,
      mood: 'wonder',
    },

    paint,
  });
})(window.Reel);
