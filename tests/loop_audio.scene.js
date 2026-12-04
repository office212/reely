//@title Loop Audio
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=playful key=A tempo=120 arp=on sub=on
//@durations 2, 2, 2
//@loop on
//
// expect: ok
//
// The sound side of //@loop on: no closing fade, and what rings on past the end (reverb, pad releases, a bed) is folded
// onto the head, so the wrap from the last sample to the first is a step like any other. Three scenes of one bar each at
// 120 BPM (every cut on a bar line, the wrap too), a Shepard bed of the video's length (it closes on itself), and a cue
// 0.3 s before the end whose tail must be heard after the wrap. tests/browser/sound.py bounces it and reads
// Reel.audio.seam(); the same file with //@loop off ends in the 1.1 s fade, which the seam calls a level jump.
(function () {
  'use strict';
  const fig = (object, label) => ({ type: 'figure', object, label });
  Reel.video({
    sound: {
      beds: [{ id: 'rise', synth: { type: 'shepard', partials: 9, base: 30, direction: 'up' }, gain: 0.5 }],
      cues: [{ at: '3:1.7', fx: 'chime' }],
    },
    scenes: [
      { bg: 'night', title: 'Round', block: fig('moon', 'and round') },
      { bg: 'cool', title: 'It goes', block: fig('globe', 'again') },
      { bg: 'warm', title: 'Forever', block: fig('sun', 'no end') },
    ],
  });
})();
