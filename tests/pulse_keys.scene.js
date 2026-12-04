//@title Pulse Keys
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=playful key=C tempo=120 arp=on sub=on
//@durations 4, 4
//
// expect: ok
//
// The declarative `pulse:` key (read through Reel.beats.drive): a block swells on every beat about its box's centre, a
// track on the bar lines, the camera's zoom on the half-beats. A number is the amount ({ amount, sub, decay, mode }
// for the rest). Without a beat grid the build fails on it (tests/pulse_nogrid_bad.scene.js).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: 'On the *beat*',
        block: { type: 'figure', object: 'heart', label: 'every beat', pulse: 0.06, at: 0.4 },
      },
      {
        bg: 'cool',
        title: 'and the *bar*',
        block: { type: 'counter', to: 120, unit: 'beats a minute', at: 0.4, pulse: { amount: 0.05, sub: 'bar', decay: 0.3 } },
        camera: { move: 'static', pulse: { amount: 0.02, sub: 'half' } },
      },
    ],
    tracks: [{ id: 'drum', object: 'star', size: 90, layer: 'over', keys: { x: 900, y: 600 }, pulse: { amount: 0.2, sub: 'bar' } }],
  });
})();
