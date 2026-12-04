//@title Feel The Beat
//@bg #1d1a2b
//@ui #ffffff
//@style watercolor
//@fonts default
//@music mood=playful key=G tempo=120 arp=on sub=on
//@scenes 3
//@sceneDuration 4
//
// expect: ok
//
// The beat grid with the camera and tracks, the way a producer uses them on day one — in watercolor, with the
// generative score (no //@beats line: its grid is built in). 120 BPM: a beat every 0.5 s, a bar line every 2 s, and
// every scene is two bars, so every cut is on a bar line (the build prints no off-grid warning).
//   scene 1   the heart lands on '@beat#2', its badge on '@bar#2', where the camera shakes once
//   scene 2   a whip cut in on the scene's first bar line ('@bar'); the steps land on beats 2, 4 and 6
//   scene 3   the counter lands on '@bar#2'; a push-in that settles on the figure
//   metronome a draw() in every scene: four dots, the one of this beat of the bar lit, its size driven by S.pulse
//   bounce    an over track across both cuts that bobs once per beat (cycle { beats: 1 }) — in both pictures of a cut
// tests/browser/cross_part3_beats.py measures it.
(function () {
  'use strict';
  // the metronome: four dots under the stage; the dot of the current beat swells with the pulse
  const metronome = (ctx, S) => {
    const B = Reel.beats.at(S.T);
    for (let n = 1; n <= 4; n++) {
      const x = 540 + (n - 2.5) * 110,
        y = 1420,
        on = n === B.beatInBar,
        r = on ? 16 + 14 * S.pulse : 12;
      S.paint.dot(ctx, x, y, r, { color: on ? S.pal.accent : Reel.rgba(S.ink, 0.35) });
      S.mark('figure', x - 30, y - 30, 60, 60);
    }
  };
  Reel.video({
    scenes: [
      {
        bg: 'night',
        title: 'Feel the *beat*',
        camera: { move: 'push-in', amount: 0.06, shake: [['@bar#2', 0.5, 0.4]] },
        block: { type: 'figure', object: 'heart', label: 'on beat two', badge: '1', badgeAt: '@bar#2', at: '@beat#2' },
        draw: metronome,
      },
      {
        bg: 'cool',
        title: 'Count it *in*',
        camera: { move: 'whip', from: '@bar', dir: 'left' },
        block: { type: 'flow', steps: [{ label: 'beat two', at: '@beat#2' }, { label: 'beat four', at: '@beat#4' }, { label: 'beat six', at: '@beat#6' }] },
        draw: metronome,
      },
      {
        bg: 'night',
        title: 'Right on *time*',
        camera: { move: 'push-in', amount: 0.08, origin: 'figure' },
        block: { type: 'counter', to: 120, suffix: ' BPM', label: 'lands on bar two', land: '@bar#2' },
        draw: metronome,
      },
    ],
    tracks: [{ id: 'bounce', object: 'star', layer: 'over', size: 80, from: '1:@beat#2', keys: { x: 880, y: 610 }, cycle: { y: { amp: 26, beats: 1, phase: 0.25 } } }],
  });
})();
