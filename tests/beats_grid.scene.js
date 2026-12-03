//@title Beat Grid
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=playful key=G tempo=120 arp=on sub=on
//@scenes 3
//@sceneDuration 4
//
// expect: ok
//
// The generative score's beat grid (modules/beats.js): 120 BPM, a beat every 0.5 s, a bar every 2 s, bar 1 at 0. Every
// scene is two bars, so every cut is on a bar line. The blocks land on '@beat#n' and '@bar#2'; a dot under the stage
// swells on every beat (S.drive, from S.pulse). tests/browser/beats.py bounces the score and measures it against this
// grid — `mix: { fx: 0 }` keeps the sound effects (whooshes on the cuts) out of that measurement.
(function () {
  'use strict';
  const dot = (ctx, S) => {
    const r = S.drive(36, { amount: 0.5 }), x = 540, y = 1420; // swells on every beat, most on beat 1
    S.paint.dot(ctx, x, y, r, { color: S.pal.accent });
    S.mark('figure', x - r, y - r, 2 * r, 2 * r);
  };
  Reel.video({
    mix: { fx: 0 },
    scenes: [
      { bg: 'day', title: 'On the *beat*', block: { type: 'figure', object: 'star', label: 'beat three', badge: '1', badgeAt: '@bar#2', at: '@beat#3' }, draw: dot },
      { bg: 'cool', title: 'Step by *step*', block: { type: 'flow', steps: [{ label: 'beat two', at: '@beat#2' }, { label: 'beat four', at: '@beat#4' }, { label: 'beat six', at: '@beat#6' }] }, draw: dot },
      { bg: 'night', title: 'On the *bar*', block: { type: 'counter', to: 120, suffix: ' BPM', label: 'lands on bar two', land: '@bar#2' }, draw: dot },
    ],
  });
})();
