//@title One File, Three Frames
//@bg #10131f
//@ui #ffffff
//@style flat
//@palette citrus
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration aspect.narration.json
//
// expect: ok
//
// //@aspect: one scene file, written once in the 9:16 frame, rendered at 9:16 (as it is), 16:9 (--aspect 16:9: 1920×1080,
// the actor in a column beside the stage) and 1:1 (1080×1080). Every block type that lays itself out from its box, a
// written box, an actor on each side, a track and the captions. tests/browser/aspect.py renders all three and runs the
// layout QA on each; tests/aspect_wide.scene.js is a file whose own aspect is 16:9.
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
