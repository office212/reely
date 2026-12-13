//@title Plated words
//@bg #1f2340
//@ui #ffd84d
//@style origami
//@fonts default
//@music mood=calm key=D tempo=90 arp=off sub=on
//@narration captions_plate.narration.json
//
// expect: ok
// One word at a time on the style's chip (captionStyle: { mode: 'word', plate: true }): the plate is never a ghost —
// drawn in full or not at all. From one word to the next it stays and eases to the new word's width; after a pause it
// shrinks away whole and pops back with the next word. A light scene and a dark one behind it, and a kinetic scene that
// keeps its captions (captions: true) between them. tests/browser/captions_ghost.py checks it, with tests/captions.scene.js.
(function () {
  'use strict';
  Reel.video({
    captionStyle: { mode: 'word', plate: true },
    scenes: [
      { bg: 'day', title: { text: 'Why *bubbles* rise', at: 0 }, say: 'A bubble is lighter than the water around it. So the water pushes it up.',
        block: { type: 'figure', object: 'drop', label: 'one bubble', at: 0 } },
      { bg: 'night', title: 'Small ones are *slow*', say: 'Small bubbles climb slowly, and big ones race.',
        block: { type: 'kinetic', style: 'pop', slot: 'top', captions: true } },
      { bg: 'vivid', title: 'And then they *pop*', say: 'At the surface the skin breaks.',
        block: { type: 'counter', to: 250, suffix: ' ms', label: 'to pop', at: 0 } },
    ],
  });
})();
