//@title How Does a Volcano Erupt?
//@bg #1c1210
//@ui #ff8a3d
//@style origami
//@palette sunset
//@fonts default
//@voice story
//@music genre=cinematic key=Dm
//@sfx cinematic
//@texture static
//@deliver shorts
//@narration volcano.narration.json
// Part three, batch 4 test video A: origami + sunset, the story voice, a cinematic score in D minor, the cinematic
// effects palette, a tension curve that peaks on the eruption (it drives the camera, the particles, the mix and the
// stingers), a kinetic poster scene, liquid lava blobs, particles, moving cuts. Delivered to YouTube Shorts.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { tension: 0.45, bg: 'warm', title: { text: 'The ground is *melting*', at: 0 }, transition: { intro: false },
        say: 'Deep under your feet, the rock is so hot that it melts. Every few days, somewhere on Earth, it breaks out.',
        camera: { move: 'push-in', amount: 0.14, ease: 'outCubic' },
        particles: [{ kind: 'smoke', layer: 'back', origin: [540, 760], count: 14 }],
        block: { type: 'figure', object: 'mountain', at: 0, label: 'a sleeping volcano', badge: '?', badgeAt: '@breaks' } },
      { tension: 0.2, bg: 'cool', title: 'An Earth in *layers*', transition: { type: 'fold', dir: 'left' },
        say: 'Our planet is built like an onion. A thin cold crust floats on the mantle, a slow ocean of hot rock.',
        camera: { move: 'drift', dir: 'left' },
        block: { type: 'cutaway', shape: 'rings', layers: [{ label: 'crust', note: 'thin and cold' }, { label: 'mantle', note: 'hot, slow rock', land: '@crust', size: 1.6 }, { label: 'core', note: 'iron', land: '@mantle' }] } },
      { tension: 0.35, bg: 'night', title: 'Rock turns to *magma*', transition: { type: 'curl', from: 'bottom-right' },
        say: 'Where the crust is cracked or squeezed, some of that rock melts into magma, and blobs of it start to rise.',
        block: { type: 'liquid', container: 'round', level: 0.78, fillAt: '@melts-0.3', color: '#e2552a', blobs: { count: 6, mode: 'lava', color: '#ffb347' }, bubbles: 12, label: 'magma', note: 'lighter than solid rock' } },
      { tension: 0.5, bg: 'warm', title: 'Hotter than *fire*', transition: { type: 'push', dir: 'up' },
        say: 'Magma glows at around twelve hundred degrees, hot enough to melt copper, and it carries dissolved gas.',
        camera: 'settle',
        block: { type: 'counter', to: 1200, suffix: ' °C', unit: 'liquid rock', label: 'hot enough to melt copper', object: 'flame', land: '@twelve+0.5' } },
      { tension: 0.6, bg: 'soft', title: 'A shaken *bottle*', transition: { type: 'shape', shape: 'circle', at: [540, 900] },
        say: 'Think of a shaken bottle of soda. While the cap is on, the gas stays hidden inside the liquid.',
        camera: { move: 'orbit', dir: 'right' },
        block: { type: 'comparison', left: { object: 'drop', label: 'soda', note: 'gas in a bottle' }, right: { object: 'flame', label: 'magma', note: 'gas in rock', land: '@cap' }, vs: '=', highlight: 'right' } },
      { tension: 0.8, bg: 'night', title: 'The pressure *builds*', transition: { type: 'stripes', count: 7, angle: -12 },
        say: 'As magma rises, the weight above it drops, bubbles grow, and the pressure climbs until the rock above starts to crack.',
        camera: 'push-in',
        block: { type: 'graph', kind: 'line', data: [{ label: 'deep', value: 10 }, { label: 'rising', value: 35, at: '@rises' }, { label: 'bubbles', value: 70, at: '@bubbles' }, { label: 'crack', value: 100, land: '@until' }], unit: '%', highlight: 3, values: 'ends', axis: 'pressure in the gas →' } },
      { tension: 1.0, bg: 'vivid', title: 'Then it *blows*', transition: { type: 'zoom', amount: 3 },
        say: 'Then the cap gives way. The gas *explodes* out of the magma, and it blasts into the sky.',
        camera: { move: 'static', shake: [['@explodes', 0.8, 0.6]] },
        particles: [{ kind: 'sparks', burst: '@explodes', origin: [540, 1180], count: 160, layer: 'front' }],
        kinetic: { style: 'slam', emphasis: ['@explodes', '@sky'] } },
      { tension: 0.75, bg: 'warm', title: 'A column of *ash*', transition: { type: 'flash' },
        say: 'Ash and gas can climb thirty kilometres high, higher than airliners fly, and rain down far away.',
        particles: [{ kind: 'smoke', layer: 'back', origin: [540, 740], count: 22 }],
        block: { type: 'counter', to: 30, unit: 'kilometres high', label: 'higher than airliners', object: 'cloud', land: '@thirty+0.4' } },
      { tension: 0.4, bg: 'day', title: 'Lava builds *land*', transition: { type: 'slide', dir: 'up' },
        say: 'The lava that pours out cools into new black rock. Layer on layer, a mountain grows over thousands of years.',
        camera: 'pull-out',
        block: { type: 'timeline', events: [{ when: 'day 1', label: 'lava pours', object: 'flame' }, { when: 'year 1', label: 'black rock', at: '@black' }, { when: '10,000 years', label: 'a mountain', object: 'mountain', land: '@Layer' }] } },
      { tension: 0.25, bg: 'day', title: 'Islands from *fire*', transition: { type: 'panels', count: 3, dir: 'left' },
        say: 'That is how Hawaii was made: one eruption at a time. The ground you stand on may once have been on fire.',
        camera: 'push-in',
        block: { type: 'figure', object: 'globe', at: 0.4, label: 'Hawaii', note: 'built by eruptions', badge: '!', badgeAt: '@fire' } },
    ],
  });
})();
