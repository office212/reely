//@title Camera Keys
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration camera_keys.narration.json
//
// expect: ok
//
// The camera's keyframes, aimed by meaning: `frame` picks the zoom that makes the cloud's figure fill 45 % of the
// frame, `look` pans from one label to another by its text, and a static camera shakes on the word "boom". Every
// target is read from the scene's own layout report at its settled end, so moving a block moves the shot with it.
// The manifest is estimated (`reely narrate tests/camera_keys.scene.js --estimate`).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: 'Look *closer*',
        say: 'Look closer at a cloud, and you find tiny drops of water.',
        block: { type: 'figure', object: 'cloud', label: 'tiny drops', size: 300, at: '@cloud-0.3' },
        camera: [
          ['@start', { zoom: 1 }],
          ['@cloud', { zoom: 1 }],
          ['@drops', { frame: 'figure', fill: 0.45 }, 'ioCubic'],
          ['@end', { frame: 'figure', fill: 0.45 }],
        ],
      },
      {
        bg: 'warm',
        title: '',
        say: 'Hot air rises. Cold air sinks to the ground.',
        blocks: [
          { type: 'figure', object: 'sun', label: 'hot air', size: 200, slot: 'top', at: '@hot-0.3' },
          { type: 'figure', object: 'snowflake', label: 'cold air', size: 200, slot: 'bottom', at: '@cold-0.3' },
        ],
        camera: [
          ['@start', { look: 'hot air', zoom: 1.08 }],
          ['@cold', { look: 'hot air', zoom: 1.08 }],
          ['@ground', { look: 'cold air', zoom: 1.08 }, 'ioCubic'],
        ],
      },
      {
        bg: 'night',
        title: 'Then *boom*',
        say: 'Then the volcano goes boom, and the ground shakes.',
        block: { type: 'counter', to: 7, suffix: '.2', unit: 'on the scale', label: 'a strong quake', at: '@volcano' },
        camera: { move: 'static', shake: [['@boom', 0.8, 0.7], ['@shakes', 0.4, 0.5]] },
      },
    ],
  });
})();
