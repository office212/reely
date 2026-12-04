//@title Foley Mistakes
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 2.5, 2.5
//
// expect: build-error foley.palette: no palette 'glas' — did you mean 'glass'?
// expect: build-error foley: no key 'densty' — did you mean 'density'?
// expect: build-error sfx[0].source: no track 'mon' — did you mean 'moon'?
// expect: build-error sound.cues[0].source.x: frame px 0–1080
// expect: build-error mix.spatial: true or false
//
// Every mistake of modules/foley.js is one build line that says what to write instead.
(function () {
  'use strict';
  Reel.video({
    foley: { densty: 0.5, palette: 'glas' },
    mix: { spatial: 'on' },
    sfx: [{ at: '1:1.0', fx: 'pop', source: 'mon' }],
    sound: { cues: [{ at: '2:0.5', fx: 'pop', source: { x: 1400 } }] },
    tracks: [{ id: 'moon', object: 'moon', from: '1:0.2', keys: { x: 300, y: 1300 } }],
    scenes: [
      { bg: 'day', title: 'One' },
      { bg: 'day', title: 'Two' },
    ],
  });
})();
