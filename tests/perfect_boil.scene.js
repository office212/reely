//@title Perfect: a texture that boils
//@bg #f2e6cf
//@ui #2d2a26
//@style retro
//@texture live
//@fonts default
//@music mood=calm key=C tempo=90 arp=off sub=off
//@durations 3, 3
//
// expect: ok
//
// The fixture `reely perfect` must fix in one pass (tests/browser/perfect.py, SLOW): //@texture live asks for retro's film
// weave, which re-seats the paper grain twelve times a second under everything — `reely check` warns "texture boils … use
// //@texture static" and `reely judge`'s cost measure fails on it. Everything else clears the bar: frame 0 is a picture
// (no opening wipe, the title there at once, the sun rising into it under a settling camera), steps keep entering and the
// camera keeps moving, the layout is clean. One mechanical edit — //@texture static — and the next judge passes.
(function () {
  'use strict';
  const steps = (...labels) => labels.map((label, k) => ({ label, at: 0.05 + 0.45 * k }));
  Reel.video({
    scenes: [
      {
        bg: 'day', decor: false, transition: { intro: false }, title: { text: 'Paper *grain*', at: 0 },
        camera: { move: 'settle', amount: 0.15 },
        blocks: [
          { type: 'figure', object: 'sun', slot: 'top', at: 0.05 },
          { type: 'flow', direction: 'right', slot: 'bottom', steps: [{ label: 'pulp', at: 1.0 }, { label: 'press', at: 1.6 }, { label: 'dry', at: 2.2 }] },
        ],
      },
      {
        bg: 'warm', decor: false, title: { text: 'Then *printed*', at: 0 }, camera: { move: 'drift', amount: 0.1 },
        block: { type: 'flow', steps: steps('ink', 'press', 'sheet', 'stack'), at: 0 },
      },
    ],
  });
})();
