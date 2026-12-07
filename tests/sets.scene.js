//@title The built sets: a room, a lab, a street
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 4, 4, 4, 4, 4, 4
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// Stage 7: the three built sets (styles/_sets.js) with their depth layers, the floors' contact shadows and mirror, the
// air of the interiors, the haze kept off a wide shot's people. tests/browser/sets.py reads the probe and the pixels.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'soft', title: '', shot: { subject: { object: 'woman', options: { outfit: 'dress' } }, set: 'room', camera: { move: 'static', size: 'full' } } },
      { bg: 'soft', title: '', shot: { subject: { object: 'man', options: { outfit: 'shirt' } }, set: 'lab', camera: { move: 'drift', size: 'full' } } },
      { bg: 'cool', title: '', shot: { subject: [{ object: 'man' }, { object: 'woman' }], set: 'street', light: 'night', particles: 'rain', camera: { move: 'static', size: 'wide' } } },
      { bg: 'warm', title: '', shot: { subject: 'dog', set: 'studio', light: 'studio', camera: { move: 'static', size: 'full' } } },
      { bg: 'warm', title: '', shot: { subject: 'dog', set: 'studio', light: 'studio', contact: false, reflections: false, camera: { move: 'static', size: 'full' } } },
      { bg: 'day', title: '', shot: { subject: { object: 'child' }, set: 'street', light: 'day', camera: { move: 'static', size: 'medium' } } },
    ],
  });
})();
