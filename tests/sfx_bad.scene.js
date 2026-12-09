//@title No Such Palette
//@bg #101a2e
//@ui #ffd166
//@style flat
//@fonts default
//@music mood=playful key=D tempo=104
//@sfx punchi
//@durations 3, 3
//
// expect: build-error did you mean 'punchy'
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'One', block: { type: 'figure', object: 'sun', label: 'a sun' } },
      { bg: 'night', title: 'Two', block: { type: 'figure', object: 'moon', label: 'a moon' } },
    ],
  });
})();
