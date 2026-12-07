//@title The cast
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@narration cast.narration.json
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// The realistic cast (styles/_cast.js): a speaking face in close-up (the facial rig on the narration), a full-length
// person, two people side by side, and an animal. `reely preview tests/cast.scene.js --scene 1` is the close-up.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'soft',
        title: { text: '', at: 0 },
        say: 'Hello there! I was sculpted in code, and I can talk to you.',
        shot: { subject: { object: 'woman', options: { lips: true, act: 'auto', eyes: 'green' } }, light: 'studio', camera: { move: 'push-in', size: 'headshot', lens: 85, fstop: 2.8 } },
      },
      {
        bg: 'warm',
        title: '',
        say: 'Every member of the cast stands, breathes and blinks on its own.',
        shot: 'man on sand, golden hour, slow push-in, medium',
      },
      {
        bg: 'cool',
        title: '',
        say: 'Old and young, side by side.',
        shot: { subject: [{ object: 'elder', options: { lips: true } }, { object: 'child', options: { hair: 'curly', tone: 'brown' } }], set: 'studio', light: 'overcast', camera: { move: 'drift', size: 'full' } },
      },
      {
        bg: 'day',
        title: '',
        say: 'And a good dog.',
        shot: { subject: { object: 'dog', options: { mood: 'happy' } }, set: 'tundra', light: 'day', camera: { move: 'orbit', size: 'medium' } },
      },
    ],
  });
})();
