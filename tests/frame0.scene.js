//@title Frame Zero
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@scenes 4
//@sceneDuration 3
//
// expect: ok
//
// Frame 0 is a picture. Each scene pins one way of having a scene's content on screen at its first instant
// (tests/browser/frame0.py measures the pixels and the layout at scene-local t = 0; tests/unit/frame0.test.js the maths):
//   1  the poster frame — `transition: { intro: false }` (no wipe from blank), `title: { at: 0 }`, `actor: { enter: 0 }`,
//      and a block with `enter: 'none'`: frame 0 of the FILE is the composed scene
//   2  `at: 0` on a figure: the object, its label, its note and its badge are there, settled — no pop
//   3  `enter: 'none'` on a comparison whose right side has its own `at`: the left side is there, the right one enters later
//   4  `land: 2` on a counter: the count is over at 2.0 s (it starts at land − dur), instead of starting there
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: { text: 'Frame *zero*', at: 0 },
        actor: { pose: 'point', x: 230, y: 1390, scale: 0.6, from: 'left', enter: 0 },
        transition: { intro: false },
        block: { type: 'figure', object: 'star', label: 'on the poster', enter: 'none' },
      },
      { bg: 'cool', title: { text: 'Already *here*', at: 0 }, block: { type: 'figure', object: 'drop', label: 'no entrance', note: 'label, note and badge', badge: '!', at: 0 } },
      {
        bg: 'warm',
        title: 'One side *waits*',
        block: { type: 'comparison', enter: 'none', left: { object: 'sun', label: 'here' }, right: { object: 'moon', label: 'later', at: 1.4 }, highlight: 'right' },
      },
      { bg: 'night', title: 'Lands on *two*', block: { type: 'counter', to: 38, suffix: '×', unit: 'more air', dur: 1.2, land: 2 } },
    ],
  });
})();
