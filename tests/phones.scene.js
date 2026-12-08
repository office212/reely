//@title Lips from phonemes
//@bg #10131f
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=calm key=D tempo=90 arp=off sub=on
//@narration phones.narration.json
//
// expect: ok
//
// Stage 13 of PROGRAM.md: the mouth reads the phonemes `reely narrate` aligned onto the voice (tools/align.py:
// espeak-ng's own events, carried across a warp onto any voice) — the lips close on m b p, the lower lip meets the teeth
// on f v, they round on u: and spread on i:. The narration is espeak-ng's (`reely narrate tests/phones.scene.js`); its
// manifest carries `phones`. tests/browser/phones.py looks at the mouth on each phoneme. tests/phones_real.scene.js is
// the same line on a realistic face.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: { text: 'Maybe five blue moons', at: 0 }, say: 'Maybe five blue moons, or maybe we see three.', actor: { act: 'auto', x: 540, y: 1390, scale: 0.6, enter: 0 } },
    ],
  });
})();
