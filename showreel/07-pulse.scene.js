//@title Pulse
//@bg #141a36
//@ui #fffaf2
//@style papercut
//@fonts default
//@texture static
//@deliver tiktok
//@loop on
//@music mood=tense file=07-pulse.score.ogg
//@beats 07-pulse.beats.json
//@analysis 07-pulse.audio.json
//@durations 4, 6, 2, 8, 4
//
// Production 07 of the showreel — the audio-reactive piece. No narration: the score is the only voice.
//
// THESIS: the land is made of the last two seconds of sound — every paper hill is the music a beat ago, the near one is
// now — and when the music stops, gravity stops with it.
//
// The score is showreel/score/07-pulse-score.scene.js: sound-design data only (Reel.synth sub kicks, filtered-noise hats
// and claps, additive bass, pad and stabs, a swell), bounced by showreel/score/bounce.py into 07-pulse.score.ogg — a
// seamless 24 s loop, 12 bars of 120 BPM. `reely beats` measured its grid (07-pulse.beats.json), `reely analyze` its
// per-frame level, bands and waveform (07-pulse.audio.json). Everything on screen is read from those two files:
//   · the hills: Reel.reactive.wave of the mix, two seconds wide, each layer one beat older than the one in front of it
//     (they scroll left as the sound arrives at the right edge), smoothed and cut out of paper;
//   · the moon: thrown up by every kick (it touches down on each beat of the grid, S.beatPhase) as high as the bass of
//     that beat was loud, squashed on landing;
//   · the stars: the hats (the high band) make them flare;
//   · the drop: the camera shakes on the bass (react.camera), the colours turn hot.
// Every cut is a hard cut on a bar line or a beat ('@beat' anchors check it below), the wrap included.
//
// THE REWIND MOMENT (10.75 s, scene 3): on the and of beat 2 the score stops dead for 1.25 s — a real digital silence —
// and react.world.freeze holds the frame: the moon hangs at the top of its arc, the hills stop mid-heave. The drop on
// 12.0 s slams it down. The silence is on an off-beat on purpose: on the beat the moon would be on the ground.
(function () {
  'use strict';
  const BEAT = 0.5,
    LAYERS = 5, // hills, near (0, now) to far (4, four beats ago)
    COLS = 96, // columns of waveform per hill (two seconds: one stored column each)
    SPAN = 2,
    BALL_X = 700,
    R = 66;
  const LOOK = {
    night: { sky: ['#0e1230', '#283063'], hills: ['#46549a', '#161a3a'], moon: '#f6e7c1', shade: '#d9c08f', star: '#fffaf2' },
    breath: { sky: ['#160f2c', '#3e2a5e'], hills: ['#6a4a8e', '#1b1236'], moon: '#fff1c9', shade: '#e2c48a', star: '#fffaf2' },
    hot: { sky: ['#2a0a24', '#b23a3a'], hills: ['#f0704a', '#3a0c2a'], moon: '#ffd27a', shade: '#f3a712', star: '#fff3c4' },
  };
  const hex = c => [1, 3, 5].map(k => parseInt(c.slice(k, k + 2), 16));
  const mixc = (a, b, k) => {
    const A = hex(a),
      B = hex(b);
    return 'rgb(' + A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',') + ')';
  };
  // a smoothed envelope of the mix's waveform over [T - SPAN, T]: 0…1 per column
  function ridge(T) {
    const w = Reel.reactive.wave(T, COLS, 'mix', SPAN),
      raw = new Float32Array(COLS),
      out = new Float32Array(COLS);
    for (let j = 0; j < COLS; j++) raw[j] = Math.max(0, (w[2 * j + 1] - w[2 * j]) / 2);
    for (let j = 0; j < COLS; j++) {
      let s = 0,
        n = 0;
      for (let d = -3; d <= 3; d++) {
        const k = j + d;
        if (k >= 0 && k < COLS) {
          const g = 4 - Math.abs(d);
          s += raw[k] * g;
          n += g;
        }
      }
      out[j] = s / n;
    }
    return out;
  }
  // where a hill is: its base line and its height, far ones smaller and higher up the frame
  const base = i => 1500 - i * 125;
  const tall = i => 560 * Math.pow(0.82, i);
  const yOf = (env, i, x) => {
    const u = Math.max(0, Math.min(COLS - 1, ((x + 60) / 1200) * (COLS - 1))),
      k = Math.floor(u),
      f = u - k,
      v = env[k] + (env[Math.min(COLS - 1, k + 1)] - env[k]) * f;
    return base(i) - tall(i) * v;
  };
  // the moon's height above the ground: one throw per beat, as high as that beat's bass
  function hop(S) {
    const b = Reel.beats.at(S.T),
      t0 = S.T - b.phase * BEAT,
      bass = Reel.reactive.band(t0 + 0.04, 'bass', 'mix'),
      H = 200 + 420 * bass,
      ph = b.phase;
    return { y: H * 4 * ph * (1 - ph), squash: Math.exp(-ph * 14) * Math.min(1, bass * 1.6) };
  }

  function world(ctx, S, name, close) {
    const L = LOOK[name];
    // the sky: a sheet of dark paper
    const g = ctx.createLinearGradient(0, 0, 0, 1920);
    g.addColorStop(0, L.sky[0]);
    g.addColorStop(1, L.sky[1]);
    ctx.fillStyle = g;
    ctx.fillRect(-200, -200, 1480, 2320);
    // the stars: paper flecks that flare with the hats
    const hi = S.audio.band('high'),
      rs = S.rng('stars');
    ctx.fillStyle = L.star;
    for (let k = 0; k < 46; k++) {
      const x = rs.range(40, 1040),
        y = rs.range(540, 980),
        r = rs.range(2.5, 6),
        on = rs() < 0.5 ? hi : 1 - 0.4 * hi;
      if (close && y < 860) continue; // the close-up of scene 3 would lift these into the title
      ctx.globalAlpha = 0.35 + 0.65 * on;
      ctx.beginPath();
      ctx.arc(x, y, r * (0.8 + 0.9 * on * on), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // the hills, far to near: each the sound one beat earlier than the one in front of it
    const envs = [];
    for (let i = LAYERS - 1; i >= 0; i--) {
      const env = (envs[i] = ridge(S.T - i * BEAT));
      ctx.save();
      ctx.shadowColor = 'rgba(8,4,20,0.55)';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 10;
      ctx.fillStyle = mixc(L.hills[0], L.hills[1], 1 - i / (LAYERS - 1));
      ctx.beginPath();
      ctx.moveTo(-80, 2100);
      for (let x = -80; x <= 1160; x += 10) ctx.lineTo(x, yOf(env, i, x) + Math.sin(x * 0.31 + i * 7) * 1.6);
      ctx.lineTo(1160, 2100);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // the torn white rim along the top of each sheet
      ctx.strokeStyle = 'rgba(255,250,242,' + (0.18 + 0.05 * (LAYERS - i)) + ')';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let x = -80; x <= 1160; x += 10) {
        const y = yOf(env, i, x) + Math.sin(x * 0.31 + i * 7) * 1.6;
        x === -80 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // the moon, riding the near hill
    const ground = yOf(envs[0], 0, BALL_X),
      h = hop(S),
      sq = h.squash * 0.26,
      cy = ground - R * (1 - sq) - h.y + 6;
    ctx.save();
    ctx.fillStyle = 'rgba(8,4,20,' + (0.4 * Math.max(0, 1 - h.y / 500)) + ')';
    ctx.beginPath();
    ctx.ellipse(BALL_X, ground + 4, R * (1.1 - h.y / 900), 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(BALL_X, cy);
    ctx.scale(1 + sq, 1 - sq);
    ctx.shadowColor = 'rgba(8,4,20,0.5)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 9;
    ctx.fillStyle = L.moon;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = L.shade;
    ctx.beginPath();
    ctx.arc(0, 0, R, -1.1, 1.9);
    ctx.arc(R * 0.42, -R * 0.12, R * 0.78, 1.9, -1.1, true);
    ctx.fill();
    ctx.restore();
    S.mark('figure', BALL_X - R * 1.3, cy - R * 1.3, R * 2.6, R * 2.6);
    return { ground, envs };
  }

  // the paper tags of scene 2: where now is, and how old the far hill is
  const tags = (ctx, S, w) => {
    const k = S.seg('@beat#3', '@beat#4', 'outBack');
    if (k <= 0) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, k * 2);
    S.text(ctx, 'now', 850, Math.min(1290, yOf(w.envs[0], 0, 850) - 50), { size: 44, align: 'center', plate: true, k });
    S.text(ctx, 'four beats ago', 300, yOf(w.envs[4], 4, 300) - 50, { size: 40, align: 'center', plate: true, k: S.seg('@beat#5', '@beat#6', 'outBack') });
    ctx.restore();
  };

  Reel.video({
    autoSfx: false,
    react: { world: { freeze: 'silence', threshold: -50, min: 0.5 } },
    scenes: [
      {
        bg: 'night',
        title: { text: 'Hear the *land*', at: 0 },
        transition: { type: 'cut' },
        decor: false,
        draw: (ctx, S) => world(ctx, S, 'night'),
      },
      {
        bg: 'night',
        title: { text: 'Every hill is a *beat* ago', at: 0 },
        transition: { type: 'cut' },
        decor: false,
        camera: [['@start', { zoom: 1.06, y: 1000 }], ['@end', { zoom: 1, y: 960 }, 'ioSine']],
        draw: (ctx, S) => tags(ctx, S, world(ctx, S, 'night')),
      },
      {
        bg: 'night',
        title: { text: 'Hold your *breath*', at: 0 },
        transition: { type: 'cut' },
        decor: false,
        camera: [['@start', { zoom: 1.3, x: 680, y: 1010 }], ['@end', { zoom: 1.42, x: 690, y: 990 }, 'linear']],
        draw: (ctx, S) => world(ctx, S, 'breath', true),
      },
      {
        bg: 'night',
        title: { text: '*Drop*', at: 0 },
        transition: { type: 'cut' },
        decor: false,
        react: { camera: { shake: 'bass', amount: 0.35 } },
        draw: (ctx, S) => world(ctx, S, 'hot'),
      },
      {
        bg: 'night',
        title: { text: 'And *again*', at: 0 },
        transition: { type: 'cut' },
        decor: false,
        camera: [['@start', { zoom: 1.12, y: 1040 }], ['@bar#2', { zoom: 1, y: 960 }, 'ioSine']],
        draw: (ctx, S) => world(ctx, S, 'night'),
      },
    ],
  });
})();
