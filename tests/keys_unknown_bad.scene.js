//@title Unknown Keys
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 2.5, 2.5, 2.5
//
// expect: build-error video: the key 'worlds' — living styles
// expect: build-error video: the key 'thesis'
// expect: build-error video: the key 'rewind'
// expect: build-error video: the key 'time' — the time warp
// expect: build-error video: unknown key 'captionstyle' — did you mean 'captionStyle'?
// expect: build-error mix: unknown key 'muzic' — did you mean 'music'?
// expect: build-error scene 1: the key 'world' — the style that renders this scene
// expect: build-error scene 3: unknown key 'camra' — did you mean 'camera'?
// expect: build-error scene 3: unknown key 'sparkle' — a scene takes
//
// Every key of the video, of a scene and of `mix` is either one the engine (or a module) reads, or a build error: until
// this round they were ignored without a word, so `tension: 0.8` looked like it did something before the tension curve was built. A name that a later round
// will build says so; a near miss gets its spelling.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: 'One', world: 'watercolor' },
      { bg: 'cool', title: 'Two', sound: { cues: [] } },
      { bg: 'day', title: 'Three', camra: 'push-in', sparkle: true },
    ],
    worlds: [{ from: 0, style: 'pixel' }],
    thesis: 'Keys are checked.',
    rewind: '2:1',
    sound: { beds: [] },
    time: [[0, 0]],
    captionstyle: { chip: '#000' },
    mix: { music: 0.4, lanes: { music: [[0, -6]] }, duck: { attack: 0.05 }, muzic: 0.3 },
  });
})();
