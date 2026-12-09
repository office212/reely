// expect: ok
// A genre score: lo-fi under four scenes, with a written progression and a hook of the file's own.
//@title A genre score
//@bg #101820
//@ui #ffd166
//@style flat
//@fonts default
//@music genre=lofi key=D tempo=82 energy=0.55
//@durations 6, 6, 6, 6
(function () {
  'use strict';
  Reel.video({
    tension: 'rise-break-release',
    music: { progression: ['ii9', 'V7', 'Imaj7', 'vi7'], motif: 'F#4 e, A4 e, B4 q, A4 e, F#4 e, E4 q', instruments: { lead: 'vibes' }, swing: 0.22 },
    scenes: [
      { bg: 'night', title: 'A score with a *genre*', block: { type: 'figure', object: 'moon', label: 'lo-fi', at: 0 } },
      { bg: 'cool', title: 'Its own instruments', block: { type: 'figure', object: 'wave', label: 'an electric piano', at: 0 } },
      { bg: 'warm', title: 'A hook that returns', block: { type: 'figure', object: 'star', label: 'at the drop', at: 0 } },
      { bg: 'soft', title: 'And an ending', block: { type: 'figure', object: 'check', label: 'home', at: 0 } },
    ],
  });
})();
