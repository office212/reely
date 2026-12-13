//@title Pacing
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@narration pacing.narration.json
//
// expect: ok
// When a block's items land, and the hook's defaults (blocks.js `paced`, modules/camera.js HOOK_EASE, engine.js titleOf,
// build.HOOK_LEAD). Scene 1 writes no title time, no camera and no pace: its title is on frame 0, a push-in is moving on
// frame 0 and its first word comes by 0.3 s. Scene 2 is short and its flow writes no times: the stagger would land the
// last step at 63 %; a step lands on the word that names it when that is in time (“wind”), the rest on a tighter
// stagger, all by 55 %. Scene 3's timeline times its last event on a
// late word itself: `reely check` and `reely judge` warn that it lands after 70 % of the scene. tests/browser/pacing.py.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'Water *moves*', say: 'Water never stays in one place for long.',
        block: { type: 'figure', object: 'drop', label: 'one drop', at: 0 } },
      { bg: 'cool', title: 'Three *steps*', say: 'Heat lifts it, wind carries it, rain drops it.',
        block: { type: 'flow', steps: [{ label: 'heat' }, { label: 'wind' }, { label: 'rain' }] } },
      { bg: 'warm', title: 'A *day*', say: 'In the morning it is cold, at noon it warms up, and late at night it cools again.',
        block: { type: 'timeline', events: [{ when: 'morning', label: 'cold' }, { when: 'noon', label: 'warm', at: '@noon' }, { when: 'night', label: 'cool', at: '@night' }] } },
    ],
  });
})();
