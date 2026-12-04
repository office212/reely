//@title Camera Safe Zones: Broken
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4.5, 3
//
// expect: layout-error the figure label “a label that the camera carries away” is inside the button column
// expect: layout-error the figure label “a label that the camera carries away” runs outside the 1080×1920 frame
// expect: layout-error — the camera (keyframes, between the keys at 1.00 s and 1.80 s) has the world
//
// The layout QA judges the frame the viewer sees, through the camera. Scene 1's layout is fine where the blocks put it —
// at its first and last frame the label sits in the middle of the stage — but the camera swings left in the middle of
// the scene and carries the label into the button column and out of the frame. The QA must report it at a sampled time
// inside the move, in frame coordinates, and say that the camera carried it there. Scene 2 is the same block without the
// swing: no finding.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: 'A *swing*',
        block: { type: 'figure', object: 'sun', label: 'a label that the camera carries away', size: 260, at: 0 },
        camera: [
          [0, { zoom: 1 }],
          [1, { zoom: 1 }],
          [1.8, { x: 250 }, 'ioCubic'],
          [3.4, { x: 250 }],
          [4.4, { x: 540 }, 'ioCubic'],
        ],
      },
      { bg: 'day', title: 'No *swing*', block: { type: 'figure', object: 'sun', label: 'a label that the camera carries away', size: 260, at: 0 } },
    ],
  });
})();
