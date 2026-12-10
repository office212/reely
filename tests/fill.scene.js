//@title Frame Fill
//@bg #0a0614
//@ui #3df2ff
//@style neon
//@palette electric
//@fonts default
//@music mood=tech key=A tempo=100 arp=on sub=on
//@narration fill.narration.json
//
// expect: ok
//
// The frame fill (tools/framefill.py, `reely framefill`, the judge's `fill`): every scene's picture uses the band between
// the title and the captions. Neon's floor lies under the captions (its horizon at y 1525: the sky is the picture down
// to them); a vertical flow of short steps is centred, not hugging the left; the zoom's source, the counter's icon and
// the figure are heroes; neon's `vivid` sky under //@palette electric is a dusk, not olive, and the kinetic accent
// stays legible on it. The narration is estimated (`reely narrate tests/fill.scene.js --estimate`).
// tests/browser/framefill.py measures it (and draws the hexagon in watercolor: its sides straight).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'vivid', title: 'A *spark* of thought', say: 'Every thought you have is a tiny spark that fires and races on.',
        kinetic: { style: 'slam', emphasis: ['@spark', '@races'] } },
      { bg: 'night', title: 'Three *steps*', say: 'It sips, it fills, it flies home with the load.',
        block: { type: 'flow', steps: [{ label: 'sip' }, { label: 'fill' }, { label: 'fly home' }], at: 0 } },
      { bg: 'cool', title: 'Look *inside*', say: 'Look inside one drop and you find tiny molecules.',
        block: { type: 'zoom', object: 'drop', target: [0.5, 0.6], detail: { object: 'molecule', count: 6, arrange: 'scatter' }, label: 'molecules', zoomAt: 0.2, at: 0 } },
      { bg: 'day', title: 'A *thousand* flowers', say: 'One bee visits a thousand flowers on one trip.',
        block: { type: 'counter', to: 1000, unit: 'flowers', label: 'on one trip', object: 'sun', at: 0 } },
      { bg: 'soft', title: 'Six *sides*', say: 'Each wax cell has six sides and no gaps at all.',
        block: { type: 'figure', object: 'hexagon', label: 'wax cells', note: 'six sides, no gaps', at: 0 } },
    ],
  });
})();
