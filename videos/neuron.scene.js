//@title How Does a Neuron Fire?
//@bg #0a0614
//@ui #3df2ff
//@style neon
//@palette electric
//@fonts default
//@voice hype
//@music genre=synthwave key=A
//@sfx digital
//@narration neuron.narration.json
//@loop on
//@texture static
//@deliver shorts
// Part three, batch 3 test video B: neon + electric, the hype voice, a synthwave score, the digital effects
// palette, a perfect loop whose seam is a cut (loop.seam auto) and whose last sentence runs across the wrap.
(function () {
  'use strict';
  Reel.video({
    loop: { seam: 'auto', narration: 'across' },
    mix: { lanes: { music: [['1:0', -4.6], ['1:5', -2.6, 'ioSine'], ['2:2.1', -5.7, 'ioSine'], ['2:4.6', -5.9, 'ioSine'], ['4:4.77', -1.2, 'ioSine'], ['5:3.61', 2, 'ioSine'], ['6:4.5', -0.6, 'ioSine'], ['7:2.93', -4.3, 'ioSine'], ['9:3.32', -2.6, 'ioSine'], ['10:1.83', -5.3, 'ioSine'], ['10:4.83', -4.8, 'ioSine']], master: [['1:0', -2.2], ['1:5', -1.1, 'ioSine'], ['2:4.6', -3, 'ioSine'], ['5:3.61', 1.5, 'ioSine'], ['7:2.93', -2, 'ioSine'], ['9:3.32', -1.1, 'ioSine'], ['10:1.83', -2.6, 'ioSine'], ['10:4.83', -2.3, 'ioSine']] } },
    scenes: [
      { tension: 0.6, bg: 'night', title: { text: 'Every thought is a *spark*', at: 0 },
        say: 'Right now, eighty six billion cells in your head are firing tiny sparks of electricity, and every thought you have rides on them. Here is how one fires.',
        camera: 'push-in',
        block: { type: 'counter', to: 86, unit: 'billion neurons', label: 'in one human brain', object: 'bolt', at: 0 } },
      { tension: 0.3, bg: 'cool', title: 'Charged and *waiting*', transition: { type: 'stripes', count: 7, angle: -12 },
        say: 'A neuron at rest is a loaded spring. Tiny pumps push salt out of the cell, so its inside sits at minus seventy millivolts.',
        camera: { move: 'drift', dir: 'right' },
        block: { type: 'counter', from: 0, to: -70, suffix: ' mV', unit: 'inside the cell', label: 'at rest', object: 'thermometer', enter: 'none', at: '@pumps' } },
      { tension: 0.5, bg: 'night', title: 'A signal *arrives*', transition: { type: 'push', dir: 'left' },
        say: 'Then signals land on its branches. If enough of them arrive at once, the charge climbs past a tipping point, about minus fifty five millivolts.',
        block: { type: 'graph', kind: 'line', data: [{ label: 'rest', value: -70 }, { label: 'signals', value: -62, at: '@signals' }, { label: 'more', value: -58, at: '@enough' }, { label: 'tipping', value: -55, at: '@tipping' }], unit: ' mV', highlight: 3, values: 'ends', axis: 'charge inside →' } },
      { tension: 0.7, bg: 'soft', title: 'All or *nothing*', transition: { type: 'flash' },
        say: 'Below that point, nothing happens at all. A neuron is a light switch, never a dimmer: it fires all the way, or not one bit.',
        camera: 'settle',
        block: { type: 'figure', object: 'bulb', at: 0.9, label: 'all or nothing', note: 'a switch, not a dimmer', badge: 'ON', badgeAt: '@switch' } },
      { tension: 1.0, bg: 'night', title: 'Then it *fires*', transition: { type: 'zoom', amount: 3 },
        say: 'And then it *fires!* Gates snap open, sodium floods in, and the charge flips from negative to positive in under a millisecond.',
        camera: { move: 'static', shake: [['@fires', 0.7, 0.5]] },
        kinetic: { style: 'slam', emphasis: ['@fires', '@positive'], box: { x: 150, y: 540, w: 780, h: 790 } } },
      { tension: 0.8, bg: 'cool', title: 'Down the *wire*', transition: { type: 'panels', count: 3, dir: 'left' },
        say: 'That spike races down the axon, a living wire, at up to four hundred kilometres an hour, faster than a race car.',
        blocks: [
          { type: 'flow', direction: 'right', steps: [{ label: 'branches' }, { label: 'cell body', at: '@spike' }, { label: 'axon', at: '@axon' }] },
          { type: 'particles', kind: 'sparks', burst: '@races', origin: [540, 980], count: 120, at: 0 },
        ] },
      { tension: 0.45, bg: 'night', title: 'Wrapped in *myelin*', transition: { type: 'curl', from: 'bottom-right' },
        say: 'Fatty sleeves called myelin wrap the axon, so the spark leaps from gap to gap instead of crawling the whole way.',
        block: { type: 'cutaway', layers: [{ label: 'myelin sleeve', note: 'fat that insulates' }, { label: 'axon', note: 'the wire', at: '@axon' }, { label: 'the signal', at: '@spark' }] } },
      { tension: 0.5, bg: 'night', title: 'Across the *gap*', transition: { type: 'slide', dir: 'up' },
        say: 'At the end it cannot jump the gap, so it spills chemical messengers that drift across and knock on the next cell.',
        camera: { move: 'orbit', dir: 'left' },
        block: { type: 'comparison', left: { object: 'bolt', label: 'this neuron' }, right: { object: 'bulb', label: 'next cell', at: '@next' }, vs: 'gap', highlight: 'right' } },
      { tension: 0.6, bg: 'vivid', title: 'Go or *stop*', transition: { type: 'push', dir: 'left' },
        say: 'Some messengers shout go, others whisper stop. The next neuron adds them all up, and decides whether it fires too.',
        camera: { move: 'drift', dir: 'right' },
        block: { type: 'zoom', object: 'bulb', target: [0.5, 0.35], detail: { object: 'molecule', count: 8, arrange: 'scatter', drift: true }, label: 'messengers', zoomAt: '@messengers-0.3' } },
      { tension: 0.35, bg: 'cool', title: 'Reset and *repeat*', transition: { type: 'shape', shape: 'circle', at: [540, 900] },
        say: 'Then the pumps reset the charge in a few thousandths of a second, and it is ready, again and again, for the next spark.',
        camera: 'pull-out',
        block: { type: 'timeline', events: [{ when: '0 ms', label: 'at rest', object: 'thermometer' }, { when: '1 ms', label: 'fire', object: 'bolt', at: '@reset' }, { when: '3 ms', label: 'ready again', object: 'check', at: '@ready' }] } },
    ],
  });
})();
