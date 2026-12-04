//@title Why Rain Falls
//@bg #f4efe6
//@ui #2b4c7e
//@style watercolor
//@fonts default
//@music mood=calm key=F tempo=90 arp=on sub=on
//@narration cross_wave1_sound_motion.narration.json
//@motion style
//
// expect: ok
//
// A producer's first video with wave 1 (sound + motion), not a loop: a narrated explainer in watercolor whose blocks and
// actor move by the style's signature, a soft noise bed under the whole video that swells in the last scene, scene-local
// cues on spoken words, a music lane that clears the way for the key line, a beat of silence (mute 'music') before the
// answer, a counter that pulses on the bar, and a short third scene (a short beat plays the slow signature at the
// classic tempo, so its entrance still lands).
(function () {
  'use strict';
  Reel.video({
    sound: {
      beds: [{ id: 'air', synth: { type: 'noise', color: 'pink', filter: { type: 'lowpass', f: 900 } }, gain: 0.25, lanes: [['@start', -10], ['4:@start', 0, 'ioSine']] }],
    },
    mix: {
      lanes: { music: [['2:@start', 0], ['2:@tiny', -8, 'outQuad'], ['3:@start', 0]] },
      mute: [['4:@start', '4:@million', 'music']],
    },
    scenes: [
      { bg: 'day', title: 'Why does rain *fall?*', say: 'Clouds are water. Why does rain fall?', lead: 0.4, tail: 0.3,
        actor: { pose: [[0, 'idle'], ['@why', 'think']], x: 220, y: 1390, scale: 0.6, from: 'left' },
        block: { type: 'figure', object: 'cloud', label: 'water in the air', badge: '?', badgeAt: '@why' },
        sound: { cues: [{ at: '@why-0.1', fx: 'waterDrip' }] } },
      { bg: 'soft', title: 'Tiny *droplets*', say: 'Their tiny droplets are too light.', lead: 0.3, tail: 0.3,
        block: { type: 'zoom', object: 'cloud', target: [0.6, 0.5], detail: { object: 'drop', count: 7, arrange: 'scatter', drift: true }, label: 'too light to fall', zoomAt: '@tiny-0.2' } },
      { bg: 'cool', title: 'They *merge*', say: 'They bump and merge.', pace: 'tight',
        block: { type: 'flow', direction: 'right', steps: [{ label: 'bump' }, { label: 'merge', land: '@merge' }] } },
      { bg: 'warm', title: 'Too *heavy*', say: 'A million make one heavy drop.', lead: 0.3, tail: 0.6,
        block: { type: 'counter', to: 1000000, label: 'droplets in one raindrop', object: 'drop', land: '@heavy', dur: 1.2, pulse: { amount: 0.04, sub: 'bar' } },
        sound: { cues: [{ at: '@"drop"-0.05', synth: { type: 'sub', f: 55, dur: 0.6 }, gain: 0.6 }] } },
    ],
  });
})();
