//@title Grade clamp
//@bg #10131f
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=calm key=C tempo=84 arp=off sub=on
//@durations 3, 3
//
// expect: ok
//
// A hostile colour script (modules/colorscript.js): from 1 s on a washed-out grade — blacks lifted to 20 %, the mid-tones
// lightened by half, the whites cut — over a night scene of light labels, and over a light scene of dark ones. At full
// strength the labels would drop under 3 : 1; the grade is held back over each, feathered, and the clamp is reported
// (a `! layout:` warning in reely check, Reel.colorscript.clamps()). The layout QA must find no contrast error.
(function () {
  'use strict';
  Reel.video({
    colorscript: [[0, {}], [1, { light: 0.5, grade: { lift: 0.2, gain: 0.7, contrast: 0.6 } }, 'linear']],
    scenes: [
      { bg: 'night', title: { text: 'In the *dark*', at: 0 }, block: { type: 'figure', object: 'moon', label: 'pale light', note: 'a thin second line', at: 0 }, transition: { intro: false } },
      { bg: 'soft', title: { text: 'In the light', at: 0 }, block: { type: 'counter', to: 42, unit: 'lumens', label: 'dark ink on paper', at: 0 } },
    ],
  });
})();
