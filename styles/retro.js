/*!
 * styles/retro.js — mid-century print
 * ─────────────────────────────────────────────────────────────────────────────
 *   limited palette   any colour a scene asks for is snapped to the nearest of
 *                     six spot inks — everything is "printed" from the same set.
 *   plates            each shape is a colour plate laid down slightly off
 *                     register, overprinted (multiply), with a rough black key
 *                     line on top where it belongs.
 *   halftone          shading is a rotated screen of dots, never a gradient.
 *   on twos           the style's own motion steps at 12 fps. The paper grain
 *                     holds still (it is the sheet the print lies on);
 *                     //@texture live re-seats it on the same beat, as film weave.
 * Character: Dot, a geometric mascot.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, ease, rng, noise, sprite, rgba, pts, shapes, trace, spline, bbox } = R;

  // //@palette — the video's colours as the print shop's spot inks: five of its slots (each a touch duller, as ink soaks
  // into uncoated stock), its ink as the key plate and its paper, yellowed a little, as the sheet; a ground per mood. The
  // plates, the screens, the misregistration and the twos stay retro's own.
  const VP = R.palette,
    mxp = (a, b, k) => R.hex(R.mix(a, b, k)),
    spot = c => mxp(c, '#8a7f6a', 0.12);
  const INK = VP ? VP.ink : '#2d2a26',
    CREAM = VP ? mxp(VP.white, '#fbf4e4', 0.4) : '#fbf4e4';
  const PAL = {
    ink: INK,
    paper: VP ? mxp(VP.paper, '#f2e6cf', 0.35) : '#f2e6cf',
    white: CREAM,
    accent: VP ? spot(VP.accent) : '#d9482b',
    orange: VP ? spot(VP.accent) : '#d9482b',
    teal: VP ? spot(VP.colors[VP.colors[0] === VP.accent ? 1 : 0]) : '#2a8f8a',
    mustard: VP ? spot(VP.colors[2]) : '#e0a526',
    navy: VP ? spot(VP.colors[4]) : '#27405a',
    olive: VP ? spot(VP.colors[3]) : '#7a8b3c',
  };
  PAL.list = [PAL.orange, PAL.teal, PAL.mustard, PAL.navy, PAL.olive, PAL.orange];
  const INKS = [PAL.orange, PAL.teal, PAL.mustard, PAL.navy, PAL.olive, INK, CREAM];
  // prettier-ignore
  const MOODS = {
    day:   { bg: '#f2e6cf', a: PAL.teal, b: PAL.mustard },
    warm:  { bg: '#f0d9a8', a: PAL.orange, b: PAL.teal },
    cool:  { bg: '#dfe8d8', a: PAL.navy, b: PAL.teal },
    night: { bg: '#27405a', a: PAL.mustard, b: PAL.orange, dark: true },
    soft:  { bg: '#f3e1d2', a: PAL.olive, b: PAL.orange },
    vivid: { bg: '#e0a526', a: PAL.orange, b: CREAM },
  };
  if (VP)
    for (const k in MOODS) {
      const dark = R.lum(VP.moods[k][0]) < 0.5;
      MOODS[k].bg = dark ? VP.moods[k][0] : mxp(VP.moods[k][0], '#f2e6cf', 0.25);
      MOODS[k].dark = dark;
      if (dark) MOODS[k].a = R.lift(MOODS[k].a, 0.7);
      // the two background plates are printed as tints of the ground (a screen of the ink, not the solid): a label over
      // them still reads
      const M = MOODS[k];
      M.sa = dark ? mxp(M.bg, M.a, 0.2) : mxp(M.bg, M.a, 0.3);
      M.sb = dark ? mxp(M.bg, M.b, 0.16) : mxp(M.bg, M.b === CREAM ? '#ffffff' : M.b, 0.34);
      M.sa = R.readable(M.sa, M.bg, dark ? CREAM : INK, 9);
      M.sb = R.readable(M.sb, M.bg, dark ? CREAM : INK, 9);
      if (!dark) {
        // on a light ground the disc is printed in multiply: judge the colour it prints, the plate times the ground
        const g = R.parseColor(M.bg),
          printed = c => R.hex(R.parseColor(c).slice(0, 3).map((v, i) => Math.round((v * g[i]) / 255)));
        for (let i = 0; i < 40 && R.contrast(INK, printed(M.sb)) < 9; i++) M.sb = mxp(M.sb, '#ffffff', 0.08);
      }
      INKS.push(M.sa, M.sb);
    }
  const cur = { dark: false, M: MOODS.day },
    MIS = [5, -4],
    q = t => Math.floor(t * 12) / 12;

  const snapped = new Map();
  /** Nearest spot ink — the whole style prints from one small set. */
  function snap(c) {
    let v = snapped.get(c);
    if (v) return v;
    const p = R.parseColor(c);
    let bd = Infinity;
    for (const k of INKS) {
      const s = R.parseColor(k),
        d = 0.3 * (p[0] - s[0]) ** 2 + 0.59 * (p[1] - s[1]) ** 2 + 0.11 * (p[2] - s[2]) ** 2;
      if (d < bd) {
        bd = d;
        v = k;
      }
    }
    snapped.set(c, v);
    return v;
  }
  /** Halftone screen as a repeating pattern, rotated 30°. */
  const screens = new WeakMap();
  function screen(ctx, color) {
    let m = screens.get(ctx);
    if (!m) screens.set(ctx, (m = new Map()));
    let p = m.get(color);
    if (!p) {
      p = ctx.createPattern(
        sprite('retro:dots:' + color, 18, 18, c => {
          c.fillStyle = color;
          c.beginPath();
          c.arc(9, 9, 4.6, 0, TAU);
          c.fill();
        }),
        'repeat',
      );
      if (p.setTransform && typeof DOMMatrix !== 'undefined') p.setTransform(new DOMMatrix().rotate(30));
      m.set(color, p);
    }
    return p;
  }
  /** Slightly uneven key line: the plate was cut by hand. */
  const rough = (P, seed) => P.map((p, i) => [p[0] + (noise.n1(i * 0.7, seed) - 0.5) * 2.4, p[1] + (noise.n1(i * 0.7 + 40, seed) - 0.5) * 2.4]);

  /** paint.fill — colour plate (off register) + halftone shade + key line. */
  function fill(ctx, P, o = {}) {
    const g = o.grow == null ? 1 : clamp(o.grow);
    if (g <= 0 || P.length < 3) return;
    const b = bbox(P),
      cx = o.cx == null ? b[0] + b[2] / 2 : o.cx,
      cy = o.cy == null ? b[1] + b[3] / 2 : o.cy,
      k = g < 1 ? ease.outBack(Math.round(g * 6) / 6) : 1,
      col = snap(o.color || PAL.orange);
    ctx.save();
    ctx.globalAlpha *= o.alpha == null ? 1 : clamp(o.alpha);
    if (k !== 1) {
      ctx.translate(cx, cy);
      ctx.scale(k, k);
      ctx.translate(-cx, -cy);
    }
    ctx.save();
    ctx.globalCompositeOperation = cur.dark || col === CREAM ? 'source-over' : 'multiply';
    ctx.translate(MIS[0], MIS[1]);
    ctx.fillStyle = col;
    trace(ctx, P, true, o.smooth);
    ctx.fill();
    if (o.shade !== false && b[2] > 70 && b[3] > 70) {
      // a screen of dots across the lower right
      ctx.clip();
      ctx.fillStyle = screen(ctx, col === INK ? CREAM : INK);
      ctx.globalAlpha *= 0.3;
      ctx.beginPath();
      ctx.moveTo(b[0] + b[2] * 0.3, b[1] + b[3] + 10);
      ctx.lineTo(b[0] + b[2] + 10, b[1] + b[3] * 0.3);
      ctx.lineTo(b[0] + b[2] + 10, b[1] + b[3] + 10);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    if (o.line !== 0) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = o.line || 5;
      ctx.strokeStyle = cur.dark ? CREAM : INK;
      trace(ctx, rough(P, o.seed | 0), true, o.smooth);
      ctx.stroke();
    }
    ctx.restore();
  }
  /** paint.stroke — a printed rule: colour underneath, off register, when it is not black. */
  function stroke(ctx, P, o = {}) {
    const k = o.progress == null ? 1 : clamp(o.progress);
    if (k <= 0 || P.length < 2) return;
    const d = spline.sample(P, !!o.closed, 10),
      part = k < 1 ? spline.trim(d, 0, Math.ceil(k * 8) / 8) : d; // draws on in steps
    if (part.length < 2) return;
    const col = snap(o.color || INK),
      w = o.pencil ? 3 : o.width || 12;
    ctx.save();
    ctx.globalAlpha *= o.alpha == null ? 1 : clamp(o.alpha);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.lineWidth = w;
    if (col === INK || col === CREAM) {
      ctx.strokeStyle = cur.dark ? CREAM : INK;
      trace(ctx, part, false);
      ctx.stroke();
    } else {
      ctx.save();
      ctx.globalCompositeOperation = cur.dark ? 'source-over' : 'multiply';
      ctx.translate(MIS[0] * 0.6, MIS[1] * 0.6);
      ctx.strokeStyle = col;
      trace(ctx, part, false);
      ctx.stroke();
      ctx.restore();
      if (w > 9) {
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = cur.dark ? CREAM : INK;
        ctx.translate(0, -w / 2);
        trace(ctx, part, false);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  function dot(ctx, x, y, r, o = {}) {
    if (r <= 0) return;
    const col = snap(o.color || PAL.orange);
    ctx.save();
    ctx.globalAlpha *= o.alpha == null ? 1 : clamp(o.alpha);
    ctx.save();
    ctx.globalCompositeOperation = cur.dark || col === CREAM ? 'source-over' : 'multiply';
    ctx.fillStyle = col;
    shapes.circle(ctx, x + MIS[0] * 0.7, y + MIS[1] * 0.7, r);
    ctx.fill();
    ctx.restore();
    if (r > 9) {
      ctx.lineWidth = Math.min(5, r * 0.22);
      ctx.strokeStyle = cur.dark ? CREAM : INK;
      shapes.circle(ctx, x, y, r);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ── Dot ──────────────────────────────────────────────────────────────────
  const POSES = R.POSES,
    GEO = { sx: 74, sy: -236, upper: 66, lower: 60 },
    BODY = [
      [-66, -256],
      [66, -256],
      [104, -100],
      [-104, -100],
    ],
    HEAD = pts.circle(0, -322, 76, 36);
  function drawDot(ctx, pose, t) {
    const tq = q(t),
      g = R.rig(POSES, pose, tq, GEO),
      p = g.p,
      line = cur.dark ? CREAM : INK;
    ctx.save();
    ctx.translate(0, -g.lift);
    ctx.rotate(g.tilt);
    ctx.scale(1 + g.squash, 1 - g.squash);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = line;
    ctx.fillStyle = line;
    for (const s of [-1, 1]) {
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(s * 36, -100);
      ctx.lineTo(s * 40, -12);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(s * 52, -8, 26, 11, 0, 0, TAU);
      ctx.fill();
    }
    fill(ctx, BODY, { color: CREAM, line: 0, shade: false }); // knock-out: the mascot prints on clean paper, not over the backdrop
    fill(ctx, BODY, { color: PAL.teal, seed: 2 });
    for (const a of g.arms) {
      ctx.strokeStyle = line;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(a.ex, a.ey);
      ctx.lineTo(a.hx, a.hy);
      ctx.stroke();
      dot(ctx, a.hx, a.hy, 19, { color: PAL.orange });
    }
    fill(ctx, HEAD, { color: CREAM, line: 0, shade: false });
    fill(ctx, HEAD, { color: PAL.mustard, seed: 3 });
    const ax = g.sway * 40; // sputnik antenna
    ctx.strokeStyle = line;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, -398);
    ctx.lineTo(ax, -440);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * PI + tq * 0.8;
      ctx.beginPath();
      ctx.moveTo(ax - Math.cos(a) * 16, -448 - Math.sin(a) * 16);
      ctx.lineTo(ax + Math.cos(a) * 16, -448 + Math.sin(a) * 16);
      ctx.stroke();
    }
    dot(ctx, -48, -300, 15, { color: PAL.orange, alpha: p.blush });
    dot(ctx, 48, -300, 15, { color: PAL.orange, alpha: p.blush });
    R.face(ctx, g, { x: 0, y: -332, eye: 27, size: 1.08, ink: INK, white: CREAM, tongue: PAL.orange, mouthY: 30 });
    ctx.restore();
  }

  /**
   * The paper grain, multiplied over the frame: one sprite, seated at the n-th of its weave positions, at `alpha` of its
   * strength. Seat 0 at alpha 1 is the sheet at rest; seat floor(t * 12) is the weave.
   */
  function grain(ctx, n, alpha) {
    if (!(alpha > 0)) return;
    const g = sprite('retro:grain', W + 96, H + 96, (c, w, h) => {
      const tile = sprite('retro:grain:tile', 256, 256, tc => {
        const img = tc.createImageData(256, 256),
          d = img.data,
          r = rng(9);
        for (let i = 0; i < d.length; i += 4) {
          const v = 255 - Math.pow(r(), 2.6) * 72;
          d[i] = v;
          d[i + 1] = v * 0.99;
          d[i + 2] = v * 0.95;
          d[i + 3] = 255;
        }
        tc.putImageData(img, 0, 0);
      });
      c.fillStyle = c.createPattern(tile, 'repeat');
      c.fillRect(0, 0, w, h);
    });
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(g, -Math.floor(noise.hash(n, 1, 0, 3) * 96), -Math.floor(noise.hash(n, 2, 0, 3) * 96));
  }

  R.style({
    id: 'retro',
    palette: PAL,
    fonts: { display: 'Bebas Neue', body: 'DM Serif Display' },
    moods: MOODS,
    contrast: () => (cur.dark ? CREAM : INK),

    /** Sunburst, a halftone sun, a boomerang, a horizon band and atomic stars. */
    background(ctx, S) {
      const def = S.def.bg,
        M = (cur.M = Object.assign({}, MOODS[(def && def.mood) || def] || MOODS.day, def && typeof def === 'object' ? def : null)),
        tq = q(S.T),
        r = S.rng('bg'),
        blend = M.dark ? 'source-over' : 'multiply';
      cur.dark = !!M.dark;
      ctx.fillStyle = M.bg;
      ctx.fillRect(0, 0, W, H);
      const ox = r.range(300, 780),
        a0 = tq * 0.06; // sunburst wedges turning on twos
      ctx.fillStyle = rgba(M.a, M.dark ? 0.16 : 0.11);
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = a0 + (i / 12) * TAU;
        ctx.moveTo(ox, 1500);
        ctx.lineTo(ox + Math.cos(a) * 2600, 1500 + Math.sin(a) * 2600);
        ctx.lineTo(ox + Math.cos(a + TAU / 24) * 2600, 1500 + Math.sin(a + TAU / 24) * 2600);
        ctx.closePath();
      }
      ctx.fill();
      const sx = r.range(660, 860),
        sy = r.range(620, 780);
      fill(ctx, pts.circle(sx, sy, 190, 48), { color: M.sb || M.b, line: 0, seed: 1 });
      ctx.save();
      ctx.globalCompositeOperation = M.sa ? 'source-over' : blend;
      ctx.fillStyle = M.sa || M.a;
      ctx.globalAlpha = 0.85;
      R.blob(ctx, r.range(120, 300), r.range(880, 1100), 210, { seed: S.seed('boom'), wobble: 0.5, points: 5, sx: 1.5, sy: 0.7, rot: -0.5 });
      ctx.fill();
      ctx.globalCompositeOperation = blend;
      ctx.fillStyle = M.a;
      ctx.fillRect(0, 1500 + MIS[1], W, H - 1500); // ground plate
      ctx.restore();
      ctx.strokeStyle = M.dark ? CREAM : INK;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-10, 1500);
      ctx.lineTo(W + 10, 1500);
      ctx.stroke();
      ctx.lineCap = 'round';
      ctx.lineWidth = 4;
      for (let i = 0; i < 6; i++) {
        // atomic starbursts that blink on the beat
        const x = r.range(80, 1000),
          y = r.range(480, 1380),
          size = r.range(14, 34),
          tw = noise.hash(i, Math.floor(tq * 2), 3, 7) > 0.3 ? 1 : 0.55;
        ctx.beginPath();
        for (let j = 0; j < 4; j++) {
          const a = (j / 4) * PI + 0.2,
            len = size * tw * (j % 2 ? 0.6 : 1);
          ctx.moveTo(x - Math.cos(a) * len, y - Math.sin(a) * len);
          ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        }
        ctx.stroke();
      }
    },

    // The paper grain is what this style IS, so by default it holds still (//@texture static): the print lies on one
    // sheet, and a video encoder pays for the grain once. Re-seating it twelve times a second — film weave — is the
    // accent: every re-seat changes all two million pixels, about ten times the bitrate of the same scene on still
    // paper. //@texture live (or a scene's `texture: 'live'` / `{ accent, from, to }`) asks for it on purpose.
    textureMode: 'static',
    /** The sheet at rest: the grain exactly where the weave has it at t = 0. It steps back by what the accent takes over. */
    identity(ctx, env) {
      grain(ctx, 0, 1 - env.amount);
    },
    /** Film weave: the grain re-seats itself twelve times a second. At amount 1 this is the whole grain, as it always was. */
    accent(ctx, t, amount) {
      grain(ctx, Math.floor(t * 12), amount);
    },
    /** The classic entry point (the engine draws identity + accent instead): the full weave at time t. */
    texture(ctx, t) {
      grain(ctx, Math.floor(t * 12), 1);
    },

    /** Orbit rings and a satellite — pure atomic-age garnish. */
    decorate(ctx, S) {
      if (S.def.decor === false) return;
      const tq = q(S.T),
        r = S.rng('orbit'),
        x = r() < 0.5 ? r.range(120, 240) : r.range(840, 960),
        y = r.range(620, 1300),
        line = cur.dark ? CREAM : INK;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.5);
      ctx.strokeStyle = line;
      ctx.lineWidth = 3;
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.ellipse(0, 0, 92, 32, i * 1.05, 0, TAU);
        ctx.stroke();
      }
      const a = tq * 1.6;
      dot(ctx, Math.cos(a) * 92, Math.sin(a) * 32, 11, { color: PAL.orange });
      dot(ctx, 0, 0, 16, { color: cur.M.b });
      ctx.restore();
    },

    character: { name: 'Dot', draw: drawDot, poses: POSES },

    titleStyle: {
      font: 'display',
      weight: 400,
      size: 136,
      lineHeight: 0.98,
      tracking: 0.015,
      effect: 'slide',
      stagger: 0.085,
      dur: 0.42,
      color: INK,
      accent: PAL.accent,
      y: 330,
      maxWidth: 900,
      /** Two plates: a colour pass off register under the black key. */
      paint(ctx, w) {
        ctx.save();
        ctx.globalCompositeOperation = cur.dark ? 'source-over' : 'multiply';
        ctx.fillStyle = w.em ? PAL.accent : cur.M.a;
        ctx.fillText(w.text, w.x + 7, w.y + 6);
        ctx.restore();
        ctx.fillStyle = cur.dark ? CREAM : INK;
        ctx.fillText(w.text, w.x, w.y);
        if (w.em) {
          ctx.fillStyle = cur.dark ? CREAM : INK;
          ctx.fillRect(w.x, w.y + w.size * 0.4, w.w * Math.min(1, w.k * 1.5), 7);
        }
      },
    },
    captionStyle: { chip: 'rgba(45,42,38,.94)', color: CREAM, highlight: PAL.mustard, activeColor: INK, radius: 6 },

    transition: {
      type: 'wipe',
      duration: 0.9,
      ease: 'ioQuad',
      /** Halftone wipe: a screen of dots swells until the new scene has printed through. */
      render(ctx, B, env) {
        const k = Math.round(env.k * 14) / 14,
          sp = 58;
        R.reveal(
          ctx,
          B,
          env,
          m => {
            let any = false;
            m.fillStyle = '#000';
            m.beginPath();
            for (let y = 0, row = 0; y <= H + sp; y += sp * 0.866, row++)
              for (let x = row & 1 ? sp / 2 : 0; x <= W + sp; x += sp) {
                const d = (x / W) * 0.55 + (y / H) * 0.45,
                  rr = sp * 0.82 * clamp((k * 1.9 - d) / 0.9);
                if (rr > 0.5) {
                  m.moveTo(x + rr, y);
                  m.arc(x, y, rr, 0, TAU);
                  any = true;
                }
              }
            m.fill();
            return any; // false: no dot has printed yet — the old scene stays whole (an empty fill would show all of the new one)
          },
          { single: true },
        );
      },
    },

    sfxPalette: {
      signature: ['crackle', 'shutter', 'click'],
      transition: { fx: 'shutter', gain: 0.8 },
      title: { fx: 'click', gain: 0.5 },
      accent: { fx: 'crackle', gain: 0.5 },
      reverb: { size: 0.9, wet: 0.08 },
      tone: -3,
      mood: 'playful',
    },

    paint: { fill, stroke, dot, snap },
  });
})(window.Reel);
