//@title Captions
//@bg #1f2340
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=calm key=D tempo=90 arp=off sub=on
//@narration captions.narration.json
//
// expect: ok
// The caption chip (engine.js drawCaptions): every word on screen — said, being said, not yet said — reads at 4.5 : 1
// or better against the chip, in every style (the unsaid words are dimmed toward the chip's colour, never by alpha; the
// highlight pill is opaque from its first frame), and the chip is gone 0.26 s after its phrase. A bright scene, a dark
// one and a vivid one behind it. tests/browser/captions.py measures the pixels in every 2D style;
// tests/captions_phrase.scene.js is the same say as phrase captions.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: { text: 'Why *bubbles* rise', at: 0 }, say: 'A bubble is lighter than the water around it, so the water pushes it up.',
        block: { type: 'figure', object: 'drop', label: 'one bubble', at: 0 } },
      { bg: 'night', title: 'Small ones are *slow*', say: 'Small bubbles climb slowly. Big ones race to the top!',
        block: { type: 'comparison', left: { object: 'drop', label: 'small', note: 'slow' }, right: { object: 'cloud', label: 'big', note: 'fast' }, at: 0 } },
      { bg: 'vivid', title: 'And then they *pop*', say: 'At the surface the thin skin breaks, and the gas is *free*.',
        block: { type: 'counter', to: 250, suffix: ' ms', label: 'to pop', at: 0 } },
    ],
  });
})();
