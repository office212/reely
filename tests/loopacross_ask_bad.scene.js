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
// expect: build-error the scene file no longer asks for it
//
// The manifest (loopacross.narration.json) runs the last sentence across the wrap; this file does not ask for that:
// the build refuses the manifest, as it refuses one made for another pace.
(function () {
  'use strict';
  const fig = (object, label, extra) => Object.assign({ type: 'figure', object, label }, extra);
  Reel.video({
    loop: { seam: 'auto' },
    sfx: [{ at: '4:@starts', fx: 'pop' }],
    scenes: [
      { bg: 'warm', title: 'Water goes *round*', say: 'The sun warms the sea, and the water rises.', block: fig('sun', 'heat') },
      { bg: 'cool', title: 'Up into *clouds*', say: 'High up it cools and gathers into clouds.', block: fig('cloud', 'tiny drops') },
      { bg: 'night', title: 'Then it *falls*', say: 'The drops grow heavy and fall as rain.', block: fig('drop', 'rain') },
      { bg: 'day', title: 'Back to the *sea*', say: 'Rivers carry it down the hills and back to the sea, and then it starts again.', block: fig('wave', 'the sea', { params: { cycles: 2.5 } }) },
    ],
  });
})();
