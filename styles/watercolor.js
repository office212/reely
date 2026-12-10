/*!
 * styles/watercolor.js — flagship style: pigment on cold-press paper
 * ─────────────────────────────────────────────────────────────────────────────
 * How the paint is built
 *   wash     18 translucent layers of the same polygon, each with its edge
 *            displaced a little differently (more where the paper is "wet"),
 *            so density builds in the middle and the rim bleeds.
 *   pooling  a darker, broken rim line where the wash dried.
 *   blooms   wet-in-wet patches: pigment lifted out or a second pigment fed in.
 *   grain    pigment knocked out on the peaks of the paper tooth (granulation).
 *   paper    every wash is MULTIPLIED onto textured paper, so layers darken
 *            and mix subtractively like real transparent pigment; a final
 *            tooth pass and a masking-tape border sit over the whole frame.
 * Washes are cached sprites; strokes, limbs and faces are drawn live.
 * Character: Pip, a paint drop with a sprout. 7 poses.
 */
(function (R) {
  'use strict';
  const {
    W,
    H,
    PI,
    TAU,
    clamp,
    lerp,
    prog,
    smooth,
    ease,
    rng,
    seedOf,
    noise,
    sprite,
    makeCanvas,
    grad,
    rgba,
    mix,
    shade,
    pts,
    trace,
    smoothPath,
    spline,
    bbox,
    ptsKey,
    shapes,
  } = R;

  const PAL = {
    paper: '#fbf7ee',
    white: '#fdf9ee',
    ink: '#2b3050',
    sepia: '#5a4535',
    graphite: '#5b5860',
    indigo: '#3d4f8f',
    cerulean: '#5c9fd4',
    teal: '#3f9189',
    sap: '#6d9f4b',
    olive: '#a3ad58',
    lemon: '#f3d35c',
    ochre: '#dba33f',
    sienna: '#c56a3c',
    coral: '#e2654a',
    rose: '#dc7b9c',
    violet: '#8669ab',
    umber: '#7b5b45',
    payne: '#4b5567',
    accent: '#d2502f',
  };
  PAL.list = [PAL.cerulean, PAL.coral, PAL.sap, PAL.ochre, PAL.violet, PAL.teal, PAL.rose];
  // Background moods shared by every style: day | warm | cool | night | soft | vivid
  // prettier-ignore
  const MOODS = {
    day: { sky: ['#8fc6ee', '#cbe7f3', '#f7ecd0'], blots: ['#79b8e8', '#a9d8ea', '#f3dc9c'] },
    warm: { sky: ['#f9dcae', '#f5c59d', '#eeb096'], blots: ['#f3ae6f', '#ee9680', '#f6d89c'] },
    cool: { sky: ['#bfe1dd', '#a6cfdb', '#cde6d6'], blots: ['#7cbdbe', '#8bb1d8', '#b3dabd'] },
    night: { sky: ['#1d2550', '#2e3b78', '#4c5494'], blots: ['#1a2148', '#454b93', '#66579a'], dark: true },
    soft: { sky: ['#f4dde5', '#ecdff0', '#e2ecf4'], blots: ['#eab6c7', '#cbb7e3', '#b6d5ea'] },
    vivid: { sky: ['#ffd47e', '#ff9f7b', '#e7709a'], blots: ['#ffb24a', '#ee6d6d', '#c85c9f'] },
  };
  if (R.palette) {
    // //@palette — the video's colours as the paint box: its six slots as the pans (thinned a little, as pigment is in
    // water), washes of the palette's ground per mood with three blots around its hue; the paper, the granulation, the
    // blooms and the pencil stay watercolor's own
    const p = R.palette,
      mx = (a, b, k) => R.hex(R.mix(a, b, k)),
      c = p.colors;
    Object.assign(PAL, { paper: mx(p.paper, '#fbf7ee', 0.5), white: mx(p.white, '#fdf9ee', 0.5), ink: p.ink, accent: p.accent, sepia: mx(p.ink, c[0], 0.3), graphite: mx(p.ink, '#8a8a90', 0.45), payne: mx(p.ink, c[4], 0.3), umber: mx(p.ink, c[5], 0.4),
      cerulean: c[1], coral: c[0], sap: c[3], ochre: c[2], violet: c[4], teal: mx(c[3], c[1], 0.5), rose: c[5], indigo: mx(c[4], p.ink, 0.25), olive: mx(c[3], c[2], 0.5), lemon: mx(c[2], p.white, 0.3), sienna: mx(c[0], p.ink, 0.25) });
    PAL.list = [c[1], c[0], c[3], c[2], c[4], PAL.teal, c[5]];
    for (const k in MOODS) {
      const dark = R.lum(p.moods[k][0]) < 0.5,
        [a, b] = p.moods[k],
        h = p.hues[k];
      MOODS[k] = dark ? { sky: [b, a, mx(a, p.glow[k], 0.18)], blots: [mx(b, '#000000', 0.15), mx(a, p.glow[k], 0.22), mx(a, R.lift(c[5]), 0.18)], dark } : { sky: [a, mx(a, b, 0.6), mx(b, PAL.paper, 0.4)], blots: [mx(a, h, 0.3), mx(a, c[(c.indexOf(h) + 1) % 6], 0.2), mx(b, c[2], 0.22)] };
    }
  }
  const cur = { dark: false, mood: MOODS.day }; // set by background() for the scene being drawn

  // ── paper ────────────────────────────────────────────────────────────────
  const q5 = f => f * f * f * (f * (f * 6 - 15) + 10);
  /** Value noise that wraps every `p` cells — tiles seamlessly. */
  function tnoise(x, y, p, s) {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      u = q5(x - xi),
      v = q5(y - yi),
      w = i => ((i % p) + p) % p,
      h = (a, b) => noise.hash(w(a), w(b), 0, s);
    return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
  }
  function tile(key, fn) {
    return sprite(key, 256, 256, c => {
      const img = c.createImageData(256, 256),
        d = img.data,
        r = rng(seedOf(key));
      for (let y = 0; y < 256; y++)
        for (let x = 0; x < 256; x++) fn(d, (y * 256 + x) * 4, 0.5 * tnoise(x / 4, y / 4, 64, 1) + 0.3 * tnoise(x / 2, y / 2, 128, 2) + 0.2 * r());
      c.putImageData(img, 0, 0);
    });
  }
  /** Cold-press tooth, multiplied over the finished frame. */
  const toothTile = () =>
    tile('wc:tooth', (d, i, n) => {
      const v = 255 - 21 * Math.pow(clamp((n - 0.3) / 0.5), 1.6);
      d[i] = v;
      d[i + 1] = v * 0.996;
      d[i + 2] = v * 0.984;
      d[i + 3] = 255;
    });
  /** Granulation mask: where the paper peaks, pigment drops out. */
  const grainTile = () =>
    tile('wc:grain', (d, i, n) => {
      d[i + 3] = 255 * clamp((n - 0.5) * 3.4);
    });

  function paper() {
    return sprite('wc:paper', W, H, c => {
      c.fillStyle = PAL.paper;
      c.fillRect(0, 0, W, H);
      const fw = 108,
        fh = 192,
        sm = makeCanvas(fw, fh),
        sc = sm.getContext('2d'),
        img = sc.createImageData(fw, fh),
        d = img.data;
      for (let y = 0; y < fh; y++)
        for (let x = 0; x < fw; x++) {
          // slow tonal mottling: warm and cool patches
          const n = noise.fbm2(x * 0.035, y * 0.035, { octaves: 4, seed: 12 }),
            i = (y * fw + x) * 4,
            warm = n > 0.5;
          d[i] = warm ? 216 : 172;
          d[i + 1] = warm ? 190 : 182;
          d[i + 2] = warm ? 138 : 204;
          d[i + 3] = Math.abs(n - 0.5) * 2 * 30;
        }
      sc.putImageData(img, 0, 0);
      c.imageSmoothingQuality = 'high';
      c.drawImage(sm, 0, 0, W, H);
      const r = rng(31);
      c.lineCap = 'round';
      for (let i = 0; i < 520; i++) {
        // cotton fibres
        const x = r() * W,
          y = r() * H,
          a = r() * TAU,
          l = r.range(10, 46),
          bend = r.range(-0.6, 0.6);
        c.strokeStyle = r() < 0.6 ? `rgba(118,98,70,${r.range(0.03, 0.075).toFixed(3)})` : `rgba(255,255,255,${r.range(0.2, 0.45).toFixed(3)})`;
        c.lineWidth = r.range(0.7, 1.7);
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + Math.cos(a + bend) * l * 0.5, y + Math.sin(a + bend) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
        c.stroke();
      }
      c.globalCompositeOperation = 'multiply'; // sheet darkens and warms toward its edges
      c.fillStyle = grad.radial(c, W / 2, H / 2, H * 0.3, H * 0.62, ['#ffffff', '#f4ecdb']);
      c.fillRect(0, 0, W, H);
    });
  }
  /** The tooth as one full-frame layer: a plain multiply blit per frame. */
  const toothLayer = () =>
    sprite('wc:tooth:full', W, H, c => {
      c.fillStyle = c.createPattern(toothTile(), 'repeat');
      c.fillRect(0, 0, W, H);
    });
  /** Masking-tape border: bare paper with a slightly ragged inner edge, kept as four thin strips. */
  const TAPE = 38,
    STRIP = 58;
  function frameStrips() {
    let full = null;
    const build = () => {
      if (full) return full;
      full = makeCanvas(W, H);
      const c = full.getContext('2d'),
        m = TAPE,
        edge = [],
        r = rng(5),
        step = 22;
      const side = (x0, y0, x1, y1) => {
        const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / step);
        for (let i = 0; i < n; i++) {
          const u = i / n,
            seep = r() < 0.06 ? r.range(3, 9) : 0,
            j = (noise.n1(edge.length * 0.31, 3) - 0.5) * 3.4 - seep,
            nx = y1 === y0 ? 0 : x0 < W / 2 ? 1 : -1,
            ny = x1 === x0 ? 0 : y0 < H / 2 ? 1 : -1;
          edge.push([lerp(x0, x1, u) + nx * j, lerp(y0, y1, u) + ny * j]);
        }
      };
      side(m, m, W - m, m);
      side(W - m, m, W - m, H - m);
      side(W - m, H - m, m, H - m);
      side(m, H - m, m, m);
      c.drawImage(paper(), 0, 0);
      c.globalCompositeOperation = 'multiply';
      c.drawImage(toothLayer(), 0, 0); // the bare border has tooth too
      c.globalCompositeOperation = 'destination-out';
      c.beginPath();
      smoothPath(c, edge, true, 0.35);
      c.fill();
      c.globalCompositeOperation = 'source-over';
      c.strokeStyle = 'rgba(70,78,112,.2)';
      c.lineWidth = 2.2; // pigment pooled against the tape
      c.beginPath();
      smoothPath(c, edge, true, 0.35);
      c.stroke();
      c.strokeStyle = 'rgba(70,78,112,.08)';
      c.lineWidth = 7;
      c.stroke();
      return full;
    };
    return [
      ['t', 0, 0, W, STRIP],
      ['b', 0, H - STRIP, W, STRIP],
      ['l', 0, STRIP, STRIP, H - 2 * STRIP],
      ['r', W - STRIP, STRIP, STRIP, H - 2 * STRIP],
    ].map(([k, x, y, w, h]) => ({ x, y, w, h, img: sprite('wc:frame:' + k, w, h, c => c.drawImage(build(), -x, -y)) }));
  }

  // ── wash construction ────────────────────────────────────────────────────
  const centroid = P => {
    let x = 0,
      y = 0;
    for (const p of P) {
      x += p[0];
      y += p[1];
    }
    return [x / P.length, y / P.length];
  };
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
  /**
   * A short polyline with real corners (a hexagon, a tick, a cross: a few points joined by straight lines) → the same
   * line with points every `step` px along its sides, so the spline the brush follows keeps the sides straight and only
   * softens the corners (through six points alone a hexagon came out a lumpy round loop). Anything else as it is.
   */
  function cornered(P, closed, step) {
    if (P.length < 3 || P.length > 16) return P;
    const n = P.length,
      turn = i => {
        const a = P[(i - 1 + n) % n],
          b = P[i],
          c = P[(i + 1) % n],
          u = Math.atan2(b[1] - a[1], b[0] - a[0]),
          v = Math.atan2(c[1] - b[1], c[0] - b[0]);
        let d = Math.abs(v - u);
        if (d > Math.PI) d = 2 * Math.PI - d;
        return d;
      };
    let sharp = false;
    for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) if (turn(i) > 0.6) sharp = true;
    if (!sharp) return P;
    const out = [];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = P[i],
        b = P[(i + 1) % n],
        m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
      for (let j = 0; j < m; j++) out.push([lerp(a[0], b[0], j / m), lerp(a[1], b[1], j / m)]);
    }
    if (!closed) out.push(P[n - 1]);
    return out;
  }
  /** Low-frequency hand wobble of an outline. */
  function wobblePoly(P, amp, seed) {
    const n = P.length,
      c = centroid(P);
    return P.map((p, i) => {
      const a = (i / n) * TAU,
        k = (noise.n2(Math.cos(a) * 1.6 + 5, Math.sin(a) * 1.6 + 5, seed) - 0.5) * 2 * amp,
        dx = p[0] - c[0],
        dy = p[1] - c[1],
        d = Math.hypot(dx, dy) || 1;
      return [p[0] + (dx / d) * k, p[1] + (dy / d) * k];
    });
  }
  /** One translucent layer: every vertex and midpoint drifts; "wet" stretches of the edge drift further. */
  function bleedPoly(P, amp, r, seed) {
    const n = P.length,
      out = [];
    for (let i = 0; i < n; i++) {
      const a = P[i],
        b = P[(i + 1) % n],
        wet = 0.25 + 1.6 * Math.pow(noise.n1((i / n) * 6, seed), 2);
      out.push(
        [a[0] + r.gauss() * amp * wet * 0.6, a[1] + r.gauss() * amp * wet * 0.6],
        [(a[0] + b[0]) / 2 + r.gauss() * amp * wet, (a[1] + b[1]) / 2 + r.gauss() * amp * wet],
      );
    }
    return out;
  }
  function paintWash(c, P0, color, o, box, size) {
    const seed = o.seed | 0,
      r = rng(seedOf('wash', seed)),
      base = wobblePoly(densify(P0, Math.max(9, size * 0.05)), size * (o.wobble == null ? 0.012 : o.wobble), seed);
    const N = o.layers || 18,
      A = o.density == null ? 0.8 : o.density,
      a = 1 - Math.pow(1 - A, 1 / N),
      amp = size * (o.bleed == null ? 0.028 : o.bleed),
      [x, y, w, h] = box;
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = color;
    for (let i = 0; i < N; i++) {
      c.globalAlpha = a;
      trace(c, bleedPoly(base, amp * (0.3 + (1.4 * i) / N), r, seed + 3), true);
      c.fill();
    }
    c.globalAlpha = 1;
    for (let i = 0, nb = o.blooms == null ? 4 : o.blooms; i < nb; i++) {
      // wet-in-wet: lift pigment out, or feed another in
      const bx = x + r() * w,
        by = y + r() * h,
        br = size * r.range(0.2, 0.5);
      if (r() < 0.45) {
        c.globalCompositeOperation = 'destination-out';
        c.fillStyle = grad.radial(c, bx, by, 0, br, [`rgba(0,0,0,${r.range(0.14, 0.34).toFixed(3)})`, 'rgba(0,0,0,0)']);
      } else {
        const tint = o.tint && r() < 0.65 ? o.tint : shade(color, -r.range(0.1, 0.24));
        c.globalCompositeOperation = 'source-atop';
        c.fillStyle = grad.radial(c, bx, by, 0, br, [rgba(tint, r.range(0.3, 0.6)), rgba(tint, 0)]);
      }
      c.fillRect(x, y, w, h);
    }
    c.globalCompositeOperation = 'source-atop'; // pigment settles down the sheet
    c.fillStyle = grad.linear(c, 0, y, 0, y + h, [rgba(shade(color, 0.3), 0.18), rgba(color, 0), rgba(shade(color, -0.25), 0.2)]);
    c.fillRect(x, y, w, h);
    const eA = o.edge == null ? 0.5 : o.edge;
    if (eA > 0) {
      // pooled rim, broken along its length
      const n = base.length,
        segs = Math.max(12, Math.round(n / 5));
      c.lineJoin = c.lineCap = 'round';
      c.strokeStyle = shade(color, -0.3);
      for (let pass = 0; pass < 2; pass++)
        for (let s = 0; s < segs; s++) {
          const i0 = Math.floor((s / segs) * n),
            i1 = Math.floor(((s + 1) / segs) * n);
          c.globalAlpha = eA * (pass ? 0.75 : 0.3) * (0.15 + 0.85 * noise.n1(s * 0.55, seed + 11));
          c.lineWidth = Math.max(1.2, size * (pass ? 0.008 : 0.028)) * (0.7 + 0.6 * noise.n1(s * 0.9, seed + 17));
          c.beginPath();
          for (let i = i0; i <= i1; i++) {
            const p = base[i % n];
            if (i === i0) c.moveTo(p[0], p[1]);
            else c.lineTo(p[0], p[1]);
          }
          c.stroke();
        }
    }
    const g = o.grain == null ? 0.3 : o.grain;
    if (g > 0) {
      // granulation
      c.save();
      c.globalCompositeOperation = 'destination-out';
      c.globalAlpha = g;
      c.translate(x + r() * 200, y + r() * 200);
      c.rotate(r() * TAU);
      const sc = r.range(0.85, 1.3);
      c.scale(sc, sc);
      c.fillStyle = c.createPattern(grainTile(), 'repeat');
      c.fillRect(-4000, -4000, 8000, 8000);
      c.restore();
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }
  function washSprite(P, color, o) {
    const [bx, by, bw, bh] = bbox(P),
      size = Math.sqrt(bw * bh) || 1,
      m = Math.max(14, size * (o.bleed == null ? 0.028 : o.bleed) * 4),
      res = o.res || clamp(760 / Math.max(bw, bh), 0.4, 1);
    const key = o.key || `wc:w:${ptsKey(P)}:${color}:${o.seed | 0}:${o.bleed}:${o.density}:${o.grain}:${o.edge}:${o.tint}:${o.blooms}`;
    const img = sprite(key, (bw + 2 * m) * res, (bh + 2 * m) * res, c => {
      c.scale(res, res);
      c.translate(m - bx, m - by);
      paintWash(c, P, color, o, [bx - m, by - m, bw + 2 * m, bh + 2 * m], size);
    });
    return { img, key, x: bx - m, y: by - m, w: bw + 2 * m, h: bh + 2 * m };
  }
  /** Wash over reserved white, flattened into one sprite: unpainted paper under clean pigment. */
  const reservedOf = s =>
    sprite(s.key + ':rv', s.img.width, s.img.height, (c, w, h) => {
      c.drawImage(s.img, 0, 0);
      c.drawImage(s.img, 0, 0);
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = PAL.white;
      c.fillRect(0, 0, w, h);
      c.globalCompositeOperation = 'multiply';
      c.drawImage(s.img, 0, 0);
    });

  /**
   * paint.fill — a wash. P is a closed point list in the current transform.
   *   color, alpha, seed      pigment
   *   grow 0..1               the wash blooms outward from (cx, cy)
   *   bleed, density, grain, edge, blooms, tint, wobble   character of the paint
   *   reserve                 leave white paper under it (automatic on dark grounds)
   *   live                    cheap per-frame version for outlines that change every frame
   *   key                     explicit cache key
   */
  function fill(ctx, P, o = {}) {
    const color = o.color || PAL.indigo,
      ga = ctx.globalAlpha,
      a = ga * (o.alpha == null ? 1 : clamp(o.alpha)),
      grow = o.grow == null ? 1 : clamp(o.grow);
    if (a <= 0.003 || grow <= 0 || P.length < 3) return;
    const rv = o.reserve == null ? cur.dark : o.reserve;
    ctx.save();
    if (o.live) {
      const seed = o.seed | 0,
        r = rng(seedOf('live', seed)),
        b = bbox(P),
        size = Math.sqrt(b[2] * b[3]) || 1,
        D = densify(P, Math.max(9, size * 0.07));
      if (rv) {
        ctx.globalAlpha = a * 0.92;
        ctx.fillStyle = PAL.white;
        trace(ctx, D, true);
        ctx.fill();
      }
      ctx.globalCompositeOperation = o.blend || 'multiply';
      ctx.fillStyle = color;
      for (let i = 0; i < 4; i++) {
        ctx.globalAlpha = a * 0.3;
        trace(ctx, bleedPoly(D, size * 0.018 * (0.5 + i * 0.5), r, seed + 3), true);
        ctx.fill();
      }
      ctx.globalAlpha = a * 0.32;
      ctx.strokeStyle = shade(color, -0.3);
      ctx.lineWidth = Math.max(1.5, size * 0.012);
      ctx.lineJoin = 'round';
      trace(ctx, D, true);
      ctx.stroke();
      ctx.restore();
      return;
    }
    const s = washSprite(P, color, o),
      img = rv ? reservedOf(s) : s.img;
    ctx.globalCompositeOperation = rv ? 'source-over' : o.blend || 'multiply';
    if (grow >= 1) {
      ctx.globalAlpha = a;
      ctx.drawImage(img, s.x, s.y, s.w, s.h);
      ctx.restore();
      return;
    }
    // Bloom: three concentric wobbly rings, each drawn once, fainter toward the wet front.
    const cx = o.cx == null ? s.x + s.w / 2 : o.cx,
      cy = o.cy == null ? s.y + s.h / 2 : o.cy;
    const Rm = Math.hypot(Math.max(cx - s.x, s.x + s.w - cx), Math.max(cy - s.y, s.y + s.h - cy)) * 1.3 * ease.outCubic(grow);
    const ring = k => R.blobPts(cx, cy, Rm * k, { seed: (o.seed | 0) + 5, wobble: 0.2, points: 14 });
    [
      [0.84, 0, 1],
      [0.92, 0.84, 0.62],
      [1, 0.92, 0.3],
    ].forEach(([k1, k0, al]) => {
      ctx.save();
      ctx.beginPath();
      smoothPath(ctx, ring(k1), true);
      if (k0) smoothPath(ctx, ring(k0), true);
      ctx.clip('evenodd');
      ctx.globalAlpha = a * al;
      ctx.drawImage(img, s.x, s.y, s.w, s.h);
      ctx.restore();
    });
    ctx.restore();
  }

  /**
   * paint.stroke — a loaded-brush line through P, drawn live so it can grow.
   *   color, width, alpha, seed, closed
   *   progress 0..1           how much of the stroke has been pulled
   *   taper:false             constant width;  pencil:true  graphite line
   */
  function stroke(ctx, P, o = {}) {
    const k = o.progress == null ? 1 : clamp(o.progress);
    if (k <= 0 || P.length < 2) return;
    const width = o.width || 14,
      color = o.color || PAL.ink,
      seed = o.seed | 0,
      dense = spline.sample(cornered(P, !!o.closed, Math.max(6, width * 0.9)), !!o.closed, 7),
      part = k < 1 ? spline.trim(dense, 0, k) : dense,
      n = part.length,
      L = dense.length;
    if (n < 2) return;
    const ga = ctx.globalAlpha * (o.alpha == null ? 1 : clamp(o.alpha)),
      rv = o.reserve == null ? cur.dark : o.reserve;
    ctx.save();
    if (o.pencil) {
      ctx.globalCompositeOperation = cur.dark ? 'source-over' : 'multiply';
      ctx.strokeStyle = cur.dark ? rgba(PAL.white, 0.5) : rgba(PAL.graphite, 0.5);
      ctx.lineCap = ctx.lineJoin = 'round';
      for (let pass = 0; pass < 2; pass++) {
        ctx.globalAlpha = ga * (pass ? 0.5 : 1);
        ctx.lineWidth = width * (pass ? 0.6 : 1);
        ctx.beginPath();
        part.forEach((p, i) => {
          const j = (noise.n1(i * 0.21 + pass * 9, seed) - 0.5) * 2.4 * (pass + 1);
          if (i) ctx.lineTo(p[0] + j, p[1] - j);
          else ctx.moveTo(p[0] + j, p[1] - j);
        });
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    const ribbon = (wMul, off, col) => {
      const left = [],
        right = [];
      for (let i = 0; i < n; i++) {
        const p = part[i],
          q = part[Math.min(n - 1, i + 1)],
          pr = part[Math.max(0, i - 1)];
        let nx = -(q[1] - pr[1]),
          ny = q[0] - pr[0];
        const d = Math.hypot(nx, ny) || 1,
          u = i / (L - 1);
        nx /= d;
        ny /= d;
        const taper = o.taper === false ? 1 : Math.min(0.35 + 0.65 * smooth(prog(u, 0, 0.1)), 1 - 0.7 * smooth(prog(u, 0.8, 1)));
        const head = k < 1 ? lerp(0.6, 1, prog(n - 1 - i, 0, 7)) : 1; // the wet tip is narrower while the stroke is moving
        const w = width * 0.5 * wMul * taper * head * (0.82 + 0.36 * noise.n1(u * 9 + off * 3, seed)),
          ox = off ? (noise.n1(u * 6, seed + off * 13) - 0.5) * width * 0.3 : 0;
        left.push([p[0] + nx * (w + ox), p[1] + ny * (w + ox)]);
        right.push([p[0] - nx * (w - ox), p[1] - ny * (w - ox)]);
      }
      ctx.beginPath();
      left.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    };
    if (rv) {
      ctx.globalAlpha = ga * 0.94;
      ribbon(1.04, 0, PAL.white);
    }
    ctx.globalCompositeOperation = o.blend || 'multiply';
    ctx.globalAlpha = ga * 0.62;
    ribbon(1, 0, color);
    ctx.globalAlpha = ga * 0.42;
    ribbon(0.62, 1, color);
    ctx.globalAlpha = ga * 0.3;
    ribbon(0.3, 2, shade(color, -0.2));
    if (k < 1) {
      const h = part[n - 1];
      ctx.globalAlpha = ga * 0.45;
      ctx.fillStyle = color;
      shapes.circle(ctx, h[0], h[1], width * 0.3);
      ctx.fill();
    } // bead of wet paint at the tip
    ctx.restore();
  }

  const blobCache = new Map();
  /** paint.dot — a dab of pigment. Tiny dots are drawn directly, bigger ones are washes. */
  function dot(ctx, x, y, r, o = {}) {
    if (r <= 0) return;
    const color = o.color || PAL.indigo,
      seed = o.seed | 0;
    ctx.save();
    ctx.translate(x, y);
    if (r < 9) {
      const a = ctx.globalAlpha * (o.alpha == null ? 1 : o.alpha),
        rv = o.reserve == null ? cur.dark : o.reserve;
      if (rv) {
        ctx.globalAlpha = a;
        ctx.fillStyle = PAL.white;
        shapes.circle(ctx, 0, 0, r);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = a * 0.8;
      ctx.fillStyle = color;
      shapes.circle(ctx, 0, 0, r);
      ctx.fill();
    } else {
      const rq = Math.round(r / 2) * 2,
        key = rq + ':' + (seed % 5);
      let P = blobCache.get(key);
      if (!P)
        blobCache.set(key, (P = spline.sample(R.blobPts(0, 0, rq, { seed: (seed % 5) + 1, wobble: 0.14, points: 10 }), true, Math.max(4, rq * 0.2))));
      ctx.scale(r / rq, r / rq);
      fill(ctx, P, Object.assign({ color, seed: seed % 5, bleed: 0.05, blooms: 2 }, o, { key: `wc:dot:${key}:${color}:${o.density}:${o.edge}` }));
    }
    ctx.restore();
  }
  /** Spatter of pigment flecks (cached). */
  function splatter(ctx, x, y, o = {}) {
    const color = o.color || PAL.indigo,
      seed = o.seed | 0,
      s = sprite(`wc:splat:${color}:${seed}`, 240, 240, c => {
        const r = rng(seedOf('splat', seed));
        c.fillStyle = color;
        for (let i = 0, n = r.int(14, 24); i < n; i++) {
          const a = r() * TAU,
            d = Math.abs(r.gauss()) * 46,
            rad = 1.5 + 13 * Math.pow(r(), 3.2);
          c.globalAlpha = r.range(0.45, 0.85);
          c.beginPath();
          c.ellipse(120 + Math.cos(a) * d, 120 + Math.sin(a) * d, rad, rad * r.range(0.75, 1), a, 0, TAU);
          c.fill();
        }
      });
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(o.rot || 0);
    ctx.scale(o.scale || 1, o.scale || 1);
    ctx.globalCompositeOperation = o.blend || (cur.dark ? 'source-over' : 'multiply');
    ctx.globalAlpha *= o.alpha == null ? 1 : o.alpha;
    ctx.drawImage(s, -120, -120);
    ctx.restore();
  }

  // ── backgrounds ──────────────────────────────────────────────────────────
  function bgSprite(M, seed, key) {
    return sprite(`wc:bg:${key}:${seed}`, W / 2, H / 2, (c, w, h) => {
      const r = rng(seed);
      c.fillStyle = grad.linear(c, 0, 0, 0, h, M.sky); // graded wash
      c.fillRect(0, 0, w, h);
      const fw = 54,
        fh = 96,
        sm = makeCanvas(fw, fh),
        sc = sm.getContext('2d'),
        img = sc.createImageData(fw, fh);
      for (let y = 0; y < fh; y++)
        for (let x = 0; x < fw; x++)
          img.data[(y * fw + x) * 4 + 3] = 255 * lerp(M.dark ? 0.82 : 0.56, 1, smooth(noise.fbm2(x * 0.07, y * 0.07, { octaves: 4, seed })));
      sc.putImageData(img, 0, 0);
      c.globalCompositeOperation = 'destination-in';
      c.imageSmoothingQuality = 'high'; // uneven pigment load
      c.drawImage(sm, 0, 0, w, h);
      c.globalCompositeOperation = 'multiply'; // big wet-in-wet blots
      for (let i = 0; i < M.blots.length * 2; i++) {
        const col = M.blots[i % M.blots.length],
          br = r.range(120, 270),
          bx = r.range(0, w),
          by = r.range(h * (M.dark ? 0 : 0.26), h);
        const s = washSprite(R.blobPts(0, 0, br, { seed: seed + i, wobble: 0.34, points: 9 }), col, {
          seed: seed + i * 7,
          layers: 12,
          bleed: 0.15,
          density: r.range(0.16, 0.34),
          edge: 0.1,
          blooms: 2,
          grain: 0,
          res: 0.5,
        });
        c.drawImage(s.img, bx + s.x, by + s.y, s.w, s.h);
      }
      c.globalCompositeOperation = 'destination-out';
      if (!M.dark) {
        c.fillStyle = grad.linear(c, 0, 0, 0, h * 0.36, ['rgba(0,0,0,.6)', 'rgba(0,0,0,0)']);
        c.fillRect(0, 0, w, h * 0.36);
      } // keep the title area light
      for (let i = 0; i < 2; i++) {
        const bx = r.range(0, w),
          by = r.range(h * 0.3, h),
          br = r.range(80, 170);
        c.fillStyle = grad.radial(c, bx, by, 0, br, ['rgba(0,0,0,.3)', 'rgba(0,0,0,0)']);
        c.fillRect(0, 0, w, h);
      }
      c.globalCompositeOperation = 'source-over'; // drying lines
      for (let i = 0; i < 2; i++) {
        c.strokeStyle = rgba(shade(M.blots[0], -0.35), 0.13);
        c.lineWidth = 1.1;
        c.beginPath();
        smoothPath(c, R.blobPts(r.range(0, w), r.range(h * 0.3, h), r.range(120, 260), { seed: seed + 40 + i, wobble: 0.4, points: 11 }), true);
        c.stroke();
      }
      c.globalCompositeOperation = 'destination-out';
      c.globalAlpha = M.dark ? 0.1 : 0.14;
      c.fillStyle = c.createPattern(grainTile(), 'repeat');
      c.fillRect(0, 0, w, h);
    });
  }

  // ── Pip ──────────────────────────────────────────────────────────────────
  // Arm angles: [shoulder, elbow] in radians from "hanging straight down".
  // prettier-ignore
  const POSES = {
    idle:   { aL: [0.3, 0.25],  aR: [0.3, 0.25],  eyes: 'dot',    mouth: 'smile', tilt: 0,     lift: 0,  squash: 0,     leaf: 0,    lookX: 0,    lookY: 0,    brow: 0,    blush: 0.55, bounce: 0, wave: 0 },
    wave:   { aL: [0.3, 0.25],  aR: [2.3, 0.75],  eyes: 'happy',  mouth: 'open',  tilt: 0.07,  lift: 0,  squash: 0,     leaf: 0.2,  lookX: 0.2,  lookY: 0,    brow: 0.3,  blush: 0.75, bounce: 0, wave: 1 },
    point:  { aL: [0.25, 0.3],  aR: [1.64, 0],    eyes: 'dot',    mouth: 'smile', tilt: 0.05,  lift: 0,  squash: 0,     leaf: 0.1,  lookX: 0.8,  lookY: -0.1, brow: 0.25, blush: 0.55, bounce: 0, wave: 0 },
    think:  { aL: [0.2, 0.2],   aR: [0.7, 3.3],   eyes: 'dot',    mouth: 'flat',  tilt: -0.08, lift: 0,  squash: 0.02,  leaf: -0.3, lookX: -0.6, lookY: -0.8, brow: 0.8,  blush: 0.4,  bounce: 0, wave: 0 },
    wow:    { aL: [2.05, -0.25], aR: [2.05, -0.25], eyes: 'wide', mouth: 'o',     tilt: 0,     lift: 14, squash: -0.06, leaf: 0.55, lookX: 0,    lookY: -0.2, brow: 1,    blush: 0.8,  bounce: 0, wave: 0 },
    cheer:  { aL: [2.8, 0.25],  aR: [2.8, 0.25],  eyes: 'happy',  mouth: 'grin',  tilt: 0,     lift: 34, squash: -0.03, leaf: 0.6,  lookX: 0,    lookY: -0.3, brow: 0.5,  blush: 0.9,  bounce: 1, wave: 0 },
    sleepy: { aL: [0.15, 0.1],  aR: [0.15, 0.1],  eyes: 'closed', mouth: 'flat',  tilt: 0.12,  lift: 0,  squash: 0.06,  leaf: -0.75, lookX: 0,   lookY: 0.3,  brow: -0.3, blush: 0.65, bounce: 0, wave: 0 },
  };
  const BODY = pts.drop(0, -168, 104, 1.4, 46),
    TIP = -168 - 104 * 1.4,
    LEAF = pts.leaf(0, 0, 60, 36, 0, 12),
    HAND = pts.circle(0, 0, 15, 14),
    CHEEK = pts.circle(0, 0, 19, 14),
    SHADOW = pts.ellipse(0, 0, 122, 15, 26);
  const PENCIL = wobblePoly(
      BODY.map(p => [p[0] * 1.035 + 3, (p[1] + 168) * 1.025 - 170]),
      3.5,
      5,
    ),
    BODYCOL = '#e2654a';
  function drawPip(ctx, pose, t) {
    const p = R.pose(POSES, pose),
      boil = Math.floor(t * 5) % 3; // three hand-painted variants cycle at 5 fps
    const hop = p.bounce > 0.5 ? Math.abs(Math.sin(t * 5.4)) : 1,
      lift = p.lift * hop,
      sway = Math.sin(t * 1.7) * 0.1 + p.leaf * 0.22;
    const sq = p.squash + Math.sin(t * 2.2) * 0.012 + (p.bounce > 0.5 ? (1 - hop) * 0.07 : 0);
    ctx.save();
    ctx.translate(0, 8);
    ctx.scale(1 - lift / 240, 1);
    fill(ctx, SHADOW, {
      color: PAL.payne,
      seed: 4,
      density: 0.5,
      alpha: 0.55,
      edge: 0,
      bleed: 0.07,
      grain: 0.2,
      blooms: 0,
      key: 'wc:pip:shadow',
      reserve: false,
    });
    ctx.restore();
    ctx.save();
    ctx.translate(0, -lift);
    ctx.rotate(p.tilt + Math.sin(t * 1.3) * 0.012);
    ctx.scale(1 + sq, 1 - sq);
    for (const s of [-1, 1])
      stroke(
        ctx,
        [
          [s * 36, -48],
          [s * 39, -24],
          [s * 42, -4],
          [s * 64, -2],
        ],
        { color: PAL.sepia, width: 9, seed: 20 + s, taper: false },
      );
    fill(ctx, BODY, { color: BODYCOL, seed: 7 + boil, tint: PAL.rose, density: 0.86, bleed: 0.022, key: 'wc:pip:body' + boil, reserve: true });
    ctx.fillStyle = grad.radial(ctx, -30, -208, 0, 64, [rgba(PAL.white, 0.5), rgba(PAL.white, 0)]); // lifted highlight
    ctx.fillRect(-110, -290, 160, 170);
    stroke(ctx, PENCIL, { pencil: true, width: 1.7, closed: true, seed: 3 });
    stroke(
      ctx,
      [
        [0, TIP + 12],
        [sway * 14, TIP - 16],
        [sway * 32, TIP - 40],
      ],
      { color: '#4f7f3a', width: 6.5, seed: 9, taper: false },
    ); // sprout
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.translate(sway * 32, TIP - 40);
      ctx.rotate(-PI / 2 + s * (0.85 - p.leaf * 0.55) + sway * 0.5);
      fill(ctx, LEAF, {
        color: PAL.sap,
        seed: 30 + s,
        key: 'wc:pip:leaf' + s,
        density: 0.86,
        bleed: 0.03,
        tint: PAL.lemon,
        blooms: 2,
        reserve: true,
      });
      ctx.restore();
    }
    const armCol = shade(BODYCOL, -0.12);
    for (const s of [-1, 1]) {
      // arms: two-bone chain per side
      const a = s < 0 ? p.aL : p.aR,
        a1 = a[0] + Math.sin(t * 1.9 + s) * 0.03,
        a2 = a1 + a[1] + (s > 0 ? p.wave * Math.sin(t * 9) * 0.42 : 0);
      const sx = s * 72,
        sy = -184,
        ex = sx + s * Math.sin(a1) * 66,
        ey = sy + Math.cos(a1) * 66,
        hx = ex + s * Math.sin(a2) * 58,
        hy = ey + Math.cos(a2) * 58;
      stroke(
        ctx,
        [
          [sx, sy],
          [ex, ey],
          [hx, hy],
        ],
        { color: armCol, width: 17, seed: 40 + s, taper: false },
      );
      ctx.save();
      ctx.translate(hx, hy);
      fill(ctx, HAND, { color: armCol, seed: 50, key: 'wc:pip:hand', density: 0.86, bleed: 0.04, blooms: 1 });
      ctx.restore();
    }
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.translate(s * 58, -150);
      ctx.globalAlpha *= p.blush;
      fill(ctx, CHEEK, {
        color: PAL.rose,
        seed: 60,
        key: 'wc:pip:cheek',
        density: 0.62,
        bleed: 0.1,
        edge: 0,
        grain: 0.15,
        blooms: 0,
        reserve: false,
      });
      ctx.restore();
    }
    // face — ink
    const lx = p.lookX * 6,
      ly = p.lookY * 5,
      blink = (t + 0.6) % 3.7 < 0.13,
      eyes = blink && p.eyes !== 'happy' ? 'closed' : p.eyes;
    ctx.lineCap = 'round';
    ctx.strokeStyle = PAL.ink;
    for (const s of [-1, 1]) {
      const x = s * 31 + lx,
        y = -180 + ly;
      if (eyes === 'dot' || eyes === 'wide') {
        const wide = eyes === 'wide',
          rr = wide ? 8 : 9;
        if (wide) {
          ctx.fillStyle = PAL.white;
          shapes.circle(ctx, x, y, 16);
          ctx.fill();
          ctx.lineWidth = 2.4;
          ctx.stroke();
        }
        ctx.fillStyle = PAL.ink;
        ctx.globalAlpha = 0.94;
        shapes.circle(ctx, x, y, rr);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = PAL.white;
        shapes.circle(ctx, x - rr * 0.3, y - rr * 0.36, rr * 0.32);
        ctx.fill();
      } else {
        ctx.lineWidth = 4.6;
        ctx.beginPath();
        if (eyes === 'happy') ctx.arc(x, y + 5, 10.5, PI * 1.12, PI * 1.88);
        else ctx.arc(x, y - 6, 10.5, PI * 0.14, PI * 0.86);
        ctx.stroke();
      }
      if (Math.abs(p.brow) > 0.12) {
        const by = y - 22 - p.brow * 9 - (p.mouth === 'flat' && s > 0 ? 6 : 0),
          sl = -s * p.brow * 2.5;
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(x - 10, by + sl);
        ctx.quadraticCurveTo(x, by - 4, x + 10, by - sl);
        ctx.stroke();
      } // inner ends lift: curious, never cross
    }
    const mx = lx * 0.6,
      my = -148 + ly * 0.5;
    ctx.lineWidth = 4.4;
    ctx.fillStyle = PAL.ink;
    const v = R.talking && R.talking(); // lip-sync (modules/kinetic.js): the engine's viseme mouth, in this brush's ink
    if (v) {
      ctx.strokeStyle = PAL.ink;
      R.talkMouth(ctx, v, mx, my, 1, { tongue: PAL.coral });
    } else if (p.mouth === 'smile') {
      ctx.beginPath();
      ctx.arc(mx, my - 9, 15, PI * 0.2, PI * 0.8);
      ctx.stroke();
    } else if (p.mouth === 'flat') {
      ctx.beginPath();
      ctx.moveTo(mx - 9, my + 2);
      ctx.quadraticCurveTo(mx, my - 1, mx + 9, my + 3);
      ctx.stroke();
    } else if (p.mouth === 'o') {
      ctx.beginPath();
      ctx.ellipse(mx, my + 2, 8, 11, 0, 0, TAU);
      ctx.fill();
    } else {
      const w = p.mouth === 'grin' ? 21 : 14,
        hh = p.mouth === 'grin' ? 16 : 12;
      ctx.beginPath();
      ctx.moveTo(mx - w, my - 4);
      ctx.quadraticCurveTo(mx, my - 1, mx + w, my - 4);
      ctx.quadraticCurveTo(mx + w * 0.7, my + hh, mx, my + hh);
      ctx.quadraticCurveTo(mx - w * 0.7, my + hh, mx - w, my - 4);
      ctx.fill();
      ctx.fillStyle = PAL.coral;
      ctx.beginPath();
      ctx.ellipse(mx, my + hh - 4, w * 0.42, 4, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // ── the style ────────────────────────────────────────────────────────────
  R.style({
    id: 'watercolor',
    palette: PAL,
    fonts: { display: 'Caveat Brush', body: 'Nunito' },
    moods: MOODS,
    init() {
      paper();
      grainTile();
      toothLayer();
      frameStrips();
    },
    blank(ctx) {
      cur.dark = false;
      ctx.drawImage(paper(), 0, 0, W, H);
    },
    contrast: () => (cur.dark ? PAL.white : PAL.ink),

    background(ctx, S) {
      const def = S.def.bg,
        custom = def && typeof def === 'object',
        M = custom ? Object.assign({}, MOODS[def.mood || 'day'], def) : MOODS[def] || MOODS.day,
        seed = S.seed('bg'),
        key = custom ? 'c' + S.i : def || 'day';
      cur.dark = !!M.dark;
      cur.mood = M;
      ctx.drawImage(
        sprite(`wc:full:${key}:${seed}`, W, H, c => {
          c.drawImage(paper(), 0, 0);
          c.globalCompositeOperation = 'multiply';
          c.imageSmoothingQuality = 'high';
          c.drawImage(bgSprite(M, seed, key), 0, 0, W, H);
        }),
        0,
        0,
        W,
        H,
      );
    },

    /** Paper tooth over everything, then the taped border. */
    texture(ctx) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(toothLayer(), 0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      for (const s of frameStrips()) ctx.drawImage(s.img, s.x, s.y, s.w, s.h);
    },

    /** Flicked spatter that lands a few beats into the scene. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const r = S.rng('splat'),
        M = cur.mood;
      for (let i = 0; i < 3; i++) {
        const x = r() < 0.5 ? r.range(R.aspect.x(80), R.aspect.x(250)) : r.range(R.aspect.x(830), R.aspect.x(1000)),
          y = r.range(R.aspect.y(540), R.aspect.y(1440)),
          at = 1.1 + i * 1.7 + r() * 0.8,
          col = r.pick(M.blots),
          sc = r.range(0.7, 1.25),
          rot = r() * TAU,
          sd = r.int(1, 6);
        const k = ease.outBack(prog(t, at, at + 0.32));
        if (k <= 0) continue;
        ctx.save();
        ctx.globalAlpha = clamp(k * 1.6) * 0.85;
        splatter(ctx, x, y, { color: cur.dark ? mix(col, PAL.white, 0.7) : shade(col, -0.15), seed: sd, rot, scale: sc * lerp(0.55, 1, k) });
        ctx.restore();
      }
    },

    character: { name: 'Pip', draw: drawPip, poses: POSES },
    aspects: ['9:16', '16:9', '1:1'], // the frames it draws (//@aspect): its world is laid out from W, H and the aspect map

    titleStyle: {
      font: 'display',
      weight: 400,
      size: 112,
      lineHeight: 1.0,
      effect: 'blur',
      stagger: 0.12,
      dur: 0.75,
      color: PAL.ink,
      accent: PAL.accent,
      y: 330,
      maxWidth: 880,
      /** Ink that soaks in; emphasised words sit on a loose highlight swipe. */
      paint(ctx, w) {
        if (w.em)
          stroke(
            ctx,
            [
              [w.x - 16, w.y + w.size * 0.12],
              [w.x + w.w * 0.5, w.y + w.size * 0.05],
              [w.x + w.w + 18, w.y + w.size * 0.13],
            ],
            { color: PAL.lemon, width: w.size * 0.66, progress: ease.outCubic(w.k), seed: 60 + w.i, alpha: 0.8 },
          );
        if (cur.dark && !w.em) {
          ctx.fillStyle = PAL.white;
          ctx.fillText(w.text, w.x, w.y);
          return;
        }
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = w.em ? PAL.ink : w.color;
        ctx.fillText(w.text, w.x, w.y);
        ctx.globalAlpha *= 0.3;
        ctx.fillText(w.text, w.x + 1.5, w.y + 2); // ink pooling
      },
    },
    captionStyle: { chip: 'rgba(43,48,80,.9)', color: PAL.white, highlight: PAL.lemon, activeColor: PAL.ink },

    transition: { type: 'brush', duration: 1.05, ease: 'ioSine', strokes: 6, wet: '#86a9d6', wetAlpha: 0.55 },

    sfxPalette: {
      signature: ['brushDab', 'brushSweep', 'waterDrip'],
      transition: { fx: 'brushSweep', gain: 1 },
      title: { fx: 'brushDab', gain: 0.45 },
      accent: { fx: 'waterDrip', gain: 0.6 },
      reverb: { size: 1.7, wet: 0.24 },
      tone: -1.5,
      mood: 'dreamy',
    },

    paint: { fill, stroke, dot, splatter, paper, wash: fill },
  });
})(window.Reel);
