//@title Beat Grid of a File
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=playful file=beats_file.flac
//@beats beats_file.beats.json
//@scenes 3
//@sceneDuration 4.8
//
// expect: ok
//
// A music file's beat grid (modules/beats.js reading the manifest build.py embeds). beats_file.flac is a 7.2 s drum loop
// that tests/beats_file.py makes with numpy — 100 BPM in 4/4, three bars, beat k at k · 0.6 s — and `reely beats
// tests/beats_file.scene.js` measured it into beats_file.beats.json. The video runs 14.4 s, so the loop plays twice and
// its grid repeats with it: '@beat#5' in scene 2 is the loop's seam (7.2 s), '@bar#2' in scene 3 (12.0 s) lies in the
// second pass. Every scene is two bars, so every cut is on a bar line. tests/browser/beats.py checks the anchors against
// the beats the analysis found, and the dot under the stage (S.pulse) against the frames.
(function () {
  'use strict';
  const dot = (ctx, S) => {
    const r = S.drive(36, { amount: 0.5 }), x = 540, y = 1420; // swells on every beat, most on beat 1
    S.paint.dot(ctx, x, y, r, { color: S.pal.accent });
    S.mark('figure', x - r, y - r, 2 * r, 2 * r);
  };
  Reel.video({
    scenes: [
      { bg: 'day', title: 'A loop of *drums*', block: { type: 'figure', object: 'heart', label: 'beat three', badge: '1', badgeAt: '@bar#2', at: '@beat#3' }, draw: dot },
      { bg: 'cool', title: 'Round the *seam*', block: { type: 'flow', steps: [{ label: 'beat two', at: '@beat#2' }, { label: 'the loop again', at: '@beat#5' }, { label: 'beat seven', at: '@beat#7' }] }, draw: dot },
      { bg: 'night', title: 'The second *pass*', block: { type: 'counter', to: 100, suffix: ' BPM', label: 'lands on bar two', land: '@bar#2' }, draw: dot },
    ],
  });
})();
