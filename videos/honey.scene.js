//@title How Do Bees Make Honey?
//@bg #2b2418
//@ui #f2b33d
//@style watercolor
//@palette forest
//@fonts default
//@voice explainer
//@music genre=acoustic key=G
//@sfx organic
//@texture static
//@deliver shorts
//@narration honey.narration.json
// Part three, batch 3 test video A: watercolor + forest, the explainer voice, an acoustic score, the organic
// effects palette, kinetic type, moving cuts (curl, fold, push, slide), counters, a graph, liquid, particles.
(function () {
  'use strict';
  Reel.video({
    mix: { lanes: { music: [['1:0', -3.1], ['1:4.5', -3.3, 'ioSine'], ['2:2.97', -5.4, 'ioSine'], ['3:4.71', -4.8, 'ioSine'], ['4:2.18', -0.2, 'ioSine'], ['5:2.8', 2, 'ioSine'], ['6:2.78', -2.9, 'ioSine'], ['7:2.59', -4.2, 'ioSine'], ['8:3.92', -2, 'ioSine'], ['9:4.18', -6, 'ioSine'], ['10:2.45', -2.7, 'ioSine'], ['10:6.45', -2.6, 'ioSine']], master: [['1:0', -1.4], ['2:2.97', -2.7, 'ioSine'], ['3:4.71', -2.3, 'ioSine'], ['4:2.18', 0.3, 'ioSine'], ['5:2.8', 1.5, 'ioSine'], ['6:2.78', -1.3, 'ioSine'], ['7:2.59', -2, 'ioSine'], ['8:3.92', -0.8, 'ioSine'], ['9:4.18', -3, 'ioSine'], ['10:6.45', -1.1, 'ioSine']] } },
    scenes: [
      { tension: 0.5, bg: 'warm', title: { text: 'A life for a *spoonful*', at: 0 }, transition: { intro: false },
        say: 'In her whole life, one honeybee makes about a twelfth of a teaspoon of honey. So how does she do it?',
        camera: { move: 'push-in', amount: 0.16 },
        particles: [{ kind: 'petals', count: 60, layer: 'back' }],
        block: { type: 'figure', object: 'drop', at: 0, label: 'one bee, one life', badge: '1/12', badgeAt: '@twelfth' } },
      { tension: 0.3, bg: 'day', title: 'It starts with *nectar*', transition: { type: 'curl', from: 'bottom-right' },
        say: 'It starts with nectar, a sugary water that flowers make to pay the insects that carry their pollen.',
        camera: { move: 'drift', dir: 'left' },
        particles: [{ kind: 'petals', count: 30, layer: 'back' }],
        block: { type: 'zoom', object: 'drop', target: [0.5, 0.6], detail: { object: 'molecule', count: 7, arrange: 'scatter', drift: true }, label: 'mostly water and sugar', sourceLabel: 'nectar', zoomAt: '@sugary-0.3' } },
      { tension: 0.35, bg: 'soft', title: 'A second *stomach*', transition: { type: 'push', dir: 'left' },
        say: 'She sips it through a tongue like a straw, and keeps it in a second stomach called the honey crop, a pouch the size of a grain of rice.',
        block: { type: 'flow', steps: [{ label: 'sip the nectar', at: '@sips' }, { label: 'fill the honey crop', at: '@second' }, { label: 'fly it home', at: '@crop' }] } },
      { tension: 0.8, bg: 'day', title: 'A thousand *flowers*', transition: { type: 'fold', dir: 'left' },
        say: 'To fill that crop, she may visit a thousand flowers on a single trip, and carry almost her own weight.',
        camera: 'settle',
        blocks: [
          { type: 'counter', to: 1000, unit: 'flowers', label: 'on one trip', object: 'sun', land: '@thousand+0.4' },
          { type: 'particles', kind: 'petals', burst: '@trip', origin: [540, 1250], count: 50, at: 0 },
        ] },
      { tension: 0.95, bg: 'warm', title: 'Passed from *mouth* to mouth', transition: { type: 'slide', dir: 'up' },
        say: 'Back at the hive, she passes the nectar mouth to mouth, and *enzymes* begin splitting the sugar.',
        kinetic: { style: 'slam', emphasis: ['@enzymes'] }, pace: 'tight' },
      { tension: 0.5, bg: 'soft', title: 'Spread on the *comb*', transition: { type: 'shape', shape: 'circle', at: [540, 900] },
        say: 'The workers spread it thin across the wax cells of the comb, where the warm air of the hive can reach it.',
        camera: { move: 'orbit', dir: 'right' },
        block: { type: 'figure', object: 'hexagon', at: 0, label: 'wax cells', note: 'six sides, no gaps', badge: '×6', badgeAt: '@wax' } },
      { tension: 0.4, bg: 'cool', title: 'Fanned *dry*', transition: { type: 'liquid', dir: 'up', color: 3 },
        camera: 'push-in',
        say: 'Then they fan their wings for days, hundreds of beats a second, until most of the water is gone from the nectar.',
        block: { type: 'graph', data: [{ label: 'nectar', value: 80 }, { label: 'honey', value: 18, at: '@gone' }], unit: '%', highlight: 1, axis: 'water in it' } },
      { tension: 0.6, bg: 'warm', title: 'Sealed with *wax*', transition: { type: 'push', dir: 'up' },
        camera: { move: 'drift', dir: 'right' },
        say: 'When it is thick and golden, they seal every cell with a cap of fresh wax, like a lid on a jar.',
        block: { type: 'liquid', container: 'jar', level: 0.82, fillAt: '@thick-0.2', fill: 2.2, color: '#e0a02a', pour: true, label: 'ripe honey', shine: '@golden' } },
      { tension: 0.25, bg: 'night', title: 'It keeps for *ages*', transition: { type: 'zoom', amount: 2.5 },
        say: 'Sealed like that, honey hardly ever spoils. Jars found in ancient tombs were still good to eat.',
        camera: 'pull-out',
        block: { type: 'timeline', events: [{ when: 'day 1', label: 'nectar' }, { when: 'week 3', label: 'sealed honey', at: '@sealed' }, { when: '3000 years', label: 'still good', at: '@ancient' }] } },
      { tension: 0.55, bg: 'day', title: 'Twelve *lives*', transition: { type: 'flash' },
        say: 'So the next spoonful you eat is the whole life work of about twelve bees. Make it count.',
        camera: 'push-in',
        particles: [{ kind: 'petals', count: 30, layer: 'back' }],
        block: { type: 'counter', to: 12, unit: 'bees', label: 'in every teaspoon', object: 'heart', land: '@twelve+0.3' } },
    ],
  });
})();
