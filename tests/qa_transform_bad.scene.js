//@title QA Under Transforms: Broken
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@scenes 4
//@sceneDuration 3
//
// expect: layout-error bottom strip
// expect: layout-error overlap
// expect: layout-error runs outside the 1080×1920 frame
// expect: layout-error mirrored
// expect: layout-error has a contrast of
//
// The opposite of qa_transform_ok: every label below is given coordinates that are fine on their own — the middle of
// the stage, 250 px clear of its neighbour — and is then moved, turned, grown or flipped by the canvas transform into a
// real problem (one sits on a slanted ribbon it cannot be read on, which only the pixels inside its turned box show).
// A QA that reads the raw numbers passes this file; the pixels do not.
(function () {
  'use strict';
  Reel.video({
    layout: 'safe',
    scenes: [
      {
        bg: 'night',
        title: 'Sinks into the *strip*',
        draw(ctx, S) {
          const k = S.seg(0.9, 1.3, 'outCubic'); // labels enter once the cut is over
          ctx.save();
          ctx.translate(0, 700);
          S.text(ctx, 'pushed under the buttons', 540, 880, { k, size: 60 }); // raw: mid-stage. On screen: y 1580, under the apps' UI
          ctx.restore();
          // White type on a yellow ribbon, slanted: 1.4 : 1 where the letters are. The upright rectangle around the slanted
          // line is two thirds night sky, so a contrast measured there says 15 : 1. (tests/browser/qa_transform.py measures both.)
          ctx.save();
          ctx.translate(540, 900);
          ctx.rotate(-0.3);
          ctx.translate(-540, -900);
          S.paint.fill(ctx, Reel.pts.roundRect(190, 862, 700, 76, 18), { color: '#ffd84d' });
          S.mark('figure', 190, 862, 700, 76);
          S.text(ctx, 'white type on a pale ribbon', 540, 900, { k, size: 46, maxLines: 1, color: '#ffffff' });
          ctx.restore();
        },
      },
      {
        bg: 'day',
        title: 'Lands on a *label*',
        draw(ctx, S) {
          const k = S.seg(0.9, 1.3, 'outCubic'); // labels enter once the cut is over
          S.text(ctx, 'this label was here first', 540, 1000, { k, size: 56, maxLines: 1 });
          ctx.save(); // a quarter turn about the first label's centre swings the second one, 250 px below, right across it
          ctx.translate(540, 1000);
          ctx.rotate(-Math.PI / 2);
          ctx.translate(-540, -1000);
          S.text(ctx, 'turned onto it', 540, 1250, { k, size: 56, maxLines: 1 });
          ctx.restore();
        },
      },
      {
        bg: 'cool',
        title: 'Grows out of the *frame*',
        draw(ctx, S) {
          const k = S.seg(0.9, 1.3, 'outCubic'); // labels enter once the cut is over
          ctx.save(); // 2.4× about the label's own centre: it stays where it was and leaves the frame on both sides
          ctx.translate(540, 900);
          ctx.scale(2.4, 2.4);
          ctx.translate(-540, -900);
          S.text(ctx, 'grown past the edges', 540, 900, { k, size: 60, maxLines: 1 });
          ctx.restore();
        },
      },
      {
        bg: 'warm',
        title: 'Flipped by a *mirror*',
        draw(ctx, S) {
          const k = S.seg(0.9, 1.3, 'outCubic'); // labels enter once the cut is over
          ctx.save(); // a group flipped to face the other way takes its label with it
          ctx.translate(540, 0);
          ctx.scale(-1, 1);
          ctx.translate(-540, 0);
          S.obj(ctx, 'fish', 540, 800, 300);
          S.mark('figure', 390, 650, 300, 300);
          S.text(ctx, 'reads backwards', 540, 1040, { k, size: 60, maxLines: 1 });
          ctx.restore();
        },
      },
    ],
  });
})();
