//@title Sound, designed
//@bg #101a2e
//@ui #ffd166
//@style flat
//@palette arctic
//@fonts default
//@music mood=playful key=D tempo=104 arp=on sub=on
//@sfx punchy
//@narration sfx.narration.json
//@texture static
//
// expect: ok
//
// The designed effects library (modules/sfx.js) scoring a video by itself: `//@sfx punchy` places a sound of Reel.sfx on
// every cut (by its type: a fold folds paper, a liquid wipe splashes, a zoom rushes past, panels snap, a curl flips a
// page), on the titles, on each block's entrance, on a counter's count-up (ticks that accelerate, then a chime in the
// score's key), on a liquid's pour, drop and fizz, on a confetti burst, on a kinetic scene's slammed word and on a flow's
// timed steps. tests/unit/sfx.test.js checks what is placed; tests/browser/sfx.py bounces it to stems and measures.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: 'Sound, *designed*', say: 'Every cut, every number and every word now has a sound of its own.',
        block: { type: 'figure', object: 'bulb', label: 'made, not sampled', land: '@number' } },
      { bg: 'cool', title: 'Count it *up*', say: 'Seventy two sounds, all of them made from numbers.', transition: { type: 'fold', dir: 'left' },
        block: { type: 'counter', to: 72, dur: 1.4, unit: 'sounds', label: 'in the library', at: '@Seventy' } },
      { bg: 'day', title: 'Pour a *glass*', say: 'Pour a glass, and it pours. A drop lands, and it drips.', transition: { type: 'liquid', dir: 'up' },
        block: { type: 'liquid', container: 'glass', level: 0.7, fillAt: '@Pour', fill: 1.5, pour: true, bubbles: 14, drops: ['@"drop"'], label: 'water' } },
      { bg: 'vivid', title: 'In the *key*', say: 'A burst of confetti gets a sparkle in the key of the music.', transition: { type: 'zoom' },
        blocks: [{ type: 'figure', object: 'star', label: 'in D', at: '@sparkle' }, { type: 'particles', kind: 'confetti', burst: '@confetti', origin: [540, 1150] }] },
      { bg: 'warm', title: '', say: 'And a big word *slams*, right on time.', transition: { type: 'panels', count: 3 }, kinetic: 'slam' },
      { bg: 'soft', title: 'Step by *step*', say: 'First a tick, then a tick, and then it lands.', transition: { type: 'curl' },
        block: { type: 'flow', enter: 'none', steps: [{ label: 'a tick', at: '@First' }, { label: 'a tick', at: '@then' }, { label: 'it lands', at: '@lands' }] } },
    ],
  });
})();
