//@title How do tides work?
//@bg #1b1410
//@ui #ffffff
//@style woodcut
//@palette vintage
//@deliver shorts
//@music mood=calm key=F tempo=88 arp=on sub=on arrange=on
//@fonts default
//@narration tides.narration.json
//
// Scaffolded by `reely concepts` — concept 1 (scale-jump: the same thing at two scales), score 72; drawn in woodcut
// (never delivered, 1.14 from the last three looks) instead of lineart, which moon just used.
// thesis   “How do tides work?” — seen at two scales: the beach in front of you, and the whole planet stretched between
//          the Moon and the Sun. Chosen because the tide is only explained at the second scale: two bulges, not one.
// rewind   the turn — spring tides have nothing to do with spring — at 7:@nothing
(function () {
  'use strict';
  Reel.video({
    life: 'auto', // batch 7 · G1: the settled scenes re-frame on their phrases and kick on their stressed words
    rewind: '7:@nothing',
    tension: [['1:0', 0.45], ['2:0', 0.3], ['4:0', 0.4], ['6:0', 0.6], ['7:@nothing', 1, 'inQuad'], ['8:0', 0.45], ['9:0', 0.35], ['@end', 0.5]],
    sound: { beds: [{ id: 'swell', synth: { type: 'swell', dur: 6 }, gain: 0.35, from: '6:0', to: '7:0.5' }] },
    mix: { lanes: { music: [['1:0', -4.2], ['1:6', -6, 'ioSine'], ['4:3.54', -4.6, 'ioSine'], ['6:4.44', -2, 'ioSine'], ['7:4.98', 2, 'ioSine'], ['7:5.98', -3, 'ioSine'], ['8:0.01', -4.2, 'ioSine'], ['9:0.73', -5.4, 'ioSine'], ['10:6.26', -3.7, 'ioSine']] } },
    scenes: [
      // 1. hook
      { bg: 'cool', title: { text: 'The sea *breathes*', at: 0 }, transition: { intro: false },
        say: 'Twice a day the sea walks out, then walks back in. Something far away is pulling it.',
        camera: { move: 'push-in', amount: 0.1, ease: 'outCubic' },
        block: { type: 'figure', object: 'wave', params: { cycles: 2.5 }, label: 'in, out, in, out', badge: '?', badgeAt: '@pulling', at: 0 } },
      // 2. curiosity
      { bg: 'night', title: 'A pull from *space*', transition: { type: 'wipe' },
        say: 'The Moon is three hundred and eighty four thousand kilometres away. Yet its gravity reaches across all that space and tugs on every drop of the ocean.',
        camera: { move: 'pull-out', amount: 0.12 },
        block: { type: 'counter', to: 384000, unit: 'kilometres away', label: 'and still it pulls', object: 'moonphase', params: { phase: 'full' }, land: '@kilometres' } },
      // 3. setup
      { bg: 'day', title: 'Nearer pulls *harder*', transition: { type: 'fold', dir: 'left' },
        say: 'Gravity weakens with distance. The Moon pulls on the whole Earth, but the water on the near side is pulled harder, so it bulges toward the Moon.',
        camera: { move: 'push-in', amount: 0.12 },
        block: { type: 'comparison', left: { object: 'globe', label: 'the Earth', note: 'pulled less', land: '@Earth' }, right: { object: 'wave', params: { cycles: 2 }, label: 'the near water', note: 'pulled harder', land: '@"near"' }, vs: '<', highlight: 'right', highlightAt: '@bulges' } },
      // 4. mechanism
      { bg: 'soft', title: 'Two *bulges*, not one', transition: { type: 'push', dir: 'left' },
        say: 'But there is a second bulge on the far side. There, the Earth is pulled away from the water and leaves it behind. Two bulges, on opposite sides of the planet.',
        camera: { move: 'orbit', dir: 'left' },
        block: { type: 'zoom', object: 'globe', target: [0.12, 0.5], detail: { object: 'wave', params: { cycles: 2 } }, sourceLabel: 'Earth', label: 'the far-side bulge', zoomAt: '@second' } },
      // 5. proof
      { bg: 'cool', title: 'Two tides a *day*', transition: { type: 'shape', shape: 'circle', at: [540, 900] },
        say: 'As the Earth spins, your beach passes through both bulges. So most coasts get two high tides, twelve hours and twenty five minutes apart.',
        camera: 'push-in',
        blocks: [{ type: 'figure', object: 'globe', slot: 'top', at: 0.3 }, { type: 'timeline', direction: 'right', slot: 'bottom', events: [{ when: 'high', label: 'first bulge', object: 'clock', params: { h: 12, m: 0 }, land: '@both' }, { when: 'low', label: 'between', object: 'clock', params: { h: 6, m: 12 }, land: '@coasts' }, { when: 'high', label: 'second bulge', object: 'clock', params: { h: 12, m: 25 }, land: '@"high"' }] }] },
      // 6. consequence
      { bg: 'warm', title: 'The Sun *joins in*', transition: { type: 'stripes', count: 7, angle: -12 },
        say: 'The Sun pulls on the sea too, about half as hard. At new moon and full moon, Sun and Moon line up, and their pulls add.',
        camera: { move: 'rise' },
        block: { type: 'comparison', left: { object: 'moonphase', params: { phase: 'new' }, label: 'new moon', note: 'Sun and Moon together' }, right: { object: 'moonphase', params: { phase: 'full' }, label: 'full moon', note: 'on opposite sides', land: '@"full"' }, vs: '+' } },
      // 7. turn — the rewind moment
      { bg: 'vivid', title: '*Spring* tides', transition: { type: 'zoom', amount: 3 },
        say: 'Those are the spring tides, the biggest of the month. And they have *nothing* to do with spring.',
        camera: { move: 'static', shake: [['@nothing', 0.6, 0.5]] },
        particles: [{ kind: 'bubbles', burst: '@nothing', origin: [540, 1150], count: 60, layer: 'front' }],
        kinetic: { style: 'slam', emphasis: ['@spring', '@nothing'] } },
      // 8. reframe
      { bg: 'night', title: 'The weak *neap* tides', transition: { type: 'flash' },
        say: 'At the half moons, the Sun and Moon pull at right angles and partly cancel out. Those small tides are called neap tides.',
        camera: 'pull-out',
        block: { type: 'figure', object: 'moonphase', params: { phase: 'quarter' }, label: 'half moon, small tide', note: 'the pulls at right angles', badge: '½', badgeAt: '@cancel' } },
      // 9. payoff
      { bg: 'day', title: 'The biggest *tide*', transition: { type: 'slide', dir: 'up' },
        say: 'In Canada’s Bay of Fundy, the tide reaches sixteen metres, while the open ocean rises just half a metre. The funnel shaped bay piles the water up, twice a day.',
        camera: { move: 'push-in', amount: 0.1 },
        block: { type: 'graph', data: [{ label: 'open ocean', value: 0.5, land: '@ocean' }, { label: 'a usual coast', value: 2, land: '@ocean+0.4' }, { label: 'Fundy', value: 16, land: '@Fundy' }], unit: ' m', highlight: 2, axis: 'high tide, metres' } },
      // 10. closer
      { bg: 'night', title: 'Wave to the *Moon*', transition: { type: 'panels', count: 3, dir: 'left' },
        say: 'So next time the sea goes out, wave goodbye to the Moon. It is the one pulling.',
        camera: { move: 'push-in', amount: 0.12 },
        block: { type: 'figure', object: 'moonphase', params: { phase: 'full' }, at: 0.3, label: 'the Moon, pulling the sea', badge: '!', badgeAt: '@pulling' } },
    ],
  });
})();
