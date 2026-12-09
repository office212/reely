//@title Effects that make a scene alive
//@bg #141a33
//@ui #ffd84d
//@style glossy
//@palette electric
//@fonts default
//@music mood=playful key=D tempo=104 arp=on sub=on
//@narration fx.narration.json
//
// expect: ok
// modules/fx.js: every particle kind and emitter, the liquid block (fill, pour, fizz, drops, lava blobs, droplets that
// merge, a level that follows a counter) and light (a shine across a block and the title, a lens flare on a word).
// tests/unit/fx.test.js checks the closed-form physics; tests/browser/fx.py renders frames of it.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: { text: 'One *million* views', at: 0 }, say: 'We just passed one million views. Thank you!',
        transition: { intro: false },
        shine: { on: 'title', at: '@million+0.2' },
        particles: [{ kind: 'stars', layer: 'back', count: 40 }, { kind: 'confetti', burst: '@thank', origin: [540, 1240], count: 220 }],
        block: { type: 'counter', to: 1000000, unit: 'views', at: 0.3, dur: 1.8, shine: '@views', flare: '@thank' } },
      { bg: 'night', title: 'Sparks *fly*', say: 'Strike the bolt and the sparks fly everywhere.',
        blocks: [
          { type: 'figure', object: 'bolt', size: 380, at: 0, flare: '@strike' },
          { type: 'particles', kind: 'sparks', emit: 'fountain', origin: [540, 1080], count: 220, at: '@strike', until: '@everywhere.end' },
          { type: 'particles', kind: 'sparks', burst: '@sparks', origin: [540, 900], count: 160 },
        ] },
      { bg: 'night', title: 'A *snowy* night', say: 'Snow drifts down through the cold night air.',
        particles: [{ kind: 'snow', count: 320 }, { kind: 'dust', count: 60, color: 'white' }],
        block: { type: 'figure', object: 'snowflake', label: 'six arms', at: 0, shine: '@cold' } },
      { bg: 'cool', title: 'Rain and *smoke*', say: 'Rain falls on the city while smoke rises from the fire.',
        particles: { kind: 'rain', count: 260 },
        blocks: [
          { type: 'figure', object: 'flame', size: 300, at: 0, label: 'the fire' },
          { type: 'particles', kind: 'smoke', origin: [540, 900], at: 0, count: 26 },
        ] },
      { bg: 'night', title: 'Fill it *up*', say: 'Pour in two hundred and fifty millilitres and watch it fizz.',
        block: { type: 'liquid', container: 'beaker', level: 0.72, fillAt: '@pour', fill: 2.2, pour: true, bubbles: 22, value: { to: 250, suffix: ' ml' }, label: 'sparkling water', shine: '@fizz' },
        particles: { kind: 'steam', origin: [540, 640], from: '@watch', layer: 'front', count: 14 } },
      { bg: 'night', title: 'Lava and *drops*', say: 'Hot wax rises in the lamp, and drops fall into the glass.',
        blocks: [
          { type: 'liquid', slot: 'left', container: 'bottle', level: 0.86, at: 0, color: 4, blobs: { count: 5, color: 'accent' }, label: 'lava lamp' },
          { type: 'liquid', slot: 'right', container: 'glass', level: 0.5, at: 0, color: 2, drops: ['@drops', '@drops+0.7', '@glass'], label: 'a glass' },
        ] },
      { bg: 'warm', title: 'Petals in the *wind*', say: 'In spring the petals and the leaves blow away in the wind.',
        particles: [{ kind: 'petals', count: 90, colors: [3, 1, 'white'] }, { kind: 'leaves', count: 30, layer: 'front', from: '@leaves' }],
        block: { type: 'figure', object: 'tree', size: 460, at: 0 } },
      { bg: 'night', title: 'Everything *flows* in', say: 'Every little star flows into the heart.',
        blocks: [
          { type: 'figure', object: 'heart', size: 300, at: 0, label: 'the heart' },
          { type: 'particles', kind: 'icons', object: 'star', emit: 'attract', target: 'figure', count: 34, life: [1.6, 2.4], size: [40, 64], at: 0 },
        ] },
      { bg: 'night', title: 'Round and *round*', say: 'Bubbles orbit the globe, round and round.',
        blocks: [
          { type: 'figure', object: 'globe', size: 360, at: 0 },
          { type: 'particles', kind: 'bubbles', emit: 'orbit', center: [540, 935], radius: 330, tilt: 0.34, count: 46, size: [14, 34], at: 0 },
                  ] },
      { bg: 'night', title: 'Two drops *merge*', say: 'Two drops meet, and merge into one.',
        flare: { at: '@merge', on: 'figure', size: 260 },
        block: { type: 'liquid', container: 'none', at: 0, blobs: { count: 3, mode: 'merge', at: '@meet', color: 'accent' }, label: 'one drop' } },
    ],
  });
})();
