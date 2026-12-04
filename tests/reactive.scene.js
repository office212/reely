//@title Reactive
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=playful key=E tempo=120 arp=on sub=on
//@durations 3.5, 3.5, 3.5
//@analysis reactive.audio.json
//
// expect: ok
//
// Audio-reactive visuals (modules/reactive.js) on the analysis `reely analyze` wrote (reactive.audio.json). The camera
// shakes with the bass of the mix all through the video; the block of scene 1 grows on every onset (scene 2 says its own
// react and keeps its block still); every sound stops from 4.6 s to 5.6 s (a mute 'all') and the world freezes on the
// frame of the instant it fell silent; draw() paints the last second of the music stem's waveform along the bottom of the
// stage (S.audio.wave). tests/browser/reactive.py measures all four; tests/unit/analyze_test.py checks the file itself.
// Edit the sound and the build refuses this file until `reely analyze tests/reactive.scene.js` has measured it again.
(function () {
  'use strict';
  const fig = (object, label) => ({ type: 'figure', object, label, at: 0, size: 380 });
  const scope = (ctx, S) => {
    const w = S.audio.wave(96, 'music', 1),
      x0 = 160,
      dx = 760 / 96,
      y = 1290;
    ctx.fillStyle = S.pal.accent;
    for (let j = 0; j < 96; j++) {
      const lo = w[2 * j],
        hi = w[2 * j + 1];
      ctx.fillRect(x0 + j * dx, y - hi * 34, dx * 0.7, Math.max(2, (hi - lo) * 34));
    }
    S.mark('figure', x0, y - 34, 760, 68);
  };
  Reel.video({
    autoSfx: false,
    react: { camera: { shake: 'bass', amount: 0.35 }, block: { scale: 'onset', amount: 0.08 }, world: { freeze: 'silence', min: 0.3 } },
    mix: { mute: [['2:1.1', '2:2.1', 'all']] },
    scenes: [
      { bg: 'night', title: { text: 'It *listens*', at: 0 }, block: fig('bolt', 'the beat'), draw: scope },
      { bg: 'cool', title: { text: 'Then it *holds*', at: 0 }, block: fig('snowflake', 'silence'), react: { block: { scale: 'onset', amount: 0 } }, draw: scope },
      { bg: 'warm', title: { text: 'And moves *again*', at: 0 }, block: fig('heart', 'back'), draw: scope },
    ],
  });
})();
