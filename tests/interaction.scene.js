//@title Interaction
//@bg #0b0d12
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=84 arp=off sub=on
//@narration interaction.narration.json
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// Stage 15 of PROGRAM.md: people react to each other and to the picture. Scene 1, a two-shot: the woman speaks (lips),
// the man listens — he looks at her, nods at her phrase ends and smiles with her warm line; she looks at him. Scene 2:
// the man alone speaks and glances down at the counter as it lands under him. Scene 3: a title slams in with a "!" and
// the woman flinches. tests/browser/interaction.py.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'soft', title: '', say: 'I recorded my voice yesterday. It sounded nothing like me. Thank you for listening, my friend.',
        shot: { subject: [{ object: 'woman', options: { lips: true, act: 'auto', seed: 7, hair: 'bun' } }, { object: 'man', options: { seed: 21, outfit: 'jacket' } }], set: 'room', light: 'window', camera: { move: 'static', size: 'medium' } } },
      { bg: 'soft', title: '', say: 'The sound reaches you through your bones, about forty times faster.',
        shot: { subject: { object: 'man', options: { lips: true, seed: 21, outfit: 'jacket' } }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'medium' } },
        block: { type: 'counter', to: 40, suffix: '×', label: 'faster through bone', slot: 'bottom', at: '@forty' } },
      { bg: 'soft', title: 'It is NOT you!', say: 'And that strange voice on the recording is the real one.',
        shot: { subject: { object: 'woman', options: { lips: true, seed: 7, hair: 'bun' } }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'close' } } },
    ],
  });
})();
