//@title Two men, one asset: the complexion makes them two people
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3, 3, 3
//
// expect: ok
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
// Stage 2 of PROGRAM.md: the same Vitruvian man with two seeds (two complexions: blood, under-eyes, beard shadow, moles,
// asymmetry), the same with `complexion: false` (the asset's face), the woman with three moles asked for, and the
// stylized man, who stays stylized (no complexion). tests/browser/complexion.py reads them through Reel.real.probe().
(function () {
  'use strict';
  Reel.video({
    captions: false,
    scenes: [
      { bg: 'soft', title: '', shot: { subject: { object: 'man', options: { hair: 'short', seed: 1 } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot' } } },
      { bg: 'soft', title: '', shot: { subject: { object: 'man', options: { hair: 'short', seed: 2 } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot' } } },
      { bg: 'soft', title: '', shot: { subject: { object: 'man', options: { hair: 'short', seed: 1, complexion: false } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot' } } },
      { bg: 'soft', title: '', shot: { subject: { object: 'woman', options: { hair: 'bun', complexion: { moles: 3, asymmetry: 0.9 } } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot' } } },
      { bg: 'soft', title: '', shot: { subject: { object: 'man', options: { base: 'stylized', hair: 'short' } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'medium' } } },
    ],
  });
})();
