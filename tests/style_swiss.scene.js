//@title Your Heart in Numbers
//@bg #f1ede4
//@ui #e5351b
//@style swiss
//@fonts default
//@music mood=tense key=A tempo=118 arp=on sub=on
//@narration style_swiss.narration.json
//
// expect: ok
//
// The swiss style's demo (styles/swiss.js): kinetic type that opens and closes it, a counter with the actor, a
// comparison of two big values, a bar graph and a flow, under camera moves, with the captions on. Narration timings are
// estimated (`reely narrate tests/style_swiss.scene.js --estimate`).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'vivid',
        title: '',
        say: 'Your heart never takes a *day* off.',
        kinetic: { style: 'stack' },
        transition: { intro: false },
      },
      {
        bg: 'day',
        title: { text: 'Every single *day*', at: 0 },
        say: 'It beats about one hundred thousand times every single day.',
        actor: { pose: [[0, 'idle'], ['@hundred', 'point'], ['@day', 'cheer']], x: 230, y: 1390, scale: 0.6, enter: 0 },
        block: { type: 'counter', to: 100000, unit: 'beats', label: 'in one day', object: 'heart', land: '@thousand' },
        camera: 'push-in',
      },
      {
        bg: 'warm',
        title: 'Rest and *run*',
        say: 'Sixty beats a minute at rest. Up to one hundred and sixty when you run.',
        block: { type: 'comparison', left: { value: '60', big: true, label: 'at rest', note: 'beats a minute' }, right: { value: '160', big: true, label: 'running', note: 'beats a minute', at: '@run' }, highlight: 'right' },
        camera: { move: 'drift', dir: 'right' },
      },
      {
        bg: 'cool',
        title: 'Small hearts are *fast*',
        say: 'A mouse heart races. A whale heart beats just eight times a minute.',
        block: { type: 'graph', data: [{ label: 'mouse', value: 600 }, { label: 'cat', value: 150 }, { label: 'human', value: 70 }, { label: 'whale', value: 8, at: '@whale' }], highlight: 0, axis: 'beats a minute' },
        camera: 'settle',
      },
      {
        bg: 'night',
        title: 'One *loop*',
        say: 'Blood comes in, picks up air in the lungs, and goes back out to the body.',
        block: { type: 'flow', steps: [{ label: 'in through the veins', object: 'heart' }, { label: 'air in the lungs', at: '@lungs' }, { label: 'out to the body', object: 'person', at: '@body' }] },
        camera: 'orbit',
      },
      {
        bg: 'soft',
        title: '',
        say: 'So *thank* it. It works for free.',
        kinetic: { style: 'split', emphasis: ['@free'] },
      },
    ],
  });
})();
