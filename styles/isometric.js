/*!
 * styles/isometric.js — a clean isometric diorama
 * ─────────────────────────────────────────────────────────────────────────────
 * The world is built on a 30° grid: every shape a scene draws is an extruded
 * slab — its face in the colour, the top of its depth lit, the side in shade
 * (three tones) — and lays a long soft shadow down and to the right. The scene
 * stands on a tiled platform with the mood's floor, little blocks and trees on
 * its corners, faint cubes floating in the sky, and a tilt-shift haze at the top
 * and bottom of the frame so it reads as a miniature. Titles are extruded type.
 * Character: Cubo, a block robot.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, rgba, pts, shapes, grad } = R,
    K = R.kit;

  const P = K.palette({
    paper: '#f4f1ea',
    ink: '#1d2340',
    accent: '#ff6b4a',
    colors: ['#ff6b4a', '#3d7bfd', '#ffc53d', '#2ec4a6', '#7a5af8', '#ff8fb1'],
    moods: {
      day: ['#c7e3ff', '#eef6ff'],
      warm: ['#ffd3ad', '#fff0e0'],
      cool: ['#bff0e6', '#eefcf8'],
      night: ['#151a45', '#2a2f72'],
      soft: ['#ffd9e8', '#fff4f8'],
      vivid: ['#ffc94a', '#ffe7a8'],
    },
  });
  const ISO = { x: Math.cos(PI / 6), y: Math.sin(PI / 6) }, // the grid's axes leave a point at ±30°
    cur = { M: null, dark: false };
  /** WCAG contrast of two colours. */
  const ratio = (a, b) => {
    const L = c => {
      const v = R.parseColor(c).slice(0, 3).map(x => ((x /= 255) <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
      return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    };
    const x = L(a),
      y = L(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const ACC = new Map();
  /** The accent, deepened on a ground it would not read on (3 : 1 against both ends of the mood's sky). */
  function accentOn(M) {
    if (!M || M.dark) return P.accent;
    const key = P.accent + M.top + M.bottom;
    let c = ACC.get(key);
    if (c) return c;
    c = P.accent;
    for (let k = 0.1; k <= 1.001 && Math.min(ratio(c, M.top), ratio(c, M.bottom)) < 3.2; k += 0.1) c = K.mx(P.accent, '#7a1606', k);
    ACC.set(key, c);
    return c;
  }
  const PAL = Object.assign({}, P);
  Object.defineProperty(PAL, 'accent', { enumerable: true, get: () => accentOn(cur.M) });
  const light = c => K.mx(c, '#ffffff', 0.32),
    dark = c => K.mx(c, P.ink, 0.3);

  // ── extrusion ────────────────────────────────────────────────────────────
  /** Signed area ×2 of a polygon (screen coordinates: > 0 runs clockwise). */
  function area(Q) {
    let a = 0;
    for (let i = 0, n = Q.length; i < n; i++) {
      const p = Q[i],
        q = Q[(i + 1) % n];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a;
  }
  /** Add a closed sub-path, always wound the same way (so one nonzero fill is the union, never a hole). */
  function addPoly(ctx, Q, dx, dy) {
    const n = Q.length,
      rev = area(Q) < 0;
    for (let j = 0; j < n; j++) {
      const p = Q[rev ? n - 1 - j : j];
      if (j) ctx.lineTo(p[0] + dx, p[1] + dy);
      else ctx.moveTo(p[0] + dx, p[1] + dy);
    }
    ctx.closePath();
  }
  function addQuad(ctx, a, b, ex, ey) {
    addPoly(ctx, [a, b, [b[0] + ex, b[1] + ey], [a[0] + ex, a[1] + ey]], 0, 0);
  }
  /**
   * The sides of polygon Q swept by (ex, ey): the edges that face the sweep, bucketed by where their normal points —
   * up (the lit top) and the rest (the side in shade). Returns [tops, sides] as lists of [a, b].
   */
  function sides(Q, ex, ey) {
    const sgn = area(Q) > 0 ? 1 : -1,
      tops = [],
      rest = [];
    for (let i = 0, n = Q.length; i < n; i++) {
      const a = Q[i],
        b = Q[(i + 1) % n],
        dx = b[0] - a[0],
        dy = b[1] - a[1];
      // outward normal of a clockwise (screen) polygon is (dy, −dx)
      const nx = dy * sgn,
        ny = -dx * sgn;
      if (nx * ex + ny * ey <= 0) continue;
      (ny < -Math.abs(nx) * 0.45 ? tops : rest).push([a, b]);
    }
    return [tops, rest];
  }
  const depthOf = (Q, o) => {
    if (o.char) return 16;
    const b = K.box(Q);
    return clamp(b.r * 0.2, 5, 30);
  };
  /** The long soft shadow: the shape swept down and to the right, fading with distance. */
  function longShadow(ctx, Q, b, d) {
    const L = d * 4.2,
      sx = ISO.x * L,
      sy = ISO.y * L;
    ctx.beginPath();
    addPoly(ctx, Q, 0, 0);
    addPoly(ctx, Q, sx, sy);
    for (const [a, c] of sides(Q, sx, sy).flat()) addQuad(ctx, a, c, sx, sy);
    ctx.fillStyle = grad.linear(ctx, b.cx, b.cy, b.cx + sx + b.r * 0.6, b.cy + sy + b.r * 0.4, [rgba(P.ink, cur.dark ? 0.32 : 0.16), rgba(P.ink, 0)]);
    ctx.fill();
  }
  function slab(ctx, Q, c, d, o) {
    const ex = ISO.x * d,
      ey = -ISO.y * d,
      [tops, rest] = sides(Q, ex, ey);
    if (rest.length) {
      ctx.beginPath();
      for (const [a, b] of rest) addQuad(ctx, a, b, ex, ey);
      ctx.fillStyle = dark(c);
      ctx.fill();
    }
    if (tops.length) {
      ctx.beginPath();
      for (const [a, b] of tops) addQuad(ctx, a, b, ex, ey);
      ctx.fillStyle = light(c);
      ctx.fill();
    }
    K.path(ctx, Q, o);
    ctx.fillStyle = c;
    ctx.fill();
  }

  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        const d = depthOf(Q, o);
        if (!o.char && o.shadow !== false) longShadow(ctx, Q, K.box(Q), d);
        slab(ctx, Q, c, d, o);
      },
      stroke(ctx, D, o, c, w) {
        if (o.pencil) {
          K.line(ctx, D);
          ctx.strokeStyle = c;
          ctx.lineWidth = w;
          return ctx.stroke();
        }
        const d = clamp(w * 0.55, 3, 12),
          ex = ISO.x * d,
          ey = -ISO.y * d;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = w;
        ctx.strokeStyle = dark(c);
        for (const k of [1, 0.5]) {
          ctx.save();
          ctx.translate(ex * k, ey * k);
          K.line(ctx, D);
          ctx.stroke();
          ctx.restore();
        }
        K.line(ctx, D);
        ctx.strokeStyle = c;
        ctx.stroke();
      },
      dot(ctx, x, y, r, o, c) {
        const d = clamp(r * 0.34, 2, 20),
          ex = ISO.x * d,
          ey = -ISO.y * d,
          px = ISO.y * r, // the tangent points across the sweep
          py = ISO.x * r;
        if (!o.char && o.shadow !== false && r > 10) {
          const L = d * 4.2;
          ctx.beginPath();
          addPoly(ctx, [[x + px, y + py], [x - px, y - py], [x - px + ISO.x * L, y - py + ISO.y * L], [x + px + ISO.x * L, y + py + ISO.y * L]], 0, 0);
          ctx.moveTo(x + ISO.x * L + r, y + ISO.y * L);
          ctx.arc(x + ISO.x * L, y + ISO.y * L, r, 0, TAU);
          ctx.fillStyle = grad.linear(ctx, x, y, x + ISO.x * (L + r), y + ISO.y * (L + r), [rgba(P.ink, cur.dark ? 0.3 : 0.15), rgba(P.ink, 0)]);
          ctx.fill();
        }
        ctx.fillStyle = dark(c);
        ctx.beginPath();
        ctx.moveTo(x + px, y + py);
        ctx.lineTo(x - px, y - py);
        ctx.lineTo(x - px + ex, y - py + ey);
        ctx.lineTo(x + px + ex, y + py + ey);
        ctx.closePath();
        ctx.moveTo(x + ex + r, y + ey);
        ctx.arc(x + ex, y + ey, r, 0, TAU);
        ctx.fill();
        ctx.fillStyle = light(c); // the lit rim of the puck
        shapes.circle(ctx, x + ex * 0.5, y + ey * 0.5, r);
        ctx.fill();
        ctx.fillStyle = c;
        shapes.circle(ctx, x, y, r);
        ctx.fill();
      },
    },
    { fill: () => P.colors[1], line: () => (cur.dark ? '#ffffff' : P.ink), grow: R.ease.outBack },
  );

  // ── the diorama ──────────────────────────────────────────────────────────
  /** An isometric box standing on (x, y) — the middle of its footprint's front corner is (x, y) — w × w footprint, h tall. */
  function box(c, x, y, w, h, col) {
    const ax = ISO.x * w,
      ay = ISO.y * w;
    // footprint: front (x, y), right (x + ax, y − ay), back (x, y − 2ay), left (x − ax, y − ay)
    c.fillStyle = dark(col);
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + ax, y - ay);
    c.lineTo(x + ax, y - ay - h);
    c.lineTo(x, y - h);
    c.closePath();
    c.fill();
    c.fillStyle = K.mx(col, P.ink, 0.12);
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x - ax, y - ay);
    c.lineTo(x - ax, y - ay - h);
    c.lineTo(x, y - h);
    c.closePath();
    c.fill();
    c.fillStyle = light(col);
    c.beginPath();
    c.moveTo(x, y - h);
    c.lineTo(x + ax, y - ay - h);
    c.lineTo(x, y - 2 * ay - h);
    c.lineTo(x - ax, y - ay - h);
    c.closePath();
    c.fill();
  }
  function tree(c, x, y, s, col) {
    box(c, x, y, s * 0.18, s * 0.5, '#8a5a3c');
    const top = y - s * 0.5;
    c.fillStyle = col; // a cone in two halves: lit and shaded
    c.beginPath();
    c.moveTo(x, top - s * 1.1);
    c.lineTo(x - s * 0.46, top + s * 0.05);
    c.lineTo(x, top + s * 0.26);
    c.closePath();
    c.fill();
    c.fillStyle = dark(col);
    c.beginPath();
    c.moveTo(x, top - s * 1.1);
    c.lineTo(x + s * 0.46, top + s * 0.05);
    c.lineTo(x, top + s * 0.26);
    c.closePath();
    c.fill();
  }
  /** The platform: a tiled slab in the mood's floor colour, a few blocks and trees on its corners. One plate per mood. */
  const plate = M =>
    R.sprite(`iso:plate:${M.key}:${M.top}:${M.bottom}:${M.hue}`, W, H, c => {
      c.fillStyle = grad.linear(c, 0, 0, 0, H, [M.top, M.bottom]);
      c.fillRect(0, 0, W, H);
      // a tall frame stands the whole platform under the stage; a wide or square one lets it run off the foot
      const hw = Math.max(Math.min(W * 0.62, H * 0.36), W * 0.42),
        hh = hw * Math.tan(PI / 6),
        cx = W / 2,
        cy = Math.min(Math.max(H - hh - 40, H - hh * 0.35), H * 0.77),
        th = Math.max(46, hw * 0.12),
        floor = M.dark ? K.mx(M.hue, P.ink, 0.45) : K.mx(M.hue, '#ffffff', 0.35);
      // the slab's two sides
      c.fillStyle = K.mx(floor, P.ink, 0.22);
      c.beginPath();
      c.moveTo(cx - hw, cy);
      c.lineTo(cx, cy + hh);
      c.lineTo(cx, cy + hh + th);
      c.lineTo(cx - hw, cy + th);
      c.closePath();
      c.fill();
      c.fillStyle = K.mx(floor, P.ink, 0.4);
      c.beginPath();
      c.moveTo(cx + hw, cy);
      c.lineTo(cx, cy + hh);
      c.lineTo(cx, cy + hh + th);
      c.lineTo(cx + hw, cy + th);
      c.closePath();
      c.fill();
      // the top face
      c.fillStyle = floor;
      c.beginPath();
      c.moveTo(cx, cy - hh);
      c.lineTo(cx + hw, cy);
      c.lineTo(cx, cy + hh);
      c.lineTo(cx - hw, cy);
      c.closePath();
      c.fill();
      c.save();
      c.clip();
      // tiles: the two families of grid lines
      const n = 8;
      c.strokeStyle = rgba(M.dark ? '#ffffff' : P.ink, M.dark ? 0.1 : 0.08);
      c.lineWidth = 2;
      c.beginPath();
      for (let i = 1; i < n; i++) {
        const u = i / n;
        c.moveTo(cx - hw + hw * u, cy - hh * u); // lines parallel to the lower-left edge
        c.lineTo(cx + hw * u, cy + hh - hh * u);
        c.moveTo(cx + hw - hw * u, cy - hh * u);
        c.lineTo(cx - hw * u, cy + hh - hh * u);
      }
      c.stroke();
      // a path of lighter tiles across it
      c.fillStyle = rgba('#ffffff', M.dark ? 0.06 : 0.28);
      for (let i = 0; i < n; i++) {
        const u0 = i / n,
          u1 = (i + 1) / n,
          v0 = 3 / n,
          v1 = 5 / n;
        const pt = (u, v) => [cx - hw + hw * u + hw * v, cy - hh * u + hh * v];
        const q = [pt(u0, v0), pt(u1, v0), pt(u1, v1), pt(u0, v1)];
        if (i % 2) continue;
        R.trace(c, q, true);
        c.fill();
      }
      // a soft light pooled in the middle of the floor
      c.fillStyle = grad.radial(c, cx - hw * 0.15, cy - hh * 0.25, 0, hw * 0.8, [rgba('#ffffff', M.dark ? 0.1 : 0.3), rgba('#ffffff', 0)]);
      c.fillRect(cx - hw, cy - hh, hw * 2, hh * 2);
      c.restore();
      // rim light on the slab's two upper edges
      c.strokeStyle = rgba('#ffffff', M.dark ? 0.22 : 0.6);
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(cx - hw, cy);
      c.lineTo(cx, cy - hh);
      c.lineTo(cx + hw, cy);
      c.stroke();
      // props on the corners: a stack of blocks on the left, a grove on the right, a block at the back
      const s = hw / 620,
        L = P.colors;
      tree(c, cx - hw * 0.66, cy - hh * 0.02, 92 * s, K.mx(L[3], P.ink, 0.06));
      tree(c, cx - hw * 0.8, cy + hh * 0.06, 64 * s, K.mx(L[3], '#ffffff', 0.15));
      box(c, cx - hw * 0.5, cy + hh * 0.36, 44 * s, 52 * s, L[0]);
      box(c, cx - hw * 0.5, cy + hh * 0.36 - 52 * s, 30 * s, 34 * s, L[2]);
      tree(c, cx + hw * 0.7, cy + hh * 0.02, 80 * s, K.mx(L[3], P.ink, 0.12));
      box(c, cx + hw * 0.52, cy + hh * 0.36, 40 * s, 40 * s, L[1]);
    });

  // ── Cubo ─────────────────────────────────────────────────────────────────
  const drawCubo = K.mascot({
    paint,
    body: pts.roundRect(-118, -330, 236, 268, 30, 6),
    col: () => ({
      body: P.colors[1],
      belly: null,
      limb: P.ink,
      arm: K.mx(P.colors[1], P.ink, 0.25),
      hand: P.colors[2],
      foot: P.ink,
      ink: P.ink,
      white: '#ffffff',
      cheek: P.colors[5],
    }),
    smooth: false,
    squash: 0.6,
    arm: 24,
    hand: 20,
    shadow: 'rgba(29,35,64,.18)',
    face: { y: -232, size: 1.3, eye: 34 },
    back(ctx, g, api) {
      // an antenna with a lit cube on the tip
      api.line(
        [
          [0, -330],
          [g.sway * 30, -384],
        ],
        P.ink,
        8,
      );
      api.fill(pts.roundRect(g.sway * 30 - 18, -416, 36, 36, 6, 3), P.colors[2], { smooth: false });
    },
    extra(ctx, g, api) {
      // a screen for a face
      api.fill(pts.roundRect(-92, -298, 184, 136, 26, 6), K.mx(P.colors[1], '#ffffff', 0.78), { smooth: false });
      api.fill(pts.roundRect(-54, -138, 108, 46, 12, 4), K.mx(P.colors[1], P.ink, 0.2), { smooth: false });
    },
  });

  // ── a transition on the grid ─────────────────────────────────────────────
  /** Isometric tiles: the iso lattice's rhombi grow from their centres in a diagonal sweep. opts.gap */
  R.transitions.isotiles = function (ctx, B, env) {
    const gw = env.opts.gap || 150,
      gh = gw * Math.tan(PI / 6),
      k = env.k;
    R.reveal(
      ctx,
      B,
      env,
      m => {
        let any = false;
        m.fillStyle = '#000';
        m.beginPath();
        for (let j = -1, y = -gh; y < H + gh; y += gh, j++)
          for (let x = j & 1 ? gw / 2 : 0; x < W + gw; x += gw) {
            const s = clamp(k * 1.7 - ((x / W) * 0.35 + (y / H) * 0.35)) * 1.08;
            if (s <= 0.01) continue;
            const a = (gw / 2) * s,
              b = (gh / 2) * s * 2;
            m.moveTo(x, y - b);
            m.lineTo(x + a * 2, y);
            m.lineTo(x, y + b);
            m.lineTo(x - a * 2, y);
            m.closePath();
            any = true;
          }
        m.fill();
        return any;
      },
      { single: true },
    );
  };

  R.style({
    id: 'isometric',
    requires: ['kit'],
    palette: PAL,
    fonts: { display: 'Outfit', body: 'Outfit' },
    textureMode: 'static',
    contrast: () => (cur.dark ? '#ffffff' : P.ink),
    blank: ctx => {
      ctx.fillStyle = P.moods.day[1];
      ctx.fillRect(0, 0, W, H);
    },

    background(ctx, S) {
      const M = (cur.M = K.mood(S, P));
      cur.dark = M.dark;
      ctx.drawImage(plate(M), 0, 0, W, H);
      // cubes floating in the sky, far away and faint
      const r = S.rng('iso:sky'),
        T = S.T,
        keep = R.blocks && R.blocks.keepout ? R.blocks.keepout(S) : null,
        clampX = (x, s) => Math.max(s * 0.7, Math.min(W - s * 0.7, x));
      ctx.save();
      ctx.globalAlpha = M.dark ? 0.28 : 0.4;
      for (let i = 0; i < 6; i++) {
        const x = r.range(60, W - 60),
          y = r.range(H * 0.08, H * 0.5),
          s = r.range(22, 54),
          ph = r() * TAU;
        // never behind the block's figure: a cube that would float in the blocks' place stands beside it instead
        const kx = keep && x > keep.x - s && x < keep.x + keep.w + s && y > keep.y - s && y < keep.y + keep.h + s ? clampX(x < keep.x + keep.w / 2 ? keep.x - s - 14 : keep.x + keep.w + s + 14, s) : x;
        box(ctx, kx, y + Math.sin(T * 0.6 + ph) * 12, s, s, K.mx(M.hue, M.dark ? P.ink : '#ffffff', 0.35));
      }
      ctx.restore();
    },

    /** Tilt-shift: haze at the top and the foot of the frame, so the diorama reads as a miniature. */
    texture(ctx) {
      ctx.drawImage(
        R.sprite('iso:tiltshift:' + (cur.dark ? 1 : 0), W / 4, H / 4, (c, w, h) => {
          const tint = cur.dark ? '#0d1030' : '#ffffff';
          c.fillStyle = grad.linear(c, 0, 0, 0, h, [
            [0, rgba(tint, cur.dark ? 0.42 : 0.5)],
            [0.13, rgba(tint, 0)],
            [0.86, rgba(tint, 0)],
            [1, rgba(tint, cur.dark ? 0.4 : 0.36)],
          ]);
          c.fillRect(0, 0, w, h);
        }),
        0,
        0,
        W,
        H,
      );
    },

    /** Little blocks bob in the margins of the diorama. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const r = S.rng('iso:cubes'),
        T = S.T;
      for (let i = 0; i < 6; i++) {
        const left = i % 2 === 0,
          x = left ? r.range(44, 120) : r.range(960, 1036),
          y = r.range(560, 1240),
          s = r.range(14, 30),
          at = 0.3 + r() * 1.6,
          col = r.pick(P.colors),
          ph = r() * TAU,
          k = R.spring(t - at, { stiffness: 200, damping: 13 });
        if (k <= 0.01) continue;
        ctx.save();
        ctx.translate((x / 1080) * W, y + Math.sin(T * 1.3 + ph) * 10);
        ctx.scale(k, k);
        box(ctx, 0, 0, s, s, col);
        ctx.restore();
      }
    },

    character: { name: 'Cubo', draw: drawCubo, poses: R.POSES },
    aspects: ['9:16', '16:9', '1:1'],

    titleStyle: {
      font: 'display',
      weight: 800,
      size: 106,
      lineHeight: 1.06,
      maxLines: 2, // three lines of 106 px would reach the apps' top strip: a long title shrinks instead
      effect: 'slide',
      stagger: 0.08,
      dur: 0.6,
      color: P.ink,
      accent: PAL.accent,
      y: 330,
      maxWidth: 900,
      /** Extruded lettering: a stack of shaded layers up and to the right, the face on top. */
      paint(ctx, w) {
        const face = w.em ? accentOn(cur.M) : cur.dark ? '#ffffff' : P.ink,
          side = w.em ? K.mx(accentOn(cur.M), P.ink, 0.4) : cur.dark ? K.mx(cur.M ? cur.M.hue : P.colors[1], P.ink, 0.25) : K.mx(cur.M ? cur.M.hue : P.colors[1], P.ink, 0.35),
          n = 7,
          step = w.size * 0.016;
        ctx.fillStyle = rgba(P.ink, cur.dark ? 0.35 : 0.14); // the long shadow under the type
        ctx.fillText(w.text, w.x + w.size * 0.1, w.y + w.size * 0.07);
        ctx.fillStyle = side;
        for (let i = n; i >= 1; i--) ctx.fillText(w.text, w.x + ISO.x * step * i, w.y - ISO.y * step * i);
        ctx.fillStyle = face;
        ctx.fillText(w.text, w.x, w.y);
      },
    },
    captionStyle: { chip: rgba(P.ink, 0.92), color: '#ffffff', highlight: P.colors[2], activeColor: P.ink, radius: 16 },

    transition: { type: 'isotiles', duration: 0.85, ease: 'ioCubic', gap: 150 },

    sfxPalette: {
      signature: ['click', 'plop', 'pop'],
      transition: { fx: 'slide', gain: 0.6 },
      title: { fx: 'click', gain: 0.5 },
      accent: { fx: 'plop', gain: 0.5 },
      reverb: { size: 0.9, wet: 0.1 },
      tone: 1.2,
      mood: 'playful',
    },

    paint,
  });
})(window.Reel);
