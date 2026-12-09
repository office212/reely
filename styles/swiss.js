/*!
 * styles/swiss.js — a kinetic typographic poster
 * ─────────────────────────────────────────────────────────────────────────────
 * The International Typographic Style, moving: a heavy grotesque set huge and
 * flush left on a twelve-column grid, the scene's number as a giant numeral
 * bleeding off the sheet, flat colour blocks and black rules that slide in on
 * the cut, crop marks and a folio on the lens. Emphasised words are reversed
 * out of a red bar. Shapes are flat pictograms with square ends, no shadow.
 * Character: Otl, a sports pictogram.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, rgba, shapes, ease } = R,
    K = R.kit;

  const P = K.palette({
    paper: '#f1ede4',
    ink: '#111111',
    accent: '#e5351b',
    colors: ['#e5351b', '#1f4fd8', '#ffc400', '#00a37a', '#6b4ce6', '#ff7a1a'],
  });
  // the sheet of each mood: its paper, the ink set on it, the colour block and the second block
  // prettier-ignore
  const SHEETS = {
    day:   { paper: P.paper, ink: P.ink, block: P.accent, block2: P.ink, accent: P.accent, bar: P.accent },
    warm:  { paper: '#ffc928', ink: P.ink, block: P.ink, block2: P.accent, accent: '#b8210d', bar: P.ink },
    cool:  { paper: '#dfe7ea', ink: P.ink, block: P.colors[1], block2: P.accent, accent: P.colors[1], bar: P.colors[1] },
    night: { paper: '#121212', ink: '#f6f3ec', block: P.accent, block2: '#f6f3ec', accent: '#ff4b2e', bar: P.accent, dark: true },
    soft:  { paper: '#f4dccf', ink: P.ink, block: P.accent, block2: P.ink, accent: '#b8210d', bar: P.accent },
    vivid: { paper: '#e5351b', ink: '#ffffff', block: P.ink, block2: '#ffc928', accent: '#ffc928', bar: P.ink, dark: true },
  };
  const cur = { M: SHEETS.day, mood: 'day' };
  /** The sheet for a scene: the mood's own, or — under a //@palette — the palette's mood colours with the ink that reads. */
  function sheetOf(S) {
    const m = K.mood(S, P);
    if (!R.palette) return Object.assign({ key: m.key }, SHEETS[m.key] || SHEETS.day);
    const paper = m.top,
      dark = m.dark;
    const ink = dark ? '#ffffff' : P.ink,
      accent = legible(P.accent, paper, ink);
    return { key: m.key, paper, ink, block: legible(m.hue, paper, P.accent), block2: ink, accent, bar: accent === ink ? m.hue : accent, dark };
  }
  /** A colour too close to the paper is set in the sheet's ink instead: a pictogram never disappears. */
  const legible = memo(
    (c, paper, ink) => {
      const a = R.parseColor(c),
        b = R.parseColor(paper),
        d = Math.abs(0.3 * (a[0] - b[0]) + 0.59 * (a[1] - b[1]) + 0.11 * (a[2] - b[2])) + 0.2 * (Math.abs(a[0] - b[0]) + Math.abs(a[2] - b[2]));
      return d < 46 ? ink : c;
    },
  );
  function memo(fn) {
    const m = new Map();
    return (a, b, c) => {
      const k = a + '|' + b + '|' + c;
      let v = m.get(k);
      if (v === undefined) {
        if (m.size > 600) m.clear();
        m.set(k, (v = fn(a, b, c)));
      }
      return v;
    };
  }

  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        K.path(ctx, Q, o);
        ctx.fillStyle = c;
        ctx.fill();
      },
      stroke(ctx, D, o, c, w) {
        ctx.lineCap = o.char ? 'round' : 'butt';
        ctx.lineJoin = 'miter';
        ctx.miterLimit = 3;
        K.line(ctx, D);
        ctx.strokeStyle = c;
        ctx.lineWidth = o.pencil ? w : w * 1.15;
        ctx.stroke();
      },
      dot(ctx, x, y, r, o, c) {
        ctx.fillStyle = c;
        shapes.circle(ctx, x, y, r);
        ctx.fill();
      },
    },
    {
      fill: () => P.accent,
      line: () => cur.M.ink,
      tone: (c, o) => (o.char ? c : legible(c, cur.M.paper, cur.M.ink)),
      grow: R.ease.outExpo,
    },
  );

  // ── Otl ──────────────────────────────────────────────────────────────────
  const GEO = { sx: 34, sy: -246, upper: 74, lower: 70 };
  function drawOtl(ctx, pose, t) {
    const g = R.rig(R.POSES, pose, t, GEO),
      col = cur.M.ink,
      lift = g.lift * 1.2;
    ctx.fillStyle = rgba(col, 0.14);
    ctx.fillRect(-90, 2, 180, 10); // a ground rule, not a soft shadow
    ctx.save();
    ctx.translate(0, -lift);
    ctx.rotate(g.tilt * 0.6);
    ctx.strokeStyle = ctx.fillStyle = col;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const stride = Math.sin(t * 1.7) * 4;
    // legs: hip → knee → foot, thick bars
    ctx.lineWidth = 38;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 16, -130);
      ctx.lineTo(s * 24 + (s > 0 ? stride : 0), -66);
      ctx.lineTo(s * 34, -16);
      ctx.stroke();
    }
    // torso: one bar, the shoulders on top
    ctx.lineWidth = 64;
    ctx.beginPath();
    ctx.moveTo(0, -246);
    ctx.lineTo(0, -140);
    ctx.stroke();
    // arms
    ctx.lineWidth = 30;
    for (const a of g.arms) {
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(a.ex, a.ey);
      ctx.lineTo(a.hx, a.hy);
      ctx.stroke();
    }
    // the head, set apart from the body as a pictogram's is
    const hx = g.p.lookX * 6,
      hy = -322 + g.p.perk * -6;
    shapes.circle(ctx, hx, hy, 40);
    ctx.fill();
    // one red dot: the only colour on the figure
    ctx.fillStyle = cur.M.block === col ? P.accent : cur.M.block;
    shapes.circle(ctx, hx + 52, hy - 46, 13 + 3 * g.p.blush);
    ctx.fill();
    ctx.restore();
  }

  // ── a transition on the grid ─────────────────────────────────────────────
  /** Columns: the twelve-column grid's six double columns drop the new sheet in, left to right, a red bar on each edge. */
  R.transitions.columns = function (ctx, B, env) {
    const n = env.opts.columns || 6,
      cw = W / n,
      bar = env.opts.bar || P.accent,
      bw = env.opts.barWidth || 34,
      k = env.k,
      at = i => ease.ioQuart(clamp(k * 1.5 - (i / n) * 0.5));
    R.reveal(
      ctx,
      B,
      env,
      m => {
        let any = false;
        m.fillStyle = '#000';
        m.beginPath();
        for (let i = 0; i < n; i++) {
          const h = (H + bw) * at(i);
          if (h <= 0.5) continue;
          m.rect(Math.floor(i * cw), 0, Math.ceil(cw) + 1, h - bw);
          any = true;
        }
        m.fill();
        return any;
      },
      {
        single: true,
        over: c => {
          if (k <= 0 || k >= 1) return;
          c.fillStyle = bar;
          for (let i = 0; i < n; i++) {
            const h = (H + bw) * at(i);
            if (h <= 0.5 || h >= H + bw) continue;
            c.fillRect(Math.floor(i * cw), h - bw, Math.ceil(cw) + 1, bw);
          }
        },
      },
    );
  };

  const two = n => (n < 10 ? '0' : '') + n;
  const count = () => R.SCENES || 0;

  // the palette the blocks read: its accent is the sheet's (red reads on paper, yellow on the red sheet)
  const PAL = Object.assign({}, P);
  Object.defineProperty(PAL, 'accent', { enumerable: true, get: () => cur.M.accent || P.accent });
  // …and its colours: one that does not reach 3 : 1 on the sheet's paper (red on the yellow sheet) is deepened until it
  // does, so a big comparison value or a label in a block colour reads on every sheet
  const ratio = (a, b) => {
    const L = c => {
      const v = R.parseColor(c).slice(0, 3).map(x => ((x /= 255) <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
      return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    };
    const x = L(a),
      y = L(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const LISTS = new Map();
  const listOn = (src, M) => {
    const key = src.join() + M.paper + M.ink;
    let out = LISTS.get(key);
    if (!out) {
      out = src.map(c => {
        let d = c;
        for (let k = 0.1; k <= 1.001 && ratio(d, M.paper) < 3.2; k += 0.1) d = K.mx(c, M.ink, k);
        return d;
      });
      LISTS.set(key, out);
    }
    return out;
  };
  for (const name of ['colors', 'list'])
    if (Array.isArray(P[name])) Object.defineProperty(PAL, name, { enumerable: true, get: () => listOn(P[name], cur.M) });

  R.style({
    id: 'swiss',
    requires: ['kit'],
    palette: PAL,
    fonts: { display: 'Inter Tight', body: 'Inter Tight' },
    textureMode: 'static',
    contrast: () => cur.M.ink,
    blank: ctx => {
      ctx.fillStyle = P.paper;
      ctx.fillRect(0, 0, W, H);
    },

    /** The sheet: paper, the grid, the scene's numeral, a colour block and rules that slide in on the cut. */
    background(ctx, S) {
      const M = (cur.M = sheetOf(S)),
        t = S.t,
        r = S.rng('swiss:layout'),
        u = Math.min(W, H * 0.5625) / 1080, // a 9:16 unit, so the composition holds in every frame
        m = 60 * u;
      ctx.fillStyle = M.paper;
      ctx.fillRect(0, 0, W, H);
      // the grid: twelve columns between the margins, hairlines
      ctx.fillStyle = rgba(M.ink, M.dark ? 0.08 : 0.07);
      for (let i = 0; i <= 12; i++) ctx.fillRect(Math.round(m + ((W - 2 * m) * i) / 12), 0, 2, H);
      // the numeral: the scene's number, huge, bleeding off the foot of the sheet
      const kN = ease.outExpo(clamp((t - 0.05) / 0.9)),
        size = 820 * u;
      ctx.save();
      ctx.font = `900 ${size}px ${R.type.fonts.display}`;
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      ctx.fillStyle = rgba(M.ink, M.dark ? 0.09 : 0.075);
      ctx.fillText(two(S.i + 1), m - size * 0.06, H + size * 0.12 + (1 - kN) * size * 0.5);
      ctx.restore();
      // a colour block on the right edge — the column the apps keep for their buttons, never empty here
      const side = r() < 0.5,
        bw = W * (0.1 + r() * 0.05),
        by = H * (0.3 + r() * 0.18),
        bh = H * (0.26 + r() * 0.12),
        kB = ease.outExpo(clamp((t - 0.1) / 0.7));
      ctx.fillStyle = M.block;
      if (side) ctx.fillRect(W - bw * kB, by, bw, bh);
      else ctx.fillRect(W - bw, by + bh * (1 - kB), bw, bh * kB);
      // a second, smaller block across the foot
      const kC = ease.outExpo(clamp((t - 0.25) / 0.7));
      ctx.fillStyle = M.block2;
      ctx.fillRect(0, H - 150 * u, W * 0.34 * kC, 150 * u - 96 * u);
      // rules: one under the title band, one over the foot
      const kR = ease.outExpo(clamp((t - 0.15) / 0.8));
      ctx.fillStyle = M.ink;
      ctx.fillRect(W - m - (W - 2 * m) * 0.5 * kR, H - 240 * u, (W - 2 * m) * 0.5 * kR, 3 * u);
      // a slow circle drifting behind the stage: the one curve of the sheet
      const cx = W * (0.78 - 0.04 * Math.sin(S.T * 0.21)),
        cy = H * 0.62 + 30 * Math.cos(S.T * 0.17),
        cr = 300 * u * ease.outExpo(clamp((t - 0.2) / 0.9));
      ctx.strokeStyle = rgba(M.ink, M.dark ? 0.16 : 0.12);
      ctx.lineWidth = 3 * u;
      ctx.beginPath();
      ctx.arc(cx, cy, cr, 0, TAU);
      ctx.stroke();
    },

    texture() {
      // the print is flat: no texture on the sheet (and nothing for the encoder to pay for)
    },

    /** On the lens: crop marks in the corners and the folio — the scene's number of the video's — in the top margin. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const M = cur.M,
        u = Math.min(W, H * 0.5625) / 1080,
        L = 34 * u,
        o = 22 * u;
      ctx.fillStyle = M.ink;
      for (const [x, y, sx, sy] of [
        [o, o, 1, 1],
        [W - o, o, -1, 1],
        [o, H - o, 1, -1],
        [W - o, H - o, -1, -1],
      ]) {
        ctx.fillRect(sx > 0 ? x : x - L, y - (sy > 0 ? 0 : 3), L, 3);
        ctx.fillRect(x - (sx > 0 ? 0 : 3), sy > 0 ? y : y - L, 3, L);
      }
      // the head rule, on the lens with the folio: the camera never tilts the masthead
      const m = 60 * u,
        kR = ease.outExpo(clamp((t - 0.15) / 0.8));
      ctx.fillRect(m, R.aspect ? R.aspect.y(176) : 176, (W - 2 * m) * kR, 6 * u);
      const n = count(),
        k = clamp(t / 0.4);
      if (!n || k <= 0) return;
      ctx.save();
      ctx.globalAlpha *= k;
      ctx.font = `700 ${26 * u}px ${R.type.fonts.display}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      const y = R.aspect ? R.aspect.y(142) : 142,
        x = m;
      ctx.fillText(two(S.i + 1) + ' / ' + two(n), x, y);
      // a row of squares: one for every scene, this one filled
      const q = 14 * u,
        gap = 8 * u,
        x0 = W - 60 * u - n * (q + gap) + gap;
      for (let i = 0; i < n; i++) {
        if (i === S.i) ctx.fillRect(x0 + i * (q + gap), y - q / 2, q, q);
        else {
          ctx.lineWidth = 2;
          ctx.strokeStyle = M.ink;
          ctx.strokeRect(x0 + i * (q + gap) + 1, y - q / 2 + 1, q - 2, q - 2);
        }
      }
      ctx.restore();
    },

    character: { name: 'Otl', draw: drawOtl, poses: R.POSES },
    aspects: ['9:16', '16:9', '1:1'],

    titleStyle: {
      font: 'display',
      weight: 900,
      size: 118,
      lineHeight: 0.95,
      maxLines: 2, // three lines of 118 px leave the title band: a long title shrinks instead
      emPad: 0.1, // the bar behind an emphasised word is part of its slot: a word's space away from its neighbours
      align: 'left',
      x: 90,
      effect: 'slide',
      stagger: 0.07,
      dur: 0.55,
      color: P.ink,
      accent: '#ffffff',
      y: 362,
      maxWidth: 900,
      /** Masked type: each word rises out of its own line, an emphasised one reversed out of a red bar. */
      paint(ctx, w) {
        const M = cur.M,
          dy = (1 - ease.outQuart(w.k)) * w.size * 0.75, // what the 'slide' entrance has moved it by
          top = -w.size * 0.56 - dy,
          bot = w.size * 0.5 - dy;
        ctx.save();
        ctx.beginPath();
        ctx.rect(w.x - w.size * 0.2, top - (w.em ? w.size * 0.08 : 0), w.w + w.size * 0.4, bot - top + (w.em ? w.size * 0.16 : 0));
        ctx.clip();
        if (w.em) {
          const barc = M.bar;
          ctx.fillStyle = barc;
          ctx.fillRect(w.x - w.size * 0.1, -w.size * 0.47, w.w + w.size * 0.2, w.size * 0.91); // lower than a line (0.95): two bars on neighbouring lines never meet
          ctx.fillStyle = R.lum(barc) > 0.55 ? P.ink : '#ffffff';
        } else ctx.fillStyle = M.ink;
        ctx.fillText(w.text, w.x, w.y);
        ctx.restore();
      },
    },
    captionStyle: { chip: P.ink, color: '#ffffff', highlight: P.accent, activeColor: '#ffffff', radius: 0, font: 'display', weight: 900, word: { upper: true, outline: 0.1, mark: 'box' } },

    transition: { type: 'columns', duration: 0.8, ease: 'linear', columns: 6 },

    sfxPalette: {
      signature: ['shutter', 'click', 'thud'],
      transition: { fx: 'slide', gain: 0.6, pitch: 1.3 },
      title: { fx: 'thud', gain: 0.45 },
      accent: { fx: 'click', gain: 0.6 },
      reverb: { size: 0.7, wet: 0.06 },
      tone: 1.4,
      mood: 'tense',
    },

    paint,
  });
})(window.Reel);
