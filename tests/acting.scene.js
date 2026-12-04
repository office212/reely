//@title Acting
//@bg #10131f
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=playful key=C tempo=120 lock=off arp=on sub=on
//@narration acting.narration.json
//
// expect: ok
//
// Automatic acting and lip-sync (modules/kinetic.js): the actor's pose track is derived from each say by the rules in
// Reel.kinetic.ACT — a greeting waves, "you" points, a question thinks, a list is counted off, an exclamation is a wow
// — and its mouth moves with the narration (espeak-ng, `reely narrate tests/acting.scene.js`; build.py measures the
// voice into window.__VOICE__: level and spectral centroid → closed / open / wide / round). Scene 1 is flat (the shared
// face), scene 2 papercut (the beak opens with the voice), scene 3 pixel (block mouths), through living-style worlds.
// Scene 3 writes its own pose track: it wins over act: 'auto' while the lips still move. tests/browser/kinetic.py looks
// at the mouths mid-word.
(function () {
  'use strict';
  const actor = o => Object.assign({ act: 'auto', x: 540, y: 1390, scale: 0.6, enter: 0 }, o);
  Reel.video({
    scenes: [
      { bg: 'day', title: { text: 'Hello!', at: 0 }, say: 'Hello there! Do you know why ice floats?', actor: actor() },
      { bg: 'day', world: 'papercut', title: { text: 'Three things', at: 0 }, say: 'It is cold, light, and full of air!', actor: actor() },
      { bg: 'day', world: 'pixel', title: { text: 'Look up', at: 0 }, say: 'Look at the frozen lake.', actor: actor({ pose: [[0, 'idle'], ['@lake', 'cheer']] }) },
    ],
  });
})();
