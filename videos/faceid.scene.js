//@title How Does a Phone See Your Face in the Dark?
//@bg #05060c
//@ui #27e0ff
//@style dotmatrix
//@fonts default
//@music mood=wonder key=D tempo=84 arp=on sub=on
//@scenes 5
//@sceneDuration 8
//
// A five-scene, 40-second study written for the dotmatrix style. It uses that style's extra
// brushes — S.paint.head, projector, depthMap and callout — which other styles do not have, so
// every use is guarded: built with another style the scenes fall back to the shared brushes.
// The sound is left to the director.
(function () {
  'use strict';
  const R = Reel,
    { pts, PI } = R,
    SD = R.SCENE_DUR;
  const CYAN = '#27e0ff',
    PINK = '#ff4fd8',
    MINT = '#5cf2c8';
  const has = (S, brush) => typeof S.paint[brush] === 'function';
  const at = (scene, a, b, text) => [scene * SD + a, scene * SD + b, text];
  /** The point-cloud head where the style has one; the style's own character otherwise. */
  function face(ctx, S, x, y, size, o) {
    if (has(S, 'head')) S.paint.head(ctx, x, y, size, Object.assign({ t: S.T }, o));
    else S.char(ctx, 'idle', x, y + size * 0.45, size / 380);
  }
  const note = (ctx, S, x, y, text, k, o) => has(S, 'callout') && S.paint.callout(ctx, x, y, text, Object.assign({ k }, o));

  Reel.video({
    titles: [
      'How does a phone see your face *in the dark?*',
      'It paints you with *thousands of dots.*',
      'Every dot lands *nearer or farther.*',
      'That map of depth is *your key.*',
      'No light needed. *Just geometry.*',
    ],
    scenes: [
      {
        // the face alone, turning slowly out of the dark
        bg: 'night',
        draw(ctx, S) {
          const k = S.seg(0.3, 1.8, 'outCubic');
          if (k > 0) face(ctx, S, 540, 1070, 640, { yaw: Math.sin(S.t * 0.55) * 0.7, pitch: -0.04, alpha: k });
        },
      },
      {
        // an emitter throws a cone of infrared dots at it
        bg: 'day',
        draw(ctx, S) {
          face(ctx, S, 640, 1110, 600, { yaw: -0.35 + Math.sin(S.t * 0.4) * 0.1, pitch: -0.03 });
          const k = S.seg(1.0, 2.4);
          if (k > 0 && has(S, 'projector')) S.paint.projector(ctx, 150, 640, 640, 1090, { spread: 250, n: 90, alpha: k, color: PINK });
          else if (k > 0)
            S.paint.stroke(
              ctx,
              [
                [150, 640],
                [640, 1090],
              ],
              { color: PINK, width: 10, progress: k },
            );
          note(ctx, S, 150, 640, 'dot projector', S.seg(2.6, 3.4), { dx: 110, dy: -70, color: PINK });
          note(ctx, S, 820, 980, 'infrared: invisible', S.seg(4.2, 5.0), { dx: -70, dy: -330, color: CYAN });
        },
      },
      {
        // the depth map: near dots swell and slide, far dots stay small
        bg: 'cool',
        draw(ctx, S) {
          const k = S.seg(0.4, 1.6);
          if (k > 0 && has(S, 'depthMap')) S.paint.depthMap(ctx, 220, 640, 640, 860, { cols: 30, rows: 40, alpha: k, sway: 30 });
          else if (k > 0) S.paint.dot(ctx, 540, 1070, 300 * k, { color: CYAN });
          note(ctx, S, 548, 1108, 'near', S.seg(2.6, 3.3), { dx: 230, dy: -70, color: CYAN });
          note(ctx, S, 300, 900, 'far', S.seg(3.6, 4.3), { dx: -90, dy: -190, color: PINK });
        },
      },
      {
        // two maps compared, then the lock closes
        bg: 'soft',
        draw(ctx, S) {
          const k = S.seg(0.4, 1.4);
          if (k > 0 && has(S, 'depthMap')) {
            S.paint.depthMap(ctx, 90, 660, 380, 520, { cols: 20, rows: 27, alpha: k, sway: 16 });
            S.paint.depthMap(ctx, 610, 660, 380, 520, { cols: 20, rows: 27, alpha: S.seg(1.2, 2.2), sway: 16 });
          }
          note(ctx, S, 280, 660, 'live scan', S.seg(1.6, 2.2), { dx: 20, dy: -70, color: CYAN });
          note(ctx, S, 800, 660, 'enrolled', S.seg(2.4, 3.0), { dx: 20, dy: -70, color: PINK });
          S.paint.stroke(ctx, pts.circle(540, 1400, 120, 48), { color: MINT, width: 16, progress: S.seg(3.6, 4.6, 'ioCubic'), closed: true });
          S.paint.stroke(
            ctx,
            [
              [482, 1400],
              [526, 1446],
              [606, 1350],
            ],
            { color: MINT, width: 18, progress: S.seg(4.7, 5.3, 'outCubic') },
          );
        },
      },
      {
        // the character says goodbye
        bg: 'night',
        actor: {
          pose: [
            [0, 'idle'],
            [2.2, 'wave'],
            [5.2, 'cheer'],
          ],
          x: 540,
          y: 1520,
          scale: 1.55,
        },
        draw(ctx, S) {
          for (let i = 0; i < 3; i++) {
            const a = S.t * 0.7 + (i / 3) * PI * 2,
              k = S.seg(0.6 + i * 0.3, 1.4 + i * 0.3, 'outBack');
            S.paint.dot(ctx, 540 + Math.cos(a) * 400, 1010 + Math.sin(a) * 120, 34 * k, { color: [CYAN, PINK, MINT][i], seed: i });
          }
        },
      },
    ],
    captions: Reel.cues([
      at(0, 0.8, 5.6, 'Your phone knows your face. Even with the lights off.'),
      at(1, 0.8, 6.2, 'A tiny projector throws thousands of infrared dots at you.'),
      at(2, 0.8, 6.0, 'A camera measures how far each dot travelled.'),
      at(3, 0.8, 6.2, 'If the shape matches the one it stored, it unlocks.'),
      at(4, 0.8, 5.4, 'It never needed light. Only the shape of you.'),
    ]),
    music: { stingers: { 0: 'question', 3: 'hit', 4: 'resolve' } },
  });
})();
