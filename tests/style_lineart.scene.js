//@title One Small Habit
//@bg #f7f3ec
//@ui #ff5a3c
//@style lineart
//@fonts default
//@music mood=calm key=F tempo=88 arp=on sub=on
//@narration style_lineart.narration.json
//
// expect: ok
//
// The lineart style's demo (styles/lineart.js), an explainer about a two-minute habit: a figure with the actor, a
// counter, a comparison, a graph, a flow and kinetic type to close, under camera moves, with the captions on. Narration
// timings are estimated (`reely narrate tests/style_lineart.scene.js --estimate`).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: { text: 'One small *habit*', at: 0 },
        say: 'One small habit can change a whole year.',
        actor: { pose: [[0, 'wave'], ['@habit', 'point']], x: 250, y: 1390, scale: 0.6, enter: 0 },
        block: { type: 'figure', object: 'seed', label: 'start tiny', badge: '2 min', at: 0, badgeAt: '@habit' },
        camera: 'push-in',
        transition: { intro: false },
      },
      {
        bg: 'warm',
        title: 'Two *minutes*',
        say: 'Begin with just two minutes a day.',
        block: { type: 'counter', to: 2, unit: 'minutes', label: 'a day is enough to begin', object: 'bulb', land: '@minutes' },
        camera: 'settle',
      },
      {
        bg: 'soft',
        title: 'Big plan or *small step*',
        say: 'A big plan fades by Friday, but a small step stays.',
        block: { type: 'comparison', left: { object: 'mountain', label: 'big plan', note: 'gone by Friday' }, right: { object: 'leaf', label: 'small step', note: 'still here', at: '@small' }, highlight: 'right' },
        camera: { move: 'drift', dir: 'right' },
      },
      {
        bg: 'cool',
        title: 'It *adds up*',
        say: 'Week after week, the minutes add up.',
        block: { type: 'graph', data: [{ label: 'week 1', value: 14 }, { label: 'week 4', value: 56 }, { label: 'week 8', value: 112 }, { label: 'week 12', value: 168, at: '@add' }], unit: ' min', highlight: 3, axis: 'minutes practised' },
        camera: 'rise',
      },
      {
        bg: 'vivid',
        title: 'Three *steps*',
        say: 'Pick a cue, do the two minutes, then mark the day.',
        block: { type: 'flow', steps: [{ label: 'Pick a cue', object: 'eye' }, { label: 'Do two minutes', object: 'bolt', at: '@two' }, { label: 'Mark the day', object: 'check', at: '@mark' }] },
        camera: 'push-in',
      },
      {
        bg: 'night',
        title: '',
        say: 'Start *tonight*. Two minutes.',
        actor: { act: 'auto', x: 250, y: 1390, scale: 0.6, enter: 0 },
        kinetic: 'stack',
        camera: 'settle',
      },
    ],
  });
})();
