//@title Framed Worlds
//@bg #1b1712
//@ui #f3e9d2
//@style retro
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 2.8, 2.6, 3.2, 3
//
// expect: ok
//
// Living styles with framed sheets (modules/worlds.js): woodcut and blueprint keep a border on the lens.
//   1 → 2    the cut into scene 2 is the change retro → woodcut, through paper-tear: the retro sheet is torn away
//            and the woodcut print, margin and ruled edge included, is underneath
//   scene 3  at 1.2 s, under the running scene, woodcut scans back into retro (its `out`: a CRT line sweeps the frame)
//   3 → 4    the cut into scene 4 is a push into blueprint worn in the arctic palette (a world's own palette: the
//            blueprint style is loaded a second time, made with it): both pictures travel, the border stays on the lens
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'warm', title: 'Print *it*', block: { type: 'figure', object: 'bulb', label: 'an idea', at: 0.3 } },
      { bg: 'day', title: 'Cut in *wood*', block: { type: 'figure', object: 'tree', label: 'the block', at: 0.2 } },
      { bg: 'cool', title: 'Back on *air*', block: { type: 'comparison', left: { object: 'sun', label: 'day' }, right: { object: 'moon', label: 'night' }, at: 0 } },
      { bg: 'night', title: 'Draw the *plan*', block: { type: 'flow', steps: [{ label: 'measure' }, { label: 'draw' }, { label: 'build' }], at: 0.2 } },
    ],
    worlds: [
      { from: '2:0', to: '3:1.2', style: 'woodcut', via: 'paper-tear', out: { type: 'scan', duration: 1 } },
      { from: '4:0', style: 'blueprint', palette: 'arctic', via: { type: 'push', dir: 'up', duration: 0.8 } },
    ],
  });
})();
