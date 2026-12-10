//@title A Misspelt Minor Key
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=wonder key=A-minor tempo=96 arp=on sub=on
//@scenes 3
//@sceneDuration 4
//
// expect: build-error did you mean 'Am'
//
// //@music key=A-minor: not a key the build reads — it fails and suggests 'Am' (tests/minorkey.scene.js builds).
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
