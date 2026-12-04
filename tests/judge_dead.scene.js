//@title Judge: a dead stretch
//@bg #f2e6cf
//@ui #2d2a26
//@style retro
//@fonts default
//@music mood=calm key=C tempo=90 arp=off sub=off
//@durations 3, 4, 3
//
// expect: ok
//
// What `reely judge`'s motion measure must find (tests/browser/judge.py): scenes 1 and 3 keep moving all the way through
// (a slow drift of the camera, a flow that adds a step every half second), scene 2 holds a finished card still — its
// block, title and picture are there from its first frame, the camera is locked off and retro's paper grain is static.
// So once the cut into scene 2 has settled (about 0.9 s), nothing directed moves until scene 3 starts at 7 s: a dead
// stretch of roughly 3 s in scene 2, and none anywhere else.
(function () {
  'use strict';
  const steps = [{ label: 'one', at: 0.2 }, { label: 'two', at: 0.7 }, { label: 'three', at: 1.2 }, { label: 'four', at: 1.7 }];
  Reel.video({
    scenes: [
      {
        bg: 'day', decor: false, transition: { intro: false }, title: { text: 'Always *moving*', at: 0 },
        camera: { move: 'drift', amount: 0.12 },
        block: { type: 'flow', steps, at: 0 },
      },
      {
        bg: 'day', decor: false, title: { text: 'Holding *still*', at: 0 }, camera: 'static',
        block: { type: 'figure', object: 'leaf', label: 'nothing moves', at: 0 },
      },
      {
        bg: 'day', decor: false, title: { text: 'Moving *again*', at: 0 },
        camera: { move: 'drift', amount: 0.12, dir: 'left' },
        block: { type: 'flow', steps, at: 0 },
      },
    ],
  });
})();
