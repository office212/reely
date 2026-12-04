//@title Sound Design
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=D tempo=120 arp=on sub=on
//@durations 3, 3, 3
//
// expect: ok
//
// Sound written as data (modules/sound.js, Reel.synth) and the mix as automation (audio.js). A Shepard bed runs under the
// whole video on the bed bus, rising from −12 dB to full by scene 3; a filtered-noise hit lands at 4.0 s and a glass ping
// in scene 3; every sound stops for 0.6 s in scene 2 (mute 'all'); the music bus dips by 9 dB in scene 2; a stinger rings
// at the start of scene 3. `autoSfx: false` keeps the style's own sounds out, so tests/browser/sound.py can measure each of
// these where it was written: the bed in its stem, the hit's onset, the silence of the mute, the dip of the lane, and the
// stems summing to the mix.
(function () {
  'use strict';
  const fig = (object, label) => ({ type: 'figure', object, label, at: 0 });
  Reel.video({
    autoSfx: false,
    sound: {
      beds: [{ id: 'rise', synth: { type: 'shepard', partials: 10, direction: 'up', base: 20 }, gain: 0.6, lanes: [['@start', -12], ['3:0', 0, 'inQuad']] }],
      cues: [{ at: '2:1', synth: { type: 'noise', color: 'white', dur: 0.18, filter: { type: 'bandpass', f: 2400, q: 1.2 }, env: { attack: 0.002, release: 0.15 } }, gain: 0.9 }],
    },
    mix: {
      bed: 1,
      lanes: { music: [['2:0', 0], ['2:0.5', -9], ['2:2.5', -9], ['3:0', 0]] },
      mute: [['2:1.9', '2:2.5', 'all']],
      stingers: [{ at: '3:0.1', name: 'bloom' }],
    },
    scenes: [
      { bg: 'night', title: { text: 'A bed that *rises*', at: 0 }, block: fig('star', 'endless') },
      { bg: 'cool', title: { text: 'A *hit*, then nothing', at: 0 }, block: fig('bolt', 'silence') },
      { bg: 'warm', title: { text: 'And a *ping*', at: 0 }, block: fig('bulb', 'ring'), sound: { cues: [{ at: 1.2, fx: 'glassPing' }] } },
    ],
  });
})();
