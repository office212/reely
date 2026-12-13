//@title The Grown Library
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3
//
// expect: ok
//
// The objects the library grew for the topics (objects.js "the library, grown"): scene 1 the Moon's phases
// (`moonphase`, by number and by name), scene 2 the twelve new objects — each there from the first frame, marked,
// inside its cell. tests/browser/objects_grown.py draws both scenes in six styles and checks every object paints
// inside its box.
(function () {
  'use strict';
  const PHASES = [['new', 0], ['crescent', 'crescent'], ['quarter', 0.25], ['gibbous', 'gibbous'], ['full', 'full'], ['waning', 0.63], ['last qtr', 'last quarter'], ['old', 0.86]];
  const OBJECTS = ['bee', 'flower', 'bacteria', 'brain', 'volcano', 'bottle', 'tap', 'magnet', 'battery', 'cup', 'atom', 'clock'];
  function grid(ctx, S, items, cols, rows) {
    const st = S.stage,
      cw = st.w / cols,
      ch = st.h / rows;
    items.forEach(([label, name, params], i) => {
      const x = st.x + cw * (i % cols) + cw / 2,
        y = st.y + ch * Math.floor(i / cols) + ch * 0.4,
        size = Math.min(cw, ch) * 0.64;
      if (!(typeof window !== 'undefined' && window.__hideObjects)) S.obj(ctx, name, x, y, size, { k: 1, params }); // the browser test hides them to see what they paint
      S.mark('figure', x - size / 2, y - size / 2, size, size);
      S.text(ctx, label, x, y + size * 0.5 + 30, { size: 32, maxWidth: cw - 12 });
    });
  }
  Reel.video({
    captions: false,
    scenes: [
      {
        bg: 'night',
        title: { text: 'A month of *shapes*', at: 0 },
        transition: { intro: false },
        decor: false,
        draw(ctx, S) {
          grid(ctx, S, PHASES.map(([label, phase]) => [label, 'moonphase', { phase }]), 4, 2);
        },
      },
      {
        bg: 'day',
        title: { text: 'The library, *grown*', at: 0 },
        transition: { type: 'cut' },
        decor: false,
        draw(ctx, S) {
          grid(ctx, S, OBJECTS.map(n => [n, n]), 4, 3);
        },
      },
    ],
  });
})();
