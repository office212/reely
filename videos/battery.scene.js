//@title How does a battery store energy?
//@bg #0d0716
//@ui #ffffff
//@style neon
//@palette berry
//@deliver shorts
//@sfx digital
//@music mood=tech key=D tempo=118 arp=on sub=on
//@fonts default
//@narration battery.narration.json
//
// Scaffolded by `reely concepts` — concept 1 (scale-jump: the same thing at two scales), score 72.
// thesis   “How does a battery store energy?” — seen at two scales: the battery in your hand, and the lithium ions
//          inside it that explain it. Chosen because the answer is invisible at the first scale: a battery holds no
//          electricity, only ions pushed where they do not want to be.
// rewind   the scale jump — the camera falls into the phone the electrons run through — at 7:@phone
(function () {
  'use strict';
  Reel.video({
    life: 'auto', // batch 7 · G1: the settled scenes re-frame on their phrases and kick on their stressed words
    rewind: '7:@phone',
    tension: [['1:0', 0.5], ['2:0', 0.3], ['4:0', 0.4], ['6:0', 0.6], ['7:@phone', 1, 'inQuad'], ['8:0', 0.5], ['9:0', 0.3], ['@end', 0.55]],
    sound: { cues: [{ at: '7:@phone.end+0.2', synth: { type: 'sub', f: 48, dur: 0.9 }, gain: 0.8 }, { at: '7:@phone.end+0.2', fx: 'whoosh' }] },
    mix: { lanes: { music: [['1:0', -3.6], ['2:0.06', -6, 'ioSine'], ['4:2.56', -4.7, 'ioSine'], ['6:3.32', -2, 'ioSine'], ['7:4.13', 2, 'ioSine'], ['7:4.63', -2.5, 'ioSine'], ['8:0.25', -3.6, 'ioSine'], ['8:7.25', -5.9, 'ioSine'], ['10:5.53', -3, 'ioSine']] } },
    scenes: [
      // 1. hook
      { bg: 'night', title: { text: 'No *electricity* inside', at: 0 }, transition: { intro: false },
        say: 'Your phone battery holds no electricity at all. Not a single spark is stored inside it.',
        camera: { move: 'push-in', amount: 0.1, ease: 'outCubic' },
        blocks: [{ type: 'figure', object: 'battery', params: { charge: 1 }, label: 'a full battery', slot: 'top', at: 0 }, { type: 'counter', from: 1000, to: 0, dur: 1.4, unit: 'sparks inside', slot: 'bottom', land: '@spark' }] },
      // 2. curiosity
      { bg: 'cool', title: 'A tank or a *spring?*', transition: { type: 'wipe' },
        say: 'Most of us picture a tiny tank of electricity. But a battery is really a spring, wound up with chemistry and waiting to snap back.',
        camera: { move: 'drift', dir: 'right' },
        block: { type: 'comparison', left: { object: 'bolt', label: 'a tank of sparks', note: 'what we picture' }, right: { object: 'atom', label: 'a chemical spring', note: 'what it is', land: '@spring' }, vs: 'or', highlight: 'right', highlightAt: '@chemistry', box: { x: 120, y: 680, w: 840, h: 650 } } },
      // 3. setup
      { bg: 'night', title: 'Two sides and a *sea*', transition: { type: 'fold', dir: 'left' },
        say: 'Inside sit two layers, graphite and a metal oxide, with a salty liquid between them. The graphite is the same stuff as pencil lead.',
        camera: 'settle',
        block: { type: 'cutaway', layers: [{ label: 'graphite', note: 'pencil lead', color: 2, land: '@graphite' }, { label: 'salty liquid', note: 'the sea between', color: 4, size: 0.8, land: '@liquid' }, { label: 'metal oxide', note: 'the other side', color: 1, land: '@oxide' }] } },
      // 4. mechanism
      { bg: 'soft', title: 'Charging *packs* it', transition: { type: 'push', dir: 'left' },
        say: 'When you charge it, the charger drags lithium ions out of the oxide, through the liquid, and packs them into the graphite, where they would rather not be.',
        camera: { move: 'orbit', dir: 'left' },
        block: { type: 'liquid', container: 'jar', level: 0.86, fillAt: '@drags', fill: 3, color: 0, bubbles: 16, value: { to: 100, suffix: ' %' }, label: 'ions packed into graphite', note: 'charging' } },
      // 5. proof
      { bg: 'night', title: 'How much it *holds*', transition: { type: 'shape', shape: 'circle', at: [540, 900] },
        say: 'A phone battery holds about fifteen watt hours. That is enough to lift a grown adult eighty metres straight up.',
        camera: 'push-in',
        block: { type: 'counter', to: 15, unit: 'watt hours', label: 'one phone battery', object: 'battery', land: '@hours' } },
      // 6. consequence
      { bg: 'cool', title: 'The ions want *home*', transition: { type: 'stripes', count: 7, angle: -12 },
        say: 'Unplug it, and the ions want to go home, back through the liquid. But their electrons cannot follow them that way.',
        camera: { move: 'rise' },
        block: { type: 'comparison', left: { object: 'atom', label: 'the ions', note: 'go back through', land: '@home' }, right: { object: 'cross', label: 'the electrons', note: 'cannot follow', land: '@"But"' }, vs: '≠', highlight: 'right', highlightAt: '@follow' } },
      // 7. turn — the rewind moment: the scale jump
      { bg: 'vivid', title: 'The *long* way round', transition: { type: 'zoom', amount: 3 },
        say: 'So the electrons take the only other road. They run through your phone.',
        camera: [['@start', { zoom: 1 }], ['@phone-0.25', { zoom: 1.05 }, 'ioSine'], ['@phone+0.25', { zoom: 1.4, look: 'figure' }, 'outQuint']],
        particles: [{ kind: 'sparks', burst: '@phone', origin: [540, 1000], count: 150, layer: 'front' }],
        block: { type: 'figure', object: 'phone', badge: '!', badgeAt: '@phone', at: 0, box: { x: 200, y: 560, w: 680, h: 620 } } },
      // 8. reframe
      { bg: 'night', title: 'That flow is *power*', transition: { type: 'flash' },
        say: 'That flow of electrons is the current that lights your screen. Every message you send is electrons racing back to their ions.',
        camera: 'pull-out',
        block: { type: 'zoom', object: 'phone', target: [0.5, 0.4], detail: { object: 'atom', count: 5, arrange: 'ring', drift: true }, sourceLabel: 'your screen', label: 'electrons racing home', zoomAt: '@electrons' } },
      // 9. payoff
      { bg: 'warm', title: 'From cardboard to *lithium*', transition: { type: 'slide', dir: 'up' },
        say: 'Volta stacked the first battery in eighteen hundred. Lithium cells came in nineteen ninety one. Today, billions ride in our pockets, and every one is that same chemical spring.',
        camera: { move: 'drift', dir: 'left' },
        blocks: [{ type: 'timeline', direction: 'right', slot: 'top', events: [{ when: '1800', label: 'Volta’s pile', land: '@Volta' }, { when: '1991', label: 'lithium cells', land: '@"Lithium"' }, { when: 'today', label: 'billions', land: '@billions' }] }, { type: 'figure', object: 'globe', slot: 'bottom', at: 0.4 }] },
      // 10. closer
      { bg: 'night', title: 'Full of *ions*', transition: { type: 'panels', count: 3, dir: 'left' },
        say: 'So a charged battery is not full of power. It is full of ions, waiting to go home.',
        camera: { move: 'push-in', amount: 0.12 },
        block: { type: 'figure', object: 'battery', params: { charge: 1 }, at: 0.3, label: 'ions waiting to go home', badge: '!', badgeAt: '@home' } },
    ],
  });
})();
