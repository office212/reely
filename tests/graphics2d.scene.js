//@title Graphics on the page
//@bg #1f2340
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=calm key=D tempo=90 arp=off sub=on
//@narration graphics2d.narration.json
//
// expect: ok
// Stage 18 of PROGRAM.md in a 2D style: one-word captions (a *starred* word in the highlight), a pin pointing at a
// point of the frame that a push-in carries with the world, and an `into` cut that zooms into the sun and opens the
// next scene's diagram out of it. tests/browser/graphics.py checks the captions on it.
(function () {
  'use strict';
  Reel.video({
    captionStyle: { mode: 'word', upper: true },
    scenes: [
      { bg: 'day', title: { text: 'The *sun*', at: 0 }, say: 'The sun is a ball of *burning* gas.',
        camera: 'push-in',
        blocks: [
          { type: 'figure', object: 'sun', size: 420, at: 0 },
          { type: 'pin', text: 'the core', to: [540, 880], side: 'below-right', at: '@ball' },
        ] },
      { bg: 'night', title: 'Inside the *sun*', say: 'Inside, the core is hotter than anything on Earth.',
        transition: { type: 'into', target: 'figure', duration: 1.1 },
        block: { type: 'cutaway', shape: 'rings', at: 0, layers: [{ label: 'surface', color: 1 }, { label: 'core', color: 2, at: '@core' }] } },
    ],
  });
})();
