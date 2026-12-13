//@title Why does the Moon change shape?
//@bg #10131f
//@ui #ffffff
//@style lineart
//@palette luxe
//@deliver shorts
//@sfx cinematic
//@music mood=wonder key=Eb tempo=96 arp=on sub=on
//@fonts default
//@narration moon.narration.json
//
// Scaffolded by `reely concepts` — concept 3 (the-stop: everything speeds up, then stops), score 62.
// thesis   “Why does the Moon change shape every night?” — told as a countdown: everything speeds up until <the moment>, then the world stops.
// rewind   the stop — the picture holds and every sound is cut for 12–20 frames on <the word>, then one sound releases it — at 7:@<the word>
//          mix.mute: [['7:@<word>', '7:@<word>+0.7', 'all']] — the hold itself until `time` exists: a still block and camera 'static'
// Fill every <…>, write each scene's `say`, replace //@durations with //@narration <name>.narration.json and run
// `reely narrate`, then `reely direct` (.claude/commands/direct.md).
(function () {
  'use strict';
  Reel.video({
    rewind: '7:@part',
    tension: [['1:0', 0.4], ['2:0', 0.2], ['4:0', 0.35], ['6:0', 0.6], ['7:@always', 1, 'inQuad'], ['8:0', 0.45], ['9:0', 0.3], ['@end', 0.5]],
    sound: { beds: [{ id: 'tick', synth: { type: 'shepard', partials: 10, direction: 'up', base: 20 }, gain: 0.3, to: '7:0.5' }] },
    mix: { duckDb: 12 },
    scenes: [
      // 1. hook
      { bg: 'night', title: { text: 'The Moon never *changes*', at: 0 }, transition: { intro: false },
        say: 'The Moon looks different every single night. But here is the secret: it never changes shape at all.',
        camera: { move: 'push-in', amount: 0.1, ease: 'outCubic' },
        particles: [{ kind: 'stars', layer: 'back' }],
        block: { type: 'figure', object: 'moon', label: 'same ball, every night', badge: '?', badgeAt: '@shape', at: 0 } },
      // 2. curiosity
      { bg: 'cool', title: 'A month of *shapes*', transition: { type: 'wipe' },
        say: 'Over about a month it grows from a thin sliver to a full circle, then shrinks back to nothing.',
        camera: { move: 'drift', dir: 'right' },
        block: { type: 'timeline', events: [{ when: 'day 1', label: 'sliver', object: 'moonphase', params: { phase: 0.08 } }, { when: 'day 7', label: 'half', object: 'moonphase', params: { phase: 'quarter' }, at: '@grows' }, { when: 'day 15', label: 'full', object: 'moonphase', params: { phase: 'full' }, land: '@full' }, { when: 'day 29', label: 'gone', object: 'moonphase', params: { phase: 'new' }, land: '@circle' }] } },
      // 3. setup
      { bg: 'warm', title: 'A borrowed *glow*', transition: { type: 'fold', dir: 'left' },
        say: 'The Moon makes no light of its own. Like a mirror, it shines only because the Sun lights it up.',
        camera: 'settle',
        block: { type: 'comparison', left: { object: 'sun', label: 'the Sun', note: 'makes light' }, right: { object: 'moon', label: 'the Moon', note: 'reflects it', land: '@mirror' }, vs: '→', highlight: 'left' } },
      // 4. mechanism
      { bg: 'soft', title: 'Always *half* lit', transition: { type: 'push', dir: 'left' },
        say: 'And the Sun always lights exactly one half of the Moon. That bright half faces the Sun, wherever the Moon happens to be.',
        camera: { move: 'orbit', dir: 'left' },
        block: { type: 'figure', object: 'moonphase', params: { phase: 'quarter' }, label: 'one half always lit', note: 'the half that faces the Sun', badge: '½', badgeAt: '@"half"', land: '@"Sun"' } },
      // 5. proof
      { bg: 'night', title: 'Try it at *home*', transition: { type: 'shape', shape: 'circle', at: [540, 900] },
        say: 'Try it tonight. Hold a ball near a lamp and slowly turn around. You will watch the same phases in your own room.',
        camera: 'push-in',
        block: { type: 'figure', object: 'bulb', label: 'a lamp and a ball', note: 'your own Moon', badge: '!', badgeAt: '@phases' } },
      // 6. consequence
      { bg: 'cool', title: 'How much we *see*', transition: { type: 'stripes', count: 7, angle: -12 },
        say: 'As the Moon circles the Earth, we see more or less of its lit half, a little more or less each night.',
        camera: 'push-in',
        block: { type: 'graph', kind: 'line', data: [{ label: 'new', value: 0 }, { label: 'half', value: 50, at: '@more' }, { label: 'full', value: 100, at: '@less' }, { label: 'half', value: 50, land: '@lit' }, { label: 'new', value: 0, land: '@"half"' }], unit: '%', highlight: 2, values: 'ends', axis: 'lit side we see →' } },
      // 7. turn — the rewind moment
      { bg: 'vivid', title: 'Always *full*', transition: { type: 'zoom', amount: 3 },
        say: 'So the Moon is always full. We just see *part* of it.',
        camera: { move: 'static', shake: [['@part', 0.6, 0.5]] },
        particles: [{ kind: 'sparks', burst: '@part', origin: [540, 1100], count: 140, layer: 'front' }],
        kinetic: { style: 'slam', emphasis: ['@full', '@part'] } },
      // 8. reframe
      { bg: 'night', title: 'The *new* Moon', transition: { type: 'flash' },
        say: 'At new moon the lit side faces away from us. It is still up there all day, hiding in the Sun’s glare.',
        camera: 'pull-out',
        block: { type: 'zoom', object: 'globe', target: [0.85, 0.25], detail: { object: 'moon' }, sourceLabel: 'Earth', label: 'lit side away', zoomAt: '@away' } },
      // 9. payoff
      { bg: 'warm', title: 'Where *month* comes from', transition: { type: 'slide', dir: 'up' },
        say: 'One trip around us takes twenty nine and a half days. That is where our word month comes from: the Moon’s time.',
        camera: { move: 'drift', dir: 'left' },
        block: { type: 'counter', to: 29.5, decimals: 1, unit: 'days', label: 'one moon, one month', object: 'moon', land: '@"half"+0.3' } },
      // 10. closer
      { bg: 'night', title: 'Sunlight on a *ball*', transition: { type: 'panels', count: 3, dir: 'left' },
        say: 'So next time you look up at the Moon, remember: you are watching sunlight wrap around a ball.',
        camera: { move: 'push-in', amount: 0.12 },
        particles: [{ kind: 'stars', layer: 'back' }],
        block: { type: 'figure', object: 'sun', at: 0.4, label: 'the light behind every phase', badge: '!', badgeAt: '@ball' } },
    ],
  });
})();
