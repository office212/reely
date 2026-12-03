/*!
 * audio.js — Reel sound engine (Web Audio, fully synthesised, zero audio files)
 * ─────────────────────────────────────────────────────────────────────────────
 *   clock      AudioContext time is the master clock. play / pause / seek keep
 *              picture and sound in lockstep; seek cancels and reschedules.
 *   scheduler  look-ahead pattern: a 25 ms tick schedules everything that
 *              starts inside the next 120 ms at its exact sample time.
 *   timeline   ONE sorted event list (effects, pads, arpeggios, sub, stingers)
 *              is the single source of truth. The live scheduler and the
 *              OfflineAudioContext bounce both read it, so the recorded file
 *              is the same mix you hear in the player.
 *   mix        fx + music → duck (narration sidechain) → glue compressor →
 *              loudness gain → limiter → soft clip. Narration has its own bus.
 *   loudness   ITU-R BS.1770 integrated loudness, normalised to −16 LUFS, with
 *              a look-ahead true-peak limiter (4× oversampled) on the bounce.
 * All noise, jitter and "random" choices come from seeded generators.
 */
(function (root) {
  'use strict';
  const Reel = (root.Reel = root.Reel || {});
  const { clamp, lerp, rng, seedOf, TAU } = Reel;
  const TICK_MS = 25,
    HORIZON = 0.12,
    TARGET_LUFS = -16,
    CEILING_DB = -1;
  const dB = v => Math.pow(10, v / 20),
    toDb = v => 20 * Math.log10(Math.max(v, 1e-9));
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  // ══════════════════════════ music theory ══════════════════════════════════
  const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
  // prettier-ignore
  const SCALES = {
    major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
    mixolydian: [0, 2, 4, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11],
  };
  // Chord shapes as stacked scale steps above the root degree.
  const CHORDS = { triad: [0, 2, 4], maj7: [0, 2, 4, 6], add9: [0, 2, 4, 8], sus2: [0, 1, 4], sus: [0, 3, 4], power: [0, 4, 7] };
  const degree = (scale, n) => scale[((n % 7) + 7) % 7] + 12 * Math.floor(n / 7);
  /**
   * Mood presets. prog = scale degrees, one chord per bar. Each mood sets the
   * pad colour, filter movement, arpeggio behaviour, sub and reverb depth.
   */
  // prettier-ignore
  const MOODS = {
    dreamy:  { scale: 'lydian',   tempo: 60,  prog: [1, 5, 6, 4], chord: 'add9',  pad: 1.3,  cutoff: 1700, lfo: 0.9, attack: 1.4,  wave: 'soft',   sub: 0.17, pulse: 0, reverb: 0.5,  arp: { rate: 2, pattern: 'updown', gain: 0.62, oct: 1, prob: 0.8 } },
    playful: { scale: 'major',    tempo: 120, prog: [1, 4, 5, 4], chord: 'triad', pad: 0.9,  cutoff: 2600, lfo: 0.5, attack: 0.25, wave: 'bright', sub: 0.15, pulse: 0, reverb: 0.25, arp: { rate: 2, pattern: 'bounce', gain: 0.65, oct: 1, prob: 0.95 } },
    tense:   { scale: 'phrygian', tempo: 90,  prog: [1, 2, 1, 7], chord: 'sus',   pad: 1.1,  cutoff: 950,  lfo: 1.4, attack: 0.6,  wave: 'dark',   sub: 0.3,  pulse: 2, reverb: 0.35, arp: { rate: 2, pattern: 'pulse',  gain: 0.52, oct: 0, prob: 1 } },
    wonder:  { scale: 'lydian',   tempo: 90,  prog: [1, 2, 6, 5], chord: 'maj7',  pad: 1.25, cutoff: 2400, lfo: 1.0, attack: 0.9,  wave: 'soft',   sub: 0.18, pulse: 0, reverb: 0.45, arp: { rate: 2, pattern: 'up',     gain: 0.78, oct: 1, prob: 0.85 } },
    calm:    { scale: 'major',    tempo: 60,  prog: [1, 4, 1, 5], chord: 'sus2',  pad: 1.2,  cutoff: 1500, lfo: 0.6, attack: 1.8,  wave: 'soft',   sub: 0.15, pulse: 0, reverb: 0.5,  arp: { rate: 1, pattern: 'up',     gain: 0.5,  oct: 1, prob: 0.5 } },
  };

  // ══════════════════════════ synthesis helpers ═════════════════════════════
  /** Envelope: [[dt, value, exp?], …] relative to t. */
  function env(param, t, pts) {
    param.setValueAtTime(pts[0][1], Math.max(0, t + pts[0][0]));
    for (let i = 1; i < pts.length; i++) {
      const at = Math.max(0, t + pts[i][0]);
      if (pts[i][2]) param.exponentialRampToValueAtTime(Math.max(1e-4, pts[i][1]), at);
      else param.linearRampToValueAtTime(pts[i][1], at);
    }
  }
  /** Sampled automation curve: f(u 0..1) over dur seconds. */
  function curve(param, t, dur, n, f) {
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) c[i] = f(i / (n - 1));
    param.setValueCurveAtTime(c, Math.max(0, t), dur);
  }
  const noiseCache = new Map();
  /** Seeded noise beds (white, pink, brown), 2 s each, shared per sample rate. */
  function noiseData(sr) {
    let d = noiseCache.get(sr);
    if (d) return d;
    const n = Math.floor(sr * 2),
      r = rng(seedOf('noise', sr)),
      white = new Float32Array(n),
      pink = new Float32Array(n),
      brown = new Float32Array(n);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      br = 0;
    for (let i = 0; i < n; i++) {
      const w = r() * 2 - 1;
      white[i] = w;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913; // Paul Kellet's economy pink filter
      pink[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
      br = (br + 0.02 * w) / 1.02;
      brown[i] = br * 3.2;
    }
    noiseCache.set(sr, (d = { white, pink, brown }));
    return d;
  }
  /** Synthetic room: decaying, progressively darker stereo noise + early reflections. */
  function impulse(ctx, seconds, seed) {
    const sr = ctx.sampleRate,
      n = Math.floor(sr * seconds),
      buf = ctx.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch),
        r = rng(seedOf('ir', seed, ch));
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const u = i / n,
          k = 0.25 + 0.7 * u;
        lp += (r() * 2 - 1 - lp) * (1 - k);
        d[i] = lp * Math.pow(1 - u, 2.6) * (i < sr * 0.004 ? i / (sr * 0.004) : 1);
      }
      for (let e = 0; e < 7; e++) {
        const at = Math.floor(sr * (0.011 + r() * 0.07));
        d[at] += (r() < 0.5 ? -1 : 1) * (0.5 - e * 0.05);
      }
    }
    return buf;
  }

  /**
   * Build the full signal graph on any BaseAudioContext (live or offline).
   *   fx ─ tone ─┐
   *   music ─────┼─ duck ─┐
   *   reverb ────┘        ├─ glue ─ norm ─ [limiter ─ clip] ─ master ─ out
   *   voice ─ hp ─ presence ─ comp ┘
   */
  function makeGraph(ctx, S, offline) {
    const g = { ctx, offline, live: new Set(), voices: [], cur: null };
    const G = (g.gain = v => {
      const n = ctx.createGain();
      n.gain.value = v;
      return n;
    });
    g.filter = (type, f, q, gain) => {
      const n = ctx.createBiquadFilter();
      n.type = type;
      n.frequency.value = f;
      n.Q.value = q == null ? 0.7 : q;
      if (gain) n.gain.value = gain;
      return n;
    };
    g.pan = v => {
      const n = ctx.createStereoPanner();
      n.pan.value = clamp(v || 0, -1, 1);
      return n;
    };
    g.link = (...n) => {
      for (let i = 0; i < n.length - 1; i++) {
        n[i].connect(n[i + 1]);
        if (g.cur && g.buses.has(n[i + 1])) g.cur.exits.push([n[i], n[i + 1]]); // where this voice joins the mix
      }
      return n[n.length - 1];
    };
    g.track = src => {
      if (!offline) {
        g.live.add(src);
        src.onended = () => g.live.delete(src);
      }
      return src;
    };
    g.osc = (type, f, t, end) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = Math.min(f, ctx.sampleRate * 0.49);
      o.start(Math.max(0, t));
      o.stop(Math.max(0.01, end));
      if (g.cur && end > g.cur.end) g.cur.end = end;
      return g.track(o);
    };
    const nd = noiseData(ctx.sampleRate);
    g.buffers = {};
    for (const k in nd) {
      const b = ctx.createBuffer(1, nd[k].length, ctx.sampleRate);
      b.getChannelData(0).set(nd[k]);
      g.buffers[k] = b;
    }
    g.noise = (kind, t, end, r, rate) => {
      const s = ctx.createBufferSource();
      s.buffer = g.buffers[kind];
      s.loop = true;
      if (rate) s.playbackRate.value = rate;
      s.start(Math.max(0, t), (r ? r() : 0.3) * 1.5);
      s.stop(Math.max(0.01, end));
      if (g.cur && end > g.cur.end) g.cur.end = end;
      return g.track(s);
    };

    const mix = S.mix,
      pal = S.palette;
    g.fx = G(mix.fx);
    g.music = G(mix.music);
    g.voice = G(mix.voice);
    g.duck = G(1);
    g.norm = G(S.normGain || 1);
    g.master = G(mix.master);
    g.out = G(offline ? 1 : 0);
    g.link(g.fx, g.filter('highshelf', 3500, 0.7, pal.tone || 0), g.duck);
    g.music.connect(g.duck);
    g.revIn = G(1);
    const conv = ctx.createConvolver();
    conv.buffer = impulse(ctx, pal.reverb.size || 1.6, S.seed);
    g.link(g.revIn, conv, G((pal.reverb.wet == null ? 0.2 : pal.reverb.wet) * 2.2), g.duck);
    // tempo-synced feedback delay for bells and arpeggios
    g.delayIn = G(1);
    const dl = ctx.createDelay(2),
      fb = G(0.34),
      dlp = g.filter('lowpass', 2400, 0.5);
    dl.delayTime.value = S.beat * 0.75;
    g.link(g.delayIn, dl, dlp, fb, dl);
    g.link(dlp, G(0.55), g.music);
    g.buses = new Set([g.fx, g.music, g.revIn, g.delayIn]); // every voice ends in one or more of these
    g.glue = ctx.createDynamicsCompressor();
    g.glue.threshold.value = -20;
    g.glue.knee.value = 14;
    g.glue.ratio.value = 2.2;
    g.glue.attack.value = 0.025;
    g.glue.release.value = 0.28;
    g.duck.connect(g.glue);
    const vc = ctx.createDynamicsCompressor();
    vc.threshold.value = -22;
    vc.knee.value = 8;
    vc.ratio.value = 3;
    vc.attack.value = 0.004;
    vc.release.value = 0.16;
    g.link(g.voice, g.filter('highpass', 80, 0.7), g.filter('peaking', 3200, 0.9, 2.5), vc, g.glue);
    g.link(g.glue, g.norm);
    if (offline)
      g.norm.connect(g.master); // the bounce is normalised and limited sample-exactly afterwards
    else {
      const lim = ctx.createDynamicsCompressor(),
        clip = ctx.createWaveShaper(),
        c = new Float32Array(2049),
        ceil = dB(CEILING_DB);
      lim.threshold.value = -4;
      lim.knee.value = 0;
      lim.ratio.value = 20;
      lim.attack.value = 0.002;
      lim.release.value = 0.09;
      for (let i = 0; i < c.length; i++) {
        const x = (i / 1024 - 1) * 1.5;
        c[i] = Math.tanh(x / ceil) * ceil;
      } // never exceeds the ceiling
      clip.curve = c;
      clip.oversample = '4x';
      const pre = G(1 / 1.5);
      g.link(g.norm, lim, pre, clip, g.master);
    }
    g.link(g.master, g.out, ctx.destination);
    return g;
  }
  /** Channel strip for one sound: gain → pan → bus, optional reverb send. */
  function strip(g, o, rev, bus) {
    const a = g.gain(o.gain == null ? 1 : o.gain),
      p = g.pan(o.pan);
    g.link(a, p, bus || g.fx);
    if (rev) g.link(p, g.gain(rev), g.revIn);
    a.pan = p.pan;
    return a;
  }
  /** Tiny filtered-noise transient. */
  function tick(g, t, out, gain, r, hp, dur) {
    const d = dur || 0.006,
      n = g.noise('white', t, t + d + 0.02, r),
      f = g.filter('highpass', hp || 4000, 0.7),
      a = g.gain(0);
    env(a.gain, t, [
      [0, gain],
      [d, 0.0001, 1],
    ]);
    g.link(n, f, a, out);
  }
  /** Sine/triangle ping with exponential decay — the bell, chime and pluck voice. */
  function ping(g, t, f, gain, dur, out, type) {
    const o = g.osc(type || 'sine', f, t, t + dur + 0.05),
      a = g.gain(0);
    env(a.gain, t, [
      [0, 0],
      [0.004, gain],
      [dur, 0.0001, 1],
    ]);
    g.link(o, a, out);
    return o;
  }

  // ══════════════════════════ effect library ════════════════════════════════
  // FX.name(g, t, o, r):  g graph · t context time · o {pitch, gain, pan} · r seeded rng
  const FX = {
    whoosh(g, t, o, r) {
      const p = o.pitch || 1,
        d = 0.62 / Math.sqrt(p),
        out = strip(g, o, 0.12),
        n = g.noise('white', t, t + d + 0.1, r),
        bp = g.filter('bandpass', 400, 1.1),
        a = g.gain(0),
        dir = r.sign(),
        c = o.pan || 0;
      env(bp.frequency, t, [
        [0, 320 * p],
        [d * 0.5, 2600 * p, 1],
        [d, 520 * p, 1],
      ]);
      env(a.gain, t, [
        [0, 0],
        [d * 0.45, 0.9],
        [d, 0],
      ]);
      env(out.pan, t, [
        [0, clamp(c - 0.6 * dir, -1, 1)],
        [d, clamp(c + 0.6 * dir, -1, 1)],
      ]);
      g.link(n, bp, a, out);
    },
    pop(g, t, o, r) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.06),
        s = g.osc('sine', 560 * p, t, t + 0.2),
        a = g.gain(0);
      env(s.frequency, t, [
        [0, 560 * p],
        [0.08, 170 * p, 1],
      ]);
      env(a.gain, t, [
        [0, 0],
        [0.004, 0.9],
        [0.13, 0.0001, 1],
      ]);
      g.link(s, a, out);
      tick(g, t, out, 0.22, r);
    },
    plop(g, t, o, r) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.2),
        s = g.osc('sine', 300 * p, t, t + 0.25),
        a = g.gain(0);
      env(s.frequency, t, [
        [0, 290 * p],
        [0.055, 760 * p, 1],
        [0.16, 560 * p, 1],
      ]);
      env(a.gain, t, [
        [0, 0],
        [0.006, 0.8],
        [0.17, 0.0001, 1],
      ]);
      g.link(s, a, out);
      ping(g, t, 118 * p, 0.3, 0.07, out);
    },
    chime(g, t, o) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.5);
      [
        [1, 0.6, 1.7],
        [2.76, 0.3, 1.2],
        [5.4, 0.16, 0.75],
        [8.93, 0.08, 0.45],
      ].forEach(([m, a, d]) => ping(g, t, 880 * p * m, a, d, out));
    },
    sparkle(g, t, o, r) {
      const p = o.pitch || 1,
        set = [0, 2, 4, 7, 9, 12, 14, 16];
      for (let i = 0; i < 8; i++) {
        const out = strip(
          g,
          { gain: (o.gain == null ? 1 : o.gain) * r.range(0.25, 0.55), pan: clamp((o.pan || 0) + r.range(-0.7, 0.7), -1, 1) },
          0.4,
        );
        ping(g, t + i * 0.055 + r() * 0.03, 2093 * p * Math.pow(2, r.pick(set) / 12), 1, r.range(0.18, 0.34), out);
      }
    },
    thud(g, t, o, r) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.08),
        s = g.osc('sine', 120 * p, t, t + 0.45),
        a = g.gain(0),
        n = g.noise('brown', t, t + 0.14, r),
        lp = g.filter('lowpass', 220, 0.7),
        na = g.gain(0);
      env(s.frequency, t, [
        [0, 125 * p],
        [0.16, 42 * p, 1],
      ]);
      env(a.gain, t, [
        [0, 0],
        [0.005, 1],
        [0.34, 0.0001, 1],
      ]);
      env(na.gain, t, [
        [0, 0.7],
        [0.09, 0.0001, 1],
      ]);
      g.link(s, a, out);
      g.link(n, lp, na, out);
    },
    rumble(g, t, o, r) {
      const p = o.pitch || 1,
        d = 2.3,
        out = strip(g, o, 0.15),
        n = g.noise('brown', t, t + d + 0.1, r),
        lp = g.filter('lowpass', 95 * p, 0.9),
        a = g.gain(0),
        s = g.osc('sine', 39 * p, t, t + d + 0.1),
        sa = g.gain(0);
      env(a.gain, t, [
        [0, 0],
        [0.5, 1],
        [1.1, 0.8],
        [d, 0],
      ]);
      env(sa.gain, t, [
        [0, 0],
        [0.4, 0.5],
        [d, 0],
      ]);
      g.link(n, lp, a, out);
      g.link(s, sa, out);
    },
    riser(g, t, o, r) {
      const p = o.pitch || 1,
        d = 1.1,
        out = strip(g, o, 0.2),
        n = g.noise('white', t, t + d + 0.1, r),
        bp = g.filter('bandpass', 300, 1.6),
        a = g.gain(0),
        s = g.osc('sawtooth', 110 * p, t, t + d + 0.1),
        lp = g.filter('lowpass', 500, 2),
        sa = g.gain(0);
      env(bp.frequency, t, [
        [0, 220 * p],
        [d, 6200 * p, 1],
      ]);
      env(a.gain, t, [
        [0, 0.0001],
        [d, 0.8, 1],
        [d + 0.04, 0],
      ]);
      env(s.frequency, t, [
        [0, 110 * p],
        [d, 440 * p, 1],
      ]);
      env(lp.frequency, t, [
        [0, 300],
        [d, 3200, 1],
      ]);
      env(sa.gain, t, [
        [0, 0.0001],
        [d, 0.22, 1],
        [d + 0.04, 0],
      ]);
      g.link(n, bp, a, out);
      g.link(s, lp, sa, out);
    },
    downriser(g, t, o, r) {
      const p = o.pitch || 1,
        d = 0.75,
        out = strip(g, o, 0.2),
        n = g.noise('white', t, t + d + 0.1, r),
        bp = g.filter('bandpass', 5000, 1.4),
        a = g.gain(0),
        s = g.osc('sine', 700 * p, t, t + d + 0.1),
        sa = g.gain(0);
      env(bp.frequency, t, [
        [0, 5200 * p],
        [d, 180 * p, 1],
      ]);
      env(a.gain, t, [
        [0, 0],
        [0.03, 0.75],
        [d, 0.0001, 1],
      ]);
      env(s.frequency, t, [
        [0, 720 * p],
        [d, 90 * p, 1],
      ]);
      env(sa.gain, t, [
        [0, 0],
        [0.03, 0.25],
        [d, 0.0001, 1],
      ]);
      g.link(n, bp, a, out);
      g.link(s, sa, out);
    },
    click(g, t, o, r) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.04);
      tick(g, t, out, 0.6, r, 3000 * p, 0.005);
      ping(g, t, 2400 * p, 0.3, 0.014, out);
    },
    boing(g, t, o) {
      const p = o.pitch || 1,
        d = 0.85,
        out = strip(g, o, 0.1),
        s = g.osc('triangle', 190 * p, t, t + d + 0.1),
        a = g.gain(0);
      curve(s.frequency, t, d, 96, u => 190 * p * (1 + 0.62 * Math.exp(-u * 4.2) * Math.sin(u * d * 7.5 * TAU)));
      env(a.gain, t, [
        [0, 0],
        [0.006, 0.85],
        [d, 0.0001, 1],
      ]);
      g.link(s, a, out);
    },
    splash(g, t, o, r) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.3),
        n = g.noise('white', t, t + 0.65, r),
        bp = g.filter('bandpass', 2000, 0.7),
        a = g.gain(0);
      env(bp.frequency, t, [
        [0, 2400 * p],
        [0.5, 520 * p, 1],
      ]);
      env(a.gain, t, [
        [0, 0],
        [0.012, 0.9],
        [0.55, 0.0001, 1],
      ]);
      g.link(n, bp, a, out);
      for (let i = 0; i < 3; i++)
        FX.plop(
          g,
          t + 0.16 + i * 0.09 + r() * 0.05,
          { pitch: p * r.range(1.1, 1.7), gain: (o.gain == null ? 1 : o.gain) * 0.4, pan: clamp((o.pan || 0) + r.range(-0.5, 0.5), -1, 1) },
          r,
        );
    },
    zap(g, t, o, r) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.12),
        s = g.osc('sawtooth', 1800 * p, t, t + 0.3),
        hp = g.filter('highpass', 500, 0.7),
        a = g.gain(0);
      env(s.frequency, t, [
        [0, 1900 * p],
        [0.18, 170 * p, 1],
      ]);
      env(a.gain, t, [
        [0, 0],
        [0.003, 0.55],
        [0.22, 0.0001, 1],
      ]);
      g.link(s, hp, a, out);
      tick(g, t, out, 0.35, r, 5000, 0.03);
    },
    heartbeat(g, t, o, r) {
      FX.thud(g, t, { pitch: (o.pitch || 1) * 0.9, gain: o.gain, pan: o.pan }, r);
      FX.thud(g, t + 0.27, { pitch: (o.pitch || 1) * 0.76, gain: (o.gain == null ? 1 : o.gain) * 0.72, pan: o.pan }, r);
    },
    shutter(g, t, o, r) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.05),
        n = g.noise('white', t + 0.012, t + 0.09, r),
        bp = g.filter('bandpass', 3200 * p, 1.2),
        a = g.gain(0);
      env(a.gain, t + 0.012, [
        [0, 0],
        [0.004, 0.4],
        [0.05, 0.0001, 1],
      ]);
      g.link(n, bp, a, out);
      tick(g, t, out, 0.7, r, 2500 * p, 0.004);
      tick(g, t + 0.078, out, 0.5, r, 1800 * p, 0.005);
      ping(g, t + 0.078, 900 * p, 0.2, 0.03, out);
    },
    // ── signature sets ──────────────────────────────────────────────────────
    paperRustle(g, t, o, r) {
      const p = o.pitch || 1,
        d = 0.5,
        out = strip(g, o, 0.1),
        n = g.noise('pink', t, t + d + 0.05, r),
        bp = g.filter('bandpass', 3800 * p, 0.8),
        hp = g.filter('highpass', 900, 0.7),
        a = g.gain(0),
        k = Array.from({ length: 40 }, () => (r() < 0.45 ? r() : r() * 0.12));
      curve(a.gain, t, d, 40, u => k[Math.min(39, Math.floor(u * 40))] * Math.sin(u * Math.PI) * 1.6);
      g.link(n, bp, hp, a, out);
    },
    paperTear(g, t, o, r) {
      const p = o.pitch || 1,
        d = 0.75,
        out = strip(g, o, 0.12),
        n = g.noise('white', t, t + d + 0.05, r),
        bp = g.filter('bandpass', 2600, 0.9),
        a = g.gain(0),
        k = Array.from({ length: 64 }, () => 0.45 + r() * 0.55);
      env(bp.frequency, t, [
        [0, 2900 * p],
        [d, 950 * p, 1],
      ]);
      curve(a.gain, t, d, 64, u => k[Math.min(63, Math.floor(u * 64))] * Math.pow(Math.sin(Math.min(1, u * 1.15) * Math.PI), 0.6) * 0.9);
      g.link(n, bp, a, out);
    },
    brushDab(g, t, o, r) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.16),
        n = g.noise('pink', t, t + 0.22, r),
        lp = g.filter('lowpass', 1300 * p, 0.6),
        a = g.gain(0);
      env(a.gain, t, [
        [0, 0],
        [0.016, 0.9],
        [0.17, 0.0001, 1],
      ]);
      g.link(n, lp, a, out);
      const s = ping(g, t, 170 * p, 0.42, 0.11, out);
      env(s.frequency, t, [
        [0, 175 * p],
        [0.1, 105 * p, 1],
      ]);
    },
    brushSweep(g, t, o, r) {
      const p = o.pitch || 1,
        d = 0.95,
        out = strip(g, o, 0.2),
        n = g.noise('pink', t, t + d + 0.05, r),
        bp = g.filter('bandpass', 700, 0.5),
        a = g.gain(0),
        k = Array.from({ length: 48 }, () => 0.72 + r() * 0.28),
        dir = r.sign(),
        c = o.pan || 0;
      env(bp.frequency, t, [
        [0, 620 * p],
        [d * 0.55, 1900 * p, 1],
        [d, 850 * p, 1],
      ]);
      curve(a.gain, t, d, 48, u => k[Math.min(47, Math.floor(u * 48))] * Math.pow(Math.sin(u * Math.PI), 0.8) * 1.5); // bristle flutter under a soft swell
      env(out.pan, t, [
        [0, clamp(c - 0.5 * dir, -1, 1)],
        [d, clamp(c + 0.5 * dir, -1, 1)],
      ]);
      g.link(n, bp, a, out);
    },
    waterDrip(g, t, o, r) {
      const p = o.pitch || 1,
        base = { gain: o.gain, pan: o.pan };
      FX.plop(g, t, Object.assign({}, base, { pitch: p * 1.45 }), r);
      FX.plop(g, t + 0.115, { pitch: p * 1.9, gain: (o.gain == null ? 1 : o.gain) * 0.4, pan: o.pan }, r);
      ping(g, t, 1650 * p, 0.12, 0.5, strip(g, o, 0.7));
    },
    neonBuzz(g, t, o, r) {
      const p = o.pitch || 1,
        d = 0.7,
        out = strip(g, o, 0.1),
        s = g.osc('sawtooth', 120 * p, t, t + d + 0.05),
        s2 = g.osc('square', 240 * p, t, t + d + 0.05),
        bp = g.filter('bandpass', 1900, 2),
        a = g.gain(0),
        k = Array.from({ length: 28 }, (_, i) => (i < 9 ? (r() < 0.5 ? 1 : 0.05) : 1));
      curve(a.gain, t, d, 56, u => k[Math.min(27, Math.floor(u * 28))] * 0.5 * (u > 0.85 ? (1 - u) / 0.15 : 1)); // stutters on, then holds
      g.link(s, bp, a, out);
      g.link(s2, g.gain(0.3), bp);
      tick(g, t, out, 0.4, r, 6000, 0.02);
    },
    neonFlick(g, t, o, r) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.15);
      for (let i = 0; i < 3; i++) {
        const at = t + i * 0.045 + r() * 0.012;
        tick(g, at, out, 0.5, r, 6500, 0.012);
        ping(g, at, 3100 * p * (1 + i * 0.12), 0.22, 0.03, out, 'square');
      }
    },
    crackle(g, t, o, r) {
      const out = strip(g, o, 0.05);
      for (let i = 0; i < 16; i++) tick(g, t + r() * 0.85, out, r.range(0.15, 0.6), r, r.range(1500, 4500) * (o.pitch || 1), 0.003);
    },
    bloop(g, t, o) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.08),
        s = g.osc('triangle', 320 * p, t, t + 0.25),
        a = g.gain(0);
      env(s.frequency, t, [
        [0, 300 * p],
        [0.09, 640 * p, 1],
      ]);
      env(a.gain, t, [
        [0, 0],
        [0.006, 0.8],
        [0.19, 0.0001, 1],
      ]);
      g.link(s, g.filter('lowpass', 2600, 0.7), a, out);
    },
    slide(g, t, o) {
      const p = o.pitch || 1,
        d = 0.32,
        out = strip(g, o, 0.12),
        s = g.osc('sine', 500 * p, t, t + d + 0.08),
        a = g.gain(0);
      curve(s.frequency, t, d, 48, u => p * (500 + 850 * u * u) * (1 + 0.012 * Math.sin(u * d * 11 * TAU)));
      env(a.gain, t, [
        [0, 0],
        [0.02, 0.6],
        [d, 0.5],
        [d + 0.06, 0],
      ]);
      g.link(s, a, out);
    },
    squeak(g, t, o) {
      const p = o.pitch || 1,
        d = 0.22,
        out = strip(g, o, 0.1),
        s = g.osc('sawtooth', 900 * p, t, t + d + 0.05),
        bp = g.filter('bandpass', 1500 * p, 5),
        a = g.gain(0);
      curve(s.frequency, t, d, 48, u => p * (900 + 700 * Math.sin(u * Math.PI) + 60 * Math.sin(u * d * 38 * TAU)));
      env(a.gain, t, [
        [0, 0],
        [0.01, 0.7],
        [d, 0.0001, 1],
      ]);
      g.link(s, bp, a, out);
    },
    shine(g, t, o, r) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.5),
        n = g.noise('white', t, t + 0.5, r),
        hp = g.filter('highpass', 7000, 0.7),
        a = g.gain(0);
      env(a.gain, t, [
        [0, 0],
        [0.18, 0.2],
        [0.45, 0.0001, 1],
      ]);
      g.link(n, hp, a, out);
      [
        [1, 0.5, 0.9],
        [1.5, 0.28, 0.7],
        [2.01, 0.2, 0.5],
      ].forEach(([m, av, d], i) => ping(g, t + i * 0.035, 1900 * p * m, av, d, out));
    },
    boom(g, t, o, r) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.5),
        s = g.osc('sine', 70 * p, t, t + 1.8),
        a = g.gain(0),
        n = g.noise('brown', t, t + 0.5, r),
        lp = g.filter('lowpass', 140, 0.7),
        na = g.gain(0);
      env(s.frequency, t, [
        [0, 78 * p],
        [0.9, 28 * p, 1],
      ]);
      env(a.gain, t, [
        [0, 0],
        [0.008, 1],
        [1.6, 0.0001, 1],
      ]);
      env(na.gain, t, [
        [0, 0.9],
        [0.4, 0.0001, 1],
      ]);
      g.link(s, a, out);
      g.link(n, lp, na, out);
      tick(g, t, out, 0.3, r, 1200, 0.01);
    },
    swell(g, t, o) {
      const p = o.pitch || 1,
        d = 0.95,
        out = strip(g, o, 0.35),
        lp = g.filter('lowpass', 300, 1.2),
        a = g.gain(0);
      [110, 164.8, 220.6].forEach(f => g.link(g.osc('sawtooth', f * p, t, t + d + 0.25), g.gain(0.3), lp));
      env(lp.frequency, t, [
        [0, 260],
        [d, 3400, 1],
      ]);
      env(a.gain, t, [
        [0, 0.0001],
        [d, 0.55, 1],
        [d + 0.16, 0],
      ]);
      g.link(lp, a, out);
    },
    glassPing(g, t, o) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.6);
      [
        [1, 0.55, 0.6],
        [2.4, 0.22, 0.4],
        [4.1, 0.1, 0.25],
      ].forEach(([m, a, d]) => ping(g, t, 1700 * p * m, a, d, out));
    },
  };

  // ══════════════════════════ music voices ══════════════════════════════════
  /** Pad: detuned oscillator pairs per chord tone through one slowly moving low-pass. */
  function padVoice(g, ev, t, skip) {
    const hold = Math.max(0.1, ev.dur - skip),
      end = t + hold + ev.release * 2,
      f = g.filter('lowpass', ev.cutoff, 0.6),
      amp = g.gain(0),
      n = ev.notes.length;
    curve(f.frequency, t, end - t, 24, u => {
      const tl = ev.t + skip + u * (end - t);
      return ev.cutoff * Math.pow(2, 0.55 * Math.sin((tl / (11 / ev.lfo)) * TAU + 1.3) + 0.22 * Math.sin((tl / 3.7) * TAU));
    });
    const a0 = Math.max(0, t);
    amp.gain.setValueAtTime(0, a0);
    if (skip <= 0) amp.gain.linearRampToValueAtTime(ev.gain, a0 + ev.attack);
    else {
      amp.gain.linearRampToValueAtTime(ev.gain * Math.min(1, skip / ev.attack + 0.3), a0 + 0.08);
      if (skip < ev.attack) amp.gain.linearRampToValueAtTime(ev.gain, a0 + (ev.attack - skip));
    } // rejoin a chord mid-flight
    amp.gain.setTargetAtTime(0, a0 + hold, ev.release / 3);
    const types = ev.wave === 'bright' ? ['sawtooth', 'square'] : ev.wave === 'dark' ? ['sawtooth', 'sine'] : ['triangle', 'sawtooth'],
      lv = ev.wave === 'soft' ? [0.9, 0.6] : [0.7, 0.55];
    ev.notes.forEach((m, i) => {
      const vg = g.gain(0.5 / Math.sqrt(n));
      types.forEach((ty, k) => {
        const o = g.osc(ty, mtof(m) * (ev.wave === 'dark' && k ? 0.5 : 1), t, end);
        o.detune.value = (k ? 1 : -1) * (5 + i * 1.5);
        g.link(o, g.gain(lv[k]), vg);
      });
      g.link(vg, g.pan(n > 1 ? lerp(-0.6, 0.6, i / (n - 1)) : 0), f);
    });
    g.link(f, amp, g.music);
    g.link(amp, g.gain(ev.rev), g.revIn);
  }
  function subVoice(g, ev, t, skip) {
    const hold = Math.max(0.1, ev.dur - skip),
      end = t + hold + 0.6,
      a = g.gain(0),
      a0 = Math.max(0, t);
    g.link(g.osc('sine', mtof(ev.note), t, end), a);
    g.link(g.osc('triangle', mtof(ev.note + 12), t, end), g.gain(0.5), g.filter('lowpass', 520, 0.7), a); // upper harmonics keep the bass audible on phone speakers
    a.gain.setValueAtTime(0, a0);
    a.gain.linearRampToValueAtTime(ev.gain, a0 + 0.12);
    if (ev.pulse) {
      const step = ev.beat / ev.pulse;
      for (let k = Math.ceil(skip / step); k * step < ev.dur; k++) {
        const tt = a0 + k * step - skip;
        if (tt < a0 + 0.12) continue;
        a.gain.setTargetAtTime(ev.gain, tt, 0.012);
        a.gain.setTargetAtTime(ev.gain * 0.25, tt + step * 0.35, 0.07);
      }
    }
    a.gain.setTargetAtTime(0, a0 + hold - 0.02, 0.12);
    g.link(a, g.music);
  }
  /** Bell / pluck used by arpeggios and stingers. */
  function bell(g, t, m, gain, dur, pan, bright, rev, delay) {
    const f = mtof(m),
      a = g.gain(0),
      lp = g.filter('lowpass', 1800 + 3400 * bright, 0.5),
      p = g.pan(pan);
    env(a.gain, t, [
      [0, 0],
      [0.006, gain],
      [dur, 0.0001, 1],
    ]);
    g.link(g.osc('triangle', f, t, t + dur + 0.1), a);
    g.link(g.osc('sine', f * 2, t, t + dur + 0.1), g.gain(0.3 * bright), a);
    g.link(a, lp, p, g.music);
    if (rev) g.link(p, g.gain(rev), g.revIn);
    if (delay) g.link(p, g.gain(delay), g.delayIn);
  }
  // Short musical accents at scene starts. ev.notes = current chord (low → high).
  const STINGERS = {
    rise(g, t, ev) {
      const up = ev.notes.slice(1).concat(ev.notes.slice(1).map(m => m + 12));
      up.forEach((m, i) =>
        bell(
          g,
          t + i * 0.075,
          m + 12,
          ev.gain * lerp(0.35, 0.8, i / up.length),
          i === up.length - 1 ? 1.6 : 0.5,
          lerp(-0.5, 0.5, i / up.length),
          0.9,
          0.5,
          0.3,
        ),
      );
    },
    hit(g, t, ev, r) {
      FX.boom(g, t, { gain: ev.gain * 0.9 }, r);
      [ev.notes[0] - 12, ev.notes[0] - 5, ev.notes[0]].forEach((m, i) => bell(g, t, m, ev.gain * 0.7, 1.8, (i - 1) * 0.3, 0.25, 0.6, 0));
    },
    bloom(g, t, ev) {
      ev.notes.slice(1).forEach((m, i) => bell(g, t + i * 0.13, m + 12, ev.gain * 0.5, 2.6, lerp(-0.6, 0.6, i / 3), 0.6, 0.8, 0.35));
    },
    resolve(g, t, ev) {
      const top = ev.notes[ev.notes.length - 1];
      bell(g, t, top + 7, ev.gain * 0.6, 1.2, -0.3, 0.7, 0.6, 0.25);
      bell(g, t + 0.46, top + 12, ev.gain * 0.75, 2.4, 0.3, 0.7, 0.7, 0.25);
      ev.notes.forEach((m, i) => bell(g, t + 0.92 + i * 0.04, m + 12, ev.gain * 0.3, 3, lerp(-0.5, 0.5, i / ev.notes.length), 0.4, 0.8, 0));
    },
    question(g, t, ev) {
      const n = ev.notes;
      [n[1], n[2] || n[1] + 4, (n[1] || 60) + 14].forEach((m, i) =>
        bell(g, t + i * 0.16, m + 12, ev.gain * (0.5 + i * 0.12), i === 2 ? 1.5 : 0.5, (i - 1) * 0.4, 0.8, 0.6, 0.3),
      );
    },
    sparkle(g, t, ev, r) {
      FX.sparkle(g, t, { gain: ev.gain * 0.8 }, r);
    },
  };

  // ══════════════════════════ timeline ══════════════════════════════════════
  const S = { ready: false, events: [], mix: {}, palette: { reverb: {} } }; // the composed session
  /** Write the music as data: pads, sub, arpeggio notes and stingers for the whole video. */
  function compose() {
    const ev = [],
      beat = S.beat,
      bar = beat * 4,
      bars = Math.max(1, Math.round(S.duration / bar)), // a video shorter than half a bar still gets its one chord (the stingers read it)
      r = rng(seedOf(S.seed, 'music')),
      key = S.key;
    let centre = 63;
    const chordAt = [];
    for (let b = 0; b < bars; b++) {
      const t = b * bar,
        i = S.sceneAt(t),
        M = S.sceneMusic[i],
        I = S.intensity[i],
        sc = SCALES[M.scale],
        last = b === bars - 1;
      const d = (last ? 1 : M.prog[b % M.prog.length]) - 1,
        rootPc = (((key + degree(sc, d)) % 12) + 12) % 12;
      const upper = CHORDS[M.chord].map(o => {
        let m = 60 + ((((key + degree(sc, d + o)) % 12) + 12) % 12);
        while (m < centre - 6) m += 12;
        while (m >= centre + 6) m -= 12;
        return m;
      });
      const notes = [...new Set([48 + rootPc - (rootPc > 6 ? 12 : 0), ...upper])].sort((x, y) => x - y);
      centre = lerp(centre, upper.reduce((s, m) => s + m, 0) / upper.length, 0.5); // voice-leading: stay near the last voicing
      chordAt.push({ t, notes });
      ev.push({
        type: 'pad',
        t,
        dur: bar,
        notes,
        gain: M.pad * lerp(0.7, 1.05, I),
        cutoff: M.cutoff * lerp(0.75, 1.5, I),
        lfo: M.lfo,
        attack: Math.min(M.attack, bar * 0.6),
        release: last ? 2.2 : Math.min(1.6, bar * 0.7),
        wave: M.wave,
        rev: M.reverb,
      });
      if (M.subOn) {
        let n = 36 + rootPc;
        if (n > 45) n -= 12;
        ev.push({ type: 'sub', t, dur: bar, note: n, gain: M.sub * lerp(0.6, 1, I), pulse: M.pulse, beat });
      }
      if (M.arpOn && !last) {
        const A = M.arp,
          steps = 4 * A.rate,
          pool = upper
            .slice()
            .sort((x, y) => x - y)
            .concat(upper[0] + 12),
          n = pool.length;
        for (let s = 0; s < steps; s++) {
          const acc = s % A.rate === 0,
            roll = r(),
            hum = r() * 0.012,
            vel = r();
          if (roll > A.prob * lerp(0.55, 1.05, I) * (acc ? 1.15 : 0.85)) continue;
          const tri = s % (2 * (n - 1)),
            idx =
              A.pattern === 'up'
                ? s % n
                : A.pattern === 'updown'
                  ? tri < n
                    ? tri
                    : 2 * (n - 1) - tri
                  : A.pattern === 'bounce'
                    ? s % 2
                      ? n - 1 - ((s >> 1) % n)
                      : (s >> 1) % n
                    : s % 4 === 3
                      ? 2 % n
                      : 0;
          ev.push({
            type: 'arp',
            t: t + (s * beat) / A.rate + hum,
            note: pool[idx] + 12 * A.oct,
            gain: A.gain * (acc ? 1 : 0.7) * lerp(0.75, 1, vel) * lerp(0.7, 1.1, I),
            dur: (beat / A.rate) * 2.4,
            pan: s % 2 ? 0.35 : -0.35,
            bright: lerp(0.3, 0.9, I),
            rev: M.reverb * 0.7,
            delay: 0.3,
          });
        }
      }
    }
    for (const k in S.stingers) {
      const i = +k,
        t = S.starts[i] + 0.03,
        c = chordAt.filter(x => x.t <= t + 1e-3).pop() || chordAt[0];
      if (STINGERS[S.stingers[k]] && i < S.scenes) ev.push({ type: 'sting', name: S.stingers[k], t, notes: c.notes, gain: 0.8 });
    }
    return ev;
  }
  /** Start one event on a graph. `when` = context time, `skip` = seconds already elapsed (seek into a sustained event). */
  function fire(g, ev, when, skip) {
    const r = rng(seedOf(S.seed, ev.type, ev.id)),
      held = ev.type === 'pad' || ev.type === 'sub';
    if (skip > 0 && !held) return; // one-shots that already started are not replayed
    if (g.offline) g.cur = { end: when, exits: [] }; // the bounce notes where the voice plugs in and when its last source stops
    if (ev.type === 'pad') padVoice(g, ev, when, skip);
    else if (ev.type === 'sub') subVoice(g, ev, when, skip);
    else if (ev.type === 'arp') bell(g, when, ev.note, ev.gain, ev.dur, ev.pan, ev.bright, ev.rev, ev.delay);
    else if (ev.type === 'sting') STINGERS[ev.name](g, when, ev, r);
    else if (ev.type === 'fx') FX[ev.fx](g, when, ev, r);
    if (g.cur) {
      g.voices.push(g.cur);
      g.cur = null;
    }
  }
  /** Bounce only: unplug the voices that fell silent a while ago, so the renderer stops visiting their nodes. */
  function release(g, T) {
    g.voices = g.voices.filter(v => {
      if (v.end + 0.3 > T) return true;
      for (const [node, bus] of v.exits) node.disconnect(bus);
      return false;
    });
  }
  /** Speech regions [{t0, t1}] that drive the duck — from word timings or from the narration audio itself. */
  function speechRegions(words) {
    const out = [];
    for (const w of words || []) {
      const last = out[out.length - 1];
      if (last && w.t0 - last.t1 < 1.0) last.t1 = Math.max(last.t1, w.t1);
      else out.push({ t0: w.t0, t1: w.t1 });
    } // hold the duck across short breaths: no pumping between phrases
    return out;
  }
  function regionsFromBuffer(buf, offset) {
    const sr = buf.sampleRate,
      hop = Math.floor(sr * 0.02),
      d = buf.getChannelData(0),
      rms = [];
    let peak = 0;
    for (let i = 0; i + hop <= d.length; i += hop) {
      let s = 0;
      for (let j = 0; j < hop; j++) s += d[i + j] * d[i + j];
      const v = Math.sqrt(s / hop);
      rms.push(v);
      if (v > peak) peak = v;
    }
    const thr = Math.max(peak * 0.06, 0.003);
    return speechRegions(rms.map((v, i) => (v > thr ? { t0: offset + i * 0.02, t1: offset + (i + 1) * 0.02 } : null)).filter(Boolean));
  }
  /**
   * Sidechain duck as look-ahead automation: music + effects drop S.mix.duckDb
   * (8–10 dB) just before each speech region and recover after it. Scheduled
   * from timeline time T0 so it is identical live, after a seek, and offline.
   */
  function scheduleDuck(g, T0, toCtx, regions) {
    regions = regions || S.regions;
    const p = g.duck.gain,
      depth = dB(-S.mix.duckDb),
      lead = 0.14,
      tail = 0.16,
      now = Math.max(0, toCtx(T0));
    p.cancelScheduledValues(0);
    const inside = regions.some(r => T0 >= r.t0 - lead && T0 < r.t1 + tail);
    p.setValueAtTime(inside ? depth : 1, now);
    for (const r of regions) {
      if (r.t1 + tail <= T0) continue;
      if (r.t0 - lead > T0) p.setTargetAtTime(depth, toCtx(r.t0 - lead), 0.045);
      p.setTargetAtTime(1, toCtx(r.t1 + tail), 0.2);
    }
    const m = g.master.gain,
      fadeAt = S.duration - 1.1; // closing fade on the master
    m.cancelScheduledValues(0);
    m.setValueAtTime(S.mix.master * (T0 > fadeAt ? clamp((S.duration - T0) / 1.1) : 1), now);
    if (T0 < fadeAt) m.setValueAtTime(S.mix.master, toCtx(fadeAt));
    if (T0 < S.duration) m.linearRampToValueAtTime(0, toCtx(S.duration));
  }
  function decodeDataUrl(ctx, url) {
    const b = atob(url.slice(url.indexOf(',') + 1)),
      u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return ctx.decodeAudioData(u.buffer);
  }
  /** Trim a narration take to about −18 LUFS so it sits a fixed distance above the ducked bed. */
  function voiceTrim(buf) {
    const chs = [];
    for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) chs.push(buf.getChannelData(c));
    const l = loudness(chs.length === 1 ? [chs[0], chs[0]] : chs, buf.sampleRate) - (chs.length === 1 ? 3.01 : 0);
    return isFinite(l) ? dB(clamp(-18 - l, -14, 14)) : 1;
  }
  function playNarration(g, buf, when, skip) {
    if (!buf || skip >= buf.duration) return;
    const s = g.ctx.createBufferSource();
    s.buffer = buf;
    g.link(s, g.gain(buf.trim || (buf.trim = voiceTrim(buf))), g.voice);
    s.start(Math.max(0, when), Math.max(0, skip));
    g.track(s);
  }

  /**
   * A music file (//@music file=track.mp3) instead of the generative score: level-matched to about −20 LUFS, looped
   * when it is shorter than the video, and fed into the same duck as the generated music, so narration still wins.
   */
  function playTrack(g, buf, when, skip) {
    if (!buf) return;
    const s = g.ctx.createBufferSource();
    s.buffer = buf;
    s.loop = buf.duration < S.duration;
    if (buf.trackTrim == null) {
      const chs = [];
      for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) chs.push(buf.getChannelData(c));
      const l = loudness(chs.length === 1 ? [chs[0], chs[0]] : chs, buf.sampleRate) - (chs.length === 1 ? 3.01 : 0);
      buf.trackTrim = isFinite(l) ? dB(clamp(-20 - l, -20, 20)) : 1;
    }
    g.link(s, g.gain(buf.trackTrim * (S.mix.music / 0.42)), g.duck);
    const at = Math.max(0, skip);
    s.start(Math.max(0, when), s.loop ? at % buf.duration : Math.min(at, buf.duration));
    g.track(s);
  }

  /** Called by the engine at boot. Composes the whole session as data; no AudioContext yet. */
  function init(o) {
    S.target = o.meta && isFinite(+o.meta.loudness) && o.meta.loudness !== '' ? +o.meta.loudness : TARGET_LUFS; // //@loudness
    const meta = o.meta || {},
      mm = meta.music || {},
      vm = o.video.music || {},
      pal = Object.assign({ tone: 0, mood: 'dreamy' }, o.style.sfxPalette);
    pal.reverb = Object.assign({ size: 1.6, wet: 0.2 }, pal.reverb);
    const base = vm.mood || mm.mood || pal.mood,
      lock = (mm.lock || 'on') !== 'off',
      sd = o.sceneDuration;
    let tempo = +(vm.tempo || mm.tempo || MOODS[base].tempo);
    if (lock) tempo = (clamp(Math.round((sd * tempo) / 240), 1, 6) * 240) / sd; // whole bars per scene: every cut lands on a bar line
    Object.assign(S, {
      ready: true,
      seed: o.seed,
      duration: o.duration,
      sceneDur: sd,
      scenes: o.beats.length || Math.round(o.duration / sd),
      tempo,
      beat: 60 / tempo,
      key: NOTE[vm.key || mm.key || 'C'] || 0,
      palette: pal,
      words: o.words || [],
      narration: root.__NARRATION__ || null,
      track: root.__MUSIC__ || null, // a music file replaces the generative score
      trackBuffer: null,
      narrationAt: +(o.video.narrationAt || 0),
      capture: !!o.capture,
      mix: Object.assign({ music: 0.42, fx: 1.5, voice: 1, master: 1, duckDb: 9 }, o.video.mix),
      normGain: 1,
      voiceBuffer: null,
    });
    // Scene start times: the engine's own list when scenes have different lengths (narration-driven timing).
    S.starts = Array.isArray(o.sceneStarts) ? o.sceneStarts : Array.from({ length: S.scenes + 1 }, (_, i) => i * sd);
    const uniform = S.starts.every((v, i) => Math.abs(v - i * sd) < 1e-6);
    S.sceneAt = uniform
      ? t => Math.min(S.scenes - 1, Math.floor(t / sd + 1e-6))
      : t => {
          let i = 0;
          while (i < S.scenes - 1 && t + 1e-6 >= S.starts[i + 1]) i++;
          return i;
        };
    S.intensity = o.beats.map(b => (b.intensity == null ? 0.5 : b.intensity));
    S.sceneMusic = o.beats.map((b, i) => {
      const ov = (vm.scenes && vm.scenes[i]) || {},
        mood = ov.mood || (b.music && b.music.mood) || base,
        M = Object.assign({}, MOODS[mood] || MOODS[base], ov);
      if (mood === base && (vm.scale || mm.scale)) M.scale = vm.scale || mm.scale;
      M.arpOn = (ov.arp || mm.arp || 'on') !== 'off';
      M.subOn = (ov.sub || mm.sub || 'on') !== 'off';
      M.arp = Object.assign({}, (MOODS[mood] || MOODS[base]).arp);
      return M;
    });
    S.stingers = Object.assign({}, ...o.beats.map((b, i) => (b.stinger ? { [i]: b.stinger } : {})), vm.stingers);
    const ev = S.track ? [] : compose();
    const auto = meta.sfx !== 'off' && o.video.autoSfx !== false;
    for (const e of o.video.sfx || [])
      ev.push({ type: 'fx', fx: e.fx, t: e.scene != null ? S.starts[e.scene] + e.t : e.t, pitch: e.pitch, gain: e.gain, pan: e.pan });
    if (auto) {
      // No sound for a picture that is not there: the opening wipe a scene switched off (`transition: { intro: false }` on
      // scene 1) and a title that is simply present on its scene's first frame (engine.js titleOf says which) are silent.
      // The cut as the frame draws it (Reel.internals.transitionFor: after the extensions' transition hooks, which may turn
      // a cut hard or switch the opening wipe off) — on top of what the scene file says, so a video without such a hook
      // keeps exactly its old score.
      const In = Reel.internals,
        cutOf = i => (In && In.transitionFor && In.scene && In.scene(i) ? In.transitionFor(i) : null) || {}, // a session composed without a player (a unit test): the scene file's word
        intro = o.style.transition.intro !== false && (((o.video.scenes || [])[0] || {}).transition || {}).intro !== false && cutOf(0).intro !== false,
        here = i => !!Reel.titleOf && (Reel.titleOf(i) || {}).enter === 'none';
      for (let i = 0; i < S.scenes; i++) {
        // the style's own sound for every cut and title — none for a hard cut (transition: { type: 'cut' }), and the
        // title's sound lands with the title, which arrives sooner in a short beat (engine.js timeScale; × 1 otherwise)
        const sc = (o.video.scenes || [])[i],
          hard = !!(sc && sc.transition && sc.transition.type === 'cut') || cutOf(i).type === 'cut',
          k = Reel.timeScale ? Reel.timeScale(i) : 1;
        if (pal.transition && !hard && (i > 0 || intro)) ev.push(Object.assign({ type: 'fx', t: S.starts[i] + 0.02, pan: i % 2 ? 0.2 : -0.2 }, pal.transition));
        if (pal.title && o.video.titles[i] && !here(i)) ev.push(Object.assign({ type: 'fx', t: S.starts[i] + 0.58 * k, pitch: 1 + (i % 3) * 0.08 }, pal.title));
      }
      if (!o.video.sfx && Reel.director && Reel.director.suggestSfx)
        for (const e of Reel.director.suggestSfx(o.beats, pal, { seed: o.seed, beat: S.beat })) ev.push(Object.assign({ type: 'fx' }, e));
    }
    S.events = ev.filter(e => e.t >= 0 && e.t < S.duration && (e.type !== 'fx' || FX[e.fx])).sort((a, b) => a.t - b.t);
    S.events.forEach((e, i) => {
      e.id = i;
    });
    S.regions = speechRegions(S.words);
  }

  // ══════════════════════════ live transport ════════════════════════════════
  const live = { ctx: null, g: null, playing: false, T0: 0, c0: 0, cursor: 0, timer: 0, muted: false };
  const toCtx = t => live.c0 + (t - live.T0);
  function schedulerTick() {
    if (!live.playing || !live.ctx) return;
    const until = live.T0 + (live.ctx.currentTime - live.c0) + HORIZON;
    while (live.cursor < S.events.length && S.events[live.cursor].t < until) {
      const e = S.events[live.cursor++];
      fire(live.g, e, toCtx(e.t), 0);
    }
  }
  function stopAll(at) {
    for (const s of live.g.live) {
      try {
        s.stop(at);
      } catch (e) {
        /* already stopped */
      }
    }
    live.g.live.clear();
  }
  /** Create the context (must be called from a user gesture on most browsers). */
  function enable() {
    if (live.ctx || !S.ready) return !!live.ctx;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return false;
    live.ctx = new AC({ latencyHint: 'interactive' });
    live.g = makeGraph(live.ctx, S, false);
    if (S.track)
      decodeDataUrl(live.ctx, S.track)
        .then(b => {
          S.trackBuffer = b;
          if (live.playing) playTrack(live.g, b, live.ctx.currentTime, time());
        })
        .catch(() => {});
    if (S.narration)
      decodeDataUrl(live.ctx, S.narration)
        .then(b => {
          S.voiceBuffer = b;
          S.regions = regionsFromBuffer(b, S.narrationAt);
          if (live.playing) {
            const t = time();
            scheduleDuck(live.g, t, toCtx);
            playNarration(live.g, b, live.ctx.currentTime, t - S.narrationAt);
          }
        })
        .catch(() => {});
    calibrate();
    return true;
  }
  /** Measure the mix offline once and trim the live loudness gain toward −16 LUFS. */
  function calibrate() {
    if (S.calibrated || typeof OfflineAudioContext === 'undefined') return;
    S.calibrated = true;
    renderOffline({ sampleRate: 32000 })
      .then(buf => {
        const l = loudness([buf.getChannelData(0), buf.getChannelData(1)], buf.sampleRate);
        if (!isFinite(l)) return;
        S.normGain = dB(clamp((S.target == null ? TARGET_LUFS : S.target) - l, -12, 12));
        if (live.g) live.g.norm.gain.setTargetAtTime(S.normGain, live.ctx.currentTime, 0.25);
      })
      .catch(() => {});
  }
  /** Start (or restart) playback at timeline time T. */
  function play(T) {
    if (!live.ctx) return;
    const ctx = live.ctx,
      g = live.g;
    if (ctx.state !== 'running') ctx.resume();
    if (live.playing) stopAll(ctx.currentTime + 0.03);
    live.playing = true;
    live.T0 = T;
    live.c0 = ctx.currentTime + 0.06;
    live.cursor = S.events.findIndex(e => e.t >= T);
    if (live.cursor < 0) live.cursor = S.events.length;
    for (const e of S.events) {
      if (e.t >= T) break;
      if ((e.type === 'pad' || e.type === 'sub') && e.t + e.dur > T + 0.05) fire(g, e, live.c0, T - e.t);
    } // rejoin sustained notes
    scheduleDuck(g, T, toCtx);
    playNarration(g, S.voiceBuffer, live.c0 + Math.max(0, S.narrationAt - T), T - S.narrationAt);
    playTrack(g, S.trackBuffer, live.c0, T);
    g.out.gain.cancelScheduledValues(0);
    g.out.gain.setTargetAtTime(live.muted ? 0 : 1, live.c0 - 0.02, 0.012);
    schedulerTick();
    if (!live.timer) live.timer = setInterval(schedulerTick, TICK_MS);
  }
  function pause() {
    if (!live.ctx || !live.playing) return;
    const now = live.ctx.currentTime;
    live.T0 = time();
    live.playing = false;
    live.g.out.gain.cancelScheduledValues(0);
    live.g.out.gain.setTargetAtTime(0, now, 0.008);
    stopAll(now + 0.05);
    clearInterval(live.timer);
    live.timer = 0;
  }
  /** Seek: cancel everything in flight and reschedule from T. */
  function seek(T, playing) {
    if (!live.ctx) return;
    if (playing) play(T);
    else {
      if (live.playing) pause();
      live.T0 = T;
    }
  }
  /** Master clock in timeline seconds. Uses the output timestamp so picture matches what is actually heard. */
  function time() {
    if (!live.ctx || !live.playing) return live.T0;
    const ctx = live.ctx;
    let c = ctx.currentTime;
    if (ctx.getOutputTimestamp) {
      const ts = ctx.getOutputTimestamp();
      if (ts && ts.contextTime > 0 && ts.performanceTime > 0) c = ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
    }
    return Math.max(live.T0, live.T0 + (c - live.c0));
  }
  /** Sound button / M key. First call creates the context; later calls mute and unmute. */
  function toggle(T, playing) {
    if (!live.ctx) {
      if (enable() && playing) play(T);
      return;
    }
    if (live.ctx.state !== 'running') {
      live.ctx.resume();
      live.muted = false;
      if (playing && !live.playing) play(T);
    } else live.muted = !live.muted;
    live.g.out.gain.setTargetAtTime(live.muted || !live.playing ? 0 : 1, live.ctx.currentTime, 0.02);
  }

  // ══════════════════════════ offline bounce ════════════════════════════════
  /**
   * Render the identical timeline through the identical graph, faster than real time.
   * Voices join the graph shortly before they sound and are unplugged shortly
   * after they fall silent, instead of all sitting in it from the first sample
   * to the last: the renderer visits every connected node on every 128-sample
   * block, and a few thousand idle voices made the bounce slower than the music
   * is long. Each one still starts at its exact sample, so the audio is the same.
   */
  async function renderOffline(o = {}) {
    const sr = o.sampleRate || 48000,
      ctx = new OfflineAudioContext(2, Math.ceil(S.duration * sr), sr),
      g = makeGraph(ctx, S, true);
    let voice = null,
      regions = S.regions;
    if (S.narration) {
      voice = await decodeDataUrl(ctx, S.narration);
      regions = regionsFromBuffer(voice, S.narrationAt);
    }
    scheduleDuck(g, 0, t => t, regions);
    playNarration(g, voice, S.narrationAt, 0);
    if (S.track) playTrack(g, await decodeDataUrl(ctx, S.track), 0, 0);
    const STEP = 0.5, // the render pauses this often to take on the next voices…
      LEAD = 0.1; // …and each is in place at least this long before its first sample
    let next = 0,
      failed = null;
    const fireUntil = T => {
      try {
        while (next < S.events.length && S.events[next].t < T) {
          const e = S.events[next++];
          fire(g, e, e.t, 0);
        }
      } catch (err) {
        failed = failed || err;
      }
    };
    if (ctx.suspend) {
      fireUntil(STEP + LEAD);
      for (let T = STEP; T < S.duration - 0.01; T += STEP)
        ctx.suspend(T).then(() => {
          release(g, T);
          fireUntil(T + STEP + LEAD);
          return ctx.resume();
        });
    } else fireUntil(Infinity);
    const buf = await ctx.startRendering();
    if (failed) throw failed;
    return buf;
  }
  function biquad(x, b0, b1, b2, a1, a2) {
    const y = new Float32Array(x.length);
    let x1 = 0,
      x2 = 0,
      y1 = 0,
      y2 = 0;
    for (let i = 0; i < x.length; i++) {
      const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x[i];
      y2 = y1;
      y1 = v;
      y[i] = v;
    }
    return y;
  }
  /** Integrated loudness, ITU-R BS.1770-4: K-weighting, 400 ms blocks, absolute and relative gates. */
  function loudness(chs, sr) {
    const kw = x => {
      let K = Math.tan((Math.PI * 1681.974450955533) / sr),
        Vh = Math.pow(10, 3.999843853973347 / 20),
        Vb = Math.pow(Vh, 0.4996667741545416),
        Q = 0.7071752369554196,
        a0 = 1 + K / Q + K * K;
      const s = biquad(
        x,
        (Vh + (Vb * K) / Q + K * K) / a0,
        (2 * (K * K - Vh)) / a0,
        (Vh - (Vb * K) / Q + K * K) / a0,
        (2 * (K * K - 1)) / a0,
        (1 - K / Q + K * K) / a0,
      );
      K = Math.tan((Math.PI * 38.13547087602444) / sr);
      Q = 0.5003270373238773;
      a0 = 1 + K / Q + K * K;
      return biquad(s, 1, -2, 1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0);
    };
    const w = chs.map(kw),
      block = Math.floor(sr * 0.4),
      hop = Math.floor(sr * 0.1),
      z = [];
    for (let i = 0; i + block <= w[0].length; i += hop) {
      let s = 0;
      for (const c of w) {
        let e = 0;
        for (let j = i; j < i + block; j++) e += c[j] * c[j];
        s += e / block;
      }
      z.push(s);
    }
    const L = v => -0.691 + 10 * Math.log10(Math.max(v, 1e-12)),
      mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);
    const abs = z.filter(v => L(v) > -70);
    if (!abs.length) return -Infinity;
    const rel = L(mean(abs)) - 10;
    return L(mean(abs.filter(v => L(v) > rel)));
  }
  // 4× polyphase interpolator (49-tap windowed sinc) for inter-sample peaks.
  const TP = (() => {
    const h = new Float64Array(49),
      ph = [[], [], [], []];
    for (let j = 0; j < 49; j++) {
      const x = (j - 24) / 4,
        w = 0.42 - 0.5 * Math.cos((TAU * j) / 48) + 0.08 * Math.cos((2 * TAU * j) / 48);
      h[j] = (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w;
    }
    for (let p = 1; p < 4; p++) {
      let s = 0;
      for (let k = 0; p + 4 * k < 49; k++) s += h[p + 4 * k];
      for (let k = 0; p + 4 * k < 49; k++) ph[p].push(h[p + 4 * k] / s);
    }
    return ph;
  })();
  /** Per-sample true-peak envelope across channels (max of the sample and its three interpolated neighbours). */
  function truePeakEnv(chs) {
    const n = chs[0].length,
      pk = new Float32Array(n);
    for (const x of chs)
      for (let i = 0; i < n; i++) {
        let m = Math.abs(x[i]);
        if (m > 0.2 || (i + 1 < n && Math.abs(x[i + 1]) > 0.2))
          for (let p = 1; p < 4; p++) {
            const c = TP[p];
            let s = 0;
            for (let k = 0; k < c.length; k++) {
              const j = i + 6 - k;
              if (j >= 0 && j < n) s += c[k] * x[j];
            }
            s = Math.abs(s);
            if (s > m) m = s;
          }
        if (m > pk[i]) pk[i] = m;
      }
    return pk;
  }
  /**
   * Look-ahead true-peak limiter. The gain needed at every sample is held
   * 5 ms early (sliding minimum), smoothed, and released gently, so peaks are
   * caught before they happen and nothing clips, even between samples.
   */
  function limit(chs, sr, ceilingDb) {
    const ceil = dB(ceilingDb),
      pk = truePeakEnv(chs),
      n = pk.length,
      L = Math.max(8, Math.round(sr * 0.005)),
      need = new Float32Array(n),
      held = new Float32Array(n);
    let reduced = 0;
    for (let i = 0; i < n; i++) {
      need[i] = pk[i] > ceil ? ceil / pk[i] : 1;
      if (need[i] < 1) reduced++;
    }
    if (!reduced) return 0;
    const dq = new Int32Array(n);
    let head = 0,
      tail = 0;
    for (let i = 0; i < n + L; i++) {
      // sliding minimum over [o-L, o+L]: the gain is down before a peak and held just after it
      if (i < n) {
        while (tail > head && need[dq[tail - 1]] >= need[i]) tail--;
        dq[tail++] = i;
      }
      const o = i - L;
      if (o < 0) continue;
      while (dq[head] < o - L) head++;
      held[o] = need[dq[head]];
    }
    const rel = Math.exp(-1 / (sr * 0.08)),
      win = Math.round(L / 2);
    let acc = 0,
      g = 1,
      minG = 1;
    const sm = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      acc += held[i];
      if (i >= win) acc -= held[i - win];
      sm[i] = acc / Math.min(i + 1, win);
    }
    for (let i = 0; i < n; i++) {
      g = sm[i] < g ? sm[i] : sm[i] + (g - sm[i]) * rel;
      if (g < minG) minG = g;
      for (const x of chs) x[i] *= g;
    }
    return -toDb(minG);
  }
  const peakDb = chs => {
    const pk = truePeakEnv(chs);
    let m = 0;
    for (let i = 0; i < pk.length; i++) if (pk[i] > m) m = pk[i];
    return toDb(m);
  };
  function wav16(chs, sr, seed) {
    const n = chs[0].length,
      nc = chs.length,
      u = new Uint8Array(44 + n * nc * 2),
      v = new DataView(u.buffer),
      r = rng(seedOf('dither', seed));
    const str = (o, s) => {
      for (let i = 0; i < s.length; i++) u[o + i] = s.charCodeAt(i);
    };
    str(0, 'RIFF');
    v.setUint32(4, 36 + n * nc * 2, true);
    str(8, 'WAVEfmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, nc, true);
    v.setUint32(24, sr, true);
    v.setUint32(28, sr * nc * 2, true);
    v.setUint16(32, nc * 2, true);
    v.setUint16(34, 16, true);
    str(36, 'data');
    v.setUint32(40, n * nc * 2, true);
    let o = 44;
    for (let i = 0; i < n; i++)
      for (let c = 0; c < nc; c++) {
        v.setInt16(o, clamp(Math.round(chs[c][i] * 32767 + (r() - r())), -32768, 32767), true);
        o += 2;
      } // TPDF dither
    return u;
  }
  /**
   * Bounce the finished soundtrack: offline render → measure → normalise to
   * −16 LUFS → true-peak limit at −1 dBTP → 16-bit WAV. Returns the stats;
   * the bytes are fetched in chunks with wavChunk() (record.py does this).
   */
  async function bounce(o = {}) {
    const target = o.lufs != null ? o.lufs : S.target != null ? S.target : TARGET_LUFS,
      ceiling = o.ceiling == null ? CEILING_DB : o.ceiling;
    const buf = await renderOffline(o),
      sr = buf.sampleRate,
      chs = [buf.getChannelData(0).slice(), buf.getChannelData(1).slice()];
    const raw = loudness(chs, sr),
      stats = { sampleRate: sr, duration: buf.duration, events: S.events.length, tempo: S.tempo, rawLufs: +raw.toFixed(2), gainDb: 0, limitedDb: 0 };
    let now = raw, // loudness of chs…
      fresh = true, // …as long as nothing has touched the samples since it was measured
      peak = null;
    if (isFinite(raw)) {
      for (let pass = 0; pass < 3; pass++) {
        // limiting costs a little loudness; trim and repeat
        if (!fresh) now = loudness(chs, sr);
        fresh = true;
        const gdb = target - now;
        if (Math.abs(gdb) < 0.1 && pass) break;
        const k = dB(gdb);
        for (const x of chs) for (let i = 0; i < x.length; i++) x[i] *= k;
        stats.gainDb += gdb;
        stats.limitedDb = Math.max(stats.limitedDb, limit(chs, sr, ceiling));
        fresh = false;
      }
      peak = peakDb(chs);
      const over = peak - ceiling;
      if (over > 0) {
        const k = dB(-over - 0.01);
        for (const x of chs) for (let i = 0; i < x.length; i++) x[i] *= k;
        fresh = false;
        peak = null;
      } // hard guarantee
    }
    stats.lufs = +(fresh ? now : loudness(chs, sr)).toFixed(2);
    stats.truePeakDb = +(peak == null ? peakDb(chs) : peak).toFixed(2);
    stats.gainDb = +stats.gainDb.toFixed(2);
    stats.limitedDb = +stats.limitedDb.toFixed(2);
    S.wav = wav16(chs, sr, S.seed);
    stats.bytes = S.wav.length;
    return stats;
  }
  function wavChunk(i, size) {
    const a = S.wav.subarray(i * size, (i + 1) * size);
    let s = '';
    for (let k = 0; k < a.length; k += 0x8000) s += String.fromCharCode.apply(null, a.subarray(k, k + 0x8000));
    return btoa(s);
  }

  Reel.audio = {
    init,
    enable,
    toggle,
    play,
    pause,
    seek,
    time,
    bounce,
    wavChunk,
    renderOffline,
    loudness,
    compose,
    running: () => !!live.ctx && live.playing,
    audible: () => !!live.ctx && live.ctx.state === 'running' && !live.muted,
    describe: () => ({
      tempo: S.tempo,
      key: S.key,
      events: S.events.length,
      byType: S.events.reduce((m, e) => {
        m[e.type] = (m[e.type] || 0) + 1;
        return m;
      }, {}),
      regions: S.regions,
      mix: S.mix,
      moods: (S.sceneMusic || []).map(m => m.scale),
    }),
    session: S,
    FX,
    MOODS,
    SCALES,
    STINGERS,
    CHORDS,
    TARGET_LUFS,
    CEILING_DB,
  };
})(typeof window !== 'undefined' ? window : globalThis);
