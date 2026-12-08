//@title Wide By Birth
//@aspect 16:9
//@bg #10131f
//@ui #ffffff
//@style flat
//@palette citrus
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration aspect_wide.narration.json
//
// expect: ok
//
// A file whose own aspect is 16:9 (//@aspect 16:9): the same scenes as tests/aspect.scene.js, built and checked at
// 1920×1080 by the fixture run (its build folder is out/aspect_wide/, no suffix: the frame is its own).
(function () {
  'use strict';
  Reel.video({
    tracks: [{ id: 'spark', object: 'star', size: 90, layer: 'under', from: '2:0', to: '3:@end', keys: { x: [['2:0', 160], ['3:@end', 920, 'ioSine']], y: 600 } }],
    scenes: [
      { bg: 'day', title: { text: 'One file, *three frames*', at: 0 }, say: 'One scene file can be a tall video, a wide one or a square.',
        transition: { intro: false }, block: { type: 'figure', object: 'phone', label: 'written once', at: 0 } },
      { bg: 'warm', title: 'The stage *moves*', say: 'The stage moves with the frame, and every block finds its box.',
        actor: { pose: [[0, 'idle'], ['@stage', 'point']], x: 220, y: 1390, scale: 0.6, from: 'left' },
        block: { type: 'comparison', left: { object: 'phone', label: 'tall' }, right: { object: 'globe', label: 'wide', at: '@block' }, highlight: 'right' } },
      { bg: 'cool', title: 'Steps *still fit*', say: 'Steps, numbers and charts still fit their part of the stage.',
        actor: { pose: 'think', x: 860, y: 1390, scale: 0.6, from: 'right' },
        blocks: [
          { type: 'flow', slot: 'top', direction: 'right', steps: [{ label: 'write' }, { label: 'build', at: '@numbers' }, { label: 'render', at: '@charts' }] },
          { type: 'graph', slot: 'bottom', data: [{ label: 'tall', value: 9 }, { label: 'wide', value: 16 }, { label: 'square', value: 1 }], highlight: 1, at: '@charts' },
        ] },
      { bg: 'soft', title: 'Placed *by hand*', say: 'A box placed by hand is carried into the new frame as well.',
        block: { type: 'counter', to: 3, unit: 'frames', label: 'from one file', box: { x: 200, y: 700, w: 680, h: 520 }, at: '@box' } },
    ],
  });
})();
