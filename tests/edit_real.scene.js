//@title The edit inside a realistic scene
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@narration edit_real.narration.json
//
// expect: ok
//
// Stage 20 (modules/edit.js) on the 3D camera, with things (no cast: a light check): scene 1 cuts between a wide and a
// close angle of its boulder on the phrases (coverage) and punches in on its starred word — a longer lens where the
// camera stands; scene 2 cuts away to another shot (an insert's own world) while the narrator talks on.
// tests/browser/edit_real.py reads the probe and the pixels.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'cool',
        title: 'Two angles',
        say: 'From far away it is only a rock. Come closer, and it is *ancient*, cracked by a million winters.',
        shot: 'boulder on rock at dawn, mist, drift, medium',
        coverage: ['wide', 'close'],
        punch: 'auto',
      },
      {
        bg: 'night',
        title: 'A cutaway',
        say: 'A glowing ball sits in the dark, and somewhere far away an iceberg drifts.',
        shot: { subject: 'orb', set: 'studio', light: 'studio', camera: { move: 'static', size: 'medium' } },
        insert: { at: '@iceberg-0.2', dur: 1.6, shot: 'iceberg on water, overcast, static, full' },
      },
    ],
  });
})();
