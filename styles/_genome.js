/*!
 * styles/_genome.js — one generic style that paints any style genome
 * ─────────────────────────────────────────────────────────────────────────────
 * Not a style on its own. A video that says  //@style genome:<name>  gets this file, with the genome
 * (styles/genomes/<name>.json, made by `reely style invent` / `breed`) set just before it as Reel.genome.spec
 * by build.py. It registers the style 'genome:<name>' through the same interface every hand-written style
 * implements — brushes, a background per mood, texture, decoration, a character, title and caption styles,
 * a transition, a sound palette and a motion signature — so every engine feature works on it unchanged.
 * Everything is a pure function of its arguments and the genome: seeded, time only from what the engine passes.
 */
(function (R) {
  'use strict';
  const G = R.genome && R.genome.spec;
  if (!G) throw new Error('styles/_genome.js: no genome — a video names one as //@style genome:<name> (styles/genomes/<name>.json)');
  const { W, H, PI, TAU, clamp, rgba, pts, shapes, rng, hashStr } = R,
    K = R.kit,
    ID = 'genome:' + G.name,
    B = G.brush,
    SH = G.shape,
    BG = G.background,
    TX = G.texture,
    FL = G.flair || {}, // optional: shading inside the shapes, a large structure on the ground, the title's plate
    SEED = hashStr(ID);

  const P = K.palette({ paper: G.palette.paper, ink: G.palette.ink, accent: G.palette.accent, colors: G.palette.colors });
  const INK = P.ink,
    cur = { dark: false, M: null };
  const textOn = () => (cur.dark ? P.paper : INK);

  // ── the outline a brush follows: the genome's edge and shape language ─────
  const PX = 12; // the pixel edge's grid
  function outline(Q, o, closed) {
    const seed = (o.seed || 1) + SEED;
    let F = Q;
    if (B.edge === 'pixel') {
      const D = R.spline.sample(Q, closed, 6),
        out = [];
      for (const [x, y] of D) {
        const p = [Math.round(x / PX) * PX, Math.round(y / PX) * PX],
          l = out[out.length - 1];
        if (!l || l[0] !== p[0] || l[1] !== p[1]) out.push(p);
      }
      return { F: out.length > 2 || !closed ? out : Q, smooth: false };
    }
    const smooth = !!o.smooth || SH.round > 0.55;
    if (SH.wobble > 0 || B.edge !== 'clean') {
      F = R.spline.sample(Q, closed, B.edge === 'torn' ? 14 : 10);
      if (SH.wobble > 0) F = K.wobble(F, SH.wobble * 9, seed + 1);
      if (B.edge === 'rough') F = K.wobble(F, 1 + B.jitter * 1.1, seed + 5);
      else if (B.edge === 'torn') {
        const r = rng(seed + 9),
          amp = 2.5 + B.jitter * 1.6;
        F = F.map(([x, y], i) => [x + (r() - 0.5) * amp * (i % 2 ? 1 : 0.4), y + (r() - 0.5) * amp * (i % 2 ? 0.4 : 1)]);
      }
      return { F, smooth: false };
    }
    return { F, smooth };
  }

  /** Paper grain inside a shape: a speckle tile in the ink, clipped to the current path. */
  const speck = ctx =>
    K.speckle(ctx, ID + ':grain', 96, 140, (c, x, y, r) => {
      c.fillStyle = rgba(INK, 0.25 + r() * 0.5);
      c.fillRect(x, y, 1.5 + r() * 2, 1.5 + r() * 2);
    });

  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        const { F, smooth } = outline(Q, o, true);
        if (B.shadow > 0 && o.shadow !== false) {
          ctx.save();
          ctx.translate(8, 10);
          R.trace(ctx, F, true, smooth);
          ctx.fillStyle = rgba(INK, B.shadow);
          ctx.fill();
          ctx.restore();
        }
        R.trace(ctx, F, true, smooth);
        ctx.fillStyle = c;
        ctx.fill();
        if (B.grain > 0 && !o.char) {
          ctx.save();
          ctx.globalAlpha *= B.grain;
          K.patFill(ctx, speck(ctx));
          ctx.restore();
        }
        if (FL.shade && FL.shade !== 'none') {
          // the shape's own shading: its lower right in a darker cut of its colour (split), or under a screen of lines or dots
          const b = K.box(F),
            deep = K.mx(c, INK, 0.24);
          ctx.save();
          R.trace(ctx, F, true, smooth);
          ctx.clip();
          if (FL.shade === 'split') {
            ctx.translate(b.cx, b.cy);
            ctx.rotate(-0.5);
            ctx.fillStyle = deep;
            ctx.fillRect(-b.r * 2, b.r * 0.08, b.r * 4, b.r * 2);
            ctx.fillStyle = rgba('#ffffff', 0.3); // the cut catches the light
            ctx.fillRect(-b.r * 2, b.r * 0.08 - 3, b.r * 4, 3);
          } else {
            ctx.translate(b.cx + b.w * 0.16, b.cy + b.h * 0.16);
            ctx.rotate(PI / 4);
            ctx.fillStyle = FL.shade === 'hatch' ? K.lines(ctx, deep, 13, 5) : K.dots(ctx, deep, 14, 4.4);
            ctx.fillRect(-b.r * 2, -b.r * 0.2, b.r * 4, b.r * 2.4);
          }
          ctx.restore();
        }
        if (B.outline > 0) {
          R.trace(ctx, F, true, smooth);
          ctx.strokeStyle = INK;
          ctx.lineWidth = B.outline;
          ctx.lineJoin = B.edge === 'pixel' ? 'miter' : 'round';
          ctx.stroke();
        }
      },
      stroke(ctx, D, o, c, w) {
        let F = D;
        if (B.edge === 'pixel') F = outline(D, o, false).F;
        else if (B.edge !== 'clean' && !o.pencil) F = K.wobble(D, 0.6 + B.jitter * 0.7, (o.seed || 1) + SEED + 21);
        ctx.lineCap = B.edge === 'pixel' ? 'square' : SH.round > 0.4 ? 'round' : 'butt';
        ctx.lineJoin = B.edge === 'pixel' ? 'miter' : 'round';
        if (B.shadow > 0 && o.shadow !== false && !o.pencil) {
          ctx.save();
          ctx.translate(5, 7);
          K.line(ctx, F);
          ctx.strokeStyle = rgba(INK, B.shadow);
          ctx.lineWidth = w;
          ctx.stroke();
          ctx.restore();
        }
        if (B.outline > 0 && !o.pencil) {
          K.line(ctx, F);
          ctx.strokeStyle = INK;
          ctx.lineWidth = w + B.outline * 1.4;
          ctx.stroke();
        }
        K.line(ctx, F);
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.stroke();
      },
      dot(ctx, x, y, r, o, c) {
        if (r < 10 || (B.edge === 'clean' && !SH.wobble && !B.outline && !B.shadow)) {
          shapes.circle(ctx, x, y, r);
          ctx.fillStyle = c;
          return ctx.fill();
        }
        this.fill(ctx, pts.ellipse(x, y, r, r, 28), Object.assign({}, o, { smooth: true }), c);
      },
    },
    {
      fill: () => P.colors[0],
      line: textOn,
      width: B.width,
      grow: G.motion.overshoot > 0.1 ? R.ease.outBack : R.ease.outCubic,
    },
  );

  // ── the ground: one recipe per mood, baked once ───────────────────────────
  const recipe = key => Object.assign({}, BG, (BG.moods || {})[key] || null);
  const plate = M =>
    R.sprite(ID + ':bg:' + M.key + M.top + M.bottom, W, H, c => {
      const rec = recipe(M.key),
        over = M.dark ? P.paper : INK,
        r = rng(SEED + hashStr(M.key)),
        a = rec.alpha,
        s = rec.scale;
      K.wash(c, M.top, M.bottom);
      if (FL.ground && FL.ground !== 'none') {
        // the ground's large structure, in the mood's hue pulled most of the way to the ground: a label over it still reads
        const ga = FL.groundAlpha || 0.2,
          q = rng(SEED + 77 + hashStr(M.key));
        c.save();
        c.fillStyle = c.strokeStyle = M.dark ? K.mx(M.top, M.glow, ga * 0.7) : K.mx(M.bottom, M.hue, ga);
        c.beginPath();
        if (FL.ground === 'rays') {
          const ox = W * q.range(0.3, 0.7),
            oy = H * 0.78;
          for (let i = 0; i < 14; i++) {
            const a0 = (i / 14) * TAU;
            c.moveTo(ox, oy);
            c.lineTo(ox + Math.cos(a0) * 3000, oy + Math.sin(a0) * 3000);
            c.lineTo(ox + Math.cos(a0 + TAU / 28) * 3000, oy + Math.sin(a0 + TAU / 28) * 3000);
            c.closePath();
          }
          c.fill();
        } else if (FL.ground === 'arcs') {
          const ox = q() < 0.5 ? 0 : W;
          c.lineWidth = 64;
          for (let i = 1; i < 12; i++) {
            c.moveTo(ox + i * 150, 0);
            c.arc(ox, 0, i * 150, 0, TAU);
          }
          c.stroke();
        } else if (FL.ground === 'blobs') {
          for (let i = 0; i < 5; i++) {
            R.blob(c, q.range(0, W), q.range(H * 0.1, H * 0.9), q.range(220, 420), { seed: SEED + i * 13, wobble: 0.3, points: 8 });
            c.fill();
          }
        } else {
          c.translate(W / 2, H / 2);
          c.rotate(-0.6);
          for (let i = -12; i < 12; i += 2) c.rect(-2000, i * 110, 4000, 110);
          c.fill();
        }
        c.restore();
      }
      c.save();
      c.translate(W / 2, H / 2);
      c.rotate(rec.angle || 0);
      c.translate(-W / 2, -H / 2);
      c.fillStyle = c.strokeStyle = rgba(over, a);
      if (rec.kind === 'gradient') {
        c.fillStyle = R.grad.radial(c, W * 0.5, H * 0.3, 0, H * 0.55, [rgba(M.glow, 0.28), rgba(M.glow, 0)]);
        c.fillRect(-W, -H, 3 * W, 3 * H);
      } else if (rec.kind === 'bands') {
        const n = rec.count,
          h = (H * 1.6) / n;
        for (let i = 0; i < n; i += 2) c.fillRect(-W, -H * 0.3 + i * h, 3 * W, h);
      } else if (rec.kind === 'paper') {
        for (let i = 0; i < 900; i++) {
          const x = r.range(-80, W + 80),
            y = r.range(-80, H + 80),
            ang = r() * PI,
            len = r.range(6, 22);
          c.globalAlpha = r.range(0.4, 1);
          c.lineWidth = r.range(0.8, 1.8);
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
          c.stroke();
        }
        c.globalAlpha = 1;
      } else if (rec.kind === 'grid') {
        c.lineWidth = 2;
        c.beginPath();
        for (let x = -W; x < 2 * W; x += s) c.moveTo(x, -H), c.lineTo(x, 2 * H);
        for (let y = -H; y < 2 * H; y += s) c.moveTo(-W, y), c.lineTo(2 * W, y);
        c.stroke();
      } else if (rec.kind === 'dots') {
        c.beginPath();
        const rad = Math.max(2.5, s * 0.06);
        for (let row = 0, y = -H * 0.3; y < H * 1.3; y += s, row++)
          for (let x = (row & 1 ? s / 2 : 0) - W * 0.3; x < W * 1.3; x += s) c.moveTo(x + rad, y), c.arc(x, y, rad, 0, TAU);
        c.fill();
      } else if (rec.kind === 'noise') {
        for (let i = 0; i < 14; i++) {
          const x = r.range(0, W),
            y = r.range(0, H),
            rad = r.range(160, 420);
          c.fillStyle = R.grad.radial(c, x, y, 0, rad, [rgba(i % 2 ? over : M.glow, a * 1.8), rgba(i % 2 ? over : M.glow, 0)]);
          c.fillRect(x - rad, y - rad, 2 * rad, 2 * rad);
        }
      }
      c.restore();
      if (rec.ground) {
        // a low hill under the stage, in the mood's own colour pulled toward the ground (it never reaches a label)
        c.fillStyle = K.mx(M.hue, M.bottom, M.dark ? 0.55 : 0.5);
        c.beginPath();
        c.ellipse(W / 2, H + 260, W * 1.2, 760, 0, 0, TAU);
        c.fill();
      }
    });

  // ── texture: identity (held still) unless the genome says live ────────────
  function texture(ctx, t) {
    const k = TX.amount,
      step = TX.mode === 'live' ? Math.floor(t * 12) : 0;
    if (TX.kind === 'none' || k <= 0) return;
    if (TX.kind === 'grain') K.grain(ctx, { amount: k, dark: INK, light: P.paper, step });
    else if (TX.kind === 'paper') {
      ctx.save();
      ctx.globalAlpha = clamp(k * 3);
      ctx.fillStyle = K.speckle(ctx, ID + ':paper', 160, 220, (c, x, y, r) => {
        c.fillStyle = rgba(r() < 0.5 ? INK : P.paper, 0.06 + r() * 0.1);
        c.fillRect(x, y, 1 + r() * 2.5, 1 + r() * 2.5);
      });
      ctx.translate(-(step * 37) % 160, -(step * 53) % 160);
      ctx.fillRect(0, 0, W + 160, H + 160);
      ctx.restore();
      K.vignette(ctx, INK, k * 0.8);
    } else if (TX.kind === 'halftone') {
      ctx.save();
      ctx.globalAlpha = clamp(k * 1.4);
      ctx.translate(W / 2 + (step % 2) * 3, H / 2);
      ctx.rotate(PI / 4);
      ctx.fillStyle = K.dots(ctx, INK, 14, 1.8);
      ctx.fillRect(-H, -H, 2 * H, 2 * H);
      ctx.restore();
    } else if (TX.kind === 'scanline') {
      ctx.save();
      ctx.globalAlpha = clamp(k * 1.6);
      ctx.translate(0, step % 6);
      ctx.fillStyle = K.lines(ctx, '#000000', 6, 2);
      ctx.fillRect(0, -6, W, H + 12);
      ctx.restore();
    }
  }

  // ── decoration: in the margins, never across the middle of the scene ──────
  function decorate(ctx, S, t) {
    const D = G.decoration;
    if (S.def.decor === false || D.kind === 'none') return;
    const r = S.rng('genome-decor'),
      T = S.T,
      n = Math.round(4 + 14 * D.density),
      ink = textOn();
    if (D.kind === 'corners') {
      const k = clamp((t - 0.2) / 0.5),
        L = 70 * k,
        m = 64;
      if (k <= 0) return;
      ctx.strokeStyle = rgba(ink, 0.55);
      ctx.lineWidth = 5;
      ctx.lineCap = 'square';
      ctx.beginPath();
      for (const [x, y, sx, sy] of [
        [m, 230, 1, 1],
        [W - m, 230, -1, 1],
        [m, 1480, 1, -1],
        [W - m, 1480, -1, -1],
      ]) {
        ctx.moveTo(x, y + sy * L);
        ctx.lineTo(x, y);
        ctx.lineTo(x + sx * L, y);
      }
      return ctx.stroke();
    }
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1,
        x0 = W / 2 + side * r.range(350, 500),
        y0 = r.range(560, 1460),
        size = r.range(12, 26),
        ph = r() * TAU,
        col = r.pick(P.list),
        at = 0.3 + r() * 2;
      const k = clamp((t - at) / 0.5);
      if (k <= 0) continue;
      ctx.save();
      ctx.globalAlpha *= k;
      if (D.kind === 'confetti') {
        ctx.translate(x0 + Math.sin(T * 0.8 + ph) * 10, y0 + Math.cos(T + ph) * 12);
        ctx.rotate(ph + Math.sin(T * 0.6 + ph) * 0.5);
        ctx.fillStyle = col;
        if (i % 3 === 0) shapes.circle(ctx, 0, 0, size * 0.45);
        else if (i % 3 === 1) ctx.beginPath(), ctx.rect(-size * 0.5, -size * 0.2, size, size * 0.4);
        else shapes.star(ctx, 0, 0, size * 0.6, size * 0.26, 5);
        ctx.fill();
      } else if (D.kind === 'sparkles') {
        const tw = 0.55 + 0.45 * Math.sin(T * 2.2 + ph);
        ctx.translate(x0, y0);
        ctx.scale(tw, tw);
        ctx.fillStyle = cur.dark ? P.white : col;
        shapes.star(ctx, 0, 0, size * 0.8, size * 0.18, 4);
        ctx.fill();
      } else if (D.kind === 'bubbles') {
        const y = y0 - ((T * r.range(14, 30) + ph * 60) % 260);
        ctx.strokeStyle = rgba(ink, 0.35);
        ctx.lineWidth = 3;
        shapes.circle(ctx, x0 + Math.sin(T + ph) * 8, y, size * 0.6);
        ctx.stroke();
      } else if (D.kind === 'birds') {
        if (i > 6) {
          ctx.restore();
          break;
        }
        const x = ((x0 + T * r.range(14, 28)) % (W + 120)) - 60,
          y = r.range(480, 760) + Math.sin(T * 0.8 + i) * 12,
          flap = Math.sin(T * 5 + ph) * 6;
        if (Math.abs(x - W / 2) < 300) {
          ctx.restore();
          continue;
        }
        ctx.strokeStyle = ink;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x - size, y - flap);
        ctx.lineTo(x, y + 5);
        ctx.lineTo(x + size, y - flap);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // ── the character, in the genome's own brushwork ──────────────────────────
  const drawChar = K.mascot({
    paint,
    body: G.character.body,
    col: () => {
      const body = P.colors[G.character.color];
      return { body, belly: K.mx(body, P.paper, 0.55), limb: textOn(), hand: textOn(), ink: INK, white: P.white, cheek: P.colors[(G.character.color + 5) % 6] };
    },
    shadow: rgba(INK, 0.18),
    squash: 0.5 + G.motion.overshoot * 3,
    arm: Math.round(16 + B.width * 0.6),
    face: { y: -240, size: 1.4 },
    rigid: B.edge === 'pixel',
  });

  const SOUNDS = {
    playful: { signature: ['bloop', 'slide', 'pop'], transition: { fx: 'whoosh', gain: 0.7 }, title: { fx: 'bloop', gain: 0.4 }, accent: { fx: 'boing', gain: 0.5 }, reverb: { size: 1, wet: 0.1 }, tone: 1, mood: 'playful' },
    glossy: { signature: ['squeak', 'shine', 'pop'], transition: { fx: 'shine', gain: 0.7 }, title: { fx: 'pop', gain: 0.4 }, accent: { fx: 'squeak', gain: 0.5 }, reverb: { size: 1.3, wet: 0.18 }, tone: 1.5, mood: 'playful' },
    electric: { signature: ['neonBuzz', 'zap', 'neonFlick'], transition: { fx: 'neonBuzz', gain: 0.6 }, title: { fx: 'neonFlick', gain: 0.4 }, accent: { fx: 'zap', gain: 0.5 }, reverb: { size: 2.2, wet: 0.24 }, tone: 2, mood: 'wonder' },
    paper: { signature: ['paperRustle', 'paperTear', 'click'], transition: { fx: 'paperTear', gain: 0.9 }, title: { fx: 'paperRustle', gain: 0.4 }, accent: { fx: 'click', gain: 0.6 }, reverb: { size: 1.1, wet: 0.12 }, tone: 0, mood: 'calm' },
    print: { signature: ['thud', 'paperRustle', 'click'], transition: { fx: 'paperRustle', gain: 0.7 }, title: { fx: 'thud', gain: 0.45 }, accent: { fx: 'click', gain: 0.5 }, reverb: { size: 0.9, wet: 0.08 }, tone: 0.9, mood: 'calm' },
    chalk: { signature: ['brushDab', 'click', 'pop'], transition: { fx: 'brushSweep', gain: 0.7 }, title: { fx: 'brushDab', gain: 0.5 }, accent: { fx: 'click', gain: 0.5 }, reverb: { size: 1.1, wet: 0.12 }, tone: 0.95, mood: 'calm' },
    chip: { signature: ['bloop', 'click', 'zap'], transition: { fx: 'zap', gain: 0.5 }, title: { fx: 'bloop', gain: 0.45 }, accent: { fx: 'click', gain: 0.55 }, reverb: { size: 0.6, wet: 0.05 }, tone: 1.15, mood: 'playful' },
    dark: { signature: ['shutter', 'heartbeat', 'thud'], transition: { fx: 'shutter', gain: 0.6 }, title: { fx: 'thud', gain: 0.4 }, accent: { fx: 'heartbeat', gain: 0.5 }, reverb: { size: 1.8, wet: 0.2 }, tone: 0.85, mood: 'tense' },
  };

  /** The transition's own look from the palette: bands for a wipe, a ring for an iris, the paper for a tear. */
  const cut = Object.assign(
    { type: G.transition.type, duration: G.transition.duration, ease: G.transition.ease },
    {
      wipe: { angle: -0.3, feather: 3, bands: [P.accent, P.colors[2]], bandWidth: 150 },
      iris: { feather: 8, ring: P.paper, ringWidth: 16 },
      tear: { paper: P.paper, jag: 70, rim: 16 },
      pixels: { cell: 60 },
      dots: { gap: 72 },
      diamonds: { gap: 135 },
      blinds: { slats: 6, vertical: true },
      brush: { strokes: 6 },
      scan: { line: P.accent, lineWidth: 5 },
    }[G.transition.type] || null,
  );

  R.style({
    id: ID,
    requires: ['kit'],
    palette: P,
    fonts: { display: G.fonts.display, body: G.fonts.body },
    genome: G,
    textureMode: TX.mode,
    motion: G.motion,
    contrast: textOn,
    blank: ctx => {
      ctx.fillStyle = P.paper;
      ctx.fillRect(0, 0, W, H);
    },

    background(ctx, S) {
      const M = (cur.M = K.mood(S, P));
      cur.dark = M.dark;
      ctx.drawImage(plate(M), 0, 0, W, H);
      const rec = recipe(M.key);
      if (rec.drift > 0 && (rec.kind === 'dots' || rec.kind === 'grid')) {
        // a drifting layer over the plate: the same marks, moved by time (the encoder pays for it — the genome said so)
        const off = (S.T * rec.drift) % rec.scale;
        ctx.save();
        ctx.translate(0, off);
        ctx.fillStyle = K.dots(ctx, rgba(M.dark ? P.paper : INK, rec.alpha * 0.6), Math.round(rec.scale), Math.max(2, rec.scale * 0.04));
        ctx.fillRect(0, -rec.scale, W, H + rec.scale);
        ctx.restore();
      }
    },

    texture,
    decorate,

    character: { name: G.name.charAt(0).toUpperCase() + G.name.slice(1), draw: drawChar, poses: R.POSES },

    titleStyle: {
      font: 'display',
      weight: G.fonts.weight,
      size: G.title.size,
      lineHeight: 1.08,
      effect: G.title.effect,
      stagger: 0.08,
      dur: 0.55,
      color: INK,
      accent: P.accent,
      y: 330,
      maxWidth: 900,
      /** Solid letters with a cut-out outline in the opposite tone; emphasis in the accent (lifted on a dark ground). */
      paint(ctx, w) {
        const acc = cur.dark ? R.lift(P.accent, 0.78) : P.accent;
        if (FL.title === 'block') {
          // every word on its own block, set a degree off level: the text's colour, the page's colour for the letters
          const on = w.em ? acc : textOn(),
            pad = w.size * 0.13;
          ctx.save();
          ctx.translate(w.x + w.w / 2, w.y);
          ctx.rotate(((w.i % 3) - 1) * 0.022);
          ctx.fillStyle = on;
          ctx.fillRect(-w.w / 2 - pad, -w.size * 0.56, w.w + 2 * pad, w.size * 1.08);
          ctx.fillStyle = R.lum(on) > 0.6 ? INK : P.paper;
          ctx.fillText(w.text, -w.w / 2, 0);
          ctx.restore();
          return;
        }
        R.type.paintWord(ctx, w.text, w.x, w.y, {
          color: w.em ? acc : textOn(),
          stroke: { color: cur.dark ? INK : P.paper, width: w.size * G.title.stroke },
        });
        if (FL.title === 'underline' && w.em) {
          ctx.fillStyle = acc;
          ctx.fillRect(w.x, w.y + w.size * 0.4, w.w, w.size * 0.1);
        }
      },
    },
    captionStyle: { chip: rgba(INK, 0.92), color: P.paper, highlight: R.lift(P.accent, 0.8), activeColor: INK, weight: G.fonts.bodyWeight || 700 },

    transition: cut,
    sfxPalette: SOUNDS[G.sound] || SOUNDS.playful,
    paint,
  });
})(window.Reel);
