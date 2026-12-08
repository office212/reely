//@title Bodies in the set
//@bg #0b0d12
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=84 arp=off sub=on
//@narration bodies.narration.json
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// Stage 16 of PROGRAM.md: bodies in the set. Scene 1: the woman walks in from the left on the street and stops where she
// stands (`walk`), turning to the lens. Scene 2: the man sits on the room's sofa (`pose: 'sit'`) with a phone in his hand
// (`hold`). Scene 3: the woman (in a dress) leans back on the lab's bench with a cup of coffee, seen at three quarters. Scene 4: the man speaks into a
// microphone (lips, gestures with the free hand). tests/browser/bodies.py.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'soft', title: '', say: 'She walks in from the left, and stops right here in front of you.',
        shot: { subject: { object: 'woman', options: { seed: 7, hair: 'bun', outfit: 'casual', walk: { from: 'left', at: 0.3 } } }, set: 'street', light: 'overcast', camera: { move: 'static', size: 'full' } } },
      { bg: 'soft', title: '', say: 'He sits back on the sofa and reads the message on his phone.',
        shot: { subject: { object: 'man', options: { seed: 21, outfit: 'jacket', pose: 'sit', hold: 'phone' } }, set: 'room', light: 'window', camera: { move: 'static', size: 'medium' } } },
      { bg: 'soft', title: '', say: 'In the lab, she leans on the bench with a cup of coffee.',
        shot: { subject: { object: 'woman', options: { seed: 7, hair: 'bun', pose: 'lean', hold: 'cup' } }, set: 'lab', light: 'lab', camera: { move: 'static', size: 'full', angle: '3/4' } } },
      { bg: 'soft', title: '', say: 'Hello everyone. This microphone is how you hear me tonight.',
        shot: { subject: { object: 'man', options: { seed: 21, outfit: 'jacket', lips: true, act: 'auto', hold: 'mic' } }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'medium' } } },
    ],
  });
})();
