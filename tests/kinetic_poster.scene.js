//@title Kinetic Poster
//@bg #2b2418
//@ui #f2b33d
//@style watercolor
//@palette forest
//@fonts default
//@music mood=wonder key=G tempo=96 arp=on sub=on
//@narration kinetic_poster.narration.json
//
// expect: ok
//
// Kinetic type composed as a typographic poster (modules/kinetic.js): honey scene 5's sentence — the one where a frame
// showed one word alone on an empty stage — under a title, in each of the six kinetic styles (and a closing scene). Every line is sized to
// fill the stage's width, the small function words are set smaller, the emphasised word sits on an accent bar, and the
// lines already said stay on the page while the next lands (a full page scrolls up instead of emptying the stage). The
// narration is estimated (`reely narrate tests/kinetic_poster.scene.js --estimate`). tests/browser/kinetic_poster.py
// measures the page's fill on every frame in four styles; tests/unit/kinetic.test.js holds the poster's layout.
(function () {
  'use strict';
  const say = 'Back at the hive, she passes the nectar mouth to mouth, and *enzymes* begin splitting the sugar.';
  Reel.video({
    scenes: ['slam', 'pop', 'type', 'wave', 'stack', 'split']
      .map(style => ({
        bg: 'warm',
        title: 'Passed from *mouth* to mouth',
        say,
        pace: 'tight',
        kinetic: { style, emphasis: ['@enzymes'] },
      }))
      // a closing scene: the video's final fade (which takes every colour toward dark) falls on a figure, not on type
      .concat([{ bg: 'warm', title: 'Honey', say: 'And that is honey.', block: { type: 'figure', object: 'drop', label: 'honey' } }]),
  });
})();
