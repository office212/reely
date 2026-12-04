//@title The Endless Phone
//@bg #14213d
//@ui #ffd84d
//@style origami
//@fonts default
//@music mood=wonder key=D tempo=120 arp=on sub=on lock=off
//@durations 8
//@loop on
//@texture static
//
// expect: ok
//
// Wave 5 across its two halves (modules/droste.js · modules/timewarp.js), the way a producer would loop it on day one:
// a phone that shows the video it is in, flying one level into its own screen over the 8 s (zoom 'loop'), with the
// Shepard bed rising one octave over the same span — and a time map on the score's beat grid (120 BPM, a bar is 2 s):
//   freeze    on the second bar line (2 s) the world holds for half a second — every droste level at once, they share
//             world time — and the bed tape-stops with it; it catches up by the third bar line (4 s, outQuad)
//   stutter   from the fourth bar line (6 s) a half-beat grain plays four times: the zoom and the bed repeat with it
// The map keeps the clock at both ends, so the loop still closes: `reely loopqa` passes on picture and sound, `reely
// check` is clean and `reely judge` clears the bar on its proxy (the freeze is a declared hold) — tests/browser/cross_wave5.py.
// Origami, not flat: flat's background drifts without closing over a one-scene loop (with or without a droste).
(function () {
  'use strict';
  const SKIN = '#e0a07a',
    SHADE = '#c07f5c';
  Reel.video({
    droste: { frame: 'figure', depth: 4, zoom: 'loop', sound: 'shepard' },
    time: [
      ['@bar#2', '@bar#2'],
      ['@bar#2+0.5', '@bar#2'],
      ['@bar#3', '@bar#3', 'outQuad'],
      { stutter: { at: '@bar#4', len: 'half', repeats: 4 } },
    ],
    scenes: [
      {
        bg: 'night',
        decor: false,
        title: 'The phone that *never ends*',
        block: { type: 'figure', object: 'phone', box: { x: 40, y: 560, w: 1000, h: 900 }, size: 800 },
        // the hand on the bezel, never on the screen (the screen is the droste's frame: the next level covers it)
        draw(ctx, S) {
          const p = (pts, color, seed) => S.paint.fill(ctx, pts, { color, seed });
          p(Reel.pts.roundRect(300, 1300, 470, 340, 120), SKIN, 1);
          p(Reel.pts.roundRect(250, 1360, 120, 300, 60), SHADE, 2);
          for (let n = 0; n < 4; n++) p(Reel.pts.roundRect(266, 830 + n * 120, 150, 74, 37), n % 2 ? SHADE : SKIN, 3 + n);
          p(Reel.pts.roundRect(720, 1000, 92, 250, 46), SKIN, 9);
        },
      },
    ],
  });
})();
