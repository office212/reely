//@title Post: grain, halation, skin under a look, the gamut
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3, 3, 3
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// Stage 9: the post chain (styles/realistic.js, the final pass). The same headshot under the rig's own grade, a strong
// teal-orange look (the skin keeps the rig's grade), the same look with protect: 0 (the look everywhere), a mono look
// (black and white on purpose), and a night street (the push: more grain). tests/browser/post.py reads the pixels.
(function () {
  'use strict';
  const face = { object: 'woman', options: { seed: 4, hair: 'bob', tone: 'light' } },
    head = { move: 'static', size: 'headshot' };
  Reel.video({
    scenes: [
      { bg: 'soft', title: '', shot: { subject: face, set: 'studio', light: 'loop', camera: head } },
      { bg: 'soft', title: '', shot: { subject: face, set: 'studio', light: 'loop', look: 'teal-orange', camera: head } },
      { bg: 'soft', title: '', shot: { subject: face, set: 'studio', light: 'loop', look: 'teal-orange', protect: 0, camera: head } },
      { bg: 'soft', title: '', shot: { subject: face, set: 'studio', light: 'loop', look: 'mono', camera: head } },
      { bg: 'cool', title: '', shot: { subject: { object: 'man', options: { seed: 9 } }, set: 'street', light: 'night', camera: { move: 'static', size: 'medium' } } },
    ],
  });
})();
