//@title Loop Without Words
//@bg #111827
//@ui #7cf7d4
//@style flat
//@palette electric
//@fonts default
//@music mood=tech key=D tempo=118 arrange=on
//@durations 3.2, 3.2, 3.6
//@loop on
//@texture static
//
// expect: ok
//
// An unnarrated loop with an arranged score: 10 s at 118 BPM is 4.92 bars, so the score bends its tempo to 120 BPM —
// five whole bars, the seam on a bar line (//@music fit is on with arrange=on in a loop) — and `loop: { seam: 'auto' }`
// carries the last scene's figure into scene 1's (a match: both show the bulb). `reely loopqa` passes on it.
(function () {
  'use strict';
  Reel.video({
    loop: { seam: 'auto' },
    scenes: [
      { bg: 'night', title: 'An *idea*', block: { type: 'figure', object: 'bulb', label: 'spark' } },
      { bg: 'vivid', title: 'It *grows*', block: { type: 'counter', to: 100, suffix: '%', label: 'charged' } },
      { bg: 'cool', title: 'and *returns*', block: { type: 'figure', object: 'bulb', label: 'again' } },
    ],
  });
})();
