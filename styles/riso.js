/*!
 * styles/riso.js — a two-ink risograph poster
 * ─────────────────────────────────────────────────────────────────────────────
 * Two drums, two inks, one sheet. Every colour a scene asks for is separated onto the pair: warm colours go to the
 * first ink, cool ones to the second, a light colour is printed as a line screen of its ink (never a tint), and a dark
 * neutral is both inks on top of each other. No key line: a shape is its ink, knocked out of what lies under it and
 * laid down a few points off register, so a sliver of paper shows on one side and an overprint on the other. The
 * sheet is a poster: a flood of the second ink rising from the foot through a coarse screen, a wedge of stripes in a
 * corner, crop marks and the two ink swatches in the margin. The soy ink's grain holds still.
 * Character: Duo, printed in both inks.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, rgba, pts, shapes, rng } = R,
    K = R.kit;

  const P = K.palette({
    paper: '#f4eee1',
    ink: '#16163f',
    accent: '#ff4a8d',
    colors: ['#ff4a8d', '#2447d8', '#ffc21a', '#00a08a', '#16163f', '#ff8c5a'],
  });
  // prettier-ignore
  const OWN = {
    day:   { ground: '#f4eee1', a: '#ff4a8d', b: '#2447d8' },
    warm:  { ground: '#f6ead0', a: '#ff6a2a', b: '#0a7d78' },
    cool:  { ground: '#e6efe9', a: '#ff4a8d', b: '#00857a' },
    night: { ground: '#1a1c66', a: '#ff5fa2', b: '#f4eee1', dark: true },
    soft:  { ground: '#f8e7e4', a: '#ff7a5c', b: '#5846d6' },
    vivid: { ground: '#ffcf33', a: '#f0342c', b: '#1c2bb0' },
  };
  const MIS = [6, -5],
    cur = { M: OWN.day, dark: false };
  const warm = c => {
    const p = R.parseColor(c);
    return p[0] - p[2] > 18;
  };
  /** The two inks of a mood: its own pair, or — under a //@palette — the accent and the mood's hue sunk to an ink. */
  function inksOf(S) {
    const m = K.mood(S, P);
    if (!R.palette) return Object.assign({ key: m.key }, OWN[m.key] || OWN.day);
    if (m.dark) return { key: m.key, ground: K.mx(m.top, P.ink, 0.25), a: K.lift(P.accent, 0.7), b: K.mx(P.paper, '#ffffff', 0.3), dark: true };
    const hue = K.sink(m.hue, 0.5),
      a = K.sink(P.accent, 0.66);
    // two inks must be two colours: a mood whose hue is the accent's takes the palette's darkest slot as its second drum
    const far = (x, y) => {
      const p = R.parseColor(x),
        q = R.parseColor(y);
      return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) > 150;
    };
    return { key: m.key, ground: K.mx(P.paper, m.top, 0.6), a, b: far(hue, a) ? hue : K.sink(P.colors[4], 0.4) };
  }
  /** A scene colour → { ink, screen }: which drum prints it, solid or as a line screen; `both` for a dark neutral. */
  function separate(c) {
    const M = cur.M;
    if (c === M.a || c === M.b) return { ink: c };
    const p = R.parseColor(c),
      chroma = Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2]),
      L = R.lum(c);
    if (chroma < 42) return L < 0.5 ? { ink: M.b, both: !M.dark } : { ink: M.b, screen: true };
    return { ink: warm(c) ? M.a : M.b, screen: L > 0.8 };
  }

  /** One plate: the path filled with an ink (solid, or a 45° line screen), multiplied onto the sheet. */
  function lay(ctx, path, ink, screen, seed) {
    ctx.save();
    ctx.globalCompositeOperation = cur.dark ? 'source-over' : 'multiply';
    path();
    if (screen) K.patFill(ctx, K.lines(ctx, ink, 11, 5.5), PI / 4 + (seed % 2 ? PI / 2 : 0));
    else {
      ctx.fillStyle = ink;
      ctx.fill();
    }
    ctx.restore();
  }
  function print(ctx, path, c, o) {
    const s = separate(c),
      M = cur.M;
    path(); // knocked out of whatever is under it: the sheet shows on the side the plate missed
    ctx.fillStyle = M.ground;
    ctx.fill();
    ctx.save();
    ctx.translate(MIS[0], MIS[1]);
    lay(ctx, path, s.ink, s.screen, o.seed || 1);
    ctx.restore();
    if (s.both) lay(ctx, path, M.a, false, 1);
  }

  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        print(ctx, () => K.path(ctx, Q, o), c, o);
      },
      stroke(ctx, D, o, c, w) {
        const s = separate(c);
        ctx.lineWidth = o.pencil ? w : Math.max(w, 9);
        K.line(ctx, D);
        ctx.strokeStyle = cur.dark ? s.ink : c === P.ink || s.both ? P.ink : s.ink;
        ctx.stroke();
      },
      dot(ctx, x, y, r, o, c) {
        if (r < 9) {
          shapes.circle(ctx, x, y, r);
          ctx.fillStyle = separate(c).ink;
          return ctx.fill();
        }
        print(ctx, () => shapes.circle(ctx, x, y, r), c, o);
      },
    },
    { fill: () => cur.M.a, line: () => (cur.dark ? cur.M.b : P.ink), grow: R.ease.outCubic },
  );

  /** The poster sheet of a mood, printed once: the flood through a coarse screen, the stripes, the printer's marks. */
  const sheet = M =>
    R.sprite(`riso:sheet:${M.key}:${M.ground}:${M.a}:${M.b}:${W}`, W, H, c => {
      const flood = M.dark ? M.a : M.b,
        mode = M.dark ? 'source-over' : 'multiply';
      c.fillStyle = M.ground;
      c.fillRect(0, 0, W, H);
      // the flood: dots of the second ink that swell toward the foot of the sheet until they close
      c.save();
      c.globalCompositeOperation = mode;
      c.fillStyle = flood;
      const gap = 34,
        y0 = H * 0.7;
      c.beginPath();
      for (let row = 0, y = y0; y < H + gap; y += gap * 0.5, row++)
        for (let x = row & 1 ? gap / 2 : 0; x < W + gap; x += gap) {
          const k = clamp((y - y0) / (H * 0.23)),
            r = gap * 0.74 * k * k;
          if (r > 1) {
            c.moveTo(x + r, y);
            c.arc(x, y, r, 0, TAU);
          }
        }
      c.fill();
      // a quarter disc of the first ink in the top corner, off the title, and a wedge of stripes across it
      c.fillStyle = M.dark ? rgba(M.b, 0.9) : M.a;
      c.beginPath();
      c.arc(W + 20, -20, W * 0.2, 0, TAU);
      c.fill();
      c.fillStyle = flood;
      c.save();
      c.translate(0, H * 0.08);
      c.rotate(-0.42);
      for (let i = 0; i < 5; i++) c.fillRect(-200, -260 + i * 30, W * 0.34, 14);
      c.restore();
      c.restore();
      // printer's marks: crop marks in the corners, the two swatches and a registration cross in the left margin
      const ink = M.dark ? M.b : P.ink,
        m = 34;
      c.strokeStyle = ink;
      c.lineWidth = 3;
      c.beginPath();
      for (const [x, y, sx, sy] of [
        [m, m, 1, 1],
        [W - m, H - m, -1, -1],
        [m, H - m, 1, -1],
      ]) {
        c.moveTo(x, y + sy * 34);
        c.lineTo(x, y + sy * 8);
        c.moveTo(x + sx * 34, y);
        c.lineTo(x + sx * 8, y);
      }
      c.stroke();
      c.fillStyle = M.a;
      c.fillRect(m + 14, H * 0.5 - 40, 22, 36);
      c.fillStyle = M.b;
      c.fillRect(m + 14, H * 0.5 + 4, 22, 36);
      c.beginPath();
      c.arc(m + 25, H * 0.5 + 76, 11, 0, TAU);
      c.moveTo(m + 8, H * 0.5 + 76);
      c.lineTo(m + 42, H * 0.5 + 76);
      c.moveTo(m + 25, H * 0.5 + 59);
      c.lineTo(m + 25, H * 0.5 + 93);
      c.stroke();
    });

  const drawDuo = K.mascot({
    paint,
    body: 'dome',
    col: () => ({ body: cur.M.a, belly: null, limb: cur.dark ? cur.M.b : P.ink, arm: cur.M.b, hand: cur.M.b, foot: cur.M.b, ink: cur.dark ? cur.M.ground : P.ink, white: cur.dark ? cur.M.b : cur.M.ground }),
    shadow: false,
    squash: 1.2,
    face: { y: -226, size: 1.3, mouthY: 34 },
    extra(ctx, g, api) {
      api.fill(pts.roundRect(-74, -150, 148, 40, 8, 4), cur.M.b, { smooth: false, seed: 31 }); // a band of the second ink: where they overlap, the third colour
    },
  });

  R.style({
    id: 'riso',
    requires: ['kit'],
    palette: P,
    fonts: { display: 'Rubik', body: 'Rubik' },
    textureMode: 'static',
    contrast: () => (cur.dark ? cur.M.b : P.ink),
    blank: ctx => {
      ctx.fillStyle = P.paper;
      ctx.fillRect(0, 0, W, H);
    },

    background(ctx, S) {
      const M = (cur.M = inksOf(S));
      cur.dark = !!M.dark;
      ctx.drawImage(sheet(M), 0, 0);
    },

    /** Soy ink on uncoated stock: a coarse grain that drops specks of paper out of the ink. It holds still. */
    texture(ctx) {
      K.grain(ctx, { amount: 0.2, dark: cur.dark ? '#000000' : P.ink, light: P.paper, coarse: 2 });
    },

    /** Loose marks in the margins, one ink each: a ring, a cross, a row of dots, a bar — misregistered like the rest. */
    decorate(ctx, S, t) {
      if (S.def.decor === false) return;
      const r = S.rng('riso:marks'),
        M = cur.M,
        T = Math.floor(S.T * 12) / 12;
      for (let i = 0; i < 8; i++) {
        const left = i % 2 === 0,
          x = (left ? r.range(96, 200) : r.range(880, 1010)) * (W / 1080),
          y = r.range(0.3, 0.7) * H,
          kind = r.int(0, 3),
          s = r.range(18, 34),
          ph = r() * TAU,
          k = clamp((t - 0.25 - i * 0.1) / 0.3);
        if (k <= 0) continue;
        ctx.save();
        ctx.translate(x + Math.sin(T * 0.7 + ph) * 6, y + Math.cos(T * 0.6 + ph) * 8);
        ctx.scale(k, k);
        ctx.globalCompositeOperation = cur.dark ? 'source-over' : 'multiply';
        ctx.fillStyle = ctx.strokeStyle = i % 3 ? M.a : M.b;
        ctx.lineWidth = 7;
        ctx.beginPath();
        if (kind === 0) {
          ctx.arc(0, 0, s * 0.7, 0, TAU);
          ctx.stroke();
        } else if (kind === 1) {
          shapes.cross(ctx, 0, 0, s * 1.3);
          ctx.fill();
        } else if (kind === 2) {
          for (let j = 0; j < 3; j++) {
            ctx.moveTo(j * 20 - 14, 0);
            ctx.arc(j * 20 - 20, 0, 6, 0, TAU);
          }
          ctx.fill();
        } else {
          ctx.rotate(-0.4);
          ctx.fillRect(-s, -6, 2 * s, 12);
        }
        ctx.restore();
      }
    },

    character: { name: 'Duo', draw: drawDuo, poses: R.POSES },
    aspects: ['9:16', '16:9', '1:1'], // the frames it draws (//@aspect): the sheet is laid out from W and H

    titleStyle: {
      font: 'display',
      weight: 800,
      size: 118,
      lineHeight: 0.98,
      effect: 'slide',
      stagger: 0.06,
      dur: 0.5,
      color: P.ink,
      accent: P.accent,
      y: 330,
      maxWidth: 900,
      /** Set tight and heavy, printed twice: the word in the dark ink over its own ghost in the other, off register. */
      paint(ctx, w) {
        const M = cur.M,
          top = cur.dark ? M.b : P.ink,
          under = w.em ? M.a : cur.dark ? M.a : M.b;
        ctx.save();
        ctx.globalCompositeOperation = cur.dark ? 'source-over' : 'multiply';
        ctx.fillStyle = under;
        ctx.fillText(w.text, w.x + w.size * 0.07, w.y + w.size * 0.06);
        ctx.restore();
        ctx.fillStyle = top;
        ctx.fillText(w.text, w.x, w.y);
        if (w.em) {
          ctx.fillStyle = top; // a bar under the emphasised word, the full width of it
          ctx.fillRect(w.x, w.y + w.size * 0.42, w.w * clamp(w.k == null ? 1 : w.k), w.size * 0.09);
        }
      },
    },
    captionStyle: { chip: rgba(P.ink, 0.96), color: P.paper, highlight: K.lift(P.accent, 0.72), activeColor: P.ink, weight: 800 },

    transition: { type: 'blinds', duration: 0.75, ease: 'ioQuart', slats: 9 },

    motion: { ease: 'outExpo', enter: 0.45, exit: 0.28, overshoot: 0.06, anticipation: 0, settle: 0, follow: 0.06, twos: 2, stagger: 0.85, entrance: 'stamp', camera: { ease: 'ioQuart', amount: 0.07 } },

    sfxPalette: {
      signature: ['printFeed', 'thud', 'paperRustle'],
      transition: { fx: 'paperRustle', gain: 0.6 },
      title: { fx: 'thud', gain: 0.4 },
      accent: { fx: 'pop', gain: 0.4 },
      reverb: { size: 0.7, wet: 0.06 },
      tone: 0.95,
      mood: 'playful',
    },

    paint,
  });
})(window.Reel);
