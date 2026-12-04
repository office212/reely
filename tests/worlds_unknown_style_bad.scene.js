//@title Unknown World
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4, 2, 4
//
// expect: build-error scene 2: world: style 'pixl' not found in styles/ — did you mean 'pixel'?
// expect: build-error worlds[0]: style 'watercolour' not found in styles/ — did you mean 'watercolor'?
//
// A world names a style in styles/: a near miss gets its spelling, in the video's worlds and in a scene's world.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: 'One' },
      { bg: 'cool', title: 'Two', world: 'pixl' },
      { bg: 'day', title: 'Three' },
    ],
    worlds: [{ from: '3:0', style: 'watercolour' }],
  });
})();
