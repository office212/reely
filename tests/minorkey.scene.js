//@title A Minor Key
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=wonder key=Am tempo=96 arp=on sub=on
//@scenes 3
//@sceneDuration 4
//
// expect: ok
//
// //@music key=Am: a minor key. The score is on A and the wonder mood's lydian scale plays as A natural minor
// (audio.js keyOf / MINOR_OF; tests/unit/minorkey.test.js has the notes). tests/minorkey_bad.scene.js: a spelling the
// build does not read, and the key it suggests.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: 'In a *minor* key', block: { type: 'figure', object: 'moon', label: 'A minor', at: 0.8 } },
      { bg: 'cool', title: 'The *same* root', block: { type: 'figure', object: 'wave', label: 'a darker third', at: 0.8 } },
      { bg: 'soft', title: 'Home on *A*', block: { type: 'figure', object: 'star', label: 'the tonic', at: 0.8 } },
    ],
  });
})();
