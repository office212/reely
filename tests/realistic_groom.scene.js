//@title Hair, Skin and Eyes
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=on sub=on
//@durations 3, 3, 3, 3
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
//
// The groom, skin and eye upgrade of the realistic renderer: a portrait close-up (strand hair, brows, lashes,
// skin with pores and two specular lobes, eyes with veins, refraction and a caustic), the penguin chick and the
// polar bear in groomed fur, and a hand in the skin material.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'warm', title: '', shot: { subject: { object: 'face', options: { groom: { style: 'bob', color: '#3b2416' }, tone: 3, freckles: 0.4 } }, set: 'studio', light: 'studio', camera: { move: 'push-in', size: 'close' } } },
      { bg: 'cool', title: '', shot: { subject: 'chick', set: 'tundra', light: 'overcast', camera: { move: 'static', size: 'close' } } },
      { bg: 'cool', title: '', shot: { subject: 'bear', set: 'snow', light: 'golden', camera: { move: 'drift', size: 'medium' } } },
      { bg: 'warm', title: '', shot: { subject: { object: 'hand', options: { tone: 4 } }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'close' } } },
    ],
  });
})();
