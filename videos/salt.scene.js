//@title Why Is the Ocean Salty?
//@bg #0b1b2b
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=playful key=A tempo=96 arp=on sub=on
//@scenes 12
//@sceneDuration 7.5
//
// A twelve-scene, 90-second video (12 × 7.5 s). It declares no `sfx`, so the
// director scores it from its twelve-beat arc; the `beats` block below adjusts
// two of those beats by id. Style-agnostic, like sky.scene.js:
//     python build.py videos/salt.scene.js --style glossy
(function () {
  'use strict';
  const R = Reel,
    { pts, ease, lerp, clamp, PI, TAU } = R,
    SD = R.SCENE_DUR; // seconds per scene, from //@sceneDuration
  const SEA = '#2563eb',
    DEEP = '#1e3a8a',
    ROCK = '#8b7355',
    SALT = '#ffffff',
    RAIN = '#60a5fa',
    SUN = '#fbbf24',
    HOT = '#f97316';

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
    S.paint.fill(ctx, pts.arrow(x0, y0, lerp(x0, x1, clamp(k)), lerp(y0, y1, clamp(k)), 44, 16), Object.assign({ color: S.pal.accent }, o));
  }
  /** The sea: a body of water down to the bottom of the frame, with a slow travelling wave for a surface. */
  /** The sea fills the frame below a rolling surface; `k` raises the water from the bottom edge to yTop. */
  function sea(ctx, S, yTop, k, color, seed) {
    const top = pts.wave(-40, lerp(1960, yTop, ease.outCubic(clamp(k))), 1120, 16, 360, S.T * 0.8, 28);
    S.paint.fill(
      ctx,
      top.concat([
        [1120, 1960],
        [-40, 1960],
      ]),
      { color: color || SEA, seed: seed || 1 },
    );
  }
  /** Ground that rises into place from the bottom edge: a hill whose crest ends up at yTop. */
  function bed(ctx, S, yTop, k, color, seed) {
    const y = lerp(1960, yTop, ease.outCubic(clamp(k)));
    S.paint.fill(ctx, pts.hill(-40, 1120, y, 40, y + 760, 7), { color, seed });
  }
  /** Salt as a scatter of white grains inside a rectangle; `k` reveals them one by one. */
  function grains(ctx, S, x0, y0, x1, y1, n, k, name, color) {
    const r = S.rng(name);
    for (let i = 0; i < n; i++) {
      const x = r.range(x0, x1),
        y = r.range(y0, y1),
        g = clamp(k * n - i);
      if (g > 0) S.paint.dot(ctx, x, y, r.range(7, 12) * ease.outBack(clamp(g)), { color: color || SALT, shadow: false, seed: i });
    }
  }
  const mountain = (x, y, w, h) => [
    [x - w / 2, y],
    [x - w * 0.1, y - h],
    [x + w * 0.08, y - h * 0.82],
    [x + w / 2, y],
  ];
  const at = (scene, a, b, text) => [scene * SD + a, scene * SD + b, text];

  Reel.video({
    titles: [
      'Why is the ocean *salty?*',
      'Rivers are *fresh.* The sea is not.',
      'It starts with *rain.*',
      'Rain *dissolves* rock.',
      'Every river carries *a pinch.*',
      'A pinch, times *every river on Earth.*',
      'The sea floor *adds its own.*',
      'Water leaves. *Salt stays.*',
      'So why is it not *getting saltier?*',
      'Salt *leaves* the sea too.',
      'The ocean is rain, rock and *time.*',
      'Taste the sea. *Taste the mountains.*',
    ],
    scenes: [
      {
        bg: 'day',
        actor: {
          pose: [
            [0, 'idle'],
            [1.8, 'think'],
            [5, 'wow'],
          ],
          x: 300,
          y: 1500,
          front: true,
          scale: 0.72,
          from: 'left',
        },
        draw(ctx, S) {
          sea(ctx, S, 1240, S.seg(0.3, 1.2));
          label(ctx, S, '?', 760, 900, 240, S.seg(2.0, 2.5), S.pal.accent);
        },
      },
      {
        bg: 'day',
        actor: {
          pose: [
            [0, 'idle'],
            [2.6, 'point'],
          ],
          x: 200,
          y: 1150,
          scale: 0.6,
        },
        draw(ctx, S) {
          S.paint.fill(ctx, mountain(820, 1100, 620, 460), { color: ROCK, grow: S.seg(0.3, 1.1), cy: 1100, seed: 2 });
          S.paint.stroke(
            ctx,
            [
              [800, 720],
              [720, 900],
              [800, 1040],
              [620, 1250],
            ],
            { color: RAIN, width: 22, progress: S.seg(1.2, 2.6, 'outCubic'), seed: 3 },
          );
          sea(ctx, S, 1260, S.seg(0.5, 1.3));
          label(ctx, S, 'fresh', 540, 960, 58, S.seg(2.6, 3.0), DEEP);
          label(ctx, S, 'salty', 780, 1400, 58, S.seg(3.6, 4.0), SALT);
        },
      },
      {
        bg: 'cool',
        actor: {
          pose: [
            [0, 'idle'],
            [3, 'think'],
          ],
          x: 240,
          y: 1440,
          scale: 0.72,
        },
        draw(ctx, S) {
          S.paint.fill(ctx, pts.cloud(600, 700, 520, 230, 3), { color: S.pal.white, grow: S.seg(0.4, 1.2), seed: 5 });
          for (let i = 0; i < 12; i++) {
            const x = 420 + (i % 6) * 72 + (i > 5 ? 30 : 0),
              k = ((S.t * 0.9 + i * 0.37) % 1) * S.seg(1.2, 1.8);
            if (k > 0) S.paint.fill(ctx, pts.drop(x, 800 + k * 420, 14, 1.5), { color: RAIN, alpha: clamp(4 - k * 4), seed: i });
          }
          label(ctx, S, 'slightly acidic', 620, 1310, 54, S.seg(3.2, 3.7));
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
          y: 1450,
          scale: 0.7,
        },
        draw(ctx, S) {
          S.paint.fill(ctx, mountain(640, 1260, 760, 560), { color: ROCK, grow: S.seg(0.3, 1.1), cy: 1260, seed: 2 });
          for (let i = 0; i < 6; i++) {
            const k = ((S.t * 0.8 + i * 0.4) % 1) * S.seg(1.0, 1.5);
            if (k > 0) S.paint.fill(ctx, pts.drop(560 + i * 34, 560 + k * 200, 12, 1.5), { color: RAIN, alpha: clamp(3 - k * 3), seed: i });
          }
          grains(ctx, S, 520, 820, 760, 1220, 16, S.seg(2.2, 4.6), 'minerals');
          label(ctx, S, 'minerals', 890, 760, 54, S.seg(3.0, 3.4));
        },
      },
      {
        bg: 'soft',
        actor: {
          pose: [
            [0, 'idle'],
            [2.8, 'point'],
          ],
          x: 860,
          y: 1450,
          scale: 0.7,
          flip: true,
          from: 'right',
        },
        draw(ctx, S) {
          const river = [
            [80, 720],
            [330, 820],
            [270, 1000],
            [520, 1120],
            [470, 1300],
          ];
          S.paint.stroke(ctx, river, { color: RAIN, width: 64, progress: S.seg(0.4, 1.8, 'outCubic'), seed: 1 });
          for (let i = 0; i < 5; i++) {
            const k = ((S.t * 0.22 + i * 0.2) % 1) * S.seg(1.8, 2.2), // a grain of salt drifting down the river
              j = Math.min(river.length - 2, Math.floor(k * (river.length - 1))),
              f = k * (river.length - 1) - j;
            if (k > 0)
              S.paint.dot(ctx, lerp(river[j][0], river[j + 1][0], f), lerp(river[j][1], river[j + 1][1], f), 11, {
                color: SALT,
                shadow: false,
                seed: i,
              });
          }
          label(ctx, S, 'too little to taste', 640, 660, 52, S.seg(3.4, 3.9));
        },
      },
      {
        bg: 'day',
        actor: {
          pose: [
            [0, 'think'],
            [3.4, 'wow'],
          ],
          x: 240,
          y: 1500,
          front: true,
          scale: 0.62,
        },
        draw(ctx, S) {
          sea(ctx, S, 1250, S.seg(0.3, 1.1));
          for (let i = 0; i < 7; i++)
            S.paint.stroke(
              ctx,
              [
                [420 + i * 95, 640 + (i % 2) * 40],
                [440 + i * 70, 900],
                [500 + i * 45, 1250],
              ],
              { color: RAIN, width: 16, progress: S.seg(0.8 + i * 0.18, 2.2 + i * 0.18, 'outCubic'), seed: i },
            );
          grains(ctx, S, 380, 1300, 1000, 1500, 40, S.seg(2.4, 5.4), 'delivery');
          label(ctx, S, '4 billion tonnes a year', 640, 560, 54, S.seg(3.6, 4.1), S.pal.accent);
        },
      },
      {
        bg: 'night',
        actor: {
          pose: [
            [0, 'idle'],
            [3, 'point'],
          ],
          x: 230,
          y: 1500,
          scale: 0.7,
          front: true,
        },
        draw(ctx, S) {
          bed(ctx, S, 1230, S.seg(0.3, 1.0), '#3b2f2f', 7);
          S.paint.fill(
            ctx,
            [
              [640, 1240],
              [680, 1020],
              [760, 1020],
              [800, 1240],
            ],
            { color: '#5b4636', grow: S.seg(0.8, 1.5), cy: 1240, seed: 8 },
          );
          for (let i = 0; i < 9; i++) {
            const k = ((S.t * 0.5 + i * 0.11) % 1) * S.seg(1.6, 2.0);
            if (k > 0)
              S.paint.dot(ctx, 720 + Math.sin(i * 2.3 + k * 5) * 60 * k, 1010 - k * 360, 16 + k * 26, {
                color: HOT,
                alpha: clamp(1 - k) * 0.8,
                shadow: false,
                seed: i,
              });
          }
          label(ctx, S, 'hot vents', 720, 600, 56, S.seg(3.0, 3.4), HOT);
        },
      },
      {
        bg: 'warm',
        actor: {
          pose: [
            [0, 'idle'],
            [3.6, 'think'],
          ],
          x: 220,
          y: 1500,
          front: true,
          scale: 0.62,
        },
        draw(ctx, S) {
          S.paint.dot(ctx, 840, 640, 100 * S.seg(0.3, 1.0, 'outBack'), { color: SUN });
          sea(ctx, S, lerp(1230, 1300, S.seg(2.0, 6.0, 'ioSine')), S.seg(0.4, 1.2));
          for (let i = 0; i < 6; i++) {
            const k = ((S.t * 0.35 + i * 0.17) % 1) * S.seg(1.6, 2.0);
            if (k > 0)
              S.paint.stroke(ctx, pts.wave(430 + i * 90, 1200 - k * 380, 470 + i * 90, 10, 60, i, 8), {
                color: S.pal.white,
                width: 10,
                alpha: clamp(1 - k) * 0.9,
                seed: i,
              });
          }
          grains(ctx, S, 380, 1360, 1000, 1520, 30, S.seg(2.6, 5.6), 'left');
          label(ctx, S, 'water up', 620, 760, 52, S.seg(2.2, 2.6));
          label(ctx, S, 'salt stays', 700, 1290, 52, S.seg(4.2, 4.6), SALT);
        },
      },
      {
        bg: 'vivid',
        actor: {
          pose: [
            [0, 'think'],
            [2.4, 'wow'],
          ],
          x: 260,
          y: 1440,
          scale: 0.8,
        },
        draw(ctx, S) {
          const gauge = pts.arc(660, 1150, 300, -PI, 0, 40);
          S.paint.stroke(ctx, gauge, { color: S.pal.white, width: 34, progress: S.seg(0.5, 1.4, 'outCubic'), seed: 1 });
          const a = -PI + PI * (0.62 + 0.03 * Math.sin(S.t * 2.2)) * S.seg(1.4, 2.4, 'outBack');
          S.paint.stroke(
            ctx,
            [
              [660, 1150],
              [660 + Math.cos(a) * 250, 1150 + Math.sin(a) * 250],
            ],
            { color: S.pal.accent, width: 20, progress: S.seg(1.4, 1.9), seed: 2 },
          );
          S.paint.dot(ctx, 660, 1150, 30 * S.seg(1.2, 1.6, 'outBack'), { color: S.pal.accent });
          label(ctx, S, 'steady for ages', 660, 1300, 56, S.seg(3.2, 3.7));
        },
      },
      {
        bg: 'cool',
        actor: {
          pose: [
            [0, 'idle'],
            [3, 'point'],
          ],
          x: 220,
          y: 1500,
          front: true,
          scale: 0.6,
        },
        draw(ctx, S) {
          sea(ctx, S, 760, S.seg(0.3, 1.1), DEEP, 4);
          bed(ctx, S, 1400, S.seg(0.5, 1.2), '#c2a878', 9);
          for (let i = 0; i < 10; i++) {
            const k = ((S.t * 0.3 + i * 0.1) % 1) * S.seg(1.6, 2.0);
            if (k > 0) S.paint.dot(ctx, 420 + i * 62, 860 + k * 520, 10, { color: SALT, alpha: clamp(3 - k * 3), shadow: false, seed: i });
          }
          arrow(ctx, S, 920, 900, 920, 1340, S.seg(2.6, 3.4, 'outCubic'), { color: SALT });
          label(ctx, S, 'locked into the sea bed', 600, 1520, 50, S.seg(3.6, 4.1), '#3b2f2f');
        },
      },
      {
        bg: 'day',
        actor: {
          pose: [
            [0, 'idle'],
            [2.4, 'cheer'],
          ],
          x: 240,
          y: 1500,
          front: true,
          scale: 0.7,
        },
        draw(ctx, S) {
          S.paint.fill(ctx, pts.cloud(260, 640, 300, 150, 2), { color: S.pal.white, grow: S.seg(0.4, 1.0), seed: 3 });
          S.paint.fill(ctx, mountain(830, 1010, 420, 380), { color: ROCK, grow: S.seg(0.7, 1.4), cy: 1010, seed: 2 });
          sea(ctx, S, 1250, S.seg(0.3, 1.1));
          S.paint.stroke(ctx, pts.arc(540, 1010, 400, -PI * 0.85, -PI * 0.15, 30), {
            color: S.pal.accent,
            width: 14,
            progress: S.seg(1.8, 3.4, 'ioCubic'),
            seed: 6,
          });
          ['rain', 'rock', 'time'].forEach((w, i) => label(ctx, S, w, 500 + i * 210, 1420, 62, S.seg(3.2 + i * 0.4, 3.6 + i * 0.4), SALT));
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
          y: 1500,
          front: true,
          scale: 0.85,
        },
        draw(ctx, S) {
          const r = S.rng('stars');
          for (let i = 0; i < 40; i++)
            S.paint.dot(
              ctx,
              r.range(60, 1020),
              r.range(480, 980),
              r.range(3, 7) * S.seg(0.3 + i * 0.03, 0.7 + i * 0.03, 'outBack') * (0.75 + 0.25 * Math.sin(S.T * 2.4 + i)),
              {
                color: S.pal.white,
                shadow: false,
                seed: i,
              },
            );
          sea(ctx, S, 1260, S.seg(0.3, 1.1), DEEP, 4);
        },
      },
    ],
    captions: Reel.cues([
      at(0, 0.8, 3.0, 'Why is the ocean salty?'),
      at(1, 0.8, 4.4, 'Rivers are fresh water. Yet they are what fills the sea.'),
      at(2, 0.8, 4.2, 'It starts with rain, which is very slightly acidic.'),
      at(3, 0.8, 4.6, 'Over time, that rain dissolves minerals out of rock.'),
      at(4, 0.8, 4.8, 'Every river carries a pinch of them. Far too little to taste.'),
      at(5, 0.8, 5.2, 'But all the rivers on Earth deliver about four billion tonnes a year.'),
      at(6, 0.8, 4.4, 'Hot vents on the sea floor add minerals of their own.'),
      at(7, 0.8, 4.8, 'Then the sun lifts the water away, and the salt stays behind.'),
      at(8, 0.8, 4.4, 'So why is the sea not getting saltier?'),
      at(9, 0.8, 5.0, 'Because salt leaves too, locked into the sea bed.'),
      at(10, 0.8, 4.6, 'The ocean is rain, rock, and a great deal of time.'),
      at(11, 0.8, 4.4, 'Taste the sea, and you are tasting mountains.'),
    ]),
    // The director plans twelve beats for twelve scenes; these adjust two of them by id.
    beats: { 'explain-proof': { intensity: 0.64, sfx: 5 }, turn: { transition: { duration: 0.9 } } },
  });
})();
