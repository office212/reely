//@title Camera Guard
//@bg #10131f
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=upbeat key=E tempo=120 arp=on sub=on
//@durations 4.5, 4
//
// expect: ok
//
// The camera keeps the text safe by itself (modules/camera.js, GUARD). Scene 1 is the peak of a tension curve: a strong
// push-in (× 1.6 energy at tension 1), the peak's punch on every beat and its sway, about the middle of the stage — and a
// label at the lower right of the stage. Without the guard the camera carries the label into the button column (the
// layout QA's error; tests/browser/camera_guard.py shows it with the guard turned off); with it the push-in stops just
// short of the column, smoothly. Scene 2 is calm, its push-in gentle and its text in the middle: never near a limit, so
// the camera there is exactly as written.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        tension: 1,
        bg: 'vivid',
        title: { text: 'The *peak*', at: 0 },
        camera: { move: 'push-in', amount: 0.2 },
        block: { type: 'figure', object: 'bolt', label: 'a label at the edge', size: 300, at: 0, box: { x: 500, y: 860, w: 410, h: 460 } },
      },
      {
        tension: 0.3,
        bg: 'soft',
        title: { text: 'Calm', at: 0 },
        camera: 'push-in',
        block: { type: 'figure', object: 'cloud', label: 'still air', size: 360, at: 0 },
      },
    ],
  });
})();
