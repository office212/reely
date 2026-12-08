//@title Graphics in the world
//@bg #0b0d12
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=84 arp=off sub=on
//@narration graphics.narration.json
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// Stage 18 of PROGRAM.md: graphics in the world. Scene 1: the camera pushes in on the man while two pins hold on to his
// head and his chest (Reel.real.project: the label's line ends on the projected point on every frame). Scene 2: a
// glowing waveform hangs in the air before him and moves with his voice; a pin names it. Scene 3 is cut into from his
// head (`into`): the camera flies at it and the skull's layers open out of it through an iris. One-word captions
// throughout. tests/browser/graphics.py.
(function () {
  'use strict';
  Reel.video({
    captionStyle: 'word',
    scenes: [
      { bg: 'soft', title: '', say: 'Your voice starts in your throat and rings through your whole head.',
        shot: { subject: { object: 'man', options: { lips: true, seed: 21, outfit: 'shirt' } }, set: 'studio', light: 'studio', camera: { move: 'push-in', size: 'medium', amount: 1.6 } },
        blocks: [
          { type: 'pin', text: 'your skull', to: 'head', at: '@voice-0.2' },
          { type: 'pin', text: 'the throat', note: 'where it starts', to: { part: 'chest', offset: [0, 0.26, 0.08] }, side: 'below-right', arrow: true, at: '@throat-0.3' },
        ] },
      { bg: 'soft', title: '', say: 'When you speak, the sound waves leave your mouth and travel through the air.',
        shot: { subject: { object: 'man', options: { lips: true, seed: 21, outfit: 'shirt' } }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'medium' },
          graphics: [{ type: 'waveform', at: 'front', from: '@speak-0.3' }] },
        block: { type: 'pin', text: 'your voice', to: 'waveform', side: 'below', at: '@waves' } },
      { bg: 'soft', title: 'Inside the *head*', say: 'Inside, the same sound shakes the bone of your skull.',
        transition: { type: 'into', target: 'head', duration: 1.3 },
        block: { type: 'cutaway', shape: 'rings', at: 0, layers: [{ label: 'skin', color: 5 }, { label: 'skull', color: 'white' }, { label: 'inner ear', color: 0, at: '@bone' }] } },
    ],
  });
})();
