//@title Short World
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4, 2, 4
//
// expect: build-error shorten via.duration to 0.8 s, or put it on the cut ('3:0')
// expect: build-error a push moves two pictures — inside a scene there is one: put the change on a cut ('3:0')
//
// A change inside scene 2 (a short beat of 2 s) cannot fit its bloom; a push inside scene 3 would move one picture.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: 'One' },
      { bg: 'cool', title: 'Two' },
      { bg: 'day', title: 'Three' },
    ],
    worlds: [{ from: '2:1.2', style: 'watercolor' }, { from: '3:1', style: 'pixel', via: 'push' }],
  });
})();
