//@title Premium Cuts
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=playful key=D tempo=104 arp=on sub=on
//@narration cuts.narration.json
//
// expect: ok
//
// modules/cuts.js: every premium cut between scenes, in three styles (flat, then papercut, then neon: living styles,
// each change on a cut that is one of the new types), the fold block and a one-line rack focus.
//   1 → 2  fold      (flat)       the picture folds in half like paper; the folded half-sheet lifts and leaves
//   2 → 3  curl      (flat)       a page curl from the bottom-right corner
//   3 → 4  shape     (papercut)   the new scene grows through a star, a band of colour ahead of it
//   4 → 5  liquid    (papercut)   a fluid wipe rising with a meniscus and droplets
//   5 → 6  panels    (papercut)   three panels slide apart
//   6 → 7  zoom      (neon)       zoom-through with motion blur (its labels and captions are carried, the title held)
//   7 → 8  flash     (neon)       a warm light leak blowing out to white
//   8 → 9  stripes   (neon)       venetian stripes from alternating sides
//   9 → 10 shape     (neon)       a blob that wobbles as it grows
// Scene 2 shows the fold block (a gatefold), scene 5 an accordion, scene 9 a folded corner; scenes 3 (flat: a blur) and 4
// (papercut: its planes cast shadows) rack focus from a near plane of leaves onto the figure (`rack: '@next'`, '@sharp'). tests/browser/cuts.py renders frames inside every cut.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'day', title: 'Cuts with *craft*', say: 'Every cut can be a little piece of design.', block: { type: 'figure', object: 'sun', label: 'scene one', at: 0 } },
      {
        bg: 'warm',
        title: 'A paper *fold*',
        say: 'The old picture folds away like a sheet of paper.',
        transition: { type: 'fold', dir: 'left' },
        block: { type: 'fold', style: 'gatefold', object: 'bulb', label: 'one idea', note: 'unfolded', at: '@folds' },
      },
      { bg: 'cool', title: 'A page *curl*', say: 'Then a corner peels back to show the next page.', transition: { type: 'curl', from: 'bottom-right' }, rack: '@next', planes: [{ id: 'leaves', depth: 2.4, objects: [{ object: 'leaf', at: [140, 1250], size: 320 }, { object: 'leaf', at: [950, 600], size: 250, flip: true }] }], block: { type: 'figure', object: 'leaf', label: 'next page', at: 0 } },
      {
        bg: 'day',
        title: 'Through a *star*',
        say: 'A shape grows out of one point, and the focus turns sharp.',
        transition: { type: 'shape', shape: 'star', at: [540, 900] },
        rack: '@sharp',
        planes: [{ id: 'leaves', depth: 2.4, objects: [{ object: 'leaf', at: [150, 1240], size: 300 }, { object: 'leaf', at: [930, 640], size: 240, flip: true }] }],
        block: { type: 'figure', object: 'star', label: 'in focus', at: 0 },
      },
      {
        bg: 'cool',
        title: 'A *liquid* wipe',
        say: 'Now a wave of colour rises through the frame.',
        transition: { type: 'liquid', dir: 'up' },
        block: { type: 'fold', style: 'accordion', object: 'drop', label: 'three folds', at: '@wave' },
      },
      { bg: 'warm', title: 'Split *apart*', say: 'Here the picture splits into panels that slide away.', transition: { type: 'panels', count: 3, dir: 'left' }, block: { type: 'counter', to: 3, label: 'panels', object: 'arrow', at: 0 } },
      {
        bg: 'night',
        title: 'Zoom *through*',
        say: 'The camera rushes into the picture and out of the next.',
        transition: { type: 'zoom', amount: 3 },
        block: { type: 'figure', object: 'eye', label: 'right through', at: 0 },
      },
      { bg: 'night', title: 'A light *leak*', say: 'A warm light burns across the frame.', transition: { type: 'flash' }, block: { type: 'figure', object: 'bulb', label: 'light leak', at: 0 } },
      { bg: 'night', title: 'Venetian *stripes*', say: 'Stripes slide in from both sides, one after another.', transition: { type: 'stripes', count: 7, angle: -12 }, block: { type: 'fold', style: 'corner', object: 'star', label: 'a folded corner', at: '@stripes' } },
      { bg: 'night', title: 'A living *blob*', say: 'And a blob that wobbles as it grows.', transition: { type: 'shape', shape: 'blob' }, block: { type: 'figure', object: 'heart', label: 'the end', slot: 'top', at: 0 } },
    ],
    worlds: [
      { from: '4:0', to: '7:0', style: 'papercut' },
      { from: '7:0', style: 'neon' },
    ],
  });
})();
