//@title Texture: static by default
//@bg #f2e6cf
//@ui #2d2a26
//@style retro
//@fonts default
//@music mood=calm key=C tempo=90 arp=off sub=off
//@scenes 4
//@sceneDuration 2.5
//
// expect: ok
//
// retro's paper grain is its identity: it holds still unless a scene asks for the weave. No //@texture key here, so the
// style's own default applies (static). Scene 1 is a held card — an opaque plate, no garnish — so the texture pass is the
// only thing that could move: tests/browser/texture.py asserts that two frames 1/12 s apart are pixel-identical there.
// Scene 2 lets the grain boil for one beat (an accent window), scene 3 turns the pass off, scene 4 runs the full weave.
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
    titles: ['', '', '', ''],
    scenes: [
      { bg: 'day', decor: false, draw: card('leaf', 'paper holds still') },
      { bg: 'warm', decor: false, texture: { accent: 1, from: 1.2, to: 2.0 }, draw: card('flame', 'one beat of weave') },
      { bg: 'cool', decor: false, texture: 'off', draw: card('drop', 'no texture pass') },
      { bg: 'day', decor: false, texture: 'live', draw: card('sun', 'the full weave') },
    ],
  });
})();
