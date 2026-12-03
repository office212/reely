//@title Smoke Test
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@scenes 3
//@sceneDuration 4
//
// expect: ok
//
// The smallest video that goes through the whole pipeline: three scenes of four seconds, the flat style, one figure
// block per scene, no narration (so every time is in seconds and there are no captions). `reely selftest` builds it and
// runs the layout QA on it; `reely golden` keeps its frames and its audio bounce in the baseline.
// A fixture says what it expects in a plain comment line like the one above — see tools/selftest.py.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'One *star*', block: { type: 'figure', object: 'star', label: 'a figure block', at: 0.8 } },
      { bg: 'cool', title: 'One *drop*', block: { type: 'figure', object: 'drop', label: 'with a badge', badge: '!', badgeAt: 1.8, at: 0.8 } },
      { bg: 'night', title: 'One *moon*', block: { type: 'figure', object: 'moon', label: 'and a note', note: 'the end', at: 0.8 } },
    ],
  });
})();
