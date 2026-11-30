//@title How Does a Seed Know Which Way Is Up?
//@bg #f3ecdd
//@ui #2b3050
//@style watercolor
//@fonts default
//@music mood=wonder key=D tempo=90 arp=on sub=on
//@seed 11
//
// Proof video for the Reel toolchain — watercolour, 10 scenes × 8 s.
// Everything below is data + pure draw functions of scene-local time S.t.
// Build:  python build.py videos/seed.scene.js      →  out/seed/index.html
(function () {
  'use strict';
  const R = Reel,
    { pts, ease, lerp, clamp, prog, PI, TAU, xf } = R;

  // ── shared props ─────────────────────────────────────────────────────────
  const SEED = pts.drop(0, 0, 27, 1.28, 30),
    LEAF = pts.leaf(0, 0, 78, 46, 0, 12),
    CLOUD = pts.cloud(0, 0, 300, 120, 2);
  const DISC = pts.circle(0, 0, 96, 30),
    LENS = pts.circle(0, 0, 330, 44),
    SPARK = pts.sparkle(0, 0, 30, 5, 40);
  const CREAM = '#efe3c2',
    SOIL = '#8a6748',
    DEEP = '#5d4334',
    GOLD = '#e3ad36';
  const ridge = (x, y, amp = 14, seed = 3) =>
    y + (R.noise.fbm2(((x + 40) / 1160) * 2.2 + seed * 3.1, seed * 1.7, { octaves: 3, seed }) - 0.5) * 2 * amp;

  /** A seed at the current transform, tip pointing up. */
  function seed(ctx, S) {
    S.paint.fill(ctx, SEED, { color: '#d9a441', tint: '#b9682f', seed: 3, density: 0.9, bleed: 0.03, reserve: true, key: 'seed' });
    S.paint.stroke(
      ctx,
      [
        [-4, -24],
        [3, -2],
        [-2, 26],
      ],
      { color: '#8a4f24', width: 4, seed: 4, reserve: false },
    );
  }
  /** Earth cross-section: two washes, pebbles. `grow` blooms it in. */
  function soil(ctx, S, y, grow = 1) {
    const pt = S.paint,
      r = S.rng('pebbles' + y);
    pt.fill(ctx, pts.hill(-40, 1120, y, 14, 1960, 3, 20), {
      color: SOIL,
      tint: '#6b4a36',
      seed: 11,
      grow,
      cx: 540,
      cy: y + 220,
      density: 0.86,
      key: 'soil-a' + y,
    });
    pt.fill(ctx, pts.hill(-40, 1120, y + 250, 64, 1960, 5, 22), {
      color: DEEP,
      seed: 12,
      grow,
      cx: 540,
      cy: y + 520,
      density: 0.62,
      bleed: 0.04,
      key: 'soil-b' + y,
    });
    for (let i = 0; i < 12; i++) {
      const x = r.range(70, 1010),
        py = r.range(y + 70, 1500),
        rad = r.range(7, 17),
        s = r.int(0, 4);
      if (grow > 0.75) pt.dot(ctx, x, py, rad, { color: i % 2 ? '#4b3a30' : '#a58565', seed: s, alpha: 0.55 * prog(grow, 0.75, 1), reserve: false });
    }
  }
  function grass(ctx, S, y, k) {
    if (k <= 0) return;
    const r = S.rng('grass');
    for (let i = 0; i < 26; i++) {
      const x = -10 + i * 44 + r.range(-12, 12),
        h = r.range(26, 60),
        lean = r.range(-0.5, 0.5) + Math.sin(S.T * 1.3 + i) * 0.06,
        by = ridge(x, y) + 5;
      S.paint.stroke(
        ctx,
        [
          [x, by],
          [x + lean * h * 0.4, by - h * 0.6],
          [x + lean * h, by - h],
        ],
        { color: i % 3 ? '#6d9f4b' : '#93ad4d', width: 7, seed: i, progress: clamp(k * 1.7 - i * 0.025) },
      );
    }
  }
  const cloud = (ctx, S, x, y, sc, seed) =>
    xf(ctx, { x, y, scale: sc }, () =>
      S.paint.fill(ctx, CLOUD, { color: '#b7c8de', density: 0.3, bleed: 0.06, edge: 0.3, reserve: true, seed, key: 'cloud' + seed }),
    );
  function sun(ctx, S, x, y, r, grow, rays = 0) {
    xf(ctx, { x, y }, () => {
      S.paint.fill(ctx, pts.circle(0, 0, r, 40), {
        color: '#f2c84b',
        tint: '#eb9b3c',
        seed: 8,
        density: 0.78,
        bleed: 0.05,
        grow,
        key: 'sun' + r,
        reserve: true,
      });
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * TAU + S.T * 0.12;
        S.paint.stroke(
          ctx,
          [
            [Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3],
            [Math.cos(a) * r * 1.75, Math.sin(a) * r * 1.75],
          ],
          { color: '#eeb244', width: 11, seed: i, progress: clamp(grow * 2 - 1), alpha: 0.8 },
        );
      }
    });
  }
  /** Hand-lettered label that pops in with k (0..1). */
  function txt(ctx, S, str, x, y, size, k, color, rot = -0.04) {
    if (k <= 0) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    const s = lerp(0.7, 1, ease.outBack(clamp(k)));
    ctx.scale(s, s);
    ctx.globalAlpha *= clamp(k * 2);
    ctx.font = `400 ${size}px ${R.type.fonts.display}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color || S.pal.ink;
    ctx.fillText(str, 0, 0);
    ctx.restore();
  }
  /** Brushed arrow that draws on with k; the head flicks out at the end. */
  function arrow(ctx, S, x0, y0, x1, y1, k, o = {}) {
    if (k <= 0) return;
    const w = o.width || 12,
      a = Math.atan2(y1 - y0, x1 - x0),
      bend = o.bend || 0,
      mx = (x0 + x1) / 2 - Math.sin(a) * bend,
      my = (y0 + y1) / 2 + Math.cos(a) * bend;
    S.paint.stroke(
      ctx,
      [
        [x0, y0],
        [mx, my],
        [x1, y1],
      ],
      Object.assign({ taper: false }, o, { progress: Math.min(1, k * 1.3) }),
    );
    const hk = clamp((k - 0.7) / 0.3);
    if (hk <= 0) return;
    const h = (o.head || w * 3.2) * hk,
      ah = Math.atan2(y1 - my, x1 - mx);
    for (const s of [-1, 1])
      S.paint.stroke(
        ctx,
        [
          [x1, y1],
          [x1 - Math.cos(ah + s * 0.55) * h, y1 - Math.sin(ah + s * 0.55) * h],
        ],
        Object.assign({ taper: false }, o, { progress: 1, seed: (o.seed | 0) + 8 + s }),
      );
  }
  function leafPair(ctx, S, x, y, rot, k, o = {}) {
    if (k <= 0) return;
    for (const s of [-1, 1])
      xf(ctx, { x, y, rot: rot + s * (0.2 + 0.72 * Math.min(1, k)) + Math.sin(S.T * 1.5 + x) * 0.05, scale: (o.scale || 1) * k }, () =>
        S.paint.fill(ctx, LEAF, {
          color: o.color || '#6d9f4b',
          tint: '#f3d35c',
          seed: 30 + s,
          density: 0.86,
          bleed: 0.03,
          blooms: 2,
          reserve: true,
          key: 'leaf' + s + (o.color || ''),
        }),
      );
  }
  /** Little ink icons for scene 2. */
  function icon(ctx, S, kind) {
    const pt = S.paint,
      ink = S.pal.ink,
      o = { color: ink, width: 7, taper: false, reserve: false };
    if (kind === 'eye') {
      pt.stroke(
        ctx,
        [
          [-54, 0],
          [0, -36],
          [54, 0],
        ],
        o,
      );
      pt.stroke(
        ctx,
        [
          [-54, 0],
          [0, 32],
          [54, 0],
        ],
        Object.assign({ seed: 2 }, o),
      );
      pt.dot(ctx, 0, 0, 16, { color: ink, reserve: false, density: 0.95 });
    } else if (kind === 'light') {
      pt.stroke(ctx, pts.circle(0, 0, 20, 12), Object.assign({ closed: true }, o));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        pt.stroke(
          ctx,
          [
            [Math.cos(a) * 34, Math.sin(a) * 34],
            [Math.cos(a) * 54, Math.sin(a) * 54],
          ],
          Object.assign({ seed: i }, o),
        );
      }
    } else {
      pt.stroke(
        ctx,
        [
          [-50, -30],
          [-17, -42],
          [17, -28],
          [50, -40],
          [50, 30],
          [17, 42],
          [-17, 28],
          [-50, 40],
        ].map(p => [p[0], p[1]]),
        Object.assign({ closed: true }, o, { width: 6 }),
      );
      pt.stroke(
        ctx,
        [
          [-17, -42],
          [-17, 28],
        ],
        Object.assign({ seed: 3 }, o, { width: 4 }),
      );
      pt.stroke(
        ctx,
        [
          [17, -28],
          [17, 42],
        ],
        Object.assign({ seed: 4 }, o, { width: 4 }),
      );
    }
  }

  // ── the ten scenes ───────────────────────────────────────────────────────
  const scenes = [
    // 1 · HOOK — a seed in the dark
    {
      bg: 'day',
      draw(ctx, S) {
        const t = S.t,
          P = S.pal;
        {
          S.still(ctx, 'ground', 1.55, c => soil(c, S, 1040, S.seg(0.15, 1.5, 'outCubic'))); // once the wash has bloomed it becomes a baked plate
          sun(ctx, S, 850, 650, 92, S.seg(0.3, 1.3, 'outCubic'), 10);
          cloud(ctx, S, 240 + t * 7, 640, 0.9, 1);
          cloud(ctx, S, 700 + t * 4, 850, 0.6, 2);
          grass(ctx, S, 1040, S.seg(1.0, 2.2));
          xf(ctx, { x: 560, y: 1395, rot: 0.9 + Math.sin(t * 1.4) * 0.05, scale: 1.6 * S.seg(1.8, 2.4, 'outBack') }, () => seed(ctx, S));
          for (let i = 0; i < 3; i++) {
            // its questions float up through the soil
            const at = 3.4 + i * 0.55,
              k = S.seg(at, at + 0.4),
              rise = S.seg(at, at + 2.4, 'outCubic'),
              fade = 1 - S.seg(at + 1.7, at + 2.4);
            if (k > 0 && fade > 0) {
              ctx.save();
              ctx.globalAlpha = fade;
              txt(ctx, S, '?', 560 + (i - 1) * 78, 1310 - i * 16 - rise * 70, 86, k, P.white, (i - 1) * 0.2);
              ctx.restore();
            }
          }
          S.char(
            ctx,
            [
              [0, 'idle'],
              [2.8, 'think'],
              [6.3, 'wow'],
            ],
            lerp(-220, 290, S.seg(0.9, 1.8, 'outBack')),
            1046,
            0.8,
          );
        }
      },
    },
    // 2 · CURIOSITY — no eyes, no light, no map
    {
      bg: { mood: 'night', sky: ['#5e4636', '#3f2e27', '#2a201d'], blots: ['#6f4c36', '#4a3a45', '#2f2631'], dark: true },
      draw(ctx, S) {
        const t = S.t,
          P = S.pal,
          pt = S.paint;
        [
          [250, 'eye', 1.2],
          [540, 'light', 2.0],
          [830, 'map', 2.8],
        ].forEach(([x, kind, at], j) => {
          const k = S.seg(at, at + 0.45, 'outBack');
          if (k <= 0) return;
          xf(ctx, { x, y: 710 + Math.sin(t * 1.2 + j) * 6, scale: k, rot: (1 - k) * -0.4 }, () => {
            pt.fill(ctx, DISC, { color: '#e6d8ba', density: 0.5, reserve: true, seed: 5, key: 'disc', bleed: 0.04 });
            icon(ctx, S, kind);
            pt.stroke(
              ctx,
              [
                [-64, -64],
                [64, 64],
              ],
              { color: P.coral, width: 14, progress: S.seg(at + 0.35, at + 0.7, 'outCubic'), seed: 1, reserve: false },
            );
            pt.stroke(
              ctx,
              [
                [64, -64],
                [-64, 64],
              ],
              { color: P.coral, width: 14, progress: S.seg(at + 0.55, at + 0.9, 'outCubic'), seed: 2, reserve: false },
            );
          });
        });
        xf(ctx, { x: 540, y: 1140, rot: Math.sin(t * 0.9) * 0.12, scale: 3.1 * S.seg(0.4, 1.1, 'outBack') }, () => seed(ctx, S));
        for (let i = 0; i < 8; i++) {
          // a compass of guesses, searching
          const at = 3.9 + i * 0.22,
            k = S.seg(at, at + 0.4, 'outCubic');
          if (k <= 0) continue;
          const a = -PI / 2 + (i * TAU) / 8 + Math.sin(t * 0.6) * 0.1,
            glow = 0.3 + 0.7 * Math.pow(Math.max(0, Math.cos(a - t * 2.6)), 3);
          ctx.save();
          ctx.globalAlpha = glow;
          arrow(ctx, S, 540 + Math.cos(a) * 150, 1140 + Math.sin(a) * 150, 540 + Math.cos(a) * 262, 1140 + Math.sin(a) * 262, k, {
            color: P.lemon,
            width: 12,
            seed: i,
          });
          ctx.restore();
        }
        S.char(
          ctx,
          [
            [0, 'think'],
            [5.7, 'wow'],
          ],
          890,
          lerp(1960, 1462, S.seg(1.0, 1.8, 'outBack')),
          0.6,
          { flip: true },
        );
      },
    },
    // 3 · EXPLAIN — plant it any way you like
    {
      bg: 'day',
      draw(ctx, S) {
        const t = S.t,
          P = S.pal,
          pt = S.paint,
          G = 1010,
          y = 1280;
        S.still(ctx, 'ground', 1.35, c => soil(c, S, G, S.seg(0.15, 1.3, 'outCubic')));
        cloud(ctx, S, 300 + t * 6, 640, 0.8, 1);
        cloud(ctx, S, 830 - t * 4, 770, 0.55, 2);
        grass(ctx, S, G, S.seg(0.8, 1.8));
        [
          [200, 0, 1],
          [470, PI / 2, 1],
          [740, PI, -1],
        ].forEach(([x, turn, side], j) => {
          const at = 1.0 + j * 0.35,
            rot = turn * S.seg(at + 0.5, at + 1.3, 'ioBack'),
            d = [Math.sin(rot), -Math.cos(rot)];
          const a = [x + d[0] * 34, y + d[1] * 34],
            b = [x - d[0] * 30, y - d[1] * 30],
            top = [x - side * 20, G - 100],
            q = j * 0.25;
          pt.stroke(ctx, [a, [a[0] + d[0] * 46 + side * 14, a[1] + d[1] * 46 + 20], [x + side * 58, y + 130], [x + side * 36, y + 238]], {
            color: CREAM,
            width: 13,
            progress: S.seg(2.9 + q, 5.2 + q, 'ioSine'),
            seed: 10 + j,
            reserve: true,
          });
          pt.stroke(ctx, [b, [b[0] - d[0] * 44 - side * 12, b[1] - d[1] * 44 - 22], [x - side * 52, y - 120], [x - side * 30, G - 20], top], {
            color: P.sap,
            width: 12,
            progress: S.seg(3.6 + q, 6.2 + q, 'ioSine'),
            seed: 20 + j,
            reserve: true,
            taper: false,
          });
          leafPair(ctx, S, top[0], top[1], -PI / 2, S.seg(6.15 + q, 6.7 + q, 'outBack'), { scale: 0.72 });
          xf(ctx, { x, y, rot, scale: 1.25 * S.seg(at, at + 0.5, 'outBack') }, () => seed(ctx, S));
        });
        S.char(
          ctx,
          [
            [0, 'idle'],
            [2.6, 'point'],
            [6.5, 'cheer'],
          ],
          lerp(1300, 945, S.seg(0.6, 1.4, 'outBack')),
          G + 8,
          0.6,
          { flip: true },
        );
      },
    },
    // 4 · EXPLAIN — inside the root tip: grains that fall (fixed-step physics)
    {
      bg: 'cool',
      setup(S) {
        const tip = tt => (PI / 2) * ease.ioCubic(prog(tt, 4.5, 5.4)); // the cell is tipped a quarter turn
        const w = S.world({
          gravity: tt => [Math.sin(tip(tt)) * 2600, Math.cos(tip(tt)) * 2600],
          collide: true,
          bounce: 0.22,
          friction: 0.25,
          damping: 0.992,
          iterations: 5,
        });
        w.circle(0, 0, 212, true);
        w.at(1.5, (world, r) => {
          for (let i = 0; i < 9; i++) world.add({ x: r.range(-120, 120), y: r.range(-150, -20), r: r.range(21, 30), data: { seed: i } });
        });
        return { w, tip };
      },
      draw(ctx, S, st) {
        const t = S.t,
          P = S.pal,
          pt = S.paint,
          cx = 570,
          cy = 1040,
          k = S.seg(0.5, 1.3, 'outBack'),
          a = st.tip(t);
        S.still(ctx, 'lens', 1.35, c => {
          // everything that stops moving once the lens has popped in
          const kk = S.seg(0.5, 1.3, 'outBack');
          xf(c, { x: 190, y: 660, scale: S.seg(0.2, 0.8, 'outBack') }, () => {
            // the root we are zooming into
            pt.dot(c, 0, 0, 84, { color: SOIL, seed: 2, density: 0.8 });
            pt.stroke(
              c,
              [
                [-34, -70],
                [-8, -20],
                [10, 28],
                [22, 62],
              ],
              { color: CREAM, width: 20, seed: 3, reserve: true },
            );
            pt.stroke(c, pts.circle(22, 58, 22, 12), { color: P.coral, width: 5, closed: true, taper: false, seed: 4, reserve: false });
          });
          if (kk > 0.5) {
            c.save();
            c.globalAlpha = prog(kk, 0.5, 1);
            pt.stroke(
              c,
              [
                [232, 708],
                [330, 800],
              ],
              { pencil: true, width: 2.2 },
            );
            pt.stroke(
              c,
              [
                [196, 738],
                [262, 930],
              ],
              { pencil: true, width: 2.2, seed: 2 },
            );
            c.restore();
          }
          xf(c, { x: cx, y: cy, scale: kk }, () => {
            pt.fill(c, LENS, { color: '#d6e8d2', density: 0.42, bleed: 0.02, reserve: true, seed: 2, key: 'lens' });
            pt.stroke(c, pts.circle(0, 0, 334, 30), { color: P.sepia, width: 16, closed: true, taper: false, seed: 3, reserve: false });
          });
        });
        xf(ctx, { x: cx, y: cy, scale: k, rot: a }, () => {
          ctx.save();
          ctx.scale(1, 1.06);
          pt.stroke(ctx, pts.squircle(0, 0, 236, 3.2, 30), { color: P.sap, width: 18, closed: true, taper: false, seed: 5, reserve: false });
          ctx.restore();
          pt.dot(ctx, -86, -128, 54, { color: P.violet, seed: 2, reserve: false, alpha: 0.75 }); // nucleus
          st.w.each((x, y, i, d, r) => pt.dot(ctx, x, y, r, { color: i % 3 ? '#d9a441' : '#c98232', seed: d.seed, reserve: false, density: 0.9 }));
        });
        txt(ctx, S, 'root tip', 330, 600, 54, S.seg(0.9, 1.3), P.ink);
        txt(ctx, S, 'starch grains', 800, 1440, 58, S.seg(2.7, 3.1), P.ink, 0.03);
        arrow(ctx, S, 760, 1400, 640, 1250, S.seg(2.9, 3.5, 'outCubic'), { color: P.ink, width: 6, bend: 26, head: 26 });
        arrow(ctx, S, 930, 800, 940, 1010, S.seg(4.4, 5.2, 'outCubic') * (1 - S.seg(6.4, 7)), { color: P.coral, width: 12, bend: -60 });
        S.char(
          ctx,
          [
            [0, 'idle'],
            [1.6, 'point'],
            [4.6, 'wow'],
            [6.2, 'point'],
          ],
          lerp(-200, 170, S.seg(0.8, 1.6, 'outBack')),
          1462,
          0.6,
        );
      },
    },
    // 5 · EXPLAIN — the grains settle; that is the signal
    {
      bg: 'soft',
      draw(ctx, S) {
        const t = S.t,
          P = S.pal,
          pt = S.paint,
          cells = [
            [640, 986, 50],
            [746, 990, 44],
            [838, 996, 35],
          ];
        S.still(ctx, 'root', 3.0, c => {
          const k = S.seg(0.3, 1.2, 'outCubic');
          pt.stroke(
            c,
            [
              [-90, 990],
              [300, 975],
              [640, 985],
              [935, 1002],
            ],
            { color: '#e6d3a4', width: 176, seed: 2, progress: k, reserve: true },
          );
          if (k >= 1) pt.dot(c, 925, 1002, 30, { color: '#c98f3c', seed: 1, reserve: false, alpha: S.seg(1.1, 1.5) });
          cells.forEach(([x, y, r], j) => {
            const ck = S.seg(1.0 + j * 0.15, 1.5 + j * 0.15, 'outBack');
            if (ck > 0)
              xf(c, { x, y, scale: ck }, () => {
                pt.dot(c, 0, 0, r, { color: '#cfe3c4', seed: j, density: 0.5, reserve: true, edge: 0.2 });
                pt.stroke(c, pts.circle(0, 0, r, 14), { color: P.sap, width: 6, closed: true, taper: false, seed: 5 + j, reserve: false });
                for (let g = 0; g < 3; g++) {
                  const fall = ease.outBounce(prog(S.t, 1.6 + j * 0.2 + g * 0.07, 2.4 + j * 0.2 + g * 0.07));
                  pt.dot(c, (g - 1) * r * 0.36, lerp(-r * 0.3, r * 0.62 - (g === 1 ? 0 : 3), fall), r * 0.2, { color: '#c98232', reserve: false });
                }
              });
          });
        });
        cells.forEach(([x, y, r], j) => {
          // the press: three little signal ticks under each cell
          for (let s = -1; s <= 1; s++) {
            const a = PI / 2 + s * 0.5,
              r0 = r + 14,
              r1 = r + 40;
            pt.stroke(
              ctx,
              [
                [x + Math.cos(a) * r0, y + Math.sin(a) * r0],
                [x + Math.cos(a) * r1, y + Math.sin(a) * r1],
              ],
              {
                color: P.coral,
                width: 7,
                taper: false,
                seed: s + 3,
                reserve: false,
                progress: S.seg(2.7 + j * 0.12, 3.0 + j * 0.12),
                alpha: 1 - S.seg(3.5, 4.2),
              },
            );
          }
        });
        for (let i = 0; i < 14; i++) {
          // growth hormone streams back along the lower side
          const at = 3.3 + i * 0.16,
            kk = prog(t, at, at + 1.0);
          if (kk <= 0) continue;
          const x = lerp(880, 846 - i * 44, ease.outCubic(kk));
          pt.dot(ctx, x, 1046 + Math.sin(x * 0.02) * 5, 13 * ease.outBack(Math.min(1, kk * 3)), {
            color: GOLD,
            seed: i % 4,
            reserve: false,
            alpha: 0.9,
          });
        }
        arrow(ctx, S, 540, 1150, 540, 1345, S.seg(5.6, 6.2, 'outCubic'), { color: P.coral, width: 22 });
        txt(ctx, S, 'down', 700, 1262, 104, S.seg(6.0, 6.4), P.ink);
        txt(ctx, S, 'signal', 300, 1140, 56, S.seg(3.9, 4.3), '#b07a1c', 0.04);
        S.char(
          ctx,
          [
            [0, 'idle'],
            [2.7, 'think'],
            [5.9, 'wow'],
          ],
          lerp(-200, 190, S.seg(0.7, 1.5, 'outBack')),
          1462,
          0.6,
        );
      },
    },
    // 6 · EXPLAIN — one side slows, the other stretches: the bend
    {
      bg: 'cool',
      draw(ctx, S) {
        const t = S.t,
          P = S.pal,
          pt = S.paint,
          a = 1.32 * S.seg(2.3, 6.3, 'ioCubic'),
          L = lerp(330, 470, S.seg(0.8, 7, 'ioSine')),
          x0 = 430,
          y0 = 890;
        /** Point on the bending root at u (0..1), offset toward the inside of the curve. */
        const arc = (u, off = 0) => {
          const ang = a * u,
            r = a > 0.01 ? L / a : 0,
            x = a > 0.01 ? x0 + r * Math.sin(ang) : x0 + L * u,
            y = a > 0.01 ? y0 + r * (1 - Math.cos(ang)) : y0;
          return [x - Math.sin(ang) * off, y + Math.cos(ang) * off];
        };
        pt.stroke(ctx, [[-90, y0], [200, y0], arc(0), arc(0.25), arc(0.5), arc(0.75), arc(1)], {
          color: '#e6d3a4',
          width: 124,
          seed: 2,
          progress: S.seg(0.2, 1.0, 'outCubic'),
          reserve: true,
        });
        const tip = arc(1);
        pt.dot(ctx, tip[0], tip[1], 22, { color: '#c98f3c', seed: 1, reserve: false, alpha: S.seg(1.0, 1.3) });
        for (let i = 0; i < 8; i++) {
          const p = arc(0.08 + i * 0.115, 34);
          pt.dot(ctx, p[0], p[1], 11 * S.seg(1.2 + i * 0.1, 1.5 + i * 0.1, 'outBack'), { color: GOLD, seed: i % 4, reserve: false });
        }
        for (let i = 0; i < 4; i++) {
          // + on the stretching side, − on the slowed side
          const u = 0.16 + i * 0.22,
            o = arc(u, -92),
            n = arc(u, 96);
          txt(ctx, S, '+', o[0], o[1], 92, S.seg(2.5 + i * 0.3, 2.8 + i * 0.3), P.coral, 0);
          txt(ctx, S, '–', n[0], n[1], 92, S.seg(2.7 + i * 0.3, 3.0 + i * 0.3), P.indigo, 0);
        }
        txt(ctx, S, 'stretches', 760, 730, 62, S.seg(3.3, 3.7), P.coral);
        txt(ctx, S, 'slows', 300, 1090, 62, S.seg(3.9, 4.3), P.indigo, 0.04);
        arrow(ctx, S, tip[0] + 16, tip[1] + 60, tip[0] + 22, tip[1] + 210, S.seg(6.3, 6.9, 'outCubic'), { color: P.coral, width: 18 });
        S.char(
          ctx,
          [
            [0, 'idle'],
            [2.3, 'point'],
            [6.5, 'cheer'],
          ],
          lerp(1300, 880, S.seg(0.6, 1.4, 'outBack')),
          1462,
          0.6,
          { flip: true },
        );
      },
    },
    // 7 · SURPRISE TURN — in space the grains never land
    {
      bg: 'night',
      transition: { type: 'iris', duration: 1.15, ease: 'ioQuart', y: 1040, feather: 70, ring: '#fdf9ee', ringWidth: 9 },
      setup(S) {
        const w = S.world({ gravity: [0, 0], collide: true, bounce: 1, friction: 0, damping: 1 }),
          r = S.rng('float');
        w.circle(0, 0, 112, true);
        for (let i = 0; i < 6; i++)
          w.add({ x: r.range(-60, 60), y: r.range(-60, 60), vx: r.range(-80, 80), vy: r.range(-80, 80), r: r.range(15, 21), data: { seed: i } });
        const stars = Array.from({ length: 80 }, () => [r.range(50, 1030), r.range(50, 1500), r.range(1.4, 4.2), r() * TAU]);
        return { w, stars };
      },
      draw(ctx, S, st) {
        const t = S.t,
          P = S.pal,
          pt = S.paint;
        S.still(ctx, 'earth', 1.45, c =>
          xf(c, { x: 540, y: 2440 }, () =>
            pt.fill(c, pts.circle(0, 0, 960, 60), {
              color: '#5c9fd4',
              tint: '#3f9189',
              seed: 9,
              density: 0.85,
              bleed: 0.004,
              wobble: 0.002,
              key: 'earth',
              grow: S.seg(0.2, 1.4, 'outCubic'),
              cy: -900,
              cx: 0,
            }),
          ),
        );
        ctx.fillStyle = P.white;
        for (const [x, y, r, ph] of st.stars) {
          ctx.globalAlpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.2 + ph));
          ctx.beginPath();
          ctx.arc(x, y, r, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        for (let i = 0; i < 4; i++)
          xf(ctx, { x: [180, 930, 760, 330][i], y: [560, 620, 1330, 1390][i], rot: t * 0.3 + i, scale: 0.5 + 0.35 * Math.sin(t * 1.7 + i * 2) }, () =>
            pt.fill(ctx, SPARK, { color: '#f6e7a8', key: 'spark', seed: 1, density: 0.6, reserve: true, bleed: 0.02, blooms: 0 }),
          );
        xf(
          ctx,
          { x: 520 + Math.sin(t * 0.5) * 18, y: 1060 + Math.cos(t * 0.4) * 14, rot: 0.5 + t * 0.2, scale: 2.3 * S.seg(0.9, 1.6, 'outBack') },
          () => {
            const g = (a, b) => S.seg(a, b, 'ioSine'); // roots wander: nothing tells them where down is
            pt.stroke(
              ctx,
              [
                [0, -34],
                [30, -72],
                [72, -62],
                [84, -22],
                [54, 2],
                [30, -14],
              ],
              { color: CREAM, width: 6, progress: g(1.8, 5.4), seed: 1 },
            );
            pt.stroke(
              ctx,
              [
                [4, -34],
                [-30, -82],
                [-82, -72],
                [-98, -30],
                [-70, -6],
              ],
              { color: CREAM, width: 5.5, progress: g(2.3, 5.9), seed: 2 },
            );
            pt.stroke(
              ctx,
              [
                [0, 30],
                [-22, 72],
                [8, 112],
                [52, 104],
                [64, 70],
                [40, 56],
              ],
              { color: '#8fbf5a', width: 5.5, progress: g(2.8, 6.4), seed: 3, taper: false },
            );
            seed(ctx, S);
          },
        );
        const ck = S.seg(2.2, 2.9, 'outBack');
        if (ck > 0) {
          pt.stroke(
            ctx,
            [
              [700, 800],
              [620, 930],
            ],
            { pencil: true, width: 2.4, alpha: ck },
          );
          xf(ctx, { x: 810, y: 710, scale: ck }, () => {
            pt.dot(ctx, 0, 0, 132, { color: '#d6e8d2', seed: 3, density: 0.45, reserve: true });
            pt.stroke(ctx, pts.circle(0, 0, 134, 20), { color: '#8fbf5a', width: 10, closed: true, taper: false, seed: 6 });
            st.w.each((x, y, i, d, r) => pt.dot(ctx, x, y, r, { color: i % 2 ? '#d9a441' : '#c98232', seed: d.seed, reserve: false, density: 0.9 }));
          });
        }
        txt(ctx, S, 'no "down"…', 800, 905, 60, S.seg(3.4, 3.8), P.white, 0.03);
        const rot = PI + 0.3 * Math.sin(t * 0.7),
          px = 230 + Math.sin(t * 0.45) * 22,
          py = 930 + Math.cos(t * 0.6) * 26,
          sc = 0.6 * S.seg(0.6, 1.3, 'outBack');
        if (sc > 0)
          S.char(
            ctx,
            [
              [0, 'wow'],
              [4.2, 'think'],
              [6.4, 'wow'],
            ],
            px - Math.sin(rot) * 96,
            py + Math.cos(rot) * 96,
            sc,
            { rot },
          );
      },
    },
    // 8 · REFRAME — so give them light to follow
    {
      bg: { mood: 'night', sky: ['#2a2a5e', '#40407e', '#5d5a9c'], blots: ['#262657', '#4f4a92', '#6c5aa0'], dark: true },
      draw(ctx, S) {
        const t = S.t,
          P = S.pal,
          pt = S.paint,
          k = S.seg(3.0, 5.4, 'ioCubic'),
          lamp = [540, 668];
        S.still(ctx, 'rig', 3.0, c => {
          // lamp, light and planter settle once the lamp is on
          const on = S.keys([
              [2.5, 0],
              [2.6, 0.6],
              [2.72, 0.15],
              [2.95, 1, 'outCubic'],
            ]),
            pk = S.seg(0.3, 1.1, 'outCubic');
          if (on > 0)
            pt.fill(
              c,
              [
                [452, 655],
                [628, 655],
                [880, 1242],
                [200, 1242],
              ],
              { color: '#f9e9a2', seed: 3, density: 0.84, bleed: 0.02, edge: 0.1, blooms: 2, grain: 0.12, alpha: on * 0.78, key: 'cone' },
            );
          pt.stroke(
            c,
            [
              [540, 430],
              [540, 566],
            ],
            { color: '#c9c2b0', width: 6, taper: false, progress: S.seg(0.2, 0.7) },
          );
          xf(c, { x: 540, y: 560, scale: S.seg(0.4, 1.0, 'outBack') }, () =>
            pt.fill(
              c,
              [
                [-92, 0],
                [92, 0],
                [132, 92],
                [-132, 92],
              ],
              { color: '#8d95a6', seed: 4, density: 0.85, key: 'hood' },
            ),
          );
          if (on > 0) pt.dot(c, lamp[0], lamp[1], 46, { color: '#f7e27c', seed: 1, alpha: on, density: 0.7 });
          pt.fill(
            c,
            [
              [250, 1240],
              [830, 1240],
              [792, 1404],
              [288, 1404],
            ],
            { color: '#c56a3c', tint: '#7b5b45', seed: 6, density: 0.88, grow: pk, key: 'planter' },
          );
          pt.stroke(
            c,
            [
              [262, 1240],
              [818, 1240],
            ],
            { color: '#5d4334', width: 24, taper: false, progress: pk, seed: 7 },
          );
        });
        for (let i = 0; i < 4; i++) {
          // wandering shoots straighten toward the lamp
          const x = 360 + i * 120,
            y = 1232,
            wander = Math.sin(t * 1.3 + i * 2.1) * 0.85 + (i - 1.5) * 0.3,
            target = Math.atan2(lamp[0] - x, y - lamp[1]),
            th = lerp(wander, target, k),
            Ln = lerp(90, 250, S.seg(0.9 + i * 0.1, 6.6, 'ioSine'));
          const p = f => [x + Math.sin(th * f) * Ln * f, y - Math.cos(th * f * 0.7) * Ln * f],
            tipP = p(1),
            dir = Math.atan2(tipP[1] - p(0.8)[1], tipP[0] - p(0.8)[0]);
          pt.stroke(ctx, [[x, y], p(0.35), p(0.7), tipP], {
            color: '#7fb354',
            width: 13,
            seed: 20 + i,
            taper: false,
            progress: S.seg(0.9 + i * 0.1, 1.6 + i * 0.1),
          });
          leafPair(ctx, S, tipP[0], tipP[1], dir, S.seg(1.5 + i * 0.1, 2.0 + i * 0.1, 'outBack'), { scale: 0.5, color: '#8fbf5a' });
        }
        const bob = Math.sin(t * 0.9) * 18;
        S.char(
          ctx,
          [
            [0, 'think'],
            [2.6, 'wow'],
            [3.6, 'point'],
            [5.9, 'cheer'],
          ],
          lerp(-200, 165, S.seg(0.5, 1.3, 'outBack')),
          1090 + bob,
          0.58,
        );
      },
    },
    // 9 · EMOTIONAL PAYOFF — every forest began with this choice
    {
      bg: 'warm',
      setup(S) {
        const r = S.rng('forest');
        return {
          trees: [150, 345, 560, 760, 940].map((x, i) => ({
            x: x + r.range(-14, 14),
            h: r.range(330, 480) * (i === 2 ? 1.22 : 1),
            w: r.range(24, 36),
            lean: r.range(-0.1, 0.1),
            at: 0.9 + [2, 1, 0, 1.5, 2.5][i] * 0.38,
            col: ['#93c05a', '#7fb873', '#b3c95c', '#74b39a', '#a2c452'][i],
            s: r.int(1, 99),
          })),
        };
      },
      draw(ctx, S, st) {
        const t = S.t,
          P = S.pal,
          pt = S.paint,
          G = 1262;
        {
          const tops = st.trees.map(tr => [tr.x + tr.lean * tr.h, G - tr.h]);
          const grove = c => {
            // sun, hills, earth, roots and trunks
            sun(c, S, 540, 820, 250, S.seg(0.2, 1.6, 'outCubic'));
            pt.fill(c, pts.hill(-40, 1120, 1170, 46, 1320, 7, 18), {
              color: '#b9b76a',
              seed: 5,
              density: 0.5,
              grow: S.seg(0.3, 1.4, 'outCubic'),
              key: 'far-hill',
            });
            soil(c, S, G, S.seg(0.2, 1.3, 'outCubic'));
            st.trees.forEach((tr, n) => {
              const tk = S.seg(tr.at, tr.at + 1.6, 'ioSine'),
                r = rngOf(tr.s);
              for (let j = 0; j < 3; j++) {
                const dx = (j - 1) * r.range(40, 70),
                  d = r.range(110, 210);
                pt.stroke(
                  c,
                  [
                    [tr.x, G + 6],
                    [tr.x + dx * 0.5, G + d * 0.4],
                    [tr.x + dx, G + d * 0.75],
                    [tr.x + dx * 1.15, G + d],
                  ],
                  { color: CREAM, width: 9, seed: tr.s + j, progress: tk, reserve: true },
                );
              }
              pt.stroke(c, [[tr.x, G + 14], [tr.x + tr.lean * tr.h * 0.3, G - tr.h * 0.5], tops[n]], {
                color: P.umber,
                width: tr.w,
                seed: tr.s,
                progress: tk,
                reserve: false,
              });
            });
          };
          /** Canopy blobs: `which` picks the two side blobs (they settle) or the crown (it keeps swaying). */
          const canopy = (c, which) =>
            st.trees.forEach((tr, n) => {
              const r = rngOf(tr.s + 500);
              for (let j = 0; j < 3; j++) {
                const ck = S.seg(tr.at + 1.25 + j * 0.2, tr.at + 2.2 + j * 0.2, 'outCubic'),
                  rad = Math.round(tr.h * r.range(0.2, 0.27)),
                  ox = (j - 1) * rad * 0.72,
                  oy = j === 1 ? -rad * 0.6 : rad * 0.05,
                  crown = j === 1;
                if (ck > 0 && crown === (which === 'crown'))
                  xf(c, { x: tops[n][0] + ox + (crown ? Math.sin(t * 1.1 + tr.s) * 5 : 0), y: tops[n][1] + oy }, () =>
                    pt.fill(c, R.blobPts(0, 0, rad, { seed: tr.s + j, wobble: 0.22, points: 11 }), {
                      color: crown ? tr.col : R.shade(tr.col, j ? -0.12 : 0.1),
                      tint: '#f3d35c',
                      seed: tr.s + j,
                      grow: ck,
                      density: 0.7,
                      bleed: 0.05,
                      reserve: crown,
                    }),
                  );
              }
            });
          if (t < 4.7) {
            S.still(ctx, 'grove', 3.5, grove);
            canopy(ctx, 'sides');
          } // two baked plates: trunks first, then the settled foliage
          else
            S.still(ctx, 'grove-full', 4.7, c => {
              grove(c);
              canopy(c, 'sides');
            });
          grass(ctx, S, G, S.seg(0.8, 1.8));
          canopy(ctx, 'crown');
          for (let i = 0; i < 3; i++) {
            // birds
            const bk = S.seg(4.2 + i * 0.4, 9, 'linear'),
              bx = lerp(-80, 700, bk) + i * 110,
              by = 610 + i * 46 - bk * 60,
              flap = Math.sin(t * 9 + i) * 10;
            if (bk > 0)
              pt.stroke(
                ctx,
                [
                  [bx - 20, by - 8 + flap],
                  [bx, by],
                  [bx + 20, by - 8 + flap],
                ],
                { color: P.ink, width: 4.5, taper: false, seed: i },
              );
          }
          S.char(
            ctx,
            [
              [0, 'idle'],
              [3.0, 'wow'],
              [5.4, 'cheer'],
            ],
            lerp(-200, 452, S.seg(0.7, 1.5, 'outBack')),
            G + 10,
            0.56,
          );
        }
      },
    },
    // 10 · CLOSER — it feels it
    {
      bg: 'soft',
      draw(ctx, S) {
        const t = S.t,
          P = S.pal,
          pt = S.paint,
          G = 1180;
        S.still(ctx, 'ground', 1.35, c => soil(c, S, G, S.seg(0.15, 1.3, 'outCubic')));
        sun(ctx, S, 840, 660, 118, S.seg(0.3, 1.4, 'outCubic'), 12);
        cloud(ctx, S, 230 + t * 5, 720, 0.7, 1);
        grass(ctx, S, G, S.seg(0.8, 1.8));
        pt.stroke(
          ctx,
          [
            [652, 1372],
            [668, 1420],
            [644, 1470],
            [656, 1524],
          ],
          { color: CREAM, width: 12, progress: S.seg(1.0, 2.6, 'ioSine'), seed: 2, reserve: true },
        );
        pt.stroke(
          ctx,
          [
            [640, 1312],
            [626, 1250],
            [644, 1180],
            [634, 1100],
            [642, 1030],
          ],
          { color: P.sap, width: 14, progress: S.seg(1.8, 4.2, 'ioSine'), seed: 3, reserve: true, taper: false },
        );
        xf(ctx, { x: 646, y: 1342, rot: 0.35, scale: 1.3 * S.seg(0.6, 1.1, 'outBack') }, () => seed(ctx, S));
        leafPair(ctx, S, 642, 1030, -PI / 2, S.seg(4.2, 5.0, 'outBack'), { scale: 1.05 });
        for (let i = 0; i < 6; i++) {
          // a few sparks of sun as it breaks the surface
          const at = 4.9 + i * 0.16,
            a = -PI / 2 + (i - 2.5) * 0.5,
            d = 120 + 60 * S.seg(at, at + 1.4, 'outCubic'),
            k = S.vis(at, at + 1.6, 0.3);
          if (k > 0)
            xf(ctx, { x: 642 + Math.cos(a) * d, y: 1000 + Math.sin(a) * d, rot: t + i, scale: 0.75 * k }, () =>
              pt.fill(ctx, SPARK, { color: '#f2c84b', key: 'spark-y', seed: 2, density: 0.8, bleed: 0.03, blooms: 0, reserve: true }),
            );
        }
        S.char(
          ctx,
          [
            [0, 'sleepy'],
            [3.4, 'idle'],
            [4.5, 'wow'],
            [6.0, 'wave'],
          ],
          lerp(-220, 350, S.seg(0.5, 1.3, 'outBack')),
          G + 8,
          0.85,
        );
      },
    },
  ];
  const rngOf = s => R.rng(s);

  Reel.video({
    titles: [
      'How does a seed know which way is *up?*',
      'No eyes. No light. *No map.*',
      'Plant it *any way* you like.',
      'In the root tip: tiny *falling grains.*',
      'They settle. That is the *signal.*',
      'One side stretches, so the root *bends down.*',
      'In *space,* seedlings lose their way.',
      'No gravity? Give them *light* to follow.',
      'Every forest began with one *choice* in the dark.',
      { text: 'A seed can’t see up.\nIt *feels* it.', size: 124 },
    ],
    scenes,
    // Narration script with word timings. Until a recorded voice is dropped in
    // (//@narration voice.mp3) these estimates drive the kinetic captions and
    // pre-duck the mix, so the real take sits in the same pocket.
    captions: Reel.cues([
      [0.6, 3.4, 'A seed is buried in total darkness.'],
      [3.9, 7.3, 'So how does it know which way is up?'],
      [8.9, 11.5, 'It has no eyes. No light. No map.'],
      [12.0, 15.3, 'And yet it almost never gets it wrong.'],
      [16.8, 19.6, 'Plant a seed sideways, or even upside down.'],
      [20.1, 23.4, 'The root still turns down. The shoot still climbs up.'],
      [24.8, 27.8, 'The secret hides in the very tip of the root.'],
      [28.3, 31.5, 'Special cells hold tiny grains that sink like stones.'],
      [32.8, 35.6, 'Gravity pulls each grain to the floor of its cell.'],
      [36.0, 39.3, 'That is the signal. Now the root knows where down is.'],
      [40.8, 43.5, 'A growth hormone gathers on the lower side.'],
      [44.0, 47.3, 'One side slows, the other stretches, and the root bends down.'],
      [48.9, 51.4, 'But carry a seed into space, and something strange happens.'],
      [51.9, 55.3, 'With no gravity, the grains just float. The roots get lost.'],
      [56.8, 59.5, 'So astronauts give their plants a different guide.'],
      [60.0, 63.2, 'Light. And the seedlings follow it home.'],
      [64.8, 67.7, 'Every tree in every forest began the same way,'],
      [68.2, 71.4, 'with one small choice, made alone in the dark.'],
      [72.7, 75.2, 'A seed never sees which way is up.'],
      [75.9, 77.6, 'It feels it.'],
    ]),
    // Sound-effect timeline: { t (seconds), fx, pitch, gain, pan }. Lands on the exact frame.
    sfx: [
      { t: 0.25, fx: 'brushDab', gain: 0.7 },
      { t: 1.82, fx: 'plop', pitch: 0.8 },
      { t: 2.5, fx: 'heartbeat', gain: 0.55 },
      { t: 3.42, fx: 'pop', pitch: 1.1, pan: -0.2, gain: 0.5 },
      { t: 3.97, fx: 'pop', pitch: 1.25, gain: 0.5 },
      { t: 4.52, fx: 'pop', pitch: 1.4, pan: 0.2, gain: 0.5 },
      { t: 6.3, fx: 'chime', pitch: 1.0, gain: 0.6 },
      { t: 9.2, fx: 'pop', pan: -0.5 },
      { t: 9.6, fx: 'click', pan: -0.5 },
      { t: 10.0, fx: 'pop', pitch: 1.12 },
      { t: 10.4, fx: 'click' },
      { t: 10.8, fx: 'pop', pitch: 1.25, pan: 0.5 },
      { t: 11.2, fx: 'click', pan: 0.5 },
      ...Array.from({ length: 8 }, (_, i) => ({ t: 11.92 + i * 0.22, fx: 'click', pitch: 1 + i * 0.09, gain: 0.5, pan: Math.sin(i * 0.8) * 0.6 })),
      { t: 13.7, fx: 'boing', pitch: 1.1, gain: 0.5 },
      { t: 17.0, fx: 'plop', pan: -0.5 },
      { t: 17.35, fx: 'plop', pitch: 1.1 },
      { t: 17.7, fx: 'plop', pitch: 1.2, pan: 0.4 },
      { t: 18.9, fx: 'whoosh', pitch: 0.7, gain: 0.35 },
      { t: 22.2, fx: 'pop', pitch: 1.3, pan: -0.5, gain: 0.6 },
      { t: 22.45, fx: 'pop', pitch: 1.45, gain: 0.6 },
      { t: 22.7, fx: 'pop', pitch: 1.6, pan: 0.4, gain: 0.6 },
      { t: 22.8, fx: 'sparkle', gain: 0.5 },
      { t: 24.55, fx: 'pop', pitch: 0.8 },
      { t: 25.6, fx: 'plop', pitch: 1.3, gain: 0.6 },
      { t: 25.78, fx: 'plop', pitch: 1.1, gain: 0.6 },
      { t: 25.95, fx: 'plop', pitch: 1.45, gain: 0.6 },
      { t: 28.45, fx: 'whoosh', pitch: 0.85, gain: 0.5 },
      { t: 29.5, fx: 'thud', gain: 0.5 },
      { t: 33.75, fx: 'click', pitch: 0.9 },
      { t: 33.95, fx: 'click', pitch: 1.0 },
      { t: 34.15, fx: 'click', pitch: 1.1 },
      { t: 34.72, fx: 'chime', pitch: 1.5, gain: 0.5 },
      { t: 35.4, fx: 'sparkle', gain: 0.45, pan: -0.3 },
      { t: 37.55, fx: 'downriser', gain: 0.45 },
      { t: 38.2, fx: 'thud', gain: 0.7 },
      { t: 42.3, fx: 'whoosh', pitch: 0.6, gain: 0.4 },
      { t: 42.5, fx: 'pop', pitch: 1.0, gain: 0.45 },
      { t: 42.8, fx: 'pop', pitch: 1.12, gain: 0.45 },
      { t: 43.1, fx: 'pop', pitch: 1.26, gain: 0.45 },
      { t: 43.4, fx: 'pop', pitch: 1.4, gain: 0.45 },
      { t: 46.35, fx: 'chime', pitch: 0.75, gain: 0.55 },
      { t: 46.9, fx: 'riser', gain: 0.6 },
      { t: 48.02, fx: 'thud', pitch: 0.7, gain: 0.9 },
      { t: 48.05, fx: 'rumble', gain: 0.5 },
      { t: 49.3, fx: 'sparkle', gain: 0.4, pan: 0.4 },
      { t: 51.4, fx: 'boing', pitch: 0.7, gain: 0.35, pan: -0.5 },
      { t: 53.3, fx: 'waterDrip', pitch: 0.8, gain: 0.5, pan: 0.5 },
      { t: 56.3, fx: 'click', pitch: 0.7 },
      { t: 58.5, fx: 'zap', gain: 0.4 },
      { t: 58.95, fx: 'chime', pitch: 1.25, gain: 0.6 },
      { t: 59.6, fx: 'sparkle', gain: 0.5 },
      { t: 61.9, fx: 'pop', pitch: 1.3, gain: 0.5 },
      { t: 64.3, fx: 'brushDab', gain: 0.7 },
      { t: 65.0, fx: 'whoosh', pitch: 0.55, gain: 0.35 },
      { t: 66.2, fx: 'brushDab', pitch: 1.1, pan: 0.1 },
      { t: 66.55, fx: 'brushDab', pitch: 0.9, pan: -0.4 },
      { t: 66.95, fx: 'brushDab', pitch: 1.2, pan: 0.45 },
      { t: 67.3, fx: 'brushDab', pitch: 1.0, pan: -0.6 },
      { t: 67.7, fx: 'brushDab', pitch: 1.3, pan: 0.6 },
      { t: 69.4, fx: 'sparkle', gain: 0.5 },
      { t: 72.25, fx: 'waterDrip', gain: 0.6 },
      { t: 73.8, fx: 'whoosh', pitch: 0.6, gain: 0.3 },
      { t: 76.2, fx: 'pop', pitch: 1.2, gain: 0.6 },
      { t: 76.9, fx: 'sparkle', gain: 0.55 },
      { t: 78.0, fx: 'chime', pitch: 0.75, gain: 0.7 },
    ],
    // Music override on top of //@music: the turn goes tense, the ending settles.
    music: {
      scenes: { 6: { mood: 'tense' }, 7: { mood: 'dreamy' }, 9: { mood: 'calm' } },
      stingers: { 0: 'rise', 6: 'hit', 8: 'bloom', 9: 'resolve' },
    },
  });
})();
