//@title Camera Whip Late: Broken
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3
//
// expect: layout-error the camera (whip from 0.80 s, dir right) holds the world 540 px to the right until the whip starts at 0.80 s
// expect: layout-error leave `from` out (or write from: '@start') to begin on it
//
// A whip is a move to cut INTO: the world starts `amount` × the width away and lands on the authored framing. With a
// `from` after the scene's start, the world waits where the whip starts until then — by design, but the label it carries
// sits in the button column and off the frame for the first 0.8 s. The finding must name the camera and say why, not
// send the author looking at the block (the integrator's review: "4 errors at 0.43 s, and none mentions the camera").
// Scene 2 is the same whip from the scene's start with the block arriving after it lands: no finding.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: 'A *late* whip',
        block: { type: 'figure', object: 'sun', label: 'carried away', size: 260, at: 0 },
        camera: { move: 'whip', from: 0.8 },
      },
      { bg: 'day', title: 'A whip on *time*', block: { type: 'figure', object: 'sun', label: 'carried away', size: 260 }, camera: 'whip' },
    ],
  });
})();
