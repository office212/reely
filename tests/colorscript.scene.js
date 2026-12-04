//@title Colour script
//@bg #10131f
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@durations 3, 3, 3, 3
//
// expect: ok
//
// The colour script (modules/colorscript.js) in 'auto': it follows the tension curve 'rise-break-release' over 12 s —
// calm and cool at the start (desaturated, lifted blacks), hot, saturated and contrasty at the peak (7.7 s, scene 3),
// warm and light in the release (scene 4). The style draws exactly as it does without a script; the frame is graded.
// Every title, label and caption must still read (reely check: 0 errors); tests/browser/colorscript.py measures the
// grade against the same file without the script, and tests/unit/colorscript.test.js the maths.
(function () {
  'use strict';
  const fig = (object, label) => ({ type: 'figure', object, label, size: 400, at: 0 });
  Reel.video({
    tension: 'rise-break-release',
    colorscript: 'auto',
    captions: [['calm', 0.3, 1.2], ['then', 3.3, 4.0], ['climbing', 4.0, 5.2], ['the', 6.3, 6.6], ['peak', 6.6, 7.6], ['and', 9.3, 9.8], ['rest', 9.8, 11]],
    scenes: [
      { bg: 'cool', title: { text: 'Calm', at: 0 }, block: fig('cloud', 'still air'), transition: { intro: false } },
      { bg: 'day', title: { text: 'A *climb*', at: 0 }, block: fig('mountain', 'higher') },
      { bg: 'vivid', title: { text: 'The *peak*', at: 0 }, block: fig('sun', 'now') },
      { bg: 'warm', title: { text: 'Release', at: 0 }, block: fig('moon', 'quiet') },
    ],
  });
})();
