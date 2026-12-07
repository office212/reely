//@title A model file
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// styles/_gltf.js: tests/model.glb (written by tests/model_glb.py — skinned to two joints, two morph targets, a "skin"
// material, a clip "Sway") embedded by build.py and played at scene time: the clip, a held pose, the morphs.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'soft', title: '', shot: { subject: { model: 'model.glb', options: { clip: 'Sway', height: 1.6 } }, light: 'studio', camera: { move: 'static', size: 'medium' } } },
      { bg: 'soft', title: '', shot: { subject: { model: 'model.glb', options: { pose: ['Sway', 1], morphs: { jawOpen: 1 } } }, light: 'studio', camera: { move: 'static', size: 'medium' } } },
      { bg: 'day', title: '', shot: { subject: [{ model: 'model.glb', options: { clip: 0, speed: 2 } }, 'cube'], set: 'sand', light: 'golden', camera: { move: 'drift', size: 'full' } } },
    ],
  });
})();
