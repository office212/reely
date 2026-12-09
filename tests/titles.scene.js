//@title Titles
//@bg #1f2340
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=calm key=D tempo=90 arp=off sub=on
//@durations 3, 3, 3, 3, 3, 3
//
// expect: ok
// Title typography (engine.js layoutText / drawTitle and each style's titleStyle.paint): the line breaks (two balanced
// lines, never one word alone on a line when the words can be shared), the *emphasis* chip's padding and its distance
// from the words beside it — a chip never touches or covers a neighbour, and punctuation after it stays clear — on a
// light, a dark and a vivid ground. tests/browser/titles.py measures the layouts in every 2D style's fonts and saves
// full-size frames of five (flat, papercut, isometric, swiss, glass); the small labels of scene 6 hold the floor of
// 40 px (labels) and 34 px (notes).
(function () {
  'use strict';
  const fig = { type: 'figure', object: 'drop', size: 300, at: 0 };
  Reel.video({
    scenes: [
      { bg: 'day', title: { text: 'Under your *street*', at: 0 }, block: fig },
      { bg: 'night', title: { text: 'Cold soda *keeps* its fizz', at: 0 }, block: fig },
      { bg: 'vivid', title: { text: 'Why does *ice* float on water?', at: 0 }, block: fig },
      { bg: 'soft', title: { text: '*Wait,* what is a *reservoir?*', at: 0 }, block: fig },
      { bg: 'cool', title: { text: 'The *biggest* little *number* in science', at: 0 }, block: fig },
      { bg: 'warm', title: { text: 'Small *labels*', at: 0 },
        blocks: [
          { type: 'timeline', slot: 'top', direction: 'right', at: 0, events: [{ when: 'week 1', label: 'rain on the hills' }, { when: 'week 2', label: 'the reservoir' }, { when: 'week 3', label: 'the treatment works' }, { when: 'today', label: 'your glass' }] },
          { type: 'graph', slot: 'bottom', at: 0, unit: '×', axis: 'pressure inside →', data: [{ label: 'open glass', value: 1 }, { label: 'sealed can', value: 4 }, { label: 'shaken can', value: 5 }, { label: 'champagne', value: 6 }] },
        ] },
    ],
  });
})();
