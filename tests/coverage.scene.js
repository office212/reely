//@title Coverage: a two-shot and its singles
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@narration coverage.narration.json
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// Stage 8: the camera's grammar (styles/_grammar.js). A two-shot of a pair, then a single of each: the singles look just
// off the lens toward where the other stood and the camera turns a little to that side (the eyeline match, the 180° rule);
// every moving shot of a person carries an operator's breath and sway, a static one none; a say with a *starred* word
// opens on the foreground or the distance and racks onto the person as the word is said. tests/browser/coverage.py.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'soft', title: '', say: 'Two people meet on a quiet *street* at night.',
        shot: { subject: [{ object: 'man', options: { outfit: 'coat' } }, { object: 'woman', options: { outfit: 'dress' } }], set: 'street', light: 'night', camera: { move: 'push-in', size: 'medium' } } },
      { bg: 'soft', title: '', say: 'She asks him a simple question.',
        shot: { subject: { object: 'woman', options: { outfit: 'dress' } }, set: 'street', light: 'night', camera: { move: 'drift', size: 'close' } } },
      { bg: 'soft', title: '', say: 'He takes his time to answer.',
        shot: { subject: { object: 'man', options: { outfit: 'coat' } }, set: 'street', light: 'night', camera: { move: 'static', size: 'close' } } },
      { bg: 'soft', title: '', say: 'And then she laughs.',
        shot: { subject: { object: 'woman', options: { outfit: 'dress' } }, set: 'street', light: 'night', camera: { move: 'handheld', size: 'close' } } },
    ],
  });
})();
