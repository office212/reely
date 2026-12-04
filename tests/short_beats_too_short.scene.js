//@title Too Short
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4, 1.2, 4
//
// expect: build-error scene 2 would last 1.2 s
// expect: build-error a scene must last 1.5–60 s
//
// A scene may be a short beat, but not shorter than 1.5 s: below that it is not a scene, it is a moment inside one
// (time it with `at`). The build says which scene, how long it would be and what to do instead.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: 'Long *enough*', block: { type: 'figure', object: 'moon', label: 'four seconds' } },
      { bg: 'vivid', title: '*Blink*' },
      { bg: 'day', title: 'Long *again*', block: { type: 'figure', object: 'sun', label: 'four seconds' } },
    ],
  });
})();
