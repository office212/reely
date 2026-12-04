//@title Sound Samples
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=off sub=off
//@narration sound_samples.narration.json
//
// expect: ok
//
// A sample cut out of the narration (sound.samples: from 'narration', between two word anchors, at zero crossings) and
// played back three times, bit-identically, by a cue on the fx bus early in scene 2 (three repeats of "two, one" fit before the end) — the spoken loop. `mix: { music: 0 }` and
// `autoSfx: false` leave the fx stem with nothing but the sample, so tests/browser/sound.py can find it there: its three
// repeats, each the length of the cut, at the cue's time. The manifest and its audio were written by `reely narrate`.
(function () {
  'use strict';
  Reel.video({
    autoSfx: false,
    mix: { music: 0 },
    sound: {
      samples: { count: { from: 'narration', cut: ['1:@two', '1:@one.end'], zeroCross: true, loop: 3 } },
      cues: [{ at: '2:@start+0.2', sample: 'count', gain: 0.8 }],
    },
    scenes: [
      { bg: 'night', title: { text: 'Count *down*', at: 0 }, say: 'Three, two, one.', block: { type: 'figure', object: 'bolt', label: 'count', at: 0 } },
      { bg: 'cool', title: { text: 'Once *more*', at: 0 }, say: 'And again, and again.', block: { type: 'figure', object: 'sun', label: 'again', at: 0 } },
    ],
  });
})();
