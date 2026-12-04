//@title Direct: a short video that goes through
//@bg #f2e6cf
//@ui #2d2a26
//@style retro
//@texture static
//@fonts default
//@music mood=calm key=C tempo=90 arp=off sub=off
//@durations 3, 3
//
// expect: ok
//
// The fixture `reely direct --proxy-only` must take from end to end (tests/browser/direct.py): no narration to make, a
// clean build and layout, a proxy that clears the bar at the first judge (frame 0 is a picture: no opening wipe, the
// title there at once, the sun rising into it under a settling camera; steps keep entering and the camera keeps moving;
// the paper holds still), a proxy with no broken frame at the target loudness, and a layout no delivered video has.
(function () {
  'use strict';
  const steps = (...labels) => labels.map((label, k) => ({ label, at: 0.05 + 0.45 * k }));
  Reel.video({
    scenes: [
      {
        bg: 'day', decor: false, transition: { intro: false }, title: { text: 'Paper *grain*', at: 0 },
        camera: { move: 'settle', amount: 0.15 },
        blocks: [
          { type: 'figure', object: 'sun', slot: 'top', at: 0.05 },
          { type: 'flow', direction: 'right', slot: 'bottom', steps: [{ label: 'pulp', at: 1.0 }, { label: 'press', at: 1.6 }, { label: 'dry', at: 2.2 }] },
        ],
      },
      {
        bg: 'warm', decor: false, title: { text: 'Then *printed*', at: 0 }, camera: { move: 'drift', amount: 0.1 },
        block: { type: 'flow', steps: steps('ink', 'press', 'sheet', 'stack'), at: 0 },
      },
    ],
  });
})();
