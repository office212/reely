//@title A likeness asked for, none declared
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3
//
// expect: build-error carries no likeness
// Stage 24: likeness: true without //@likeness … consent=yes.
(function () {
  'use strict';
  Reel.video({
    scenes: [{ bg: 'soft', title: '', shot: { subject: { object: 'woman', options: { likeness: true } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot' } } }],
  });
})();
