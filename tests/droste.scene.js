//@title Droste
//@bg #14213d
//@ui #ffffff
//@style origami
//@fonts default
//@music mood=wonder key=D tempo=120 arp=on sub=on lock=off
//@durations 6
//@loop on
//@texture static
//
// expect: ok
//
// The video that contains itself (modules/droste.js): a hand holds a phone, and the phone shows this video — the hand,
// the phone, the phone inside it — four levels down. zoom: 'loop' flies one level into the screen over the 6 s
// (zoom(t) = s^(−t / 6) about the screen's fixed point), so the last frame runs into the first: an endless zoom. The
// Shepard bed rises one octave over the same 6 s and closes on itself. 6 s = 144 frames = 3 bars at 120 BPM.
// `reely loopqa tests/droste.scene.js` passes on picture and sound (tests/browser/droste.py).
(function () {
  'use strict';
  const SKIN = '#e0a07a',
    SHADE = '#c07f5c';
  Reel.video({
    droste: { frame: 'figure', depth: 4, zoom: 'loop', sound: 'shepard' },
    scenes: [
      {
        bg: 'night',
        decor: false,
        title: 'The video that *contains itself*',
        block: { type: 'figure', object: 'phone', box: { x: 40, y: 560, w: 1000, h: 900 }, size: 800 },
        // the hand: a palm under the phone, fingers over its left edge and a thumb over its right — on the bezel, never
        // the screen (the screen is the droste's frame: the next level covers it)
        draw(ctx, S) {
          const p = (pts, color, seed) => S.paint.fill(ctx, pts, { color, seed });
          p(Reel.pts.roundRect(300, 1300, 470, 340, 120), SKIN, 1);
          p(Reel.pts.roundRect(250, 1360, 120, 300, 60), SHADE, 2);
          for (let n = 0; n < 4; n++) p(Reel.pts.roundRect(300 - 34, 830 + n * 120, 150, 74, 37), n % 2 ? SHADE : SKIN, 3 + n);
          p(Reel.pts.roundRect(720, 1000, 92, 250, 46), SKIN, 9);
        },
      },
    ],
  });
})();
