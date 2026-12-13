//@title Semantic Colours
//@bg #10131f
//@ui #ffffff
//@style origami
//@palette sunset
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3
//
// expect: ok
//
// The library objects whose colour is what they show (objects.js `semantic`): the globe's sea and land, a drop of water,
// a leaf, a tree, a seed, the sun, ice, a snowflake, a flame — all there from the first frame. In every palette they keep
// their hue: the sea blue, the land and the leaf green, the sun yellow (tests/browser/semantic_colors.py draws them in
// every palette and measures it).
(function () {
  'use strict';
  const OBJECTS = ['globe', 'drop', 'leaf', 'tree', 'seed', 'sun', 'ice', 'snowflake', 'flame'];
  Reel.video({
    captions: false,
    scenes: [
      {
        bg: 'day',
        title: { text: 'What *colour* is it?', at: 0 },
        transition: { intro: false },
        decor: false,
        draw(ctx, S) {
          const st = S.stage,
            cw = st.w / 3,
            ch = st.h / 3;
          OBJECTS.forEach((name, i) => {
            const x = st.x + cw * (i % 3) + cw / 2,
              y = st.y + ch * Math.floor(i / 3) + ch * 0.42,
              size = Math.min(cw, ch) * 0.62;
            S.obj(ctx, name, x, y, size, { k: 1 });
            S.mark('figure', x - size / 2, y - size / 2, size, size);
            S.text(ctx, name, x, y + size * 0.5 + 34, { size: 34, maxWidth: cw - 16 });
          });
        },
      },
    ],
  });
})();
