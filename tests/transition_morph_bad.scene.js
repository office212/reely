//@title Morph Bad
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3, 3
//
// expect: build-error is not a library object — did you mean "globe"?
// expect: build-error not on scene 3's first frame yet
//
// A morph to an object the library does not have, and a match onto a block that has not entered on the incoming scene's
// first frame: both fail the build, each with what to write instead (modules/morph.js validate).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'The *sun*', block: { type: 'figure', object: 'sun', label: 'a star', at: 0 } },
      { bg: 'cool', title: 'The *Earth*', transition: { type: 'morph', from: 'sun', to: 'glob' }, block: { type: 'figure', object: 'globe', label: 'a planet', at: 0 } },
      { bg: 'soft', title: 'Late', transition: { type: 'match', from: 'figure', to: 'figure' }, block: { type: 'figure', object: 'moon', label: 'late', at: 1 } },
    ],
  });
})();
