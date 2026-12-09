//@title Why Do Leaves Fall?
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@narration variety.narration.json
//
// expect: ok
//
// The reference scene of `reely style distance` (tools/stylediff.py): the same four scenes drawn in every style, so
// what differs between two contact frames is the style alone. Every scene holds what a video is made of — a title, a
// figure with its label, a chart, the style's character, the captions — and everything is there from the scene's first
// frame (`at: 0`, `enter: 'none'`, `actor.enter: 0`), so a frame anywhere in a scene is the composed picture.
// Do not change it lightly: tests/variety.signatures.json caches each style's signature against this file's hash.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: { text: 'Why do leaves *fall?*', at: 0 },
        say: 'Every autumn a tree lets go of its leaves.',
        actor: { pose: 'point', x: 230, y: 1390, scale: 0.6, from: 'left', enter: 0 },
        transition: { intro: false },
        block: { type: 'figure', object: 'tree', label: 'an oak in autumn', badge: '?', at: 0 },
      },
      {
        bg: 'cool',
        title: { text: 'Daylight *shrinks*', at: 0 },
        say: 'The days get shorter, and the light runs out.',
        block: { type: 'graph', at: 0, data: [{ label: 'June', value: 16 }, { label: 'Aug', value: 14 }, { label: 'Oct', value: 11 }, { label: 'Dec', value: 8 }], unit: ' h', highlight: 3, axis: 'hours of daylight' },
      },
      {
        bg: 'night',
        title: { text: 'Sugar or *sleep*', at: 0 },
        say: 'A leaf costs more than it makes, so the tree seals it off.',
        actor: { pose: 'think', x: 230, y: 1390, scale: 0.6, from: 'left', enter: 0 },
        block: { type: 'comparison', enter: 'none', left: { object: 'sun', label: 'summer', note: 'makes sugar' }, right: { object: 'snowflake', label: 'winter', note: 'costs water' }, highlight: 'right' },
      },
      {
        bg: 'warm',
        title: { text: 'A clean *break*', at: 0 },
        say: 'A thin layer of cells lets the leaf drop away.',
        block: { type: 'flow', at: 0, steps: [{ label: 'Light fades', object: 'sun' }, { label: 'Cells seal the stem', object: 'leaf' }, { label: 'The leaf drops', object: 'drop' }] },
      },
    ],
  });
})();
