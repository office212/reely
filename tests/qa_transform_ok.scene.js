//@title QA Under Transforms: Fine
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@scenes 3
//@sceneDuration 4
//
// expect: ok
//
// The layout QA judges text and marks where they LAND, not where their arguments say. Every label and mark below is
// drawn inside ctx.translate / scale / rotate with coordinates that are wrong on their own — the frame's corner, a
// rectangle twice the frame's width, two labels in the very same place — and lands, on screen, in a clean layout.
// A QA that reads the raw numbers fails this file with "runs outside the frame", "is inside the top strip", "the title
// collides with" and "overlap"; a QA that captures the canvas transform at draw time passes it.
(function () {
  'use strict';
  Reel.video({
    layout: 'safe',
    scenes: [
      {
        bg: 'night',
        title: 'Moved by *translate*',
        draw(ctx, S) {
          const k = S.seg(0.9, 1.3, 'outCubic'); // labels enter once the cut is over
          ctx.save();
          ctx.translate(540, 700); // the group's origin: everything in it is placed around 0, 0
          S.text(ctx, 'drawn at 0, 0', 0, 0, { k, size: 64 }); // raw: centred on the frame's top-left corner
          S.paint.dot(ctx, 0, 250, 110, { color: S.pal.accent });
          S.mark('figure', -110, 140, 220, 220); // raw: x from −110, and across the title's rows
          ctx.restore();
          // raw: one rectangle, twice. On screen the second line sits 110 px under the first.
          ['first line', 'second line'].forEach((str, n) => {
            ctx.save();
            ctx.translate(0, n * 110);
            S.text(ctx, str, 540, 1180, { k, size: 52 });
            ctx.restore();
          });
        },
      },
      {
        bg: 'day',
        title: 'Shrunk by *scale*',
        draw(ctx, S) {
          const k = S.seg(0.9, 1.3, 'outCubic'); // labels enter once the cut is over
          ctx.save();
          ctx.translate(540, 760);
          ctx.scale(0.5, 0.5);
          // raw: 120 px type in a line up to 1700 px wide, and a plate 1600 px wide. On screen: 60 px type, an 800 px plate.
          S.text(ctx, 'half the size it says', 0, 0, { k, size: 120, maxWidth: 1700, maxLines: 1 });
          S.paint.fill(ctx, Reel.pts.roundRect(-800, 240, 1600, 520, 60), { color: S.pal.list[1] });
          S.mark('figure', -800, 240, 1600, 520);
          S.text(ctx, 'and so is its plate', 0, 500, { k, size: 104, maxWidth: 1400, maxLines: 1, plate: true });
          ctx.restore();
        },
      },
      {
        bg: 'cool',
        title: 'Turned by *rotate*',
        draw(ctx, S) {
          const k = S.seg(0.9, 1.3, 'outCubic'); // labels enter once the cut is over
          // Two parallel slanted lines: their upright bounding rectangles overlap by 75 px, the lines themselves never touch.
          ['the first slanted line', 'the second slanted line'].forEach((str, n) => {
            ctx.save();
            ctx.translate(540, 700 + n * 190);
            ctx.rotate(-0.35);
            S.text(ctx, str, 0, 0, { k, size: 56, maxLines: 1 });
            ctx.restore();
          });
          // A slanted ribbon on a yellow card: white type on the dark ribbon reads fine (15 : 1). The upright rectangle
          // around the slanted line is two thirds yellow card — measuring the contrast there calls it white on yellow,
          // 1.4 : 1, unreadable. (tests/browser/qa_transform.py measures both.)
          S.paint.fill(ctx, Reel.pts.roundRect(150, 1010, 780, 300, 36), { color: '#ffd84d' });
          ctx.save();
          ctx.translate(540, 1160);
          ctx.rotate(-0.3);
          S.paint.fill(ctx, Reel.pts.roundRect(-350, -38, 700, 76, 18), { color: '#1c2333' });
          S.text(ctx, 'white type on a dark ribbon', 0, 0, { k, size: 46, maxLines: 1, color: '#ffffff' });
          ctx.restore();
          S.mark('figure', 150, 1010, 780, 300);
        },
      },
    ],
  });
})();
