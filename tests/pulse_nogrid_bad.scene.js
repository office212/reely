//@title Pulse Without a Grid
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=playful file=beats_file.flac
//@durations 4, 4
//
// expect: build-error scene 1 block 1 (figure).pulse: this video needs the beat grid of the music file
//
// A `pulse:` key in a video whose music is a file without //@beats: there is no beat to pulse on, so the build fails
// on the key by name and says how to get the grid.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'No *grid*', block: { type: 'figure', object: 'heart', label: 'no beat', pulse: 0.06 } },
      { bg: 'cool', title: 'still none' },
    ],
  });
})();
