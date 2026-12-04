//@title Match Cut
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3, 3
//
// expect: ok
//
// Match cuts (modules/morph.js): the outgoing scene's marked box travels and scales into the incoming scene's, and both
// pictures ride with it — the cut hides in the movement.
//   1 → 2  match 'figure' → 'figure': a small sun on the left becomes the big moon in the middle (the incoming picture
//          starts scaled down around the sun and grows to its own framing)
//   2 → 3  match the label "the moon" → { block: 1 }: from a label to a comparison block, boxes of other sizes
// tests/browser/transition_match.py measures where the boxes are mid-cut, and that the incoming target is read off the
// incoming scene's first frame.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'A small *sun*', block: { type: 'figure', object: 'sun', label: 'the sun', size: 220, box: { x: 120, y: 760, w: 360, h: 420 }, at: 0 } },
      { bg: 'night', title: 'A big *moon*', transition: { type: 'match', from: 'figure', to: 'figure', duration: 1 }, block: { type: 'figure', object: 'moon', label: 'the moon', at: 0 } },
      {
        bg: 'cool',
        title: 'Side by *side*',
        transition: { type: 'match', from: 'the moon', to: { block: 1 }, duration: 0.9 },
        block: { type: 'comparison', left: { object: 'moon', label: 'moon' }, right: { object: 'sun', label: 'sun' }, at: 0 },
      },
    ],
  });
})();
