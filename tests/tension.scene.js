//@title Tension
//@bg #10131f
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@durations 3, 3, 3, 3
//
// expect: ok
//
// The tension curve (modules/tension.js): 'rise-break-release' over 12 s — calm at the start, the peak at 7.7 s, the break
// at 8.6 s, a low release. Every scene pushes in (a named move, whose energy follows the curve), every block pops in at
// 1.0 s (its entrance speeds up with the curve), captions pop (harder at the peak), the cuts are long when calm and short
// at the peak, and the generative score's intensity follows the curve. tests/browser/tension.py measures each against
// the same video with `tension: 'steady'` (0.5 everywhere: everything as authored) and without a curve; tests/unit/tension.test.js
// tests the curve itself.
(function () {
  'use strict';
  const fig = (object, label) => ({ type: 'figure', object, label, size: 400 });
  Reel.video({
    tension: 'rise-break-release',
    captions: [['calm', 0.3, 1.2], ['then', 3.3, 4.0], ['climbing', 4.0, 5.2], ['the', 6.3, 6.6], ['peak', 6.6, 7.6], ['and', 9.3, 9.8], ['rest', 9.8, 11]],
    scenes: [
      { bg: 'soft', title: { text: 'Calm', at: 0 }, camera: 'push-in', block: fig('cloud', 'still air') },
      { bg: 'cool', title: { text: 'A *climb*', at: 0 }, camera: 'push-in', block: fig('mountain', 'higher') },
      { bg: 'vivid', title: { text: 'The *peak*', at: 0 }, camera: { move: 'drift', dir: 'left' }, block: fig('bolt', 'now') },
      { bg: 'night', title: { text: 'Release', at: 0 }, camera: 'push-in', block: fig('moon', 'quiet') },
    ],
  });
})();
