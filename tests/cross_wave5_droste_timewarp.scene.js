//@title Phone Time
//@bg #10131f
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=playful key=C tempo=120 arp=on sub=on lock=off
//@durations 3.5, 4
//@texture static
//
// expect: ok
//
// Wave 5's halves on an ordinary two-scene video (not a loop), as a producer would mix them on day one:
//   scene 1  a phone that shows the scene it is in, three levels down, each level 0.3 s behind the one around it (lag),
//            with the character pointing at it — and the time map slows the WORLD to 0.4× from 2 s to 3 s: every level
//            slows together (a lagged level is the world at its own earlier WORLD time), then catches up by the cut
//   scene 2  a phone that flies one level into itself (zoom 1), and on "rewind" (2.2 s) a tape rewind runs the picture
//            1.5 s back in 0.5 s under the VHS streak — the droste rewinds with the world — and replays to the end
// tests/browser/cross_wave5_droste_timewarp.py: above nothing but the picture, each warped frame at clock c is the plain
// video's frame at world(c), droste levels included; the rewind's frames carry the streak.
(function () {
  'use strict';
  Reel.video({
    time: [
      ['1:2', '1:2'],
      ['1:3', '1:2.4'],
      ['2:0', '2:0', 'inQuad'],
    ],
    scenes: [
      {
        bg: 'day',
        title: { text: 'A phone *in a phone*', at: 0 },
        transition: { intro: false },
        actor: { pose: [[0, 'idle'], [1.2, 'point']], x: 200, y: 1390, scale: 0.55, enter: 0 },
        droste: { frame: 'figure', depth: 3, lag: 0.3 },
        block: { type: 'figure', object: 'phone', label: 'each one later', at: 0 },
      },
      {
        bg: 'cool',
        title: { text: 'Now *rewind*', at: 0 },
        droste: { frame: 'figure', depth: 3, zoom: 1 },
        rewind: { at: 2.2, back: 1.5, dur: 0.5 },
        block: { type: 'figure', object: 'phone', label: 'and again', at: 0 },
      },
    ],
  });
})();
