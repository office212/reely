//@title A likeness nobody wears
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3
//@likeness likeness.likeness.json consent=yes
//
// expect: build-error no person in the video wears it
(function () {
  'use strict';
  Reel.video({
    scenes: [{ bg: 'soft', title: '', shot: { subject: { object: 'woman', options: { seed: 2 } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot' } } }],
  });
})();
