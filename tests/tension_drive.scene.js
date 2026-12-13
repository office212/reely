//@title Tension drive
//@bg #10131f
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=tense key=D tempo=120 arp=on sub=on
//@durations 4, 4, 4, 4
//
// expect: ok
//
// The tension curve drives the picture and the sound by default (modules/tension.js, batch 4): calm (0.1) in scene 1, a
// climb, the peak (1.0) through scene 3, calm again (0.15) in scene 4. In the calm the snow thins and the music and the
// effects ride lower; at the peak scene 3 — which writes no camera — punches in on every beat and sways in the hand, and
// the score and its stingers ring louder. The push into scene 2 is in the calm: soft — a short push that dissolves — and the
// effects step back from the curve's peak. tests/browser/tension_drive.py measures each against the same file with
// `tension: 'steady'` (0.5 everywhere: everything as authored).
(function () {
  'use strict';
  const fig = (object, label) => ({ type: 'figure', object, label, size: 380, at: 0 });
  Reel.video({
    tension: [['@start', 0.1], ['2:0', 0.1], ['3:0', 1, 'inQuad'], ['3:@end', 1], ['4:0.5', 0.15, 'outCubic'], ['@end', 0.15]],
    scenes: [
      { bg: 'night', title: { text: 'Still *snow*', at: 0 }, particles: { kind: 'snow', count: 200 }, block: fig('snowflake', 'quiet') },
      { bg: 'cool', title: { text: 'A *climb*', at: 0 }, camera: 'push-in', transition: { type: 'push', dir: 'left' }, block: fig('mountain', 'higher') },
      { bg: 'vivid', title: { text: 'The *peak*', at: 0 }, block: fig('bolt', 'now') },
      { bg: 'night', title: { text: 'Rest', at: 0 }, particles: { kind: 'snow', count: 200 }, block: fig('moon', 'quiet again') },
    ],
  });
})();
