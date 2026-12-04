//@title The Cabin in the Fog
//@bg #10202a
//@ui #ffd84d
//@style flat
//@texture static
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration cross_wave6.narration.json
//
// expect: ok
//
// Wave 6 across its two halves (modules/multiplane.js · modules/colorscript.js), the way a producer would use them on
// day one: a colour script in 'auto' over the 'rise-break-release' arc grades the whole video — the forest's planes,
// its haze and its bokeh included, because the grade runs on the drawn frame — while scene 1 is a multiplane forest
// whose lens racks from the leaves at the lens to the cabin on the word "cabin". Scene 3 hands the picture to the
// watercolor world on "light", inside the scene (a blend), and the release ends there. `reely check` is clean
// (contrast measured on the blurred and graded pixels), `reely judge` clears the bar on its proxy and
// `reely colorscript` paints the strip (tests/browser/cross_wave6.py).
(function () {
  'use strict';
  const trees = (xs, y, size) => xs.map((x, n) => ({ object: 'tree', at: [x, y + (n % 2) * 26], size: size * (n % 3 === 1 ? 0.86 : 1), flip: n % 2 === 0 }));
  Reel.video({
    tension: 'rise-break-release',
    colorscript: 'auto',
    worlds: [{ from: '3:@light-0.3', style: 'watercolor' }],
    scenes: [
      {
        bg: 'cool',
        title: { text: 'A cabin in the *fog*', at: 0.25 },
        say: 'Look past the leaves, and there is a cabin in the fog.',
        transition: { intro: false },
        camera: 'push-in',
        lens: {
          focus: [[0, 'leaves'], ['@cabin-0.5', 'leaves'], ['@cabin+0.4', 'figure', 'ioCubic']],
          aperture: 0.6,
          haze: { amount: 0.5 },
          vignette: 0.25,
        },
        planes: [
          { id: 'hills', depth: 0.12, objects: [{ object: 'mountain', at: [150, 1200], size: 560 }, { object: 'mountain', at: [930, 1230], size: 620 }] },
          { id: 'treeline', depth: 0.4, objects: trees([90, 300, 780, 990], 1330, 330) },
          { id: 'trunks', depth: 1.7, objects: [{ object: 'tree', at: [30, 1250], size: 900 }, { object: 'tree', at: [1060, 1300], size: 960 }] },
          {
            id: 'leaves',
            depth: 2.6,
            objects: [
              { object: 'leaf', at: [70, 1640], size: 260 },
              { object: 'leaf', at: [1000, 1600], size: 240, flip: true },
              { object: 'leaf', at: [80, 420], size: 220 },
            ],
          },
        ],
        block: { type: 'figure', object: 'house', label: 'a cabin', size: 380, at: 0.1 },
      },
      {
        bg: 'day',
        title: { text: 'The fog *thins*', at: 0 },
        say: 'As the sun climbs, the fog thins out.',
        camera: 'drift',
        lens: { focus: 'figure', aperture: 0.5, haze: { amount: 0.3 } },
        planes: [{ id: 'clouds', depth: 0.2, objects: [{ object: 'cloud', at: [260, 640], size: 360 }, { object: 'cloud', at: [860, 1260], size: 300 }] }],
        block: { type: 'counter', to: 90, suffix: '%', label: 'of the fog gone', object: 'sun', land: '@climbs' },
      },
      {
        bg: 'vivid',
        title: { text: 'Light like *paint*', at: 0 },
        say: 'At noon the light pours over the valley like paint.',
        block: { type: 'figure', object: 'sun', label: 'noon', size: 420, at: 0 },
      },
      {
        bg: 'night',
        title: { text: 'Then *evening*', at: 0 },
        say: 'Then evening comes, and everything goes quiet.',
        block: { type: 'figure', object: 'moon', label: 'quiet', size: 400, at: 0 },
      },
    ],
  });
})();
