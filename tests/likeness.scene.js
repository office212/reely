//@title A likeness, with consent: the person measured from a photo
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3
//@likeness likeness.likeness.json consent=yes
//
// expect: ok
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
// Stage 24 of PROGRAM.md: tests/likeness.likeness.json was measured by `reely likeness` from a SYNTHETIC face drawn by
// tests/unit/likeness_test.py (brown skin, a blonde bob, green eyes, a wide face, a square jaw, a long nose and chin) —
// never a real person's photo. Scene 1 wears it; scene 2 is the same woman without it; scene 3 wears it under written
// options (a bun: the measured colour stays; a narrower face). tests/browser/likeness.py reads them through the probe.
(function () {
  'use strict';
  Reel.video({
    captions: false,
    scenes: [
      { bg: 'soft', title: '', shot: { subject: { object: 'woman', options: { likeness: true, seed: 4 } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot' } } },
      { bg: 'soft', title: '', shot: { subject: { object: 'woman', options: { seed: 4 } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot' } } },
      { bg: 'soft', title: '', shot: { subject: { object: 'woman', options: { likeness: 'likeness.likeness.json', seed: 4, hair: 'bun', shape: { width: -0.5 } } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot' } } },
    ],
  });
})();
