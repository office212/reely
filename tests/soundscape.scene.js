//@title What the sets sound like
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 14, 12, 12, 6, 10, 6
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// Stage 10: the realistic soundscape (styles/_acoustics.js) — each set's room tone, cloth and a shuffle on every weight
// shift the body makes, a dog's footfalls on its walk, each in the set's short room. tests/browser/soundscape.py bounces
// the stems and holds the sounds to the picture's own weight shifts (the probe's idle seed and hips).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'soft', title: '', shot: { subject: { object: 'woman', options: { outfit: 'dress' } }, set: 'room', camera: { move: 'static', size: 'full' } } },
      { bg: 'soft', title: '', shot: { subject: { object: 'man', options: { outfit: 'suit' } }, set: 'lab', camera: { move: 'static', size: 'full' } } },
      { bg: 'cool', title: '', shot: { subject: [{ object: 'man' }, { object: 'woman' }], set: 'street', light: 'night', particles: 'rain', camera: { move: 'static', size: 'wide' } } },
      { bg: 'warm', title: '', shot: { subject: { object: 'dog', options: { pose: 'walk' } }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'full' } } },
      { bg: 'day', title: '', shot: { subject: { object: 'elder' }, set: 'snow', light: 'overcast', camera: { move: 'static', size: 'full' } } },
      { bg: 'day', title: '', soundscape: false, shot: { subject: { object: 'child' }, set: 'street', light: 'day', camera: { move: 'static', size: 'medium' } } },
    ],
  });
})();
