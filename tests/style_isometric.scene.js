//@title Where Does Power Come From?
//@bg #c7e3ff
//@ui #ffc53d
//@style isometric
//@fonts default
//@music mood=playful key=F tempo=104 arp=on sub=on
//@narration style_isometric.narration.json
//
// expect: ok
//
// The isometric style's demo (styles/isometric.js): a figure with the actor, a comparison, a flow, a graph, a counter
// and kinetic type, under camera moves, with the captions on. Narration timings are estimated (`reely narrate
// tests/style_isometric.scene.js --estimate`). `reely preview` any scene of it to see the style at full size.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: { text: 'Where does *power* come from?', at: 0 },
        say: 'Flip a switch and the light comes on. But where does that power come from?',
        actor: { pose: [[0, 'wave'], ['@light', 'point'], ['@where', 'think']], x: 250, y: 1390, scale: 0.6, enter: 0 },
        block: { type: 'figure', object: 'bulb', label: 'one small switch', badge: '?', at: 0, badgeAt: '@where' },
        camera: 'push-in',
        transition: { intro: false },
      },
      {
        bg: 'cool',
        title: 'Two kinds of *plant*',
        say: 'Some plants burn fuel. Others catch the sun and the wind.',
        block: { type: 'comparison', left: { object: 'flame', label: 'burn fuel', note: 'coal and gas' }, right: { object: 'sun', label: 'catch it', note: 'sun and wind', at: '@sun' }, highlight: 'right' },
        camera: { move: 'drift', dir: 'left' },
      },
      {
        bg: 'warm',
        title: 'From plant to *plug*',
        say: 'The power runs out on high wires, steps down in a substation, and reaches your home.',
        block: { type: 'flow', steps: [{ label: 'the power plant', object: 'bolt' }, { label: 'high wires', at: '@wires' }, { label: 'a substation', at: '@substation' }, { label: 'your home', object: 'house', at: '@home' }] },
        camera: 'orbit',
      },
      {
        bg: 'soft',
        title: 'Sunshine is *growing*',
        say: 'Every year, more of it comes from sunshine.',
        block: { type: 'graph', data: [{ label: '2010', value: 1 }, { label: '2015', value: 3 }, { label: '2020', value: 6 }, { label: '2025', value: 11, at: '@sunshine' }], unit: '%', highlight: 3, axis: 'share of the world’s power' },
        camera: 'rise',
      },
      {
        bg: 'night',
        title: 'A city at *night*',
        say: 'A big city uses as much power as a million homes.',
        actor: { pose: [[0, 'idle'], ['@million', 'wow']], x: 830, y: 1390, scale: 0.6, from: 'right' },
        block: { type: 'counter', to: 1000000, unit: 'homes', label: 'one big city', object: 'house', land: '@million' },
        camera: 'settle',
      },
      {
        bg: 'vivid',
        title: '',
        say: 'So next time, *thank* the wires.',
        kinetic: { style: 'slam', emphasis: ['@wires'] },
      },
    ],
  });
})();
