//@title Overlapping Worlds
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4, 2, 4
//
// expect: build-error worlds[1] (neon, from 5.00 s) starts while worlds[0] (pixel) still runs until 7.00 s — worlds take turns
//
// Worlds take turns: two stretches that overlap are one problem line.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: 'One' },
      { bg: 'cool', title: 'Two' },
      { bg: 'day', title: 'Three' },
    ],
    worlds: [{ from: '1:1', to: '3:1', style: 'pixel', via: 'dissolve' }, { from: '2:1', style: 'neon' }],
  });
})();
