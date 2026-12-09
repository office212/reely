//@title Kinetic Fit
//@bg #10131f
//@ui #ffd84d
//@style isometric
//@fonts default
//@music mood=playful key=C tempo=120 arp=on sub=on
//@narration kinetic_fit.narration.json
//
// expect: ok
//
// The kinetic fitter keeps every word inside the block's box at every time (modules/kinetic.js): a sentence that sets
// an emphasised word (1.3×) on a line after the fitter has measured it once failed the layout QA in the isometric
// style — "the kinetic label “Under” overflows its box by 13 px on the top" — under a title, in `wave` and in `slam`.
// One scene per kinetic style, the same sentence, an emphasised word in the middle of a line; the narration is
// estimated (`reely narrate tests/kinetic_fit.scene.js --estimate`). tests/browser/kinetic_fit.py sweeps every scene
// in all three aspects and in five styles' fonts; tests/unit/kinetic.test.js holds the fitter's envelope.
(function () {
  'use strict';
  const say = 'Under every street runs a web of pipes, kept full day and night.';
  Reel.video({
    scenes: ['wave', 'slam', 'pop', 'type', 'stack', 'split'].map(style => ({
      bg: 'vivid',
      title: 'Under your *street*',
      say,
      kinetic: { style, emphasis: ['@web'] },
    })),
  });
})();
