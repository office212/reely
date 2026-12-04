//@title From Pixels to Paint
//@bg #f1e9dc
//@ui #2a2340
//@style flat
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration cross_wave3.narration.json
//
// expect: ok
//
// Wave 3 across its two halves (modules/worlds.js · record.py --proxy, reely judge, reely perfect), on a narrated video a
// producer would make on day one. Three worlds: flat (the video's own //@style), pixel, watercolor.
//   1 → 2   the cut into scene 2 is the world change flat → pixel, and the scene's own MORPH is that cut: the flat sun
//           turns into the pixel globe (the world's default mask does not replace a transition the scene writes)
//   scene 3 starts in pixel and BLOOMS into watercolor under the running scene on "blocks" — the same block, title and
//           actor painted in both worlds through the mask
//   scene 4 watercolor; the camera opens on a pull back and pushes in, an over track (a star) rides across the cuts and
//           the worlds, the video follows tension points of its own, and mix lanes dip the music under the bloom
// It must build, `reely check` clean, render as a proxy, clear `reely judge`'s bar, and `reely perfect --dry-run` must
// propose no edit (tests/browser/cross_wave3.py).
(function () {
  'use strict';
  Reel.video({
    // the tension follows the story (drawn against `reely tension`'s measured curve): the opening builds, the morph lifts
    // it, scene 2 settles, the bloom is the peak, the count a last lift, then it lets go
    tension: [['1:0', 0.1], ['1:2.5', 0.5], ['1:3.9', 0.3], ['2:0.9', 0.75], ['2:3.7', 0.25], ['3:0.6', 0.6], ['3:@blocks', 0.7], ['3:3.8', 0.4], ['4:1.9', 0.5], ['@end', 0.25]],
    // the mix breathes with the story: the music dips under the bloom and lifts into the count
    mix: { lanes: { music: [['1:0', -6], ['2:0', -2], ['3:@blocks', -10, 'ioSine'], ['4:0', 0], ['4:@three', 3], ['@end', -6]] } },
    scenes: [
      { bg: 'day', title: { text: 'A *flat* sun', at: 0 }, transition: { intro: false }, say: 'Our sun starts as clean flat shapes.',
        camera: [[0, { zoom: 1.3 }], [1.5, { zoom: 1 }, 'outCubic'], ['@end', { zoom: 1.04 }]],
        block: { type: 'figure', object: 'sun', label: 'clean shapes', at: 0.05 } },
      { bg: 'night', title: 'Into *pixels*', say: 'Then the sun becomes a tiny pixel planet.',
        transition: { type: 'morph', from: 'sun', to: 'globe', duration: 1.1 }, camera: 'push-in',
        block: { type: 'figure', object: 'globe', label: 'eight bits', at: 0, badge: '8', badgeAt: '@pixel' } },
      { bg: 'warm', title: 'Then *paint*', say: 'Now watch the blocks soak into wet paint.',
        camera: { move: 'push-in', amount: 0.14 },
        actor: { pose: [[0, 'idle'], ['@paint', 'wow']], x: 230, y: 1390, scale: 0.6, enter: 0 },
        block: { type: 'figure', object: 'drop', label: 'wet edges', land: '@blocks' } },
      { bg: 'soft', title: 'A *painted* world', say: 'One video, three worlds, one story.',
        camera: 'push-in',
        block: { type: 'counter', to: 3, label: 'worlds', object: 'star', land: '@three' } },
    ],
    worlds: [
      { from: '2:0', to: '3:@blocks', style: 'pixel' },
      { from: '3:@blocks', style: 'watercolor', via: { type: 'bloom', duration: 1.4 } },
    ],
    tracks: [
      { id: 'spark', object: 'star', size: 80, layer: 'over', from: '1:@start', enter: 'none',
        path: [[860, 640], [800, 560], [880, 500], [820, 620]], along: [['1:@start', 0], ['@end', 1, 'linear']] },
    ],
  });
})();
