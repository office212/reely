//@title Where Clouds Come From
//@bg #0f1b2d
//@ui #ffd84d
//@style glossy
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration cross_wave2.narration.json
//@analysis cross_wave2.audio.json
//
// expect: ok
//
// A producer's first narrated video with wave 2 (cuts + reactive), in glossy: the sun MORPHS into the Earth, the Earth
// MATCH-CUTS into a drop of water (scene 3 pushes in), and a PUSH carries the drop off for the cloud while an over track
// (a spark that rides along from scene 3 to the end) is held out of both pictures and drawn once on top. The whole video
// follows a tension arc (rise-break-release: the score's intensity, the camera's energy, the entrances, the captions'
// pop and the cuts' length); the camera shakes a little with the bass of the analysed mix (//@analysis: `reely analyze
// tests/cross_wave2.scene.js` wrote it), scene 3's drop grows on the onsets, and the cloud of scene 4 breathes with the
// beat of the generative score (pulse:). Change the sound, the timing or a cut and the build refuses the analysis until
// it is measured again.
(function () {
  'use strict';
  Reel.video({
    tension: 'rise-break-release',
    react: { camera: { shake: 'bass', amount: 0.25 } },
    scenes: [
      { bg: 'day', title: { text: 'The *sun*', at: 0 }, say: 'The sun pours out light every second.',
        block: { type: 'figure', object: 'sun', label: 'a star', at: 0 } },
      { bg: 'cool', title: 'Our *Earth*', say: 'Some of that light lands on the Earth.',
        transition: { type: 'morph', from: 'sun', to: 'globe', duration: 1.1 },
        block: { type: 'figure', object: 'globe', label: 'a planet', at: 0 } },
      { bg: 'soft', title: 'Warm *water*', say: 'It warms the sea, and water rises as vapour.',
        transition: { type: 'match', from: 'figure', to: 'figure', duration: 0.9 }, camera: 'push-in',
        react: { block: { scale: 'onset', amount: 0.06 } },
        block: { type: 'figure', object: 'drop', label: 'vapour', at: 0 } },
      { bg: 'vivid', title: 'A *cloud*', say: 'High up, the vapour becomes a cloud.',
        transition: { type: 'push', dir: 'left', duration: 0.8 },
        block: { type: 'figure', object: 'cloud', label: 'a cloud', pulse: 0.05, land: '@cloud' } },
    ],
    tracks: [
      { id: 'spark', object: 'star', size: 90, layer: 'over', from: '3:@start', enter: 'pop',
        path: [[840, 700], [780, 600], [860, 520], [800, 640]], along: [['3:@start', 0], ['@end', 1, 'linear']] },
    ],
  });
})();
