//@title Your Heart Just Beat
//@bg #05060f
//@ui #ff3df0
//@style neon
//@texture static
//@deliver tiktok
//@outro 0
//@fonts default
//@music mood=calm key=A tempo=72 arp=off sub=off
//@narration 02-hit.narration.json
//
// Thesis: the whole video is one heart monitor — a single trace runs under every scene, every spike is a beat you
// hear, the cuts fall on the spikes, and when the line goes flat the picture and the sound go with it.
// The rewind moment: the hard cut into scene 4 — the trace flatlines, every sound stops, then one thump on "There."
// The loop: the last line asks "Feel that?" and the first answers "Your heart just beat."
(function () {
  'use strict';

  const BEAT = 60 / 72; // the score's beat: a resting heart, 72 a minute — the trace spikes on it
  const Y = 1250, // the trace's baseline (frame px)
    X0 = 40,
    X1 = 1040,
    SWEEP = 4 * BEAT, // one pass of the write head across the screen
    AMP = 150;

  // the ECG wave as a function of the phase in the beat (0 = the R spike)
  function ecg(ph) {
    const g = (c, w, a) => a * Math.exp(-((ph - c) * (ph - c)) / (2 * w * w)) + a * Math.exp(-((ph - 1 - c) * (ph - 1 - c)) / (2 * w * w)) + a * Math.exp(-((ph + 1 - c) * (ph + 1 - c)) / (2 * w * w));
    return g(0, 0.016, 1) - g(-0.035, 0.012, 0.18) - g(0.04, 0.014, 0.28) + g(0.3, 0.05, 0.22) + g(-0.2, 0.035, 0.1);
  }

  Reel.video({
    autoSfx: false,
    voicescore: { groove: 'beat' },
    tension: [['1:0', 0.2], ['2:0', 0.55], ['3:0', 0.4], ['3:@thousand', 1, 'inQuad'], ['3:@day', 0.75], ['4:0', 0.1], ['4:@there', 0.35], ['4:@end', 0.4]],
    mix: {
      music: 0.3,
      fx: 1.2,
      bed: 0.9,
      // the flatline: from the hard cut into scene 4 until "There.", nothing sounds at all
      mute: [['4:0', '4:@there-0.17', 'all']],
      // the mix climbs with the count: the score and the heart are quiet under the hook, loudest on the number
      lanes: {
        music: [['1:0', -7], ['2:0', -4], ['3:@hundred', -2], ['3:@thousand', 4, 'inQuad'], ['3:@end', 0], ['4:@there', -8], ['4:@end', -5]],
        bed: [['1:0', -3], ['2:0', -6], ['3:@thousand', 4, 'inQuad'], ['4:0', 0], ['4:@there', 2]],
        // the whole mix: a held breath through the repeats, the full weight on the number, a whisper at the question
        master: [['1:0', 0], ['2:0', -2], ['2:@end', -4], ['3:@hundred', 0, 'inQuad'], ['3:@thousand', 2], ['3:@end', 0], ['4:@there', 0], ['4:@did', -4], ['4:@end', -4]],
      },
    },
    sound: {
      beds: [
        // the heartbeat itself: a sub that thumps on every beat (lub), and a softer one a sixth of a beat later (dub)
        { id: 'lub', synth: { type: 'sub', f: 52, harmonics: 0.5, pulse: { rate: 72 / 60, depth: 1, decay: 0.07 } }, gain: 0.55 },
        { id: 'dub', from: BEAT * 0.22, synth: { type: 'sub', f: 64, harmonics: 0.4, pulse: { rate: 72 / 60, depth: 1, decay: 0.05 } }, gain: 0.3 },
      ],
      cues: [
        // the number: the monitor's alarm tone on "thousand", and a hard thump under it
        { at: '3:@thousand', synth: { type: 'additive', f: 1318, partials: [1, 0.25, 0.08], dur: 0.62, env: { attack: 0.004, release: 0.12 } }, gain: 0.32 },
        { at: '3:@thousand', synth: { type: 'sub', f: 44, harmonics: 0.6, dur: 0.55, env: [[0, 0], [0.006, 1], [0.5, 0], [0.55, 0]] }, gain: 0.9 },
        // the heart comes back: one thump on "There."
        { at: '4:@there-0.15', synth: { type: 'sub', f: 50, harmonics: 0.6, dur: 0.5, env: [[0, 0], [0.006, 1], [0.45, 0], [0.5, 0]] }, gain: 0.95 },
      ],
    },
    tracks: [
      {
        // the heart monitor: a write head sweeps left to right, the trace behind it is the last SWEEP seconds, a dark gap
        // ahead of it; the spikes fall on the score's beats; from the cut into scene 4 to "There." the line is flat
        id: 'monitor',
        layer: 'under',
        enter: 'none',
        exit: 'none',
        draw(ctx, K) {
          const T = K.T,
            flat0 = K.at('4:0'),
            flat1 = K.at('4:@there-0.15'),
            // the cut into scene 4 wipes the screen flat; from the thump the head writes the beat again
            sig = tau => (T >= flat0 && tau < flat1 ? 0 : ecg(Reel.beats.at(tau).phase)),
            head = X0 + ((((T % SWEEP) + SWEEP) % SWEEP) / SWEEP) * (X1 - X0),
            n = 260,
            dx = (X1 - X0) / n;
          const path = c => {
            c.beginPath();
            let pen = false;
            for (let j = 0; j <= n; j++) {
              const x = X0 + j * dx;
              let back = (head - x) / (X1 - X0); // fraction of a sweep since the head passed x
              if (back < 0) back += 1;
              if (back > 0.92) {
                pen = false;
                continue;
              }
              const y = Y - AMP * sig(T - back * SWEEP);
              if (pen) c.lineTo(x, y);
              else c.moveTo(x, y), (pen = true);
            }
          };
          ctx.save();
          ctx.lineCap = ctx.lineJoin = 'round';
          ctx.globalCompositeOperation = 'lighter';
          for (const [w, a] of [[26, 0.08], [12, 0.2], [5, 0.8], [2, 0.95]]) {
            ctx.lineWidth = w;
            ctx.strokeStyle = w === 2 ? `rgba(255,255,255,${a})` : `rgba(182,255,61,${a})`;
            path(ctx);
            ctx.stroke();
          }
          // the write head: a bright dot
          const hy = Y - AMP * sig(T);
          for (const [r, a] of [[26, 0.12], [12, 0.35], [5, 1]]) {
            ctx.fillStyle = r === 5 ? '#ffffff' : `rgba(182,255,61,${a})`;
            ctx.beginPath();
            ctx.arc(head, hy, r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        },
      },
    ],
    scenes: [
      {
        // the hook: frame 0 is already the poster
        bg: 'night',
        title: { text: 'Your heart just *beat.*', at: 0 },
        say: 'Your heart just beat.',
        lead: 0.25,
        tail: 0.35,
        transition: { intro: false },
        camera: 'push-in',
        block: { type: 'figure', object: 'heart', colors: { a: 1 }, size: 380, box: { x: 120, y: 560, w: 840, h: 540 }, enter: 'none', at: 0, pulse: { amount: 0.1, sub: 'beat', decay: 0.18 } },
      },
      {
        // the words perform on the voice: each "again" slams on its beat
        bg: 'night',
        title: '',
        say: 'And again. And again. And again.',
        pace: 'tight',
        kinetic: { style: 'slam', emphasis: ['@again', '@again#2', '@again#3'], beat: 'beat' },
      },
      {
        bg: 'vivid',
        title: 'Every *day.*',
        say: 'That is a hundred thousand beats, every single day.',
        tail: 0.35,
        camera: { move: 'push-in', amount: 0.12, shake: [['@thousand', 0.55, 0.6]] },
        block: { type: 'counter', to: 100000, dur: 1.4, unit: 'beats', object: 'heart', land: '@thousand', box: { x: 120, y: 560, w: 840, h: 560 } },
      },
      {
        // the flatline, then the heart again: the same picture as frame 0, so the loop back reads as an answer
        bg: 'night',
        title: { text: 'Feel *that?*', at: '@did' },
        say: 'There. Did you feel that?',
        lead: 1.0,
        transition: { type: 'cut' },
        block: { type: 'figure', object: 'heart', colors: { a: 1 }, size: 380, box: { x: 120, y: 560, w: 840, h: 540 }, land: '@there+0.55', pulse: { amount: 0.1, sub: 'beat', decay: 0.18 } },
      },
    ],
  });
})();
