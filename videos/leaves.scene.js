//@title Why Do Leaves Change Colour?
//@bg #1b1410
//@ui #ffffff
//@style papercut
//@fonts default
//@music mood=calm key=F tempo=60 arp=on sub=on
//@scenes 9
//@sceneDuration 70/9
//
// A nine-scene, 70-second video: nine scenes of 70/9 s each. Nothing in the file
// assumes a scene length — times are written against Reel.SCENE_DUR — and the
// sound effects are given scene-relative ({ scene, t }), so the same scenes
// could be re-timed by changing only the two //@ lines above.
// Style-agnostic, like sky.scene.js:  python build.py videos/leaves.scene.js --style watercolor
(function () {
  'use strict';
  const R = Reel,
    { pts, ease, lerp, clamp, PI, TAU } = R,
    SD = R.SCENE_DUR; // seconds per scene, from //@sceneDuration
  const GREEN = '#3f9b4b',
    YELLOW = '#f2b632',
    ORANGE = '#e8732c',
    RED = '#c73e2e',
    BARK = '#7a4a2a',
    SUN = '#fbbf24',
    AUTUMN = [YELLOW, ORANGE, RED, '#d9952b', '#b5482a'];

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
  /** A tree: trunk, then three overlapping crowns. `turn` 0..1 swaps summer green for autumn colours. */
  function tree(ctx, S, x, y, s, k, turn, seed) {
    S.paint.stroke(
      ctx,
      [
        [x, y],
        [x + 6 * s, y - 170 * s],
        [x - 4 * s, y - 330 * s],
      ],
      { color: BARK, width: 46 * s, progress: clamp(k * 1.6), seed },
    );
    [
      [-120, -380, 150],
      [110, -400, 140],
      [0, -500, 170],
    ].forEach(([dx, dy, r], i) => {
      const g = clamp(k * 1.5 - 0.4 - i * 0.12);
      S.paint.fill(ctx, pts.circle(x + dx * s, y + dy * s, r * s, 36), { color: GREEN, grow: g, seed: seed + i });
      if (turn > 0)
        S.paint.fill(ctx, pts.circle(x + dx * s, y + dy * s, r * s, 36), {
          color: AUTUMN[(i + seed) % AUTUMN.length],
          grow: clamp(turn * 1.4 - i * 0.2),
          seed: seed + i,
        });
    });
  }
  const leafAt = (x, y, len, rot) => pts.leaf(x, y, len, len * 0.52, rot, 16);
  function sun(ctx, S, x, y, r, k) {
    S.paint.dot(ctx, x, y, r * ease.outBack(clamp(k)), { color: SUN });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + S.T * 0.15;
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
  const at = (scene, a, b, text) => [scene * SD + a, scene * SD + b, text]; // caption times, written per scene

  Reel.video({
    titles: [
      'Why do leaves *change colour?*',
      'Green all summer. *Then this.*',
      'Green is a *pigment:* chlorophyll.',
      'It turns *sunlight* into food.',
      'Shorter days. The tree *stops making it.*',
      'The gold was *always there.*',
      'Red is *made fresh* each autumn.',
      'A hillside of trees, *closing the kitchen.*',
      'Every falling leaf is *a job well done.*',
    ],
    scenes: [
      {
        bg: 'day',
        actor: {
          pose: [
            [0, 'idle'],
            [2.2, 'think'],
            [5.2, 'wow'],
          ],
          x: 280,
          y: 1440,
          scale: 0.8,
          from: 'left',
        },
        draw(ctx, S) {
          tree(ctx, S, 720, 1330, 1, S.seg(0.4, 1.8), S.seg(3.6, 5.8, 'ioCubic'), 1);
        },
      },
      {
        bg: 'soft',
        actor: {
          pose: [
            [0, 'think'],
            [3.4, 'point'],
          ],
          x: 240,
          y: 1450,
          scale: 0.72,
        },
        draw(ctx, S) {
          [GREEN, YELLOW, RED].forEach((c, i) =>
            S.paint.fill(ctx, leafAt(330 + i * 220, 1120 - i * 60, 330, -PI / 2 + (i - 1) * 0.28), {
              color: c,
              grow: S.seg(0.6 + i * 0.5, 1.4 + i * 0.5),
              seed: 10 + i,
            }),
          );
          label(ctx, S, '?', 830, 1240, 200, S.seg(3.2, 3.7), S.pal.accent);
        },
      },
      {
        bg: 'day',
        actor: {
          pose: [
            [0, 'idle'],
            [2.6, 'point'],
          ],
          x: 220,
          y: 1450,
          scale: 0.72,
        },
        draw(ctx, S) {
          S.paint.fill(ctx, leafAt(620, 1240, 620, -PI / 2), { color: GREEN, grow: S.seg(0.5, 1.5), seed: 21 });
          S.paint.stroke(
            ctx,
            [
              [620, 1250],
              [620, 700],
            ],
            { color: '#2c6e36', width: 10, progress: S.seg(1.2, 2.0, 'outCubic'), seed: 3 },
          );
          const r = S.rng('chloro');
          for (let i = 0; i < 26; i++) {
            const u = r.range(0.18, 0.82),
              x = 620 + (r() - 0.5) * 250 * Math.sin(PI * u),
              y = 1240 - u * 600;
            S.paint.dot(ctx, x, y, 15 * S.seg(2.0 + i * 0.06, 2.4 + i * 0.06, 'outBack'), { color: '#2c7a3a', seed: i });
          }
          label(ctx, S, 'chlorophyll', 850, 1010, 58, S.seg(3.8, 4.3), '#2c6e36');
        },
      },
      {
        bg: 'day',
        actor: {
          pose: [
            [0, 'idle'],
            [3, 'wow'],
          ],
          x: 860,
          y: 1450,
          scale: 0.7,
          flip: true,
          from: 'right',
        },
        draw(ctx, S) {
          sun(ctx, S, 250, 700, 100, S.seg(0.4, 1.3));
          for (let i = 0; i < 4; i++)
            S.paint.stroke(
              ctx,
              [
                [330 + i * 16, 770 + i * 26],
                [470 + i * 12, 900 + i * 34],
              ],
              { color: SUN, width: 12, progress: S.seg(1.4 + i * 0.15, 2.1 + i * 0.15, 'outCubic'), seed: i },
            );
          S.paint.fill(ctx, leafAt(560, 1260, 460, -PI / 2 + 0.2), { color: GREEN, grow: S.seg(0.6, 1.5), seed: 31 });
          for (let i = 0; i < 6; i++) {
            const k = S.seg(2.6 + i * 0.35, 4.2 + i * 0.35, 'ioSine');
            if (k > 0 && k < 1) S.paint.dot(ctx, lerp(600, 560, k), lerp(980, 1300, k), 14, { color: S.pal.accent, seed: i });
          }
          label(ctx, S, 'light in', 560, 700, 54, S.seg(1.9, 2.3), '#b7791f');
          label(ctx, S, 'food out', 420, 1330, 54, S.seg(4.0, 4.4));
        },
      },
      {
        bg: 'warm',
        actor: {
          pose: [
            [0, 'idle'],
            [2.8, 'sleepy'],
          ],
          x: 240,
          y: 1450,
          scale: 0.72,
        },
        draw(ctx, S) {
          const dayLen = lerp(760, 300, S.seg(1.4, 5.2, 'ioSine'));
          S.paint.stroke(
            ctx,
            [
              [160, 720],
              [160 + dayLen, 720],
            ],
            { color: SUN, width: 36, progress: S.seg(0.5, 1.2, 'outCubic'), seed: 1 },
          );
          S.paint.stroke(
            ctx,
            [
              [160 + dayLen, 720],
              [920, 720],
            ],
            { color: '#3b3b6b', width: 36, alpha: 0.75, progress: S.seg(1.4, 2.0), seed: 2 },
          );
          label(ctx, S, 'day', 250, 640, 50, S.seg(1.0, 1.4));
          label(ctx, S, 'night', 850, 640, 50, S.seg(1.6, 2.0));
          S.paint.fill(ctx, leafAt(640, 1290, 480, -PI / 2 - 0.1), { color: GREEN, grow: S.seg(0.5, 1.4), seed: 41 });
          S.paint.fill(ctx, leafAt(640, 1290, 480, -PI / 2 - 0.1), { color: YELLOW, alpha: 0.9, grow: S.seg(3.0, 6.2, 'ioSine'), seed: 41 });
        },
      },
      {
        bg: 'vivid',
        actor: {
          pose: [
            [0, 'think'],
            [2.4, 'wow'],
          ],
          x: 230,
          y: 1450,
          scale: 0.75,
        },
        draw(ctx, S) {
          [YELLOW, ORANGE].forEach((c, i) =>
            S.paint.fill(ctx, leafAt(520 + i * 250, 1260, 520, -PI / 2 + (i ? 0.22 : -0.16)), {
              color: c,
              grow: S.seg(0.4 + i * 0.2, 1.2 + i * 0.2),
              seed: 50 + i,
            }),
          );
          const peel = 1 - S.seg(1.8, 4.4, 'ioCubic');
          if (peel > 0.02)
            [0, 1].forEach(i =>
              S.paint.fill(ctx, leafAt(520 + i * 250, 1260, 520 * peel, -PI / 2 + (i ? 0.22 : -0.16)), {
                color: GREEN,
                alpha: clamp(peel * 1.6),
                seed: 50 + i,
              }),
            );
          label(ctx, S, 'hidden under the green', 620, 660, 56, S.seg(4.4, 4.9));
        },
      },
      {
        bg: 'cool',
        actor: {
          pose: [
            [0, 'idle'],
            [3.2, 'point'],
          ],
          x: 850,
          y: 1450,
          scale: 0.7,
          flip: true,
        },
        draw(ctx, S) {
          S.paint.fill(ctx, leafAt(470, 1280, 560, -PI / 2 + 0.08), { color: YELLOW, grow: S.seg(0.4, 1.2), seed: 61 });
          S.paint.fill(ctx, leafAt(470, 1280, 560, -PI / 2 + 0.08), { color: RED, alpha: 0.92, grow: S.seg(3.0, 5.6, 'ioSine'), seed: 61 });
          const r = S.rng('sugar');
          for (let i = 0; i < 14; i++) {
            const u = r.range(0.2, 0.8),
              x = 490 + (r() - 0.5) * 220 * Math.sin(PI * u),
              y = 1270 - u * 540;
            S.paint.dot(ctx, x, y, 13 * S.seg(1.3 + i * 0.08, 1.7 + i * 0.08, 'outBack'), {
              color: S.seg(2.8, 4.2) > i / 14 ? '#8e1f2f' : '#ffffff',
              seed: i,
            });
          }
          label(ctx, S, 'trapped sugar', 480, 640, 54, S.seg(1.9, 2.3));
          label(ctx, S, 'becomes red', 480, 710, 54, S.seg(4.2, 4.6), RED);
        },
      },
      {
        bg: 'warm',
        actor: {
          pose: [
            [0, 'idle'],
            [2.6, 'cheer'],
          ],
          x: 540,
          y: 1500,
          scale: 0.62,
          front: true,
        },
        draw(ctx, S) {
          sun(ctx, S, 840, 660, 84, S.seg(0.3, 1.1));
          const up = S.seg(0.2, 1.0, 'outCubic'); // the hillside rises out of the horizon line
          if (up > 0) S.paint.fill(ctx, pts.hill(-40, 1120, lerp(1500, 1130, up), 60 * up, 1500, 4), { color: '#8a5a2b', seed: 4 });
          [
            [170, 1180, 0.5],
            [370, 1150, 0.62],
            [560, 1190, 0.55],
            [760, 1140, 0.66],
            [940, 1180, 0.5],
          ].forEach(([x, y, s], i) =>
            tree(ctx, S, x, y, s, S.seg(0.8 + i * 0.25, 2.0 + i * 0.25), S.seg(2.6 + i * 0.3, 4.4 + i * 0.3, 'ioCubic'), i + 2),
          );
        },
      },
      {
        bg: 'soft',
        actor: {
          pose: [
            [0, 'idle'],
            [2.8, 'wave'],
          ],
          x: 300,
          y: 1440,
          scale: 0.9,
        },
        draw(ctx, S) {
          for (let i = 0; i < 5; i++) {
            const k = S.seg(0.6 + i * 0.7, 4.6 + i * 0.7, 'ioSine');
            if (k <= 0) continue;
            const x = 560 + i * 95 + Math.sin(k * 7 + i) * 70,
              y = lerp(560, 1330, k);
            S.paint.fill(ctx, leafAt(x, y, 130, k * 5 + i), { color: AUTUMN[i], alpha: clamp(k * 6), seed: 80 + i });
          }
        },
      },
    ],
    captions: Reel.cues([
      at(0, 0.8, 3.4, 'Why do leaves change colour?'),
      at(1, 0.8, 4.2, 'All summer they are green. Then, almost overnight, this.'),
      at(2, 0.8, 4.6, 'The green is a pigment called chlorophyll.'),
      at(3, 0.8, 4.8, 'It catches sunlight and turns it into food for the tree.'),
      at(4, 0.8, 5.4, 'When the days grow short, the tree stops making it.'),
      at(5, 0.8, 5.2, 'And the yellow and orange were there the whole time.'),
      at(6, 0.8, 5.4, 'Red is different. It is made fresh, from sugar trapped in the leaf.'),
      at(7, 0.8, 5.0, 'So an autumn hillside is a forest closing its kitchen.'),
      at(8, 0.8, 4.6, 'Every falling leaf is a job well done.'),
    ]),
    // scene-relative effects: { scene, t } is seconds into that scene, whatever its length
    sfx: [
      { scene: 0, t: 0.5, fx: 'paperRustle', gain: 0.6 },
      { scene: 0, t: 3.7, fx: 'chime', gain: 0.6, pitch: 1.1 },
      { scene: 1, t: 0.7, fx: 'pop', pitch: 0.9 },
      { scene: 1, t: 1.2, fx: 'pop', pitch: 1.0 },
      { scene: 1, t: 1.7, fx: 'pop', pitch: 1.15 },
      { scene: 1, t: 3.2, fx: 'boing', gain: 0.5 },
      { scene: 2, t: 2.1, fx: 'sparkle', gain: 0.5 },
      { scene: 2, t: 3.8, fx: 'click' },
      { scene: 3, t: 1.4, fx: 'whoosh', gain: 0.5, pan: -0.4 },
      { scene: 3, t: 2.8, fx: 'plop', pitch: 1.2 },
      { scene: 3, t: 4.0, fx: 'chime', gain: 0.5 },
      { scene: 4, t: 1.5, fx: 'downriser', gain: 0.45 },
      { scene: 4, t: 3.1, fx: 'paperRustle', gain: 0.5 },
      { scene: 5, t: 1.9, fx: 'paperTear', gain: 0.7 },
      { scene: 5, t: 4.4, fx: 'sparkle', gain: 0.6 },
      { scene: 6, t: 1.4, fx: 'plop', pitch: 0.9 },
      { scene: 6, t: 3.0, fx: 'swell', gain: 0.5 },
      { scene: 6, t: 4.2, fx: 'chime', pitch: 0.9 },
      { scene: 7, t: 0.9, fx: 'paperRustle', gain: 0.6 },
      { scene: 7, t: 2.7, fx: 'sparkle', gain: 0.7 },
      { scene: 8, t: 1.2, fx: 'paperRustle', gain: 0.4, pan: 0.3 },
      { scene: 8, t: 3.0, fx: 'chime', gain: 0.5, pitch: 0.8 },
    ],
    music: { stingers: { 0: 'rise', 5: 'hit', 7: 'bloom', 8: 'resolve' } },
  });
})();
