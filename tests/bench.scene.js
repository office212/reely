//@title How Fast Is Each Style?
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration bench.narration.json
//
// expect: ok
//
// The render-speed benchmark (`reely bench`, tools/bench.py): one dense, representative explainer drawn in every style
// (`--style`): six scenes, each with a title, captions from the narration, a camera move, the style's own cuts (and a
// push), an actor in four of them, a track across the middle, and the blocks a real video uses — a figure with a badge,
// a comparison, a flow over a graph, a zoom lens with drifting pieces, a timeline and a counter. Never edit it lightly:
// styles/budgets.json was measured on it, so a change here moves every number (re-measure with `reely bench --write-budgets`).
(function () {
  'use strict';
  Reel.video({
    tracks: [{ id: 'spark', object: 'star', size: 90, layer: 'under', from: '2:0', to: '5:@end', keys: { x: [['2:0', 160], ['5:@end', 920, 'ioSine']], y: 600 } }],
    scenes: [
      { bg: 'day', title: 'Why does ice *float?*', say: 'Ice is just solid water, so why does it float on top?',
        camera: 'push-in', actor: { pose: [[0, 'idle'], ['@float', 'think']], x: 220, y: 1390, scale: 0.6, from: 'left' },
        block: { type: 'figure', object: 'ice', label: 'solid water', badge: '?', at: '@solid' } },
      { bg: 'warm', title: 'Cold water *shrinks*', say: 'Most things shrink as they cool, and water does too, at first.',
        camera: 'drift', actor: { pose: [[0, 'idle'], ['@water', 'point']], x: 860, y: 1390, scale: 0.6, from: 'right' },
        block: { type: 'comparison', left: { object: 'drop', label: 'warm', note: 'loose' }, right: { object: 'snowflake', label: 'cold', note: 'tight', at: '@cool' }, highlight: 'right' } },
      { bg: 'cool', title: 'Then it *turns*', say: 'Below four degrees the molecules lock into open rings.',
        camera: 'orbit', transition: { type: 'push', dir: 'left', duration: 0.7 },
        blocks: [
          { type: 'flow', slot: 'top', direction: 'right', steps: [{ label: 'cool' }, { label: 'lock', at: '@molecules' }, { label: 'open', at: '@rings' }] },
          { type: 'graph', slot: 'bottom', data: [{ label: '8°', value: 4 }, { label: '4°', value: 5 }, { label: '0°', value: 3 }], highlight: 1, at: '@lock' },
        ] },
      { bg: 'night', title: 'Rings take *room*', say: 'Each ring holds the molecules apart, so ice takes more room.',
        camera: 'push-in', actor: { pose: [[0, 'idle'], ['@room', 'wow']], x: 220, y: 1390, scale: 0.6, from: 'left' },
        block: { type: 'zoom', object: 'ice', target: [0.6, 0.45], detail: { object: 'molecule', count: 7, arrange: 'ring', drift: true }, label: 'open rings', zoomAt: '@ring' } },
      { bg: 'soft', title: 'A lake *in winter*', say: 'In winter the ice floats, and the fish live on underneath it.',
        camera: 'drift',
        block: { type: 'timeline', events: [{ when: 'autumn', label: 'water cools' }, { when: 'winter', label: 'ice forms', at: '@ice' }, { when: 'spring', label: 'fish swim', at: '@fish' }] } },
      { bg: 'vivid', title: 'Nine percent *lighter*', say: 'Ice is about nine percent lighter than the water under it.',
        camera: 'settle', actor: { pose: [[0, 'idle'], ['@lighter', 'cheer']], x: 860, y: 1390, scale: 0.6, from: 'right' },
        block: { type: 'counter', to: 9, suffix: '%', unit: 'lighter', label: 'than water', at: '@nine' } },
    ],
  });
})();
