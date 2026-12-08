//@title Cuts Loop
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=120 arp=on sub=on lock=off
//@durations 4, 4
//@loop on
//@texture static
//
// expect: ok
//
// modules/cuts.js in a seamless loop: scene 1 is cut into from scene 2 by a paper fold (the cut at the seam), scene 2
// by a liquid wipe. Every layer is still on the frame (no draw, no track), so frame(D) is frame(0) and the wrap's step
// is the fold's first step (tests/browser/cuts.py).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: 'Fold *round*', transition: { type: 'fold', dir: 'right' }, block: { type: 'figure', object: 'sun', label: 'the seam folds' } },
      { bg: 'day', title: 'And *back*', transition: { type: 'liquid', dir: 'down' }, block: { type: 'figure', object: 'drop', label: 'a wave back' } },
    ],
  });
})();
