//@title Day And Night
//@bg #f3ead8
//@ui #1d1d1d
//@style woodcut
//@fonts default
//@music mood=calm key=A tempo=120 arp=on sub=on
//@durations 4, 4, 4
//@loop on
//@texture static
//@analysis cross_wave2_morph_reactive.audio.json
//
// expect: ok
//
// Wave 2 in a framed style and a loop: the moon of the last scene MORPHS into the sun of scene 1 across the wrap (a match
// or morph into scene 1 needs a loop), scene 2 SLIDES down over scene 1 with an actor waving, and scene 3 MATCH-cuts
// the sun into the moon. Woodcut's border stays on the lens through all three. Tension: points across the video, and
// scene 2 says its own 0.9 (the cut into it is shorter, its entrance quicker). The blocks grow on the onsets of the
// analysed mix (react.block), and the loop's wrap is a cut like any other.
(function () {
  'use strict';
  Reel.video({
    tension: [['@start', 0.3], ['3:@start', 0.6, 'ioSine'], ['@end', 0.3, 'ioSine']],
    react: { block: { scale: 'onset', amount: 0.04 } },
    scenes: [
      { bg: 'day', title: 'The *sun*', transition: { type: 'morph', from: 'moon', to: 'sun', duration: 1.1 },
        block: { type: 'figure', object: 'sun', label: 'day', at: 0 } },
      { bg: 'warm', title: 'Hello *noon*', tension: 0.9, transition: { type: 'slide', dir: 'down', duration: 0.8 },
        actor: { pose: [[0, 'idle'], [1.2, 'wave']], x: 220, y: 1390, scale: 0.6, enter: 0 },
        block: { type: 'figure', object: 'sun', label: 'noon', at: 0 } },
      { bg: 'night', title: 'The *moon*', transition: { type: 'match', from: 'figure', to: 'figure', duration: 1 },
        block: { type: 'figure', object: 'moon', label: 'night', at: 0 } },
    ],
  });
})();
