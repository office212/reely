//@title Directed Lengths
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 2.75, 4, 1.5, 3.5
//
// expect: ok
//
// A video without narration whose scenes have their own lengths: //@durations lists the seconds of every scene
// (1.5–60 each; the count is the scene count). It cannot be combined with //@sceneDuration or a narration manifest.
// Scenes 1 and 3 are short beats: their cut, title entrance and default block start shrink with them, and the build
// prints one warning line for scene 3 (under 2.5 s). Times are plain seconds: there is no narration to anchor to.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: 'A quick *look*', block: { type: 'figure', object: 'eye', label: '2.75 seconds' } },
      { bg: 'cool', title: 'Then some *time*', block: { type: 'figure', object: 'moon', label: 'four seconds', badge: '4', badgeAt: 2.2 } },
      { bg: 'vivid', title: '*Bang*' },
      { bg: 'day', title: 'And the *rest*', block: { type: 'figure', object: 'sun', label: 'three and a half', at: 0.8 } },
    ],
  });
})();
