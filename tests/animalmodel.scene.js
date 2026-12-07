//@title A licensed animal
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// styles/_cast.js's animal models: the dog played by assets/animals/fox.glb (the Khronos Fox, imported by
// tools/animal_import.py) — scene 1 with no idle clip (the channels breathe, the head and tail move, a fur groom over the
// model), scene 2 its look-around clip ("Survey") under a coat tint.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: '', shot: { subject: { object: 'dog', options: { model: 'fox' } }, set: 'tundra', light: 'day', camera: { move: 'static', size: 'medium' } } },
      { bg: 'warm', title: '', shot: { subject: { object: 'dog', options: { model: 'fox', pose: 'look', coat: '#d8c0a0', mood: 'happy' } }, set: 'snow', light: 'golden', camera: { move: 'push-in', size: 'medium' } } },
    ],
  });
})();
