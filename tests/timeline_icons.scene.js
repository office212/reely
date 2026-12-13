//@title Timeline icons in a short box
//@bg #1b1410
//@ui #ffffff
//@style woodcut
//@palette vintage
//@fonts default
//@music mood=calm key=F tempo=88 arp=on sub=on
//@durations 4
//
// expect: ok
//
// A timeline across a short box (a bottom slot under a figure) with an icon on every event: a 190 px icon pushed its
// `when` 6 px above the box (found in the batch-6 test video tides, scene 5). The icon now shrinks just enough that
// the `when` stays inside; a taller box draws exactly as before.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'cool', title: { text: 'Two tides a *day*', at: 0 },
        blocks: [{ type: 'figure', object: 'globe', slot: 'top', at: 0 },
                 { type: 'timeline', direction: 'right', slot: 'bottom', at: 0, events: [{ when: 'high', label: 'first bulge', object: 'clock', params: { h: 12, m: 0 } }, { when: 'low', label: 'between', object: 'clock', params: { h: 6, m: 12 } }, { when: 'high', label: 'second bulge', object: 'clock', params: { h: 12, m: 25 } }] }] },
    ],
  });
})();
