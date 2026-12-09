//@title A World On The Grid
//@bg #c7e3ff
//@ui #ffc53d
//@style isometric
//@fonts default
//@music mood=playful key=F tempo=104 arp=on sub=on
//@narration isoworld.narration.json
//
// expect: ok
//
// The isometric diorama (styles/isometric.js): every library object that has a model standing on the tiles (house, tree,
// mountain, drop, ice, phone, bulb, globe; sun and cloud floating over their shadow), an object without one on its plot
// (heart), the four grounds (meadow, water, city, lab — by mood, scene 6 written: bg: { mood, ground }), a graph whose
// bars are columns, a flow of tiles joined by stepping stones, a timeline as a road, a counter — under camera moves
// (the ground moves with the scene, the sky behind it, the near scenery before it). tests/browser/isoworld.py looks at it.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: { text: 'A house on the *hill*', at: 0 }, say: 'A small house stands on the hill, under the sun.', transition: { intro: false }, camera: 'push-in',
        blocks: [{ type: 'figure', object: 'house', slot: 'left', at: 0, label: 'home' }, { type: 'figure', object: 'sun', slot: 'right', at: '@sun', label: 'the sun' }] },
      { bg: 'cool', title: 'Water and *ice*', say: 'A drop of water freezes into a cube of ice.', camera: { move: 'drift', dir: 'left' },
        block: { type: 'comparison', left: { object: 'drop', label: 'water' }, right: { object: 'ice', label: 'ice', at: '@cube' }, highlight: 'right' } },
      { bg: 'night', title: 'The city at *night*', say: 'At night every phone and every bulb lights up.', camera: 'orbit',
        blocks: [{ type: 'figure', object: 'phone', slot: 'left', at: 0, label: 'a phone' }, { type: 'figure', object: 'bulb', slot: 'right', at: '@bulb', label: 'a bulb' }] },
      { bg: 'soft', title: 'Measured in the *lab*', say: 'In the lab we count, and the bars grow tall.', camera: 'rise',
        block: { type: 'graph', data: [{ label: 'one', value: 1 }, { label: 'two', value: 2.4, at: '@bars' }, { label: 'three', value: 4, at: '@tall' }], highlight: 2, at: 0.4 } },
      { bg: 'warm', title: 'Step by *step*', say: 'First the tree grows, then the cloud comes, then it rains.',
        block: { type: 'flow', steps: [{ label: 'a tree grows', object: 'tree' }, { label: 'a cloud comes', at: '@cloud' }, { label: 'it rains', at: '@rains' }] } },
      { bg: { mood: 'vivid', ground: 'meadow' }, title: 'Around the *world*', say: 'Mountains rise all around the world.', camera: 'pull-out',
        blocks: [{ type: 'figure', object: 'mountain', slot: 'left', at: 0, label: 'a mountain' }, { type: 'figure', object: 'globe', slot: 'right', at: '@world', label: 'the world' }] },
      { bg: 'cool', title: 'A road through *time*', say: 'Yesterday a cloud, today the rain, tomorrow the sea.',
        block: { type: 'timeline', events: [{ when: 'yesterday', label: 'a cloud', object: 'cloud' }, { when: 'today', label: 'the rain', at: '@today' }, { when: 'tomorrow', label: 'the sea', at: '@tomorrow' }] } },
      { bg: 'day', title: 'With all my *heart*', say: 'And one big number, with all my heart.',
        blocks: [{ type: 'figure', object: 'heart', slot: 'top', at: 0 }, { type: 'counter', slot: 'bottom', to: 100, suffix: '%', label: 'on the grid', at: '@number' }] },
    ],
  });
})();
