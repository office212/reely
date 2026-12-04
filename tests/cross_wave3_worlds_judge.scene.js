//@title Blueprint Loop
//@bg #10213a
//@ui #ffd84d
//@style retro
//@fonts default
//@music mood=calm key=C tempo=90 arp=off sub=on
//@durations 5.333333, 2.666667
//@loop on
//@texture static
//@motion style
//
// expect: ok
//
// A producer's seamless loop across two worlds (wave 3): retro (the video's own //@style) and blueprint in a palette of
// its own (`Reel.styles['blueprint@arctic']`). Scene 2 is in blueprint (arctic) through a scene `world` — the cut into it
// is the change, through its scan — and the wrap back into scene 1 changes the world again (the loop cuts into scene 1
// from the last scene). Under //@motion style each world moves by its own signature; an over track (a star) rides the
// whole loop and closes its cycle; the camera drifts in every scene. tests/browser/cross_wave3_worlds_judge.py: frame(D)
// is frame(0) across the world change of the wrap (the scan's beam is off the frame at both ends), and the judge's loop
// seam passes.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: 'Draw the *plan*', camera: { move: 'drift', amount: 0.05 },
        block: { type: 'figure', object: 'house', label: 'a small house' } },
      { bg: 'night', title: 'Then the *blueprint*', world: { style: 'blueprint', palette: 'arctic', via: 'scan' },
        camera: { move: 'drift', amount: 0.05, dir: 'left' },
        block: { type: 'figure', object: 'house', label: 'every line measured' } },
    ],
    tracks: [
      { id: 'star', object: 'star', size: 70, layer: 'over', keys: { x: 880, y: 620 }, cycle: { y: { amp: 24, period: 4 }, rot: { amp: 0.2, period: 8 } } },
    ],
  });
})();
