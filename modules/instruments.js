/*!
 * modules/instruments.js — Reel.instruments: the genre score's instruments, drum kits and mix, as pure DSP
 * ─────────────────────────────────────────────────────────────────────────────
 * Everything a genre (modules/musicgenres.js) plays is synthesised here, sample by sample, in plain JS: no WebAudio node, no
 * sample file, no download. The same score gives the same samples on every machine (a seeded stream per voice, Float32
 * maths in a fixed order), in the page and in Node (`reely music demo` runs this file without a browser).
 *
 *   voice(name, { note, dur, vel, sr, seed, from })   one note of an instrument → Float32Array (mono) or [L, R]
 *   hit(kit, voice, { vel, sr, seed, dur, tone })      one drum (or transition) sound of a kit → Float32Array
 *   render(score)                                      a whole score → { sr, channels: [L, R] } (Reel.synth's buffer shape)
 *   loudness(channels, sr) · limit(channels, sr, dB)   BS.1770 integrated loudness · a look-ahead peak limiter
 *   INSTRUMENTS · KITS · list()                        the registry (`reely music list`, the catalog)
 *
 * Instruments: electric piano (two-operator FM with a tine), felt and grand piano (inharmonic partials with two decay
 * rates, a doubled string and hammer noise), nylon / steel / muted guitar and harp (Karplus–Strong strings with a pick
 * position and a body), an analog poly synth, a supersaw, an ensemble string pad, brass, a warm pad, FM bell, mallets,
 * vibes, a music box, chip pulse and triangle, a synth lead, a whistle; basses: sub, 808 with glide, reese, synth pluck,
 * finger, upright, chip. Kits: lofi pop house trap acoustic funk synthwave cinematic ambient chiptune orchestral — kick,
 * snare, clap, rim, hats, shaker, percussion, toms, crash, each a layer of tone and noise shaped per kit.
 * The mix: per-track EQ, chorus, sidechain pump on the kick, a tempo-synced ping-pong delay and a reverb on sends, then
 * the master (shelves, tape wow, saturation, glue compression, width, loudness, limiter). A loop is rendered periodic:
 * every tail wraps onto the head and every effect's state is primed on the end, so the last sample runs into the first.
 */
(function (root) {
  'use strict';
  const R = root.Reel || (root.Reel = {});
  const TAU = Math.PI * 2,
    clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
    lerp = (a, b, k) => a + (b - a) * k,
    mtof = m => 440 * Math.pow(2, (m - 69) / 12),
    dB = d => Math.pow(10, d / 20);

  /** mulberry32: 0…1, the same sequence on every machine. */
  function stream(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  // ══════════════════════════ filters ═══════════════════════════════════════
  /** RBJ biquad coefficients [b0, b1, b2, a1, a2] (a0 = 1). */
  function coeffs(type, f, q, gainDb, sr) {
    const w = (TAU * clamp(f, 10, sr * 0.49)) / sr,
      c = Math.cos(w),
      s = Math.sin(w),
      A = Math.pow(10, (gainDb || 0) / 40),
      al = s / (2 * (q || 0.707));
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lowpass') (b0 = (1 - c) / 2), (b1 = 1 - c), (b2 = b0), (a0 = 1 + al), (a1 = -2 * c), (a2 = 1 - al);
    else if (type === 'highpass') (b0 = (1 + c) / 2), (b1 = -(1 + c)), (b2 = b0), (a0 = 1 + al), (a1 = -2 * c), (a2 = 1 - al);
    else if (type === 'bandpass') (b0 = al), (b1 = 0), (b2 = -al), (a0 = 1 + al), (a1 = -2 * c), (a2 = 1 - al);
    else if (type === 'peaking') (b0 = 1 + al * A), (b1 = -2 * c), (b2 = 1 - al * A), (a0 = 1 + al / A), (a1 = -2 * c), (a2 = 1 - al / A);
    else {
      const sq = 2 * Math.sqrt(A) * al,
        hi = type === 'highshelf',
        k = hi ? -1 : 1;
      b0 = A * (A + 1 - k * (A - 1) * c + sq);
      b1 = 2 * k * A * (A - 1 - k * (A + 1) * c);
      b2 = A * (A + 1 - k * (A - 1) * c - sq);
      a0 = A + 1 + k * (A - 1) * c + sq;
      a1 = -2 * k * (A - 1 + k * (A + 1) * c);
      a2 = A + 1 + k * (A - 1) * c - sq;
    }
    return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  }
  /** A biquad in place over x[a…b) (transposed direct form II); st: [z1, z2] carried between calls. */
  function biquad(x, c, st, a, b) {
    const b0 = c[0],
      b1 = c[1],
      b2 = c[2],
      a1 = c[3],
      a2 = c[4];
    let z1 = st ? st[0] : 0,
      z2 = st ? st[1] : 0;
    for (let i = a || 0, n = b == null ? x.length : b; i < n; i++) {
      const v = x[i],
        y = b0 * v + z1;
      z1 = b1 * v - a1 * y + z2;
      z2 = b2 * v - a2 * y;
      x[i] = y;
    }
    if (st) (st[0] = z1), (st[1] = z2);
    return x;
  }
  /** tanh, near enough for a saturator (a Padé approximant, clamped): no transcendental per sample. */
  const soft = x => (x > 3 ? 1 : x < -3 ? -1 : (x * (27 + x * x)) / (27 + 9 * x * x));
  const filt = (x, type, f, q, sr, g) => biquad(x, coeffs(type, f, q, g, sr));
  function noise(n, rnd) {
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = rnd() * 2 - 1;
    return x;
  }
  const blep = (t, dt) => {
    if (t < dt) {
      t /= dt;
      return t + t - t * t - 1;
    }
    if (t > 1 - dt) {
      t = (t - 1) / dt;
      return t * t + t + t + 1;
    }
    return 0;
  };
  /** A state-variable low-pass in place whose cutoff follows cut(i) (read every 16 samples). */
  function svf(x, sr, cut, q) {
    const k = 1 / (q || 0.707);
    let ic1 = 0,
      ic2 = 0,
      a1 = 0,
      a2 = 0,
      a3 = 0;
    for (let i = 0, n = x.length; i < n; i++) {
      if (!(i & 15)) {
        const g = Math.tan((Math.PI * clamp(cut(i), 20, sr * 0.45)) / sr);
        a1 = 1 / (1 + g * (g + k));
        a2 = g * a1;
        a3 = g * a2;
      }
      const v3 = x[i] - ic2,
        v1 = a1 * ic1 + a2 * v3,
        v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1;
      ic2 = 2 * v2 - ic2;
      x[i] = v2;
    }
    return x;
  }

  /** A decaying sine added into out[0…n): A · r^i · sin(w·i + phi), as a two-pole resonator (no sin per sample). */
  function reson(out, n, w, r, A, phi) {
    const a1 = 2 * r * Math.cos(w),
      a2 = r * r;
    let y1 = (A / r) * Math.sin(phi - w),
      y2 = (A / a2) * Math.sin(phi - 2 * w);
    for (let i = 0; i < n; i++) {
      const y = a1 * y1 - a2 * y2;
      out[i] += y;
      y2 = y1;
      y1 = y;
    }
  }
  /** sin(2π·turns) from a table (linear interpolation: an error under 2e-7): the FM voices call it four times a sample. */
  const SIN_N = 4096,
    SIN = new Float32Array(SIN_N + 1);
  for (let i = 0; i <= SIN_N; i++) SIN[i] = Math.sin((TAU * i) / SIN_N);
  const fsin = turns => {
    const x = (turns - Math.floor(turns)) * SIN_N,
      i = x | 0;
    return SIN[i] + (SIN[i + 1] - SIN[i]) * (x - i);
  };

  // ══════════════════════════ instruments ═══════════════════════════════════
  /** Electric piano: a sine carrier, a modulator at the same pitch whose index falls (the bark), a tine at 14× that rings a moment. */
  function epiano(f, dur, vel, sr, rnd, P) {
    const tau = clamp(2.4 * Math.pow(220 / f, 0.45), 0.5, 4.2),
      n = Math.ceil((Math.min(dur, tau * 4) + 0.3) * sr),
      out = new Float32Array(n),
      w = f / sr, // turns a sample
      nd = Math.round(dur * sr),
      K = 1 / TAU;
    let ph = 0,
      amp = 1,
      idx = (0.5 + 2.4 * vel * vel) * (P.bright || 1) * K,
      tine = 0.5 * vel * K,
      att = 0,
      relg = 1;
    const kA = Math.exp(-1 / (tau * sr)),
      kI = Math.exp(-1 / (tau * 0.3 * sr)),
      kT = Math.exp(-1 / (0.07 * sr)),
      kR = Math.exp(-1 / (0.045 * sr)),
      w2 = w * 1.0012, // a second reed a hair sharp: slow beating
      rest = 0.22 * K;
    let ph2 = 0.05;
    for (let i = 0; i < n; i++) {
      att += (1 - att) * 0.006;
      if (i >= nd) relg *= kR;
      const m = fsin(ph) * (idx + rest) + fsin(ph * 14) * tine;
      out[i] = (fsin(ph + m) * 0.62 + fsin(ph2 + m * 0.8) * 0.38) * amp * att * relg * 0.5;
      ph += w;
      ph2 += w2;
      amp *= kA;
      idx *= kI;
      tine *= kT;
    }
    return out;
  }
  /** Piano: inharmonic partials, each with a prompt and an after-sound decay, the low ones doubled a hair apart; hammer noise. */
  function piano(f, dur, vel, sr, rnd, P) {
    const felt = P.felt || 0,
      tau1 = clamp(3 * Math.pow(220 / f, 0.6), 0.45, 6),
      n = Math.ceil((Math.min(dur, tau1 * 3) + 0.4) * sr),
      out = new Float32Array(n),
      nd = Math.round(dur * sr),
      top = Math.min(sr * 0.42, lerp(7000, 3200, felt) * (0.6 + 0.6 * vel)),
      N = clamp(Math.floor(top / f), 1, 16),
      slope = 2.0 - 0.8 * vel + felt * 0.7,
      B = 0.00038;
    for (let k = 1; k <= N; k++) {
      const fk = f * k * Math.sqrt(1 + B * k * k),
        a = Math.pow(k, -slope) * (k === 1 ? 1 : 0.9),
        tk = tau1 / (1 + 0.42 * (k - 1)),
        k1 = Math.exp(-1 / ((tk / 3.5) * sr)),
        k2 = Math.exp(-1 / (tk * sr)),
        w = (TAU * fk) / sr,
        dbl = k <= 4,
        p1 = rnd() * 0.4,
        p2 = rnd() * TAU,
        m = dbl ? 0.6 : 1;
      // a prompt sound and an after-sound per string; the low partials have a second string a hair sharp
      reson(out, n, w, k1, 0.65 * a * m, p1);
      reson(out, n, w, k2, 0.35 * a * m, p1);
      if (dbl) {
        reson(out, n, w * 1.0009, k1, 0.65 * a * 0.4, p2);
        reson(out, n, w * 1.0009, k2, 0.35 * a * 0.4, p2);
      }
    }
    // the hammer: a short thud of low-passed noise
    const hn = Math.min(n, Math.round(0.05 * sr)),
      hz = filt(noise(hn, rnd), 'lowpass', lerp(2600, 1100, felt), 0.7, sr);
    for (let i = 0; i < hn; i++) out[i] += hz[i] * Math.exp(-i / (0.011 * sr)) * (0.25 + felt * 0.25) * vel;
    const at = Math.round(lerp(0.003, 0.012, felt) * sr),
      kR = Math.exp(-1 / (0.07 * sr));
    let rel = 1;
    for (let i = 0; i < n; i++) {
      if (i < at) out[i] *= i / at;
      if (i >= nd) out[i] *= rel *= kR;
      out[i] *= 0.42;
    }
    return out;
  }
  /** A plucked string (Karplus–Strong): a burst of noise in a delay line, a pick position, a damping loop, a body. */
  function pluck(f, dur, vel, sr, rnd, P) {
    const t60 = clamp((P.t60 || 3) * Math.pow(196 / f, 0.45), 0.12, 9),
      s = P.damp == null ? 0.5 : P.damp,
      D = Math.max(2.5, sr / f - s),
      len = Math.ceil(D) + 4,
      line = new Float32Array(len),
      n = Math.ceil((Math.min(dur + 0.25, t60 * 1.15) + 0.05) * sr),
      out = new Float32Array(n),
      nd = Math.round(dur * sr),
      g = Math.pow(10, -3 / (t60 * f)),
      gOff = Math.pow(10, -3 / (0.1 * f)),
      Di = Math.floor(D);
    // the excitation: one period of noise, darker for a soft pick, notched by the pick position
    const exc = new Float32Array(Di),
      a = clamp((0.18 + 0.7 * vel) * (P.bright == null ? 1 : P.bright), 0.05, 1),
      pk = Math.max(1, Math.round(Di * (P.pick || 0.18)));
    let lp = 0,
      e2 = 0;
    for (let i = 0; i < Di; i++) {
      lp += a * (rnd() * 2 - 1 - lp);
      exc[i] = lp;
    }
    for (let i = Di - 1; i >= pk; i--) exc[i] -= 0.6 * exc[i - pk];
    for (let i = 0; i < Di; i++) e2 += exc[i] * exc[i];
    const norm = 0.3 / Math.sqrt(e2 / Di + 1e-12);
    for (let i = 0; i < Di; i++) line[i] = exc[i] * norm;
    let w = Di,
      prev = 0;
    for (let i = 0; i < n; i++) {
      let pos = w - D;
      if (pos < 0) pos += len;
      const i0 = Math.floor(pos),
        fr = pos - i0,
        y = line[i0] * (1 - fr) + line[(i0 + 1) % len] * fr,
        v = ((1 - s) * y + s * prev) * (i >= nd ? gOff : g);
      prev = y;
      line[w] = v;
      if (++w >= len) w = 0;
      out[i] = y;
    }
    if (P.body) filt(out, 'peaking', P.body, 1.2, sr, 5);
    if (P.lp) filt(out, 'lowpass', P.lp, 0.7, sr);
    if (P.thump) {
      const w0 = (TAU * f) / sr;
      for (let i = 0, m = Math.min(n, Math.round(0.25 * sr)); i < m; i++) out[i] += Math.sin(w0 * i) * Math.exp(-i / (0.07 * sr)) * P.thump * (i < nd ? 1 : Math.exp(-(i - nd) / (0.02 * sr)));
    }
    for (let i = 0, m = Math.min(n, 48); i < m; i++) out[i] *= i / 48;
    for (let i = Math.max(0, n - 256); i < n; i++) out[i] *= (n - i) / 256;
    return out;
  }
  /** A subtractive voice: detuned saws or pulses (in stereo when P.stereo), a sub, a low-pass with its own envelope, an ADSR. */
  function subtractive(f, dur, vel, sr, rnd, P) {
    const rel = P.r || 0.1,
      n = Math.ceil((dur + rel * 5 + 0.02) * sr),
      nd = Math.round(dur * sr),
      L = new Float32Array(n),
      Rr = P.stereo ? new Float32Array(n) : null,
      k = P.oscs || 1,
      det = P.detune || 0;
    let fm = null;
    if (P.vib) {
      fm = new Float32Array(n);
      const p0 = rnd() * TAU;
      for (let i = 0; i < n; i++) {
        const t = i / sr,
          d = t < P.vib.delay ? 0 : Math.min(1, (t - P.vib.delay) / 0.3);
        fm[i] = 1 + P.vib.depth * d * Math.sin(TAU * P.vib.rate * t + p0);
      }
    }
    if (P.from && P.from !== f) {
      // a glide from the note before (portamento): the pitch arrives over P.glide seconds
      fm = fm || new Float32Array(n).fill(1);
      const gl = (P.glide || 0.06) * sr,
        ratio = P.from / f;
      for (let i = 0; i < n && i < gl * 5; i++) fm[i] *= 1 + (ratio - 1) * Math.exp(-i / gl);
    }
    for (let o = 0; o < k; o++) {
      const u = k > 1 ? (o / (k - 1)) * 2 - 1 : 0,
        cents = u * det + (rnd() - 0.5) * det * 0.2,
        fo = f * Math.pow(2, cents / 1200) * (P.octave && o % 2 ? 2 : 1),
        amp = (k > 2 && Math.abs(u) < 1e-9 ? 1.35 : 1) / Math.sqrt(k),
        pos = Rr ? (o % 2 ? 1 : -1) * (0.25 + Math.abs(u) * 0.6) : 0,
        gl = Rr ? Math.cos(((pos + 1) * Math.PI) / 4) * 1.2 : 1,
        gr = Rr ? Math.sin(((pos + 1) * Math.PI) / 4) * 1.2 : 0,
        pulse = P.wave === 'pulse' || (P.wave === 'mix' && o % 2 === 1),
        duty = P.duty || 0.5,
        dt0 = fo / sr;
      let ph = rnd();
      for (let i = 0; i < n; i++) {
        const dt = fm ? dt0 * fm[i] : dt0;
        ph += dt;
        if (ph >= 1) ph -= 1;
        let v = 2 * ph - 1 - blep(ph, dt);
        if (pulse) {
          let p2 = ph + duty;
          if (p2 >= 1) p2 -= 1;
          v -= 2 * p2 - 1 - blep(p2, dt);
        }
        L[i] += v * amp * gl;
        if (Rr) Rr[i] += v * amp * gr;
      }
    }
    if (P.sub) {
      const w = (TAU * f * 0.5) / sr;
      for (let i = 0; i < n; i++) {
        const v = Math.sin(w * i) * P.sub;
        L[i] += v;
        if (Rr) Rr[i] += v;
      }
    }
    if (P.noise) {
      const z = noise(n, rnd);
      for (let i = 0; i < n; i++) {
        L[i] += z[i] * P.noise;
        if (Rr) Rr[i] += z[i] * P.noise;
      }
    }
    const base = (P.cut || 2000) * Math.pow(f / 261.6, P.track == null ? 0.4 : P.track) * (0.55 + 0.45 * vel),
      fa = (P.fa || 0.002) * sr,
      fd = (P.fd || 0.3) * sr,
      fs = P.fs == null ? 0 : P.fs,
      envAmt = P.env || 0,
      cut = i => base * (1 + envAmt * (i < fa ? i / fa : fs + (1 - fs) * Math.exp(-(i - fa) / fd)));
    svf(L, sr, cut, P.q);
    if (Rr) svf(Rr, sr, cut, P.q);
    const a = Math.max(8, (P.a || 0.004) * sr),
      kd = Math.exp(-1 / ((P.d || 0.3) * sr)),
      sus = P.s == null ? 0.8 : P.s,
      kr = Math.exp(-1 / (rel * sr)),
      drive = P.drive || 0;
    let e = 1,
      rg = 1;
    for (let i = 0; i < n; i++) {
      let g;
      if (i < a) g = i / a;
      else {
        e *= kd;
        g = sus + (1 - sus) * e;
      }
      if (i >= nd) g *= rg *= kr;
      g *= 0.42;
      L[i] = drive ? Math.tanh(L[i] * g * drive) / drive : L[i] * g;
      if (Rr) Rr[i] = drive ? Math.tanh(Rr[i] * g * drive) / drive : Rr[i] * g;
    }
    return Rr ? [L, Rr] : L;
  }
  /** FM bell / mallets / vibes: a few sine partials (P.parts: [ratio, amp, tau]) with a modulated strike and a click. */
  function struck(f, dur, vel, sr, rnd, P) {
    const sc = Math.pow(330 / f, 0.4),
      long = Math.max(...P.parts.map(p => p[2])) * sc,
      n = Math.ceil((P.gate ? Math.min(dur + 0.2, long * 4) : long * 4.5) * sr),
      nd = P.gate ? Math.round(dur * sr) : Infinity,
      out = new Float32Array(n);
    for (const p of P.parts) {
      const fk = f * p[0];
      if (fk > sr * 0.45) continue;
      const w = (TAU * fk) / sr,
        kd = Math.exp(-1 / (p[2] * sc * sr)),
        fmI = p[3] || 0,
        a0 = p[1] * (p[0] > 1.5 ? 0.35 + 0.65 * vel : 1);
      if (!fmI) {
        reson(out, n, w, kd, a0, 0);
        continue;
      }
      let a = a0,
        ph = 0,
        idx = (fmI * vel) / TAU;
      const kI = Math.exp(-1 / (0.08 * sr)),
        wt = fk / sr;
      for (let i = 0; i < n; i++) {
        out[i] += fsin(ph + fsin(ph * 3.5) * idx) * a;
        ph += wt;
        a *= kd;
        idx *= kI;
      }
    }
    if (P.click) {
      const m = Math.min(n, Math.round(0.012 * sr)),
        z = filt(noise(m, rnd), 'bandpass', Math.min(sr * 0.4, f * 4), 1, sr);
      for (let i = 0; i < m; i++) out[i] += z[i] * Math.exp(-i / (0.003 * sr)) * P.click * vel;
    }
    const trem = P.trem ? (TAU * P.trem) / sr : 0,
      kr = Math.exp(-1 / (0.12 * sr));
    let rg = 1;
    for (let i = 0; i < n; i++) {
      let g = 0.4 * Math.min(1, i / 48);
      if (trem) g *= 0.82 + 0.18 * Math.sin(trem * i);
      if (i >= nd) g *= rg *= kr;
      out[i] *= g;
    }
    return out;
  }
  /** Chip voices: a band-limited pulse (duty 12.5 / 25 / 50 %) or the 4-bit triangle of an 8-bit console. */
  function chip(f, dur, vel, sr, rnd, P) {
    const n = Math.ceil((dur + 0.03) * sr),
      nd = Math.round(dur * sr),
      out = new Float32Array(n),
      duty = P.duty || 0.5,
      dt0 = f / sr,
      vibW = (TAU * 6) / sr;
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr,
        dt = dt0 * (P.vib && t > 0.18 ? 1 + 0.006 * Math.sin(vibW * i) : 1);
      ph += dt;
      if (ph >= 1) ph -= 1;
      let v;
      if (P.tri) {
        const tr = ph < 0.5 ? ph * 4 - 1 : 3 - ph * 4;
        v = Math.round(tr * 7.5) / 7.5; // sixteen steps
      } else {
        let p2 = ph + duty;
        if (p2 >= 1) p2 -= 1;
        v = 2 * ph - 1 - blep(ph, dt) - (2 * p2 - 1 - blep(p2, dt));
      }
      const g = (i < 24 ? i / 24 : P.tri ? 1 : 0.72 + 0.28 * Math.exp(-t / 0.09)) * (i >= nd ? Math.max(0, 1 - (i - nd) / (0.012 * sr)) : 1);
      out[i] = v * g * (P.tri ? 0.5 : 0.26);
    }
    return out;
  }
  /** A whistle: a sine with a breath of band-passed noise and a late vibrato. */
  function whistle(f, dur, vel, sr, rnd) {
    const n = Math.ceil((dur + 0.25) * sr),
      nd = Math.round(dur * sr),
      out = filt(noise(n, rnd), 'bandpass', Math.min(f * 2, sr * 0.4), 3, sr),
      w = (TAU * f) / sr,
      kr = Math.exp(-1 / (0.05 * sr));
    let ph = 0,
      rg = 1;
    for (let i = 0; i < n; i++) {
      const t = i / sr,
        vb = t > 0.22 ? 1 + 0.007 * Math.min(1, (t - 0.22) / 0.3) * Math.sin(TAU * 5.4 * t) : 1,
        a = Math.min(1, t / 0.035) * (i >= nd ? (rg *= kr) : 1);
      ph += w * vb;
      out[i] = (Math.sin(ph) * 0.4 + Math.sin(ph * 2) * 0.04 + out[i] * 0.5 * (0.3 + 0.7 * Math.exp(-t / 0.08))) * a;
    }
    return out;
  }
  /** The basses that are not strings: a sub sine, and the 808 — a sine that drops into its pitch, rings long and saturates. */
  function subBass(f, dur, vel, sr, rnd, P) {
    const long = P.long || 0,
      rel = long ? 0.09 : 0.06,
      n = Math.ceil((dur + rel * 5) * sr),
      nd = Math.round(dur * sr),
      out = new Float32Array(n),
      w = (TAU * f) / sr,
      kd = long ? Math.exp(-1 / (long * sr)) : 1,
      kr = Math.exp(-1 / (rel * sr)),
      drive = P.drive || 1,
      from = P.from && P.from !== f ? P.from / f : 1,
      gl = (P.glide || 0.07) * sr,
      pt = (P.pt || 0.02) * sr,
      pd = P.punch || 0;
    let ph = 0,
      e = 1,
      rg = 1;
    for (let i = 0; i < n; i++) {
      const m = (1 + pd * Math.exp(-i / pt)) * (from !== 1 && i < gl * 6 ? 1 + (from - 1) * Math.exp(-i / gl) : 1);
      ph += w * m;
      e *= kd;
      const g = Math.min(1, i / (0.004 * sr)) * e * (i >= nd ? (rg *= kr) : 1);
      out[i] = (Math.tanh((Math.sin(ph) + (P.h2 || 0) * Math.sin(ph * 2)) * drive * g) / Math.tanh(drive)) * 0.6;
    }
    return out;
  }

  // prettier-ignore
  const INSTRUMENTS = {
    // keys and plucked
    epiano:    { about: 'electric piano: two-operator FM with a tine, slow beating between two reeds', roles: ['chords', 'lead'], make: epiano, p: {}, gain: 1 },
    felt:      { about: 'felt piano: soft, dark partials with two decay rates and a hammer thud', roles: ['chords', 'lead'], make: piano, p: { felt: 1 }, gain: 1.25 },
    piano:     { about: 'grand piano: inharmonic partials, the low ones doubled a hair apart, hammer noise', roles: ['chords', 'lead'], make: piano, p: { felt: 0 }, gain: 1 },
    guitar:    { about: 'nylon guitar: Karplus–Strong strings with a pick position and a body (chords are strummed)', roles: ['chords', 'lead', 'arp'], make: pluck, p: { t60: 3.2, damp: 0.52, bright: 0.7, body: 190, lp: 5200 }, gain: 1.15, strum: true },
    steel:     { about: 'steel-string guitar: a brighter, longer string', roles: ['chords', 'lead', 'arp'], make: pluck, p: { t60: 5, damp: 0.36, bright: 1, body: 220, lp: 9000 }, gain: 1, strum: true },
    mute:      { about: 'palm-muted guitar: short, dry strings for funk and pop', roles: ['chords', 'arp'], make: pluck, p: { t60: 0.32, damp: 0.5, bright: 0.9, body: 240, lp: 4200 }, gain: 1.25, strum: true },
    harp:      { about: 'harp: long, soft plucked strings', roles: ['chords', 'arp', 'lead'], make: pluck, p: { t60: 6, damp: 0.5, bright: 0.55, pick: 0.4 }, gain: 1.2 },
    pluck:     { about: 'synth pluck: a saw and a pulse through a filter that snaps shut', roles: ['arp', 'lead', 'chords'], make: subtractive, p: { oscs: 2, detune: 7, wave: 'mix', cut: 900, env: 5, fd: 0.09, fs: 0.05, q: 1.4, a: 0.002, d: 0.22, s: 0.0, r: 0.12 }, gain: 1.2 },
    // synths and pads
    poly:      { about: 'analog poly synth: two detuned saws and a sub through a low-pass that opens with each note (chorused in the mix)', roles: ['chords', 'pad', 'lead'], make: subtractive, p: { oscs: 2, detune: 9, sub: 0.25, cut: 1500, env: 2.2, fd: 0.35, fs: 0.3, q: 1, a: 0.006, d: 0.5, s: 0.7, r: 0.25 }, gain: 1 },
    stab:      { about: 'synth stab: a short, bright chord hit (house, funk)', roles: ['chords'], make: subtractive, p: { oscs: 3, detune: 11, cut: 2200, env: 2.5, fd: 0.07, fs: 0.1, q: 1.2, a: 0.002, d: 0.12, s: 0.0, r: 0.06, stereo: true }, gain: 1.2 },
    supersaw:  { about: 'supersaw: seven saws spread in pitch and across the stereo field', roles: ['chords', 'pad', 'lead'], make: subtractive, p: { oscs: 7, detune: 24, cut: 4200, env: 0.6, fd: 0.4, fs: 0.5, a: 0.008, d: 0.6, s: 0.85, r: 0.22, stereo: true }, gain: 0.95 },
    strings:   { about: 'string ensemble: four detuned saws with a slow bow and a late vibrato, in stereo', roles: ['pad', 'chords'], make: subtractive, p: { oscs: 4, detune: 13, cut: 2300, track: 0.3, a: 0.16, d: 1, s: 0.9, r: 0.4, vib: { rate: 5.1, depth: 0.0035, delay: 0.35 }, stereo: true }, gain: 1 },
    brass:     { about: 'brass section: two saws whose filter blares open on the attack', roles: ['pad', 'chords', 'lead'], make: subtractive, p: { oscs: 2, detune: 6, cut: 700, env: 3.2, fa: 0.05, fd: 0.25, fs: 0.45, q: 0.9, a: 0.03, d: 0.6, s: 0.85, r: 0.14, vib: { rate: 5, depth: 0.003, delay: 0.3 }, stereo: true }, gain: 1 },
    pad:       { about: 'warm pad: detuned pulses, a slow swell, a dark filter', roles: ['pad'], make: subtractive, p: { oscs: 4, detune: 10, wave: 'pulse', duty: 0.38, cut: 1100, track: 0.25, a: 0.5, d: 1, s: 0.9, r: 0.8, stereo: true }, gain: 1.05 },
    // struck
    bell:      { about: 'FM bell: a struck fundamental with a modulated attack and inharmonic overtones', roles: ['lead', 'arp'], make: struck, p: { parts: [[1, 1, 1.3, 1.6], [2.76, 0.28, 0.5], [5.4, 0.12, 0.22]], click: 0.2 }, gain: 0.85 },
    mallet:    { about: 'marimba: a warm bar with a short fourth-partial knock', roles: ['lead', 'arp', 'chords'], make: struck, p: { parts: [[1, 1, 0.42], [3.93, 0.3, 0.1], [9.8, 0.08, 0.035]], click: 0.5 }, gain: 1.15 },
    vibes:     { about: 'vibraphone: long bars with a slow tremolo', roles: ['lead', 'chords', 'arp'], make: struck, p: { parts: [[1, 1, 2.2], [4, 0.22, 0.7], [10, 0.05, 0.2]], click: 0.25, trem: 4.6, gate: true }, gain: 0.9 },
    musicbox:  { about: 'music box: a small bright comb, an octave up', roles: ['lead', 'arp'], make: struck, p: { parts: [[2, 1, 0.9], [5.2, 0.3, 0.25], [10.8, 0.1, 0.08]], click: 0.35 }, gain: 0.7 },
    // leads
    lead:      { about: 'synth lead: a saw and a pulse, a singing filter, a late vibrato', roles: ['lead'], make: subtractive, p: { oscs: 2, detune: 8, wave: 'mix', duty: 0.42, cut: 2400, env: 1.2, fd: 0.25, fs: 0.5, q: 1.1, a: 0.008, d: 0.4, s: 0.8, r: 0.12, vib: { rate: 5.6, depth: 0.006, delay: 0.22 } }, gain: 0.9 },
    whistle:   { about: 'whistle: a breathy sine with a late vibrato', roles: ['lead'], make: whistle, p: {}, gain: 1 },
    square:    { about: 'chip pulse (50 % duty), a late vibrato — an 8-bit lead', roles: ['lead', 'arp', 'chords'], make: chip, p: { duty: 0.5, vib: true }, gain: 0.8 },
    pulse:     { about: 'chip pulse (25 % duty): thinner, for arpeggios and chords', roles: ['arp', 'chords', 'lead'], make: chip, p: { duty: 0.25 }, gain: 0.8 },
    // basses
    sub:       { about: 'sub bass: a sine with a little second harmonic', roles: ['bass'], make: subBass, p: { h2: 0.12, drive: 1.2 }, gain: 1 },
    '808':     { about: '808 bass: a sine that drops into its pitch, rings long, saturates and glides between notes', roles: ['bass'], make: subBass, p: { long: 0.9, punch: 1.2, pt: 0.018, drive: 2.4, h2: 0.05, glide: 0.07 }, gain: 0.95, glide: true },
    reese:     { about: 'reese bass: two detuned saws beating under a low filter', roles: ['bass'], make: subtractive, p: { oscs: 3, detune: 16, sub: 0.5, cut: 330, track: 0.2, env: 0.6, fd: 0.3, fs: 0.4, q: 1.1, a: 0.006, d: 0.4, s: 0.9, r: 0.08, drive: 1.6 }, gain: 1.15, glide: true },
    synthbass: { about: 'synth bass: a saw and a pulse, the filter plucked shut', roles: ['bass'], make: subtractive, p: { oscs: 2, detune: 5, wave: 'mix', sub: 0.45, cut: 260, track: 0.3, env: 6, fd: 0.11, fs: 0.08, q: 1.6, a: 0.003, d: 0.3, s: 0.6, r: 0.05, drive: 1.3 }, gain: 1.2 },
    finger:    { about: 'finger bass: a damped low string with a thump (electric bass)', roles: ['bass'], make: pluck, p: { t60: 2.2, damp: 0.5, bright: 0.5, lp: 1500, thump: 0.35, pick: 0.3 }, gain: 2 },
    upright:   { about: 'upright bass: a shorter, woodier string with more thump', roles: ['bass'], make: pluck, p: { t60: 1.1, damp: 0.56, bright: 0.38, lp: 900, thump: 0.6, pick: 0.35, body: 120 }, gain: 2.3 },
    chipbass:  { about: 'chip triangle: the 4-bit stepped triangle of an 8-bit console', roles: ['bass'], make: chip, p: { tri: true }, gain: 0.9 },
  };

  /** One note → Float32Array (mono) or [L, R]. o: { note (MIDI, may be fractional), dur (s), vel 0…1, sr, seed, from (MIDI: glide) }. */
  function voice(name, o) {
    const I = INSTRUMENTS[name];
    if (!I) throw new Error(`Reel.instruments: no instrument '${name}' (have: ${Object.keys(INSTRUMENTS).join(' ')})`);
    const sr = o.sr || 48000,
      P = o.from != null && I.glide ? Object.assign({}, I.p, { from: mtof(o.from) }) : I.p;
    return I.make(mtof(o.note), Math.max(0.02, o.dur), clamp(o.vel == null ? 0.8 : o.vel, 0.05, 1), sr, stream(hash(name + '|' + o.note) ^ (o.seed || 0)), P);
  }

  // ══════════════════════════ drums ═════════════════════════════════════════
  const HAT_F = [205.3, 304.4, 369.6, 522.7, 540, 800];
  function metal(n, sr, rnd, mult) {
    const x = new Float32Array(n);
    for (const f0 of HAT_F) {
      const dt = (f0 * mult) / sr;
      let ph = rnd();
      for (let i = 0; i < n; i++) {
        ph += dt;
        if (ph >= 1) ph -= 1;
        x[i] += ph < 0.5 ? 0.16 : -0.16;
      }
    }
    return x;
  }
  const D = {
    kick(sr, rnd, P, vel) {
      const n = Math.ceil((P.dec * 6 + 0.03) * sr),
        out = new Float32Array(n),
        pt = P.pt * sr,
        kd = Math.exp(-1 / (P.dec * sr)),
        dr = P.drive || 1,
        up = (P.f0 - P.f1) * (0.6 + 0.4 * vel);
      let ph = 0,
        a = 1;
      for (let i = 0; i < n; i++) {
        ph += (TAU * (P.f1 + up * Math.exp(-i / pt))) / sr;
        const s0 = P.chip ? (2 / Math.PI) * Math.asin(Math.sin(ph)) : Math.sin(ph);
        out[i] = (Math.tanh(s0 * a * dr) / Math.tanh(dr)) * Math.min(1, i / 40);
        a *= kd;
      }
      if (P.click) {
        const m = Math.min(n, Math.round(0.02 * sr)),
          z = filt(noise(m, rnd), 'highpass', 1800, 0.7, sr);
        for (let i = 0; i < m; i++) out[i] += z[i] * Math.exp(-i / (0.0035 * sr)) * P.click * vel;
      }
      if (P.body) {
        const m = Math.min(n, Math.round(0.3 * sr)),
          z = filt(noise(m, rnd), 'lowpass', P.bodyF || 500, 0.7, sr);
        for (let i = 0; i < m; i++) out[i] += z[i] * Math.exp(-i / ((P.bodyDec || 0.05) * sr)) * P.body;
      }
      if (P.lp) filt(out, 'lowpass', P.lp, 0.7, sr);
      return out;
    },
    snare(sr, rnd, P, vel) {
      const n = Math.ceil((Math.max(P.toneDec, P.noiseDec) * 6 + 0.02) * sr),
        out = new Float32Array(n),
        z = noise(n, rnd);
      filt(z, 'highpass', P.hp || 1200, 0.7, sr);
      if (P.lp) filt(z, 'lowpass', P.lp, 0.7, sr);
      if (P.bp) filt(z, 'peaking', P.bp, 1, sr, 6);
      const kn = Math.exp(-1 / (P.noiseDec * sr)),
        kt = Math.exp(-1 / (P.toneDec * sr)),
        gate = P.gate ? P.gate * sr : 0;
      let an = 1,
        at = 1,
        p1 = 0,
        p2 = 0;
      for (let i = 0; i < n; i++) {
        const drop = 1 + 0.5 * Math.exp(-i / (0.012 * sr));
        p1 += (TAU * P.f * drop) / sr;
        p2 += (TAU * P.f * 1.83 * drop) / sr;
        let ne = gate ? (i < gate ? 0.75 + 0.25 * an : 0.75 * Math.exp(-(i - gate) / (0.012 * sr))) : an;
        if (P.chip) ne = an;
        out[i] = ((Math.sin(p1) * 0.7 + Math.sin(p2) * 0.4) * at * P.tone + z[i] * ne * P.noise * (0.6 + 0.4 * vel)) * Math.min(1, i / 24);
        an *= kn;
        at *= kt;
      }
      return out;
    },
    clap(sr, rnd, P) {
      const n = Math.ceil((P.dec * 6 + 0.05) * sr),
        out = filt(filt(noise(n, rnd), 'bandpass', P.f || 1400, 1.1, sr), 'highpass', 700, 0.7, sr),
        b = 0.0105 * sr;
      for (let i = 0; i < n; i++) {
        let e = 0;
        for (let k = 0; k < 3; k++) if (i >= k * b) e += Math.exp(-(i - k * b) / (0.005 * sr)) * (0.7 + 0.15 * k);
        if (i >= 3 * b) e += Math.exp(-(i - 3 * b) / (P.dec * sr)) * 1.1;
        out[i] *= e * 1.6;
      }
      return out;
    },
    hat(sr, rnd, P, vel) {
      const n = Math.ceil((P.dec * 6 + 0.01) * sr),
        out = metal(n, sr, rnd, P.mult || 1.7),
        z = noise(n, rnd),
        kd = Math.exp(-1 / (P.dec * sr));
      let a = 1;
      for (let i = 0; i < n; i++) out[i] = out[i] * (P.metal == null ? 0.7 : P.metal) + z[i] * (P.air == null ? 0.5 : P.air);
      filt(out, 'highpass', P.hp || 7000, 0.8, sr);
      filt(out, 'peaking', P.peak || 10000, 0.9, sr, 4);
      if (P.lp) filt(out, 'lowpass', P.lp, 0.7, sr);
      for (let i = 0; i < n; i++) {
        out[i] *= a * Math.min(1, i / 16) * (0.75 + 0.25 * vel);
        a *= kd;
      }
      return out;
    },
    shaker(sr, rnd, P) {
      const n = Math.ceil(0.3 * sr),
        out = filt(filt(noise(n, rnd), 'bandpass', P.f || 5600, 0.9, sr), 'highpass', 3000, 0.7, sr),
        at = (P.att || 0.014) * sr;
      for (let i = 0; i < n; i++) out[i] *= (i < at ? (i / at) * (i / at) : Math.exp(-(i - at) / ((P.dec || 0.045) * sr))) * 1.4;
      return out;
    },
    tone(sr, rnd, P, vel, tone) {
      // a tuned drum: toms, congas, a timpani, a taiko — a sine (and overtones) that drops into its pitch, with a skin of noise
      const f = P.f * (tone || 1),
        n = Math.ceil((P.dec * 6 + 0.03) * sr),
        out = new Float32Array(n),
        parts = P.parts || [[1, 1]];
      for (const p of parts) {
        let ph = 0,
          a = p[1];
        const kp = Math.exp(-1 / ((P.dec / (p[0] > 1 ? 1.8 : 1)) * sr));
        for (let i = 0; i < n; i++) {
          ph += (TAU * f * p[0] * (1 + (P.drop || 0.4) * Math.exp(-i / ((P.pt || 0.03) * sr)))) / sr;
          out[i] += Math.sin(ph) * a;
          a *= kp;
        }
      }
      if (P.skin) {
        const m = Math.min(n, Math.round(0.25 * sr)),
          z = filt(noise(m, rnd), 'lowpass', P.skinF || 1200, 0.7, sr);
        for (let i = 0; i < m; i++) out[i] += z[i] * Math.exp(-i / ((P.skinDec || 0.03) * sr)) * P.skin * vel;
      }
      for (let i = 0, m = Math.min(n, 32); i < m; i++) out[i] *= i / 32;
      return out;
    },
    rim(sr, rnd, P) {
      const n = Math.ceil(0.12 * sr),
        out = filt(noise(n, rnd), 'bandpass', 2400, 2, sr);
      for (let i = 0; i < n; i++) out[i] = (out[i] * 1.4 + Math.sin((TAU * (P.f || 1720) * i) / sr) * 0.8 + Math.sin((TAU * (P.f || 1720) * 0.47 * i) / sr) * 0.5) * Math.exp(-i / ((P.dec || 0.011) * sr)) * Math.min(1, i / 8);
      return out;
    },
    snap(sr, rnd) {
      const n = Math.ceil(0.2 * sr),
        out = filt(noise(n, rnd), 'bandpass', 2300, 2.6, sr),
        g = 0.006 * sr;
      for (let i = 0; i < n; i++) out[i] *= (Math.exp(-i / (0.004 * sr)) * 0.6 + (i >= g ? Math.exp(-(i - g) / (0.022 * sr)) : 0)) * 3;
      return out;
    },
    block(sr, rnd, P) {
      // wood block / cowbell / claves: two fixed partials, square for the bell
      const n = Math.ceil((P.dec * 6 + 0.01) * sr),
        out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = Math.sin((TAU * P.f * i) / sr),
          b = Math.sin((TAU * P.f * (P.ratio || 1.7) * i) / sr);
        out[i] = (P.sq ? Math.sign(a) * 0.5 + Math.sign(b) * 0.4 : a * 0.8 + b * 0.5) * Math.exp(-i / (P.dec * sr)) * Math.min(1, i / 12);
      }
      if (P.sq) filt(out, 'bandpass', P.f * 1.4, 1.4, sr);
      return out;
    },
    tamb(sr, rnd, P) {
      const n = Math.ceil(0.4 * sr),
        out = metal(n, sr, rnd, 2.6),
        z = noise(n, rnd);
      for (let i = 0; i < n; i++) out[i] = out[i] * 0.8 + z[i] * 0.4;
      filt(out, 'highpass', 6000, 0.8, sr);
      const g = 0.03 * sr;
      for (let i = 0; i < n; i++) out[i] *= (Math.exp(-i / (0.012 * sr)) + (i >= g ? 0.7 * Math.exp(-(i - g) / ((P.dec || 0.07) * sr)) : 0)) * 1.2;
      return out;
    },
    crash(sr, rnd, P) {
      const n = Math.ceil((P.dec * 4.5 + 0.02) * sr),
        out = metal(n, sr, rnd, P.mult || 1.35),
        z = noise(n, rnd),
        kd = Math.exp(-1 / (P.dec * sr));
      let a = 1;
      for (let i = 0; i < n; i++) out[i] = out[i] * 0.6 + z[i] * 0.55;
      filt(out, 'highpass', P.hp || 3200, 0.7, sr);
      if (P.lp) filt(out, 'lowpass', P.lp, 0.7, sr);
      for (let i = 0; i < n; i++) {
        out[i] *= a * Math.min(1, i / 60) * (0.85 + 0.15 * Math.exp(-i / (0.05 * sr)));
        a *= kd;
      }
      for (let i = Math.max(0, n - 2000); i < n; i++) out[i] *= (n - i) / 2000;
      return out;
    },
    chipnoise(sr, rnd, P) {
      // a console's noise channel: sample-and-hold noise at a low clock
      const n = Math.ceil((P.dec * 6 + 0.01) * sr),
        out = new Float32Array(n),
        hold = Math.max(1, Math.round(sr / (P.clock || 9000)));
      let v = 0;
      for (let i = 0; i < n; i++) {
        if (i % hold === 0) v = rnd() < 0.5 ? -1 : 1;
        out[i] = v * Math.exp(-i / (P.dec * sr)) * 0.5;
      }
      return out;
    },
    // ── transitions ──
    riser(sr, rnd, P, vel, tone, dur) {
      const n = Math.ceil(dur * sr),
        out = noise(n, rnd);
      svf(out, sr, i => 300 * Math.pow(30, i / n), 2.5);
      const w0 = TAU / sr;
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const u = i / n;
        ph += w0 * 220 * Math.pow(4, u);
        out[i] = (out[i] * 1.2 + Math.sin(ph) * 0.12) * u * u * (i > n - 200 ? (n - i) / 200 : 1);
      }
      return out;
    },
    revcym(sr, rnd, P, vel, tone, dur) {
      const c = D.crash(sr, rnd, { dec: Math.max(0.25, dur / 3.2), hp: 3800 }),
        n = Math.ceil(dur * sr),
        out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const j = n - 1 - i;
        out[i] = j < c.length ? c[j] * (i > n - 120 ? (n - i) / 120 : 1) : 0;
      }
      return out;
    },
    downer(sr, rnd, P, vel, tone, dur) {
      const n = Math.ceil(dur * sr),
        out = noise(n, rnd);
      svf(out, sr, i => 7000 * Math.pow(0.04, i / n), 2);
      for (let i = 0; i < n; i++) out[i] *= Math.pow(1 - i / n, 1.6) * Math.min(1, i / 200);
      return out;
    },
    impact(sr, rnd) {
      const n = Math.ceil(2.6 * sr),
        out = new Float32Array(n),
        z = filt(noise(n, rnd), 'lowpass', 900, 0.7, sr);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        ph += (TAU * (32 + 50 * Math.exp(-i / (0.12 * sr)))) / sr;
        out[i] = Math.tanh(Math.sin(ph) * 1.6 * Math.exp(-i / (0.55 * sr))) * 0.8 + z[i] * Math.exp(-i / (0.22 * sr)) * 0.7;
        out[i] *= Math.min(1, i / 30);
      }
      return out;
    },
  };
  // prettier-ignore
  const BASE = {
    kick:  ['kick',  { f0: 160, f1: 50, pt: 0.028, dec: 0.2, drive: 1.6, click: 0.25 }],
    snare: ['snare', { f: 185, tone: 0.55, toneDec: 0.07, noise: 0.7, noiseDec: 0.11, hp: 1400 }],
    clap:  ['clap',  { f: 1400, dec: 0.085 }],
    rim:   ['rim',   {}],
    hat:   ['hat',   { dec: 0.03 }],
    ohat:  ['hat',   { dec: 0.2 }],
    shaker:['shaker',{}],
    perc:  ['block', { f: 1100, ratio: 1.7, dec: 0.03 }],
    tom:   ['tone',  { f: 120, dec: 0.2, skin: 0.3 }],
    crash: ['crash', { dec: 0.75 }],
    riser: ['riser', {}], revcym: ['revcym', {}], downer: ['downer', {}], impact: ['impact', {}],
  };
  /** The kits: each names what differs from BASE — [generator, params] per voice. */
  // prettier-ignore
  const KITS = {
    lofi:      { about: 'dusty and soft: a round kick, a dull snare with a finger snap, short dark hats, a shaker', voices: {
      kick: ['kick', { f0: 120, f1: 52, pt: 0.035, dec: 0.2, drive: 1.3, click: 0.08, lp: 1800 }], snare: ['snare', { f: 170, tone: 0.5, toneDec: 0.08, noise: 0.6, noiseDec: 0.1, hp: 900, lp: 5200 }],
      clap: ['snap', {}], hat: ['hat', { dec: 0.022, lp: 9000, metal: 0.4 }], ohat: ['hat', { dec: 0.11, lp: 8500, metal: 0.4 }], perc: ['rim', { dec: 0.014 }], crash: ['crash', { dec: 0.5, lp: 8000 }] } },
    pop:       { about: 'clean and punchy: a tight kick, a snare with a clap on top, crisp hats, a tambourine', voices: {
      kick: ['kick', { f0: 170, f1: 54, pt: 0.024, dec: 0.17, drive: 1.9, click: 0.35 }], snare: ['snare', { f: 195, tone: 0.5, toneDec: 0.06, noise: 0.8, noiseDec: 0.12, hp: 1500, bp: 3800 }], perc: ['tamb', {}] } },
    house:     { about: 'four on the floor: a long punchy kick, a clap, tight closed and open offbeat hats, a shaker', voices: {
      kick: ['kick', { f0: 190, f1: 48, pt: 0.03, dec: 0.24, drive: 2.3, click: 0.3 }], clap: ['clap', { f: 1250, dec: 0.1 }], hat: ['hat', { dec: 0.024, hp: 8000 }], ohat: ['hat', { dec: 0.16, hp: 7000 }], perc: ['tone', { f: 240, dec: 0.1, drop: 0.2, skin: 0.4, skinF: 2500 }] } },
    trap:      { about: 'an 808 kit: a deep long kick, a crisp snare and clap, ticking hats that roll, a rim', voices: {
      kick: ['kick', { f0: 150, f1: 44, pt: 0.04, dec: 0.36, drive: 2.6, click: 0.22 }], snare: ['snare', { f: 210, tone: 0.4, toneDec: 0.05, noise: 0.85, noiseDec: 0.09, hp: 2000, bp: 5200 }],
      hat: ['hat', { dec: 0.016, hp: 8500, mult: 2 }], ohat: ['hat', { dec: 0.2, hp: 8000, mult: 2 }], perc: ['rim', { f: 1900 }] } },
    acoustic:  { about: 'a brushed, roomy kit: a felt kick, a soft snare, a shaker, a tambourine, low toms', voices: {
      kick: ['kick', { f0: 110, f1: 58, pt: 0.02, dec: 0.13, drive: 1.1, click: 0.15, body: 0.5, bodyF: 700, bodyDec: 0.03 }], snare: ['snare', { f: 200, tone: 0.3, toneDec: 0.05, noise: 0.55, noiseDec: 0.14, hp: 1000, lp: 7500 }],
      clap: ['clap', { f: 1100, dec: 0.07 }], hat: ['shaker', { f: 6500, dec: 0.035, att: 0.008 }], ohat: ['tamb', { dec: 0.09 }], perc: ['tamb', {}], tom: ['tone', { f: 100, dec: 0.22, skin: 0.5 }], crash: ['crash', { dec: 0.6, lp: 9000 }] } },
    funk:      { about: 'tight and dry: a short kick, a cracking snare with ghost notes, sixteenth hats, a cowbell, congas', voices: {
      kick: ['kick', { f0: 150, f1: 60, pt: 0.02, dec: 0.12, drive: 1.6, click: 0.4 }], snare: ['snare', { f: 220, tone: 0.5, toneDec: 0.045, noise: 0.8, noiseDec: 0.085, hp: 1700, bp: 4200 }],
      hat: ['hat', { dec: 0.024, hp: 7500 }], ohat: ['hat', { dec: 0.13 }], perc: ['tone', { f: 230, dec: 0.11, drop: 0.25, skin: 0.5, skinF: 3000, skinDec: 0.012 }], tom: ['tone', { f: 150, dec: 0.14, skin: 0.4 }] } },
    synthwave: { about: 'an eighties machine: a punchy kick, a big gated snare, bright hats, falling electric toms', voices: {
      kick: ['kick', { f0: 180, f1: 52, pt: 0.026, dec: 0.2, drive: 2, click: 0.3 }], snare: ['snare', { f: 175, tone: 0.5, toneDec: 0.09, noise: 0.9, noiseDec: 0.2, hp: 900, gate: 0.17 }],
      clap: ['clap', { f: 1300, dec: 0.12 }], tom: ['tone', { f: 140, dec: 0.2, drop: 0.9, pt: 0.07 }], perc: ['block', { f: 560, ratio: 1.48, dec: 0.09, sq: true }] } },
    cinematic: { about: 'drums for a trailer: a taiko, a low boom, a deep snare, metal ticks, big toms, a long cymbal', voices: {
      kick: ['kick', { f0: 95, f1: 40, pt: 0.06, dec: 0.55, drive: 1.8, click: 0.1, body: 0.7, bodyF: 380, bodyDec: 0.12 }], snare: ['snare', { f: 140, tone: 0.5, toneDec: 0.16, noise: 0.7, noiseDec: 0.22, hp: 600, lp: 6500 }],
      clap: ['tone', { f: 72, dec: 0.4, drop: 0.5, pt: 0.05, skin: 1, skinF: 900, skinDec: 0.06 }], hat: ['block', { f: 2700, ratio: 1.52, dec: 0.02 }], ohat: ['hat', { dec: 0.25, hp: 6000 }],
      perc: ['tone', { f: 110, dec: 0.25, skin: 0.8, skinF: 1500 }], tom: ['tone', { f: 85, dec: 0.4, skin: 0.9, skinF: 1000, skinDec: 0.05 }], crash: ['crash', { dec: 1.3, hp: 2500 }] } },
    ambient:   { about: 'almost no kit: a soft heartbeat kick, a rim, a shaker, a far cymbal', voices: {
      kick: ['kick', { f0: 90, f1: 48, pt: 0.04, dec: 0.22, drive: 1, click: 0, lp: 900 }], snare: ['rim', { dec: 0.02, f: 1400 }], clap: ['rim', { dec: 0.02, f: 1400 }], hat: ['shaker', { f: 6000, dec: 0.06, att: 0.02 }], ohat: ['shaker', { f: 5000, dec: 0.1, att: 0.03 }],
      crash: ['crash', { dec: 1.5, hp: 4500, lp: 9000 }] } },
    chiptune:  { about: 'a console’s noise channel: a triangle-sweep kick, noise snares and ticks', voices: {
      kick: ['kick', { f0: 240, f1: 55, pt: 0.03, dec: 0.1, drive: 1, click: 0, chip: true }], snare: ['chipnoise', { dec: 0.07, clock: 7000 }], clap: ['chipnoise', { dec: 0.07, clock: 7000 }],
      hat: ['chipnoise', { dec: 0.014, clock: 22000 }], ohat: ['chipnoise', { dec: 0.07, clock: 22000 }], shaker: ['chipnoise', { dec: 0.02, clock: 16000 }], perc: ['block', { f: 1320, ratio: 2, dec: 0.03, sq: true }],
      tom: ['kick', { f0: 400, f1: 110, pt: 0.05, dec: 0.1, drive: 1, chip: true }], crash: ['chipnoise', { dec: 0.3, clock: 12000 }] } },
    orchestral:{ about: 'orchestral percussion: timpani, a concert bass drum, a field snare, a triangle, a suspended cymbal', voices: {
      kick: ['kick', { f0: 80, f1: 42, pt: 0.05, dec: 0.5, drive: 1.2, click: 0.05, body: 0.6, bodyF: 300, bodyDec: 0.15 }], snare: ['snare', { f: 230, tone: 0.25, toneDec: 0.05, noise: 0.8, noiseDec: 0.12, hp: 1800, lp: 9000 }],
      clap: ['snare', { f: 230, tone: 0.25, toneDec: 0.05, noise: 0.8, noiseDec: 0.12, hp: 1800, lp: 9000 }], hat: ['block', { f: 4200, ratio: 2.76, dec: 0.12 }], ohat: ['block', { f: 4200, ratio: 2.76, dec: 0.4 }],
      perc: ['tamb', {}], tom: ['tone', { f: 98, dec: 0.75, drop: 0.08, parts: [[1, 1], [1.5, 0.5], [1.98, 0.3]], skin: 0.7, skinF: 600, skinDec: 0.04 }], crash: ['crash', { dec: 1.6, hp: 2800 }] } },
  };
  /** One drum (or transition) sound of a kit → Float32Array. o: { vel, sr, seed, dur (riser / revcym / downer), tone (a tom's pitch ×) }. */
  function hit(kit, name, o = {}) {
    const K = KITS[kit] || KITS.pop,
      def = K.voices[name] || BASE[name];
    if (!def) throw new Error(`Reel.instruments: no drum voice '${name}' (have: ${Object.keys(BASE).join(' ')})`);
    const P = BASE[name] && BASE[name][0] === def[0] ? Object.assign({}, BASE[name][1], def[1]) : def[1];
    return D[def[0]](o.sr || 48000, stream(hash(kit + '|' + name) ^ (o.seed || 0)), P, clamp(o.vel == null ? 0.8 : o.vel, 0.05, 1), o.tone || 1, o.dur || 1);
  }

  // ══════════════════════════ effects ═══════════════════════════════════════
  /**
   * Run proc(L, R) so that its state closes over a loop: the last `pre` samples go first, the result is the period that
   * follows. Without `loop` it is proc itself.
   */
  function periodic(L, Rr, loop, pre, proc) {
    if (!loop) return proc(L, Rr);
    const n = L.length,
      p = Math.min(n, pre),
      a = new Float32Array(n + p),
      b = new Float32Array(n + p);
    a.set(L.subarray(n - p), 0);
    a.set(L, p);
    b.set(Rr.subarray(n - p), 0);
    b.set(Rr, p);
    proc(a, b);
    L.set(a.subarray(p));
    Rr.set(b.subarray(p));
  }
  /** A stereo chorus: two delay lines swept a quarter turn apart. `cycles`: LFO turns over the buffer (whole in a loop). */
  function chorus(L, Rr, sr, o, cycles, off) {
    const n = L.length,
      base = (o.delay || 0.012) * sr,
      depth = (o.depth || 0.004) * sr,
      mix = o.mix == null ? 0.5 : o.mix,
      size = Math.ceil(base + depth) + 8,
      bl = new Float32Array(size),
      br = new Float32Array(size),
      w0 = (TAU * cycles) / (n - (off || 0));
    let w = 0;
    for (let i = 0; i < n; i++) {
      const ph = w0 * (i - (off || 0));
      bl[w] = L[i];
      br[w] = Rr[i];
      const read = (buf, d) => {
        let pos = w - d;
        if (pos < 0) pos += size;
        const i0 = Math.floor(pos),
          fr = pos - i0;
        return buf[i0] * (1 - fr) + buf[(i0 + 1) % size] * fr;
      };
      const l = read(bl, base + depth * Math.sin(ph)),
        r = read(br, base + depth * Math.cos(ph));
      L[i] = L[i] * (1 - mix * 0.5) + l * mix;
      Rr[i] = Rr[i] * (1 - mix * 0.5) + r * mix;
      if (++w >= size) w = 0;
    }
  }
  /** A ping-pong delay (mono in → [L, R] wet), the feedback low-passed. */
  function pingpong(x, sr, time, fb, damp) {
    const n = x.length,
      d = Math.max(1, Math.round(time * sr)),
      L = new Float32Array(n),
      Rr = new Float32Array(n),
      a = 1 - Math.exp((-TAU * (damp || 3000)) / sr);
    let ll = 0,
      lr = 0;
    for (let i = d; i < n; i++) {
      // the left line hears the dry send one delay late and the right line's echo; the right line hears the left
      ll += a * (Rr[i - d] - ll);
      L[i] = x[i - d] + ll * fb;
      lr += a * (L[i - d] - lr);
      Rr[i] = lr * 0.85;
    }
    return [L, Rr];
  }
  /** A reverb: eight damped combs and four all-passes a side (Schroeder–Moorer), tuned by decay time. Mono in → [L, R]. */
  const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617],
    ALLP = [556, 441, 341, 225];
  function reverb(x, sr, o) {
    const n = x.length,
      t60 = o.decay || 1.8,
      damp = clamp(o.damp == null ? 0.35 : o.damp, 0, 0.95),
      pre = Math.round((o.pre || 0.012) * sr),
      out = [new Float32Array(n), new Float32Array(n)],
      k = sr / 44100;
    for (let c = 0; c < 2; c++) {
      const y = out[c];
      for (const len0 of COMBS) {
        const len = Math.round((len0 + c * 23) * k),
          buf = new Float32Array(len),
          fb = Math.pow(10, (-3 * len) / (sr * t60));
        let w = 0,
          lp = 0;
        for (let i = pre; i < n; i++) {
          const v = buf[w];
          lp = v * (1 - damp) + lp * damp;
          buf[w] = x[i - pre] + lp * fb;
          y[i] += v;
          if (++w >= len) w = 0;
        }
      }
      for (const len0 of ALLP) {
        const len = Math.round((len0 + c * 23) * k),
          buf = new Float32Array(len);
        let w = 0;
        for (let i = 0; i < n; i++) {
          const b = buf[w],
            v = y[i];
          buf[w] = v + b * 0.5;
          y[i] = b - v;
          if (++w >= len) w = 0;
        }
      }
      for (let i = 0; i < n; i++) y[i] *= 0.06;
    }
    return out;
  }
  /** A feed-forward stereo-linked compressor in place: threshold (dB), ratio, attack / release (s), makeup (dB). */
  function compress(L, Rr, sr, o) {
    const th = dB(o.thresh == null ? -16 : o.thresh),
      slope = 1 - 1 / (o.ratio || 2.5),
      ka = Math.exp(-1 / ((o.attack || 0.012) * sr)),
      kr = Math.exp(-1 / ((o.release || 0.14) * sr)),
      mk = dB(o.makeup || 0);
    let env = 0;
    for (let i = 0, n = L.length; i < n; i++) {
      const a = Math.max(Math.abs(L[i]), Math.abs(Rr[i]));
      env = a > env ? a + (env - a) * ka : a + (env - a) * kr;
      const g = env > th ? Math.pow(th / env, slope) * mk : mk;
      L[i] *= g;
      Rr[i] *= g;
    }
  }
  /** Tape wow and flutter in place: a delay that breathes. `cycles`: wow turns over the buffer (whole in a loop). */
  function wow(L, Rr, sr, depth, cycles, off) {
    const n = L.length,
      base = 0.004 * sr,
      d1 = depth * 0.0011 * sr,
      d2 = depth * 0.00007 * sr,
      w1 = (TAU * cycles) / (n - (off || 0)),
      w2 = w1 * Math.max(1, Math.round((6.3 * (n - (off || 0))) / sr / Math.max(1, cycles))),
      a = L.slice(),
      b = Rr.slice();
    for (let i = 0; i < n; i++) {
      const j = i - (off || 0),
        pos = i - (base + d1 * Math.sin(w1 * j) + d2 * Math.sin(w2 * j));
      if (pos < 0) {
        L[i] = 0;
        Rr[i] = 0;
        continue;
      }
      const i0 = Math.floor(pos),
        fr = pos - i0,
        i1 = Math.min(n - 1, i0 + 1);
      L[i] = a[i0] * (1 - fr) + a[i1] * fr;
      Rr[i] = b[i0] * (1 - fr) + b[i1] * fr;
    }
  }
  /** Vinyl: sparse crackle and a floor of hiss, on a seeded stream — the same dust every time. → [L, R] */
  function vinyl(n, sr, rnd, level) {
    const L = new Float32Array(n),
      Rr = new Float32Array(n),
      hiss = filt(filt(noise(n, rnd), 'highpass', 1800, 0.7, sr), 'lowpass', 8000, 0.7, sr),
      count = Math.round((n / sr) * 7);
    for (let i = 0; i < n; i++) {
      L[i] = hiss[i] * 0.012;
      Rr[i] = hiss[(i + 7919) % n] * 0.012;
    }
    for (let k = 0; k < count; k++) {
      const at = Math.floor(rnd() * n),
        a = Math.pow(rnd(), 3) * 0.35 + 0.02,
        pan = rnd(),
        len = Math.round((0.0004 + rnd() * 0.0012) * sr),
        sgn = rnd() < 0.5 ? -1 : 1;
      for (let i = 0; i < len * 5; i++) {
        const j = (at + i) % n,
          v = sgn * a * Math.exp(-i / len) * (i % 2 ? -0.6 : 1);
        L[j] += v * (1 - pan * 0.7);
        Rr[j] += v * (0.3 + pan * 0.7);
      }
    }
    for (let i = 0; i < n; i++) {
      L[i] *= level;
      Rr[i] *= level;
    }
    return [L, Rr];
  }

  // ══════════════════════════ loudness and the limiter ══════════════════════
  /** Integrated loudness (ITU-R BS.1770: K-weighting, 400 ms blocks, absolute and relative gates) in LUFS. */
  function loudness(chs, sr) {
    const pre = coeffs('highshelf', 1681.97, 0.7072, 4, sr),
      hp = coeffs('highpass', 38.135, 0.5003, 0, sr),
      blk = Math.round(0.4 * sr),
      hop = Math.round(0.1 * sr),
      n = chs[0].length,
      sq = new Float64Array(n);
    for (const x of chs) {
      const y = biquad(biquad(Float32Array.from(x), pre), hp);
      for (let i = 0; i < n; i++) sq[i] += y[i] * y[i];
    }
    const z = [];
    for (let s = 0; s + blk <= n; s += hop) {
      let a = 0;
      for (let i = s; i < s + blk; i++) a += sq[i];
      z.push(a / blk);
    }
    if (!z.length) {
      let a = 0;
      for (let i = 0; i < n; i++) a += sq[i];
      z.push(a / Math.max(1, n));
    }
    const lk = v => -0.691 + 10 * Math.log10(v + 1e-20),
      abs = z.filter(v => lk(v) > -70);
    if (!abs.length) return -Infinity;
    const rel = lk(abs.reduce((s, v) => s + v, 0) / abs.length) - 10,
      kept = abs.filter(v => lk(v) > rel);
    return lk(kept.reduce((s, v) => s + v, 0) / Math.max(1, kept.length));
  }
  /** A look-ahead peak limiter in place (5 ms ahead, 80 ms release) → the deepest reduction in dB. */
  function limit(chs, sr, ceilingDb, loop) {
    const c = dB(ceilingDb == null ? -1 : ceilingDb),
      n = chs[0].length,
      la = Math.round(0.005 * sr),
      g = new Float32Array(n),
      kr = Math.exp(-1 / (0.08 * sr));
    let cur = 1,
      deep = 1;
    // the gain each sample needs, then a backward pass (the look-ahead ramp) and a forward release
    const x0 = chs[0],
      x1 = chs[1] || chs[0];
    for (let i = 0; i < n; i++) {
      const p = Math.max(Math.abs(x0[i]), Math.abs(x1[i]));
      g[i] = p > c ? c / p : 1;
    }
    for (let pass = 0; pass < (loop ? 2 : 1); pass++) {
      for (let i = n - 1; i >= 0; i--) {
        const nx = i + 1 < n ? g[i + 1] : loop ? g[0] : 1,
          ramp = nx + (1 - nx) / la;
        if (g[i] > ramp) g[i] = Math.min(g[i], ramp);
      }
      for (let i = 0; i < n; i++) {
        cur = 1 - (1 - cur) * kr;
        if (g[i] < cur) cur = g[i];
        else g[i] = cur;
      }
    }
    for (let i = 0; i < n; i++) {
      if (g[i] < deep) deep = g[i];
      for (const x of chs) x[i] *= g[i];
    }
    return 20 * Math.log10(deep);
  }

  // ══════════════════════════ the mixer ═════════════════════════════════════
  /**
   * A score → { sr, channels: [L, R], stats }. score: { sr, duration, beat, loop, seed, level (LUFS of the result),
   * tracks: [{ id, kind: 'inst' | 'drums', inst | kit, gain, pan, rev, dly, side, chorus, eq: [[type, f, q, dB]], width,
   *   notes: [{ t, dur, note, vel, pan, from }] | hits: [{ t, voice, vel, pan, tone, dur }] }],
   * kicks: [t, …] (the sidechain's triggers), texture: { vinyl }, mix: { reverb, delay, pump, master } }.
   */
  function render(score) {
    const sr = score.sr || 48000,
      N = Math.max(1, Math.round(score.duration * sr)),
      loop = !!score.loop,
      mix = score.mix || {},
      seed = score.seed >>> 0,
      L = new Float32Array(N),
      Rr = new Float32Array(N),
      tl = new Float32Array(N),
      tr = new Float32Array(N),
      revS = new Float32Array(N),
      dlyS = new Float32Array(N),
      cache = new Map(),
      cyc = hz => (loop ? Math.max(1, Math.round((hz * N) / sr)) : (hz * N) / sr),
      PRE = Math.min(N, Math.round(1.5 * sr));
    // the sidechain: 1 at each kick, falling — every pumped track is × (1 − depth · sc)
    let sc = null;
    const pump = mix.pump || {};
    if (score.kicks && score.kicks.length && score.tracks.some(t => t.side > 0)) {
      sc = new Float32Array(N);
      const hold = Math.round((pump.hold || 0.03) * sr),
        rel = (pump.release || 0.16) * sr,
        len = Math.round(hold + rel * 5);
      for (const t of score.kicks) {
        const i0 = Math.round(t * sr);
        for (let i = -96; i < len; i++) {
          let j = i0 + i;
          if (j < 0 || j >= N) {
            if (!loop) continue;
            j = ((j % N) + N) % N;
          }
          const v = i < 0 ? 1 + i / 96 : i < hold ? 1 : Math.exp(-(i - hold) / rel);
          if (v > sc[j]) sc[j] = v;
        }
      }
    }
    const add = (buf, t, gain, pan, side) => {
      const mono = !Array.isArray(buf),
        a = mono ? buf : buf[0],
        b = mono ? buf : buf[1],
        p = clamp(pan || 0, -1, 1),
        gl = gain * Math.cos(((p + 1) * Math.PI) / 4) * (mono ? 1.4142 : 1),
        gr = gain * Math.sin(((p + 1) * Math.PI) / 4) * (mono ? 1.4142 : 1),
        i0 = Math.round(t * sr),
        n = a.length;
      for (let i = 0; i < n; i++) {
        let j = i0 + i;
        if (j >= N) {
          if (!loop) break;
          j %= N;
        }
        const s = side && sc ? 1 - side * sc[j] : 1;
        tl[j] += a[i] * gl * s;
        tr[j] += b[i] * gr * s;
      }
    };
    const stats = { tracks: {}, notes: 0, voices: 0 };
    for (const T of score.tracks) {
      tl.fill(0);
      tr.fill(0);
      let count = 0;
      if (T.kind === 'drums') {
        const variants = {};
        for (const h of T.hits) {
          if (!(h.t >= 0) || h.t >= score.duration) continue;
          const vq = Math.max(1, Math.ceil(clamp(h.vel, 0.05, 1) * 4)) / 4,
            rr = (variants[h.voice] = (variants[h.voice] || 0) + 1) % 3, // three takes of each voice in turn: no two neighbours alike
            key = `${T.kit}|${h.voice}|${vq}|${rr}|${h.tone || 1}|${h.dur || 0}`;
          let buf = cache.get(key);
          if (!buf) {
            buf = hit(T.kit, h.voice, { vel: vq, sr, seed: seed + rr * 7919, tone: h.tone, dur: h.dur });
            cache.set(key, buf);
            stats.voices++;
          }
          add(buf, h.t, (h.vel / vq) * vq * (T.gain == null ? 1 : T.gain) * (h.gain == null ? 1 : h.gain), (T.pan || 0) + (h.pan || 0), h.voice === 'kick' ? 0 : T.side);
          count++;
        }
      } else {
        const I = INSTRUMENTS[T.inst];
        if (!I) throw new Error(`Reel.instruments.render: track '${T.id}' names no instrument '${T.inst}'`);
        for (const nt of T.notes) {
          if (!(nt.t >= 0) || nt.t >= score.duration) continue;
          const vq = Math.max(1, Math.ceil(clamp(nt.vel, 0.05, 1) * 4)) / 4,
            dq = Math.round(nt.dur * 200) / 200,
            key = `${T.inst}|${nt.note}|${dq}|${vq}|${nt.from == null ? '' : nt.from}`;
          let buf = cache.get(key);
          if (!buf) {
            buf = voice(T.inst, { note: nt.note, dur: dq, vel: vq, sr, seed, from: nt.from });
            cache.set(key, buf);
            stats.voices++;
          }
          add(buf, nt.t, nt.vel * I.gain * (T.gain == null ? 1 : T.gain), (T.pan || 0) + (nt.pan || 0), T.side);
          count++;
        }
      }
      stats.tracks[T.id] = count;
      stats.notes += count;
      if (!count) continue;
      if (T.eq && T.eq.length)
        periodic(tl, tr, loop, PRE, (a, b) => {
          for (const e of T.eq) {
            const c = coeffs(e[0], e[1], e[2], e[3], sr);
            biquad(a, c);
            biquad(b, c);
          }
        });
      if (T.chorus) {
        const c = typeof T.chorus === 'object' ? T.chorus : { mix: T.chorus },
          turns = cyc(c.rate || 0.6);
        if (loop) periodic(tl, tr, true, PRE, (a, b) => chorus(a, b, sr, c, turns, a.length - N));
        else chorus(tl, tr, sr, c, turns, 0);
      }
      if (T.db != null) {
        // the track at its place in the mix: its own gated loudness brought to T.db (0 dB is the mix's reference, −20 LUFS),
        // so an instrument swapped for another keeps the balance
        const lu = loudness([tl.subarray(tl.length - N), tr.subarray(tr.length - N)], sr);
        if (isFinite(lu)) {
          const k = dB(T.db - 20 - lu);
          for (let i = 0; i < tl.length; i++) {
            tl[i] *= k;
            tr[i] *= k;
          }
        }
      }
      const w = T.width == null ? 1 : T.width,
        rv = T.rev || 0,
        dl = T.dly || 0;
      for (let i = 0; i < N; i++) {
        let a = tl[i],
          b = tr[i];
        if (w !== 1) {
          const m = (a + b) * 0.5,
            s = (a - b) * 0.5 * w;
          a = m + s;
          b = m - s;
        }
        L[i] += a;
        Rr[i] += b;
        const m = (a + b) * 0.5;
        if (rv) revS[i] += m * rv;
        if (dl) dlyS[i] += m * dl;
      }
    }
    // ── the sends: a tempo-synced ping-pong delay (which also feeds the reverb) and the room ──
    const tail = Math.round(Math.min(6, ((mix.reverb && mix.reverb.decay) || 1.8) * 1.6 + 1) * sr);
    const sendFx = (x, fn) => {
      // a loop: the effect rings past the end and that tail is folded onto the head — the response to the period repeated
      if (!loop) return fn(x);
      const ext = new Float32Array(N + tail);
      ext.set(x);
      const y = fn(ext);
      return y.map(c => {
        const o = c.slice(0, N);
        for (let i = N; i < c.length; i++) o[(i - N) % N] += c[i];
        return o;
      });
    };
    const DL = mix.delay;
    if (DL && DL.wet > 0 && score.tracks.some(t => t.dly > 0)) {
      const y = sendFx(dlyS, x => pingpong(x, sr, DL.time || score.beat * 0.75, DL.fb == null ? 0.35 : DL.fb, DL.damp));
      for (let i = 0; i < N; i++) {
        L[i] += y[0][i] * DL.wet;
        Rr[i] += y[1][i] * DL.wet;
        revS[i] += (y[0][i] + y[1][i]) * 0.5 * DL.wet * 0.5;
      }
    }
    const RV = mix.reverb;
    if (RV && RV.wet > 0) {
      const y = sendFx(revS, x => {
        const z = reverb(filt(Float32Array.from(x), 'highpass', RV.lowcut || 220, 0.7, sr), sr, RV);
        if (RV.lp) z.forEach(c => filt(c, 'lowpass', RV.lp, 0.7, sr));
        return z;
      });
      for (let i = 0; i < N; i++) {
        L[i] += y[0][i] * RV.wet;
        Rr[i] += y[1][i] * RV.wet;
      }
    }
    if (score.texture && score.texture.vinyl > 0) {
      const v = vinyl(N, sr, stream(seed ^ 0x7e57), score.texture.vinyl);
      for (let i = 0; i < N; i++) {
        L[i] += v[0][i];
        Rr[i] += v[1][i];
      }
    }
    // ── the master: shelves, tape, saturation, glue, width, loudness, the limiter ──
    const M = mix.master || {};
    periodic(L, Rr, loop, PRE, (a, b) => {
      const off = a.length - N,
        eq = [['highpass', M.hp || 28, 0.7, 0]];
      if (M.low) eq.push(['lowshelf', 110, 0.7, M.low]);
      if (M.mid) eq.push(['peaking', M.midF || 2400, 0.8, M.mid]);
      if (M.high) eq.push(['highshelf', 6500, 0.7, M.high]);
      if (M.lp) eq.push(['lowpass', M.lp, 0.7, 0]);
      for (const e of eq) {
        const c = coeffs(e[0], e[1], e[2], e[3], sr);
        biquad(a, c);
        biquad(b, c);
      }
      if (M.wow) wow(a, b, sr, M.wow, cyc(0.55), off);
      // glue: the mix is brought to a nominal level first, so one threshold suits every genre
      let pk = 0;
      for (let i = off; i < a.length; i++) pk = Math.max(pk, Math.abs(a[i]), Math.abs(b[i]));
      const pre = pk > 0 ? 0.7 / pk : 1,
        dr = M.drive || 0,
        drk = dr ? 1 / Math.tanh(dr) : 1;
      for (let i = 0; i < a.length; i++) {
        a[i] *= pre;
        b[i] *= pre;
        if (dr) {
          a[i] = soft(a[i] * dr) * drk;
          b[i] = soft(b[i] * dr) * drk;
        }
      }
      compress(a, b, sr, Object.assign({ thresh: -15, ratio: 2.2, attack: 0.015, release: 0.16, makeup: 0 }, M.comp));
    });
    if (M.width != null && M.width !== 1)
      for (let i = 0; i < N; i++) {
        const m = (L[i] + Rr[i]) * 0.5,
          s = (L[i] - Rr[i]) * 0.5 * M.width;
        L[i] = m + s;
        Rr[i] = m - s;
      }
    if (!loop) {
      // a clean edge: nothing clicks in at 0 or out at the end
      const f = Math.min(N, Math.round(0.004 * sr));
      for (let i = 0; i < f; i++) {
        L[N - 1 - i] *= i / f;
        Rr[N - 1 - i] *= i / f;
      }
    }
    const chs = [L, Rr],
      target = score.level == null ? -16 : score.level;
    let lu = loudness(chs, sr);
    stats.rawLufs = +lu.toFixed(2);
    if (isFinite(lu)) {
      for (let pass = 0; pass < 2; pass++) {
        const k = dB(target - lu);
        for (let i = 0; i < N; i++) {
          L[i] *= k;
          Rr[i] *= k;
        }
        stats.limitedDb = +Math.min(stats.limitedDb || 0, limit(chs, sr, score.ceiling == null ? -1 : score.ceiling, loop)).toFixed(2);
        lu = loudness(chs, sr);
        if (Math.abs(target - lu) < 0.15) break;
      }
    }
    stats.lufs = +lu.toFixed(2);
    let peak = 0;
    for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(Rr[i]));
    stats.peakDb = +(20 * Math.log10(peak + 1e-12)).toFixed(2);
    return { sr, channels: chs, stats };
  }

  /** The registry as data: [{ name, about, roles }] instruments and [{ name, about, voices }] kits. */
  function list() {
    return {
      instruments: Object.keys(INSTRUMENTS).map(n => ({ name: n, about: INSTRUMENTS[n].about, roles: INSTRUMENTS[n].roles })),
      kits: Object.keys(KITS).map(n => ({ name: n, about: KITS[n].about, voices: Object.keys(Object.assign({}, BASE, KITS[n].voices)).filter(v => !['riser', 'revcym', 'downer', 'impact'].includes(v)) })),
    };
  }

  const api = { voice, hit, render, loudness, limit, list, INSTRUMENTS, KITS, coeffs, biquad, reverb, pingpong, chorus, compress, vinyl, stream, hash, mtof };
  if (R.extend) {
    const def = R.extend({
      id: 'instruments',
      order: 59,
      about:
        'Reel.instruments — the genre score’s instruments, kits and mix as pure, bit-exact DSP: electric piano (FM), felt and grand piano, Karplus–Strong guitars and harp, poly synth, supersaw, strings, brass, bells and mallets, chip voices, basses (sub, 808 with glide, reese, finger), a drum kit per genre, chorus, ping-pong delay, reverb, sidechain pump, tape wow, vinyl, glue compression and a limiter; render(score) → a stereo buffer, periodic for a loop',
    });
    for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
    R.instruments = def;
  } else R.instruments = api;
})(typeof window !== 'undefined' ? window : globalThis);
