//@title Droste Turn
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=dreamy key=F tempo=90 arp=on sub=on
//@durations 3.5, 3.5
//@texture static
//
// expect: ok
//
// A droste that is not a loop (modules/droste.js): three levels, each turned against the one around it. Scene 1 frames
// the screen of a phone figure (frame: 'figure': the phone's screen, contained and centred) and turns 9° a level; scene 2
// hangs a picture frame on the wall (frame: [x, y, w, h], drawn by draw()), turns −6° a level, and runs each level
// 0.4 s behind the one around it (lag): the ball inside drops later the deeper you look. No zoom: the levels hold still.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: 'A phone in a *phone*',
        droste: { frame: 'figure', depth: 3, rot: 9 },
        block: { type: 'figure', object: 'phone', label: 'three levels down', at: 0 },
      },
      {
        bg: 'warm',
        title: 'Each one *later*',
        droste: { frame: [300, 620, 480, 640], depth: 3, rot: -6, lag: 0.4 },
        draw(ctx, S) {
          // the wall frame around the droste's rect, and a ball that drops past it
          S.paint.fill(ctx, Reel.pts.rect(270, 590, 540, 700), { color: S.pal.list[3], seed: 1 });
          S.mark('figure', 270, 590, 540, 700);
          const y = 700 + 520 * Reel.ease.outBounce(S.seg(0.3, 1.6));
          S.paint.dot(ctx, 200, y, 44, { color: S.pal.accent, seed: 2 });
          S.mark('figure', 156, y - 44, 88, 88);
        },
      },
    ],
  });
})();
