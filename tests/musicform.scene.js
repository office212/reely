//@title Music With A Form
//@bg #10131c
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration musicform.narration.json
//
// expect: ok
//
// Stage 19 of PROGRAM.md: the score with a form, and the voice where it is. The generative score follows the tension curve
// with `music: { form: 'auto' }` — an intro, a build that opens its filter and doubles its arpeggio into a riser — and the
// drop is pinned to scene 4's word (`form: { section: 'drop', at: '@everything' }`, on the nearest bar line), after a
// declared beat of silence; the bolt lands on '@drop'. The voice: a close mic's proximity in scene 2, the voice panned to
// the actor standing left in scene 3 (`mic: { place: 'auto' }`), the voice inside your head in scene 5 and on a tape in
// scene 6 (`voiceColor`). tests/browser/musicform.py measures all of it on the bounce.
(function () {
  'use strict';
  Reel.video({
    tension: 'rise-break-release',
    music: { form: { sections: 'auto', silence: 'beat' } },
    scenes: [
      { bg: 'night', title: { text: 'Music with a *form*', at: 0 }, say: 'Every good song has a shape.',
        block: { type: 'figure', object: 'wave', label: 'a shape', at: 0 } },
      { bg: 'cool', title: 'It starts *small*', say: 'It starts small and quiet, almost nothing at all.', mic: { proximity: 1 },
        block: { type: 'figure', object: 'seed', label: 'small and quiet', land: '@small' } },
      { bg: 'day', title: 'Then it *builds*', say: 'Then it builds, a little more with every single bar.', mic: { place: 'auto' },
        actor: { pose: [[0, 'idle'], ['@builds', 'point']], x: 220, y: 1390, scale: 0.6, from: 'left' },
        block: { type: 'graph', data: [{ label: 'one', value: 1 }, { label: 'two', value: 2 }, { label: 'three', value: 4 }], at: '@little' } },
      { bg: 'vivid', title: 'Then it *lands*', say: 'And after one breath of silence, everything lands at once.',
        form: { section: 'drop', at: '@everything' },
        block: { type: 'figure', object: 'bolt', label: 'the peak', at: '@drop-0.2' } },
      { bg: 'warm', title: 'Inside your *head*', say: 'Inside your head, your own voice sounds deep and warm.', voiceColor: 'inside',
        block: { type: 'figure', object: 'heart', label: 'deep and warm', land: '@deep' } },
      { bg: 'soft', title: 'On the *tape*', say: 'On a tape, the same voice sounds thin and strange.', voiceColor: 'tape',
        block: { type: 'figure', object: 'question', label: 'thin and strange', land: '@thin' } },
    ],
  });
})();
