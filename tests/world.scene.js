//@title The World Alive
//@bg #0b0d12
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=84 arp=off sub=on
//@narration world.narration.json
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// Stage 17 of PROGRAM.md: the world alive. 1 · a sunset inside one scene (a light track golden → twilight → night), the
// street's lamps coming up with the dark. 2 · rain that starts on a word: the drops thicken, the street gets wet and
// mirrors, the room tone crossfades to rain. 3 · the room's floor lamp switched on a word, with a strike flicker.
// 4 · a phone's screen lighting a face from below. 5 · a glass of water that bends the room behind it. 6 · breath vapour
// in the cold, and a dog that watches the speaker. tests/browser/world.py, tests/unit/world.test.js.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'warm', title: '', say: 'Watch the sun go down over the street, as the lamps come on.', transition: { intro: false },
        shot: { subject: { object: 'woman', options: { seed: 7, hair: 'bun', outfit: 'coat' } }, set: 'street', light: [['@start', 'golden'], ['@down', 'twilight'], ['@end', 'night']], camera: { move: 'static', size: 'medium' } } },
      { bg: 'cool', title: '', say: 'Then the rain begins to fall, and soon the whole street is dark and shining wet.',
        shot: { subject: { object: 'man', options: { seed: 21, outfit: 'jacket' } }, set: 'street', light: 'overcast', weather: [['@start', null], ['@rain', 'rain']], camera: { move: 'static', size: 'full' } } },
      { bg: 'night', title: '', say: 'At night the room is dark, until the lamp comes on.',
        shot: { subject: { object: 'woman', options: { seed: 7, hair: 'bun' } }, set: 'room', light: 'night', practical: '@lamp', camera: { move: 'static', size: 'full' } } },
      { bg: 'night', title: '', say: 'He checks his phone, and its cold glow lights his face.',
        shot: { subject: { object: 'man', options: { seed: 21, outfit: 'jacket' } }, set: 'studio', light: 'night', screen: { on: '@phone' }, camera: { move: 'static', size: 'close' } } },
      { bg: 'soft', title: '', say: 'A glass of water bends the room behind it.',
        shot: { subject: { object: 'glass', options: { fill: 0.6 } }, set: 'room', light: 'window', camera: { move: 'static', size: 'medium', height: 'eye' } } },
      { bg: 'cool', title: '', say: 'On a cold morning, every breath you take turns into a little white cloud.',
        shot: { subject: [{ object: 'man', options: { lips: true, seed: 21, outfit: 'coat' } }, { object: 'dog', options: { color: 'golden' } }], set: 'snow', light: 'dawn', cold: true, camera: { move: 'static', size: 'medium' } } },
    ],
  });
})();
