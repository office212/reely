//@title A camera angle no one can stand at
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3
//
// expect: build-error camera angle "behind"
(function () {
  'use strict';
  Reel.video({
    scenes: [{ bg: 'soft', title: '', shot: { subject: 'man', set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot', angle: 'behind' } } }],
  });
})();
