//@title Why Does Soda Fizz?
//@bg #1d1630
//@ui #ffd84d
//@style papercut
//@palette citrus
//@fonts default
//@music mood=playful key=E tempo=108 arp=on sub=on
//@narration fizz.narration.json
// Part three, batch 1 test video A: papercut + citrus, the new cuts (fold, curl, liquid, zoom, shape),
// particles and liquid, camera moves, one-word captions, tension and the form.
(function () {
  'use strict';
  Reel.video({
    tension: 'rise-break-release',
    music: { form: 'auto' },
    foley: 'auto',
    captionStyle: 'word',
    scenes: [
      { bg: 'night', title: { text: 'Why does soda *fizz?*', at: 0 }, transition: { intro: false },
        say: 'Open a bottle of soda and it hisses. Where do all those bubbles come from?',
        camera: 'push-in',
        particles: [{ kind: 'bubbles', count: 70, layer: 'back' }],
        block: { type: 'liquid', container: 'bottle', level: 0.8, at: 0, color: 3, bubbles: 30, label: 'a fresh bottle', shine: '@hisses' } },
      { bg: 'cool', title: 'Gas, *hiding*', transition: { type: 'fold', dir: 'left' },
        say: 'The answer is a gas called carbon dioxide, squeezed into the drink at the factory.',
        camera: { move: 'drift', dir: 'right' },
        block: { type: 'zoom', object: 'drop', target: [0.5, 0.55], detail: { object: 'molecule', count: 9, arrange: 'scatter', drift: true }, label: 'carbon dioxide', zoomAt: '@carbon-0.3' } },
      { bg: 'day', title: 'Under *pressure*', transition: { type: 'curl', from: 'bottom-right' },
        say: 'High pressure forces about four times more gas into the water than it would hold on its own.',
        block: { type: 'graph', data: [{ label: 'open glass', value: 1 }, { label: 'sealed can', value: 4, at: '@four' }], unit: '×', highlight: 1, at: 0.4 } },
      { bg: 'warm', title: 'Then you *open* it', transition: { type: 'zoom', amount: 3 },
        say: 'Crack the cap, and the pressure drops in an instant. The gas wants out.',
        camera: { move: 'static', shake: [['@crack', 0.7, 0.5]] },
        flare: { at: '@crack', on: 'figure', size: 280 },
        blocks: [
          { type: 'figure', object: 'bolt', size: 320, at: 0, label: 'pressure drops' },
          { type: 'particles', kind: 'sparks', burst: '@crack', origin: [540, 880], count: 180 },
        ] },
      { bg: 'night', title: 'Bubbles need a *seed*', transition: { type: 'liquid', dir: 'up' },
        say: 'But a bubble cannot start from nothing. It grows on a tiny scratch or a speck of dust.',
        block: { type: 'liquid', container: 'glass', level: 0.65, at: 0, color: 2, bubbles: 26, label: 'a scratch in the glass', fillAt: '@grows', fill: 1.4 } },
      { bg: 'vivid', title: 'Why *mints* explode', transition: { type: 'shape', shape: 'star', at: [540, 900] },
        say: 'A mint is covered in millions of tiny pits. Drop one in, and the whole bottle erupts!',
        camera: { move: 'settle', from: '@"drop"-0.2' },
        blocks: [
          { type: 'figure', object: 'drop', size: 300, at: 0, label: 'millions of pits' },
          { type: 'particles', kind: 'bubbles', emit: 'fountain', origin: [540, 1080], count: 260, at: '@erupts-0.2' },
          { type: 'particles', kind: 'confetti', burst: '@erupts', origin: [540, 900], count: 160 },
        ] },
      { bg: 'soft', title: 'Cold soda *keeps* its fizz', transition: { type: 'fold', dir: 'up' },
        say: 'Cold water holds gas much better than warm water, so a chilled soda stays fizzy longer.',
        block: { type: 'comparison', left: { object: 'snowflake', label: 'cold', note: 'stays fizzy' }, right: { object: 'flame', label: 'warm', note: 'goes flat', at: '@warm' }, highlight: 'left' } },
      { bg: 'warm', title: 'Listen *closely*', transition: { type: 'flash' },
        say: 'So next time you hear that hiss, you are hearing a gas escaping, one bubble at a time.',
        camera: { move: 'drift', dir: 'left' },
        particles: [{ kind: 'bubbles', count: 90, layer: 'back' }],
        block: { type: 'liquid', container: 'bottle', level: 0.5, at: 0, color: 3, bubbles: 40, shine: '@hiss' } },
    ],
  });
})();
