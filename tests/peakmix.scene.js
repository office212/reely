//@title The mix at the peak
//@bg #10131f
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=tense key=D tempo=120 arp=on sub=on
//@narration breath.narration.json
//
// expect: ok
//
// The mix at the peak (audio.js PEAK, FX_UNDER): a narrated video whose tension curve peaks in scene 4, with the classic
// effects (no //@sfx palette). Where the curve lifts the music (its lane: up to +2.5 dB) the music's voice band (bells at
// 650 Hz and 2.5 kHz) is carved under a phrase by that lift, the third of the duck the peak used to give back and 4 dB more
// (Reel.audio.carveDb), so a word keeps 8 dB over the music at the peak as it does in the calm while the climax keeps its
// weight below the voice; the peak is bigger where no one speaks — 1.5 dB fuller in the breaths, a high shelf of 3 dB at
// 5.2 kHz, the side × 1.45.
// The classic accents that sound on a word step 8 dB under it (Reel.audio.describe().fxUnder; `mix: { fxUnder: 0 }` keeps
// them as written). tests/browser/peakmix.py measures it; the scenes and the narration are tests/breath.scene.js's.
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
