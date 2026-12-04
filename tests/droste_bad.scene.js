//@title Droste Bad
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3
//
// expect: build-error the Escher log-polar spiral is not built
// expect: build-error a droste paints this scene's world itself
// expect: build-error lag shows each level at another time
//
// Three droste mistakes, each one build line that says what to write instead (modules/droste.js validate): the spiral,
// which is not built; a camera on a droste scene, which would never run; and a lag under a zoom, which would jump.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'Spiral', droste: { frame: 'figure', spiral: true }, block: { type: 'figure', object: 'phone', at: 0 } },
      { bg: 'cool', title: 'Camera', camera: 'push-in', droste: { frame: [300, 620, 480, 640], zoom: 1, lag: 0.2 } },
    ],
  });
})();
