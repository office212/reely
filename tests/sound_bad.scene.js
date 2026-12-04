//@title Sound Mistakes
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 2.5, 2.5
//
// expect: build-error sound.beds[0].synth.type: no synth "shepherd" — did you mean 'shepard'?
// expect: build-error sound.beds[1].file: a bed from an audio file is not built yet
// expect: build-error sound.cues[0].fx: no sound effect 'popp' — did you mean 'pop'?
// expect: build-error sound.cues[1].sample: no sample 'count'
// expect: build-error sound.cues[2].at: '@end' is 5.000 s — the video runs 0–5.000 s, so it would never sound
// expect: build-error sound.samples.voice: from: 'narration' cuts the narration's audio, and this video has none
// expect: build-error scene 2 sound.cues[0]: a cue plays one sound
// expect: build-error mix.lanes.music[1][0]: 1 is 1.000 s, before the row above it (2.000 s) — rows run forward in time
// expect: build-error mix.mute[0][2]: no bus "drums"
// expect: build-error mix.stingers[0].name: no stinger "boom"
// expect: build-error mix.duck: no key 'decay'
//
// Every mistake in `sound` and in the new `mix` keys is one build line that names where it is, what was found and what
// to write instead.
(function () {
  'use strict';
  Reel.video({
    sound: {
      beds: [{ synth: { type: 'shepherd' } }, { file: 'room.wav' }],
      cues: [{ at: 1, fx: 'popp' }, { at: 1, sample: 'count' }, { at: '@end', fx: 'pop' }],
      samples: { voice: { from: 'narration', cut: ['1:0.5', '1:1.5'] } },
    },
    mix: { lanes: { music: [[2, -6], [1, 0]] }, mute: [[1, 2, 'drums']], stingers: [{ at: '2:0', name: 'boom' }], duck: { decay: 0.3 } },
    scenes: [
      { bg: 'night', title: 'One' },
      { bg: 'cool', title: 'Two', sound: { cues: [{ at: 0.5, fx: 'pop', sample: 'x' }] } },
    ],
  });
})();
