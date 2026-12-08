//@title A likeness that names someone
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3
//@likeness likeness.likeness.json consent=yes name=Somebody
//
// expect: build-error never of a named public figure
// Stage 24: a likeness is never named — the line refuses a name= (or person=).
(function () {
  'use strict';
  Reel.video({
    scenes: [{ bg: 'soft', title: '', shot: { subject: { object: 'woman', options: { likeness: true } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot' } } }],
  });
})();
