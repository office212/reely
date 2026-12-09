//@title Four Small Accents
//@bg #141a33
//@ui #ffd84d
//@style glass
//@fonts default
//@music mood=wonder key=D tempo=100 arp=on sub=on
//@narration accents.narration.json
//
// expect: ok
//
// modules/accents.js: a ribbon that draws itself from one figure to the other (and one through waypoints), a mosaic that
// reveals a picture tile by tile (diagonal, then from the centre, a value at random), an animated gradient mesh behind a
// scene (and off again in the next), and a spotlight that sweeps onto the figure and moves on to its label.
// tests/unit/accents.test.js checks the maths; tests/browser/isoworld.py renders frames of it.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: { text: 'A path of *light*', at: 0 }, say: 'A signal leaves the phone and flows to the globe.', transition: { intro: false },
        blocks: [
          { type: 'figure', object: 'phone', slot: 'left', at: 0, label: 'here' },
          { type: 'figure', object: 'globe', slot: 'right', at: 0, label: 'there' },
          { type: 'ribbon', from: { block: 1 }, to: { block: 2 }, bend: -0.35, at: '@flows' },
        ] },
      { bg: 'night', title: 'Piece by *piece*', say: 'The picture arrives piece by piece, until it is whole.',
        block: { type: 'mosaic', object: 'globe', label: 'every tile', cols: 7, at: '@piece' } },
      { bg: 'cool', title: 'A living *ground*', say: 'Behind it all the colours drift, slowly, like weather.', mesh: { colors: [1, 3, 'accent', 4], speed: 1 },
        blocks: [
          { type: 'mosaic', value: '42', slot: 'top', order: 'center', cols: 8, rows: 5, at: 0.5, color: 2 },
          { type: 'ribbon', slot: 'bottom', via: [[380, 1060], [700, 1240]], from: [160, 1180], to: [920, 1120], color: 2, at: '@drift' },
        ] },
      { bg: 'night', title: 'In the *spotlight*', say: 'Now look here, at the star, and then read its name.', spotlight: { at: '@look', on: 'figure', to: 'the star', toAt: '@read', hold: 'end' },
        block: { type: 'figure', object: 'star', label: 'the star', at: 0 } },
    ],
  });
})();
