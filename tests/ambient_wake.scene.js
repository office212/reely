//@title A hero wakes
//@bg #10131f
//@ui #ffd84d
//@style flat
//@palette citrus
//@fonts default
//@music mood=calm key=C tempo=90
//@durations 6, 6
//
// expect: ok
// modules/ambient.js: a hero there from its scene's first frame (`enter: 'none'`) holds still through the opening — frame 0
// is the scene's picture — and wakes 2.5 s in: its breath and bob ease in over a second (Reel.ambient.WAKE). Scene 2 has
// the same hero with `ambient: false`: still all the way. tests/browser/ambient.py measures it on the pixels.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: { text: 'There from *frame 0*', at: 0 }, transition: { type: 'cut', intro: false },
        decor: false, block: { type: 'figure', object: 'sun', label: 'it wakes', enter: 'none' } },
      { bg: 'day', title: { text: 'Switched *off*', at: 0 }, transition: { type: 'cut' }, ambient: false, decor: false,
        block: { type: 'figure', object: 'sun', label: 'it holds still', enter: 'none' } },
    ],
  });
})();
