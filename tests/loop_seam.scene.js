//@title Loop Seam
//@bg #0d1b2a
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=120 arp=on sub=on lock=off
//@durations 3, 3
//@loop on
//@texture static
//
// expect: ok
//
// A seamless loop (modules/loop.js): 6 s = 144 frames = 3 bars at 120 BPM. Scene 1 is cut into from scene 2, there is
// no fade at the end, and every layer closes — the dot turns by S.cycle, the glow wanders by Reel.loop.noise, the
// track's cycle snaps to whole cycles over the video and the video's handheld camera breathes in whole waves.
// `reely loopqa tests/loop_seam.scene.js` passes on it (tests/browser/loop.py).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'night',
        title: 'Round and *round*',
        block: { type: 'figure', object: 'sun', label: 'every layer closes' },
        draw(ctx, S) {
          const a = S.cycle(2) * Math.PI * 2,
            x = 540 + Math.cos(a) * 330,
            y = 900 + Math.sin(a) * 330;
          S.paint.dot(ctx, x, y, 26, { color: S.pal.accent });
          S.mark('figure', x - 26, y - 26, 52, 52);
        },
      },
      {
        bg: 'cool',
        title: 'and *back*',
        block: { type: 'flow', steps: [{ label: 'the last frame' }, { label: 'runs into the first' }] },
        draw(ctx, S) {
          const w = Reel.loop.noise(S.T, { seed: 3, speed: 0.6 });
          S.paint.dot(ctx, 540 + w * 200, 1240, 22, { color: S.pal.accent });
          S.mark('figure', 540 + w * 200 - 22, 1218, 44, 44);
        },
      },
    ],
    camera: 'handheld',
    tracks: [{ id: 'bob', object: 'star', size: 90, layer: 'over', keys: { x: 880, y: 600 }, cycle: { y: { amp: 30, period: 1.9 }, rot: { amp: 0.2, period: 2.9 } } }],
  });
})();
