//@title Portrait light, the eyes and the camera
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3, 3, 3
//
// expect: ok
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
// Stage 1 of PROGRAM.md: the portrait rigs (loop, rembrandt, window) at a three-quarter view, a wide lens asked of a
// face (the engine shoots it at 50 mm), a gaze track (the lens, then down, then subject 1's head), a medium shot of a
// person (waist up) and the same as a sentence. tests/browser/portrait.py reads them through Reel.real.probe().
(function () {
  'use strict';
  Reel.video({
    captions: false,
    scenes: [
      { bg: 'soft', title: '', shot: { subject: { object: 'man', options: { hair: 'short' } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot', angle: '3/4' } } },
      { bg: 'soft', title: '', shot: { subject: { object: 'man', options: { hair: 'short', tone: 'tan' } }, set: 'studio', light: 'rembrandt', camera: { move: 'static', size: 'headshot', angle: '3/4', lens: 24 } } },
      { bg: 'soft', title: '', shot: { subject: { object: 'woman', options: { hair: 'bun', gaze: [[0, 'camera'], [1.2, 'down'], [2.2, 'camera']] } }, set: 'studio', light: 'window', camera: { move: 'static', size: 'portrait', angle: '3/4 broad' } } },
      { bg: 'soft', title: '', shot: { subject: [{ object: 'woman', options: { hair: 'bun', gaze: { subject: 1 } } }, { object: 'man', options: { hair: 'short' }, turn: -30 }], set: 'studio', light: 'loop', camera: { move: 'static', size: 'medium' } } },
      { bg: 'soft', title: '', shot: 'man in a studio, rembrandt light, medium shot, 3/4 view, locked off' },
    ],
  });
})();
