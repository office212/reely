//@title Morph
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3, 3
//
// expect: ok
//
// Morphs (modules/morph.js): over the match motion, the outgoing library object turns into the incoming one — paths
// resampled to equal point counts, matched by start point and winding, interpolated; colours in Lab; the style's brushes.
//   1 → 2  morph sun → globe (the disc becomes the ocean, the land grows in, the rays shrink away)
//   2 → 3  morph globe → snowflake, into the right side of a comparison (the object is found in the block)
//   scene 3 also draws Reel.morph.path between a square and a circle in draw() — the primitive itself
(function () {
  'use strict';
  const square = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => [x * 160, y * 160]),
    circle = Array.from({ length: 48 }, (_, i) => [80 + 80 * Math.cos((i / 48) * 2 * Math.PI), 80 + 80 * Math.sin((i / 48) * 2 * Math.PI)]);
  Reel.video({
    scenes: [
      { bg: 'day', title: 'The *sun*', block: { type: 'figure', object: 'sun', label: 'a star', at: 0 } },
      { bg: 'cool', title: 'The *Earth*', transition: { type: 'morph', from: 'sun', to: 'globe', duration: 1.2 }, block: { type: 'figure', object: 'globe', label: 'a planet', at: 0 } },
      {
        bg: 'soft',
        title: 'Ice *ages*',
        transition: { type: 'morph', from: 'globe', to: 'snowflake', duration: 1 },
        block: { type: 'comparison', left: { object: 'globe', label: 'then' }, right: { object: 'snowflake', label: 'now' }, at: 0 },
        draw(ctx, S) {
          const k = S.seg(0.8, 2.4, 'ioSine'),
            pts = Reel.morph.path(square, circle, k).map(([x, y]) => [460 + x, 1150 + y]);
          S.paint.fill(ctx, pts, { color: S.pal.accent, live: true });
          S.mark('figure', 460, 1150, 160, 160);
        },
      },
    ],
  });
})();
