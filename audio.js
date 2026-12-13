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
  // A key: 'D' or a minor key 'Am' / 'F#m' (//@music key=…) → { pc, minor }. In a minor key a mood's major-family scale
  // plays as the natural minor on the same root (its progression's degrees then name the minor key's chords: i, iv, v, VI);
  // a mood that is minor already (dorian, phrygian, minor, harmonic) and a written scale= keep their own.
  const keyOf = k => {
    const m = /^([A-G][#b]?)(m?)$/.exec(String(k == null ? 'C' : k).trim());
    return m && NOTE[m[1]] != null ? { pc: NOTE[m[1]], minor: !!m[2] } : { pc: 0, minor: false };
  };
  const MINOR_OF = { major: 'minor', lydian: 'minor', mixolydian: 'minor' };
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
    // for ads and product videos (best with arrange=on): a bright pop and a clean, driving tech bed
    upbeat:  { scale: 'major',    tempo: 112, prog: [1, 5, 6, 4], chord: 'add9',  pad: 0.95, cutoff: 2800, lfo: 0.5, attack: 0.2,  wave: 'bright', sub: 0.16, pulse: 1, reverb: 0.22, arp: { rate: 2, pattern: 'up',     gain: 0.6,  oct: 1, prob: 0.9 } },
    tech:    { scale: 'dorian',   tempo: 118, prog: [1, 6, 3, 7], chord: 'triad', pad: 0.9,  cutoff: 2200, lfo: 0.7, attack: 0.15, wave: 'bright', sub: 0.18, pulse: 2, reverb: 0.2,  arp: { rate: 2, pattern: 'pulse',  gain: 0.55, oct: 1, prob: 1 } },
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
    g.abuf = new Map(); // buffer events: key → AudioBuffer on this context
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
    // the classic effects step under a word they sound on (FX_UNDER): a gain before the duck, at 1 everywhere else
    const fxEnd = S.fxUnder && S.fxUnder.length ? g.link((g.fxUnder = G(1)), g.duck) && g.fxUnder : g.duck;
    if (S.subtle)
      // //@sfx subtle: the effects soften and step out of the voice's band (a dip at 2.5 kHz, the air above 9 kHz rolled off)
      g.link(g.fx, g.filter('highshelf', 3500, 0.7, Math.min(0, pal.tone || 0) - 2), g.filter('peaking', 2500, 0.8, -4), g.filter('lowpass', 9000, 0.6), fxEnd);
    else if (S.designed) {
      // a designed palette (modules/sfx.js): the effects step out of the voice's band while a word is spoken (a dip around
      // 2 kHz that scheduleDuck opens and closes with the duck) and are glued by a compressor of their own
      g.fxDip = g.filter('peaking', 2000, 0.7, 0);
      const fc = ctx.createDynamicsCompressor();
      fc.threshold.value = -22;
      fc.knee.value = 10;
      fc.ratio.value = 2.5;
      fc.attack.value = 0.008;
      fc.release.value = 0.14;
      g.link(g.fx, g.filter('highshelf', 3500, 0.7, pal.tone || 0), g.fxDip, fc, g.duck);
    } else g.link(g.fx, g.filter('highshelf', 3500, 0.7, pal.tone || 0), fxEnd);
    // the peak of a narrated, breathing mix (PEAK): the music brightens (a high shelf above the voice's band) and widens
    // (mid / side: the side × width, the sum of the channels untouched) as the curve lifts — automated in scheduleDuck
    let musicEnd = g.duck;
    if (S.peakMix) {
      const sp = ctx.createChannelSplitter(2),
        mg = ctx.createChannelMerger(2);
      g.peakTone = g.filter('highshelf', PEAK.shelf, 0.7, 0);
      g.width = { same: [G(1), G(1)], cross: [G(0), G(0)] };
      g.peakTone.channelCount = 2;
      g.peakTone.channelCountMode = 'explicit'; // a mono moment of the bus is up-mixed: the splitter always sees both sides
      g.peakTone.connect(sp);
      // the carve: the voice's band of the music (two broad bells) goes under a phrase by what the peak would have taken
      // off the whole bus — the lows that carry the climax's weight stay where they were
      g.carveLo = g.filter('peaking', PEAK.lo, PEAK.q, 0);
      g.carveHi = g.filter('peaking', PEAK.hi, PEAK.q, 0);
      g.link(g.carveLo, g.carveHi, g.peakTone);
      for (let c = 0; c < 2; c++) {
        sp.connect(g.width.same[c], c);
        g.width.same[c].connect(mg, 0, c);
        sp.connect(g.width.cross[c], c);
        g.width.cross[c].connect(mg, 0, 1 - c);
      }
      mg.connect(g.duck);
      musicEnd = g.carveLo;
    }
    if (S.genre) {
      // a genre score is carved, not only turned down: a dip at the voice's presence that opens only while the voice speaks
      g.carve = g.filter('peaking', 2200, 0.8, 0);
      g.link(g.music, g.carve, musicEnd);
    } else if (S.arrange) g.link(g.music, g.filter('peaking', 2400, 0.7, -3.5), g.filter('highpass', 32, 0.7), musicEnd); // an arranged score leaves the voice its pocket
    else g.music.connect(musicEnd);
    g.revIn = G(1);
    g.send = { music: g.revIn, fx: g.revIn }; // where a voice's reverb send joins: the reverb itself, unless its bus is automated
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
    // ── the opt-in parts: a video that uses none of them gets the graph above, node for node ──
    if (S.uses.bed) {
      g.bed = G(mix.bed == null ? 1 : mix.bed); // the bed bus: sustained sound design, ducked like the music
      g.bed.connect(g.carveLo || g.duck); // at a breathing peak the bed leaves the voice its band with the music
      g.buses.add(g.bed);
    }
    for (const b of ['music', 'fx']) {
      const level = mix[b];
      if (S.auto[b] && level > 1e-4) {
        // an automated bus has a reverb of its own whose return runs back through the bus: its lane and its mutes shape the
        // wet signal too, the tails of notes struck before a mute included (scaled by 1 / the bus level, so the wet sits
        // where the shared reverb puts it)
        const n = G(1),
          cv = ctx.createConvolver();
        cv.buffer = conv.buffer;
        g.link(n, cv, G(((pal.reverb.wet == null ? 0.2 : pal.reverb.wet) * 2.2) / level), g[b]);
        g.send[b] = n;
        g.buses.add(n);
      }
    }
    if (S.uses.buffers) g.buses.add(g.voice); // a buffer event may play on the voice bus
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
    if (o.lowpass) g.link(a, g.filter('lowpass', o.lowpass, 0.7), p, bus || g.fx); // spatial: a far source (modules/foley.js)
    else g.link(a, p, bus || g.fx);
    if (rev) g.link(p, g.gain(rev), g.send.fx);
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
    /** A thermal printer feeding a few lines: the stepper motor's buzz, chopped into steps, under the head's ticks. o.dur (0.55 s). */
    printFeed(g, t, o, r) {
      const p = o.pitch || 1,
        d = o.dur || 0.55,
        out = strip(g, o, 0.03),
        s = g.osc('square', 196 * p, t, t + d + 0.05),
        bp = g.filter('bandpass', 1400 * p, 1.6),
        a = g.gain(0),
        steps = Math.round(d * 38);
      curve(a.gain, t, d, steps * 2, u => (Math.floor(u * steps * 2) % 2 ? 0.05 : 0.22) * Math.min(1, (1 - u) * 8, u * 30));
      g.link(s, bp, a, out);
      for (let i = 0; i < steps; i += 2) tick(g, t + (i / steps) * d, out, r.range(0.18, 0.32), r, 5200 * p, 0.002);
    },
    /** The head clicking once against the platen. */
    headTick(g, t, o, r) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.02);
      tick(g, t, out, 0.55, r, 4200 * p, 0.003);
      tick(g, t + 0.026, out, 0.3, r, 3000 * p, 0.003);
      ping(g, t, 1650 * p, 0.12, 0.02, out, 'square');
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
      if (ev.thin && i >= 2) thin(vg.gain, ev, t, skip, end, 0.5 / Math.sqrt(n)); // modules/voicescore.js: the upper voices step back under a phrase
      types.forEach((ty, k) => {
        const o = g.osc(ty, mtof(m) * (ev.wave === 'dark' && k ? 0.5 : 1), t, end);
        o.detune.value = (k ? 1 : -1) * (5 + i * 1.5);
        g.link(o, g.gain(lv[k]), vg);
      });
      g.link(vg, g.pan(n > 1 ? lerp(-0.6, 0.6, i / (n - 1)) : 0), f);
    });
    g.link(f, amp, g.music);
    g.link(amp, g.gain(ev.rev), g.send.music);
  }
  /** A pad's upper voice under the narration's phrases (ev.thin: { regions: [[t0, t1]], depth }): down to 1 − depth, back after. */
  function thin(param, ev, t, skip, end, level) {
    const toCtx = tl => t + (tl - ev.t - skip),
      low = level * (1 - ev.thin.depth);
    for (const [a, b] of ev.thin.regions) {
      const c0 = toCtx(a - 0.12),
        c1 = toCtx(b + 0.05);
      if (c1 <= t || c0 >= end) continue;
      if (c0 <= t) param.setValueAtTime(low, Math.max(0, t));
      else param.setTargetAtTime(low, c0, 0.05);
      if (c1 < end) param.setTargetAtTime(level, c1, 0.18);
    }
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
  /** modules/musicform.js: noise through a band-pass sweeping up and a saw gliding an octave, climbing into a drop. */
  function riserVoice(g, ev, t, r) {
    const d = ev.dur,
      f0 = mtof(ev.note),
      n = g.noise('white', t, t + d + 0.06, r),
      bp = g.filter('bandpass', 260, 1.4),
      a = g.gain(0),
      s = g.osc('sawtooth', f0, t, t + d + 0.06),
      lp = g.filter('lowpass', 350, 1.5),
      sa = g.gain(0);
    env(bp.frequency, t, [
      [0, 260],
      [d, 5200, 1],
    ]);
    env(a.gain, t, [
      [0, 0.0001],
      [d, ev.gain, 1],
      [d + 0.03, 0],
    ]);
    env(s.frequency, t, [
      [0, f0],
      [d, f0 * 2, 1],
    ]);
    env(lp.frequency, t, [
      [0, 350],
      [d, 3600, 1],
    ]);
    env(sa.gain, t, [
      [0, 0.0001],
      [d, ev.gain * 0.35, 1],
      [d + 0.03, 0],
    ]);
    g.link(n, bp, a, g.music);
    g.link(s, lp, sa, g.music);
    g.link(a, g.gain(ev.rev), g.send.music);
  }
  /** modules/musicform.js: the drop lands — a sub falling from 82 to 31 Hz, a low thump of noise, the chord rung high. */
  function impactVoice(g, ev, t, r) {
    const s = g.osc('sine', 82, t, t + 1.9),
      a = g.gain(0),
      n = g.noise('brown', t, t + 0.6, r),
      lp = g.filter('lowpass', 160, 0.7),
      na = g.gain(0);
    env(s.frequency, t, [
      [0, 82],
      [1.0, 31, 1],
    ]);
    env(a.gain, t, [
      [0, 0],
      [0.006, ev.gain],
      [1.7, 0.0001, 1],
    ]);
    env(na.gain, t, [
      [0, ev.gain * 0.8],
      [0.45, 0.0001, 1],
    ]);
    g.link(s, a, g.music);
    g.link(n, lp, na, g.music);
    const N = ev.notes.length;
    ev.notes.forEach((m, i) => bell(g, t + i * 0.02, m + 12, ev.gain * 0.32, 2.4, N > 1 ? lerp(-0.5, 0.5, i / (N - 1)) : 0, 0.7, 0.6, 0.25));
  }
  /**
   * modules/arrange.js: the kit — synthesised, quiet and short, on the music bus (ducked under the voice like the rest of
   * the score). ev.part: kick clap snare rim hat ohat perc (a shaker) tom crash; ev.tone scales a kick's or a tom's pitch.
   */
  function drumVoice(g, ev, t, r) {
    const G = ev.gain,
      tone = ev.tone || 1,
      out = g.pan(ev.pan || 0);
    g.link(out, g.music);
    const amp = (dur, a0, curveTo) => {
      const a = g.gain(0);
      env(a.gain, t, [
        [0, 0],
        [a0 || 0.0015, G],
        [dur, curveTo == null ? 0.0001 : curveTo, 1],
      ]);
      return a;
    };
    const noise = (kind, dur, type, f, q, gain, send) => {
      const n = g.noise(kind, t, t + dur + 0.02, r),
        fl = g.filter(type, f, q),
        a = amp(dur);
      if (gain != null && gain !== 1) g.link(n, fl, g.gain(gain), a, out);
      else g.link(n, fl, a, out);
      if (send) g.link(a, g.gain(send), g.send.music);
      return fl;
    };
    switch (ev.part) {
      case 'kick': {
        const d = 0.36,
          s = g.osc('sine', 150 * tone, t, t + d + 0.05),
          a = amp(d, 0.002);
        env(s.frequency, t, [
          [0, 150 * tone],
          [0.012, 105 * tone, 1],
          [0.11, 47 * tone, 1],
        ]);
        g.link(s, a, out);
        const c = g.osc('triangle', 1400, t, t + 0.02),
          ca = g.gain(0);
        env(ca.gain, t, [
          [0, G * 0.18],
          [0.012, 0.0001, 1],
        ]);
        g.link(c, ca, out); // the beater's click: the kick heard on a phone
        break;
      }
      case 'clap':
        for (let k = 0; k < 3; k++) {
          const tt = t + k * 0.011,
            n = g.noise('white', tt, tt + 0.2, r),
            bp = g.filter('bandpass', 1250, 1.1),
            a = g.gain(0);
          env(a.gain, tt, [
            [0, G * (k === 2 ? 1 : 0.6)],
            [k === 2 ? 0.16 : 0.012, 0.0001, 1],
          ]);
          g.link(n, bp, a, out);
          if (k === 2) g.link(a, g.gain(0.35), g.send.music);
        }
        break;
      case 'snare': {
        noise('white', 0.17, 'highpass', 1500, 0.7, 1, 0.2);
        const s = g.osc('triangle', 190, t, t + 0.1),
          a = amp(0.08);
        g.link(s, g.gain(0.7), a, out);
        break;
      }
      case 'rim': {
        const s = g.osc('triangle', 1700, t, t + 0.06),
          a = amp(0.045);
        g.link(s, a, out);
        noise('white', 0.03, 'bandpass', 3200, 2, 0.6, 0.15);
        break;
      }
      case 'hat':
        noise('white', 0.035, 'highpass', 7500, 0.7);
        break;
      case 'ohat':
        noise('white', 0.22, 'highpass', 6800, 0.7, 1, 0.1);
        break;
      case 'perc': {
        // a shaker: a soft swell of band-passed noise
        const n = g.noise('white', t, t + 0.1, r),
          bp = g.filter('bandpass', 5800, 1.4),
          a = g.gain(0);
        env(a.gain, t, [
          [0, 0],
          [0.012, G],
          [0.07, 0.0001, 1],
        ]);
        g.link(n, bp, a, out);
        break;
      }
      case 'tom': {
        const d = 0.3,
          f = 165 * tone,
          s = g.osc('sine', f, t, t + d + 0.05),
          a = amp(d, 0.002);
        env(s.frequency, t, [
          [0, f * 1.3],
          [0.15, f, 1],
        ]);
        g.link(s, a, out);
        g.link(a, g.gain(0.2), g.send.music);
        break;
      }
      case 'crash': {
        const d = 1.9,
          n = g.noise('white', t, t + d + 0.05, r),
          hp = g.filter('highpass', 4200, 0.7),
          bp = g.filter('peaking', 8200, 1, 5),
          a = g.gain(0);
        env(a.gain, t, [
          [0, G],
          [0.08, G * 0.55, 1],
          [d, 0.0001, 1],
        ]);
        g.link(n, hp, bp, a, out);
        g.link(a, g.gain(0.35), g.send.music);
        break;
      }
    }
  }
  /** modules/arrange.js: the bass — a sawtooth and a sine an octave down through a low-pass that closes after each note. */
  function bassVoice(g, ev, t, skip) {
    const hold = Math.max(0.03, ev.dur - (skip || 0)),
      end = t + hold + 0.1,
      f = mtof(ev.note),
      a = g.gain(0),
      lp = g.filter('lowpass', ev.cutoff, 1.1),
      a0 = Math.max(0, t);
    g.link(g.osc('sawtooth', f, t, end), g.gain(0.45), lp);
    g.link(g.osc('sine', f, t, end), g.gain(0.9), lp);
    env(lp.frequency, a0, [
      [0, ev.cutoff * 2.2],
      [0.18, ev.cutoff, 1],
    ]);
    a.gain.setValueAtTime(0, a0);
    a.gain.linearRampToValueAtTime(ev.gain, a0 + 0.006);
    a.gain.setTargetAtTime(ev.gain * 0.7, a0 + 0.02, 0.12);
    a.gain.setTargetAtTime(0, a0 + hold, 0.025);
    g.link(lp, a, g.music);
  }
  /** modules/arrange.js: the motif's voice — a soft triangle lead with a sine an octave up, a short delay and the room. */
  function leadVoice(g, ev, t) {
    const f = mtof(ev.note),
      d = ev.dur,
      end = t + d + 0.6,
      a = g.gain(0),
      lp = g.filter('lowpass', 1400 + 3000 * ev.bright, 0.6),
      p = g.pan(ev.pan || 0);
    g.link(g.osc('triangle', f, t, end), lp);
    const o2 = g.osc('triangle', f, t, end);
    o2.detune.value = 7;
    g.link(o2, g.gain(0.5), lp);
    g.link(g.osc('sine', f * 2, t, end), g.gain(0.18 * ev.bright), lp);
    env(a.gain, t, [
      [0, 0],
      [0.014, ev.gain],
      [0.2, ev.gain * 0.6, 1],
      [Math.max(0.21, d), ev.gain * 0.45, 1],
      [d + 0.45, 0.0001, 1],
    ]);
    g.link(lp, a, p, g.music);
    if (ev.rev) g.link(p, g.gain(ev.rev), g.send.music);
    if (ev.delay) g.link(p, g.gain(ev.delay), g.delayIn);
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
    if (rev) g.link(p, g.gain(rev), g.send.music);
    if (delay) g.link(p, g.gain(delay), g.delayIn);
  }
  // //@sfx subtle (the default with arrange=on): the automatic effects from a soft palette that never masks the voice —
  // short, low or airy sounds, none of them loud in the 1–4 kHz the voice lives in (and the fx bus dips there too).
  Object.assign(FX, {
    /** a soft tick: a short sine blip with a breath of noise above it */
    softClick(g, t, o, r) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.05);
      ping(g, t, 1250 * p, 0.32, 0.03, out, 'sine');
      tick(g, t, out, 0.08, r, 7000, 0.004);
    },
    /** air moving past: low-passed noise swelling and fading, panned across */
    airSwish(g, t, o, r) {
      const p = o.pitch || 1,
        d = 0.5 / Math.sqrt(p),
        out = strip(g, o, 0.1),
        n = g.noise('pink', t, t + d + 0.1, r),
        lp = g.filter('lowpass', 600, 0.6),
        hp = g.filter('highpass', 180, 0.7),
        a = g.gain(0),
        dir = r.sign(),
        c = o.pan || 0;
      env(lp.frequency, t, [
        [0, 500 * p],
        [d * 0.55, 1900 * p, 1],
        [d, 600 * p, 1],
      ]);
      env(a.gain, t, [
        [0, 0],
        [d * 0.5, 0.55],
        [d, 0],
      ]);
      env(out.pan, t, [
        [0, clamp(c - 0.5 * dir, -1, 1)],
        [d, clamp(c + 0.5 * dir, -1, 1)],
      ]);
      g.link(n, hp, lp, a, out);
    },
    /** a round, low pop: a sine falling an octave, no click */
    softPop(g, t, o) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.08),
        s = g.osc('sine', 420 * p, t, t + 0.18),
        a = g.gain(0);
      env(s.frequency, t, [
        [0, 420 * p],
        [0.07, 210 * p, 1],
      ]);
      env(a.gain, t, [
        [0, 0],
        [0.006, 0.6],
        [0.12, 0.0001, 1],
      ]);
      g.link(s, a, out);
    },
    /** a high, quiet chime: two partials above the voice's band */
    chimeSoft(g, t, o) {
      const p = o.pitch || 1,
        out = strip(g, o, 0.4);
      ping(g, t, 1760 * p * 2, 0.22, 0.9, out);
      ping(g, t + 0.004, 1760 * p * 3.01, 0.1, 0.6, out);
    },
  });
  /** The soft palette's cut, title and accent sounds, and the signature the director scores accents from. */
  const SUBTLE_PALETTE = { signature: ['softPop', 'softClick', 'chimeSoft'], transition: { fx: 'airSwish', gain: 0.5 }, title: { fx: 'softClick', gain: 0.45 }, accent: { fx: 'softPop', gain: 0.45 } };
  /** An automatic effect from a style's palette → its soft counterpart. */
  const SUBTLE_FX = { whoosh: 'airSwish', slide: 'airSwish', brushSweep: 'airSwish', pop: 'softPop', bloop: 'softPop', plop: 'softPop', boing: 'softPop', squeak: 'softClick', click: 'softClick', headTick: 'softClick', shutter: 'softClick', chime: 'chimeSoft', sparkle: 'chimeSoft', shine: 'chimeSoft', glassPing: 'chimeSoft', zap: 'softClick' };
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
  const S = { ready: false, events: [], mix: {}, palette: { reverb: {} }, uses: {}, auto: {}, recipes: {}, data: new Map() }; // the composed session
  /** Write the music as data: pads, sub, arpeggio notes and stingers for the whole video. */
  function compose() {
    if (S.genre) return composeGenre();
    if (S.arrange) return composeArranged();
    const ev = [],
      beat = S.beat,
      bar = beat * 4,
      bars = Math.max(1, Math.round(S.duration / bar)), // a video shorter than half a bar still gets its one chord (the stingers read it)
      r = rng(seedOf(S.seed, 'music')),
      key = S.key,
      TZ = tensionCurve(), // a tension curve (modules/tension.js): the intensity follows it continuously instead of stepping per scene
      FM = S.form, // a form (modules/musicform.js): intro, build, drop, landing shape the bars they cover
      FC = FM ? Math.max(...S.sceneMusic.map(m => m.cutoff)) : 0;
    let centre = 63;
    const chordAt = [];
    for (let b = 0; b < bars; b++) {
      const t = b * bar,
        i = S.sceneAt(t),
        M = S.sceneMusic[i],
        F = FM ? Reel.musicform.at(FM, b) : null, // this bar's section: its own intensity, and multipliers on what that gives
        I = F ? F.level : TZ ? TZ(t + bar / 2) : S.intensity[i],
        sc = SCALES[M.scale],
        last = !S.loop && b === bars - 1; // a loop has no last bar: its final chord leads back into the first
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
      chordAt.push(S.voicescore ? { t, notes, d, chord: M.chord, upper, scale: M.scale } : { t, notes });
      const pad = {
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
      };
      // in a form the filter follows the sections alone: from the video's brightest mood, so a scene's darker mood never dims a drop
      if (F) Object.assign(pad, { gain: pad.gain * F.pad, cutoff: FC * lerp(0.75, 1.5, I) * F.cutoff, section: F.name });
      ev.push(pad);
      if (M.subOn && !(F && F.sub === 0)) {
        let n = 36 + rootPc;
        if (n > 45) n -= 12;
        const sub = { type: 'sub', t, dur: bar, note: n, gain: M.sub * lerp(0.6, 1, I), pulse: M.pulse, beat };
        if (F) Object.assign(sub, { gain: sub.gain * F.sub, pulse: F.pulse > 0 ? Math.max(M.pulse, F.pulse) : F.pulse < 0 ? 0 : M.pulse });
        ev.push(sub);
      }
      if (M.arpOn && !last) {
        const A = F ? Object.assign({}, M.arp, { rate: M.arp.rate * (F.name === 'build' && F.last && F.next === 'drop' ? 2 : 1) }) : M.arp, // the build's last bar doubles
          fa = F ? F.arp : 1,
          fg = F ? F.arpGain : 1,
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
            vel = r(),
            Is = TZ ? TZ(t + (s * beat) / A.rate) : I; // each note at its own point on the curve
          if (roll > A.prob * lerp(0.55, 1.05, Is) * (acc ? 1.15 : 0.85) * fa) continue;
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
            gain: A.gain * (acc ? 1 : 0.7) * lerp(0.75, 1, vel) * lerp(0.7, 1.1, Is) * fg,
            dur: (beat / A.rate) * 2.4,
            pan: s % 2 ? 0.35 : -0.35,
            bright: lerp(0.3, 0.9, Is),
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
      if (STINGERS[S.stingers[k]] && i < S.scenes) ev.push({ type: 'sting', name: S.stingers[k], t, notes: c.notes, gain: 0.8 * (S.stingGain[i] == null ? 1 : S.stingGain[i]) });
    }
    if (FM) ev.push(...formVoices(FM, chordAt, bar));
    S.chords = chordAt; // the chord of every bar: mix.stingers ring in it
    return S.voicescore ? listen(ev, chordAt, beat, bar) : ev;
  }
  /**
   * modules/musicgenres.js: the score in a genre — composed as data on this session's bars (sections on the tension peak
   * or the form, the ending on the last cut, hits on the cuts that fall on a beat, room under the narrator's phrases with
   * voicescore) and rendered by Reel.instruments into ONE stereo buffer, a buffer event on the music bus (made the first
   * time a graph needs it). A stinger rings in the bar's chord as always.
   */
  function composeGenre() {
    const beat = S.beat,
      bar = beat * 4,
      bars = Math.max(1, Math.round(S.duration / bar)),
      TZ = tensionCurve(),
      level = TZ || (t => S.intensity[S.sceneAt(t)]);
    let rows = null;
    if (Array.isArray(S.genre.sections) && Reel.timeAt)
      rows = S.genre.sections.map((row, k) => {
        const t = typeof row[0] === 'number' ? row[0] : Reel.timeAt(row[0]);
        if (!(t >= -1e-6 && t < S.duration)) throw new Error(`music.sections[${k}][0]: ${JSON.stringify(row[0])} is outside the video (0–${S.duration.toFixed(3)} s)`);
        return [Math.round(t / bar + 1e-9), row[1]];
      });
    let plan = null;
    if (S.voicescore && Reel.voicescore) {
      const VS = Reel.voicescore,
        words = VS.words();
      plan = VS.plan({ words: words.length ? words : S.words, voice: root.__VOICE__ || null, narrationAt: S.narrationAt, beat, duration: S.duration });
      S.voiceplan = plan;
    }
    const A = Reel.genres.compose({
      cfg: S.genre,
      bars,
      beat,
      duration: S.duration,
      key: S.genre.key == null ? S.key : S.genre.key,
      seed: S.seed,
      loop: S.loop,
      peak: bars >= 4 ? Reel.arrange.peakBar(bars, bar, level) : null,
      form: S.form ? S.form.sections : null,
      rows,
      cuts: S.starts.slice(1, S.scenes),
      tension: TZ,
      inside: plan ? t => plan.inside(t, 0.05) : null,
      space: S.voicescore && S.voicescore.space,
      level: GENRE_LUFS,
      sr: 48000,
    });
    const ev = [{ type: 'buffer', key: 'genre:score', t: 0, end: S.duration, gain: 1, bus: 'music', pan: 0, rate: 1, loop: false, bed: true, score: true }];
    for (const k in S.stingers) {
      const i = +k,
        t = S.starts[i] + 0.03,
        c = A.chords.filter(x => x.t <= t + 1e-3).pop() || A.chords[0];
      if (STINGERS[S.stingers[k]] && i < S.scenes) ev.push({ type: 'sting', name: S.stingers[k], t, notes: c.notes, gain: 0.8 * (S.stingGain[i] == null ? 1 : S.stingGain[i]) });
    }
    S.chords = A.chords;
    S.genreScore = A.score;
    S.arrangement = { genre: A.genre, feel: A.feel, sections: A.sections, bars, tempo: S.tempo, key: A.keyName, mode: A.mode, energy: A.energy, instruments: A.instruments, chords: A.chords.map(c => c.name), melody: A.melody.length, cutHits: A.cutHits, endBar: A.endBar };
    return ev;
  }
  /**
   * modules/arrange.js: the arranged score — sections, a progression, a groove, a bass line, a motif (Reel.arrange.compose,
   * pure data) on this session's bars. The form's voices join it when the video has one (the riser and the impact of
   * modules/musicform.js); a stinger rings in the bar's chord as always.
   */
  function composeArranged() {
    const beat = S.beat,
      bar = beat * 4,
      bars = Math.max(1, Math.round(S.duration / bar)),
      TZ = tensionCurve(),
      level = TZ || (t => S.intensity[S.sceneAt(t)]);
    let rows = null;
    if (Array.isArray(S.arrange.sections) && Reel.timeAt)
      rows = S.arrange.sections.map((row, k) => {
        const t = typeof row[0] === 'number' ? row[0] : Reel.timeAt(row[0]);
        if (!(t >= -1e-6 && t < S.duration)) throw new Error(`music.arrange.sections[${k}][0]: ${JSON.stringify(row[0])} is outside the video (0–${S.duration.toFixed(3)} s)`);
        return [Math.round(t / bar + 1e-9), row[1]];
      });
    const A = Reel.arrange.compose({
      bars,
      beat,
      key: S.key,
      seed: S.seed,
      loop: S.loop,
      mood: S.mood,
      cfg: S.arrange,
      music: b => S.sceneMusic[S.sceneAt(b * bar)],
      SCALES,
      CHORDS,
      degree,
      peak: bars >= 4 ? Reel.arrange.peakBar(bars, bar, level) : null,
      form: S.form ? S.form.sections : null,
      rows,
    });
    const ev = A.events.filter(e => e.t < S.duration);
    for (const k in S.stingers) {
      const i = +k,
        t = S.starts[i] + 0.03,
        c = A.chords.filter(x => x.t <= t + 1e-3).pop() || A.chords[0];
      if (STINGERS[S.stingers[k]] && i < S.scenes) ev.push({ type: 'sting', name: S.stingers[k], t, notes: c.notes, gain: 0.8 * (S.stingGain[i] == null ? 1 : S.stingGain[i]) });
    }
    if (S.form) ev.push(...formVoices(S.form, A.chords, bar));
    S.chords = A.chords;
    S.arrangement = { feel: A.feel, sections: A.sections, bars, tempo: S.tempo, motif: A.motif };
    return ev;
  }
  /**
   * modules/musicform.js: the form's own voices — a riser over the build's last bar into each drop (up to its declared
   * silence) and an impact on the drop's first beat, in the drop's chord. Music-bus events, data like the rest of the score.
   */
  function formVoices(FM, chords, bar) {
    const out = [],
      cfg = FM.cfg || {},
      beat = bar / 4;
    FM.sections.forEach((s, k) => {
      if (s.name !== 'drop') return;
      const c = chords[Math.min(chords.length - 1, s.bar)] || chords[0],
        hush = FM.silences.find(x => Math.abs(x.t1 + 0.005 - s.t) < 1e-3),
        prev = FM.sections[k - 1];
      if (cfg.riser !== false && prev && s.bar > 0) {
        const t0 = Math.max(prev.t, s.t - bar),
          t1 = hush ? hush.t0 : s.t;
        if (t1 - t0 >= beat) out.push({ type: 'riser', t: +t0.toFixed(6), dur: +(t1 - t0).toFixed(6), note: c.notes[0] + 12, gain: 0.32, rev: 0.4 });
      }
      if (cfg.impact !== false) out.push({ type: 'impact', t: s.t, notes: c.notes.slice(), gain: 0.85 });
    });
    return out;
  }
  /**
   * modules/voicescore.js: the score listens to the narration — space under the phrases, pickups in the breaths, the
   * harmony after a sentence (its pitch: window.__VOICE__.pitch). Only with `voicescore: { follow: true }`.
   */
  function listen(ev, chords, beat, bar) {
    const VS = Reel.voicescore,
      words = VS.words(),
      P = VS.plan({ words: words.length ? words : S.words, voice: root.__VOICE__ || null, narrationAt: S.narrationAt, beat, duration: S.duration });
    const voicing = (c, d, chord) => {
      const sc = SCALES[c.scale],
        rootPc = (((S.key + degree(sc, d)) % 12) + 12) % 12,
        centre = c.upper.reduce((s, m) => s + m, 0) / c.upper.length,
        upper = CHORDS[chord].map(o => {
          let m = 60 + ((((S.key + degree(sc, d + o)) % 12) + 12) % 12);
          while (m < centre - 6) m += 12;
          while (m >= centre + 6) m -= 12;
          return m;
        });
      return { rootPc, upper, notes: [...new Set([48 + rootPc - (rootPc > 6 ? 12 : 0), ...upper])].sort((x, y) => x - y) };
    };
    const M = t => S.sceneMusic[S.sceneAt(t)];
    const out = VS.apply(ev, { cfg: S.voicescore, plan: P, bar, beat, chords, voicing, arpGain: t => M(t).arp.gain, reverb: t => M(t).reverb, duckDb: S.mix.duckDb });
    S.voiceplan = P; // what the score heard: its phrases and turns (the tests read it)
    for (const c of chords) c.notes = (out.find(e => e.type === 'pad' && Math.abs(e.t - c.t) < 1e-6) || c).notes; // a stinger rings in the turned chord
    return out;
  }
  /**
   * The intensity hook: the tension curve's Reel.tension.at (global seconds → 0…1) when the video has one, else null —
   * then every bar takes its scene's intensity from the director's plan, exactly as before.
   */
  function tensionCurve() {
    const T = Reel.tension;
    return T && typeof T.active === 'function' && T.active() ? T.at : null;
  }
  /** Start one event on a graph. `when` = context time, `skip` = seconds already elapsed (seek into a sustained event). */
  function fire(g, ev, when, skip) {
    if (g.stem && busOf(ev) !== g.stem) return; // a stem: only the events of its bus play
    if (g.part && (busOf(ev) === 'voice') !== (g.part === 'clock')) return; // a warped bounce: the voice bus on the clock, the rest in world time
    const r = rng(seedOf(S.seed, ev.type, ev.id)),
      held = ev.type === 'pad' || ev.type === 'sub' || ev.type === 'bass' || (ev.type === 'buffer' && ev.bed);
    if (skip > 0 && !held) return; // one-shots that already started are not replayed
    if (g.offline) g.cur = { end: when, exits: [] }; // the bounce notes where the voice plugs in and when its last source stops
    if (ev.type === 'pad') padVoice(g, ev, when, skip);
    else if (ev.type === 'sub') subVoice(g, ev, when, skip);
    else if (ev.type === 'arp') bell(g, when, ev.note, ev.gain, ev.dur, ev.pan, ev.bright, ev.rev, ev.delay);
    else if (ev.type === 'sting') STINGERS[ev.name](g, when, ev, r);
    else if (ev.type === 'fx') FX[ev.fx](g, when, ev, r);
    else if (ev.type === 'buffer') bufferVoice(g, ev, when, skip);
    else if (ev.type === 'riser') riserVoice(g, ev, when, r);
    else if (ev.type === 'impact') impactVoice(g, ev, when, r);
    else if (ev.type === 'drum') drumVoice(g, ev, when, r);
    else if (ev.type === 'bass') bassVoice(g, ev, when, skip);
    else if (ev.type === 'lead') leadVoice(g, ev, when);
    if (g.cur) {
      g.voices.push(g.cur);
      g.cur = null;
    }
  }
  /** The bus an event is heard on — what a stem keeps (a stinger is music, even the ones that borrow an effect). */
  const busOf = ev => (ev.type === 'fx' ? 'fx' : ev.type === 'buffer' ? ev.bus || 'fx' : 'music');
  /** The node a bus name plays into. */
  const busNode = (g, name) => (name === 'bed' ? g.bed : g[name]) || g.fx;

  // ══════════════════════════ buffer events ═════════════════════════════════
  /**
   * The samples of a buffer event's key, { sr, channels } (Reel.synth's shape) — made once: a synth recipe with Reel.synth
   * (the same bytes everywhere), a narration sample from the decoded narration (cut, trimmed like the voice, looped).
   * null when it cannot be made here (a narration sample before the narration is decoded, in the live player).
   */
  function bufferData(g, key) {
    const rc = S.recipes[key];
    if (!rc) throw new Error(`audio: no buffer '${key}' — a buffer event names a key that sound.js (or Reel.audio.buffers) made`);
    if (rc.kind === 'data') return rc.data;
    if (rc.kind === 'genre') {
      // the genre score: every instrument and the mix in pure JS (Reel.instruments), the same samples everywhere
      if (!S.data.has(key)) S.data.set(key, Reel.instruments.render(rc.score));
      return S.data.get(key);
    }
    if (rc.kind === 'synth') {
      if (!S.data.has(key)) {
        let b = Reel.synth.make(rc.spec);
        if (rc.seamless) b = Reel.synth.seamless(b, rc.seamless);
        if (rc.fade) b = Reel.synth.fade(b, { in: rc.fade, out: rc.fade });
        if (rc.loop > 1) b = Reel.synth.loop(b, rc.loop);
        if (rc.room) b = Reel.synth.room(b, rc.room); // the set's room, its tail baked in (styles/_acoustics.js)
        S.data.set(key, b);
      }
      return S.data.get(key);
    }
    const voice = g.voiceBuf || S.voiceBuffer;
    if (!voice) return null;
    const cache = voice.samples || (voice.samples = new Map());
    if (!cache.has(key)) {
      const chs = [];
      for (let c = 0; c < voice.numberOfChannels; c++) chs.push(voice.getChannelData(c));
      const k = voice.trim || (voice.trim = voiceTrim(voice)),
        src = { sr: voice.sampleRate, channels: chs };
      let b = Reel.synth.cut(src, rc.t0 - S.narrationAt, rc.t1 - S.narrationAt, { zeroCross: rc.zeroCross });
      b = Reel.synth.gain(b, k);
      if (rc.fade) b = Reel.synth.fade(b, { in: rc.fade, out: rc.fade });
      if (rc.loop > 1) b = Reel.synth.loop(b, rc.loop);
      cache.set(key, b);
    }
    return cache.get(key);
  }
  /** A buffer event's gain at timeline time T: its level × its fades × its own lane. */
  function bufferEnv(ev, T, end) {
    let v = ev.gain == null ? 1 : ev.gain;
    if (ev.fadeIn > 0 && T < ev.t + ev.fadeIn) v *= clamp((T - ev.t) / ev.fadeIn);
    if (ev.fadeOut > 0 && T > end - ev.fadeOut) v *= clamp((end - T) / ev.fadeOut);
    if (ev.lanes) v *= dB(laneDb(ev.lanes, T));
    if (ev.gainAt) v *= ev.gainAt(T); // foley's air: the level of the movement it follows
    return v;
  }
  /** Play one buffer event: source → gain (fades, lane) → pan → its bus. `skip`: seconds of it already past (a seek). */
  /**
   * A sound of the designed library (modules/sfx.js) as an effect: FX[name] for every name of Reel.sfx. The buffer is made
   * by Reel.sfx.make — pure JS, the same bytes everywhere — at the event's pitch and variation, a tuned sound in the
   * score's key and the scale of the scene it plays in; it runs through the same strip as every effect (gain, pan, the
   * bus reverb send).
   */
  function libVoice(g, when, ev, name) {
    const L = Reel.sfx,
      def = L.LIB[name],
      M = def.tuned && S.ready && S.sceneMusic && S.sceneMusic.length ? S.sceneMusic[S.sceneAt(clamp(isFinite(ev.t) ? ev.t : 0, 0, S.duration))] : null,
      scale = (M && M.scale) || 'major',
      tune = def.tuned ? { key: S.key || 0, scale: SCALES[scale] || SCALES.major } : null,
      variation = ev.variation || 0,
      key = 'sfx:' + [name, L.pitchKey(ev.pitch), variation, tune ? tune.key + '/' + scale : ''].join('|');
    let ab = g.abuf.get(key);
    if (!ab) {
      const data = L.make(name, { pitch: ev.pitch, variation, tune });
      ab = g.ctx.createBuffer(data.channels.length, data.channels[0].length, data.sr);
      data.channels.forEach((c, k) => ab.copyToChannel(c, k));
      g.abuf.set(key, ab);
    }
    const src = g.ctx.createBufferSource(),
      stop = when + ab.duration + 0.01;
    src.buffer = ab;
    g.link(src, strip(g, ev, def.rev));
    src.start(Math.max(0, when));
    src.stop(Math.max(0.01, stop));
    if (g.cur && stop > g.cur.end) g.cur.end = stop;
    g.track(src);
  }
  /** The effect function of a library sound (modules/sfx.js registers one per name into FX). */
  const library = name => (g, t, o) => libVoice(g, t, o || {}, name);
  function bufferVoice(g, ev, when, skip) {
    const data = bufferData(g, ev.key);
    if (!data) return;
    let ab = g.abuf.get(ev.key);
    if (!ab) {
      ab = g.ctx.createBuffer(data.channels.length, Math.max(1, data.channels[0].length), data.sr);
      data.channels.forEach((c, k) => ab.copyToChannel(c, k));
      g.abuf.set(ev.key, ab);
    }
    const rate = ev.rate || 1,
      end = ev.end != null ? ev.end : ev.t + ab.duration / rate, // a bed ends at its `to`; a cue when its buffer does
      span = end - ev.t;
    if (skip >= span - 1e-4 || (!ev.loop && skip * rate >= ab.duration)) return;
    const src = g.ctx.createBufferSource(),
      a = g.gain(bufferEnv(ev, ev.t + skip, end)),
      p = g.pan(ev.panAt ? ev.panAt(ev.t + skip) : ev.pan),
      at = T => when + (T - ev.t - skip);
    src.buffer = ab;
    src.loop = !!ev.loop;
    if (rate !== 1) src.playbackRate.value = rate;
    if (ev.fadeIn > 0 || ev.fadeOut > 0 || ev.lanes || ev.gainAt) automate(a.gain, T => bufferEnv(ev, T, end), ev.t + skip, end, at);
    if (ev.panAt) automate(p.pan, T => clamp(ev.panAt(T), -1, 1), ev.t + skip, end, at); // spatial: the pan follows its source
    if (ev.lowpass) g.link(src, a, g.filter('lowpass', ev.lowpass, 0.7), p, busNode(g, ev.bus)); // spatial: a far source is duller
    else g.link(src, a, p, busNode(g, ev.bus));
    const stop = when + (span - skip);
    src.start(Math.max(0, when), ev.loop ? (skip * rate) % ab.duration : skip * rate);
    src.stop(Math.max(0.01, stop));
    if (g.cur && stop > g.cur.end) g.cur.end = stop;
    g.track(src);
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
  const CARVE_DB = -5, // the genre score's dip at the voice's presence, under a phrase
    GENRE_LUFS = -16; // the genre score's own loudness (the music bus's level, mix.music, then places it under the voice)
  const FX_DIP = 4; // dB: how far a designed palette's fx bus dips around 2 kHz under a spoken word
  /**
   * The peak of a narrated, breathing mix (S.peakMix), at full lift (tension 0.95; Reel.tension.drivers.lift):
   *   carve   under a phrase the music's voice band (bells at `lo` and `hi` Hz, Q `q`) goes down by what the curve's music
   *           lane lifted the bus + the third of the duck the peak used to give back + `under` dB — so a word keeps its
   *           margin where the music is loudest, while the broadband duck (and the climax's weight below the voice) is as
   *           it was; flat in every breath
   *   open    in a breath between phrases (a pause of 1 s or more) the music comes up `open` dB over the bus level
   *   bright  a high shelf of `bright` dB at `shelf` Hz on the music, above the voice's band
   *   wide    the music's side × (1 + `wide`): wider, the sum of its channels unchanged
   *   step    seconds between the carve's targets inside a long phrase (the curve moves under it)
   */
  const PEAK = { under: 4, lo: 650, hi: 2500, q: 0.9, open: 1.5, bright: 3, shelf: 5200, wide: 0.45, step: 0.5 };
  /**
   * The classic (and the subtle) effects under a word: an effect that sounds on a spoken word — from 0.1 s before its
   * moment to `reach` s after it — has the fx bus set `db` lower for exactly that word (± `pad`, eased in `attack`, out in
   * `release`; `pad` is the margin `reely qa` judges a word with, two spans under `join` s apart are one). At a breathing
   * peak the step deepens by what the curve's fx lane lifted the bus. The designed palettes place their sounds under the
   * voice themselves (modules/sfx.js UNDER); a word no effect touches, and every moment between the words, sound as they
   * always did. `mix: { fxUnder: 0 }` turns it off.
   */
  const FX_UNDER = { db: 8, reach: 0.8, before: 0.1, pad: 0.12, join: 0.25, attack: 0.012, release: 0.05 };
  /** The spans [{ t0, t1, db }] (merged, timeline seconds) of the words an automatic effect (its time in `fx`) sounds on → where the fx bus steps under. */
  function underSpans(fx, words, db) {
    const out = [];
    if (!(db > 0) || !words || !words.length || !fx.length) return out;
    for (const w of words) {
      if (!fx.some(t => w.t1 > t - FX_UNDER.before && w.t0 < t + FX_UNDER.reach)) continue;
      const a = w.t0 - FX_UNDER.pad,
        b = w.t1 + FX_UNDER.pad,
        last = out[out.length - 1];
      if (last && a <= last.t1 + FX_UNDER.join) last.t1 = Math.max(last.t1, b);
      else out.push({ t0: a, t1: b, db });
    }
    return out;
  }
  /** dB the peak's carve takes off the music's voice band under a phrase at timeline time T (positive: down; 0 off the peak). */
  function carveDb(T) {
    const TZ = tensionCurve(),
      PK = S.peakMix;
    if (!TZ || !PK) return 0;
    const z = TZ(T),
      L = Reel.tension.drivers.lift(z) * PK.depth,
      up = PK.lane ? Math.max(0, Reel.tension.drivers.laneDb('music', z)) : 0;
    return L > 0 ? 0.35 * S.mix.duckDb * Math.min(1, L) + up + PEAK.under * L : 0;
  }
  /**
   * How deep the music sits under a phrase at timeline time T, in the voice's band, in dB (positive: down): the written
   * duckDb — a third shallower where a curve has lifted — and, in a breathing narrated mix (S.peakMix), the peak's carve.
   */
  function duckDepth(T) {
    const TZ = tensionCurve();
    if (!TZ) return S.mix.duckDb;
    const L = Reel.tension.drivers.lift(TZ(T));
    return S.mix.duckDb * (1 - 0.35 * L) + carveDb(T);
  }
  function scheduleDuck(g, T0, toCtx, regions) {
    regions = regions || S.regions;
    const P = S.duckP || DUCK,
      p = g.duck.gain,
      depth = dB(-S.mix.duckDb),
      lead = P.lead,
      tail = P.hold,
      now = Math.max(0, toCtx(T0));
    p.cancelScheduledValues(0);
    const inside = regions.some(r => T0 >= r.t0 - lead && T0 < r.t1 + tail);
    // a tension curve (modules/tension.js): in a breath where the curve is calm the duck holds part of its depth (all of it
    // at 0.25 and under; as authored from 0.5), so the music only swells between the phrases where the curve asks for it
    const TZ = tensionCurve();
    let open = k => {
        if (!TZ || k < 0) return 1;
        const r = regions[k],
          nx = regions[k + 1],
          T = nx ? (r.t1 + nx.t0) / 2 : r.t1 + 1,
          h = Reel.tension.holdAt ? Reel.tension.holdAt(T) : Math.max(0, Math.min(1, (0.5 - TZ(T)) / 0.25));
        return h > 0 ? Math.pow(depth, h) : 1;
      };
    // … and where it climbs past 0.5: a breathing narrated mix (PEAK) deepens the duck under a phrase by what the curve
    // lifted the music and opens the breaths wider; any other mix presses on under the voice, up to a third shallower
    const PK = TZ && S.peakMix ? S.peakMix : null,
      liftAt = T => Reel.tension.drivers.lift(TZ(T));
    const under = k => {
      if (!TZ || k < 0) return depth;
      const r = regions[k];
      const L = liftAt((r.t0 + r.t1) / 2);
      return L > 0 ? dB(-S.mix.duckDb * (1 - 0.35 * L)) : depth;
    };
    if (PK) {
      const o0 = open;
      open = k => {
        const v = o0(k);
        if (k < 0) return v;
        const r = regions[k],
          nx = regions[k + 1];
        return v * dB(PEAK.open * PK.depth * liftAt(nx ? (r.t1 + nx.t0) / 2 : r.t1 + 1));
      };
    }
    let before = -1,
      now_ = -1;
    for (let k = 0; k < regions.length; k++) {
      if (regions[k].t1 + tail <= T0) before = k;
      if (T0 >= regions[k].t0 - lead && T0 < regions[k].t1 + tail) now_ = k;
    }
    p.setValueAtTime(inside ? under(now_) : open(before), now);
    regions.forEach((r, k) => {
      if (r.t1 + tail <= T0) return;
      if (r.t0 - lead > T0) p.setTargetAtTime(under(k), toCtx(r.t0 - lead), P.attack);
      p.setTargetAtTime(open(k), toCtx(r.t1 + tail), P.release);
    });
    if (g.carveLo) {
      // the peak's carve follows the duck's regions: the voice's band down by carveDb under a phrase (stepping with the
      // curve inside a long one), flat in the breaths
      const bands = [g.carveLo.gain, g.carveHi.gain];
      for (const c of bands) {
        c.cancelScheduledValues(0);
        c.setValueAtTime(inside ? -carveDb(T0) : 0, now);
      }
      regions.forEach(r => {
        if (r.t1 + tail <= T0) return;
        for (const c of bands) {
          if (r.t0 - lead > T0) c.setTargetAtTime(-carveDb(r.t0), toCtx(r.t0 - lead), P.attack);
          for (let t = r.t0 + PEAK.step; t < r.t1 + tail - 1e-6; t += PEAK.step) if (t > T0) c.setTargetAtTime(-carveDb(t), toCtx(t), PEAK.step / 2);
          c.setTargetAtTime(0, toCtx(r.t1 + tail), P.release);
        }
      });
    }
    if (g.peakTone) {
      // the peak's colour on the music: brighter and wider as the curve lifts (a pure function of T: the same at a seek)
      const L = T => (TZ ? liftAt(T) * PK.depth : 0),
        end = S.duration + loopTail();
      automate(g.peakTone.gain, T => PEAK.bright * L(T), T0, end, toCtx);
      for (let c = 0; c < 2; c++) {
        automate(g.width.same[c].gain, T => 1 + (PEAK.wide * L(T)) / 2, T0, end, toCtx);
        automate(g.width.cross[c].gain, T => (-PEAK.wide * L(T)) / 2, T0, end, toCtx);
      }
    }
    if (g.fxUnder) {
      // the classic effects step under the words they sound on (FX_UNDER); 1 everywhere else
      const q = g.fxUnder.gain;
      q.cancelScheduledValues(0);
      const on = S.fxUnder.find(r => T0 >= r.t0 && T0 < r.t1);
      q.setValueAtTime(on ? dB(-on.db) : 1, now);
      for (const r of S.fxUnder) {
        if (r.t1 <= T0) continue;
        if (r.t0 > T0) q.setTargetAtTime(dB(-r.db), toCtx(r.t0), FX_UNDER.attack);
        q.setTargetAtTime(1, toCtx(r.t1), FX_UNDER.release);
      }
    }
    if (g.carve) {
      // the genre score's carve follows the same regions: CARVE_DB at 2.2 kHz under a phrase, flat in the breaths
      const c = g.carve.gain;
      c.cancelScheduledValues(0);
      c.setValueAtTime(inside ? CARVE_DB : 0, now);
      for (const r of regions) {
        if (r.t1 + tail <= T0) continue;
        if (r.t0 - lead > T0) c.setTargetAtTime(CARVE_DB, toCtx(r.t0 - lead), P.attack);
        c.setTargetAtTime(0, toCtx(r.t1 + tail), P.release);
      }
    }
    if (g.fxDip) {
      // a designed palette's effects leave the voice its band: FX_DIP dB down around 2 kHz while a word is spoken — at a
      // breathing peak (S.peakMix) deeper by what the curve's fx lane lifted the bus there, so the stingers keep the margin
      const q = g.fxDip.gain,
        dip = T => -FX_DIP - (PK && PK.fxLane ? Math.max(0, Reel.tension.fxAt ? Reel.tension.fxAt(T) : Reel.tension.drivers.laneDb('fx', TZ(T))) * PK.depth : 0);
      q.cancelScheduledValues(0);
      q.setValueAtTime(inside ? dip(T0) : 0, now);
      for (const r of regions) {
        if (r.t1 + tail <= T0) continue;
        if (r.t0 - lead > T0) q.setTargetAtTime(dip(r.t0), toCtx(r.t0 - lead), P.attack);
        if (PK) for (let t = r.t0 + PEAK.step; t < r.t1 + tail - 1e-6; t += PEAK.step) if (t > T0) q.setTargetAtTime(dip(t), toCtx(t), PEAK.step / 2);
        q.setTargetAtTime(0, toCtx(r.t1 + tail), P.release);
      }
    }
    // the mix's automation, on the bus levels themselves (and on an automated bus's reverb send): lanes and mutes
    for (const b of BUSES)
      if (S.auto[b] && b !== 'master') {
        const node = busNode(g, b),
          level = b === 'bed' ? (S.mix.bed == null ? 1 : S.mix.bed) : S.mix[b],
          end = autoEnd(b);
        automate(node.gain, T => level * laneGain(b, T), T0, end, toCtx);
      }
    if (S.auto.master || S.loop) {
      // a master lane (or mute 'all') and the closing fade in one curve; a loop has no closing fade
      const D = S.duration,
        fade = T => (S.loop || T <= D - 1.1 ? 1 : clamp((D - T) / 1.1));
      automate(g.master.gain, T => S.mix.master * laneGain('master', T) * fade(T), T0, S.loop ? autoEnd('master') : Math.max(D, autoEnd('master')), toCtx);
      return;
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
    if (!buf || skip >= buf.duration || (g.stem && g.stem !== 'voice')) return;
    const s = g.ctx.createBufferSource();
    s.buffer = S.mic ? micBuffer(g, buf) : buf; // modules/mic.js: the take as each scene hears it (the trim stays the take's own)
    g.link(s, g.gain(buf.trim || (buf.trim = voiceTrim(buf))), g.voice);
    s.start(Math.max(0, when), Math.max(0, skip));
    g.track(s);
  }

  /**
   * modules/mic.js: the decoded take through the session's voice plan (proximity, place, colour) — made once per decoded
   * buffer, in pure JS (Reel.mic.process), so the same take gives the same samples in the player and in the bounce.
   */
  function micBuffer(g, buf) {
    if (buf.mic) return buf.mic;
    const chs = [];
    for (let c = 0; c < buf.numberOfChannels; c++) chs.push(buf.getChannelData(c));
    const y = Reel.mic.process({ sr: buf.sampleRate, channels: chs }, S.mic, S.narrationAt),
      ab = g.ctx.createBuffer(y.channels.length, Math.max(1, y.channels[0].length), y.sr);
    y.channels.forEach((c, k) => ab.copyToChannel(c, k));
    return (buf.mic = ab);
  }

  /**
   * A music file (//@music file=track.mp3) instead of the generative score: level-matched to about −20 LUFS, looped
   * when it is shorter than the video, and fed into the same duck as the generated music, so narration still wins.
   */
  function playTrack(g, buf, when, skip) {
    if (!buf || (g.stem && g.stem !== 'music')) return;
    const s = g.ctx.createBufferSource();
    s.buffer = buf;
    s.loop = buf.duration < S.duration;
    if (buf.trackTrim == null) {
      const chs = [];
      for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) chs.push(buf.getChannelData(c));
      const l = loudness(chs.length === 1 ? [chs[0], chs[0]] : chs, buf.sampleRate) - (chs.length === 1 ? 3.01 : 0);
      buf.trackTrim = isFinite(l) ? dB(clamp(-20 - l, -20, 20)) : 1;
    }
    if (S.auto.music) g.link(s, g.gain(buf.trackTrim / 0.42), g.music); // through the music bus, whose level carries the lane
    else g.link(s, g.gain(buf.trackTrim * (S.mix.music / 0.42)), g.duck);
    const at = Math.max(0, skip);
    s.start(Math.max(0, when), s.loop ? at % buf.duration : Math.min(at, buf.duration));
    g.track(s);
  }

  /**
   * The composer's tempo rule: //@music tempo= (or the video's music.tempo), else the mood's; with lock=on (the default)
   * rounded so a whole number of bars (1–6) fills a //@sceneDuration — every cut lands on a bar line; a genre in a video
   * whose scenes have lengths of their own keeps its tempo (lock off unless //@music lock=on). `o.lock` overrides
   * //@music lock (what `reely narrate --grid` asks for). → { tempo, authored, lock, mood }
   */
  function tempoRule(o = {}) {
    const meta = o.meta || {},
      mm = meta.music || {},
      vm = (o.video && o.video.music) || {},
      GN = genreOf(mm, vm), // modules/musicgenres.js: a genre brings its own mood (the effects' palette) and tempo
      mood = vm.mood || mm.mood || (GN ? GN.mood : Object.assign({ mood: 'dreamy' }, o.style && o.style.sfxPalette).mood),
      authored = +(vm.tempo || mm.tempo || (GN ? GN.tempo : MOODS[mood] && MOODS[mood].tempo)),
      sd = o.sceneDuration,
      // scenes of their own lengths (narration-timed, //@durations): no fixed scene length a bar could divide — a genre's
      // tempo is part of what it is (lofi 80, trap 140), so it plays as written unless //@music lock=on asks
      variable = o.variable != null ? !!o.variable : Array.isArray(Reel.SCENE_DURS) && Reel.SCENE_DURS.some(d => Math.abs(d - sd) > 1e-6),
      lock = o.lock != null ? !!o.lock : mm.lock ? mm.lock !== 'off' : !(GN && variable);
    let tempo = authored;
    if (lock && isFinite(tempo)) tempo = (clamp(Math.round((sd * tempo) / 240), 1, 6) * 240) / sd;
    // a //@loop on video's score fits its length (//@music fit=on; the default with arrange=on): the tempo bends to the
    // nearest whole number of bars, so the seam is a bar line — the music, S.pulse and '@beat' land on the beat at the wrap
    const D = +o.duration,
      fits = meta.loop === 'on' && !mm.file && (mm.fit === 'on' || (mm.fit !== 'off' && (arrangeOn(mm, vm) || !!GN)));
    if (fits && isFinite(tempo) && D > 0) {
      const bars = Math.max(1, Math.round((D * tempo) / 240)),
        fit = (bars * 240) / D;
      if (Math.abs(fit - tempo) > 1e-9) tempo = fit;
    }
    return { tempo, authored, lock, mood, fit: !!fits };
  }
  /** The genre a score is written in (modules/musicgenres.js), its data — or null: every other score. */
  const genreOf = (mm, vm) => (Reel.genres && Reel.genres.of ? Reel.genres.of(mm, vm) : null);
  /** Is the score arranged (modules/arrange.js)? //@music arrange=on, or the video's music.arrange. */
  const arrangeOn = (mm, vm) => (mm.arrange === 'on' || (vm && vm.arrange != null && vm.arrange !== false && vm.arrange !== 'off')) && mm.arrange !== 'off';
  /**
   * The generative score's grid, from the composer itself: { tempo, beat, bar, meter, offset, lock, authored, mood, bars,
   * track }. After init it is the session's own (what is playing); before it — or with `o` ({ meta, video, style, lock,
   * sceneDuration }, each optional) — the same rule on the page's //@ keys and the registered video. Beat k is at
   * offset + k · beat; a bar line every `meter` beats from `offset` (0: the score starts on a downbeat). `track`: a
   * //@music file= replaces the score (its grid is modules/beats.js's measured one, not this).
   */
  function grid(o) {
    let t;
    if (!o && S.ready) t = { tempo: S.tempo, authored: S.authoredTempo, lock: S.lock, mood: S.mood };
    else {
      const meta = (o && o.meta) || root.__PAGE_META__ || root.__VIDEO_META__ || {},
        video = (o && o.video) || Reel._video || {},
        style = o && o.style !== undefined ? o.style : (Reel.styles || {})[meta.style];
      t = tempoRule({ meta, video, style, lock: o ? o.lock : null, sceneDuration: (o && o.sceneDuration) || Reel.SCENE_DUR, duration: (o && o.duration) || Reel.DURATION });
    }
    const beat = 60 / t.tempo,
      bar = beat * 4,
      D = S.ready ? S.duration : Reel.DURATION;
    return { tempo: t.tempo, beat, bar, meter: 4, offset: 0, lock: t.lock, authored: t.authored, mood: t.mood, bars: Math.max(1, Math.round(D / bar)), track: !!(S.ready ? S.track : root.__MUSIC__) };
  }

  /** Called by the engine at boot. Composes the whole session as data; no AudioContext yet. */
  function init(o) {
    S.target = o.meta && isFinite(+o.meta.loudness) && o.meta.loudness !== '' ? +o.meta.loudness : TARGET_LUFS; // //@loudness
    const meta = o.meta || {},
      mm = meta.music || {},
      vm = o.video.music || {},
      pal = Object.assign({ tone: 0, mood: 'dreamy' }, o.style.sfxPalette);
    pal.reverb = Object.assign({ size: 1.6, wet: 0.2 }, pal.reverb);
    const sd = o.sceneDuration,
      starts = o.sceneStarts,
      rule = tempoRule({ meta, video: o.video, style: o.style, sceneDuration: sd, duration: o.duration, variable: Array.isArray(starts) && starts.length > 1 ? starts.some((t, k) => k && Math.abs(t - starts[k - 1] - sd) > 1e-6) : undefined }),
      base = rule.mood,
      lock = rule.lock,
      tempo = rule.tempo;
    if (!MOODS[base]) throw new Error(`//@music mood=${base}: no such mood — use one of ${Object.keys(MOODS).join(' ')}`);
    Object.assign(S, {
      authoredTempo: rule.authored,
      lock,
      mood: base,
      loop: meta.loop === 'on', // //@loop on: no closing fade, the tail folds onto the head (renderOffline)
      chords: null,
      ready: true,
      seed: o.seed,
      duration: o.duration,
      sceneDur: sd,
      scenes: o.beats.length || Math.round(o.duration / sd),
      tempo,
      beat: 60 / tempo,
      key: keyOf(vm.key || mm.key || 'C').pc,
      minor: keyOf(vm.key || mm.key || 'C').minor, // a minor key (//@music key=Am)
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
      voicescore: Reel.voicescore ? Reel.voicescore.active(o.video) : null, // modules/voicescore.js: the score listens to the voice
      voiceplan: null,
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
      else if (S.minor && !ov.scale && MINOR_OF[M.scale]) M.scale = MINOR_OF[M.scale];
      M.arpOn = (ov.arp || mm.arp || 'on') !== 'off';
      M.subOn = (ov.sub || mm.sub || 'on') !== 'off';
      M.arp = Object.assign({}, (MOODS[mood] || MOODS[base]).arp);
      return M;
    });
    const own = o.beats.map(b => b.stinger || null);
    S.stingGain = {};
    const TZs = tensionCurve();
    if (TZs && own.some(x => x)) {
      // a tension curve places the director's stingers on it: the turn's hit moves onto the cut into the scene where the
      // curve peaks, and every one of them rings as loud as the curve stands at its cut (written music.stingers are kept)
      let peak = 0,
        top = -1;
      for (let i = 0; i < own.length; i++) {
        const a = S.starts[i],
          b = S.starts[i + 1] == null ? S.duration : S.starts[i + 1];
        for (let k = 0; k <= 8; k++) {
          const z = TZs(a + ((b - a) * k) / 8);
          if (z > top + 1e-9) (top = z), (peak = i);
        }
      }
      const hit = own.indexOf('hit');
      if (hit >= 0 && hit !== peak && !own[peak]) (own[peak] = 'hit'), (own[hit] = null);
      own.forEach((x, i) => {
        if (x) S.stingGain[i] = +Math.min(1.2, 0.4 + 1.2 * TZs(S.starts[i] + 0.03)).toFixed(3);
      });
    }
    S.stingers = Object.assign({}, ...own.map((x, i) => (x ? { [i]: x } : {})), vm.stingers);
    if (vm.stingers) for (const k in vm.stingers) delete S.stingGain[k];
    // modules/musicform.js: the score's form (intro, build, drop, landing) on its own bars; null without one
    S.form = !S.track && Reel.musicform ? Reel.musicform.forScore(o.video, { bar: S.beat * 4, DURATION: S.duration, STARTS: S.starts, intensity: S.intensity, tension: tensionCurve() }) : null;
    // modules/mic.js: the voice per scene (proximity, place, colour); null when nothing is processed
    S.mic = Reel.mic ? Reel.mic.forVoice(o.video, { STARTS: S.starts, DURATION: S.duration, style: meta.style }) : null;
    // modules/arrange.js: the score as an arrangement (sections, a groove, a bass line, a motif); null: the classic score
    // modules/musicgenres.js: the score in a genre (its own instruments, rendered into one buffer on the music bus)
    const GN = !S.track && Reel.genres && Reel.ext && Reel.ext('genres') ? Reel.genres.read(meta, o.video) : { cfg: null, problems: [] };
    if (GN.problems.length) throw new Error(GN.problems[0]);
    S.genre = GN.cfg;
    S.genreScore = null;
    const AR = !S.genre && !S.track && Reel.arrange && Reel.ext && Reel.ext('arrange') ? Reel.arrange.read(meta, o.video) : { cfg: null, problems: [] };
    if (AR.problems.length) throw new Error(AR.problems[0]);
    S.arrange = AR.cfg;
    S.arrangement = null;
    // //@sfx subtle (the default with arrange=on; //@sfx classic keeps the style's own): the automatic effects are the
    // soft palette, and the fx bus steps out of the voice's band
    S.subtle = meta.sfx === 'subtle' || (!!(S.arrange || S.genre) && meta.sfx !== 'classic' && meta.sfx !== 'off');
    // //@sfx punchy | organic | digital | cinematic (modules/sfx.js): the designed library scores the video; null otherwise
    S.scored = null;
    S.designed = Reel.sfx && Reel.ext && Reel.ext('sfx') ? Reel.sfx.designed(meta) : null;
    if (S.subtle) Object.assign(pal, SUBTLE_PALETTE);
    const ev = S.track ? [] : compose();
    const auto = meta.sfx !== 'off' && o.video.autoSfx !== false;
    // modules/foley.js: `foley` scores the effects off the picture (once the player can be read: hear()), and spatial sound
    // places them; a video with neither composes exactly as before
    const FL = Reel.foley && Reel.ext && Reel.ext('foley') ? Reel.foley : null,
      fcfg = FL ? FL.read(o.video.foley) : { cfg: null, problems: [] };
    if (fcfg.problems.length) throw new Error(fcfg.problems[0]);
    S.foley = fcfg.cfg ? { cfg: fcfg.cfg, done: false } : null;
    S.spatial = !!FL && FL.spatialOn(o.video, fcfg.cfg);
    if (S.spatial && !S.foley) S.foley = { cfg: null, done: false }; // spatial alone: the picture is still read, for the pans
    const autoFx = []; // the times of the automatic effects (the style's cut and title sounds, the director's accents): FX_UNDER
    for (const e of o.video.sfx || []) {
      const x = { type: 'fx', fx: e.fx, t: e.scene != null ? S.starts[e.scene] + e.t : e.t, pitch: e.pitch, gain: e.gain, pan: e.pan };
      if (e.variation != null) x.variation = e.variation; // a library sound's variation (modules/sfx.js), when the file pins it
      if (S.spatial) {
        x.src = 'sfx'; // spatial: the video's own sfx take the pan of what the picture does there (foley.js compose)
        if (e.source != null) x.source = e.source;
      }
      ev.push(x);
    }
    if (auto && S.designed) {
      // a designed palette: the library's sounds on what the scene file says happens — every cut by its type, titles,
      // block entrances, counters, liquid, bursts, slams, the turn (Reel.sfx.score) — instead of the style's cut and title
      // sounds and the director's seeded accents. Read off the scene file, like the director's own list: the build's node
      // probe composes the same events.
      const In = Reel.internals,
        cutOf = i => (In && In.transitionFor && In.scene && In.scene(i) ? In.transitionFor(i) : null) || { type: o.style.transition && o.style.transition.type },
        durs = S.starts.slice(0, S.scenes).map((t, i) => (S.starts[i + 1] != null && i + 1 < S.scenes ? S.starts[i + 1] : S.duration) - t),
        cues = Reel.sound && Reel.ext && Reel.ext('sound') ? Reel.sound.plan(o.video, { voice: !!S.narration, loop: S.loop, DURATION: S.duration, meta }) : null,
        timeOf = (i, spec) => {
          try {
            return Reel.timeOf(i, spec);
          } catch (e) {
            return NaN; // an anchor the scene does not say: the build's anchor audit reports it
          }
        };
      const got = Reel.sfx.score({
        palette: S.designed, style: meta.style, video: o.video, words: o.words, starts: S.starts, durs, duration: S.duration, beat: S.track ? 0 : S.beat, beats: o.beats, titles: o.video.titles,
        timeOf, timeScale: Reel.timeScale, cutOf, intro: o.style.transition.intro, present: i => !!Reel.titleOf && (Reel.titleOf(i) || {}).enter === 'none',
        lands: b => {
          const def = Reel.blocks && Reel.blocks.types && Reel.blocks.types[b.type];
          try {
            return def && def.lands ? def.lands(b, false, 1) : 0.6;
          } catch (e) {
            return 0.6;
          }
        },
        existing: ev.filter(e => e.type === 'fx').map(e => e.t).concat(cues && !cues.problems.length ? cues.events.filter(e => !e.bed).map(e => e.t) : []),
      });
      S.scored = got; // what the palette placed (Reel.audio.describe().sfx; the tests read it)
      for (const e of got) ev.push({ type: 'fx', fx: e.fx, t: e.t, pitch: e.pitch, gain: e.gain, pan: e.pan });
    } else if (auto) {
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
        if (pal.transition && !hard && (i > 0 || intro)) autoFx.push(ev[ev.push(Object.assign({ type: 'fx', t: S.starts[i] + 0.02, pan: i % 2 ? 0.2 : -0.2 }, pal.transition)) - 1].t);
        if (pal.title && o.video.titles[i] && !here(i)) autoFx.push(ev[ev.push(Object.assign({ type: 'fx', t: S.starts[i] + 0.58 * k, pitch: 1 + (i % 3) * 0.08 }, pal.title)) - 1].t);
      }
      // with foley the director's seeded accents give way to the picture's own sounds: only the cuts' own (a moving cut's
      // whoosh) stay — the same call with no accents asked of any beat
      const plan = S.foley && S.foley.cfg ? o.beats.map(b => Object.assign({}, b, { sfxDensity: 0, id: b.id === 'turn' ? 'turn:foley' : b.id })) : o.beats;
      if (!o.video.sfx && Reel.director && Reel.director.suggestSfx)
        for (const e of Reel.director.suggestSfx(plan, pal, { seed: o.seed, beat: S.beat })) autoFx.push(ev[ev.push(Object.assign({ type: 'fx' }, e, S.subtle && SUBTLE_FX[e.fx] ? { fx: SUBTLE_FX[e.fx], gain: (e.gain == null ? 1 : e.gain) * 0.8 } : null)) - 1].t);
    }
    S.events = ev.filter(e => e.t >= 0 && e.t < S.duration && (e.type !== 'fx' || FX[e.fx])).sort((a, b) => a.t - b.t);
    S.events.forEach((e, i) => {
      e.id = i;
    });
    // ── what a video opts into: mix automation, stingers at global times, sound design (modules/sound.js). These events
    // take ids of their own ('x0', 'x1', …), so adding a cue never reshuffles the seeded voices of the score around it.
    const mx = resolveMix(o.video.mix || {}, { timeAt: Reel.timeAt, DURATION: S.duration });
    if (mx.problems.length) throw new Error(mx.problems[0]);
    // a tension curve (modules/tension.js) rides the music and the effects: a bus lane from the curve where the mix writes none
    // (mix.breathe: false — none; true — added to a written lane instead of giving way to it)
    const BR = mx.breathe,
      TL = tensionCurve() && Reel.tension.lanes && !BR.off ? Reel.tension.lanes(S.duration) : null,
      laid = [];
    // a narrated video breathes with its curve: the whole mix (master) down in the calm, up at the peak — the voice holds
    // the short-term loudness still, so the music's lane alone leaves a loudness wall
    if (TL && S.narration && Reel.tension.breath) {
      const M = Reel.tension.breath(S.duration, BR.depth);
      if (M) TL.master = M;
    }
    if (TL)
      for (const b of ['music', 'fx', 'master']) {
        if (!TL[b]) continue;
        if (!mx.lanes[b]) mx.lanes[b] = TL[b];
        else if (BR.add === true || (Array.isArray(BR.add) && BR.add.includes(b))) mx.lanes[b] = addLanes(mx.lanes[b], TL[b], S.duration);
        else continue;
        laid.push(b);
      }
    S.tensionLanes = laid;
    const breathDrop = TL && S.narration && BR.drop !== false && !(S.form && S.form.silences.length) ? peakBreath(BR.drop) : [];
    S.breath = TL && S.narration ? { master: laid.includes('master'), depth: BR.depth, add: BR.add, drop: breathDrop.length ? [+breathDrop[0].t0.toFixed(3), +breathDrop[0].t1.toFixed(3)] : null } : null;
    // the peak of a narrated, breathing mix (PEAK): the words keep their margin — the music's voice band carved under a
    // phrase by what the curve lifted the music, and a little more — while the music grows where no one speaks: fuller in
    // the breaths, brighter and wider. Without a curve, without narration, `breathe: false` or `breathe: { peak: false }`:
    // the old duck.
    S.peakMix = TL && S.narration && BR.peak !== false ? { lane: laid.includes('music'), fxLane: laid.includes('fx'), depth: BR.depth } : null;
    Object.assign(S, { lanes: mx.lanes, mutes: (S.form && S.form.silences.length ? mx.mutes.concat(S.form.silences) : mx.mutes).concat(breathDrop), duckP: mx.duck, auto: {}, recipes: {}, uses: {} }); // a form's silences before its drops are mutes
    const more = mx.stingers.map(st => ({ type: 'sting', name: st.name, t: st.t, notes: chordAt(st.t), gain: 0.8 }));
    const snd = Reel.sound && Reel.ext && Reel.ext('sound') ? Reel.sound.plan(o.video, { voice: !!S.narration, loop: S.loop, DURATION: S.duration, meta }) : null;
    if (snd) {
      if (snd.problems.length) throw new Error(snd.problems[0]);
      more.push(...snd.events);
      S.recipes = snd.recipes;
    }
    // the style's own soundscape (the realistic shots' room tone, cloth and footsteps: styles/_acoustics.js), after every
    // other event so the ids before it never move
    const scape = o.style && typeof o.style.soundscape === 'function' ? o.style.soundscape(o.video, { STARTS: Reel.SCENE_STARTS, DURS: Reel.SCENE_DURS, DURATION: S.duration, seed: Reel.seed, loop: S.loop }) : null;
    S.soundscape = scape ? scape.scenes : null;
    if (scape) {
      if (scape.problems && scape.problems.length) throw new Error(scape.problems[0]);
      more.push(...scape.events);
      Object.assign(S.recipes, scape.recipes);
    }
    if (S.genreScore) S.recipes['genre:score'] = { kind: 'genre', score: S.genreScore };
    const kept = more.filter(e => e.t >= 0 && e.t < S.duration && (e.type !== 'fx' || FX[e.fx]));
    kept.forEach((e, k) => {
      e.id = 'x' + k;
    });
    if (kept.length) S.events = S.events.concat(kept).sort((a, b) => a.t - b.t);
    for (const b in S.lanes) S.auto[b] = true;
    for (const m of S.mutes) S.auto[m.bus] = true;
    S.uses = { bed: S.mix.bed != null || !!S.auto.bed || kept.some(e => e.bus === 'bed'), buffers: !!S.genreScore || kept.some(e => e.type === 'buffer') };
    if (Reel.sfx) {
      // a library sound repeated never repeats itself: the variations are dealt round-robin along the timeline
      const n = {};
      for (const e of S.events)
        if (e.type === 'fx' && Reel.sfx.has(e.fx) && e.variation == null) {
          e.variation = (n[e.fx] || 0) % Reel.sfx.VARIATIONS;
          n[e.fx] = (n[e.fx] || 0) + 1;
        }
    }
    S.data = new Map(); // synth buffers, made the first time a graph needs them
    S.regions = loopRegions(speechRegions(S.words));
    S.fxUnder = S.designed || mx.fxUnder === 0 ? [] : underSpans(autoFx.filter(t => t >= 0 && t < S.duration), S.words, mx.fxUnder == null ? FX_UNDER.db : mx.fxUnder);
    // at a breathing peak the step is deeper by what the curve's fx lane lifted the bus there: an accent lifted for the
    // climax keeps the word's margin like any other
    const TZu = tensionCurve();
    if (S.peakMix && S.peakMix.fxLane && TZu)
      for (const r of S.fxUnder) r.db = +(r.db + Math.max(0, Reel.tension.fxAt ? Reel.tension.fxAt((r.t0 + r.t1) / 2) : Reel.tension.drivers.laneDb('fx', TZu((r.t0 + r.t1) / 2))) * S.peakMix.depth).toFixed(3);
  }
  /**
   * Foley and spatial sound (modules/foley.js), once the picture can be read — the first bounce, or the first time the live
   * player makes sound: the foley events join the timeline (ids 'f0', 'f1', …: the score's seeded voices are untouched)
   * and the session's own sounds are placed (pan, distance). Once per session; nothing at all without foley or spatial.
   */
  function hear() {
    const F = S.foley;
    if (!F || F.done) return;
    let ready = false;
    try {
      ready = !!(Reel.foley && Reel.internals && Reel.internals.scene(0));
    } catch (e) {
      ready = false; // no scenes yet
    }
    if (!ready)
      throw new Error('Reel.audio: foley listens to the picture, and the player is not ready — bounce once the video has booted (window.__ready)');
    F.done = true;
    const got = Reel.foley.compose({ cfg: F.cfg, spatial: S.spatial, events: S.events, seed: S.seed });
    Object.assign(S.recipes, got.recipes);
    const add = got.events.filter(e => e.t >= 0 && e.t < S.duration);
    if (add.length) S.events = S.events.concat(add).sort((a, b) => a.t - b.t);
    S.uses.buffers = S.uses.buffers || add.length > 0;
    Reel.foley.last = { heard: got.heard, events: add, timeline: got.timeline };
  }
  /** In a loop the speech before the wrap is also speech after it (and the other way round): the duck runs through the seam. */
  function loopRegions(r) {
    if (!S.loop) return r;
    const D = S.duration,
      shift = k => r.map(x => ({ t0: x.t0 + k * D, t1: x.t1 + k * D }));
    return shift(-1).concat(r, shift(1));
  }
  /** The chord sounding at timeline time t (a stinger rings in it); a music file has none: the key's major triad. */
  function chordAt(t) {
    const c = (S.chords || []).filter(x => x.t <= t + 1e-3).pop() || (S.chords || [])[0];
    return c ? c.notes : [48 + S.key, 60 + S.key, 64 + S.key, 67 + S.key];
  }

  // ══════════════════════════ mix automation ════════════════════════════════
  const BUSES = ['music', 'fx', 'voice', 'bed'],
    DUCK = { attack: 0.045, release: 0.2, lead: 0.14, hold: 0.16 }, // the duck's defaults: the numbers it always had
    MUTE_RAMP = 0.005, // seconds a mute takes to close and to open: no click
    AUTO_RATE = 200; // automation curves are sampled this often (per second) and ramped linearly between the points
  const isNum = v => typeof v === 'number' && isFinite(v);
  /**
   * Lane rows [[time, dB, ease], …] → { rows: [[T, dB, ease]], problems }. `time(spec, path)` resolves a time (undefined
   * when it reported why). The ease shapes the segment INTO a row (Reel.ease names; default linear in dB).
   */
  function resolveLane(rows, path, time) {
    const out = { rows: [], problems: [] };
    if (!Array.isArray(rows) || !rows.length) {
      out.problems.push(`${path}: rows [[time, dB, ease], …] — e.g. [['@start', -12], ['3:@word', 0, 'inQuad']] — got ${JSON.stringify(rows)}`);
      return out;
    }
    rows.forEach((r, k) => {
      const p = `${path}[${k}]`;
      if (!Array.isArray(r) || r.length < 2 || r.length > 3) return out.problems.push(`${p}: a row is [time, dB] or [time, dB, ease] — got ${JSON.stringify(r)}`);
      const T = time(r[0], `${p}[0]`);
      if (!isNum(r[1]) || r[1] < -96 || r[1] > 24) return out.problems.push(`${p}[1]: a level in dB, −96…24 (0 = the bus as set; −6 ≈ half) — got ${JSON.stringify(r[1])}`);
      if (r[2] != null && !(typeof r[2] === 'string' && Reel.ease && Reel.ease[r[2]]))
        return out.problems.push(`${p}[2]: no ease ${JSON.stringify(r[2])} — use one of Reel.ease: ${Object.keys(Reel.ease || {}).join(' ')}`);
      if (T === undefined) return;
      const last = out.rows[out.rows.length - 1];
      if (last && T < last[0] - 1e-9) return out.problems.push(`${p}[0]: ${JSON.stringify(r[0])} is ${T.toFixed(3)} s, before the row above it (${last[0].toFixed(3)} s) — rows run forward in time`);
      out.rows.push([T, r[1], r[2] || 'linear']);
    });
    return out;
  }
  /**
   * The `mix` object → { lanes: { bus | 'master': rows }, mutes: [{ t0, t1, bus }], stingers: [{ t, name }], duck, problems }.
   * ctx = { timeAt, DURATION }. Problems are one line each, named by their path (mix.lanes.music[2][0]: …).
   */
  function resolveMix(mix, ctx) {
    const out = { lanes: {}, mutes: [], stingers: [], duck: DUCK, breathe: { depth: 1, drop: 'beat', add: false }, problems: [] },
      bad = p => out.problems.push(p),
      time = (v, path) => {
        try {
          if (isNum(v)) return v;
          if (typeof v !== 'string') throw new Error(`a time — seconds on the video's timeline, '3:@word', '@start' or '@end' — got ${JSON.stringify(v)}`);
          return ctx.timeAt(v);
        } catch (e) {
          bad(`${path}: ${e.message}`);
          return undefined;
        }
      };
    if (!mix || typeof mix !== 'object') return out;
    for (const k of ['music', 'fx', 'voice', 'master', 'bed'])
      if (mix[k] != null && !(isNum(mix[k]) && mix[k] >= 0 && mix[k] <= 8)) bad(`mix.${k}: a linear level 0–8 (the defaults: music 0.42, fx 1.5, voice 1, bed 1, master 1) — got ${JSON.stringify(mix[k])}`);
    if (mix.duckDb != null && !(isNum(mix.duckDb) && mix.duckDb >= 0 && mix.duckDb <= 40)) bad(`mix.duckDb: how far music, fx and bed drop under the voice, 0–40 dB (default 9) — got ${JSON.stringify(mix.duckDb)}`);
    if (mix.duck != null) {
      if (typeof mix.duck !== 'object' || Array.isArray(mix.duck)) bad(`mix.duck: { attack, release, lead, hold } in seconds — got ${JSON.stringify(mix.duck)}`);
      else {
        out.duck = Object.assign({}, DUCK);
        for (const [k, v] of Object.entries(mix.duck)) {
          if (!(k in DUCK)) bad(`mix.duck: no key '${k}' — it takes attack (${DUCK.attack}: the time constant of the drop), release (${DUCK.release}: of the recovery), lead (${DUCK.lead}: how long before a phrase it starts), hold (${DUCK.hold}: how long after it lasts)`);
          else if (!(isNum(v) && v >= (k === 'attack' || k === 'release' ? 0.001 : 0) && v <= 5)) bad(`mix.duck.${k}: seconds, ${k === 'attack' || k === 'release' ? '0.001' : '0'}–5 — got ${JSON.stringify(v)}`);
          else out.duck[k] = v;
        }
      }
    }
    if (mix.lanes != null) {
      if (typeof mix.lanes !== 'object' || Array.isArray(mix.lanes)) bad(`mix.lanes: { music: [[time, dB, ease], …], bed: […], master: […] } — got ${JSON.stringify(mix.lanes)}`);
      else
        for (const [bus, rows] of Object.entries(mix.lanes)) {
          if (!BUSES.includes(bus) && bus !== 'master') {
            bad(`mix.lanes: no bus '${bus}' — a lane belongs to ${BUSES.join(', ')} or master`);
            continue;
          }
          const r = resolveLane(rows, `mix.lanes.${bus}`, time);
          r.problems.forEach(bad);
          if (r.rows.length) out.lanes[bus] = r.rows;
        }
    }
    if (mix.fxUnder != null) {
      // the classic effects under a word they sound on (FX_UNDER): how many dB down; 0 — as they were
      if (!(isNum(mix.fxUnder) && mix.fxUnder >= 0 && mix.fxUnder <= 24))
        bad(`mix.fxUnder: dB the effects step down under a word they sound on, 0…24 (${FX_UNDER.db}; 0: as written, no step) — got ${JSON.stringify(mix.fxUnder)}`);
      else out.fxUnder = mix.fxUnder;
    }
    if (mix.breathe != null) {
      // a narrated video with a tension curve breathes (modules/tension.js): true lays the curve's lanes over the ones the
      // mix writes (added in dB) instead of giving way to them; false: the mix as written, no breath before the peak
      const B = mix.breathe,
        say = `mix.breathe: true (the curve's lanes added to the written ones), false (none), or { depth: 0…2, drop: 'beat' | 'half' | seconds 0.1–1 | false, add: true | ['master', …], peak: false } — got ${JSON.stringify(B)}`;
      if (B === false) out.breathe = { off: true };
      else if (B === true) out.breathe = Object.assign({}, out.breathe, { add: true });
      else if (!B || typeof B !== 'object' || Array.isArray(B)) bad(say);
      else {
        for (const k of Object.keys(B)) if (!['depth', 'drop', 'add', 'peak'].includes(k)) bad(`mix.breathe: no key '${k}' — it takes depth (1: how far the mix breathes with the curve), drop (the breath before the peak: 'beat'), add (true: over the written lanes), peak (false: the old duck at the peak, no carve)`);
        if (B.depth != null && !(isNum(B.depth) && B.depth >= 0 && B.depth <= 2)) bad(`mix.breathe.depth: 0…2 (1: −5 dB in the calm, +2.5 dB at the peak) — got ${JSON.stringify(B.depth)}`);
        if (B.drop != null && !(B.drop === false || B.drop === 'beat' || B.drop === 'half' || (isNum(B.drop) && B.drop >= 0.1 && B.drop <= 1))) bad(`mix.breathe.drop: 'beat', 'half', seconds 0.1–1 or false — got ${JSON.stringify(B.drop)}`);
        if (B.add != null && typeof B.add !== 'boolean' && !(Array.isArray(B.add) && B.add.every(b => ['music', 'fx', 'master'].includes(b))))
          bad(`mix.breathe.add: true (every bus), false, or the buses whose written lane the curve's is added to: ['master'], ['music', 'fx', 'master'] — got ${JSON.stringify(B.add)}`);
        if (B.peak != null && B.peak !== false && B.peak !== true) bad(`mix.breathe.peak: true (the default: the voice's band carved at the peak, the music fuller, brighter and wider) or false (the duck as before) — got ${JSON.stringify(B.peak)}`);
        out.breathe = Object.assign({}, out.breathe, B.depth != null ? { depth: B.depth } : null, B.drop != null ? { drop: B.drop } : null, B.add != null ? { add: B.add } : null, B.peak != null ? { peak: B.peak } : null);
      }
    }
    if (mix.mute != null) {
      if (!Array.isArray(mix.mute)) bad(`mix.mute: a list of spans [[from, to, bus | 'all'], …] — got ${JSON.stringify(mix.mute)}`);
      else
        mix.mute.forEach((m, k) => {
          const p = `mix.mute[${k}]`;
          if (!Array.isArray(m) || m.length !== 3) return bad(`${p}: [from, to, bus] — the bus one of ${BUSES.join(', ')} or 'all' — got ${JSON.stringify(m)}`);
          if (!BUSES.includes(m[2]) && m[2] !== 'all') return bad(`${p}[2]: no bus ${JSON.stringify(m[2])} — use one of ${BUSES.join(', ')} or 'all'`);
          const t0 = time(m[0], `${p}[0]`),
            t1 = time(m[1], `${p}[1]`);
          if (t0 === undefined || t1 === undefined) return;
          if (!(t1 > t0)) return bad(`${p}: from ${t0.toFixed(3)} s to ${t1.toFixed(3)} s is empty — a mute ends after it starts`);
          out.mutes.push({ t0, t1, bus: m[2] === 'all' ? 'master' : m[2] });
        });
    }
    if (mix.stingers != null) {
      if (!Array.isArray(mix.stingers)) bad(`mix.stingers: a list [{ at: '9:@start', name: 'bloom' }, …] — got ${JSON.stringify(mix.stingers)}`);
      else
        mix.stingers.forEach((st, k) => {
          const p = `mix.stingers[${k}]`;
          if (!st || typeof st !== 'object' || Array.isArray(st)) return bad(`${p}: { at, name } — got ${JSON.stringify(st)}`);
          for (const key of Object.keys(st)) if (key !== 'at' && key !== 'name') bad(`${p}: a stinger has no key '${key}' — it takes at and name`);
          if (!STINGERS[st.name]) return bad(`${p}.name: no stinger ${JSON.stringify(st.name)} — use one of ${Object.keys(STINGERS).join(' ')}`);
          if (st.at == null) return bad(`${p}.at: when it plays is missing — e.g. at: '9:@start'`);
          const t = time(st.at, `${p}.at`);
          if (t === undefined) return;
          if (isNum(ctx.DURATION) && !(t >= 0 && t < ctx.DURATION - 1e-6))
            return bad(`${p}.at: ${JSON.stringify(st.at)} is ${t.toFixed(3)} s — the video runs 0–${ctx.DURATION.toFixed(3)} s, so it would never sound; write a time inside it (e.g. '@end-1')`);
          out.stingers.push({ t, name: st.name });
        });
    }
    return out;
  }
  /** Two lanes as one: their sum in dB, sampled every 0.1 s and on every row of `a` (pure). */
  function addLanes(a, b, D) {
    const ts = new Set(a.map(r => r[0]).concat(b.map(r => r[0])));
    for (let t = 0; t <= D + 1e-9; t += 0.1) ts.add(+t.toFixed(4));
    return [...ts].sort((x, y) => x - y).map(t => [t, +(laneDb(a, t) + laneDb(b, t)).toFixed(3), 'linear']);
  }
  /**
   * The breath before the peak (modules/tension.js peakCut): the music and the beds stop for a beat (`drop`: 'beat',
   * 'half' or seconds) that ends on the cut into the scene where the curve peaks — after the last word before it, so no
   * word loses its bed — and come back with the cut's hit. A declared silence (`breath: true` on the mutes), never a hole.
   */
  function peakBreath(drop) {
    const pk = Reel.tension.peakCut ? Reel.tension.peakCut() : null;
    if (!pk) return [];
    const beat = S.track ? 0.45 : S.beat,
      len = drop === 'half' ? beat / 2 : isNum(drop) ? drop : Math.max(0.3, Math.min(0.6, beat));
    let said = -Infinity;
    for (const w of S.words || []) if (w.t1 <= pk.t + 1e-6) said = Math.max(said, w.t1);
    const t1 = pk.t,
      t0 = Math.max(t1 - len, said + 0.08);
    if (!(t1 - t0 >= 0.15)) return [];
    return ['music', 'bed'].map(bus => ({ t0, t1, bus, breath: true }));
  }
  /** A lane's level in dB at T: the rows' value, eased into each row, held before the first and after the last. */
  function laneDb(rows, T) {
    if (!rows || !rows.length) return 0;
    if (T <= rows[0][0]) return rows[0][1];
    for (let k = 1; k < rows.length; k++)
      if (T < rows[k][0]) {
        const [t0, v0] = rows[k - 1],
          [t1, v1, e] = rows[k],
          f = (Reel.ease && Reel.ease[e]) || (u => u);
        return v0 + (v1 - v0) * f((T - t0) / (t1 - t0));
      }
    return rows[rows.length - 1][1];
  }
  /** 0 inside a mute of `bus` ('master': the 'all' mutes), 1 outside, a 5 ms ramp on either side. */
  function muteGain(bus, T) {
    let g = 1;
    for (const m of S.mutes || [])
      if (m.bus === bus) g *= T <= m.t0 - MUTE_RAMP || T >= m.t1 + MUTE_RAMP ? 1 : T < m.t0 ? (m.t0 - T) / MUTE_RAMP : T > m.t1 ? (T - m.t1) / MUTE_RAMP : 0;
    return g;
  }
  /** The automation of a bus ('master' too) at timeline time T, as a linear factor on its level. */
  const laneGain = (bus, T) => {
    if (S.loop && T >= S.duration) T %= S.duration; // the tail a loop renders past its end is heard after the wrap: under the head's automation
    return dB(laneDb((S.lanes || {})[bus], T)) * muteGain(bus, T);
  };
  /** When a bus's automation stops changing: its last row or the end of its last mute (a loop: the end of its folded tail). */
  function autoEnd(bus) {
    if (S.loop && S.auto[bus]) return S.duration + loopTail();
    let e = 0;
    const rows = (S.lanes || {})[bus];
    if (rows) e = rows[rows.length - 1][0];
    for (const m of S.mutes || []) if (m.bus === bus) e = Math.max(e, m.t1 + MUTE_RAMP);
    return e;
  }
  /** Write f(T) on an AudioParam from timeline T0 to T1, sampled at AUTO_RATE and ramped between the samples (then held). */
  function automate(param, f, T0, T1, toCtx) {
    param.cancelScheduledValues(0);
    const at = Math.max(0, toCtx(T0));
    if (!(T1 > T0 + 2 / AUTO_RATE)) {
      param.setValueAtTime(f(Math.max(T0, T1)), at);
      return;
    }
    const n = Math.ceil((T1 - T0) * AUTO_RATE) + 1,
      c = new Float32Array(n);
    for (let i = 0; i < n; i++) c[i] = f(T0 + ((T1 - T0) * i) / (n - 1));
    param.setValueCurveAtTime(c, at, T1 - T0);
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
    hear();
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
          S.regions = loopRegions(regionsFromBuffer(b, S.narrationAt));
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
    // loop: { narration: 'across' } (tools/across.py): the head of the loop also hears the last sentence's tail (the bounce folds it)
    const VM = root.__VIDEO_META__,
      over = S.loop && VM && VM.narration ? +VM.narration.across || 0 : 0;
    if (over > 0 && T < over) playNarration(g, S.voiceBuffer, live.c0, S.duration + T - S.narrationAt);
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
    hear();
    const tw = Reel.timewarp;
    if (!o.unwarped && tw && typeof tw.active === 'function' && tw.active()) return renderWarped(o, tw);
    const sr = o.sampleRate || 48000,
      tail = loopTail(), // a loop renders past its end: what rings on there is folded onto its head
      length = S.duration + tail,
      ctx = new OfflineAudioContext(2, Math.ceil(length * sr), sr),
      g = makeGraph(ctx, S, true);
    if (o.stem) {
      if (!BUSES.includes(o.stem)) throw new Error(`Reel.audio: no stem '${o.stem}' — the stems are ${BUSES.join(' ')}`);
      g.stem = o.stem;
    }
    if (o.fxDip === false) g.fxDip = null; // a diagnostic bounce: the designed palette's dip under the voice held open (tests/browser/sfx.py)
    let voice = null,
      regions = S.regions;
    if (S.narration) {
      voice = await decodeDataUrl(ctx, S.narration);
      regions = loopRegions(regionsFromBuffer(voice, S.narrationAt));
      g.voiceBuf = voice; // narration samples are cut from this decoded copy (the context's own rate)
    }
    scheduleDuck(g, 0, t => t, regions);
    playNarration(g, voice, S.narrationAt, 0);
    if (S.track) playTrack(g, await decodeDataUrl(ctx, S.track), 0, 0);
    const buf = await renderEvents(ctx, g, length);
    return tail ? fold(ctx, buf, Math.ceil(S.duration * sr)) : buf;
  }
  /** Fire the session's events into g while ctx renders `length` seconds (see renderOffline) → the rendered buffer. */
  async function renderEvents(ctx, g, length) {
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
      for (let T = STEP; T < length - 0.01; T += STEP)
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
  /**
   * The bounce of a video whose clock is warped (modules/timewarp.js: `time`, a stutter, a scene's `rewind`), in two
   * renders through the same graph:
   *   WORLD  the music, the effects and the beds — with their reverb, delay, bus lanes and mutes — in world time, the voice
   *          bus left out and the duck held open; taken where they join the mix (the duck's input). That signal is then
   *          read through the warp sample by sample (Reel.timewarp.warp): a freeze is a tape-stop, a ramp varispeed, a
   *          reverse plays backwards, a stutter loops a grain cut at zero crossings. In a loop the world render is folded
   *          first, so the warp reads round one seamless period.
   *   CLOCK  the narration and the voice bus on the clock — never warped — with the warped signal fed into the duck where
   *          music and effects always join; then the glue, the norm and the master with its lanes and closing fade.
   * Pure JS between the renders (Float64 maths, no randomness): the same build gives the same samples. A stem runs the
   * same two renders with its bus alone (the voice stem skips the first).
   */
  async function renderWarped(o, tw) {
    const sr = o.sampleRate || 48000,
      tail = loopTail(),
      D = S.duration,
      n = Math.ceil(D * sr),
      length = D + tail,
      stem = o.stem;
    if (stem && !BUSES.includes(stem)) throw new Error(`Reel.audio: no stem '${stem}' — the stems are ${BUSES.join(' ')}`);
    let world = null;
    if (stem !== 'voice') {
      const c1 = new OfflineAudioContext(2, Math.ceil(length * sr), sr),
        g1 = makeGraph(c1, S, true);
      g1.stem = stem || null;
      g1.part = 'world';
      g1.duck.disconnect(); // what joins the mix at the duck, before the duck: the world's whole contribution
      g1.duck.connect(c1.destination);
      if (S.narration) g1.voiceBuf = await decodeDataUrl(c1, S.narration); // narration samples cut for the fx / bed buses
      scheduleDuck(g1, 0, t => t, []); // no speech here: the duck stays open; the bus lanes and mutes run in world time
      if (S.track) playTrack(g1, await decodeDataUrl(c1, S.track), 0, 0);
      const b1 = await renderEvents(c1, g1, length);
      world = tail ? fold(c1, b1, n) : b1;
    }
    const c2 = new OfflineAudioContext(2, Math.ceil(length * sr), sr),
      g2 = makeGraph(c2, S, true);
    g2.stem = stem || null;
    g2.part = 'clock';
    let voice = null,
      regions = S.regions;
    if (S.narration) {
      voice = await decodeDataUrl(c2, S.narration);
      regions = loopRegions(regionsFromBuffer(voice, S.narrationAt));
      g2.voiceBuf = voice;
    }
    scheduleDuck(g2, 0, t => t, regions);
    playNarration(g2, voice, S.narrationAt, 0);
    if (world) {
      const map = tw.positions(sr, n),
        out = tw.warp([world.getChannelData(0), world.getChannelData(1)], sr, map.pos, map.jumps, { loop: S.loop }),
        ab = c2.createBuffer(2, n, sr);
      ab.copyToChannel(out[0], 0);
      ab.copyToChannel(out[1], 1);
      const src = c2.createBufferSource();
      src.buffer = ab;
      src.connect(g2.duck);
      src.start(0);
    }
    const b2 = await renderEvents(c2, g2, length);
    return tail ? fold(c2, b2, n) : b2;
  }
  /** Seconds a //@loop on bounce renders past the video's end (reverb, pad releases, delays): 4 s, or the whole video if shorter. 0 otherwise. */
  const loopTail = () => (S.loop ? Math.min(4, S.duration) : 0);
  /**
   * The loop's seam: the samples past the end (the bounce's overrun) are added onto the head, so what rings on over the
   * wrap is heard after it — the sound runs on through the seam instead of stopping there. → a buffer of n samples.
   */
  function fold(ctx, buf, n) {
    const out = ctx.createBuffer(buf.numberOfChannels, n, buf.sampleRate);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const x = buf.getChannelData(c),
        y = out.getChannelData(c);
      y.set(x.subarray(0, n));
      for (let i = n; i < x.length; i++) y[(i - n) % n] += x[i];
    }
    return out;
  }
  /**
   * How a loop's wrap sounds, measured on the samples (the last sample runs into the first):
   *   step          the largest jump across the wrap, max over channels of |x[0] − x[n−1]|
   *   localMaxStep  the largest jump between neighbours within 50 ms on either side (the wrap's own left out)
   *   medianStep    the median of those jumps; ratio = step / medianStep
   *   levelJumpDb   the RMS of the first 100 ms against the last 100 ms (0 where both are silent)
   *   dipDb         the RMS of the 200 ms around the wrap against the 2 s around it: a fade or a gap at the seam is negative
   *   ok            step ≤ localMaxStep (+ one 16-bit step), |levelJumpDb| ≤ 6 and dipDb ≥ −6; `why` says what failed
   * `input`: { sr, channels } or an array of channels (+ sr). Without it: the last bounce's seam (null before a bounce).
   * `o.speech`: the narration runs on across the wrap (loop: { narration: 'across' }) — the sound there is one continuous
   * take, and a word's own rise in the last 100 ms is no seam: the level jump is reported, never a fault (the step and
   * the dip still are; loopqa's short-term level judges the loudness across it)
   */
  function seam(input, rate, o = {}) {
    if (input == null) return S.seam || null;
    const chs = Array.isArray(input) ? input : input.channels,
      sr = Array.isArray(input) ? rate : input.sampleRate || input.sr,
      n = chs[0].length,
      w = Math.max(2, Math.round(0.05 * sr)),
      steps = [];
    let step = 0;
    for (const x of chs) {
      step = Math.max(step, Math.abs(x[0] - x[n - 1]));
      for (let i = n - 1 - w; i < n - 1; i++) if (i >= 0) steps.push(Math.abs(x[i + 1] - x[i]));
      for (let i = 0; i < Math.min(w, n - 1); i++) steps.push(Math.abs(x[i + 1] - x[i]));
    }
    steps.sort((a, b) => a - b);
    const localMaxStep = steps[steps.length - 1] || 0,
      medianStep = steps[steps.length >> 1] || 0,
      rms = (a, b) => {
        // RMS over samples a…b−1 of the loop (indices wrap)
        let s2 = 0,
          k = 0;
        for (const x of chs)
          for (let i = a; i < b; i++) {
            const v = x[((i % n) + n) % n];
            s2 += v * v;
            k++;
          }
        return Math.sqrt(s2 / Math.max(1, k));
      },
      h = Math.round(0.1 * sr),
      head = rms(0, h),
      last = rms(n - h, n),
      around = rms(n - h, n + h),
      wide = rms(n - 10 * h, n + 10 * h),
      quiet = 1e-4,
      levelJumpDb = head < quiet && last < quiet ? 0 : toDb(head) - toDb(last),
      dipDb = wide < quiet ? 0 : toDb(around) - toDb(wide),
      why = [];
    if (step > localMaxStep + 1.5 / 32768) why.push(`the wrap jumps ${step.toFixed(5)}, more than any step within 50 ms of it (${localMaxStep.toFixed(5)}): a click`);
    if (Math.abs(levelJumpDb) > 6 && !o.speech) why.push(`the level jumps ${levelJumpDb.toFixed(1)} dB across the wrap (the last 100 ms against the first)`);
    if (dipDb < -6) why.push(`the sound dips ${dipDb.toFixed(1)} dB at the wrap (a fade or a gap: 200 ms around it against the 2 s around it)`);
    const r4 = v => +v.toFixed(6);
    return Object.assign({ step: r4(step), localMaxStep: r4(localMaxStep), medianStep: r4(medianStep), ratio: +(medianStep > 0 ? step / medianStep : 0).toFixed(2), levelJumpDb: +levelJumpDb.toFixed(2), dipDb: +dipDb.toFixed(2), ok: !why.length, why }, o.speech ? { speech: true } : {});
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
    if (o.stem) return bounceStem(o);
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
        stats.limitedDb = Math.max(stats.limitedDb, S.loop ? limitLoop(chs, sr, ceiling) : limit(chs, sr, ceiling));
        fresh = false;
      }
      peak = peakDb(chs);
      // the limiter lands its peak on the ceiling itself, where the render's last-bit noise decides whether it is over: so
      // the trim is continuous — a peak within 0.01 dB under the ceiling is brought to 0.01 under it as one over it is, and
      // the same build bounces to the same file whichever side of the line the noise falls (0.01 dB was a jump of 30 LSB)
      const over = peak - ceiling;
      if (over > -0.01) {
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
    S.mixGainDb = stats.gainDb; // the stems are bounced at the mix's gain
    if (S.loop) {
      const VM = root.__VIDEO_META__;
      S.seam = seam(chs, sr, { speech: !!(VM && VM.narration && +VM.narration.across > 0) });
      stats.loop = { tail: loopTail(), seam: S.seam };
    }
    S.wav = wav16(chs, sr, S.seed);
    stats.bytes = S.wav.length;
    return stats;
  }
  /** The limiter on a loop: run over the wrap (the last 0.25 s before the head, the first after the end), so its gain closes too. */
  function limitLoop(chs, sr, ceiling) {
    const n = chs[0].length,
      p = Math.min(n, Math.round(0.25 * sr)),
      ext = chs.map(x => {
        const y = new Float32Array(n + 2 * p);
        y.set(x.subarray(n - p), 0);
        y.set(x, p);
        y.set(x.subarray(0, p), n + p);
        return y;
      }),
      got = limit(ext, sr, ceiling);
    ext.forEach((y, c) => chs[c].set(y.subarray(p, p + n)));
    return got;
  }
  /**
   * One stem: the events of one bus (music, fx, voice, bed) through the same graph — the duck still follows the voice —
   * at the gain the whole mix was normalised by, and NOT limited: the stems sum to the mix before its limiter (the bus
   * compressors see less signal alone, so ≈, not =). The WAV is fetched with wavChunk() like the mix's.
   */
  async function bounceStem(o) {
    if (!BUSES.includes(o.stem)) throw new Error(`Reel.audio.bounce: no stem '${o.stem}' — the stems are ${BUSES.join(' ')}`);
    const sr = o.sampleRate || 48000;
    let gdb = o.gainDb != null ? o.gainDb : S.mixGainDb;
    if (gdb == null) gdb = (await bounce({ sampleRate: sr })).gainDb; // the mix first: its gain is the stems' gain
    let trim = 0,
      buf = null;
    if (o.headroom != null && o.gainDb == null) {
      // delivery stems (record.py --stems): one trim for all four, so the loudest stem peaks at `headroom` dBFS at most and
      // they still sum to the mix (× the trim) — the mix's own peaks are the limiter's, a stem has none. Each bus is
      // rendered once: the first stem asked renders them all, and each is handed out (and forgotten) when it is asked.
      const key = sr + '|' + gdb + '|' + o.headroom;
      if (!S.stemSet || S.stemSet.key !== key) {
        const bufs = {};
        let top = 0;
        for (const b of BUSES) {
          bufs[b] = await renderOffline(Object.assign({}, o, { stem: b }));
          for (let c = 0; c < bufs[b].numberOfChannels; c++) {
            const x = bufs[b].getChannelData(c);
            for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > top) top = Math.abs(x[i]);
          }
        }
        S.stemSet = { key, bufs, trim: Math.min(0, o.headroom - (toDb(top * dB(gdb)) || -200)) };
      }
      trim = S.stemSet.trim;
      buf = S.stemSet.bufs[o.stem];
      delete S.stemSet.bufs[o.stem];
      if (!Object.keys(S.stemSet.bufs).length) S.stemSet.bufs = {}; // all handed out: a later call renders again
      if (!buf) buf = await renderOffline(o);
    } else buf = await renderOffline(o);
    const chs = [buf.getChannelData(0).slice(), buf.getChannelData(1).slice()],
      k = dB(gdb + trim);
    let peak = 0,
      clipped = 0;
    for (const x of chs)
      for (let i = 0; i < x.length; i++) {
        x[i] *= k;
        const a = Math.abs(x[i]);
        if (a > peak) peak = a;
        if (a > 1) clipped++;
      }
    S.wav = wav16(chs, sr, S.seed);
    return { stem: o.stem, sampleRate: sr, duration: buf.duration, gainDb: +(gdb + trim).toFixed(2), trimDb: +trim.toFixed(2), peakDb: +toDb(peak).toFixed(2), clipped, silent: peak < 1e-5, bytes: S.wav.length };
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
    duckDepth,
    carveDb,
    loudness,
    compose,
    grid,
    seam,
    resolveMix,
    resolveLane,
    laneDb,
    tempoRule,
    BUSES,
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
      foley: S.foley ? { on: !!S.foley.cfg, spatial: !!S.spatial, heard: !!S.foley.done, events: S.events.filter(e => e.foley).length } : null,
      moods: (S.sceneMusic || []).map(m => m.scale),
      soundscape: S.soundscape || null,
      form: S.form ? { source: S.form.source, sections: S.form.sections, silences: S.form.silences, drops: S.form.drops } : null,
      mic: S.mic ? S.mic.scenes : null,
      arrangement: S.arrangement ? { feel: S.arrangement.feel, bars: S.arrangement.bars, tempo: S.arrangement.tempo, sections: S.arrangement.sections } : null,
      genre: S.genre && S.arrangement ? S.arrangement : null,
      subtle: !!S.subtle,
      tensionLanes: S.tensionLanes || [],
      breath: S.breath || null,
      peakMix: S.peakMix ? Object.assign({}, S.peakMix, PEAK) : null,
      fxUnder: (S.fxUnder || []).map(r => ({ t0: +r.t0.toFixed(3), t1: +r.t1.toFixed(3), db: r.db })),
      sfx: S.designed ? { palette: S.designed, events: S.scored || [] } : null,
    }),
    session: S,
    FX,
    library,
    MOODS,
    SCALES,
    STINGERS,
    CHORDS,
    TARGET_LUFS,
    CEILING_DB,
  };
})(typeof window !== 'undefined' ? window : globalThis);
