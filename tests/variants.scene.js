//@title Why Does Ice Float?
//@bg #0d1b2a
//@ui #ffffff
//@style flat
//@palette arctic
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration variants.narration.json
//
// expect: ok
//
// The fixture of `reely variants` (tools/variants.py) and `reely poster` (tools/poster.py): three short narrated scenes
// (timed with `reely narrate --estimate`), a title, a block and a number in the narration, so every axis applies —
// style, palette, hook (a question or the number 9 %), pace (timed again with --estimate), music, tension.
// tests/unit/variants_test.py and tests/unit/poster_test.py test the pure parts.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'cool',
        title: 'Ice *floats*',
        say: 'Ice is just solid water, and yet it floats.',
        block: { type: 'figure', object: 'ice', label: 'solid water', badge: '?', at: '@ice' },
      },
      {
        bg: 'day',
        title: 'Lighter by *nine percent*',
        say: 'Frozen water takes up 9 percent more room.',
        block: { type: 'counter', to: 9, suffix: '%', unit: 'more room', object: 'snowflake', land: '@room' },
      },
      {
        bg: 'night',
        title: 'Open *crystals*',
        say: 'Its molecules lock into open hexagons.',
        block: { type: 'figure', object: 'hexagon', label: 'open lattice', at: '@hexagons-0.3' },
      },
    ],
  });
})();
