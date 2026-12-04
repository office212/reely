//@title Multiplane Papercut
//@bg #0f2a33
//@ui #ffffff
//@style papercut
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@durations 6, 3
//@texture static
//
// expect: ok
//
// tests/multiplane.scene.js's forest in paper (//@style papercut): a paper style keeps its look — its planes are not
// blurred, each casts a cut-out shadow that grows with its distance from the focus (style.planes.blur 'shadow', the
// default for papercut and origami). The rack focus is written as the camera's keys this time: the camera pushes in
// with keyframes, and each key's `focus` racks the lens from the leaves to the cabin. Haze still tints the far planes.
(function () {
  'use strict';
  const trees = (xs, y, size, flip) => xs.map((x, n) => ({ object: 'tree', at: [x, y + (n % 2) * 26], size: size * (n % 3 === 1 ? 0.86 : 1), flip: flip ? n % 2 === 0 : false }));
  Reel.video({
    scenes: [
      {
        bg: 'cool',
        title: 'A cabin in the *woods*',
        camera: [[0, { zoom: 1, focus: 'leaves' }], [2.0, { zoom: 1.03, focus: 'leaves' }], [3.6, { zoom: 1.06, focus: 'figure' }, 'ioCubic'], ['@end', { zoom: 1.08 }]],
        lens: {
          aperture: 0.6,
          haze: { color: '#bfd8e4', amount: 0.5 },
          vignette: 0.3,
        },
        planes: [
          { id: 'hills', depth: 0.12, objects: [{ object: 'mountain', at: [250, 980], size: 760 }, { object: 'mountain', at: [820, 1010], size: 900 }] },
          { id: 'treeline', depth: 0.35, objects: trees([90, 250, 410, 670, 830, 990], 1150, 330, true) },
          { id: 'mid', depth: 0.65, objects: trees([60, 300, 800, 1030], 1240, 470) },
          { id: 'trunks', depth: 1.7, objects: [{ object: 'tree', at: [40, 1240], size: 980 }, { object: 'tree', at: [1070, 1300], size: 1040 }] },
          {
            id: 'leaves',
            depth: 2.6,
            draw(ctx, S) {
              // leaves at the lens and a swarm of fireflies: small bright points, the highlights a lens opens into bokeh
              const rng = S.rng('flies');
              for (let n = 0; n < 7; n++) S.obj(ctx, 'leaf', [40, 170, 1010, 920, 80, 990, 560][n], [1580, 1700, 1560, 1760, 420, 380, 1840][n], 230, { rot: n * 0.9 });
              for (let n = 0; n < 16; n++) {
                const x = 60 + rng() * 960,
                  y = 560 + rng() * 1100,
                  r = 6 + rng() * 6,
                  tw = 0.6 + 0.4 * Math.sin(S.t * 2.1 + n);
                ctx.globalAlpha = tw;
                ctx.fillStyle = '#fffbe0';
                ctx.beginPath();
                ctx.arc(x + Math.sin(S.t * 0.7 + n) * 14, y, r, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.globalAlpha = 1;
            },
          },
        ],
        block: { type: 'figure', object: 'house', label: 'a cabin', size: 380, at: 0 },
      },
      {
        bg: 'warm',
        title: 'Only the *lens*',
        lens: { focus: 'figure', aperture: 0.8 },
        block: { type: 'figure', object: 'sun', label: 'sharp in front', at: 0 },
      },
    ],
  });
})();
