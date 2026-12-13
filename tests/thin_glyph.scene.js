//@title Thin glyphs on a plate
//@bg #10131f
//@ui #ffffff
//@style lineart
//@palette luxe
//@fonts default
//@music mood=wonder key=Eb tempo=96 arp=on sub=on
//@durations 4, 4
//
// expect: ok
//
// A plated label whose glyph is thin — a badge's "!", a flow's "1" — inks under 3 % of its box, so the layout QA's
// lightest-tenth measure read the plate against itself (2.0 : 1 for a white "!" on a navy chip, found in the batch-5
// test video moon). sheet.py now reads a plated label's known ink against its plate as well: this file checks clean.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: { text: 'A *badge*', at: 0 }, block: { type: 'figure', object: 'bulb', label: 'a lamp and a ball', note: 'your own Moon', badge: '!', badgeAt: 0.6, at: 0 } },
      { bg: 'soft', title: { text: 'Numbered *steps*', at: 0 }, block: { type: 'flow', direction: 'right', at: 0, steps: [{ label: 'sunlight', object: 'sun' }, { label: 'lit half', object: 'moon' }, { label: 'your eye', object: 'eye' }] } },
    ],
  });
})();
