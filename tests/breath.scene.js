//@title The mix breathes
//@bg #10131f
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=tense key=D tempo=120 arp=on sub=on
//@narration breath.narration.json
//
// expect: ok
//
// A narrated video with a tension curve breathes (audio.js, modules/tension.js): the whole mix — the voice with the
// rest, so the words keep their place over the music — follows the curve on the master bus (−3.5 dB in the calm, +1.5
// dB at the peak, Reel.tension.breath), and the music and the beds stop for a beat before the cut into the scene where
// the curve peaks (a declared silence: Reel.audio.describe().breath.drop), coming back with the cut. The voice holds a
// mix's short-term loudness still without it; with it the range opens past 4 LU. `mix: { breathe: false }` keeps the
// mix as written; `breathe: { add: ['master'] }` lays the breath over a master lane the video writes itself.
(function () {
  'use strict';
  Reel.video({
    tension: [['@start', 0.15], ['2:@end', 0.2], ['4:0', 0.95, 'inQuad'], ['4:@end', 0.9], ['5:@end', 0.2, 'ioSine']],
    scenes: [
      { bg: 'night', title: { text: 'It starts *quiet*', at: 0 }, say: 'It starts quiet. A low hum, almost nothing at all, under a calm voice.', block: { type: 'figure', object: 'moon', label: 'calm', at: 0 }, transition: { intro: false } },
      { bg: 'cool', title: 'Still *calm*', say: 'Nothing moves yet. The music waits underneath, soft and patient, for its moment.', block: { type: 'figure', object: 'cloud', label: 'waiting', at: 0.6 } },
      { bg: 'warm', title: 'It *builds*', say: 'Then it builds. Faster and louder, the pressure climbs and climbs.', block: { type: 'counter', to: 100, suffix: '%', label: 'pressure', land: '@climbs' } },
      { bg: 'vivid', title: 'The *peak*', say: 'And here is the peak! Everything at once, as loud as it gets!', block: { type: 'figure', object: 'bolt', label: 'the peak', land: '@peak' } },
      { bg: 'day', title: 'And *rest*', say: 'And then it lets go. Quiet again, slower, and down to rest.', block: { type: 'figure', object: 'leaf', label: 'rest', at: 0.6 } },
    ],
  });
})();
