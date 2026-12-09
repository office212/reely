//@title The Water Loop, Said Round
//@bg #0b1d33
//@ui #ffd166
//@style flat
//@palette arctic
//@fonts default
//@music mood=playful key=A tempo=112 arrange=on
//@narration loopacross.narration.json
//@loop on
//@texture static
//
// expect: ok
//
// A narrated loop whose last sentence runs on across the wrap (tools/across.py): `loop: { narration: 'across' }` makes
// `reely narrate` cut the picture from the last scene into scene 1 in the pause before the last phrase — "and it starts
// again" is heard over scene 1's opening, the bounce folding the tail that runs past the end onto the head; the captions
// wrap with it (the chip on the first frame is the chip on the last) and an sfx timed on that phrase ('4:@starts') sounds
// in scene 1's head. `reely loopqa tests/loopacross.scene.js` passes on it (tests/browser/loopacross.py).
(function () {
  'use strict';
  const fig = (object, label, extra) => Object.assign({ type: 'figure', object, label }, extra);
  Reel.video({
    loop: { seam: 'auto', narration: 'across' },
    sfx: [{ at: '4:@starts', fx: 'pop' }],
    scenes: [
      { bg: 'warm', title: 'Water goes *round*', say: 'The sun warms the sea, and the water rises.', block: fig('sun', 'heat') },
      { bg: 'cool', title: 'Up into *clouds*', say: 'High up it cools and gathers into clouds.', block: fig('cloud', 'tiny drops') },
      { bg: 'night', title: 'Then it *falls*', say: 'The drops grow heavy and fall as rain.', block: fig('drop', 'rain') },
      { bg: 'day', title: 'Back to the *sea*', say: 'Rivers carry it down the hills and back to the sea, and then it starts again.', block: fig('wave', 'the sea', { params: { cycles: 2.5 } }) },
    ],
  });
})();
