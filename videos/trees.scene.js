//@title How do trees drink water from the ground?
//@bg #10131f
//@ui #ffffff
//@style glossy
//@palette ocean
//@deliver shorts
//@sfx organic
//@music mood=upbeat key=G tempo=104 arp=on sub=on
//@fonts default
//@narration trees.narration.json
//
// Scaffolded by `reely concepts` — concept 3 (transformation: one thing becomes another), score 71.
// thesis   “How do trees drink water from the ground?” — <A> turns into <B> in front of you, and that turn is the answer.
// rewind   the morph on the turn — <A> becomes <B> inside one cut, nobody can say when — at 7:@<the word of the change>
//          transition: { type: 'morph', from: '<object A>', to: '<object B>' } into scene 7
// Fill every <…>, write each scene's `say`, replace //@durations with //@narration <name>.narration.json and run
// `reely narrate`, then `reely direct` (.claude/commands/direct.md).
(function () {
  'use strict';
  Reel.video({
    rewind: '7:@rope',
    tension: 'rise-break-release',
    sound: { beds: [{ id: 'lift', synth: { type: 'swell', dur: 6 }, gain: 0.4, from: '6:0', to: '7:0.5' }], cues: [{ at: '7:0.4', fx: 'glassPing' }] },
    scenes: [
      // 1. hook
      { bg: 'day', title: { text: 'A tree with *no pump*', at: 0 }, transition: { intro: false },
        say: 'A redwood lifts water a hundred metres up into the sky, and it has no pump at all.',
        camera: { move: 'push-in', amount: 0.14, ease: 'outCubic' },
        particles: [{ kind: 'leaves', layer: 'back', count: 14 }],
        block: { type: 'figure', object: 'tree', size: 480, label: 'a hundred metres tall', badge: '?', badgeAt: '@pump', at: 0 } },
      // 2. curiosity
      { bg: 'cool', title: 'A daily *drink*', transition: { type: 'liquid', dir: 'up' },
        say: 'On a hot summer day a big oak drinks up to four hundred litres from the soil. So where does all of that water go?',
        camera: 'settle',
        block: { type: 'counter', to: 400, suffix: ' L', unit: 'of water a day', label: 'one big oak tree', object: 'drop', land: '@hundred+0.4' } },
      // 3. setup
      { bg: 'warm', title: 'It starts in the *roots*', transition: { type: 'push', dir: 'up' },
        say: 'It starts underground. Millions of tiny root hairs, each thinner than a thread, soak water out of the wet soil.',
        camera: 'push-in',
        block: { type: 'zoom', object: 'seed', target: [0.5, 0.85], detail: { object: 'drop', count: 7, arrange: 'scatter', drift: true }, sourceLabel: 'a root', label: 'root hairs drink', zoomAt: '@hairs' } },
      // 4. mechanism
      { bg: 'soft', title: 'Straws inside the *trunk*', transition: { type: 'curl', from: 'bottom-right' },
        say: 'From there the water climbs through the xylem, bundles of hollow dead cells that run like thin straws, all the way from the roots to every leaf.',
        camera: { move: 'drift', dir: 'left' },
        block: { type: 'cutaway', shape: 'rings', layers: [{ label: 'bark', note: 'armour' }, { label: 'xylem', note: 'water straws', at: '@xylem', size: 1.6, color: 4 }, { label: 'heartwood', note: 'old and dry', land: '@dead' }] } },
      // 5. proof
      { bg: 'cool', title: 'Push or *pull?*', transition: { type: 'shape', shape: 'circle', at: [540, 900] },
        say: 'But nothing pushes from below. Cut a flower and stand it in water, and it keeps drinking with no roots.',
        camera: { move: 'orbit', dir: 'right' },
        block: { type: 'comparison', left: { object: 'seed', label: 'roots push', note: 'far too weak' }, right: { object: 'leaf', label: 'leaves pull', note: 'the real engine', land: '@flower' }, vs: 'or', highlight: 'right' } },
      // 6. consequence
      { bg: 'day', title: 'The sun does the *work*', transition: { type: 'stripes', count: 7, angle: -12 },
        say: 'The pull starts up in the leaves. Sunlight warms them, and water escapes as vapour through thousands of tiny pores.',
        camera: 'push-in',
        particles: [{ kind: 'steam', layer: 'back', origin: [540, 760], count: 14, from: '@vapour' }],
        block: { type: 'flow', steps: [{ label: 'sun warms', object: 'sun' }, { label: 'leaf sweats', object: 'leaf', land: '@warms' }, { label: 'vapour flies', object: 'cloud', land: '@water' }] } },
      // 7. turn — the rewind moment
      { bg: 'vivid', title: 'One long *rope*', transition: { type: 'morph', from: 'leaf', to: 'drop' },
        say: 'And water clings to water. The whole column is *one rope*.',
        camera: { move: 'static', shake: [['@rope', 0.6, 0.5]] },
        particles: [{ kind: 'bubbles', burst: '@rope', origin: [540, 900], count: 40, layer: 'front' }],
        blocks: [{ type: 'figure', object: 'drop', slot: 'top', at: 0 }, { type: 'kinetic', style: 'slam', box: { x: 150, y: 950, w: 780, h: 380 }, emphasis: ['@rope'] }] },
      // 8. reframe
      { bg: 'night', title: 'Beating every *pump*', transition: { type: 'zoom', amount: 3 },
        say: 'Even the best suction pump can only lift water about ten metres. A redwood quietly pulls it up more than a hundred, every single day.',
        camera: 'pull-out',
        block: { type: 'graph', data: [{ label: 'pump', value: 10 }, { label: 'oak', value: 40, at: '@redwood-0.6' }, { label: 'redwood', value: 115, at: '@redwood' }], unit: ' m', highlight: 2, axis: 'how high water can rise' } },
      // 9. payoff
      { bg: 'warm', title: 'The sun is *drinking*', transition: { type: 'slide', dir: 'up' },
        say: 'So the tree is not really drinking at all. The sun is. At noon the pull is strongest, and at night, with the pores shut, it rests.',
        camera: { move: 'drift', dir: 'right' },
        block: { type: 'timeline', events: [{ when: 'dawn', label: 'pores open', object: 'leaf' }, { when: 'noon', label: 'the strongest pull', object: 'sun', land: '@noon' }, { when: 'night', label: 'pores shut, it rests', object: 'moon', land: '@pull' }] } },
      // 10. closer
      { bg: 'day', title: 'Fountains of *sunlight*', transition: { type: 'panels', count: 3, dir: 'left' },
        tail: 0.8, say: 'So every forest on the globe is a giant fountain, and sunlight is its pump.',
        camera: 'push-in',
        block: { type: 'figure', object: 'globe', at: 0.4, label: 'forests lift rivers into the sky', badge: '!', badgeAt: '@sunlight' } },
    ],
  });
})();
