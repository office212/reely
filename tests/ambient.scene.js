//@title Ambient life
//@bg #1d1630
//@ui #ffd84d
//@style papercut
//@palette citrus
//@fonts default
//@music mood=playful key=E tempo=108
//@durations 4, 4, 4
//
// expect: ok
// modules/ambient.js (`ambient: true`: the particles asked for): scene 1 has the defaults (the figure at the default size,
// the style's ambient particles, the idle breath and a rock once it has landed — it enters at 0.8 s; the paper sun and clouds out of the blocks' place), scene 2 switches ambient off,
// scene 3 brings its own air (snow), which replaces the ambient particles. tests/unit/ambient.test.js checks the maths;
// tests/browser/ambient.py renders frames of it.
(function () {
  'use strict';
  Reel.video({
    ambient: true,
    scenes: [
      { bg: 'day', title: { text: 'Alive by *default*', at: 0 }, transition: { intro: false },
        block: { type: 'figure', object: 'bulb', label: 'it breathes', at: 0.8 } },
      { bg: 'warm', title: { text: 'Switched *off*', at: 0 }, transition: { type: 'cut' }, ambient: false,
        block: { type: 'figure', object: 'bulb', label: 'it holds still', at: 0 } },
      { bg: 'night', title: { text: 'Its own *air*', at: 0 }, transition: { type: 'cut' },
        particles: { kind: 'snow', count: 60 },
        block: { type: 'comparison', left: { object: 'snowflake', label: 'cold' }, right: { object: 'flame', label: 'warm' }, at: 0 } },
    ],
  });
})();
