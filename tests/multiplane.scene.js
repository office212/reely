//@title Multiplane
//@bg #0f2a33
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@durations 6, 3
//@texture static
//
// expect: ok
//
// The multiplane camera (modules/multiplane.js): a forest of five planes around the scene's own content (plane 1, the
// cabin) — far hills (0.12), a row of far trees (0.35), mid trees (0.65), trunks close by (1.7) and leaves and
// fireflies right at the lens (2.6). The camera pushes in: each plane travels and zooms by its depth. The lens racks its
// focus from the fireflies to the cabin: the near plane goes soft (its fireflies open into bokeh discs) while the cabin
// comes sharp; the haze tints the far planes toward the sky. The labels stay sharp at every focus. Scene 2 has a lens
// and no planes: the background blurs behind a sharp figure. tests/browser/multiplane.py measures it;
// tests/multiplane_papercut.scene.js is the same forest in paper.
(function () {
  'use strict';
  const trees = (xs, y, size, flip) => xs.map((x, n) => ({ object: 'tree', at: [x, y + (n % 2) * 26], size: size * (n % 3 === 1 ? 0.86 : 1), flip: flip ? n % 2 === 0 : false }));
  Reel.video({
    scenes: [
      {
        bg: 'cool',
        title: 'A cabin in the *woods*',
        camera: 'push-in',
        lens: {
          focus: [[0, 'leaves'], [2.0, 'leaves'], [3.6, 'figure', 'ioCubic']],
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
