//@title Lips from phonemes, on a face
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@narration phones_real.narration.json
//
// expect: ok
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
// Stage 13 of PROGRAM.md on a realistic face: the rig follows the aligned phonemes — mouthClose on m b p, mouthFV on f v
// (the phoneme's own consonant, not the letters'), mouthRound on u:. tests/browser/phones.py reads the rig from the probe.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'soft', title: '', say: 'Maybe five blue moons, or maybe we see three.',
        shot: { subject: { object: 'woman', options: { seed: 3, hair: 'bob', lips: true, micro: false } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot', lens: 85, fstop: 4 } } },
    ],
  });
})();
