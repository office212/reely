//@title Why Ice Floats
//@bg #10131f
//@ui #ffffff
//@style retro
//@fonts default
//@music mood=playful key=D tempo=110 arp=on sub=on
//@narration cross_part2_bugs.narration.json
//
// expect: ok
//
// The five Part 2 fixes the way a producer uses them on day one — one short hook that opens on a composed poster frame,
// anchors in either order, a turned label in hand-drawn code, a one-word punch beat, and retro's still grain with an
// accent of moving grain on the one beat that earns it. tests/browser/cross_part2_bugs.py measures it.
//   scene 1  a short beat (pace 'tight') that IS the poster: intro: false, title at 0, figure enter: 'none' (bug 1, 3);
//            the badge pops on '@floats.end#1' — #n after .end (bug 5)
//   scene 2  a comparison whose sides LAND on their words ('@sink#1.end', '@liquid'), a label turned by ctx.rotate in
//            draw() and reported where it lands (bug 2), and an accent window of live grain on '@sink'…'@liquid.end' (bug 4)
//   scene 3  'Nine percent.' — a 1.5 s beat entered by a hard cut, whose counter must reach its value before the cut (bug 3)
//   scene 4  a full-length scene: nothing about it is scaled; its figure lands on '@lighter'
// The manifest beside this file was written by `reely narrate tests/cross_part2_bugs.scene.js --estimate`.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'cool',
        title: { text: 'Ice *floats*', at: 0 },
        say: 'Ice floats.',
        pace: 'tight',
        transition: { intro: false },
        block: { type: 'figure', object: 'ice', label: 'solid water', badge: '?', badgeAt: '@floats.end#1', enter: 'none' },
      },
      {
        bg: 'warm',
        title: 'Most solids *sink*',
        say: 'Most solids sink in their liquid.',
        tail: 0.4,
        texture: { accent: 0.8, from: '@sink', to: '@liquid.end', fade: 0.2 },
        block: {
          type: 'comparison',
          left: { object: 'drop', label: 'wax', note: 'sinks', land: '@sink#1.end' },
          right: { object: 'ice', label: 'ice', note: 'floats', land: '@liquid' },
          highlight: 'right',
        },
        draw(ctx, S) {
          ctx.save();
          ctx.translate(540, 1240);
          ctx.rotate(-0.12);
          S.text(ctx, 'not ice!', 0, 0, { size: 54, maxWidth: 520, k: S.seg('@solids', '@solids+0.4') });
          ctx.restore();
        },
      },
      {
        bg: 'night',
        title: { text: '*Nine* percent', at: 0 },
        say: 'Nine percent.',
        pace: 'tight',
        transition: { type: 'cut' },
        block: { type: 'counter', to: 9, suffix: '%', label: 'lighter than water' },
      },
      {
        bg: 'day',
        title: 'Room to *spare*',
        say: 'Frozen water spreads, so ice is lighter.',
        block: { type: 'figure', object: 'hexagon', label: 'open crystal', land: '@lighter' },
      },
    ],
  });
})();
