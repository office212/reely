//@title Cloth on the body
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 4, 4, 4, 4, 4
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// Stage 6 of PROGRAM.md: the cloth moves with the body under it. A midi skirt on a turning woman flares and trails the
// turn; a knee dress on a standing woman sways a few millimetres as her weight shifts (Reel.real.cast.clothAt: a damped
// spring on the hips' own motion); a man's sleeves gather at the elbows and his trousers break over the shoes
// (creaseAt); the stylized woman's skirt turns on the same spring (and stays stylized). tests/browser/cloth.py reads the probe's `cloth` over a series.
(function () {
  'use strict';
  const shot = (subject, size) => ({ bg: 'soft', title: '', shot: { subject, set: 'studio', light: 'studio', camera: { move: 'static', size } } });
  Reel.video({ scenes: [
    shot({ object: 'woman', spin: 150, options: { outfit: 'skirt' } }, 'full'),
    shot({ object: 'woman', options: { outfit: 'dress' } }, 'full'),
    shot({ object: 'man', options: { outfit: 'shirt' } }, 'medium'),
    shot({ object: 'man', options: { outfit: 'casual' } }, 'full'),
    shot({ object: 'woman', spin: 150, options: { base: 'stylized', outfit: 'skirt' } }, 'full'),
  ] });
})();
