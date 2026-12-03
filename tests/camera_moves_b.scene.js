//@title Camera Moves B
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3, 3, 3
//
// expect: ok
//
// The camera's named moves, part two (see camera_moves.scene.js): rise and descend (a crane: the world sinks or rises,
// the background at a third of the travel), tilt-up (starts on the ground and lands on the subject in 2.4 s) and
// handheld (a seeded breathing, the same every render).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: 'Crane *up*',
        camera: 'rise',
        block: { type: 'flow', steps: [{ label: 'low' }, { label: 'higher' }, { label: 'highest' }], at: 0.3 },
      },
      { bg: 'soft', title: 'Crane *down*', camera: 'descend', block: { type: 'counter', to: 42, suffix: '%', unit: 'of the way', at: 0.3 } },
      { bg: 'cool', title: 'Tilt *up*', camera: 'tilt-up', block: { type: 'figure', object: 'tree', label: 'tilt-up', at: 0.3 } },
      { bg: 'night', title: 'By *hand*', camera: 'handheld', block: { type: 'figure', object: 'bulb', label: 'handheld', at: 0.3 } },
    ],
  });
})();
