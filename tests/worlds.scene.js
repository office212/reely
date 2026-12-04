//@title Three Worlds
//@bg #f1e9dc
//@ui #2a2340
//@style flat
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@durations 3, 3.5, 4.5
//
// expect: ok
//
// Living styles (modules/worlds.js): one video, three visual universes.
//   scene 1  flat (the video's own //@style)
//   1 → 2    the cut into scene 2 IS the world change: flat → pixel, through pixel's own mask (pixelate: the flat
//            picture resolves into blocks, the blocks turn into pixel's, and shrink until pixel is sharp)
//   scene 3  starts in pixel; at 1.0 s, under the running scene, the world blooms into watercolor (ink soaking through)
//            for 1.6 s — the same blocks, title and actor painted in both worlds, composited through the mask
// The actor is each world's own character; the captions, the texture and the title's fonts follow the world on screen.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'A *flat* world', block: { type: 'figure', object: 'sun', label: 'clean shapes', at: 0.3 } },
      {
        bg: 'night',
        title: 'Into *pixels*',
        block: { type: 'counter', to: 8, suffix: '-bit', label: 'colour depth', object: 'star', at: 0.4, dur: 1.2 },
      },
      {
        bg: 'warm',
        title: 'Then *paint*',
        actor: { pose: [[0, 'idle'], [2.2, 'wave']], x: 230, y: 1390, scale: 0.6, enter: 0 },
        block: { type: 'figure', object: 'drop', label: 'wet edges', at: 0 },
      },
    ],
    worlds: [
      { from: '2:0', style: 'pixel' },
      { from: '3:1.0', style: 'watercolor', via: { type: 'bloom', duration: 1.6 } },
    ],
  });
})();
