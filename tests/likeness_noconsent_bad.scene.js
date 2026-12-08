//@title A likeness without the consent flag
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3
//@likeness likeness.likeness.json
//
// expect: build-error add consent=yes
// Stage 24: the scene file must say the person in the photo agreed (consent=yes), or the build refuses.
(function () {
  'use strict';
  Reel.video({
    scenes: [{ bg: 'soft', title: '', shot: { subject: { object: 'woman', options: { likeness: true } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot' } } }],
  });
})();
