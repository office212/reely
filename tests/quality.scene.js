//@title The quality gate's three frames
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// FROZEN — the standard before / after frames of `reely frames` (tools/frames.py): a face close-up, a medium shot and a
// wide shot of the realistic (Vitruvian) cast, written the way a user writes a shot, with no stage's own options. Every
// stage of PROGRAM.md is shown on these three frames, so they must never change: improve the engine's defaults instead.
// A frame is taken at 1.5 s into each scene (`reely frames --list`).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'soft', title: '', shot: { subject: { object: 'woman', options: { eyes: 'green' } }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'headshot' } } },
      { bg: 'soft', title: '', shot: { subject: { object: 'man', options: {} }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'medium' } } },
      { bg: 'warm', title: '', shot: { subject: [{ object: 'elder', options: {} }, { object: 'child', options: { tone: 'brown', hair: 'curly' } }], set: 'sand', light: 'golden', camera: { move: 'static', size: 'wide' } } },
    ],
  });
})();
