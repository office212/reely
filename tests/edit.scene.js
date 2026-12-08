//@title The Edit Inside a Scene
//@bg #0d1b2a
//@ui #ffffff
//@style flat
//@palette arctic
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration edit.narration.json
//
// expect: ok
//
// The fixture of stage 20, "the director's eye" (modules/edit.js): an edit inside a scene, timed by the narration's words
// (`reely narrate --estimate`). Scene 1 punches in on its starred word ('auto'); scene 2 cuts between two angles of the
// 2D camera on its phrases (coverage); scene 3 cuts away to a picture of a snowflake while the narrator talks on and
// punches in on a written word; scene 4 cuts away to a number. tests/browser/edit.py measures the pixels,
// tests/unit/edit.test.js the plans, and `reely storyboard` draws it.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'cool',
        title: 'Ice *floats*',
        say: 'Ice is just solid water, and yet it *floats* on the water it came from.',
        block: { type: 'figure', object: 'ice', label: 'solid water', at: 0 },
        punch: 'auto',
      },
      {
        bg: 'day',
        title: 'Two ways to look',
        say: 'Look at it from far away, and it is a cube. Come closer, and the cube is full of tiny gaps. The gaps are where the lightness lives.',
        block: { type: 'figure', object: 'hexagon', label: 'an open lattice', at: 0 },
        coverage: { angles: ['wide', 'medium'] },
      },
      {
        bg: 'night',
        title: 'Open *crystals*',
        say: 'When water freezes, its molecules lock into open hexagons, like a snowflake.',
        block: { type: 'figure', object: 'molecule', label: 'water molecules', at: 0 },
        insert: { at: '@snowflake-0.2', dur: 1.4, object: 'snowflake', label: 'a snowflake' },
        punch: ['@hexagons'],
      },
      {
        bg: 'warm',
        title: 'Lighter',
        say: 'So the same water takes up more room, and it floats.',
        block: { type: 'figure', object: 'drop', label: 'liquid water', at: 0 },
        insert: { at: '@room-0.3', dur: 1.6, block: { type: 'counter', to: 9, suffix: '%', unit: 'more room', at: 0 } },
      },
    ],
  });
})();
