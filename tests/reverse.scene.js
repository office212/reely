//@title Reverse Round Trip
//@bg #10131f
//@ui #ffffff
//@style flat
//@palette ocean
//@fonts default
//@music mood=calm key=D tempo=96 arp=off sub=on
//@narration reverse.narration.json
//
// expect: ok
//
// The round trip of `reely reverse` (tests/browser/reverse.py): `record.py --proxy` embeds this file and its narration
// manifest in the mp4 — “quotes”, an em dash and a tab	stay as they are — and `reely reverse` writes both back byte
// for byte. Narrated with --estimate: timings only, no audio. Scene 2 is cut into hard, so the same file re-encoded
// (without the tag) is measured with a cut on exactly that frame.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'cool', title: 'Play it *back*', say: 'Every video carries its own script.', block: { type: 'figure', object: 'phone', label: 'the file', at: '@video' } },
      { bg: 'warm', transition: { type: 'cut' }, title: 'And *again*', say: 'Reverse it, and the scene file returns.', block: { type: 'figure', object: 'check', label: 'byte for byte', at: '@returns-0.3' } },
    ],
  });
})();
