//@title Gestures and emotion
//@bg #0b0d12
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=84 arp=off sub=on
//@narration gestures.narration.json
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// Stage 14 of PROGRAM.md: the hands and the face act the say. Scene 1 (the Vitruvian man, waist up) points on "you",
// opens both palms on the question, counts the list on his other hand and beats the stressed words; scene 2 (the woman,
// chest up) grimaces on "cringe", raises one brow on "strange" and smiles through the warm last sentence; scene 3 (the
// stylized man, gestures: 'auto' without a face) counts and opens his palms by the same plan. tests/browser/gestures.py.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'soft', title: '', say: 'You hear your voice through your bones. Why does it sound so different? First the air, then the bone, and finally the skull.',
        shot: { subject: { object: 'man', options: { lips: true, act: 'auto', tone: 'medium', outfit: 'shirt', seed: 21 } }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'medium' } } },
      { bg: 'soft', title: '', say: 'I cringe when I hear it. It sounds so strange. Thank you, my friend, for listening.',
        shot: { subject: { object: 'woman', options: { lips: true, act: 'auto', gestures: false, hair: 'bun', seed: 7 } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'close' } } },
      { bg: 'soft', title: '', say: 'Why does it change? First the air, then the bone, and finally the skull.',
        shot: { subject: { object: 'man', options: { base: 'stylized', gestures: 'auto', outfit: 'casual', seed: 5 } }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'full' } } },
    ],
  });
})();
