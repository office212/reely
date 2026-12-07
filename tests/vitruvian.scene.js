//@title The Vitruvian cast
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3, 3, 3, 3, 3, 3, 3, 3
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// The cast on the CC0 Vitruvian character (assets/vitruvian/*.glb, tools/vitruvian.py): a headshot and a full-length
// shot of every person, and `build` as a body morph. `reely preview tests/vitruvian.scene.js --scene N` (1–4 headshots,
// 5–8 full length, 9–10 a heavy and a slim man).
(function () {
  'use strict';
  const head = (object, options) => ({ bg: 'soft', title: '', shot: { subject: { object, options }, light: 'studio', camera: { move: 'static', size: 'headshot', lens: 85, fstop: 4 } } });
  const full = (object, options) => ({ bg: 'soft', title: '', shot: { subject: { object, options }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'full' } } });
  Reel.video({
    scenes: [
      head('woman', { eyes: 'green', face: { smile: 0.3 } }),
      head('man', {}),
      head('elder', {}),
      head('child', { tone: 'brown', hair: 'curly' }),
      full('woman', {}),
      full('man', {}),
      full('elder', {}),
      full('child', { tone: 'brown', hair: 'curly' }),
      full('man', { build: 'heavy' }),
      full('man', { build: 'slim' }),
    ],
  });
})();
