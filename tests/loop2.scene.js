//@title The Water Loop
//@bg #0b1d33
//@ui #ffd166
//@style flat
//@palette arctic
//@fonts default
//@music mood=playful key=A tempo=112 arrange=on
//@narration loop2.narration.json
//@loop on
//@texture static
//
// expect: ok
//
// A narrated loop with an arranged score (modules/arrange.js, modules/loop.js): the score plays a verse, a build, a drop
// and a turnaround on bar lines — its tempo bent so the video is a whole number of bars (the seam is a bar line) and its
// last chord the dominant, so the harmony turns back to the opening chord at the seam; `loop: { seam: 'auto' }` makes the
// wrap a morph (the last scene's wave turns into scene 1's sun); the narration leaves room at the seam (narrated with
// --lead 0.5 --tail 0.45). `reely loopqa tests/loop2.scene.js` passes on it (tests/browser/loop2.py).
(function () {
  'use strict';
  const fig = (object, label, extra) => Object.assign({ type: 'figure', object, label }, extra);
  Reel.video({
    loop: { seam: 'auto' },
    scenes: [
      { bg: 'warm', title: 'Water goes *round*', say: 'The sun warms the sea, and the water rises.', block: fig('sun', 'heat') },
      { bg: 'cool', title: 'Up into *clouds*', say: 'High up it cools and gathers into clouds.', block: fig('cloud', 'tiny drops') },
      { bg: 'night', title: 'Then it *falls*', say: 'The drops grow heavy and fall as rain.', block: fig('drop', 'rain') },
      { bg: 'day', title: 'Back to the *sea*', say: 'Rivers carry it home, and it starts again.', block: fig('wave', 'the sea', { params: { cycles: 2.5 } }) },
    ],
  });
})();
