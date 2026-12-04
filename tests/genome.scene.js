//@title Genome Styles
//@bg #f4efe6
//@ui #1d1d24
//@style genome:zuba
//@fonts default
//@music mood=playful key=D tempo=100 arp=on sub=on
//@durations 4, 4, 4, 4
//
// expect: ok
//
// A style genome (styles/genomes/zuba.json, `reely style invent --seed 2`) painted by styles/_genome.js. The same
// scene file renders in genome:zutaul and genome:flatcut with --style. Every block, the actor and the moods come out
// of the genome's brushes, grounds, texture and decoration.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'A style made of *data*', block: { type: 'figure', object: 'sun', label: 'one genome', badge: '?', at: 0.6 } },
      { bg: 'warm', title: 'Two *parents*', block: { type: 'comparison', left: { object: 'leaf', label: 'flat' }, right: { object: 'tree', label: 'woodcut' }, at: 0.5 } },
      {
        bg: 'night',
        title: 'Bred at *night*',
        actor: { pose: [[0, 'idle'], [1.6, 'cheer']], x: 220, y: 1390, scale: 0.6, from: 'left' },
        block: { type: 'counter', to: 3, label: 'genomes so far', at: 0.5 },
      },
      { bg: 'vivid', title: 'Every *mood*', block: { type: 'graph', data: [{ label: 'day', value: 2 }, { label: 'warm', value: 3 }, { label: 'cool', value: 4 }], highlight: 2, at: 0.4 } },
    ],
  });
})();
