//@title One face per character base
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3, 3
//
// expect: ok
// Stage 11 of PROGRAM.md: a headshot of every body a person can be drawn with — the Vitruvian (the default), MakeHuman
// (base: 'makehuman'), the sculpted (body: 'sculpt') and the stylized (base: 'stylized', no face rig) — so every run of
// `reely golden` and `reely selftest` renders one face per base (tests/browser/bases.py: lit, in frame, no NaN specks,
// the same hash in any order and in a rebuilt page; the stylized face stays stylized). Not tagged `cast` on purpose: a
// change anywhere can break a base, so every pull request renders them.
(function () {
  'use strict';
  const head = (object, options) => ({ bg: 'soft', title: '', shot: { subject: { object, options }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'headshot' } } });
  Reel.video({
    scenes: [
      head('woman', { eyes: 'green' }),
      head('man', { base: 'makehuman' }),
      head('man', { body: 'sculpt' }),
      head('woman', { base: 'stylized', hair: 'bun' }),
    ],
  });
})();
