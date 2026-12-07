//@title Scan skin, before and after
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3, 3
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// The scan-baked skin detail (tools/bake_scan.py → assets/makehuman/skin_*.jpg) on MakeHuman's head with its default
// UVs (skinscan_head.glb: `python3 tools/bake_scan.py --base <base.obj> --glb tests/skinscan_head.glb`; the mesh has no
// eyes — they are separate helpers in MakeHuman). Scenes 1 and 3: the skin model's procedural detail; 2 and 4: the same
// skin with maps: 'makehuman'. `reely preview tests/skinscan.scene.js --scene N`.
(function () {
  'use strict';
  const shot = (maps, angle) => ({
    bg: 'soft',
    title: '',
    shot: {
      subject: { model: 'skinscan_head.glb', options: { height: 0.29, skin: Object.assign({ tone: 2.5, age: 45, oil: 0.4 }, maps ? { maps: 'makehuman' } : {}) } },
      light: 'studio',
      camera: { move: 'static', size: 'headshot', lens: 85, fstop: 5.6, angle },
    },
  });
  Reel.video({ scenes: [shot(false, 30), shot(true, 30), shot(false, 75), shot(true, 75)] });
})();
