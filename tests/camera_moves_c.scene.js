//@title Camera Moves C
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3, 3, 3
//
// expect: ok
//
// The camera's named moves, part three (see camera_moves.scene.js): whip (cut into it: the world arrives from the right
// and lands), settle (lands close, dips past the framing, comes to rest), and a drift that scene 4 continues over a hard
// cut — one gesture, continuous in position and velocity. The static camera with a shake is in camera_keys.scene.js.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'warm',
        title: 'A *whip*',
        camera: 'whip',
        transition: { type: 'cut' },
        block: { type: 'figure', object: 'arrow', label: 'whip', at: 0, enter: 'none' },
      },
      { bg: 'day', title: 'It *settles*', camera: 'settle', block: { type: 'figure', object: 'house', label: 'settle', at: 0.3 } },
      {
        bg: 'cool',
        title: 'One *drift*',
        camera: { move: 'drift', amount: 0.1 },
        block: { type: 'figure', object: 'fish', label: 'drift…', at: 0.3 },
      },
      {
        bg: 'cool',
        title: '…that *continues*',
        camera: 'continue',
        transition: { type: 'cut' },
        block: { type: 'figure', object: 'fish', label: '…continues', enter: 'none' },
      },
    ],
  });
})();
