//@title Realistic World
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4, 2, 4
//
// expect: build-error worlds[0]: style "realistic" is a 3D stage (lit WebGL shots)
//
// realistic is a lit 3D stage; a world is a 2D style painted twice through a mask, so the build refuses it.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: 'One' },
      { bg: 'cool', title: 'Two' },
      { bg: 'day', title: 'Three' },
    ],
    worlds: [{ from: '3:0', style: 'realistic' }],
  });
})();
