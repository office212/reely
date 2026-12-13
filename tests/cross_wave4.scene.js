//@title Why Do Cats Purr?
//@bg #10131f
//@ui #ffffff
//@style blueprint
//@deliver shorts
//@texture static
//@palette candy
//@fonts default
//@music mood=playful key=Eb tempo=117 arp=on sub=on
//@narration cross_wave4.narration.json
//
// expect: ok
//
// Wave 4 across its two halves (tools/concepts.py, tools/direct.py, tools/fingerprint.py · record.py's embedded script,
// tools/reverse.py), the way a producer starts on day one: `reely concepts "why do cats purr"` against the ledger's
// baseline videos names the concept, and this file follows concept 1 (the hidden cut: blueprint in candy, the playful
// score in E flat, the 'crescendo' arc, a 'shine' cue on the turn, and the match cut that carries one shape into the last
// scene). `reely direct --proxy-only` takes it from the narration to the fingerprint, green. Its proxy carries this
// file: `reely reverse` writes it and its manifest back byte for byte, and no layout of it is one already delivered
// (tests/browser/cross_wave4.py).
(function () {
  'use strict';
  Reel.video({
    tension: 'crescendo',
    // the mix breathes: the music dips under the throat's two waves and lifts into the hum
    mix: { lanes: { music: [['1:0', -2], ['2:0.5', -10, 'ioSine'], ['3:0', 2], ['@end', -4]] } },
    sound: {
      cues: [{ at: '3:0.2', fx: 'shine' }],
    },
    scenes: [
      { bg: 'night', transition: { intro: false }, title: { text: 'Why do cats *purr?*', at: 0 }, say: 'A happy cat purrs.',
        camera: { move: 'settle', amount: 0.12 },
        blocks: [
          { type: 'figure', object: 'heart', slot: 'top', at: 0.05 },
          { type: 'flow', direction: 'right', slot: 'bottom', steps: [{ label: 'calm', at: 0.9 }, { label: 'warm', at: '@happy-0.3' }, { label: 'purr', at: '@happy+0.3' }] },
        ] },
      { bg: 'cool', title: 'Throat *clicks*', say: 'Muscles in the throat open and close the voice box.',
        camera: 'push-in',
        block: { type: 'comparison', left: { object: 'wave', params: { cycles: 2.5 }, label: 'open' }, right: { object: 'wave', params: { cycles: 7 }, label: 'closed', at: '@close' }, at: 0.3 } },
      { bg: 'soft', title: 'A healing *hum*', say: 'That hum may even help bones heal.',
        transition: { type: 'match', from: 'figure', to: 'figure', duration: 0.5 }, camera: { move: 'drift', amount: 0.08 },
        blocks: [
          { type: 'figure', object: 'heart', slot: 'top', at: 0 },
          { type: 'counter', to: 25, suffix: ' Hz', label: 'the purr', slot: 'bottom', land: '@hum' },
        ] },
    ],
  });
})();
