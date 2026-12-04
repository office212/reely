//@title Push And Slide
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@narration transition_push.narration.json
//
// expect: ok
//
// The transitions that MOVE the pictures (engine.js TRAVEL): push and slide, with an over track and a camera move.
//   1 → 2  push left: the old picture is pushed off to the left by the new one
//   2 → 3  slide up: the new picture slides up over the old one, which holds still (a soft shadow ahead of its edge)
//   3 → 4  push right, into a scene with a camera push-in
//   dot    an over track on a path through all four scenes: while a moving cut runs it is held out of both pictures and
//          drawn once on top (modules/tracks.js reads Reel.transitions.push.moves), so it does not ride with either picture
//   say    each scene is narrated (estimated timings, pace 'tight'): the last words of a scene are still on screen as the
//          cut starts, and their captions travel with the picture they belong to
// tests/browser/transition_push.py measures the pictures' offsets, the track and the QA inside the cuts.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'One *picture*', say: 'Here is the first picture on the screen.', pace: 'tight', block: { type: 'figure', object: 'cloud', label: 'scene one', slot: 'left', at: 0 } },
      { bg: 'night', title: 'Pushed *off*', say: 'The new picture pushes the old one away.', pace: 'tight', transition: { type: 'push', dir: 'left', duration: 0.8 }, block: { type: 'figure', object: 'moon', label: 'scene two', slot: 'left', at: 0 } },
      { bg: 'cool', title: 'Slid *over*', say: 'This one slides over the last picture.', pace: 'tight', transition: { type: 'slide', dir: 'up', duration: 0.8 }, block: { type: 'figure', object: 'drop', label: 'scene three', slot: 'left', at: 0 } },
      {
        bg: 'warm',
        title: 'Pushed *back*',
        say: 'And this one pushes it back again.',
        pace: 'tight',
        transition: { type: 'push', dir: 'right', duration: 0.8 },
        camera: 'push-in',
        block: { type: 'figure', object: 'leaf', label: 'scene four', slot: 'left', at: 0 },
      },
    ],
    tracks: [
      {
        id: 'dot',
        object: 'sun',
        size: 120,
        layer: 'over',
        enter: 'none',
        path: [[760, 850], [840, 1050], [700, 970], [820, 800], [740, 910]],
        along: [['@start', 0], ['@end', 1, 'linear']],
      },
    ],
  });
})();
