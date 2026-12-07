//@title Coats
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 2.5, 2.5, 2.5, 2.5, 2.5
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
//
// Coats that read as fur (styles/_hair.js, styles/_skin.js PATCH.coat): the skin under a coat groom carries the grain —
// an anisotropic sheen along the comb, streaks of colour, darker roots — and the strands stand out at the silhouette
// and in tufts. A dog and a cat close, a horse, a songbird, and a woman full length (the scalp layer, metric pores).
// `reely preview tests/coats.scene.js --scene 1` is the dog.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: '', shot: { subject: { object: 'dog', options: { mood: 'happy' } }, set: 'tundra', light: 'day', camera: { move: 'static', size: 'close' } } },
      { bg: 'warm', title: '', shot: { subject: { object: 'cat', options: { color: 'ginger' } }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'close' } } },
      { bg: 'warm', title: '', shot: { subject: 'horse', set: 'sand', light: 'golden', camera: { move: 'static', size: 'medium' } } },
      { bg: 'cool', title: '', shot: { subject: 'bird', set: 'snow', light: 'overcast', camera: { move: 'static', size: 'close' } } },
      { bg: 'soft', title: '', shot: { subject: { object: 'woman', options: { hair: 'long' } }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'full' } } },
    ],
  });
})();
