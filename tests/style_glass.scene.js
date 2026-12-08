//@title Meet Halo
//@bg #eaf0ff
//@ui #7a5cff
//@style glass
//@fonts default
//@music mood=dreamy key=E tempo=92 arp=on sub=on
//@narration style_glass.narration.json
//
// expect: ok
//
// The glass style's demo (styles/glass.js), a product ad for a made-up sleep ring: a figure with the actor, a counter,
// a comparison, a graph, a flow and kinetic type to close, under camera moves, with the captions on. Narration timings
// are estimated (`reely narrate tests/style_glass.scene.js --estimate`).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'night',
        title: { text: 'Meet *Halo*', at: 0 },
        say: 'Meet Halo. A tiny ring that learns how you sleep.',
        actor: { pose: [[0, 'wave'], ['@ring', 'point']], x: 250, y: 1390, scale: 0.6, enter: 0 },
        block: { type: 'figure', object: 'moon', label: 'sleep, measured', badge: 'new', at: 0, badgeAt: '@ring' },
        camera: 'push-in',
        transition: { intro: false },
      },
      {
        bg: 'day',
        title: 'Every *night*',
        say: 'It listens to eight hours of your night, quietly.',
        block: { type: 'counter', to: 8, unit: 'hours', label: 'of sleep, measured', object: 'star', land: '@hours' },
        camera: 'settle',
      },
      {
        bg: 'soft',
        title: 'Before and *after*',
        say: 'Restless nights turn into deep, steady sleep.',
        block: { type: 'comparison', left: { object: 'cloud', label: 'restless', note: 'up at three' }, right: { object: 'moon', label: 'deep sleep', note: 'all night', at: '@deep' }, highlight: 'right' },
        camera: { move: 'drift', dir: 'right' },
      },
      {
        bg: 'cool',
        title: 'Deep sleep *grows*',
        say: 'Most people gain forty minutes of deep sleep in a month.',
        block: { type: 'graph', data: [{ label: 'week 1', value: 52 }, { label: 'week 2', value: 63 }, { label: 'week 3', value: 78 }, { label: 'week 4', value: 92, at: '@month' }], unit: ' min', highlight: 3, axis: 'deep sleep a night' },
        camera: 'rise',
      },
      {
        bg: 'warm',
        title: 'Three *steps*',
        say: 'Wear it to bed, sleep like always, and wake up to your story.',
        block: { type: 'flow', steps: [{ label: 'wear it to bed', object: 'heart' }, { label: 'sleep like always', object: 'moon', at: '@sleep' }, { label: 'wake up to your story', object: 'sun', at: '@wake' }] },
        camera: 'orbit',
      },
      {
        bg: 'vivid',
        title: '',
        say: 'Sleep *better*, starting tonight.',
        kinetic: { style: 'wave', emphasis: ['@tonight'] },
      },
    ],
  });
})();
