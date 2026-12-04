//@title Eye Jump
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4, 4
//
// expect: ok
//
// tools/eyetrace.py's bad cut (tests/eyetrace_fixed.scene.js is the same video, fixed): scene 1 holds the eye on a
// figure high on the left; scene 2 opens on a figure low on the right with its label under it — the eye must cross
// about half the frame's diagonal at the cut. `reely eyetrace tests/eyetrace_jump.scene.js` flags the cut into scene 2.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: '', block: { type: 'figure', object: 'sun', label: 'here', box: { x: 50, y: 210, w: 320, h: 340 }, at: 0.3 } },
      { bg: 'night', title: '', block: { type: 'figure', object: 'moon', label: 'then here', box: { x: 620, y: 1100, w: 320, h: 400 }, at: 0.2 } },
    ],
  });
})();
