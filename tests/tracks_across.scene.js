//@title Tracks Across
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3, 3, 3
//
// expect: ok
//
// Tracks (modules/tracks.js): layers on the video's timeline that do not cut when the scenes do.
//   dot    a sun on one smooth path through all four scenes (over: in the world, above the blocks)
//   trail  a star that trails the sun by 0.25 s (follow-through: it cuts the corners the sun turns)
//   count  a counter block whose clock is the track's own: it counts from scene 2 to the end, through two cuts
//   tag    screen-fixed words on a plate (hud): the plate keeps them readable on every ground, mid-cut included
//   ink    a hud swatch painted with K.S.ink — the readable ink, which a hud track takes from the scene that owns the
//          frame, mixed from the old scene's through a cut (light on the night scene, dark on the others)
// The cuts: 1 → 2 flat's own wipe, 2 → 3 a dissolve (a mask: the tracks are drawn in both pictures), 3 → 4 a push
// that MOVES both pictures (registered below, `moves: true`): while it runs the over tracks are held out of the
// scenes and drawn once on top, so the sun does not ride up with the old picture.
// tests/browser/tracks.py measures the sun's centre on the pixels at every cut against Reel.tracks.state.
(function () {
  'use strict';
  // A transition that moves pixels: the old picture slides up and out, the new one follows it in from below.
  Reel.transitions.push = function (ctx, B, env) {
    const old = env.snapshot(),
      y = -env.H * env.k;
    ctx.drawImage(old, 0, y, env.W, env.H);
    ctx.drawImage(B, 0, y + env.H, env.W, env.H);
  };
  Reel.transitions.push.moves = true; // tracks: hold the over layer out of both pictures while this runs

  Reel.video({
    scenes: [
      { bg: 'day', title: 'One *path*', block: { type: 'figure', object: 'cloud', label: 'scene one', slot: 'left', at: 0.3 } },
      { bg: 'night', title: 'Two *scenes*', block: { type: 'figure', object: 'moon', label: 'scene two', slot: 'left', at: 0.3 } },
      { bg: 'cool', title: 'Three *cuts*', transition: { type: 'dissolve', duration: 0.9 }, block: { type: 'figure', object: 'drop', label: 'scene three', slot: 'left', at: 0.3 } },
      { bg: 'warm', title: 'No *jumps*', transition: { type: 'push', duration: 0.8 }, block: { type: 'figure', object: 'leaf', label: 'scene four', slot: 'left', at: 0.3 } },
    ],
    tracks: [
      // the follower first: the dot draws over it, so the browser test sees all of the dot
      { id: 'trail', object: 'star', size: 70, follow: { track: 'dot', lag: 0.25 }, keys: { y: 100 }, enter: 'none' },
      {
        id: 'dot',
        object: 'sun',
        size: 130,
        layer: 'over',
        enter: 'none',
        path: [[740, 1240], [860, 980], [640, 860], [820, 640], [700, 1120], [880, 1300]],
        along: [['@start', 0], ['@end', 1, 'linear']],
      },
      {
        id: 'count',
        from: '2:0',
        block: { type: 'counter', from: 0, to: 120, dur: 7, at: 0.3, unit: 'steps', box: { x: 580, y: 1150, w: 360, h: 300 } },
      },
      { id: 'tag', text: 'one *path*', layer: 'hud', size: 52, textStyle: { plate: true }, keys: { x: 300, y: 1450 }, enter: 'fade' },
      {
        id: 'ink',
        layer: 'hud',
        enter: 'none',
        keys: { x: 160, y: 1300 },
        draw(ctx, K) {
          ctx.fillStyle = K.S.ink;
          ctx.fillRect(K.x - 20, K.y - 20, 40, 40);
          return { x: K.x - 20, y: K.y - 20, w: 40, h: 40 };
        },
      },
    ],
  });
})();
