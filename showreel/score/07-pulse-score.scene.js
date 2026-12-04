//@title Pulse — the score
//@bg #1c2242
//@ui #ffffff
//@style papercut
//@fonts default
//@music mood=tense key=D tempo=120 arp=off sub=off
//@durations 24
//@loop on
//@texture static
//
// The score of showreel/07-pulse.scene.js, written as sound-design data and nothing else: every note is a Reel.synth
// buffer (additive stacks, filtered noise, sub pulses, a swell) placed on a 120 BPM grid, 12 bars of 4/4, D minor,
// i–VI–III–VII (D Bb F C) one chord a bar. The generative score is muted (mix.music 0); the style makes no sound.
// //@loop on folds the tails past 24 s onto the head, so the bounce is a seamless 24 s loop.
//
//   bars 0–1   kick on every beat, hats on the off-beats, the bass on 1 and 3, the pad
//   bars 2–3   the bass in eighths
//   bar  4     the backbeat (claps on 2 and 4) and a swell that climbs…
//   bar  5     …a sixteenth-note roll, and at 10.75 s (the and of beat 2) EVERYTHING STOPS: 1.25 s of true silence
//   bars 6–9   the drop on 12.0 s: sub boom, crash, kick, sixteenth hats, eighth bass, claps, chord stabs
//   bars 10–11 back to the opening texture, and a swell into the wrap: the end runs into the opening again
//
// Bounce it with  python3 showreel/score/bounce.py  → showreel/07-pulse.score.ogg (the //@music file= of the video).
(function () {
  'use strict';
  const B = 0.5, // one beat at 120 BPM
    BAR = 2,
    ROOT = [73.42, 58.27, 87.31, 65.41], // D2 Bb1 F2 C2 — one chord a bar
    CHORD = [
      [146.83, 174.61, 220.0, 293.66], // Dm
      [116.54, 146.83, 174.61, 233.08], // Bb
      [174.61, 220.0, 261.63, 349.23], // F
      [130.81, 164.81, 196.0, 261.63], // C
    ],
    STOP = 10.75, // the silence…
    BACK = 12.0; // …and the drop
  const live = t => t < STOP - 1e-6 || t >= BACK - 1e-6;
  const drop = t => t >= BACK && t < 20;
  const kick = { type: 'sub', f: 52, harmonics: 0.35, dur: 0.36, gain: 0.9, env: [[0, 0], [0.003, 1], [0.09, 0.55], [0.36, 0]] };
  const click = { type: 'noise', color: 'white', dur: 0.025, gain: 0.35, filter: { type: 'highpass', f: 2500, q: 0.7 }, env: [[0, 1], [0.025, 0]] };
  const hat = { type: 'noise', color: 'white', dur: 0.06, gain: 0.5, filter: { type: 'highpass', f: 7000, q: 0.8 }, env: [[0, 1], [0.06, 0]] };
  const clap = { type: 'noise', color: 'pink', dur: 0.2, gain: 0.8, filter: { type: 'bandpass', f: 1500, q: 1.1 }, env: [[0, 0], [0.002, 1], [0.012, 0.3], [0.016, 0.9], [0.2, 0]] };
  const crash = { type: 'noise', color: 'white', dur: 1.8, gain: 0.45, filter: { type: 'highpass', f: 4000, q: 0.6 }, env: [[0, 1], [0.3, 0.45], [1.8, 0]] };
  const boom = { type: 'sub', f: 41, harmonics: 0.2, dur: 1.4, gain: 1, env: [[0, 0], [0.004, 1], [1.4, 0]] };
  const bass = { type: 'additive', f: 100, partials: [1, 0.7, 0.45, 0.3, 0.18], dur: 0.42, gain: 0.7, env: { attack: 0.006, decay: 0.2, sustain: 0.55, release: 0.08 } };
  const note = { type: 'additive', f: 100, partials: [1, 0.35, 0.12, 0.05], dur: 2.1, gain: 0.32, env: { attack: 0.35, decay: 0.6, sustain: 0.7, release: 0.5 } };
  const stab = { type: 'additive', f: 100, partials: [1, 0.6, 0.4, 0.3, 0.2, 0.12], dur: 0.3, gain: 0.4, env: { attack: 0.004, decay: 0.12, sustain: 0.3, release: 0.1 } };
  const cues = [];
  const at = (t, synth, gain, extra) => live(t) && cues.push(Object.assign({ at: +t.toFixed(4), synth, gain }, extra || {}));
  for (let b = 0; b < 48; b++) {
    const t = b * B,
      bar = Math.floor(t / BAR),
      beat = b % 4,
      r = ROOT[bar % 4];
    const lift = drop(t) ? 1 : bar >= 4 && bar <= 5 ? 0.72 : bar >= 2 && bar <= 3 ? 0.6 : 0.48; // the climb to the drop
    at(t, kick, lift);
    at(t, click, 0.5 * lift);
    at(t + B / 2, hat, 0.42 * lift, { pan: 0.25 });
    if (drop(t)) {
      at(t + B / 4, hat, 0.16, { pan: -0.2 });
      at(t + (3 * B) / 4, hat, 0.16, { pan: -0.2 });
    }
    // the bass: half notes in the opening and the close, eighths in bars 2–5 and the drop
    const eighths = (bar >= 2 && bar <= 5) || drop(t);
    if (eighths) {
      at(t, bass, drop(t) ? 0.85 : 0.7, { rate: r / 100 });
      at(t + B / 2, bass, drop(t) ? 0.6 : 0.45, { rate: (r * (beat === 3 ? 1.5 : 2)) / 100 });
    } else if (beat === 0 || beat === 2) at(t, bass, 0.7, { rate: r / 100 });
    // the backbeat from bar 4
    if ((bar === 4 || drop(t)) && (beat === 1 || beat === 3)) at(t, clap, drop(t) ? 0.75 : 0.55);
    // stabs on the and of 2 and 4 in the drop
    if (drop(t) && (beat === 1 || beat === 3))
      CHORD[bar % 4].forEach((f, k) => at(t + B / 2, stab, 0.18, { rate: (f * 2) / 100, pan: [-0.4, -0.15, 0.15, 0.4][k] }));
  }
  // the pad: one chord a bar (none in bar 5: the roll and the silence)
  for (let bar = 0; bar < 12; bar++) {
    const t = bar * BAR;
    if (bar === 5) continue;
    CHORD[bar % 4].forEach((f, k) => at(t, note, drop(t) ? 0.34 : 0.26, { rate: f / 100, pan: [-0.5, -0.2, 0.2, 0.5][k] }));
  }
  // the roll into the stop: sixteenth claps rising
  for (let k = 0; k < 3; k++) at(10 + k * 0.25, clap, 0.3 + k * 0.15);
  // the drop
  at(BACK, boom, 1);
  at(BACK, crash, 0.8);
  Reel.video({
    autoSfx: false,
    mix: { music: 0, fx: 1.5, bed: 1, mute: [[STOP, BACK, 'all']] },
    sound: {
      beds: [{ id: 'climb', synth: { type: 'swell', f: 73.42, notes: [1, 1.5, 2, 3], from: 180, to: 5200, curve: 2.2, release: 0.01 }, from: 8, to: STOP, gain: 0.9 },
        // the pickup into the wrap: a short swell that peaks on the last sample, so the loop's end runs into its first kick
        { id: 'wrap', synth: { type: 'swell', f: 65.41, notes: [1, 1.5, 2], from: 300, to: 3600, curve: 2.5, release: 0.004 }, from: 22.5, to: 24, gain: 0.8 }],
      cues,
    },
    scenes: [{ bg: 'night', title: 'Pulse — the score' }],
  });
})();
