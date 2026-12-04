//@title Eye Led
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4, 4
//
// expect: ok
//
// tests/eyetrace_jump.scene.js fixed: the same two figures, but the cut into scene 2 is a match cut from 'figure' to
// 'figure' — the sun travels and scales into the moon, so the eye is carried across the frame on purpose (the moon is
// there on its scene's first frame: at: 0). `reely eyetrace tests/eyetrace_fixed.scene.js` flags nothing.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: '', block: { type: 'figure', object: 'sun', label: 'here', box: { x: 50, y: 210, w: 320, h: 340 }, at: 0.3 } },
      { bg: 'night', title: '', transition: { type: 'match', from: 'figure', to: 'figure', duration: 0.9 },
        block: { type: 'figure', object: 'moon', label: 'then here', box: { x: 620, y: 1100, w: 320, h: 400 }, at: 0 } },
    ],
  });
})();
