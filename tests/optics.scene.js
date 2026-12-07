//@title Hair that grows unevenly, ears that glow
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3, 3, 3, 3
//
// expect: ok
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
// Stage 3 of PROGRAM.md: the woman's long hair as it grows (patchy roots, flyaways, strands a shade apart, a broken
// highlight band) and as a helmet (all four off); a man in profile against a golden backlight with the thin flesh lit
// through (ears, nostrils) and the same man with `translucent: false` (one uniform back-scatter, as before); curly hair; a dog whose coat is no head of hair (unchanged by the stage).
(function () {
  'use strict';
  const head = (object, options, light, angle) => ({ bg: 'soft', title: '', shot: { subject: { object, options }, set: 'studio', light: light || 'studio', camera: { move: 'static', size: 'headshot', lens: 85, fstop: 4, angle: angle || 0 } } });
  Reel.video({
    scenes: [
      head('woman', { hair: 'long', seed: 3 }, 'loop'),
      head('woman', { hair: { style: 'long', flyaway: 0, patchy: 0, strandVar: 0, shiftVar: 0 }, seed: 3 }, 'loop'),
      head('man', { seed: 5 }, 'golden', 'profile'),
      head('man', { seed: 5, translucent: false }, 'golden', 'profile'),
      head('woman', { hair: 'curly', seed: 8 }, 'rembrandt'),
      { bg: 'day', title: '', shot: { subject: 'dog', set: 'studio', light: 'studio', camera: { move: 'static', size: 'headshot' } } },
    ],
  });
})();
