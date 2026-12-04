//@title Motion Signatures
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3.5, 4, 3.5
//@motion style
//
// expect: ok
//
// //@motion style: the blocks' entrances, the actor and the tracks move by the style's signature (modules/motion.js).
// tests/browser/motion.py rebuilds this file in several styles (build.py --style) and measures the entrances on pixels:
// a signature that overshoots passes its rest size, one that stops dead never does, one on twos holds every other frame.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: { text: 'A *signature*', at: 0 },
        block: { type: 'figure', object: 'sun', label: 'how it moves', at: 0.4 },
        transition: { intro: false },
      },
      {
        bg: 'cool',
        title: { text: 'Steps in *order*', at: 0 },
        block: { type: 'flow', steps: [{ label: 'wind up' }, { label: 'travel' }, { label: 'settle' }], at: 0.3 },
      },
      {
        bg: 'warm',
        title: { text: 'A *character*', at: 0 },
        actor: { pose: 'wave', x: 540, y: 1390, scale: 0.6, from: 'pop', enter: 0.3 },
        block: { type: 'counter', to: 24, unit: 'frames', label: 'a second', at: 0.3 },
        draw(ctx, S) {
          // S.move: an entrance as offsets from rest, shaped by the signature
          const m = S.move(0.5, { from: { x: -260 }, arc: 0.3 });
          S.paint.dot(ctx, 540 + m.x, 640 + m.y, 34 * m.scale, { color: S.pal.accent });
          S.mark('figure', 540 + m.x - 34, 640 + m.y - 34, 68, 68);
        },
      },
    ],
  });
})();
