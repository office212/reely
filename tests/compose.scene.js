//@title Compositions
//@bg #10213a
//@ui #ffd84d
//@style flat
//@palette ocean
//@fonts default
//@music mood=wonder key=D tempo=96
//@durations 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5, 3.5
//
// expect: ok
// blocks.js `compose:` — every composition of the common blocks once, settled from the first frame (at: 0), with the
// labels as long as a delivered video writes them: figure hero-left (badge, note), hero-right, thirds; counter number,
// hero-left; comparison diagonal (values, notes, a highlight); flow stairs (four steps); timeline zigzag (icons); graph
// rows (a highlight, an axis); zoom mirror. tests/unit/compose.test.js checks the geometry (the hero at least as large as
// the default layout's); scenes 1 and 6 move the camera (a push-in, a drift): the safe guard keeps the heroes set against
// the margin inside the safe zone. tests/browser/compose.py renders frames of it in neon, woodcut and glossy.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: { text: 'Hero on the *left*', at: 0 }, transition: { intro: false }, camera: { move: 'push-in', amount: 0.14 },
        block: { type: 'figure', object: 'tree', label: 'a hundred metres tall', note: 'and still it drinks', badge: '?', at: 0, compose: 'hero-left' } },
      { bg: 'cool', title: { text: 'Hero on the *right*', at: 0 }, transition: { type: 'cut' },
        block: { type: 'figure', object: 'globe', label: 'forests lift rivers into the sky', badge: '!', at: 0, compose: 'hero-right' } },
      { bg: 'warm', title: { text: 'On the *thirds*', at: 0 }, transition: { type: 'cut' },
        block: { type: 'figure', object: 'sun', label: 'the light behind every phase', note: 'a diagonal read', at: 0, compose: 'thirds' } },
      { bg: 'night', title: { text: 'The number *rules*', at: 0 }, transition: { type: 'cut' },
        block: { type: 'counter', to: 384000, unit: 'kilometres away', label: 'and still it pulls', object: 'moon', at: 0, compose: 'number' } },
      { bg: 'soft', title: { text: 'Icon *first*', at: 0 }, transition: { type: 'cut' },
        block: { type: 'counter', to: 400, suffix: ' L', unit: 'of water a day', label: 'one big oak tree', object: 'drop', at: 0, compose: 'hero-left' } },
      { bg: 'cool', title: { text: 'A *diagonal* choice', at: 0 }, transition: { type: 'cut' }, camera: { move: 'drift', dir: 'right', amount: 0.08 },
        block: { type: 'comparison', left: { object: 'bolt', label: 'a tank of sparks', note: 'what we picture', at: 0 }, right: { object: 'snowflake', label: 'a chemical spring', note: 'what it is', at: 0 }, vs: 'or', highlight: 'right', highlightAt: 0, at: 0, compose: 'diagonal' } },
      { bg: 'day', title: { text: 'Step by *step*', at: 0 }, transition: { type: 'cut' },
        block: { type: 'flow', steps: [{ label: 'sun warms', object: 'sun' }, { label: 'leaf sweats', object: 'leaf' }, { label: 'vapour flies', object: 'cloud' }, { label: 'water climbs', object: 'drop' }], at: 0, compose: 'stairs' } },
      { bg: 'warm', title: { text: 'Either *side*', at: 0 }, transition: { type: 'cut' },
        block: { type: 'timeline', events: [{ when: 'dawn', label: 'pores open', object: 'leaf' }, { when: 'noon', label: 'the strongest pull', object: 'sun' }, { when: 'dusk', label: 'pores close', object: 'moon' }], at: 0, compose: 'zigzag' } },
      { bg: 'night', title: { text: 'Bars on their *side*', at: 0 }, transition: { type: 'cut' },
        block: { type: 'graph', data: [{ label: 'open ocean', value: 0.5 }, { label: 'a usual coast', value: 2 }, { label: 'Fundy', value: 16 }], unit: ' m', highlight: 2, axis: 'tide height →', at: 0, compose: 'rows' } },
      { bg: 'soft', title: { text: 'Look the other *way*', at: 0 }, transition: { type: 'cut' },
        block: { type: 'zoom', object: 'phone', target: [0.5, 0.4], detail: { object: 'molecule', count: 5, arrange: 'ring' }, sourceLabel: 'your screen', label: 'electrons racing home', zoomAt: 0, at: 0, compose: 'mirror' } },
    ],
  });
})();
