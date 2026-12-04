//@title Round the Clock
//@bg #0b0f1a
//@ui #ffd166
//@style pixel
//@fonts default
//@music mood=playful key=A tempo=120 arp=on sub=on
//@durations 2, 4, 2
//@loop on
//@motion style
//@texture static
//
// expect: ok
//
// Wave 1 in one loop (sound + motion): 8 s = 4 bars at 120 BPM = 192 frames, pixel's motion signature (on threes, the
// step entrance), a Shepard bed made by Reel.synth that closes on itself, a music lane that dips scene 2 and comes back
// to where it started, a mute of the music on the beat grid, a block and a track that pulse on the beat, a handheld
// camera and a cycling track. It builds, `reely check` is clean and `reely loopqa` passes on the picture and the sound
// (tests/browser/cross_wave1.py).
(function () {
  'use strict';
  Reel.video({
    autoSfx: false,
    sound: {
      beds: [{ id: 'tick', synth: { type: 'shepard', partials: 8, base: 40, direction: 'up' }, gain: 0.35 }],
      cues: [{ at: '2:@beat#1', fx: 'pop' }],
    },
    mix: {
      lanes: { music: [['@start', 0], ['2:@start', -6, 'ioSine'], ['3:@start', 0, 'ioSine']] },
      mute: [['2:@beat#5', '2:@beat#6', 'music']],
    },
    camera: 'handheld',
    tracks: [{ id: 'blink', object: 'star', size: 80, layer: 'over', keys: { x: 880, y: 640 }, cycle: { rot: { amp: 0.25, period: 2 } }, pulse: { amount: 0.15, sub: 'beat' } }],
    scenes: [
      { bg: 'night', title: 'Tick', block: { type: 'figure', object: 'moon', label: 'one bar', pulse: 0.05 } },
      { bg: 'cool', title: 'Tock, tock', block: { type: 'flow', direction: 'right', steps: [{ label: 'beat' }, { label: 'bar' }, { label: 'loop' }] } },
      { bg: 'warm', title: 'and again', block: { type: 'counter', to: 4, unit: 'bars', label: 'then it wraps', pulse: { amount: 0.04, sub: 'bar' } } },
    ],
  });
})();
