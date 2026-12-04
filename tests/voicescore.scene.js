//@title Why Does Ice Float?
//@bg #0d1b2a
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration voicescore.narration.json
//
// expect: ok
//
// Voicescore (modules/voicescore.js): the score listens to the narrator, and the narration grooves to the grid.
// `follow: true` — the pad thins and the arpeggio steps out under every phrase, a pickup fills each breath, and a
// sentence that rises (the questions in scenes 1 and 3) resolves to a suspended chord, one that falls comes home.
// `groove: 'half'` — `reely narrate tests/voicescore.scene.js` (espeak-ng) places every phrase so its stressed syllables
// land within 40 ms of a half-beat (nudged in its silence, stretched ±6 %); it prints the share before and after, and
// the manifest keeps both (groove.before / groove.after). The score then plays 96 BPM as written (lock off).
(function () {
  'use strict';
  Reel.video({
    voicescore: { follow: true, groove: 'half' },
    scenes: [
      { bg: 'cool', title: 'Why does ice *float?*', say: 'Ice is just frozen water. So why does it float?', block: { type: 'figure', object: 'ice', label: 'solid water', badge: '?', badgeAt: '@float' } },
      { bg: 'cool', title: 'Water *shrinks* as it cools', say: 'Most things shrink when they get cold. Water does too, until four degrees.', block: { type: 'counter', to: 4, suffix: ' °C', label: 'the turning point', land: '@four' } },
      { bg: 'night', title: 'Then it *grows*', say: 'Below that, the molecules lock into open rings. Can you guess what happens next?', block: { type: 'zoom', object: 'ice', detail: { object: 'hexagon', count: 1 }, label: 'open rings', zoomAt: '@rings' } },
      { bg: 'day', title: 'Lighter than *water*', say: 'The ice takes up more room, so it is lighter, and it floats.', block: { type: 'figure', object: 'snowflake', label: 'nine percent lighter', at: '@lighter-0.3' } },
    ],
  });
})();
