//@title Camera Moves
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3, 3, 3
//
// expect: ok
//
// The camera's named moves at their default amounts, one per scene over a block scene (with camera_moves_b and
// camera_moves_c: all eleven). Here: push-in (toward the middle of the stage), pull-out, drift and orbit. The title and
// the captions stay put; the background moves at a third of the content's travel and never shows its edge.
// tests/browser/camera.py measures them; `reely preview tests/camera_moves.scene.js --scene N --at S` shows them.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'Push *in*', camera: 'push-in', block: { type: 'figure', object: 'sun', label: 'push-in', at: 0.3 } },
      { bg: 'cool', title: 'Pull *out*', camera: 'pull-out', block: { type: 'figure', object: 'globe', label: 'pull-out', at: 0.3 } },
      { bg: 'warm', title: 'A slow *drift*', camera: 'drift', block: { type: 'comparison', left: { object: 'drop', label: 'left' }, right: { object: 'flame', label: 'right' }, at: 0.3 } },
      { bg: 'night', title: 'An *orbit*', camera: 'orbit', block: { type: 'figure', object: 'moon', label: 'orbit', at: 0.3 } },
    ],
  });
})();
