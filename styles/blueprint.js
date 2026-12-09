/*!
 * styles/blueprint.js — engineering drawing: white line work on blue paper
 * ─────────────────────────────────────────────────────────────────────────────
 * Everything is drafted, nothing is painted. A shape is an outline with a 45°
 * section hatch and a dimension line under it; a circle gets centre lines; a
 * stroke is a construction line with end ticks. Behind them: mottled blue
 * paper, a metric grid, a ruled frame with ruler ticks and a title block.
 * Character: Tee, a drafted robot.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, rgba, pts, shapes, rng } = R,
    K = R.kit;

  // paper = the line colour, ink = the blue of the sheet; the six colours are pale tints, as on a real print
  const P = K.palette({
    paper: '#f3f8ff',
    ink: '#123f8e',
    accent: '#ffd166',
    colors: ['#ffffff', '#bfe3ff', '#ffe9a8', '#b8f5dd', '#0b2c66', '#d9ccff'],
  });
  const LINE = P.paper,
    HI = R.lift(P.accent, 0.82),
    cur = { ground: P.ink, M: null };
  /** Any colour a scene asks for becomes a pale tint of its hue: the drawing stays a blueprint. */
  const tone = c => K.tint(K.lift(c, 0.82), LINE, 0.5);

  /** Dimension line under a shape: extension lines, arrowheads and a figure. */
  function dimension(ctx, b, c) {
    const y = b.y + b.h + 36,
      x0 = b.x,
      x1 = b.x + b.w;
    ctx.save();
    ctx.globalAlpha *= 0.7;
    ctx.strokeStyle = ctx.fillStyle = c;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, b.y + b.h + 10);
    ctx.lineTo(x0, y + 12);
    ctx.moveTo(x1, b.y + b.h + 10);
    ctx.lineTo(x1, y + 12);
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    for (const [x, s] of [
      [x0, 1],
      [x1, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + s * 18, y - 6);
      ctx.lineTo(x + s * 18, y + 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.font = `400 24px ${R.type.fonts.body}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(String(Math.round(b.w / 20) * 10), b.cx, y - 5); // the width at drawing scale, rounded so it does not flicker
    ctx.restore();
  }

  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        const b = K.box(Q);
        K.path(ctx, Q, o);
        ctx.fillStyle = rgba(cur.ground, 0.82); // the part hides what is behind it, as on a drawing
        ctx.fill();
        K.patFill(ctx, K.lines(ctx, rgba(c, 0.5), 17, 2), PI / 4, b.cx, b.cy);
        ctx.strokeStyle = c;
        ctx.lineWidth = o.char ? 4.5 : 5.5;
        ctx.stroke();
        if (!o.char && b.w > 110 && b.w < 900 && (o.grow == null || o.grow >= 1)) dimension(ctx, b, c);
      },
      stroke(ctx, D, o, c, w) {
        if (o.pencil) {
          ctx.setLineDash([16, 9]);
          ctx.lineWidth = 2.5;
        } else {
          K.line(ctx, D); // the body of the part, faint
          ctx.strokeStyle = rgba(c, 0.13);
          ctx.lineWidth = w;
          ctx.stroke();
          ctx.lineWidth = clamp(w * 0.36, 3.5, 8);
        }
        ctx.strokeStyle = c;
        K.line(ctx, D);
        ctx.stroke();
        ctx.setLineDash([]);
        if (!o.pencil && !o.char && w >= 12) {
          // end ticks, like the terminators of a dimension
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          for (const [q, n] of [
            [D[0], D[1]],
            [D[D.length - 1], D[D.length - 2]],
          ]) {
            const a = Math.atan2(n[1] - q[1], n[0] - q[0]) + PI / 2,
              l = w * 0.9;
            ctx.moveTo(q[0] - Math.cos(a) * l, q[1] - Math.sin(a) * l);
            ctx.lineTo(q[0] + Math.cos(a) * l, q[1] + Math.sin(a) * l);
          }
          ctx.stroke();
        }
      },
      dot(ctx, x, y, r, o, c) {
        shapes.circle(ctx, x, y, r);
        if (r < 9) {
          ctx.fillStyle = c;
          return ctx.fill();
        }
        ctx.fillStyle = rgba(cur.ground, 0.82);
        ctx.fill();
        if (r > 34) K.patFill(ctx, K.lines(ctx, rgba(c, 0.4), 17, 2), -PI / 4, x, y);
        ctx.strokeStyle = c;
        ctx.lineWidth = clamp(2 + r * 0.05, 3, 5.5);
        ctx.stroke();
        if (o.char) return;
        const e = r + clamp(r * 0.4, 10, 30); // centre lines: long dash, short dash
        ctx.lineWidth = 1.8;
        ctx.setLineDash([Math.max(8, r * 0.55), 6, 5, 6]);
        ctx.beginPath();
        ctx.moveTo(x - e, y);
        ctx.lineTo(x + e, y);
        ctx.moveTo(x, y - e);
        ctx.lineTo(x, y + e);
        ctx.stroke();
        ctx.setLineDash([]);
      },
    },
    { fill: () => LINE, line: () => LINE, tone, grow: R.ease.outCubic },
  );

  /** The sheet: unevenly dyed paper, cached. */
  const mottle = () =>
    K.plate('blueprint', (c, w, h) => {
      const r = rng(77);
      for (let i = 0; i < 46; i++) {
        const x = r.range(0, w),
          y = r.range(0, h),
          rad = r.range(180, 520);
        c.fillStyle = R.grad.radial(c, x, y, 0, rad, [r() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,10,40,.09)', 'rgba(0,0,0,0)']);
        c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      c.strokeStyle = 'rgba(255,255,255,.035)'; // fold lines
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(0, h / 2);
      c.lineTo(w, h / 2);
      c.moveTo(w / 2, 0);
      c.lineTo(w / 2, h);
      c.stroke();
    });
  function sheet(ctx, ground) {
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(mottle(), 0, 0, W, H);
    ctx.save(); // metric grid: majors every 200 px with five divisions, centred on the sheet
    ctx.translate(-60, -40);
    ctx.fillStyle = K.pattern(ctx, 'bp:grid:' + LINE, 200, 200, c => {
      c.fillStyle = rgba(LINE, 0.1);
      for (let i = 1; i < 5; i++) {
        c.fillRect(i * 40 - 0.5, 0, 1.5, 200);
        c.fillRect(0, i * 40 - 0.5, 200, 1.5);
      }
      c.fillStyle = rgba(LINE, 0.24);
      c.fillRect(0, 0, 2.5, 200);
      c.fillRect(0, 0, 200, 2.5);
    });
    ctx.fillRect(0, 0, W + 200, H + 200);
    ctx.restore();
    ctx.strokeStyle = rgba(LINE, 0.75); // ruled frame, ruler ticks, title block
    ctx.lineWidth = 2;
    ctx.strokeRect(30, 30, W - 60, H - 60);
    ctx.lineWidth = 4;
    ctx.strokeRect(46, 46, W - 92, H - 92);
    ctx.lineWidth = 2;
    K.ticks(ctx, 46, 46, W - 46, 46, 20, 9);
    K.ticks(ctx, 46, H - 46, 46, 46, 20, 9);
    ctx.strokeRect(W - 46 - 250, H - 46 - 84, 250, 84);
    ctx.beginPath();
    ctx.moveTo(W - 46 - 250, H - 46 - 42);
    ctx.lineTo(W - 46, H - 46 - 42);
    ctx.moveTo(W - 46 - 90, H - 46 - 84);
    ctx.lineTo(W - 46 - 90, H - 46);
    ctx.stroke();
  }

  /** The construction circles about (cx, cy): dashed, long dash short dash. */
  function circles(ctx, cx, cy) {
    ctx.strokeStyle = rgba(LINE, 0.16);
    ctx.lineWidth = 2;
    ctx.setLineDash([22, 10, 4, 10]);
    for (let i = 0; i < 3; i++) {
      shapes.circle(ctx, cx, cy, 250 + i * 150);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  const drawTee = K.mascot({
    paint,
    body: 'box',
    smooth: false,
    col: () => ({ body: LINE, limb: LINE, ink: LINE, white: cur.ground }),
    shadow: false,
    arm: 22,
    hand: 17,
    face: { y: -236, line: 5 },
    extra(ctx, g, api) {
      const ax = g.sway * 70;
      api.line(
        [
          [0, -322],
          [ax * 0.5, -356],
          [ax, -384],
        ],
        LINE,
        8,
      );
      api.dot(ax, -396, 13, HI);
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 3;
      ctx.strokeRect(-50, -150, 100, 56); // chest panel with two screws
      for (const s of [-1, 1]) {
        shapes.circle(ctx, s * 96, -292, 7);
        ctx.stroke();
      }
    },
  });

  R.style({
    id: 'blueprint',
    requires: ['kit'],
    palette: Object.assign({}, P, { ink: LINE, paper: P.ink, white: '#ffffff' }),
    fonts: { display: 'Architects Daughter', body: 'JetBrains Mono' },
    contrast: () => LINE,
    blank: ctx => sheet(ctx, P.ink),

    background(ctx, S) {
      const M = (cur.M = K.mood(S, P));
      cur.ground = M.key === 'night' ? K.mx(P.ink, '#000000', 0.38) : K.mx(P.ink, M.hue, 0.1);
      const T = S.T, // construction geometry turning slowly behind the drawing
        r = S.rng('geo'),
        cx = r.range(240, 840),
        cy = r.range(760, 1240);
      // The sheet and the dashed circles do not move: one plate per ground and centre, painted as they were painted here,
      // then drawn in one go — not three passes over the frame, twice (the border and the moving picture). Where nothing is
      // scaled that is the same frame give or take a level here and there; under a camera the plate is resampled (under a
      // level on average, a few dozen on a hairline's edge). Only the turning lines are drawn live; sheetPlate: false
      // paints the sheet live as before.
      if (this.sheetPlate === false) {
        sheet(ctx, cur.ground);
        circles(ctx, cx, cy);
      } else
        ctx.drawImage(
          R.sprite(`bp:sheet:${cur.ground}:${cx}:${cy}`, W, H, c => (sheet(c, cur.ground), circles(c, cx, cy))),
          0,
          0,
        );
      ctx.fillStyle = cur.ground; // the state the sheet painted here used to leave behind (a block may fill with it)
      ctx.strokeStyle = rgba(LINE, 0.16);
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = T * 0.05 + (i / 6) * PI;
        ctx.moveTo(cx - Math.cos(a) * 760, cy - Math.sin(a) * 760);
        ctx.lineTo(cx + Math.cos(a) * 760, cy + Math.sin(a) * 760);
      }
      ctx.stroke();
    },

    texture(ctx) {
      K.grain(ctx, { amount: 0.07, dark: '#001033', light: '#ffffff' });
      K.vignette(ctx, '#020a26', 0.42);
    },

    /** Registration marks in the corners and a cursor that keeps measuring the sheet. */
    decorate(ctx, S) {
      if (S.def.decor === false) return;
      ctx.strokeStyle = rgba(HI, 0.9);
      ctx.lineWidth = 2.5;
      for (const [x, y] of [
        [92, 92],
        [W - 92, 92],
        [92, H - 92],
      ]) {
        shapes.circle(ctx, x, y, 14);
        ctx.moveTo(x - 26, y);
        ctx.lineTo(x + 26, y);
        ctx.moveTo(x, y - 26);
        ctx.lineTo(x, y + 26);
        ctx.stroke();
      }
      const y = 200 + ((S.T * 60) % (H - 400)); // a set-square mark sliding down the left ruler
      ctx.fillStyle = HI;
      ctx.beginPath();
      ctx.moveTo(46, y);
      ctx.lineTo(70, y - 9);
      ctx.lineTo(70, y + 9);
      ctx.closePath();
      ctx.fill();
    },

    character: { name: 'Tee', draw: drawTee, poses: R.POSES },

    titleStyle: {
      font: 'display',
      weight: 400,
      size: 104,
      lineHeight: 1.12,
      effect: 'slide',
      stagger: 0.07,
      dur: 0.5,
      color: LINE,
      accent: HI,
      y: 330,
      maxWidth: 880,
      /** Hand lettering in white; emphasised words sit on a ruled baseline with end ticks. */
      paint(ctx, w) {
        ctx.fillStyle = w.em ? HI : LINE;
        ctx.fillText(w.text, w.x, w.y);
        if (!w.em) return;
        const y = w.y + w.size * 0.5;
        ctx.strokeStyle = HI;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(w.x, y);
        ctx.lineTo(w.x + w.w * w.k, y);
        ctx.moveTo(w.x, y - 9);
        ctx.lineTo(w.x, y + 9);
        ctx.stroke();
      },
    },
    captionStyle: {
      chip: rgba(K.mx(P.ink, '#000000', 0.5), 0.94),
      color: LINE,
      highlight: HI,
      activeColor: K.mx(P.ink, '#000000', 0.5),
      weight: 700,
    },

    transition: { type: 'scan', duration: 0.9, ease: 'ioCubic', line: LINE, lineWidth: 5 },

    sfxPalette: {
      signature: ['click', 'slide', 'chime'],
      transition: { fx: 'slide', gain: 0.6 },
      title: { fx: 'click', gain: 0.45 },
      accent: { fx: 'chime', gain: 0.4 },
      reverb: { size: 1.3, wet: 0.14 },
      tone: 1,
      mood: 'calm',
    },

    paint,
  });
})(window.Reel);
