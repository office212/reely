//@title Texture: the weave on purpose
//@bg #f2e6cf
//@ui #2d2a26
//@style retro
//@texture live
//@fonts default
//@music mood=calm key=C tempo=90 arp=off sub=off
//@scenes 3
//@sceneDuration 3
//
// expect: ok
//
// //@texture live asks for retro's film weave: the paper grain re-seats itself twelve times a second, as it did before
// the grain became static by default. Scene 1 is a held card under the full weave — nothing on it moves but the grain,
// which is exactly the case `reely check` warns about ("texture boils": tests/browser/texture.py asserts the warning).
// Scene 2 overrides the video's mode (static: the same card, pixel-identical from frame to frame); scene 3 fades half
// a weave in and out again inside a window.
(function () {
  'use strict';
  // A held card: everything on it is still, so whatever changes between two frames is the texture pass.
  const card = (object, label) => (ctx, S) => {
    ctx.fillStyle = '#f2e6cf';
    ctx.fillRect(0, 0, S.W, S.H);
    S.obj(ctx, object, 540, 860, 420);
    S.text(ctx, label, 540, 1200, { size: 64, align: 'center', maxWidth: 800 });
  };
  Reel.video({
    titles: ['', '', ''],
    scenes: [
      { bg: 'day', decor: false, draw: card('sun', 'the grain boils') },
      { bg: 'day', decor: false, texture: 'static', draw: card('leaf', 'this scene holds still') },
      { bg: 'day', decor: false, texture: { accent: 0.5, from: 1, to: 2.5, fade: 0.25 }, draw: card('flame', 'half a weave, faded in') },
    ],
  });
})();
