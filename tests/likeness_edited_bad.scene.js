//@title A likeness edited by hand
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3
//@likeness likeness_edited.likeness.json consent=yes
//
// expect: build-error changed after
// Stage 24: tests/likeness_edited.likeness.json is the fixture's likeness with its tone changed by hand: its digest no longer
// matches, so the build refuses it (write a change into the person's options instead).
(function () {
  'use strict';
  Reel.video({
    scenes: [{ bg: 'soft', title: '', shot: { subject: { object: 'woman', options: { likeness: true } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot' } } }],
  });
})();
