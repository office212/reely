//@title Where Does Tap Water Come From?
//@bg #10233a
//@ui #4fd1ff
//@style isometric
//@palette ocean
//@fonts default
//@music mood=wonder key=G tempo=100 arp=on sub=on
//@narration tap.narration.json
//@loop on
// Part three, batch 1 test video B: isometric + ocean, a perfect loop (the last scene flows into the first),
// kinetic type, counters, flow, liquid, particles, the new cuts (panels, stripes, shape, liquid).
(function () {
  'use strict';
  Reel.video({
    tension: 'pulse',
    foley: 'auto',
    scenes: [
      { bg: 'cool', title: { text: 'Turn the *tap*', at: 0 },
        say: 'Turn the tap and clean water pours out. But where was it a week ago?',
        camera: 'push-in',
        particles: [{ kind: 'bubbles', count: 40, layer: 'back' }],
        block: { type: 'liquid', container: 'glass', level: 0.7, fillAt: '@pours', fill: 1.6, pour: true, bubbles: 18, color: 4, label: 'a glass of tap water' } },
      { bg: 'day', title: 'It starts as *rain*', transition: { type: 'stripes', count: 7, angle: -12 },
        say: 'Most of it fell as rain, on hills far from the city.',
        camera: { move: 'drift', dir: 'left' },
        particles: { kind: 'rain', count: 220 },
        block: { type: 'figure', object: 'mountain', size: 460, at: 0, label: 'rain on the hills' } },
      { bg: 'cool', title: 'Stored in a *reservoir*', transition: { type: 'panels', count: 3, dir: 'left' },
        say: 'Rivers carry it into a reservoir that can hold billions of litres.',
        block: { type: 'counter', to: 4, suffix: ' billion', unit: 'litres', label: 'in one reservoir', object: 'drop', at: '@billions-0.6' } },
      { bg: 'soft', title: 'Cleaned in *steps*', transition: { type: 'liquid', dir: 'up' },
        say: 'At the plant it is screened, settled, filtered through sand, and disinfected.',
        block: { type: 'flow', steps: [{ label: 'screened', at: '@screened' }, { label: 'settled', at: '@settled' }, { label: 'filtered through sand', at: '@filtered' }, { label: 'disinfected', at: '@disinfected' }] } },
      { bg: 'night', title: 'Pushed by *pressure*', transition: { type: 'shape', shape: 'circle', at: [540, 900] },
        say: 'Pumps push it up into tall towers, and gravity sends it through the pipes.',
        camera: { move: 'rise' },
        blocks: [
          { type: 'figure', object: 'house', size: 360, at: 0, label: 'a water tower' },
          { type: 'particles', kind: 'bubbles', emit: 'fountain', origin: [540, 1000], count: 120, at: '@pumps' },
        ] },
      { bg: 'vivid', title: 'Under your *street*', transition: { type: 'zoom', amount: 3 },
        say: 'Under every street runs a web of pipes, kept full day and night.',
        blocks: [{ type: 'figure', object: 'globe', size: 380, at: 0, label: 'a web of pipes', badge: '24 h', badgeAt: '@day' }, { type: 'particles', kind: 'bubbles', emit: 'orbit', center: [540, 935], radius: 300, tilt: 0.34, count: 40, size: [14, 30], at: 0 }] },
      { bg: 'cool', title: 'And back to the *tap*', transition: { type: 'flash' },
        say: 'Then it reaches your kitchen, and the journey starts all over again.',
        camera: { move: 'pull-out' },
        particles: [{ kind: 'bubbles', count: 40, layer: 'back' }],
        block: { type: 'timeline', events: [{ when: 'week 1', label: 'rain' }, { when: 'week 2', label: 'reservoir', at: '@reaches' }, { when: 'today', label: 'your glass', at: '@kitchen' }] } },
    ],
  });
})();
