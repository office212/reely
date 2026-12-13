//@title Why Do We Hiccup?
//@bg #1a1030
//@ui #ffd23f
//@style halftone
//@palette candy
//@fonts default
//@voice friendly
//@music genre=funk key=E
//@sfx punchy
//@narration hiccup.narration.json
//@loop on
//@texture static
//@deliver shorts
// Part three, batch 4 test video B: halftone + candy, the friendly voice, a funk score, the punchy effects palette,
// a perfect loop (the last line runs into the first "Hic!"), a tension curve with two peaks, a kinetic poster scene.
// Delivered to YouTube Shorts.
(function () {
  'use strict';
  Reel.video({
    loop: { seam: 'auto' },
    // the breath across the wrap: the whole mix comes up while no one speaks, so the seam does not dip
    mix: { breathe: { add: ['master'] }, lanes: { master: [['1:0', 8], ['1:0.35', 0, 'ioSine'], ['10:6.45', 0], ['10:6.9', 8, 'ioSine']] } },
    scenes: [
      { tension: 0.55, bg: 'vivid', title: { text: '*Hic!*', at: 0 },
        lead: 0.3, say: 'Hic! Your body just did something it learned long before you were even born. So what is a hiccup, really, and why can you not stop it?',
        camera: 'push-in',
        block: { type: 'figure', object: 'person', at: 0, label: 'one hiccup', badge: 'HIC!', badgeAt: '@hic' } },
      { tension: 0.3, bg: 'cool', title: 'Meet the *diaphragm*', transition: { type: 'push', dir: 'left' },
        say: 'Under your lungs sits a dome of muscle called the diaphragm. Every time it pulls down, you breathe in.',
        camera: { move: 'drift', dir: 'right' },
        block: { type: 'cutaway', layers: [{ label: 'lungs', note: 'fill with air' }, { label: 'diaphragm', note: 'a dome of muscle', at: '@dome', size: 0.8 }, { label: 'stomach', at: '@pulls' }] } },
      { tension: 0.5, bg: 'warm', title: 'A sudden *twitch*', transition: { type: 'stripes', count: 7, angle: -12 },
        say: 'A hiccup starts when a nerve gets poked, and the diaphragm twitches all at once, yanking air into your throat.',
        block: { type: 'flow', steps: [{ label: 'a nerve is poked', at: '@nerve' }, { label: 'the diaphragm twitches', at: '@twitches' }, { label: 'air rushes in', at: '@yanking' }] } },
      { tension: 0.95, bg: 'vivid', title: 'The door *slams*', transition: { type: 'zoom', amount: 3 },
        say: 'Then your vocal cords *slam* shut on that rush of air, and that tiny crash is the sound you hear.',
        camera: { move: 'static', shake: [['@slam', 0.7, 0.45]] },
        particles: [{ kind: 'confetti', burst: '@slam', origin: [540, 1100], count: 120, layer: 'front' }],
        kinetic: { style: 'slam', emphasis: ['@slam', '@crash'] } },
      { tension: 0.65, bg: 'night', title: 'Faster than a *blink*', transition: { type: 'flash' },
        say: 'The whole thing takes about a third of a second, much faster than you could ever blink on purpose.',
        camera: 'settle',
        block: { type: 'counter', to: 0.35, decimals: 2, suffix: ' s', unit: 'per hiccup', label: 'a blink takes 0.4', object: 'eye', land: '@third+0.4' } },
      { tension: 0.4, bg: 'day', title: 'What *pokes* the nerve', transition: { type: 'curl', from: 'bottom-right' },
        say: 'What sets it off? Eating too fast, a fizzy drink, a big laugh, or a sudden shock of cold, all things that tug on that nerve.',
        block: { type: 'graph', data: [{ label: 'fast food', value: 4 }, { label: 'fizz', value: 3, at: '@fizzy' }, { label: 'laughs', value: 2, at: '@laugh' }, { label: 'cold', value: 1, at: '@cold' }], unit: '', highlight: 0, axis: 'how often it starts one' } },
      { tension: 0.6, bg: 'cool', title: 'A leftover from *fish*', transition: { type: 'panels', count: 3, dir: 'left' },
        say: 'Scientists think hiccups are a leftover from our fishy ancestors, who gulped water over their gills and snapped them shut.',
        camera: { move: 'orbit', dir: 'left' },
        block: { type: 'comparison', left: { object: 'fish', label: 'tadpole gulp', note: 'water over gills' }, right: { object: 'person', label: 'your hiccup', note: 'air, then snap', at: '@ancestors' }, vs: '→', highlight: 'right' } },
      { tension: 0.85, bg: 'warm', title: 'Sixty eight *years*', transition: { type: 'shape', shape: 'star', at: [540, 900] },
        say: 'Most bouts stop within minutes. But one man in Iowa hiccupped for sixty eight years, about four hundred million times.',
        camera: 'push-in',
        blocks: [
          { type: 'counter', to: 68, unit: 'years of hiccups', label: 'the world record', object: 'star', land: '@sixty+0.6' },
          { type: 'particles', kind: 'stars', burst: '@sixty', count: 28, at: 0 },
        ] },
      { tension: 0.35, bg: 'soft', title: 'Do the cures *work?*', transition: { type: 'slide', dir: 'up' },
        say: 'Holding your breath or sipping cold water may calm the nerve. Mostly though, the hiccups just stop on their own.',
        camera: { move: 'drift', dir: 'left' },
        block: { type: 'timeline', events: [{ when: '0 s', label: 'hold your breath' }, { when: '10 s', label: 'sip cold water', at: '@sipping' }, { when: 'minutes', label: 'gone on its own', at: '@own' }] } },
      { tension: 0.5, bg: 'night', title: 'Until the *next* one', transition: { type: 'liquid', dir: 'up', color: 2 },
        say: 'So the next time it happens, remember the fish in you. It is still in there, waiting, and then, out of nowhere.',
        camera: 'pull-out',
        block: { type: 'figure', object: 'fish', at: 0, label: 'the fish in you', badge: '…', badgeAt: '@waiting' } },
    ],
  });
})();
