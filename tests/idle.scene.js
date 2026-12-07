//@title A body that stands like a body
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 20, 20, 20, 20, 20
//
// expect: ok
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
// Stage 4 of PROGRAM.md: the body's idle (styles/_cast.js idleAt) — the breath at its own uneven rate, the weight
// passed from leg to leg at irregular holds, the shoulders and arms wandering, the fingers curled and alive — on the
// Vitruvian man and woman at full length, the man at a medium shot (waist up: the hands in the frame), the MakeHuman
// body and the stylized body (the same idle; it stays stylized). Twenty seconds each: the realism grade's series.
(function () {
  'use strict';
  const shot = (object, options, size) => ({ bg: 'soft', title: '', shot: { subject: { object, options }, set: 'studio', light: 'loop', camera: { move: 'static', size, lens: 85, fstop: 5.6 } } });
  Reel.video({
    scenes: [
      shot('man', { seed: 5 }, 'full'),
      shot('woman', { seed: 3, hair: 'bun' }, 'full'),
      shot('man', { seed: 5 }, 'medium'),
      shot('man', { seed: 11, base: 'makehuman' }, 'full'),
      shot('woman', { seed: 4, base: 'stylized', hair: 'bun' }, 'full'),
    ],
  });
})();
