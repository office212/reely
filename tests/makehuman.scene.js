//@title The MakeHuman cast
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3, 3, 3, 3, 3, 3
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// The cast on the MakeHuman CC0 base mesh (assets/makehuman/human.glb, tools/makehuman.py): a headshot and a full-length
// shot of every person. `reely preview tests/makehuman.scene.js --scene N` (1–4 headshots, 5–8 full length).
(function () {
  'use strict';
  // options.base: 'makehuman' — the Vitruvian cast (assets/vitruvian/) is the default for man, woman and elder
  const mh = o => Object.assign({ base: 'makehuman' }, o);
  const head = (object, options) => ({ bg: 'soft', title: '', shot: { subject: { object, options: mh(options) }, light: 'studio', camera: { move: 'static', size: 'headshot', lens: 85, fstop: 4 } } });
  const full = (object, options) => ({ bg: 'soft', title: '', shot: { subject: { object, options: mh(options) }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'full' } } });
  Reel.video({
    scenes: [
      head('woman', { eyes: 'green', face: { smile: 0.3 } }),
      head('man', {}),
      head('elder', {}),
      head('child', {}),
      full('woman', {}),
      full('man', {}),
      full('elder', {}),
      full('child', {}),
    ],
  });
})();
