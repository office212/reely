//@title The cast, close and whole
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// Anatomy of the cast (styles/_cast.js): a headshot of every person (one with an open mouth, so the teeth and the
// tongue show), a full-length person in clothes, and every animal. `reely preview tests/castbody.scene.js --scene N`.
(function () {
  'use strict';
  const head = (object, options, angle) => ({ bg: 'soft', title: '', shot: { subject: { object, options }, light: 'studio', camera: { move: 'static', size: 'headshot', lens: 85, fstop: 4, angle: angle || 0 } } });
  Reel.video({
    scenes: [
      head('woman', { eyes: 'green', face: { jawOpen: 0.55, mouthWide: 0.2 } }),
      head('man', {}),
      head('elder', {}),
      head('child', {}),
      { bg: 'soft', title: '', shot: { subject: 'woman', set: 'studio', light: 'studio', camera: { move: 'static', size: 'full' } } },
      { bg: 'soft', title: '', shot: { subject: 'man', set: 'studio', light: 'studio', camera: { move: 'static', size: 'medium' } } },
      { bg: 'day', title: '', shot: { subject: 'dog', set: 'studio', light: 'studio', camera: { move: 'static', size: 'full' } } },
      { bg: 'day', title: '', shot: { subject: 'dog', set: 'studio', light: 'studio', camera: { move: 'static', size: 'headshot' } } },
      { bg: 'day', title: '', shot: { subject: 'cat', set: 'studio', light: 'studio', camera: { move: 'static', size: 'full' } } },
      { bg: 'day', title: '', shot: { subject: 'horse', set: 'studio', light: 'studio', camera: { move: 'static', size: 'full' } } },
      head('man', {}, 75),
      head('woman', {}, 35),
      { bg: 'day', title: '', shot: { subject: 'dog', set: 'studio', light: 'studio', camera: { move: 'static', size: 'medium', angle: 60 } } },
    ],
  });
})();
