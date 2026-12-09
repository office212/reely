//@title Phrase captions
//@bg #1f2340
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=calm key=D tempo=90 arp=off sub=on
//@narration captions_phrase.narration.json
//
// expect: ok
// Phrase captions (captionStyle: 'phrase', engine.js drawBigCaption): two or three words at a time, never across a
// comma, a sentence end or a pause; the word being said in the highlight and a little larger; a *starred* word
// underlined as it is said; each colour 4.5 : 1 or better on the outline. tests/browser/captions.py reads the groups.
(function () {
  'use strict';
  Reel.video({
    captionStyle: 'phrase',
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
