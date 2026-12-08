//@title The fairness set: twenty faces across every skin tone
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// Equal quality across skin tones (stage 21 of PROGRAM.md): twenty headshots of the Vitruvian people — every `tone`
// name from porcelain to deep, women and men, a child and an elder at both ends and in the middle — all in one light
// (the `loop` portrait rig in the studio), one lens, one size. `reely fairness` grades each face with the character
// realism grade (tools/realism.py) and reports the spread; tests/browser/fairness.py holds the spread under its bound.
// Only the tone, the member and the seed change from scene to scene: never add anything else here.
(function () {
  'use strict';
  const face = (object, tone, seed) => ({
    bg: 'soft',
    title: '',
    shot: { subject: { object, options: { tone, seed } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot' } },
  });
  Reel.video({
    captions: false,
    scenes: [
      face('woman', 'porcelain', 1),
      face('man', 'porcelain', 2),
      face('woman', 'fair', 3),
      face('man', 'fair', 4),
      face('elder', 'light', 5),
      face('child', 'light', 6),
      face('woman', 'medium', 7),
      face('man', 'medium', 8),
      face('woman', 'olive', 9),
      face('man', 'olive', 10),
      face('elder', 'tan', 11),
      face('child', 'tan', 12),
      face('woman', 'brown', 13),
      face('man', 'brown', 14),
      face('woman', 'dark', 15),
      face('man', 'dark', 16),
      face('elder', 'deep', 17),
      face('child', 'deep', 18),
      face('woman', 'deep', 19),
      face('man', 'deep', 20),
    ],
  });
})();
