//@title Multiplane Loop
//@bg #0f2a33
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=D tempo=120 arp=on sub=on
//@durations 4, 4
//@texture static
//@loop on
//
// expect: ok
//
// A multiplane loop (modules/multiplane.js under //@loop on): video-level planes (global times) drift past on the
// video's camera — keyframes that come back to where they start — and the lens racks from the near plane to the
// figure and back, ending where it starts. Frame(D) is frame(0); tests/browser/multiplane.py runs loopqa on it.
(function () {
  'use strict';
  Reel.video({
    camera: [[0, { x: 540, zoom: 1 }], [4, { x: 600, zoom: 1.05 }, 'ioSine'], [8, { x: 540, zoom: 1 }, 'ioSine']],
    lens: { focus: [[0, 'near'], [2, 'figure', 'ioSine'], [6, 'figure'], [8, 'near', 'ioSine']], aperture: 0.6, haze: { color: '#bfd8e4', amount: 0.4 } },
    planes: [
      { id: 'hills', depth: 0.15, objects: [{ object: 'mountain', at: [260, 1000], size: 760 }, { object: 'mountain', at: [830, 1020], size: 880 }] },
      { id: 'woods', depth: 0.5, objects: [90, 330, 750, 990].map((x, n) => ({ object: 'tree', at: [x, 1200 + (n % 2) * 30], size: 420 })) },
      { id: 'boughs', depth: 2.2, objects: [{ object: 'tree', at: [30, 1300], size: 980 }, { object: 'tree', at: [1060, 1340], size: 1000 }] },
    ],
    scenes: [
      { bg: 'cool', title: { text: 'Round the *woods*', at: 0 }, block: { type: 'figure', object: 'house', label: 'home', size: 360, at: 0 } },
      { bg: 'cool', title: { text: 'And back *again*', at: 0 }, block: { type: 'figure', object: 'tree', label: 'the old oak', size: 360, at: 0 } },
    ],
  });
})();
