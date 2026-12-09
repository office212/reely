//@title Friday Night Market
//@bg #f4eee1
//@ui #ff4a8d
//@style riso
//@fonts default
//@music mood=upbeat key=G tempo=116 arp=on sub=on
//@narration style_riso.narration.json
//
// expect: ok
//
// The riso style's demo (styles/riso.js), a poster ad for a made-up night market: a figure with the actor, a counter,
// a comparison, a graph, a flow and kinetic type to close, under camera moves, with the captions on. Narration timings
// are estimated (`reely narrate tests/style_riso.scene.js --estimate`).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: { text: 'Friday night *market*', at: 0 },
        say: 'This Friday, the night market is back.',
        actor: { pose: [[0, 'wave'], ['@market', 'cheer']], x: 250, y: 1390, scale: 0.6, enter: 0 },
        block: { type: 'figure', object: 'moon', label: 'doors at seven', badge: 'free', at: 0, badgeAt: '@market' },
        camera: 'push-in',
        transition: { intro: false },
      },
      {
        bg: 'vivid',
        title: 'Forty *stalls*',
        say: 'Forty stalls of food, records and prints.',
        block: { type: 'counter', to: 40, unit: 'stalls', label: 'food, records and prints', object: 'star', land: '@stalls' },
        camera: 'settle',
      },
      {
        bg: 'soft',
        title: 'Stay in or *come out*',
        say: 'You could stay in, or you could come out.',
        block: { type: 'comparison', left: { object: 'house', label: 'stay in', note: 'again' }, right: { object: 'flame', label: 'come out', note: 'live music', at: '@come' }, highlight: 'right' },
        camera: { move: 'drift', dir: 'right' },
      },
      {
        bg: 'cool',
        title: 'It gets *busy*',
        say: 'It fills up fast, so come early.',
        block: { type: 'graph', data: [{ label: '7 pm', value: 120 }, { label: '8 pm', value: 340 }, { label: '9 pm', value: 610 }, { label: '10 pm', value: 780, at: '@early' }], highlight: 3, axis: 'people through the gate' },
        camera: 'rise',
      },
      {
        bg: 'warm',
        title: 'Three *steps*',
        say: 'Bring a friend, bring a bag, and bring an appetite.',
        block: { type: 'flow', steps: [{ label: 'Bring a friend', object: 'person' }, { label: 'Bring a bag', object: 'heart', at: '@bag' }, { label: 'Bring an appetite', object: 'flame', at: '@appetite' }] },
        camera: 'push-in',
      },
      {
        bg: 'night',
        title: '',
        say: 'See you *Friday*. Seven sharp.',
        actor: { act: 'auto', x: 250, y: 1390, scale: 0.6, enter: 0 },
        kinetic: 'slam',
        camera: 'settle',
      },
    ],
  });
})();
