//@title Why Is the Sky Blue? (cost fixture)
//@bg #0d1b2a
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration texture_cost.narration.json
//@deliver whatsapp
//
// expect: ok
//
// Eleven seconds of an ordinary block-built video — a title, word-by-word captions, an actor, a figure, a counter and a
// graph — with a delivery target. It is what the encoding-cost estimate of `reely check` is calibrated on (see
// tools/_cost.py: this fixture recorded in several styles, with record.py's own x264 settings, against the motion the
// estimate measures) and what tests/browser/texture.py runs the estimate on: a short video fits //@deliver whatsapp
// with room to spare, so no budget warning may appear here.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: 'Why is the sky *blue?*',
        say: 'Sunlight hides every colour there is.',
        actor: { pose: [[0, 'idle'], ['@hides', 'think']], x: 220, y: 1390, scale: 0.6, from: 'left' },
        block: { type: 'figure', object: 'sun', label: 'white light', badge: '?', badgeAt: '@hides', at: '@sunlight' },
      },
      {
        bg: 'cool',
        title: 'Blue *scatters* most',
        say: 'Blue scatters ten times more than red.',
        block: { type: 'counter', to: 10, suffix: '×', unit: 'more scattering', label: 'blue against red', object: 'wave', at: '@ten-0.3' },
      },
      {
        bg: 'night',
        title: 'From *everywhere*',
        say: 'So blue fills the whole sky.',
        block: { type: 'graph', data: [{ label: 'red', value: 1 }, { label: 'green', value: 4 }, { label: 'blue', value: 10, at: '@whole' }], unit: '×', highlight: 2, at: '@blue' },
      },
    ],
  });
})();
