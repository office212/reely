//@title Colour keys
//@bg #0b2545
//@ui #ffd166
//@style papercut
//@palette ocean
//@fonts default
//@music mood=calm key=C tempo=84 arp=off sub=on
//@durations 3, 3, 3
//
// expect: ok
//
// The colour script (modules/colorscript.js) as keys across two palettes: the video wears //@palette ocean; the script
// holds ocean, soft and cool, then carries every palette slot to 'sunset' (each slot blended in OKLab) with a punchy
// grade by the end of scene 2, and lets scene 3 warm up and lighten. The papercut style draws as it always does.
(function () {
  'use strict';
  Reel.video({
    colorscript: [
      [0, { temp: -0.4, grade: 'soft' }],
      ['2:1.5', { palette: 'sunset', sat: 1.2, accent: 0.8, grade: 'punch' }, 'ioCubic'],
      ['3:0.5', { palette: 'sunset', temp: 0.5, light: 0.2, grade: { lift: 0.04, vignette: 0.1 } }],
    ],
    captions: [['ocean', 0.4, 1.4], ['into', 3.4, 4.2], ['sunset', 4.2, 5.4], ['warm', 6.4, 7.6]],
    scenes: [
      { bg: 'cool', title: { text: 'Ocean', at: 0 }, block: { type: 'counter', to: 71, suffix: '%', label: 'of the surface', at: 0 }, transition: { intro: false } },
      { bg: 'vivid', title: { text: 'Into *sunset*', at: 0 }, block: { type: 'flow', steps: [{ label: 'blue fades' }, { label: 'red rises' }], at: 0 } },
      { bg: 'warm', title: { text: 'Warm', at: 0 }, block: { type: 'figure', object: 'sun', label: 'evening', at: 0 } },
    ],
  });
})();
