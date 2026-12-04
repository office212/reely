//@title Paper Seasons
//@bg #142430
//@ui #ffd84d
//@style papercut
//@fonts default
//@music mood=calm key=D tempo=120 arp=on sub=on
//@durations 4, 4
//@texture static
//@loop on
//
// expect: ok
//
// Wave 6's halves in a seamless paper loop (modules/multiplane.js · modules/colorscript.js): video-level planes in
// papercut (no blur: the planes cast cut-out shadows whose length follows the focus), a moon track shown on the far
// plane, the rack written as the video camera's keys (`focus` on a key) and a colour script written as keys — night
// ocean to a warm dusk and back — that closes over the loop with the camera and the focus: frame(D) is frame(0).
(function () {
  'use strict';
  Reel.video({
    tracks: [{ id: 'moon', object: 'moon', size: 180, keys: { x: [[0, 820], [4, 700, 'ioSine'], [8, 820, 'ioSine']], y: 640 } }],
    camera: [[0, { zoom: 1, focus: 'boughs' }], [4, { zoom: 1.06, focus: 'figure' }, 'ioSine'], [8, { zoom: 1, focus: 'boughs' }, 'ioSine']],
    lens: { aperture: 0.6, haze: { amount: 0.3 } },
    colorscript: [[0, { palette: 'ocean', temp: -0.4 }], [4, { palette: 'sunset', temp: 0.5, grade: 'film' }, 'ioSine'], [8, { palette: 'ocean', temp: -0.4 }, 'ioSine']],
    planes: [
      { id: 'sky', depth: 0.1, track: 'moon' },
      { id: 'hills', depth: 0.3, objects: [{ object: 'mountain', at: [200, 1260], size: 560 }, { object: 'mountain', at: [900, 1280], size: 600 }] },
      { id: 'boughs', depth: 2.2, objects: [{ object: 'leaf', at: [60, 1650], size: 260 }, { object: 'leaf', at: [1010, 1620], size: 240, flip: true }] },
    ],
    scenes: [
      { bg: 'night', title: { text: 'Night *tide*', at: 0 }, block: { type: 'figure', object: 'fish', label: 'low tide', size: 340, at: 0 } },
      { bg: 'warm', title: { text: 'Warm *dusk*', at: 0 }, block: { type: 'figure', object: 'sun', label: 'dusk', size: 340, at: 0 } },
    ],
  });
})();
