//@title Why Is the Sky Blue?
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=playful key=G tempo=120 arp=on sub=on
//
// A style-agnostic scene file: it only uses the shared interface (background
// moods, the declarative `actor`, S.paint, S.ink), so the same ten scenes
// render in every style:
//     python build.py videos/sky.scene.js --style neon --name sky-neon
// It declares no `sfx`, so the director's auto sound design scores it.
(function () {
  'use strict';
  const R = Reel,
    { pts, ease, lerp, clamp, prog, PI, TAU } = R;
  const BLUE = '#3b82f6',
    RED = '#ef4444',
    SUN = '#fbbf24',
    SPECTRUM = ['#ef4444', '#f97316', '#fbbf24', '#22c55e', '#3b82f6', '#8b5cf6'];

  function sun(ctx, S, x, y, r, k, rays = 10) {
    S.paint.dot(ctx, x, y, r * ease.outBack(clamp(k)), { color: SUN });
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * TAU + S.T * 0.15;
      S.paint.stroke(
        ctx,
        [
          [x + Math.cos(a) * r * 1.35, y + Math.sin(a) * r * 1.35],
          [x + Math.cos(a) * r * 1.8, y + Math.sin(a) * r * 1.8],
        ],
        { color: SUN, width: 12, progress: clamp(k * 2 - 1), seed: i },
      );
    }
  }
  function label(ctx, S, text, x, y, size, k, color) {
    if (k <= 0) return;
    ctx.save();
    ctx.translate(x, y);
    const s = lerp(0.7, 1, ease.outBack(clamp(k)));
    ctx.scale(s, s);
    ctx.globalAlpha *= clamp(k * 2);
    ctx.font = `700 ${size}px ${R.type.fonts.display}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color || S.ink;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
  function arrow(ctx, S, x0, y0, x1, y1, k, o) {
    if (k <= 0) return;
    S.paint.stroke(
      ctx,
      [
        [x0, y0],
        [x1, y1],
      ],
      Object.assign({ width: 12 }, o, { progress: clamp(k * 1.3) }),
    );
    const a = Math.atan2(y1 - y0, x1 - x0),
      h = 34 * clamp((k - 0.7) / 0.3);
    if (h > 0)
      for (const s of [-1, 1])
        S.paint.stroke(
          ctx,
          [
            [x1, y1],
            [x1 - Math.cos(a + s * 0.55) * h, y1 - Math.sin(a + s * 0.55) * h],
          ],
          Object.assign({ width: 12 }, o, { seed: 9 + s }),
        );
  }
  const wave = (x0, x1, y, amp, len, ph) => pts.wave(x0, y, x1, amp, len, ph, 64);

  Reel.video({
    titles: [
      'Why is the sky *blue?*',
      'Sunlight looks *white.*',
      'But it hides *every colour.*',
      'Light travels in *waves.*',
      'The air is full of *tiny molecules.*',
      'Blue waves *bounce* off them.',
      'So why are sunsets *red?*',
      'At dusk, light crosses *more air.*',
      'Every sky is light, *sorted by air.*',
      'Look up. That is *physics.*',
    ],
    scenes: [
      {
        bg: 'day',
        actor: {
          pose: [
            [0, 'idle'],
            [1.6, 'think'],
            [5.6, 'wow'],
          ],
          x: 330,
          y: 1400,
          from: 'left',
        },
        draw(ctx, S) {
          sun(ctx, S, 800, 720, 110, S.seg(0.4, 1.4));
          label(ctx, S, '?', 640, 1010, 220, S.seg(2.2, 2.7), S.pal.accent);
        },
      },
      {
        bg: 'day',
        actor: {
          pose: [
            [0, 'idle'],
            [2, 'point'],
          ],
          x: 250,
          y: 1420,
          scale: 0.8,
        },
        draw(ctx, S) {
          for (let i = 0; i < 9; i++) {
            const a = -0.3 + i * 0.36,
              k = S.seg(1.2 + i * 0.08, 2.2 + i * 0.08, 'outCubic');
            S.paint.stroke(
              ctx,
              [
                [640 + Math.cos(a) * 190, 820 + Math.sin(a) * 190],
                [640 + Math.cos(a) * 470, 820 + Math.sin(a) * 470],
              ],
              { color: S.pal.white, width: 20, progress: k, seed: i },
            );
          }
          sun(ctx, S, 640, 820, 150, S.seg(0.4, 1.3), 0);
        },
      },
      {
        bg: 'soft',
        actor: {
          pose: [
            [0, 'think'],
            [3.4, 'wow'],
          ],
          x: 240,
          y: 1440,
          scale: 0.75,
        },
        draw(ctx, S) {
          S.paint.stroke(
            ctx,
            [
              [60, 930],
              [470, 930],
            ],
            { color: S.pal.white, width: 26, progress: S.seg(0.6, 1.5, 'outCubic') },
          );
          SPECTRUM.forEach((c, i) =>
            S.paint.stroke(
              ctx,
              [
                [610, 930],
                [1010, 760 + i * 72],
              ],
              { color: c, width: 20, progress: S.seg(2.0 + i * 0.14, 3.0 + i * 0.14, 'outCubic'), seed: i },
            ),
          );
          S.paint.fill(
            ctx,
            [
              [540, 760],
              [690, 1040],
              [390, 1040],
            ],
            { color: S.pal.list[4], grow: S.seg(0.9, 1.6), seed: 3 },
          );
        },
      },
      {
        bg: 'cool',
        actor: {
          pose: [
            [0, 'idle'],
            [2.4, 'point'],
          ],
          x: 820,
          y: 1440,
          scale: 0.75,
          flip: true,
          from: 'right',
        },
        draw(ctx, S) {
          S.paint.stroke(ctx, wave(90, 990, 800, 64, 330, -S.t * 3), { color: RED, width: 18, progress: S.seg(0.6, 1.8, 'outCubic') });
          S.paint.stroke(ctx, wave(90, 990, 1060, 44, 130, -S.t * 7), { color: BLUE, width: 18, progress: S.seg(1.8, 3.0, 'outCubic'), seed: 2 });
          label(ctx, S, 'long', 200, 660, 70, S.seg(1.6, 2.0), RED);
          label(ctx, S, 'short', 210, 1180, 70, S.seg(2.9, 3.3), BLUE);
        },
      },
      {
        bg: 'day',
        actor: {
          pose: [
            [0, 'idle'],
            [3, 'think'],
          ],
          x: 540,
          y: 1440,
          scale: 0.7,
        },
        draw(ctx, S) {
          const r = S.rng('air');
          for (let i = 0; i < 28; i++) {
            const x = r.range(110, 970),
              y = r.range(600, 1130),
              rad = r.range(12, 26),
              c = r.pick(S.pal.list),
              ph = r() * 9,
              k = S.seg(0.6 + i * 0.07, 1.0 + i * 0.07, 'outBack');
            S.paint.dot(ctx, x + R.noise.wob(S.T * 0.5 + ph, i) * 40, y + R.noise.wob(S.T * 0.5 + ph, i + 99) * 40, rad * k, { color: c, seed: i });
          }
        },
      },
      {
        bg: 'day',
        actor: {
          pose: [
            [0, 'idle'],
            [3.2, 'wow'],
          ],
          x: 220,
          y: 1440,
          scale: 0.72,
        },
        draw(ctx, S) {
          S.paint.stroke(ctx, wave(60, 470, 900, 40, 120, -S.t * 8), { color: BLUE, width: 16, progress: S.seg(0.6, 1.6, 'outCubic') });
          S.paint.stroke(ctx, wave(60, 1020, 1190, 56, 320, -S.t * 3), { color: RED, width: 16, progress: S.seg(0.8, 2.4, 'outCubic'), seed: 2 });
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * TAU + 0.3,
              k = S.seg(2.0 + i * 0.07, 2.6 + i * 0.07, 'outCubic');
            arrow(ctx, S, 560 + Math.cos(a) * 110, 900 + Math.sin(a) * 110, 560 + Math.cos(a) * 250, 900 + Math.sin(a) * 250, k, {
              color: BLUE,
              seed: i,
            });
          }
          S.paint.dot(ctx, 560, 900, 78 * S.seg(0.4, 1.0, 'outBack') * (1 + 0.06 * Math.sin(S.t * 9) * S.seg(1.6, 2.0)), { color: S.pal.list[3] });
        },
      },
      {
        bg: 'vivid',
        actor: {
          pose: [
            [0, 'think'],
            [4.5, 'point'],
          ],
          x: 260,
          y: 1440,
          scale: 0.8,
        },
        draw(ctx, S) {
          [
            [820, '#fb7185', 22],
            [900, '#f97316', 30],
            [990, '#ef4444', 38],
          ].forEach(([y, c, w], i) =>
            S.paint.stroke(
              ctx,
              [
                [-40, y],
                [540, y - 24],
                [1120, y],
              ],
              { color: c, width: w, progress: S.seg(0.8 + i * 0.25, 2.2 + i * 0.25, 'ioCubic'), seed: i, alpha: 0.85 },
            ),
          );
          sun(ctx, S, 720, lerp(760, 1040, S.seg(0.5, 6.5, 'ioSine')), 150, S.seg(0.3, 1.2), 12);
        },
      },
      {
        bg: 'warm',
        actor: {
          pose: [
            [0, 'idle'],
            [3, 'point'],
          ],
          x: 200,
          y: 1470,
          scale: 0.6,
          front: true,
        },
        draw(ctx, S) {
          S.paint.stroke(ctx, pts.arc(540, 2330, 1150, -PI * 0.78, -PI * 0.22, 40), {
            color: BLUE,
            width: 44,
            alpha: 0.35,
            progress: S.seg(0.5, 1.5, 'outCubic'),
            seed: 4,
          });
          S.paint.fill(ctx, pts.circle(540, 2330, 1000, 72), { color: S.pal.list[3], grow: S.seg(0.2, 1.0), cy: 1500, seed: 5 });
          arrow(ctx, S, 540, 700, 540, 1290, S.seg(1.6, 2.4, 'outCubic'), { color: SUN, width: 16 });
          arrow(ctx, S, 1040, 1370, 600, 1322, S.seg(3.0, 4.2, 'outCubic'), { color: RED, width: 16, seed: 2 });
          for (let i = 0; i < 7; i++) {
            const k = S.seg(4.0 + i * 0.12, 4.9 + i * 0.12, 'outCubic'),
              x = 990 - i * 58;
            S.paint.dot(ctx, x, 1360 - k * (90 + i * 14), 13 * clamp(k * 3), { color: BLUE, alpha: 1 - k * 0.5, seed: i });
          }
          S.paint.dot(ctx, 540, 1318, 20 * S.seg(1.0, 1.4, 'outBack'), { color: S.pal.accent });
          label(ctx, S, 'noon', 640, 980, 60, S.seg(2.3, 2.7));
          label(ctx, S, 'dusk', 900, 1250, 60, S.seg(4.1, 4.5), RED);
        },
      },
      {
        bg: 'day',
        actor: {
          pose: [
            [0, 'idle'],
            [2.2, 'wow'],
            [4.4, 'cheer'],
          ],
          x: 540,
          y: 1440,
          scale: 0.85,
        },
        draw(ctx, S) {
          SPECTRUM.forEach((c, i) =>
            S.paint.stroke(ctx, pts.arc(540, 1250, 470 - i * 36, -PI, 0, 40), {
              color: c,
              width: 30,
              progress: S.seg(0.6 + i * 0.12, 2.2 + i * 0.12, 'ioCubic'),
              seed: i,
            }),
          );
          sun(ctx, S, 860, 640, 80, S.seg(0.3, 1.1));
        },
      },
      {
        bg: 'night',
        actor: {
          pose: [
            [0, 'idle'],
            [2.5, 'wave'],
          ],
          x: 540,
          y: 1400,
          scale: 1,
        },
        draw(ctx, S) {
          const r = S.rng('stars');
          for (let i = 0; i < 46; i++) {
            const x = r.range(60, 1020),
              y = r.range(480, 1150),
              rad = r.range(3, 8),
              ph = r() * TAU;
            S.paint.dot(ctx, x, y, rad * S.seg(0.3 + i * 0.03, 0.7 + i * 0.03, 'outBack') * (0.75 + 0.25 * Math.sin(S.T * 2.4 + ph)), {
              color: S.pal.white,
              shadow: false,
              seed: i,
            });
          }
          S.paint.fill(ctx, pts.moon(820, 680, 100, 0.5, 28), { color: SUN, grow: S.seg(0.6, 1.3), seed: 2 });
        },
      },
    ],
    captions: Reel.cues([
      [0.8, 3.2, 'Why is the sky blue?'],
      [8.8, 11.6, 'Sunlight looks white to us.'],
      [16.8, 20.2, 'But white light is every colour at once.'],
      [24.8, 28.4, 'Each colour travels as a wave of its own size.'],
      [32.8, 36.2, 'The air is crowded with tiny molecules.'],
      [40.8, 44.6, 'Short blue waves bounce off them in every direction.'],
      [48.9, 52.0, 'Then why do sunsets turn red?'],
      [56.8, 61.0, 'At dusk the light crosses far more air, and the blue is scattered away.'],
      [64.8, 68.4, 'Every sky you see is sunlight, sorted by air.'],
      [72.8, 76.0, 'So look up. That is physics.'],
    ]),
  });
})();
