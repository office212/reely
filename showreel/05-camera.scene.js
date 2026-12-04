//@title Why Is Thunder Late?
//@bg #0b0d12
//@ui #ffd84d
//@style flat
//@palette electric
//@texture static
//@deliver whatsapp
//@fonts default
//@music mood=tense key=D tempo=88 arp=on sub=on
//@narration 05-camera.narration.json
//
// Showreel 05 — the camera-directed explainer.
// Thesis: one spark sends two messengers, and the camera flies with the light while the sound
// crawls along the bottom of every frame until it finally reaches the house on "boom".
// The camera directs: a push-in with a rack focus on "thunder", a drift, a whip, a framed walk
// along the race, a freeze on "behind" (the rewind moment: the world stops, the music dies,
// the voice goes on), a tilt-up, a settle into the lens, and a pull-out that shakes on the boom.
// The 'thunder' track is the one thing that never cuts: it leaves the bolt at 0 s and arrives
// at the house in the last scene.
(function () {
  'use strict';
  Reel.video({
    tension: [[0, 0.35], ['3:0', 0.55], ['5:@behind', 0.95, 'inQuad'], ['5:@behind+0.7', 0.25], ['7:0', 0.45], ['8:@boom', 1, 'inCubic'], ['@end', 0.3]],
    foley: { density: 0.6, gain: 1 },
    time: [['5:@behind+0.1', '5:@behind+0.1'], ['5:@behind+0.8', '5:@behind+0.1'], ['6:0', '6:0', 'outExpo']],
    mix: {
      mute: [['5:@behind+0.1', '5:@behind+0.8', 'all']],
      lanes: {
        music: [['7:0', 0], ['8:@boom-0.4', -10, 'inQuad'], ['8:@boom+0.2', 0]],
        master: [['2:0', 0], ['2:1', -4, 'ioSine'], ['4:0', -4], ['5:@thunder', 2, 'inQuad'], ['6:0', 2], ['6:1', -6, 'ioSine'], ['7:@end', -6], ['8:@boom-0.2', 2, 'inQuad']],
      },
    },
    sound: {
      cues: [
        { at: '1:@flash', fx: 'whoosh', gain: 0.5 },
        { at: '8:@boom', fx: 'boom', gain: 1.1, source: 'thunder' },
        { at: '8:@boom+0.05', fx: 'rumble', gain: 0.8 },
      ],
    },
    tracks: [
      {
        id: 'thunder', object: 'wave', size: 130, layer: 'under', depth: 1, params: { cycles: 3, amp: 26 },
        from: '@start', to: '@end', enter: 'none',
        keys: {
          x: [['@start', 170], ['8:@three', 820, 'ioSine'], ['8:@boom', { at: 'figure', scene: 8 }, 'ioSine']],
          y: [['@start', 580], ['8:@three', 580], ['8:@boom', { at: 'figure', scene: 8 }, 'ioQuad']],
          scale: [['@start', 1], ['8:@boom', 1.6, 'inQuad']],
          alpha: [['@start', 0.55], ['8:@away', 0.8], ['8:@boom', 1, 'inQuad'], ['8:@boom+0.4', 0, 'outQuad']],
        },
        cycle: { y: { amp: 6, period: 1.6 } },
      },
    ],
    scenes: [
      {
        bg: 'night',
        title: { text: 'Why is thunder *late?*', at: 0 },
        say: 'Every storm plays the same trick on you. First the flash, and only then the thunder.',
        transition: { intro: false },
        camera: { keys: [[0, { zoom: 1.14 }], [1.3, { zoom: 1 }, 'outCubic'], ['@end', { zoom: 1.05 }, 'ioSine']], shake: [[0.15, 0.5, 0.6]] },
        planes: [
          { id: 'sky', depth: 0.2, objects: [{ object: 'cloud', at: [190, 640], size: 360 }, { object: 'cloud', at: [900, 720], size: 300, flip: true }] },
          { id: 'rain', depth: 2.5, objects: [{ object: 'drop', at: [70, 1560], size: 230 }, { object: 'drop', at: [1010, 1180], size: 190 }, { object: 'drop', at: [60, 520], size: 170 }] },
        ],
        lens: { focus: [[0, 'rain'], ['@thunder-0.5', 'rain'], ['@thunder+0.3', 'figure', 'ioCubic']], aperture: 0.6, haze: { amount: 0.45 }, vignette: 0.3 },
        block: { type: 'figure', object: 'bolt', size: 420, label: 'one spark', badge: '?', badgeAt: '@thunder', at: 0.08, box: { x: 160, y: 660, w: 760, h: 660 } },
      },
      {
        bg: 'cool',
        title: { text: 'Born *together*', at: 0 },
        say: 'Yet both are born in the very same instant, inside one bolt of lightning.',
        camera: { move: 'drift', dir: 'left', amount: 0.05 },
        transition: { type: 'push', dir: 'left', duration: 0.6 },
        planes: [{ id: 'storm', depth: 0.3, objects: [{ object: 'cloud', at: [110, 1270], size: 210 }, { object: 'cloud', at: [990, 640], size: 190, flip: true }] }],
        lens: { focus: 'figure', aperture: 0.45, haze: { amount: 0.35 } },
        block: { type: 'comparison', left: { object: 'bulb', label: 'light', at: 0 }, right: { object: 'wave', params: { cycles: 3 }, label: 'sound', land: '@same' }, vs: '=', at: 0, box: { x: 120, y: 700, w: 840, h: 560 } },
      },
      {
        bg: 'vivid',
        title: { text: 'Not a *fair* race', at: 0 },
        say: 'But light is almost a million times faster than sound.',
        camera: { move: 'whip', dir: 'right', from: '@start' },
        transition: { type: 'cut' },
        block: { type: 'counter', to: 880000, suffix: '×', unit: 'faster', label: 'light against sound', object: 'bolt', land: '@million+0.4', box: { x: 140, y: 660, w: 800, h: 660 } },
      },
      {
        bg: 'warm',
        title: { text: 'One kilometre', at: 0 },
        say: 'Across one kilometre, light arrives at once. Sound needs three whole seconds.',
        camera: [['@start', { zoom: 1, x: 520, y: 960 }], ['@three', { zoom: 1.06, x: 580, y: 960 }, 'ioCubic'], ['@end', { zoom: 1.02, x: 560, y: 960 }, 'ioSine']],
        transition: { type: 'slide', dir: 'up', duration: 0.6 },
        block: { type: 'graph', data: [{ label: 'light', value: 0, at: 0.3 }, { label: 'sound', value: 3, land: '@three' }], unit: ' s', max: 3, highlight: 1, axis: 'seconds over one kilometre', box: { x: 150, y: 680, w: 780, h: 640 } },
      },
      {
        bg: 'night',
        title: { text: 'Falling *behind*', at: 0 },
        say: 'So the thunder falls behind, three seconds for every kilometre of air.',
        camera: { move: 'drift', dir: 'right', amount: 0.05 },
        transition: { type: 'push', dir: 'left', duration: 0.6 },
        block: { type: 'timeline', direction: 'right', events: [{ when: '0 s', label: 'flash', at: 0.2 }, { when: '3 s', label: '1 km', land: '@three' }, { when: '6 s', label: '2 km', land: '@every' }, { when: '9 s', label: '3 km', land: '@air' }], box: { x: 120, y: 760, w: 840, h: 440 } },
      },
      {
        bg: 'soft',
        title: { text: 'The *trick*', at: 0 },
        say: 'Here is the trick. See the flash, count the seconds, and divide by three.',
        camera: { move: 'tilt-up', from: '@start' },
        transition: { type: 'slide', dir: 'up', duration: 0.6 },
        block: { type: 'flow', steps: [{ label: 'see the flash', object: 'eye', land: '@flash' }, { label: 'count the seconds', land: '@count' }, { label: 'divide by three', land: '@divide' }], box: { x: 160, y: 660, w: 760, h: 660 } },
      },
      {
        bg: 'cool',
        title: { text: 'Air pushing *air*', at: 0 },
        say: 'Why so slow? Sound is air shoving the air beside it, one molecule at a time.',
        camera: { move: 'settle', from: '@sound', origin: 'figure' },
        transition: { type: 'iris', duration: 0.6 },
        block: { type: 'zoom', object: 'cloud', target: [0.55, 0.5], detail: { object: 'molecule', count: 7, arrange: 'scatter', drift: true }, label: 'one push at a time', sourceLabel: 'the air', zoomAt: '@sound', at: 0, box: { x: 120, y: 660, w: 840, h: 660 } },
      },
      {
        bg: 'night',
        title: { text: 'Nine seconds?', at: 0 },
        say: 'Count nine, and the storm is three kilometres away. Boom.',
        camera: { move: 'pull-out', amount: 0.08, shake: [['@boom', 0.8, 0.9]] },
        transition: { type: 'push', dir: 'down', duration: 0.6 },
        block: { type: 'figure', object: 'house', size: 360, label: 'three kilometres away', badge: '9 s', badgeAt: '@nine', at: 0, box: { x: 200, y: 700, w: 680, h: 600 } },
      },
    ],
  });
})();
